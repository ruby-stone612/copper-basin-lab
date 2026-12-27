"""Turns a rigged person from any source into a game character: pose, weights, one picture, shading and a light far copy."""
import math, os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.expanduser('~/work/py')]
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageFilter
from rig import BONES, NAMES, INDEX, PARENT, HEAD, DIR
from pack import Pack, quant

NB = len(NAMES)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def sm(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def between(a, b):
    """The shortest turn that carries direction a onto b, as a 3x3 matrix."""
    return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())


def rot_z(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])


class Part:
    """v: points, f: triangles, uv: one pair per triangle corner, w: weight per bone of the shared skeleton."""

    def __init__(self, name, v, f, uv=None, w=None, tag=''):
        self.name, self.v, self.f, self.tag = name, np.asarray(v, float), np.asarray(f, int), tag
        self.uv = np.zeros((len(f), 3, 2)) if uv is None else np.asarray(uv, float)
        self.w = np.zeros((len(v), NB)) if w is None else w
        self.tint = np.ones((len(v), 3))
        self.nrm = None

    def keep(self, mask):
        """Drops the triangles outside the mask, and every point nobody uses any more."""
        self.f, self.uv = self.f[mask], self.uv[mask]
        used = np.zeros(len(self.v), bool)
        used[self.f.reshape(-1)] = True
        new = np.cumsum(used) - 1
        self.v, self.w, self.tint = self.v[used], self.w[used], self.tint[used]
        self.f = new[self.f]
        return self

    def mirrored(self, name):
        p = Part(name, self.v * [-1, 1, 1], self.f[:, ::-1], self.uv[:, ::-1], tag=self.tag)
        swap = [INDEX[n[:-1] + 'R' if n.endswith('_L') else n[:-1] + 'L' if n.endswith('_R') else n] for n in NAMES]
        p.w, p.tint = self.w[:, swap], self.tint.copy()
        return p


def decimate(ob, tris):
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n <= tris:
        return
    md = ob.modifiers.new('Dec', 'DECIMATE')
    md.ratio, md.use_collapse_triangulate = tris / n, True
    while ob.modifiers[0].name != md.name:
        with bpy.context.temp_override(object=ob, active_object=ob):
            bpy.ops.object.modifier_move_up(modifier=md.name)
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=md.name)


def grab(ob, bones, scale=1., tag='', extra=None):
    """Reads a mesh object. bones maps a source bone to a bone of the shared skeleton, or to several with shares."""
    me = ob.data
    me.calc_loop_triangles()
    n, m = len(me.vertices), len(me.loop_triangles)
    v = np.empty(n * 3)
    me.vertices.foreach_get('co', v)
    M = np.array(ob.matrix_world)
    v = (v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) * scale
    f = np.empty(m * 3, int)
    me.loop_triangles.foreach_get('vertices', f)
    lo = np.empty(m * 3, int)
    me.loop_triangles.foreach_get('loops', lo)
    uv = None
    if me.uv_layers:
        u = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get('uv', u)
        uv = u.reshape(-1, 2)[lo].reshape(-1, 3, 2)
    w = np.zeros((n, NB))
    names = [g.name for g in ob.vertex_groups]
    to = []
    for s in names:
        b = bones.get(s)
        to.append([] if b is None else [(INDEX[b], 1.)] if isinstance(b, str) else [(INDEX[k], q) for k, q in b.items()])
    for i, vt in enumerate(me.vertices):
        for g in vt.groups:
            for b, q in to[g.group]:
                w[i, b] += g.weight * q
    p = Part(ob.name, v, f.reshape(-1, 3), uv, w, tag)
    if np.linalg.det(M[:3, :3]) < 0:
        p.f, p.uv = p.f[:, ::-1], p.uv[:, ::-1]
    return p


