"""The city north of the block. Source: "low poly city pack" by Boris731 on Sketchfab, CC BY 4.0.
Cuts it into square chunks, gives every face a surface (asphalt, brick, glass ...), and works out where people and cars can go.
Run: blender -b -P tools/city.py"""
import math, os, pickle, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.expanduser('~/work/py')]
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from pack import Pack, quant

SRC = os.environ.get('CITY', os.path.expanduser('~/work/in/city.blend'))
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
K, LIFT = 30., .08                                                          # metres per unit; the road tops of the pack end up at zero
LEAF = {'_9_0', '_13_0', 'material_56', '_7_0', 'material_33'}
# plants that share a material with other things are known by their number of faces: crowns (and how each one looks), then trunks and grass blades
CROWN = {('material_36', 20), ('material_52', 20), ('material_30', 36), ('material_34', 20), ('material_48', 20), ('material_48', 108)}
TRUNK = {('material_11', 18), ('material_11', 12), ('material_11', 44), ('_8_0', 40), ('_8_0', 28), ('_8_0', 56), ('material_44', 112), ('material_31', 160), ('material_3', 28), ('material_8', 48)}      # the last one is loose rocks lying in the streets
LAMPPOST = ('material_7', 864)                                               # the pack's street lamps are heavy: the game puts its own there
# surfaces, in the order of the picture layers (tools/textures.py)
ASPHALT, PAVING, GRASS, DIRT, PLASTER, CONCRETE, BRICK, METAL, WOOD, ROOF, GLASS, PLAIN, TARMAC, SHEET, LAMP, WINDOWS = range(16)
# the true colour of the ground; the pack paints everything in pale pastels
TRUE = {ASPHALT: (80, 80, 85), TARMAC: (98, 98, 100), PAVING: (146, 142, 136), GRASS: (84, 98, 52), DIRT: (122, 101, 76), ROOF: (128, 124, 120)}
KIND = {
    'material_5': ASPHALT, 'material_7': PAVING, 'material_8': PAVING, '_12_0': TARMAC, 'material_27': TARMAC, 'material_3': GRASS, '_8_1': GRASS, 'material_48': GRASS, '_10_0': GRASS,
    'material_38': GRASS, 'material_11': DIRT, '_7_1': PAVING, '_15_0': DIRT, 'material_60': None, 'material_9': GLASS, '_6_0': GLASS, '_2_0': GLASS, 'material_57': GLASS, 'material_35': GLASS,
    'material_4': PLASTER, 'material_50': BRICK, 'material_52': PLASTER, 'material_59': METAL, '_1_0': SHEET, 'material_20': SHEET, 'material_19': CONCRETE, '_1_1': CONCRETE, 'material': CONCRETE,
    'material_44': CONCRETE, 'material_45': CONCRETE, 'material_53': CONCRETE, 'material_42': CONCRETE, '_14_0': PLASTER, 'material_47': PLASTER, 'material_46': PLASTER, 'material_43': PLASTER,
    'material_36': PLASTER, 'material_34': PLASTER, 'material_6': PLASTER, 'material_18': WOOD, 'material_39': WOOD, '_8_0': WOOD, '_13_1': PLASTER, '_5_0': CONCRETE, '_1_2': PLASTER, '__1__13': PLASTER,
}
CARS = [(26.2, 143.2, 32.4, 146.3), (21.9, 121.4, 24.8, 127.4), (15.9, 115.5, 18.7, 121.3), (29., 115.5, 31.8, 121.3), (40., 115.5, 42.9, 121.3)]   # crude parked cars of the pack
WIDE, FLOOR = 2.9, 3.3                                                       # one window with its piece of wall
CELL = 60.                                                                   # chunk size
R = .5                                                                       # size of one ground cell


def load():
    bpy.ops.wm.open_mainfile(filepath=SRC)
    out = []
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        me = o.data
        me.calc_loop_triangles()
        n = len(me.vertices)
        v = np.empty(n * 3)
        me.vertices.foreach_get('co', v)
        M = np.array(o.matrix_world)
        v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        if v[:, 2].min() > 1.7:                                             # the pack's own airliner in the sky: the game flies better ones
            continue
        f = np.empty(len(me.loop_triangles) * 3, int)
        me.loop_triangles.foreach_get('vertices', f)
        f = f.reshape(-1, 3)
        if np.linalg.det(M[:3, :3]) < 0:
            f = f[:, ::-1]
        m = me.materials[0]
        c = next(nd.inputs['Base Color'].default_value[:3] for nd in m.node_tree.nodes if nd.type == 'BSDF_PRINCIPLED')
        out.append((m.name, np.array(c), np.stack([K * (v[:, 0] + 1.005), 64 + K * (v[:, 1] + 1.70), K * v[:, 2] + LIFT], 1), f))
    return out


