"""Vans, trucks, buses, planes and the helicopter, made light for the game.

  blender -b -P tools/fleet.py -- <folder with the supplied files>     ->  assets/fleet.pack, assets/bus.webp, assets/air.webp

The files (veh7.glb, veh3.blend, crj.glb, airplane.glb, heli.glb) are the ones named in CREDITS.md. They are not part of this repository.
Every body is stored with its wheels taken off, front towards +z, standing on y = 0, middle at 0. Wheels are drawn on their own so they can turn."""
import io, json, math, os, struct, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.expanduser('~/work/py')]
import bpy
import numpy as np
from PIL import Image
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pack import Pack, quant

SRC = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.expanduser('~/work/in')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
GLASS, LAMP, PAINT, DULL, METAL, GRID = 14, 30, 92, 190, 120, 255                # how rough a surface is, 0..255; GRID also means: the picture decides, and can cut holes
# In the pictures the fourth channel is how rough the surface is, squeezed into 64..255 (browsers lose colours below that); 0 is a hole.
squeeze = lambda r: int(64 + r * 191 / 255)

# ---------------------------------------------------------------- reading .glb files
def glb(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def accessor(j, b, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    T = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
    k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; size = np.dtype(T).itemsize
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); s = bv.get('byteStride', 0) or k * size; n = a['count']
    return np.lib.stride_tricks.as_strided(np.frombuffer(b, T, offset=o, count=((n - 1) * s) // size + k), (n, k), (s, size)).copy()


def image(j, b, i):
    bv = j['bufferViews'][j['images'][i]['bufferView']]; o = bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[o:o + bv['byteLength']]))


def places(j):
    out = {}
    def local(nd):
        if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
        m = np.diag(list(nd.get('scale', (1, 1, 1))) + [1.])
        if 'rotation' in nd:
            x, y, z, w = nd['rotation']; r = np.eye(4)
            r[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
            m = r @ m
        t = np.eye(4); t[:3, 3] = nd.get('translation', (0, 0, 0)); return t @ m
    def go(n, p):
        out[n] = p @ local(j['nodes'][n])
        for c in j['nodes'][n].get('children', []): go(c, out[n])
    for r in j['scenes'][j.get('scene', 0)]['nodes']: go(r, np.eye(4))
    return out


def parts(path):
    """Every mesh of a file as triangles: name, material, corner positions, normals and picture coordinates."""
    j, b = glb(path); W = places(j)
    for i, n in enumerate(j['nodes']):
        if 'mesh' not in n: continue
        m = W[i]; nm = np.linalg.inv(m[:3, :3]).T
        for pr in j['meshes'][n['mesh']]['primitives']:
            t = accessor(j, b, pr['indices']).reshape(-1, 3).astype(int); at = pr['attributes']
            p = accessor(j, b, at['POSITION']).astype(float) @ m[:3, :3].T + m[:3, 3]; q = accessor(j, b, at['NORMAL']).astype(float) @ nm.T
            q /= np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]
            uv = accessor(j, b, at['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in at else np.zeros((len(p), 2))
            if np.linalg.det(m[:3, :3]) < 0: t = t[:, ::-1]
            yield n['name'], pr.get('material', 0), p[t], q[t], uv[t]


# ---------------------------------------------------------------- reading Blender objects
def triangles(obs, uvs=True):
    """World-space triangles of objects in the game's axes: x, z, -y."""
    dep = bpy.context.evaluated_depsgraph_get(); out = []
    for o in obs:
        e = o.evaluated_get(dep); me = e.to_mesh(); me.calc_loop_triangles(); n = len(me.loop_triangles)
        if not n: continue
        L = np.empty(n * 3, int); me.loop_triangles.foreach_get('loops', L); Vi = np.empty(n * 3, int); me.loop_triangles.foreach_get('vertices', Vi); Mi = np.empty(n, int); me.loop_triangles.foreach_get('material_index', Mi)
        P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); N = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
        U = np.zeros(len(me.loops) * 2)
        if uvs and me.uv_layers.active: me.uv_layers.active.data.foreach_get('uv', U)
        U = U.reshape(-1, 2); U = np.c_[U[:, 0], 1 - U[:, 1]]
        m = np.array(o.matrix_world); p = P @ m[:3, :3].T + m[:3, 3]; q = N @ np.linalg.inv(m[:3, :3]); q /= np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]
        T = (p[Vi].reshape(-1, 3, 3), q[L].reshape(-1, 3, 3), U[L].reshape(-1, 3, 2))
        if np.linalg.det(m[:3, :3]) < 0: T = tuple(a[:, ::-1] for a in T)
        names = [s.name if s else '' for s in o.data.materials] or ['']
        out.append((o.name, [names[min(k, len(names) - 1)] for k in Mi], T[0][..., [0, 2, 1]] * (1, 1, -1), T[1][..., [0, 2, 1]] * (1, 1, -1), T[2]))
        e.to_mesh_clear()
    return out


def seen_from_outside(P, dirs=72, grid=230):
    """Which triangles can be seen at all from somewhere outside. Everything else is thrown away."""
    v = P.reshape(-1, 3); tree = BVHTree.FromPolygons([tuple(x) for x in v], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(P))]); hit = np.zeros(len(P), bool)
    lo, hi = v.min(0), v.max(0); mid = (lo + hi) / 2; rad = float(np.linalg.norm(hi - lo)) / 2
    for k in range(dirs):
        y = 1 - 2 * (k + .5) / dirs; r = math.sqrt(1 - y * y); a = k * 2.399963; d = np.array((r * math.cos(a), y, r * math.sin(a)))
        s = np.cross(d, (0, 1, 0) if abs(y) < .9 else (1, 0, 0)); s /= np.linalg.norm(s); t = np.cross(d, s)
        w = (v - mid) @ np.c_[s, t]; a0, b0 = w.min(0); a1, b1 = w.max(0); D = Vector(-d)
        n1 = max(8, int(grid * (a1 - a0) / (2 * rad))); n2 = max(8, int(grid * (b1 - b0) / (2 * rad)))
        for i in range(n1):
            o = mid + d * rad * 1.5 + s * (a0 + (a1 - a0) * (i + .5) / n1)
            for j in range(n2):
                q = tree.ray_cast(Vector(o + t * (b0 + (b1 - b0) * (j + .5) / n2)), D)
                if q[2] is not None: hit[q[2]] = True
    return hit