def repose(parts, joints, turns):
    """joints: bone -> place in the source pose. turns: bone -> 3x3 matrix in world space. Bakes the shared rest pose and returns the new joints."""
    R, J, out = {}, {}, {}
    for n in NAMES:
        par = PARENT[n]
        R[n] = turns.get(n)
        if R[n] is None:
            R[n] = R[par] if par else np.eye(3)
        J[n] = np.array(joints[n], float) if par is None else R[par] @ (np.array(joints[n], float) - joints[par]) + J[par]
    for p in parts:
        s = p.w.sum(1, keepdims=True)
        w = p.w / np.maximum(s, 1e-9)
        v = np.zeros_like(p.v)
        for n in NAMES:
            k = w[:, INDEX[n]]
            on = k > 0
            if on.any():
                v[on] += k[on, None] * ((p.v[on] - joints[n]) @ R[n].T + J[n])
        p.v, p.w = v, w
    return J


def edges_of(f):
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    return np.unique(e, axis=0)


def weld(v, tol=2e-4):
    _, inv = np.unique(np.round(v / tol).astype(np.int64), axis=0, return_inverse=True)
    return inv.reshape(-1)


def geodesic(v, f, seeds):
    """Walking distance over the surface from the nearest seed point."""
    import heapq
    g = weld(v)
    n = g.max() + 1
    pos = np.zeros((n, 3))
    pos[g] = v
    adj = [[] for _ in range(n)]
    for a, b in edges_of(g[f]):
        if a != b:
            d = float(np.linalg.norm(pos[a] - pos[b]))
            adj[a].append((b, d))
            adj[b].append((a, d))
    D = np.full(n, 1e9)
    h = []
    for s in seeds:
        k = g[s]
        D[k] = 0
        h.append((0., int(k)))
    heapq.heapify(h)
    while h:
        d, a = heapq.heappop(h)
        if d > D[a]:
            continue
        for b, l in adj[a]:
            if d + l < D[b]:
                D[b] = d + l
                heapq.heappush(h, (d + l, b))
    return D[g]


def normals(p, tol=2e-4):
    """Smooth normals, the same on both sides of a seam."""
    g = weld(p.v, tol)
    a, b, c = p.v[p.f[:, 0]], p.v[p.f[:, 1]], p.v[p.f[:, 2]]
    fn = np.cross(b - a, c - a)
    N = np.zeros((g.max() + 1, 3))
    for i, (o, q, r) in enumerate(((a, b, c), (b, c, a), (c, a, b))):
        ang = np.arccos(np.clip((unit(q - o) * unit(r - o)).sum(1), -1, 1))
        np.add.at(N, g[p.f[:, i]], unit(fn) * ang[:, None])
    return unit(N)[g]


def rays(n, seed=1):
    """Directions over a half sphere, denser towards the middle."""
    r = np.random.default_rng(seed)
    u, t = (np.arange(n) + r.random(n)) / n, np.arange(n) * 2.399963
    k = np.sqrt(u)
    return np.stack([k * np.cos(t), k * np.sin(t), np.sqrt(1 - u)], 1)


def frame_of(n):
    t = np.where(np.abs(n[:, [2]]) < .9, [[0, 0, 1.]], [[1., 0, 0]])
    a = unit(np.cross(t, n))
    return a, np.cross(n, a)


def openness(points, nrm, tree, count=40, far=2., off=.0015):
    """How much of the sky each point sees, 0 to 1."""
    d = rays(count)
    a, b = frame_of(nrm)
    out = np.zeros(len(points))
    for i in range(len(points)):
        o = Vector(points[i] + nrm[i] * off)
        k = 0
        for q in d:
            if tree.ray_cast(o, Vector(a[i] * q[0] + b[i] * q[1] + nrm[i] * q[2]), far)[0] is None:
                k += 1
        out[i] = k / count
    return out


def tree_of(parts):
    v, f, o = [], [], 0
    for p in parts:
        v.append(p.v)
        f.append(p.f + o)
        o += len(p.v)
    return BVHTree.FromPolygons(np.concatenate(v).tolist(), np.concatenate(f).tolist(), epsilon=0.)