def islands(v, f):
    g = np.unique(np.round(v / .004).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
    par = np.arange(g.max() + 1)

    def top(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for t in g[f]:
        a, b, c = top(t[0]), top(t[1]), top(t[2])
        par[b] = par[c] = a
    lab = np.array([top(i) for i in range(len(par))])
    return lab[g]


def tidy(v, f):
    """Welds the mesh, melts flat areas into big faces and returns split corners with normals."""
    me = bpy.data.meshes.new('t')
    me.from_pydata(v.tolist(), [], f.tolist())
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.003)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.002)
    seen, twins = set(), []
    for q in bm.faces:                                                      # the same face twice, back to back
        k = tuple(sorted(x.index for x in q.verts))
        twins.append(q) if k in seen else seen.add(k)
    bmesh.ops.delete(bm, geom=twins, context='FACES')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.2), verts=bm.verts, edges=bm.edges, use_dissolve_boundaries=False)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(38))
    me.calc_loop_triangles()
    n, m = len(me.vertices), len(me.loop_triangles)
    V, L, I = np.empty(n * 3), np.empty(m * 3, int), np.empty(m * 3, int)
    me.vertices.foreach_get('co', V)
    me.loop_triangles.foreach_get('loops', L)
    me.loop_triangles.foreach_get('vertices', I)
    N = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', N)
    bpy.data.meshes.remove(me)
    return V.reshape(-1, 3)[I].reshape(-1, 3, 3), N.reshape(-1, 3)[L].reshape(-1, 3, 3)