def simplify(ob, faces):
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1., faces / max(1, len(ob.data.polygons))); m.use_collapse_triangulate = True


# ---------------------------------------------------------------- writing
pk = Pack(); pk.meta = {'geo': {}, 'types': {}}
srgb = lambda c: np.where(np.asarray(c) <= .0031308, np.asarray(c) * 12.92, 1.055 * np.maximum(np.asarray(c), 0) ** (1 / 2.4) - .055)


def put(name, P, N, U, C, group):
    """P N U per corner, C one colour (r g b rough, 0..255) per triangle or per corner. U in 0..1 of the group's picture."""
    if C.ndim == 2: C = np.repeat(C[:, None], 3, 1)
    p, s, o = quant(P.reshape(-1, 3)); n = np.round(N.reshape(-1, 3) * 127).astype(np.int8); u = np.round(np.clip(U.reshape(-1, 2), 0, 1) * 65535).astype(np.uint16); c = np.clip(np.round(C.reshape(-1, 4)), 0, 255).astype(np.uint8)
    key = np.c_[p.astype(np.int32), n.astype(np.int32), u.astype(np.int32), c.astype(np.int32)]
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.reshape(-1)
    t = back.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    seen = np.full(len(first), -1); order = []                                  # corners in the order they are first used: reads fast and packs small
    for v in t.reshape(-1):
        if seen[v] < 0: seen[v] = len(order); order.append(v)
    f = first[np.array(order)]; idx = seen[t].astype(np.uint16 if len(order) < 65536 else np.uint32)
    pk.add(name + '.p', p[f], 3, True); pk.add(name + '.n', n[f], 3, True); pk.add(name + '.u', u[f], 2, True); pk.add(name + '.c', c[f], 4, True); pk.add(name + '.i', idx, 3, True)
    pk.meta['geo'][name] = {'s': s, 'o': o, 'g': group}
    print('FLEET %-12s %6d tris %6d points %s' % (name, len(t), len(f), np.round(np.ptp(P.reshape(-1, 3), axis=0), 2)))


# ---------------------------------------------------------------- vans: flat colours, no picture needed
VANS = {1: 'turbine', 2: 'ambulance', 3: 'panel', 4: 'bank', 5: 'workvan', 6: 'gang', 7: 'rig', 8: 'police', 9: 'panelhigh', 10: 'agent', 11: 'tow', 12: 'riot', 13: 'flatbed', 14: 'box', 15: 'boxlong', 17: 'fridge',
        18: 'cage', 19: 'minibus', 20: 'crew', 21: 'crewpick', 22: 'flatbed2', 23: 'chassis', 24: 'pickup', 25: 'shuttle', 26: 'policebus', 79: 'trailer'}