def hide(parts, against, count=28, grow=1):
    """Removes triangles that cannot be seen from anywhere, such as skin under clothes, but keeps a rim of `grow` triangles."""
    tree = tree_of(against)
    for p in parts:
        c = p.v[p.f].mean(1)
        n = unit(np.cross(p.v[p.f[:, 1]] - p.v[p.f[:, 0]], p.v[p.f[:, 2]] - p.v[p.f[:, 0]]))
        see = openness(c, n, tree, count) > 0
        g = weld(p.v)
        for _ in range(grow):
            on = np.zeros(g.max() + 1, bool)
            on[g[p.f[see]].reshape(-1)] = True
            see = on[g[p.f]].any(1)
        print('  hide %-34s %6d of %6d triangles stay' % (p.name[:34], see.sum(), len(see)))
        p.keep(see)


class Atlas:
    """One picture for the whole person, filled with rectangles cut from the source pictures."""

    def __init__(self, size, fill=(128, 100, 85)):
        self.w, self.h = size
        self.im = Image.new('RGBA', size, fill + (255,))
        self.rough = Image.new('L', size, 190)
        self.metal = Image.new('L', size, 0)

    def cell(self, src, at, crop=(0, 0, 1, 1), rough=.75, metal=0., edit=None, pad=0):
        """src: picture or colour. at: x, y, w, h in pixels from the top left. crop: u0, v0, u1, v1 of the source, v upwards. Returns the uv mapping."""
        x, y, w, h = at
        u0, v0, u1, v1 = crop
        if isinstance(src, tuple):
            t = Image.new('RGBA', (w, h), src + (255,) if len(src) == 3 else src)
        else:
            s = src if isinstance(src, Image.Image) else Image.open(src)
            s = s.convert('RGBA')
            W, H = s.size
            t = s.crop((round(u0 * W), round((1 - v1) * H), round(u1 * W), round((1 - v0) * H))).resize((w, h), Image.LANCZOS)
        if edit:
            t = edit(t)
        self.im.paste(t, (x, y))
        self.rough.paste(rough if isinstance(rough, Image.Image) else round(rough * 255), (x, y) if isinstance(rough, Image.Image) else (x, y, x + w, y + h))
        self.metal.paste(round(metal * 255), (x, y, x + w, y + h))

        def to(uv):
            q = np.empty_like(uv)
            q[..., 0] = (x + (uv[..., 0] - u0) / (u1 - u0) * w) / self.w
            q[..., 1] = 1 - (y + (1 - (uv[..., 1] - v0) / (v1 - v0)) * h) / self.h
            return q
        return to


def bleed(im, steps=24):
    """Fills the see-through parts of a picture with the nearest colour so no dark rims show."""
    a = np.asarray(im).astype(np.float32)
    rgb, al = a[..., :3].copy(), a[..., 3] > 96
    k = al.astype(np.float32)
    acc = rgb * k[..., None]
    for _ in range(steps):
        s, c = acc.copy(), k.copy()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            s += np.roll(acc, (dy, dx), (0, 1))
            c += np.roll(k, (dy, dx), (0, 1))
        new = (k == 0) & (c > 0)
        acc[new] = s[new] / c[new][:, None]
        k[new] = 1
    out = np.where(k[..., None] > 0, acc, a[..., :3][al].mean(0) if al.any() else 0)
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')


def smooth_weights(p, rounds=1, bones=None):
    g = weld(p.v)
    e = edges_of(g[p.f])
    n = g.max() + 1
    W = np.zeros((n, NB))
    W[g] = p.w
    for _ in range(rounds):
        s, c = W.copy(), np.ones(n)
        np.add.at(s, e[:, 0], W[e[:, 1]])
        np.add.at(s, e[:, 1], W[e[:, 0]])
        np.add.at(c, e[:, 0], 1)
        np.add.at(c, e[:, 1], 1)
        W = s / c[:, None]
    p.w = W[g]