def fit_windows(P, N, C, S):
    """Tall blank walls get rows of windows. The part that takes whole windows is cut out, the rest stays wall."""
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    ar = np.linalg.norm(n, axis=1)
    n /= np.maximum(ar, 1e-9)[:, None]
    ar /= 2
    lo, hi, mid = P.min(1), P.max(1), P.mean(1)
    glass = np.where(np.isin(S, (GLASS, LAMP)) & (np.abs(n[:, 2]) < .5))[0]
    groups = {}
    for i in np.where(np.isin(S, (PLASTER, CONCRETE, PLAIN, BRICK, WINDOWS)) & (np.abs(n[:, 2]) < .02) & (ar > 9) & (hi[:, 2] - lo[:, 2] > 7.2))[0]:
        a = 0 if abs(n[i, 0]) > .999 else 1 if abs(n[i, 1]) > .999 else None
        if a is None:
            continue
        u = 1 - a
        if hi[i, u] - lo[i, u] < 5.5:
            continue
        groups.setdefault((a, int(np.sign(n[i, a])), round(float(mid[i, a]), 1), *np.round([lo[i, u], hi[i, u], lo[i, 2], hi[i, 2]], 1)), []).append(i)
    drop, new = np.zeros(len(P), bool), []
    for (a, sg, off, u0, u1, z0, z1), ids in groups.items():
        u = 1 - a
        area = (u1 - u0) * (z1 - z0)
        near = glass[(np.abs(mid[glass, a] - off) < 1.3) & (mid[glass, u] > u0) & (mid[glass, u] < u1) & (mid[glass, 2] > max(z0, 3.4)) & (mid[glass, 2] < z1)]
        if ar[near].sum() > .015 * area or abs(ar[ids].sum() - area) > .03 * area:
            continue
        i = ids[0]
        a0, a1 = math.ceil((u0 + .25) / WIDE) * WIDE, math.floor((u1 - .25) / WIDE) * WIDE
        b0, b1 = max(FLOOR, math.ceil((z0 + .1) / FLOOR) * FLOOR), math.floor((z1 - .35) / FLOOR) * FLOOR
        if a1 - a0 < WIDE * .9 or b1 - b0 < FLOOR * .9:
            continue
        drop[ids] = True
        base = CONCRETE if S[i] == WINDOWS else S[i]
        for q0, q1, w0, w1, s in ((u0, a0, z0, z1, base), (a1, u1, z0, z1, base), (a0, a1, z0, b0, base), (a0, a1, b1, z1, base), (a0, a1, b0, b1, WINDOWS)):
            if q1 - q0 < .01 or w1 - w0 < .01:
                continue
            c = np.empty((4, 3))
            c[:, a] = P[i][0, a]
            c[:, u], c[:, 2] = (q0, q1, q1, q0), (w0, w0, w1, w1)
            if (a == 1) == (sg > 0):
                c = c[::-1]
            new += [(c[[0, 1, 2]], n[i], C[i], s), (c[[0, 2, 3]], n[i], C[i], s)]
    print('CITY walls with new windows', len([1 for x in new if x[3] == WINDOWS]) // 2)
    k = ~drop
    return (np.concatenate([P[k], np.array([x[0] for x in new])]), np.concatenate([N[k], np.repeat(np.array([x[1] for x in new])[:, None], 3, 1)]),
            np.concatenate([C[k], np.array([x[2] for x in new])]), np.concatenate([S[k], np.array([x[3] for x in new])]))


def srgb(c):
    c = np.clip(np.asarray(c, float), 0, 1)
    return np.where(c < .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


# ---- what the pack does not have: the ramp up from the block, the backs of the block's houses, quays, the land around it and towers far away
RAMP = (50., 62., 65.8, .88)                                                 # starts, narrows, meets the pack, and how high it is there
BACKS = [  # side, from, to, height, brick?
    ('N', -53, -28, 18.4, 1), ('N', -28, -6, 15.1, 0), ('N', 6, 32, 28.3, 0), ('N', 32, 53, 25., 1),
    ('E', -53, -31, 25., 0), ('E', -31, -7, 18.4, 1), ('E', -7, 11, 15.1, 0), ('E', 11, 32, 21.7, 1), ('E', 32, 53, 21.7, 0),
    ('W', -53, -32, 25., 0), ('W', -32, -12, 28.3, 1), ('W', -12, 7, 15.1, 0), ('W', 7, 32, 18.4, 1), ('W', 32, 53, 21.7, 0),
    ('S', -53, -27, 21.7, 0), ('S', -27, -6, 21.7, 1), ('S', 6, 29, 21.7, 0), ('S', 29, 53, 15.1, 1)]


def extra(P, N, C, S):
    tri, col, sur = [], [], []

    def quad(a, b, c, d, rgb, s):
        tri.extend(([a, b, c], [a, c, d]))
        col.extend([np.array(rgb) / 255.] * 2)
        sur.extend([s] * 2)

    def flat(x0, y0, x1, y1, z, rgb, s):
        quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), rgb, s)

    def block(x0, y0, x1, y1, z0, z1, rgb, s, top=ROOF):
        quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), rgb, s)
        quad((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), rgb, s)
        quad((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), rgb, s)
        quad((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), rgb, s)
        flat(x0, y0, x1, y1, z1, TRUE[ROOF], top)

    # the ramp
    a, b, c, top = RAMP
    ys = np.unique(np.concatenate([np.linspace(a, c, 13), [b]]))
    t = (ys - a) / (c - a)
    hs = top * t * t * (3 - 2 * t)
    ws = np.where(ys < b, 6., 6. - (ys - b) / (c - b) * 2.85)
    for i in range(len(ys) - 1):
        y0, y1, z0, z1, w0, w1 = ys[i], ys[i + 1], hs[i], hs[i + 1], ws[i], ws[i + 1]
        quad((-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1), TRUE[ASPHALT], ASPHALT)
        if y1 > b + .01:
            for m in (-1, 1):
                q = [(m * w0, y0, z0 + .1), (m * 6, y0, z0 + .1), (m * 6, y1, z1 + .1), (m * w1, y1, z1 + .1)]
                quad(*(q if m > 0 else q[::-1]), TRUE[PAVING], PAVING)
                q = [(m * w0, y0, z0), (m * w0, y0, z0 + .1), (m * w1, y1, z1 + .1), (m * w1, y1, z1)]
                quad(*(q if m > 0 else q[::-1]), TRUE[PAVING], CONCRETE)
                q = [(m * 6, y0, -.4), (m * 6, y1, -.4), (m * 6, y1, z1 + .1), (m * 6, y0, z0 + .1)]
                quad(*(q if m > 0 else q[::-1]), TRUE[PAVING], CONCRETE)
    # backs of the houses
    for side, u, v, h, brick in BACKS:
        rgb, s = ((126, 74, 58), BRICK) if brick else ((168, 150, 128), PLASTER)
        w = 62.02
        q = {'N': [(v, w, -.4), (u, w, -.4), (u, w, h), (v, w, h)], 'S': [(u, -w, -.4), (v, -w, -.4), (v, -w, h), (u, -w, h)],
             'E': [(w, -v, -.4), (w, -u, -.4), (w, -u, h), (w, -v, h)], 'W': [(-w, -u, -.4), (-w, -v, -.4), (-w, -v, h), (-w, -u, h)]}[side]
        quad(*q, rgb, s)
        n = int((v - u) // 4.2)                                              # small back windows
        for fl in range(1, int(h // 3.4)):
            for k in range(n):
                if (k * 7 + fl * 3 + int(u)) % 5 == 0:
                    continue
                m, z = u + (v - u) * (k + .5) / n, fl * 3.35 + .9
                o = w + .03
                q = {'N': [(m + .55, o, z), (m - .55, o, z), (m - .55, o, z + 1.5), (m + .55, o, z + 1.5)], 'S': [(m - .55, -o, z), (m + .55, -o, z), (m + .55, -o, z + 1.5), (m - .55, -o, z + 1.5)],
                     'E': [(o, -m - .55, z), (o, -m + .55, z), (o, -m + .55, z + 1.5), (o, -m - .55, z + 1.5)], 'W': [(-o, -m + .55, z), (-o, -m - .55, z), (-o, -m - .55, z + 1.5), (-o, -m + .55, z + 1.5)]}[side]
                quad(*q, (120, 140, 150), GLASS)
    # land: a strip behind the block, then wide plains to the south, the east and the west
    g, pv = TRUE[GRASS], (112, 110, 106)
    for m in (-1, 1):
        flat(*((6, 61.9, 76.6, 65.8) if m > 0 else (-43.5, 61.9, -6, 65.8)), -.06, TRUE[DIRT], DIRT)
    flat(-62, 61.9, -43.5, 63.5, -.06, TRUE[DIRT], DIRT)
    flat(-900, -900, -62, 63.5, -.08, pv, PAVING); flat(62, -900, 950, 61.9, -.08, pv, PAVING); flat(-62, -900, 62, -62, -.08, pv, PAVING)
    flat(76.5, 61.9, 950, 300, -.09, pv, PAVING); flat(76.5, 300, 950, 372, -.09, g, GRASS)
    flat(-900, 63.5, -205.8, 279, -.3, g, GRASS)
    for x0, x1, y, z0 in ((-131, -43.5, 63.5, -.06), (76.5, 950, 372, -.09), (-900, -205.8, 279, -.3)):   # quay walls
        quad((x1, y, -9), (x0, y, -9), (x0, y, z0), (x1, y, z0), (118, 112, 104), CONCRETE)
    flat(76.4, 136.4, 950, 145.6, -.02, TRUE[ASPHALT], ASPHALT)               # the main road and the runway go on
    flat(76.4, 344.2, 700, 357.8, .28, TRUE[TARMAC], TARMAC)
    quad((76.4, 344.2, -.1), (700, 344.2, -.1), (700, 344.2, .28), (76.4, 344.2, .28), TRUE[PAVING], CONCRETE)
    flat(-900, 136.4, -205.6, 145.6, -.02, TRUE[ASPHALT], ASPHALT)
    # hills beyond the farm
    rng = np.random.default_rng(12)
    X, Y = np.meshgrid(np.linspace(-880, -240, 26), np.linspace(-200, 278, 20))
    k = [(rng.uniform(-840, -480), rng.uniform(-180, 260), rng.uniform(60, 130), rng.uniform(6, 17)) for _ in range(16)]
    Z = sum(h * np.exp(-((X - x) ** 2 + (Y - y) ** 2) / (2 * r * r)) for x, y, r, h in k) * np.clip((-300 - X) / 260, 0, 1) ** 1.5 - .6
    for j in range(X.shape[0] - 1):
        for i in range(X.shape[1] - 1):
            quad(*[(X[a, b], Y[a, b], Z[a, b]) for a, b in ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))], (76, 90, 54), GRASS)
    # towers far away in the east
    for i in range(30):
        x, y = (round(v / WIDE) * WIDE for v in (96 + 26 * (i % 5) + rng.uniform(-5, 5), 70 + 38 * (i // 5) + rng.uniform(-7, 7)))
        w, d, h = WIDE * rng.integers(4, 8), WIDE * rng.integers(4, 8), FLOOR * int(rng.integers(5, 23) * (1 if y < 230 else .45)) + .4
        if 128 < y + d and y < 154:
            y = WIDE * 54 if y > 141 else WIDE * 43 - d
        if y + d > 296:
            continue
        rgb = [(150, 140, 126), (128, 134, 142), (156, 122, 100), (112, 118, 126), (166, 158, 146)][rng.integers(5)]
        block(x, y, x + w, y + d, -.1, h, rgb, WINDOWS)
        block(x + w * .3, y + d * .3, x + w * .62, y + d * .6, h, h + 2.6, rgb, CONCRETE)
    T = np.array(tri, float)
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    n /= np.linalg.norm(n, axis=1)[:, None]
    P.append(T); N.append(np.repeat(n[:, None], 3, 1)); C.append(np.array(col)); S.append(np.array(sur))


if __name__ == '__main__':
    parts = load()
    leaf = [p for p in parts if p[0] in LEAF]
    rest, posts = [], []
    named = {a for a, b in CROWN | TRUNK | {LAMPPOST}}
    for name, c, v, f in parts:                                              # take the plants and lamp posts out of the mixed materials
        if name in LEAF or name == 'material_60':
            continue
        if name in named:
            lab = islands(v, f)[f[:, 0]]
            u, inv, cnt = np.unique(lab, return_inverse=True, return_counts=True)
            order, start = np.argsort(inv, kind='stable'), np.concatenate([[0], np.cumsum(cnt)])
            keep = np.ones(len(f), bool)
            crown = []
            for a, n in enumerate(cnt):
                key, mine = (name, int(n)), order[start[a]:start[a + 1]]
                if key == LAMPPOST:
                    q = v[f[mine].reshape(-1)]
                    posts.append([*(q.min(0) + q.max(0))[:2] / 2, 0 if np.ptp(q[:, 0]) > np.ptp(q[:, 1]) else 1])
                elif key in CROWN:
                    crown.append(mine)
                elif key not in TRUNK:
                    continue
                keep[mine] = False
            if crown:
                leaf.append((name, c, v, f[np.concatenate(crown)]))
            f = f[keep]
        if len(f):
            rest.append((name, c, v, f))
    print('CITY lamp posts', len(posts))
    print('CITY faces', sum(len(p[3]) for p in rest), 'leaves', sum(len(p[3]) for p in leaf))

    # ---- trees: every clump of leaves becomes a place for one of the game's own trees
    spots = []
    for name, c, v, f in leaf:
        if name == 'material_33':
            continue
        lab = islands(v, f)
        for l in np.unique(lab[f[:, 0]]):
            q = v[lab == l]
            lo, hi = q.min(0), q.max(0)
            if (hi - lo).max() > .8:
                spots.append([*(lo + hi)[:2] / 2, lo[2], hi[2], max(hi[0] - lo[0], hi[1] - lo[1]) / 2])
    spots = np.array(spots)
    spots = spots[np.argsort(-spots[:, 4])]
    trees = []
    grid = {}
    for x, y, lo, hi, r in spots:
        k = (int(x // 3), int(y // 3))
        hit = None
        for a in range(-1, 2):
            for b in range(-1, 2):
                for t in grid.get((k[0] + a, k[1] + b), []):
                    if math.hypot(t[0] - x, t[1] - y) < max(1.1, t[4] * .8):
                        hit = t
        if hit:
            hit[2], hit[3] = min(hit[2], lo), max(hit[3], hi)
        else:
            t = [x, y, lo, hi, r]
            grid.setdefault(k, []).append(t)
            trees.append(t)
    trees = np.array(trees)
    print('CITY trees', len(trees), 'height', np.percentile(trees[:, 3], [5, 50, 95]).round(1), 'radius', np.percentile(trees[:, 4], [5, 50, 95]).round(2))

    # ---- faces
    P, N, C, S = [], [], [], []
    for name, c, v, f in rest:
        if name == 'material_3':                                            # lawns lie a hand below the road in the pack: lift them to its edge
            v[(v[:, 2] > -.27) & (v[:, 2] < -.12), 2] = -.03
        for y, z, px, way in ((100.63, 1.07, -4.1, 1), (86.72, 2.8, 3.3, -1)):     # the arms of the level crossing stand open
            arm = (np.abs(v[:, 1] - y) < .07) & (np.abs(v[:, 2] - z) < .16) & (v[:, 0] > -4.33) & (v[:, 0] < 3.51)
            if name == '__1__13' and arm.any():
                dx, dz = (v[arm, 0] - px) * way, v[arm, 2] - z
                a = math.radians(81)
                v[arm, 0], v[arm, 2] = px + way * (dx * math.cos(a) - dz * math.sin(a)), z + dx * math.sin(a) + dz * math.cos(a)
        p, n = tidy(v, f)
        fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        ar = np.linalg.norm(fn, axis=1) / 2
        up = fn[:, 2] / np.maximum(ar * 2, 1e-9)
        zc = p[:, :, 2].mean(1)
        keep = (ar > 1e-5) & ~((up < -.7) & (zc < .6))                      # nobody sees the underside of a pavement
        p, n, up, zc = p[keep], n[keep], up[keep], zc[keep]
        k = KIND.get(name, PLAIN)
        s = np.full(len(p), k)
        if k in (PLASTER, CONCRETE, BRICK, PLAIN, SHEET, PAVING):
            s[(up > .8) & (zc > 3.2)] = ROOF
        if k == DIRT:
            s[np.abs(up) < .5] = WOOD
        if k == GLASS:
            s[np.abs(up) > .8] = PLAIN
        kerb = np.zeros(len(p), bool)
        if name == '__1__13':                                               # paint on the road is thin, kerbs stand higher
            low = p[:, :, 2].max(1) < 1.2
            s[low & (up > .9)] = PAVING
            s[low & (up <= .9) & (np.ptp(p[:, :, 2], axis=1) < .4)] = CONCRETE
            paint = np.where((up > .9) & (zc > -.03) & (zc < .055))[0]
            s[paint] = PLAIN
            if len(paint):                                                  # painted marks are short, the white edges of the streets are kerb stones
                lab = islands(p[paint].reshape(-1, 3), np.arange(len(paint) * 3).reshape(-1, 3))[::3]
                for l in np.unique(lab):
                    m = paint[lab == l]
                    d = np.ptp(p[m].reshape(-1, 3), axis=0)
                    if max(d[0], d[1]) > 7.5:
                        s[m] = CONCRETE
                        kerb[m] = True
        if name == 'material_55':
            s[:] = LAMP
        if name == '_14_0':
            slab = (np.abs(p[:, :, 0].mean(1) + 21) < 16) & (np.abs(p[:, :, 1].mean(1) - 207) < 10)      # the slab tower by the cross street
            s[(zc > 4.5) & (np.abs(up) < .2) & slab] = GLASS
        P.append(p); N.append(n); S.append(s)
        g = np.asarray(c, float)
        g = np.clip(g.mean() + (g - g.mean()) * 1.35, 0, 1) * .66             # deeper and a little darker than the pack
        col = np.repeat(srgb(g)[None], len(p), 0)
        for t, q in TRUE.items():
            col[s == t] = np.array(q) / 255.
        col[(s == CONCRETE) & (name == '__1__13')] = np.array(TRUE[PAVING]) / 255.
        col[kerb] = np.array((164, 158, 150)) / 255.
        col[s == LAMP] = (1, .82, .56)
        C.append(col)
    extra(P, N, C, S)
    P, N, C, S = np.concatenate(P), np.concatenate(N), np.concatenate(C), np.concatenate(S)
    keep = np.ones(len(P), bool)
    for a0, b0, a1, b1 in CARS:
        keep &= ~((P[:, :, 0] > a0) & (P[:, :, 0] < a1) & (P[:, :, 1] > b0) & (P[:, :, 1] < b1) & (P[:, :, 2] < 2.4)).all(1) | (P[:, :, 2].max(1) < .06)
    P, N, C, S = P[keep], N[keep], C[keep], S[keep]
    P, N, C, S = fit_windows(P, N, C, S)
    print('CITY after melting', len(P))
    ids, cnt = np.unique(S, return_counts=True)
    print('CITY surfaces', dict(zip(ids.tolist(), cnt.tolist())))

    # ---- places people can reach, and what is in the way
    x0, y0, x1, y1 = -206., 50., 77., 372.
    W, H = int((x1 - x0) / R), int((y1 - y0) / R)
    bvh = BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist(), epsilon=0.)
    down, high = Vector((0, 0, -1)), Vector((0, 0, 1))
    ground, top, kind = np.full((H, W), -9.), np.zeros((H, W)), np.full((H, W), 255, np.uint8)
    for j in range(H):
        for i in range(W):
            x, y = x0 + (i + .5) * R, y0 + (j + .5) * R
            p, n, t, d = bvh.ray_cast(Vector((x, y, 200.)), down)
            if p is not None:
                top[j, i] = p.z
            z = 2.3                                                         # the highest thing a foot can stand on, with room for a person above it
            for _ in range(8):
                p, n, t, d = bvh.ray_cast(Vector((x, y, z)), down)
                if p is None:
                    break
                if n.z > .55:
                    a = bvh.ray_cast(Vector((x, y, p.z + .06)), high, 1.75)[0]
                    if a is None:
                        ground[j, i], kind[j, i] = p.z, S[t]
                        break
                z = p.z - .01
    print('CITY ground levels', np.percentile(ground[ground > -5], [1, 25, 50, 75, 99]).round(2), 'empty', (ground < -5).mean().round(3))
    fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    ar = np.linalg.norm(fn, axis=1) / 2
    steep = np.abs(fn[:, 2]) / np.maximum(2 * ar, 1e-9) < .8
    low = (P[:, :, 2].min(1) < 3.4) & (P[:, :, 2].max(1) > .4)
    wall = np.zeros((H, W), bool)
    rng = np.random.default_rng(3)
    for p, a in zip(P[steep & low], ar[steep & low]):
        # cut the face down to the band between knee and chest first, so tall walls get their points where they count
        poly = [tuple(q) for q in p]
        for lim, sg in ((3.2, 1), (-.4, -1)):
            out = []
            for k in range(len(poly)):
                q, r = poly[k], poly[(k + 1) % len(poly)]
                dq, dr = sg * (lim - q[2]), sg * (lim - r[2])
                if dq >= 0:
                    out.append(q)
                if dq * dr < 0:
                    s = dq / (dq - dr)
                    out.append(tuple(q[m] + (r[m] - q[m]) * s for m in range(3)))
            poly = out
            if len(poly) < 3:
                break
        for k in range(1, len(poly) - 1):
            a0, b0, c0 = np.array(poly[0]), np.array(poly[k]), np.array(poly[k + 1])
            s = np.linalg.norm(np.cross(b0 - a0, c0 - a0)) / 2
            n = int(min(30000, 5 + s / .015))
            r1, r2 = np.sqrt(rng.random(n)), rng.random(n)
            q = a0 * (1 - r1)[:, None] + b0 * (r1 * (1 - r2))[:, None] + c0 * (r1 * r2)[:, None]
            i, j2 = ((q[:, 0] - x0) / R).astype(int), ((q[:, 1] - y0) / R).astype(int)
            ok = (i >= 0) & (j2 >= 0) & (i < W) & (j2 < H)
            q, i, j2 = q[ok], i[ok], j2[ok]
            g = np.maximum(ground[j2, i], -.3)
            m = (q[:, 2] > g + .45) & (q[:, 2] < g + 1.65)
            wall[j2[m], i[m]] = True
    # walk outwards from the block's north street: whatever cannot be reached is solid
    from collections import deque
    si, sj = int((0 - x0) / R), int((51 - y0) / R)
    free = ~wall & (ground > -2.)
    seen = np.zeros((H, W), bool)
    seen[sj, si] = True
    dq = deque([(sj, si)])
    while dq:
        a, b = dq.popleft()
        for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            e, f = a + da, b + db
            if 0 <= e < H and 0 <= f < W and not seen[e, f] and free[e, f] and abs(ground[e, f] - ground[a, b]) < .45:
                seen[e, f] = True
                dq.append((e, f))
    print('CITY reachable', seen.mean().round(3), 'walls', wall.mean().round(3))
    solid = ~seen
    near = seen.copy()                                                      # solid cells only matter next to a place where somebody can stand
    for _ in range(5):
        near[1:] |= near[:-1]; near[:-1] |= near[1:]; near[:, 1:] |= near[:, :-1]; near[:, :-1] |= near[:, 1:]
    cls = np.zeros((H, W), np.uint8)
    hgt = np.where(wall | (top > .6), np.maximum(top, .9), 1.1)
    HT = (0, 1.1, 2.6, 6., 20., 80.)
    cls[solid & near] = 1 + np.digitize(hgt, (1.35, 3.2, 8., 30.))[solid & near]
    cls[solid & near & (ground < -2.) & ~wall & (top < 1.4)] = 1             # an unseen railing along the water
    boxes, used = [], np.zeros((H, W), bool)
    for j in range(H):
        for i in range(W):
            c = cls[j, i]
            if not c or used[j, i]:
                continue
            w = 1
            while i + w < W and cls[j, i + w] == c and not used[j, i + w]:
                w += 1
            h = 1
            while j + h < H and (cls[j + h, i:i + w] == c).all() and not used[j + h, i:i + w].any():
                h += 1
            used[j:j + h, i:i + w] = True
            boxes.append((i, j, w, h, c))
    print('CITY boxes', len(boxes))

    # ---- how much sky each piece of ground sees: soft shade along walls and between tall houses
    g0, t0 = np.maximum(ground, -.4), np.where(top > 90, 90, top)
    sky = np.zeros((H, W))
    for k in range(16):
        ax, ay = math.cos(k * math.pi / 8), math.sin(k * math.pi / 8)
        rise = np.zeros((H, W))
        for d in (.5, 1, 1.5, 2.2, 3, 4, 5.5, 7.5, 10, 14, 19, 26):
            jj, ii = np.clip(np.arange(H)[:, None] + int(round(ay * d / R)), 0, H - 1), np.clip(np.arange(W)[None] + int(round(ax * d / R)), 0, W - 1)
            rise = np.maximum(rise, (t0[jj, ii] - g0) / d)
        s = np.maximum(rise, 0)
        sky += 1 - .9 * (s / np.sqrt(1 + s * s))
    sky = sky / 16 * np.where(top - ground > 2.2, .55, 1)
    from scipy.ndimage import gaussian_filter
    sky = gaussian_filter(np.where(ground < -5, 1, sky), 1.1)

    # ---- chunks
    mid = P.mean(1)
    cx, cy = np.floor(mid[:, 0] / CELL).astype(int), np.floor(mid[:, 1] / CELL).astype(int)
    away = (P[:, :, 0].min(1) < -212) | (P[:, :, 0].max(1) > 82) | (P[:, :, 1].min(1) < -62.5) | (P[:, :, 1].max(1) > 376)
    cx[away], cy[away] = 99, 99
    from scipy.ndimage import label
    lab, count = label(top > 5.5)
    size = np.bincount(lab.reshape(-1))
    TINT = np.array([(1.0, .97, .92), (.93, .80, .66), (.78, .82, .74), (.74, .80, .88), (.90, .70, .60), (.98, .90, .72), (.80, .76, .74), (.86, .74, .70), (.70, .74, .78), (.94, .86, .80)]) ** 1.2
    pick = np.random.default_rng(8).permutation(max(count + 1, 40)) % len(TINT)
    m = P.mean(1) - np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) / np.maximum(np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1), 1e-9)[:, None] * .6
    ii, jj = np.clip(((m[:, 0] - x0) / R).astype(int), 0, W - 1), np.clip(((m[:, 1] - y0) / R).astype(int), 0, H - 1)
    b = lab[jj, ii]
    ok = (b > 0) & (size[b] > 260) & np.isin(S, (PLASTER, CONCRETE, WINDOWS, SHEET, PLAIN)) & (np.ptp(C, axis=1) < .12) & (P[:, :, 0].max(1) < 78)
    C[ok] = np.clip(C[ok] * TINT[pick[b[ok]]] * np.where(np.arange(len(P)) % 1 == 0, .96, 1)[ok][:, None], 0, 1)
    print('CITY buildings', int((size > 260).sum()) - 1)
    pk = Pack()
    chunks, total = [], 0
    fan = []                                                                # directions spread over the half ball above a surface
    for k in range(11):
        a, r = k * 2.39996, math.sqrt((k + .5) / 11)
        fan.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    for key in sorted(set(zip(cx.tolist(), cy.tolist()))):
        k = (cx == key[0]) & (cy == key[1])
        n = int(k.sum())
        rows = np.concatenate([np.round(P[k].reshape(-1, 3) * 500), np.round(N[k].reshape(-1, 3) * 100), np.round(np.repeat(C[k], 3, 0) * 255), np.repeat(S[k], 3)[:, None]], 1).astype(np.int32)
        u, first, inv = np.unique(rows, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        seq = inv[np.sort(np.unique(inv, return_index=True)[1])]            # points in the order the triangles use them
        new = np.empty(len(u), int)
        new[seq] = np.arange(len(seq))
        u, idx = u[seq], new[inv]
        ao = np.full(len(u), 255, np.uint8)
        if key != (99, 99):
            for i, row in enumerate(u):
                q, m = Vector(row[:3] / 500.), Vector(row[3:6] / 100.)
                if (m.z > .8 and q.z < 1.6) or m.length < .5:
                    continue
                m.normalize()
                a = m.orthogonal().normalized()
                b = m.cross(a)
                q += m * .05
                s = 0.
                for f0, f1, f2 in fan:
                    d = bvh.ray_cast(q, a * f0 + b * f1 + m * f2, 6.)[3]
                    if d is not None:
                        s += 1 - d / 6.
                ao[i] = int(255 * max(.25, 1 - .95 * s / 11))
        q, s, o = quant(u[:, :3] / 500.)
        name = 'c%d' % len(chunks)
        pk.add(name + '.p', q, 3, True)
        pk.add(name + '.n', np.clip(np.round(u[:, 3:6] * 1.27), -127, 127).astype(np.int8), 3, True)
        pk.add(name + '.c', np.concatenate([u[:, 6:9].astype(np.uint8), ao[:, None]], 1), 4, True)
        pk.add(name + '.s', u[:, 9].astype(np.uint8), 1)
        pk.add(name + '.i', idx.astype(np.uint16 if len(u) < 65536 else np.uint32), 3, True)
        chunks.append({'s': s, 'o': o, 'n': n, 'far': key == (99, 99)})
        total += len(u)
    print('CITY chunks', len(chunks), 'points', total, 'largest', max(c['n'] for c in chunks))

    # ---- trees stand on the ground under them
    for t in trees:
        g = bvh.ray_cast(Vector((t[0], t[1], max(t[2], .4) + .3)), down)[0]
        t[2] = g.z if g is not None and g.z > -7 else t[2]
    trees = np.array([t for t in trees if t[3] - t[2] > .5])

    # ---- lamps: where the pack had them, then along the streets; every arm points at the road
    def at(m, x, y, no):
        i, j = int((x - x0) / R), int((y - y0) / R)
        return m[j, i] if 0 <= i < W and 0 <= j < H else no
    want = [(a, b) for a, b, c in posts] + [(4.9, 63.6), (-4.9, 75.), (4.9, 80.), (-6., 97.), (-21.8, 331.4), (-21.8, 343.4)]
    for k in range(30):
        y = 101 + k * 11
        want += [((-4.4 if k % 2 else 4.4), y), ((17.2 if k % 2 else 24.6), y), ((53.2 if k % 2 else 61.5), y)]
        want += [((-5. if k % 2 else 4.6), y), ((16.6 if k % 2 else 24.2), y + 4), ((52.8 if k % 2 else 60.9), y + 4)]
    for k in range(26):
        x = -198 + k * 11
        want += [(x, 135.2 if k % 2 else 147.), (x, 222. if k % 2 else 230.4), (x, 291.2)]
    lamps = []
    want = [(x, y) for x, y in want if not (abs(x + 4.4) < 1 and y > 325)]      # the jet needs its room in front of the hangars
    for x, y in want:
        if at(kind, x, y, 255) in (255, ASPHALT, TARMAC, GLASS) or any(math.hypot(x - a, y - b) < 12.5 for a, b, *_ in lamps):
            continue
        yaw = next((k for k in (0, 2, 1, 3) if at(kind, x + 2.2 * (1, 0, -1, 0)[k], y + 2.2 * (0, 1, 0, -1)[k], 255) in (ASPHALT, TARMAC)), None)
        if yaw is None or not at(seen, x, y, False):
            continue
        lamps.append([round(float(x), 2), round(float(y), 2), round(float(at(ground, x, y, 0)), 2), yaw])
    globes = []
    for name, c, v, f in rest:
        if name == 'material_55':
            lab = islands(v, f)
            for l in np.unique(lab[f[:, 0]]):
                q = v[lab == l]
                globes.append([round(float(x), 2) for x in (q.min(0) + q.max(0)) / 2])
    print('CITY lamps', len(lamps), 'globes', len(globes))
    pk.add('boxes', np.array(boxes, np.int16), 5, True)
    pk.add('ground', np.clip(np.round(ground * 50), -127, 127).astype(np.int8), 1, True)
    pk.add('kind', np.where(seen, kind, 255).astype(np.uint8), 1)
    pk.add('sky', np.clip(np.round(sky * 255), 0, 255).astype(np.uint8), 1, True)
    pk.add('trees', np.round(trees * 50).astype(np.int16), 5, True)

    # ---- the map: one pixel per cell
    COL = {ASPHALT: (74, 78, 86), PAVING: (122, 124, 128), GRASS: (66, 88, 62), DIRT: (98, 84, 66), TARMAC: (62, 66, 74), WOOD: (110, 92, 70)}
    m = np.zeros((H, W, 3), np.uint8)
    m[:] = (60, 78, 58)
    for k, v in COL.items():
        m[kind == k] = v
    m[ground < -2.] = (46, 84, 112)
    m[(top > 2.6) & (solid | (top > 4))] = (168, 160, 146)
    m[(top > 12)] = (196, 186, 168)
    im = Image.fromarray(m[::-1])
    im.save(os.path.join(OUT, 'citymap.png'), optimize=True)
    pk.meta = {'chunks': chunks, 'grid': [x0, y0, W, H, R], 'heights': HT, 'layers': 14, 'lamps': lamps, 'globes': globes}
    pk.save(os.path.join(OUT, 'city2.pack'))
    pickle.dump((P.astype(np.float32), S.astype(np.uint8), C.astype(np.float32), seen, ground, top), open('/tmp/city_final.pkl', 'wb'))
    print('CITY_DONE')