WHITE = ((3 + .25) / 4, (3 + .25) / 4)                                           # a plain white spot in the bus picture
R2 = lambda v: [round(float(x), 3) for x in v]


def vans():
    j, b = glb(os.path.join(SRC, 'veh7.glb')); pal = np.array(image(j, b, 0).convert('RGB')); H, Wd = pal.shape[:2]
    bodies, grids, wheels = {}, {}, []
    for name, mat, P, N, U in parts(os.path.join(SRC, 'veh7.glb')):
        c = U.mean(1) % 1; col = pal[np.clip((c[:, 1] * H).astype(int), 0, H - 1), np.clip((c[:, 0] * Wd).astype(int), 0, Wd - 1)].astype(float)
        if name.startswith('van'): (bodies if mat == 0 else grids)[int(name[4:7])] = (P, N, U, col)
        elif len(P) in (584, 776, 878): wheels.append((len(P), (P.reshape(-1, 3).min(0) + P.reshape(-1, 3).max(0)) / 2, P, N, col, np.ptp(P[..., 0])))
    kinds = {}
    for num, name in VANS.items():
        P, N, U, col = bodies[num]; lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); mid = (lo + hi) / 2; half = (hi - lo) / 2
        mine = [w for w in wheels if abs(w[1][0] - mid[0]) < half[0] + .2 and abs(w[1][2] - mid[2]) < half[2] + .2]
        down = min(w[2][..., 1].min() for w in mine); shift = np.array((mid[0], down, mid[2])); P = P - shift; r = np.mean([np.ptp(w[2][..., 1]) for w in mine]) / 2
        axles = []
        for z in sorted({round(float(w[1][2] - mid[2]), 1) for w in mine}, reverse=True):
            w = [w for w in mine if abs(w[1][2] - mid[2] - z) < .12 and w[1][0] > mid[0]][0]; axles.append([round(float(w[1][2] - mid[2]), 3), round(float(w[1][0] - mid[0]), 3), 'w%d' % w[0]])
            if w[0] not in kinds: kinds[w[0]] = w
        lum = col.max(1); sat = np.ptp(col, axis=1); rough = np.full(len(P), PAINT, float); rough[lum < 40] = DULL
        glass = (np.abs(col - 54).max(1) < 6) | ((lum < 60) & (P[..., 1].mean(1) > 1.25) & (np.abs(N[:, 0, 1]) < .75) & (lum > 20)); rough[glass] = GLASS; col = np.where(glass[:, None], col * .55, col)
        white = np.abs(col - (255, 255, 253)).max(1) < 2; red = np.abs(col - (128, 22, 0)).max(1) < 6; amber = np.abs(col - (255, 143, 31)).max(1) < 6; rough[white | red | amber] = LAMP
        m = P.mean(1); L = float(half[2])
        def spot(mask, sel, other):
            k = mask & sel & (m[:, 0] > .2); return R2(m[k].mean(0)) if k.any() else other
        head = spot(white, m[:, 2] > L - .7, [.78, .95, L - .12]); tail = spot(red, m[:, 2] < -L + .6, [.95, 1.05, -L + .05])
        blue = (col[:, 2] > 60) & (col[:, 0] < 40) & (m[:, 1] > 1.9) & (sat > 60); top = (P[..., 1].max())
        beacon = None
        if num in (2, 8, 10, 12, 26) and blue.any():
            k = blue & (m[:, 2] > 0); beacon = R2(m[k].mean(0)) + [round(float(np.abs(m[k][:, 0]).max()), 2)]
        UV = np.tile(np.array(WHITE), (len(P), 3, 1)); C = np.c_[col, rough]
        if num in grids:
            Pg, Ng, Ug, cg = grids[num]; print('FLEET grid', name, Ug.reshape(-1, 2).min(0), Ug.reshape(-1, 2).max(0))
            Pg = Pg - shift; w = Ug.reshape(-1, 2); Ug = (Ug - w.min(0)) / np.maximum(1, np.ptp(w, axis=0)); Ug = np.array(((3 + .5) / 4, 3 / 4)) + Ug * (.5 / 4)
            back = (Pg[:, ::-1], -Ng[:, ::-1], Ug[:, ::-1])
            P = np.concatenate((P, Pg, back[0])); N = np.concatenate((N, Ng, back[1])); UV = np.concatenate((UV, Ug, back[2])); C = np.concatenate((C, np.tile((26., 26, 26, GRID), (2 * len(Pg), 1))))
        put(name, P, N, UV, C, 'bus')
        cab = min(L, 1.05 + L - 2.1)
        pk.meta['types'][name] = {'len': round(2 * L, 3), 'wid': 2.06, 'hgt': round(float(top), 3), 'r': round(float(r), 3), 'axles': axles, 'head': head, 'tail': tail, 'hood': [0, 1.15, round(L - .5, 2)], 'door': [1.05, 0, round(L - 1.75, 2)], 'beacon': beacon}
    for n, w in kinds.items():
        c = w[1].copy(); P = w[2] - c; col = w[4]; right = w[1][0] < 0
        lum = col.max(1); put('w%d' % n, P * ((1, 1, 1)), w[3], np.tile(np.array(WHITE), (len(P), 3, 1)), np.c_[np.where(lum[:, None] < 20, 16, col), np.where(lum < 40, DULL, METAL)], 'bus')
        print('FLEET wheel', n, 'side of the example', round(float(w[1][0]), 2), np.round(np.ptp(P.reshape(-1, 3), axis=0), 2))