def merge(parts):
    """All parts as one mesh with a point for every place, picture place pair."""
    V, N, T, W, UV, F, o = [], [], [], [], [], [], 0
    for p in parts:
        n = p.nrm if p.nrm is not None else normals(p)
        k = np.concatenate([p.f.reshape(-1, 1).astype(np.int64), np.round(p.uv.reshape(-1, 2) * 65535).astype(np.int64)], 1)
        u, inv = np.unique(k, axis=0, return_inverse=True)
        i = u[:, 0]
        V.append(p.v[i]); N.append(n[i]); T.append(p.tint[i]); W.append(p.w[i]); UV.append(u[:, 1:] / 65535)
        F.append(inv.reshape(-1, 3) + o)
        o += len(u)
    f = np.concatenate(F)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return dict(v=np.concatenate(V), n=np.concatenate(N), t=np.concatenate(T), w=np.concatenate(W), uv=np.concatenate(UV), f=f)


def order(m):
    """Renumbers points in the order the triangles use them, which packs well and draws fast."""
    f = m['f'].reshape(-1)
    _, first = np.unique(f, return_index=True)
    seq = f[np.sort(first)]
    new = np.full(len(m['v']), -1)
    new[seq] = np.arange(len(seq))
    out = {k: m[k][seq] for k in ('v', 'n', 't', 'w', 'uv')}
    out['f'] = new[m['f']]
    return out


def lighter(m, tris):
    """A copy with fewer triangles."""
    me = bpy.data.meshes.new('far')
    me.from_pydata(m['v'].tolist(), [], m['f'].tolist())
    uv = me.uv_layers.new(name='a')
    uv.data.foreach_set('uv', m['uv'][m['f'].reshape(-1)].reshape(-1))
    ob = bpy.data.objects.new('far', me)
    bpy.context.scene.collection.objects.link(ob)
    for i, n in enumerate(NAMES):
        g = ob.vertex_groups.new(name=n)
        for j in np.nonzero(m['w'][:, i] > .01)[0]:
            g.add([int(j)], float(m['w'][j, i]), 'REPLACE')
    col = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', np.concatenate([m['t'], np.ones((len(m['t']), 1))], 1).reshape(-1))
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bm.to_mesh(me)
    bm.free()
    decimate(ob, tris)
    p = grab(ob, {n: n for n in NAMES})
    c = np.empty(len(ob.data.vertices) * 4)
    ob.data.color_attributes['c'].data.foreach_get('color', c)
    p.tint = c.reshape(-1, 4)[:, :3]
    bpy.data.objects.remove(ob)
    return merge([p])


def store(pk, key, m):
    """Writes a merged mesh into the pack: 4 strongest bones per point, everything as small whole numbers."""
    m = order(m)
    q, s, mid = quant(m['v'])
    top = np.argsort(-m['w'], 1)[:, :4]
    w = np.take_along_axis(m['w'], top, 1)
    w[w < .02] = 0
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    b = np.floor(w * 255 + .5).astype(int)
    b[:, 0] += 255 - b.sum(1)
    top = np.where(b > 0, top, 0)
    pk.add(key + '.p', q, 3, True)
    pk.add(key + '.n', np.round(m['n'] * 127).astype(np.int8), 3, True)
    pk.add(key + '.u', np.round(np.clip(m['uv'], 0, 1) * 65535).astype(np.uint16), 2, True)
    pk.add(key + '.c', np.round(np.clip(m['t'], 0, 1) * 255).astype(np.uint8), 3, True)
    pk.add(key + '.j', top.astype(np.uint8), 4)
    pk.add(key + '.w', b.astype(np.uint8), 4)
    big = len(m['v']) > 65535
    pk.add(key + '.i', m['f'].astype(np.uint32 if big else np.uint16), 3, True)
    print('  %s: %d points, %d triangles' % (key, len(m['v']), len(m['f'])))
    return {'s': s, 'o': mid}


def joint_list(J):
    return [[round(float(x), 5) for x in J[n]] for n in NAMES]