def far_wheel():
    """A wheel for the distance: a black tyre and a grey hub, radius 1, width 1."""
    P, N, C = [], [], []; n = 12
    ring = [(math.cos(i / n * 2 * math.pi), math.sin(i / n * 2 * math.pi)) for i in range(n)]
    def tri(a, b, c, nn, col): P.append((a, b, c)); N.append(nn); C.append(col)
    dark, hub = (16, 16, 16, DULL), (140, 140, 140, METAL)
    for i in range(n):
        (y, z), (y2, z2) = ring[i], ring[(i + 1) % n]
        a, b, c, d = (.5, y, z), (.5, y2, z2), (-.5, y2, z2), (-.5, y, z); q = ((0, y, z), (0, y2, z2))
        tri(a, d, b, (q[0], q[0], q[1]), dark); tri(b, d, c, (q[1], q[0], q[1]), dark)
        X = (1, 0, 0); e, f = (.5, y * .62, z * .62), (.5, y2 * .62, z2 * .62)
        tri(a, b, e, (X, X, X), dark); tri(b, f, e, (X, X, X), dark); tri(e, f, (.42, 0, 0), (X, X, X), hub)
    P, N = np.array(P, float), np.array(N, float); g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); flip = (g * N.mean(1)).sum(1) < 0; P[flip] = P[flip][:, ::-1]; N[flip] = N[flip][:, ::-1]
    put('wfar', P, N, np.tile(np.array(WHITE), (len(P), 3, 1)), np.array(C, float), 'bus')


# ---------------------------------------------------------------- buses: five bodies, three liveries each
BUS = {'coach': ('bus_body', 'bus_wheel_front', ('bus_wheel_rear',)), 'coachlong': ('bus_long_body', 'bus_long_wheel_front', ('bus_long_wheel_rear',)), 'bendy': ('citi_bus_articulated_body', 'city_bus_articulated_front_wheel', ('city_bus_articulated_rear_wheel',)),
       'citybus': ('citi_bus_body', 'city_bus_front_wheel', ('city_bus_rear_wheel',)), 'minicity': ('citi_bus_mini_body', 'city_bus_mini_front_wheel', ('city_bus_mini_rear_wheel',))}


def picture_of(mat, kind):
    """The picture behind one input of a Blender material."""
    b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); s = b.inputs[kind]
    while s.links:
        n = s.links[0].from_node
        if n.type == 'TEX_IMAGE': return n.image
        s = n.inputs[0]
    return None


def pixels(img, size):
    w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); a = (np.clip(a.reshape(h, w, 4)[::-1], 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(a, 'RGBA').resize((size, size), Image.LANCZOS)


def buses():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, 'veh3.blend')); T = 512; atlas = Image.new('RGBA', (T * 4, T * 4), (128, 128, 128, 255)); ob = bpy.data.objects
    find = lambda stem: sorted((o for o in ob if o.type == 'MESH' and o.parent and o.parent.name == stem), key=lambda o: o.name)[0]
    pk.meta['liveries'] = {}
    for k, (name, (body, front, rears)) in enumerate(BUS.items()):
        for v in range(3):
            o = find(body + ('' if v == 0 else '_%03d' % v)); mat = o.data.materials[0]; raw = np.array(pixels(picture_of(mat, 'Base Color'), T)); pane = raw[..., 3] < 215; raw[pane, :3] = (20, 24, 28); col = Image.fromarray(raw[..., :3]); ro = picture_of(mat, 'Roughness'); g = pixels(ro, T).split()[1 if 'metallicRoughness' in ro.name and 'rough' not in ro.name.lower().split('metallicroughness')[-1] else 0] if ro else Image.new('L', (T, T), 110)
            g = np.array(g).astype(int); g[pane] = 14; col.putalpha(Image.fromarray(np.vectorize(lambda x: squeeze(max(14, min(235, x))))(g).astype(np.uint8))); i = k * 3 + v; atlas.paste(col, ((i % 4) * T, (i // 4) * T))
        pk.meta['liveries'][name] = [[(i % 4) / 4, (i // 4) / 4] for i in (k * 3, k * 3 + 1, k * 3 + 2)]
        o = find(body); _, _, P, N, U = triangles([o])[0]; lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); mid = (lo + hi) / 2
        def clusters(ob_):
            _, _, Pw, Nw, Uw = triangles([ob_])[0]; m = Pw.mean(1); left = m[:, 0] > mid[0]; z = m[left][:, 2]; out = []; r = np.ptp(Pw[..., 1]) / 2
            cs = [z.min() + r] if np.ptp(z) < 2.6 * r else [z.max() - r, z.min() + r]
            for c in cs:
                near = left & (np.abs(m[:, 2] - c) < r * 1.05); q = Pw[near].reshape(-1, 3); out.append((float((q[:, 2].min() + q[:, 2].max()) / 2 - mid[2]), float(q[:, 0].max() - .13 - mid[0]), r, near, Pw, Nw, Uw))
            return out
        F = clusters(find(front))[0]; Rr = clusters(find(rears[0])); down = F[4][..., 1].min(); shift = np.array((mid[0], down, mid[2])); L = float(hi[2] - lo[2]) / 2
        col = np.tile((255., 255, 255, 255), (len(P), 1)); UV = U % 1.0001 / 4                 # the panes are grey and metallic in the pictures: dark glass here
        me = np.array(pixels(picture_of(o.data.materials[0], 'Metallic'), T)).astype(int); ba = np.array(pixels(picture_of(o.data.materials[0], 'Base Color'), T)).astype(int); q = np.clip((U.mean(1) % 1 * T).astype(int), 0, T - 1)
        mv = me[q[:, 1], q[:, 0]]; mv = mv[:, 2] if np.ptp(mv[:, :3], axis=1).max() > 40 else mv[:, 0]; bv = ba[q[:, 1], q[:, 0], :3]; h = (P - shift)[..., 1].mean(1); area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2
        pane = (mv > 100) & (np.ptp(bv, axis=1) < 24) & (bv.max(1) > 60) & (bv.max(1) < 175) & (h > .95) & (np.abs(N[:, 0, 1]) < .75); print('FLEET panes', name, int(pane.sum()), 'area', round(float(area[pane].sum()), 1), 'of', round(float(area.sum()), 1), picture_of(o.data.materials[0], 'Metallic').name)
        col[pane] = (20, 24, 28, GLASS); UV[pane] = np.array(WHITE)
        put(name, P - shift, N, UV, col, 'bus')
        axles = [[round(F[0], 3), round(F[1], 3), 'wbus']] + [[round(q[0], 3), round(q[1], 3), 'wbus'] for q in Rr]
        pk.meta['types'][name] = {'len': round(2 * L, 3), 'wid': round(float(hi[0] - lo[0]) - .16, 3), 'hgt': round(float(hi[1] - down), 3), 'r': round(float(F[2]), 3), 'axles': axles, 'head': [.86, .72, round(L - .08, 3)], 'tail': [.98, 1.05, round(-L + .02, 3)], 'hood': [0, .9, round(-L + .4, 2)], 'door': [-1.2, 0, round(L - 1.1, 2)], 'beacon': None, 'bus': True}
        if k == 0:                                                               # one wheel for all buses
            w = find(front); bpy.context.view_layer.objects.active = w; simplify(w, len(w.data.polygons) * .27); _, _, Pw, Nw, Uw = triangles([w])[0]; near = Pw.mean(1)[:, 0] > mid[0]; q = Pw[near]; c = (q.reshape(-1, 3).min(0) + q.reshape(-1, 3).max(0)) / 2
            put('wbus', q - c, Nw[near], Uw[near] % 1.0001 / 4, np.tile((255., 255, 255, 255), (near.sum(), 1)), 'bus')
    # the bus stop islands: kerbs with a sign, coloured by what they are
    e = find('env'); _, _, P, N, U = triangles([e])[0]; lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); mat = e.data.materials[0]; img = picture_of(mat, 'Base Color'); print('FLEET env', np.round(lo, 2), np.round(hi, 2), img.name if img else None, list(img.size) if img else None)
    y = P[..., 1].mean(1) - lo[1]; col = np.tile((150., 146, 140, 215), (len(P), 1)); col[(y < .3) & (np.abs(N[:, 0, 1]) < .5)] = (196, 178, 96, 200); col[y > .45] = (62, 66, 70, METAL); col[(y > 1.75)] = (28, 84, 150, PAINT)
    if img:
        A = np.array(pixels(img, 256).convert('RGB')).astype(float); u = U.mean(1) % 1; s = A[(u[:, 1] * 255).astype(int), (u[:, 0] * 255).astype(int)]; print('FLEET env colours', np.unique((s // 16 * 16), axis=0, return_counts=True))
    put('platform', P - ((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2), N, np.tile(np.array(WHITE), (len(P), 3, 1)), col, 'bus')
    # the last square: a white spot, and the wire grid of the riot van
    j, b = glb(os.path.join(SRC, 'veh7.glb')); g = image(j, b, 1).convert('LA').resize((256, 256), Image.LANCZOS); last = Image.new('RGBA', (T, T), (255, 255, 255, 255)); wire = Image.new('RGBA', (256, 256), (255, 255, 255, 255)); wire.putalpha(g.split()[1].point(lambda x: min(255, x * 2))); last.paste(wire, (256, 0)); atlas.paste(last, (3 * T, 3 * T))
    atlas.save(os.path.join(OUT, 'bus.webp'), quality=84, method=6, alpha_quality=70, exact=True); print('FLEET bus.webp', os.path.getsize(os.path.join(OUT, 'bus.webp')))


# ---------------------------------------------------------------- planes and the helicopter
AW, AH = 2048, 3328


def cell(x, y, w, h): return np.array((x / AW, y / AH)), np.array((w / AW, h / AH))


def shape(P, N, col, kind, a, b, **k):
    """Simple solids for the undercarriage and the steps: box from corner to corner, or a wheel (tube) along x."""
    a, b = np.array(a, float), np.array(b, float); t = []
    if kind == 'box':
        for ax in range(3):
            for s in (0, 1):
                u, v = (ax + 1) % 3, (ax + 2) % 3; q = []
                for i, m in ((0, 0), (1, 0), (1, 1), (0, 1)): c = np.zeros(3); c[ax] = (a, b)[s][ax]; c[u] = (a, b)[i][u]; c[v] = (a, b)[m][v]; q.append(c)
                n = np.zeros(3); n[ax] = 1 if s else -1; q = q if s else q[::-1]; t += [((q[0], q[1], q[2]), (n,) * 3), ((q[0], q[2], q[3]), (n,) * 3)]
    else:
        n, r, w = 14, k['r'], k['w']; ring = [np.array((0, math.cos(i / n * 2 * math.pi), math.sin(i / n * 2 * math.pi))) for i in range(n)]; X = np.array((1., 0, 0))
        for i in range(n):
            p, q = ring[i], ring[(i + 1) % n]; A, B, C, D = a + p * r + X * w / 2, a + q * r + X * w / 2, a + q * r - X * w / 2, a + p * r - X * w / 2
            t += [((A, D, B), (p, p, q)), ((B, D, C), (q, p, q)), ((A, B, a + X * w / 2), (X,) * 3), ((D, a - X * w / 2, C), (-X,) * 3)]
    for p, n in t:
        p, n = np.array(p), np.array(n)
        if (np.cross(p[1] - p[0], p[2] - p[0]) * n.mean(0)).sum() < 0: p, n = p[::-1], n[::-1]
        P.append(p); N.append(n)
        yield col


def planes():
    atlas = Image.new('RGBA', (AW, AH), (255, 255, 255, 255)); plain = np.tile(np.array((1536 / AW, 3200 / AH)), (1, 3, 1))
    def paste(img, x, y, w, h, rough):
        q = img.convert('RGB').resize((w, h), Image.LANCZOS); lum = np.array(q).astype(float).max(2); q.putalpha(Image.fromarray(np.where(lum < 95, squeeze(rough * .35), squeeze(rough)).astype(np.uint8))); atlas.paste(q, (x, y))
    # the airliner
    j, b = glb(os.path.join(SRC, 'crj.glb')); paste(image(j, b, 0), 0, 0, 2048, 2048, 88)
    _, _, P, N, U = next(parts(os.path.join(SRC, 'crj.glb'))); S = 10.; o, s = cell(0, 0, 2048, 2048); P = P * S; lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); shift = np.array(((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2))
    put('airliner', P - shift, N, o + (U % 1.0001) * s, np.tile((235., 235, 235, 255), (len(P), 1)), 'air'); pk.meta['types']['airliner'] = {'len': round(float(hi[2] - lo[2]), 2), 'wid': round(float(hi[0] - lo[0]), 2), 'hgt': round(float(hi[1] - lo[1]), 2)}
    # the private jet: nose along x in its file
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, 'airplane.glb')); j, b = glb(os.path.join(SRC, 'airplane.glb')); paste(image(j, b, 0), 0, 2048, 1024, 1024, 88); paste(image(j, b, 1), 1024, 2048, 1024, 1024, 80)
    obs = sorted((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: o.name); A = triangles(obs); PP, NN, UU, CC = [], [], [], []
    vis = seen_from_outside(np.concatenate([a[2] for a in A]) * .01, 60, 260); print('FLEET jet: seen', int(vis.sum()), 'of', len(vis)); at = 0
    for ob_, a in zip(obs, A):
        k = vis[at:at + len(a[2])]; at += len(a[2]); me = ob_.data
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); assert len(bm.faces) == len(k); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(~k)[0]], context='FACES'); bm.to_mesh(me); bm.free()
        simplify(ob_, 9000 if 'Object_2' in ob_.name else 6500); first = 'Object_2' in ob_.name
        _, _, P, N, U = triangles([ob_])[0]; o, s = cell(0 if first else 1024, 2048, 1024, 1024)
        PP.append(P); NN.append(N); UU.append(o + (U % 1.0001) * s); CC.append(np.tile((245., 245, 245, 255), (len(P), 1)))
    P, N, U, C = map(np.concatenate, (PP, NN, UU, CC)); turn = lambda a: np.stack((-a[..., 2], a[..., 1], a[..., 0]), -1)          # game axes come out of triangles(): here the nose is +x, so turn it to +z
    P, N = turn(P), turn(N); S = 15.7 / np.ptp(P[..., 2]); P = P * S; lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); lift = .78; P = P - ((lo[0] + hi[0]) / 2, lo[1] - lift, (lo[2] + hi[2]) / 2)
    gp, gn, gc = [], [], []; steel, tyre, step = (150, 154, 160, METAL), (18, 18, 18, DULL), (120, 124, 130, METAL)
    for x, z, twin in ((0, 5.3, .13), (1.35, -.7, .16), (-1.35, -.7, .16)):
        gc += list(shape(gp, gn, steel, 'box', (x - .055, .2, z - .06), (x + .055, 1.5, z + .06)))
        for sx in (-1, 1): gc += list(shape(gp, gn, tyre, 'tube', (x + sx * twin, .27, z), (0, 0, 0), r=.27, w=.16)); gc += list(shape(gp, gn, steel, 'tube', (x + sx * (twin + .02), .27, z), (0, 0, 0), r=.13, w=.16))
    P = np.concatenate((P, np.array(gp))); N = np.concatenate((N, np.array(gn))); U = np.concatenate((U, np.repeat(plain, len(gp), 0))); C = np.concatenate((C, np.array(gc, float)))
    put('jet', P, N, U, C, 'air'); pk.meta['types']['jet'] = {'len': 15.7, 'wid': round(float(np.ptp(P[..., 0])), 2), 'hgt': round(float(P[..., 1].max()), 2)}
    gp, gn, gc = [], [], []                                                      # its steps, folded down to the left of the door
    for i in range(6): gc += list(shape(gp, gn, step, 'box', (.95 + i * .22, 1.42 - i * .235 - .06, -.34), (1.22 + i * .22, 1.42 - i * .235, .34)))
    for z in (-.38, .36):
        for i in range(12): gc += list(shape(gp, gn, steel, 'box', (.95 + i * .11, 1.36 - i * .1175 - .1, z), (1.08 + i * .11, 1.36 - i * .1175 + .06, z + .03)))
    put('steps', np.array(gp), np.array(gn), np.repeat(plain, len(gp), 0), np.array(gc, float), 'air')
    # the helicopter: body, main rotor, tail rotor
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, 'heli.glb')); j, b = glb(os.path.join(SRC, 'heli.glb')); paste(image(j, b, 0), 0, 3072, 1024, 256, 150)
    colour = {}
    for m in bpy.data.materials:
        bs = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
        if not bs: continue
        img = picture_of(m, 'Base Color'); c = np.array(bs.inputs['Base Color'].default_value[:3]); ro = float(bs.inputs['Roughness'].default_value)
        if img: a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); c = a.reshape(-1, 4)[:, :3].mean(0)
        else: c = srgb(c)
        colour[m.name] = (*(np.clip(c, 0, 1) * 255), GLASS if 'GLAS' in m.name else max(80, ro * 255))
    MAIN = ('AH1WRot_', 'AH1WRot2_', 'AH1WRotA_'); TAIL = ('AH1WHT',)
    sets = {'heli': [], 'rotor': [], 'tailrotor': []}
    for o in list(bpy.data.objects):
        if o.type == 'MESH': sets['rotor' if o.name.startswith(MAIN) else 'tailrotor' if o.name.startswith(TAIL) else 'heli'].append(o)
    S = .0412; tri = {k: triangles(v) for k, v in sets.items()}
    allb = np.concatenate([t[2] for t in tri['heli']]); vis = seen_from_outside(allb * S, 90, 330); print('FLEET helicopter: seen', int(vis.sum()), 'of', len(vis))
    at = 0; whole = np.concatenate([t[2] for k in tri for t in tri[k]]).reshape(-1, 3); base = allb.reshape(-1, 3); mid = np.array((np.median(base[:, 0]), base[:, 1].min(), 0.)); o, s = cell(0, 3072, 1024, 256)
    import bmesh
    for k, target in (('heli', 17000), ('rotor', 1500), ('tailrotor', 420)):
        A = tri[k]; n = 0
        for ob_, a in zip([x for x in sets[k]], A):
            if k == 'heli':
                keep = vis[at:at + len(a[2])]; at += len(a[2]); me = ob_.data; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
                if len(bm.faces) == len(keep): bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(~keep)[0]], context='FACES')
                bm.to_mesh(me); bm.free()
            n += len(ob_.data.polygons)
        PP, NN, UU, CC = [], [], [], []
        for ob_ in sets[k]:
            f = len(ob_.data.polygons)
            if not f: continue
            size = max(ob_.dimensions) * S
            if k == 'heli' and f < 12 and size < .12: continue
            simplify(ob_, max(8 if size > .2 else 4, f * target / n * (1.7 if size > 2 else 1. if size > .6 else .55)))
            for _, mats, P, N, U in triangles([ob_]):
                camo = np.array([bool(picture_of(bpy.data.materials[m], 'Base Color')) and picture_of(bpy.data.materials[m], 'Base Color').size[0] == 1024 and picture_of(bpy.data.materials[m], 'Base Color').size[1] == 256 for m in mats])
                PP.append(P); NN.append(N); UU.append(np.where(camo[:, None, None], o + (U % 1.0001) * s, plain)); CC.append(np.array([(255, 255, 255, 255) if c else colour[m] for m, c in zip(mats, camo)], float))
        P, N, U, C = map(np.concatenate, (PP, NN, UU, CC)); P = (P - mid) * S
        if k == 'heli': z0 = (P[..., 2].min() + P[..., 2].max()) / 2; pk.meta['types']['heli'] = {'len': round(float(np.ptp(P[..., 2])), 2), 'wid': round(float(np.ptp(P[..., 0])), 2), 'hgt': round(float(P[..., 1].max()), 2)}
        P = P - (0, 0, z0)
        if k != 'heli':
            q = P.reshape(-1, 3); hub = (q.min(0) + q.max(0)) / 2
            if k == 'rotor': hub[1] = q[:, 1].max()
            pk.meta['types']['heli'][k] = R2(hub); P = P - hub
        put(k, P, N, U, C, 'air')
    atlas.save(os.path.join(OUT, 'air.webp'), quality=82, method=6, alpha_quality=60, exact=True); print('FLEET air.webp', os.path.getsize(os.path.join(OUT, 'air.webp')))


vans(); far_wheel(); buses(); planes()
pk.save(os.path.join(OUT, 'fleet.pack'))
for k, v in pk.meta['types'].items(): print('TYPE', k, json.dumps(v))
print('FLEET_DONE')
