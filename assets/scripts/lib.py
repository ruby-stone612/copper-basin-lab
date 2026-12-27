"""BLOCK 9 asset library: seeded texture synthesis, materials, a small mesh builder, export.
Runs inside Blender 5.3.1. Blender space: +X east, +Y north, +Z up (exported to glTF +Y up)."""
import bpy, bmesh, math, os, sys, json
import numpy as np
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
TEX = os.environ.get('B9_TEX', '/home/linear/workspace/cache/tex')
os.makedirs(TEX, exist_ok=True)
UP = Vector((0, 0, 1))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ------------------------------------------------------------------ noise and images
def rng(seed):
    return np.random.default_rng(9000 + seed)


def fbm(n, seed, beta=2.0, lo=1, hi=None, ax=1.0, ay=1.0):
    """Tileable spectral noise, mean .5, std .2, clipped to 0..1. ax/ay stretch the spectrum."""
    F = np.fft.fft2(rng(seed).standard_normal((n, n)))
    f = np.fft.fftfreq(n) * n
    k = np.sqrt((f[None, :] / ax) ** 2 + (f[:, None] / ay) ** 2)
    k[0, 0] = 1
    A = k ** (-beta / 2)
    A[k < lo] = 0
    if hi:
        A[k > hi] = 0
    A[0, 0] = 0
    r = np.real(np.fft.ifft2(F * A))
    r = (r - r.mean()) / (r.std() + 1e-9)
    return np.clip(r * 0.2 + 0.5, 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def uvgrid(n, m=None):
    m = m or n
    return np.meshgrid((np.arange(n) + .5) / n, (np.arange(m) + .5) / m)


def normal_map(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * strength
    l = np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([-dx / l * .5 + .5, -dy / l * .5 + .5, 1 / l * .5 + .5], -1)


def half(a):
    """2x2 box downsample."""
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) * .25


def save_tex(name, arr, data=False, fmt='JPEG', q=86):
    arr = np.clip(arr, 0, 1).astype(np.float32)
    if arr.ndim == 2:
        arr = np.repeat(arr[..., None], 3, -1)
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=arr.shape[2] == 4)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    px = np.ones((h, w, 4), np.float32)
    px[..., :arr.shape[2]] = arr
    img.pixels.foreach_set(px.ravel())
    ext = '.jpg' if fmt == 'JPEG' else '.png'
    img.filepath_raw = os.path.join(TEX, name + ext)
    img.file_format = fmt
    img.save(quality=q)
    bpy.data.images.remove(img)


def orm(rough, metal=None, ao=None):
    z = np.zeros_like(rough)
    return np.stack([z + 1 if ao is None else ao, rough, z if metal is None else metal], -1)


def load_tex(fn, data=False):
    img = bpy.data.images.load(os.path.join(TEX, fn), check_existing=True)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    if not img.packed_file:
        img.pack()
    return img


# ------------------------------------------------------------------ materials
TILE = {}


def material(name, base=None, color=(1, 1, 1), normal=None, orm=None, rough=.8, metal=0., emis=None,
             emis_color=None, coat=0., nstr=1., alpha=False, ao=None, tile=1.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_backface_culling = not double
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal

    def tex(fn, data, uv=None):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = load_tex(fn, data)
        if uv:
            u = nt.nodes.new('ShaderNodeUVMap')
            u.uv_map = uv
            nt.links.new(u.outputs['UV'], t.inputs['Vector'])
        return t
    if base:
        t = tex(base, False)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if orm:
        t = tex(orm, True)
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], sp.inputs['Color'])
        nt.links.new(sp.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    if normal:
        t = tex(normal, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nstr
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emis:
        t = tex(emis, False)
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1
    elif emis_color:
        b.inputs['Emission Color'].default_value = (*emis_color, 1)
        b.inputs['Emission Strength'].default_value = 1
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = .04
    if ao:
        g = bpy.data.node_groups.get('glTF Material Output')
        if not g:
            g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
            g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = nt.nodes.new('ShaderNodeGroup')
        gn.node_tree = g
        t = tex(ao, True, 'AO')
        nt.links.new(t.outputs['Color'], gn.inputs['Occlusion'])
    TILE[name] = tile
    return m


# ------------------------------------------------------------------ palette: one tiny texture for all hard-surface parts
PAL = {
    # name: (sRGB colour, roughness, metalness, emissive sRGB or None)
    'black': ((.045, .045, .05), .55, 0, None), 'rubber': ((.06, .06, .062), .92, 0, None),
    'gunmetal': ((.23, .24, .26), .38, .9, None), 'steel': ((.60, .61, .63), .35, .95, None),
    'chrome': ((.82, .83, .85), .12, 1, None), 'iron': ((.17, .17, .18), .6, .7, None),
    'white': ((.80, .79, .76), .5, 0, None), 'cream': ((.78, .71, .58), .6, 0, None),
    'red': ((.60, .09, .07), .45, 0, None), 'darkred': ((.34, .06, .06), .55, 0, None),
    'yellow': ((.85, .62, .10), .5, 0, None), 'orange': ((.88, .34, .06), .6, 0, None),
    'blue': ((.10, .24, .46), .45, 0, None), 'navy': ((.07, .11, .20), .5, 0, None),
    'green': ((.10, .28, .18), .5, 0, None), 'olive': ((.27, .29, .20), .7, 0, None),
    'teal': ((.12, .38, .38), .5, 0, None), 'wood': ((.45, .31, .19), .75, 0, None),
    'darkwood': ((.26, .16, .10), .6, 0, None), 'cardboard': ((.62, .48, .33), .9, 0, None),
    'rust': ((.42, .23, .14), .85, .2, None), 'concrete': ((.56, .55, .52), .9, 0, None),
    'soil': ((.20, .15, .11), 1, 0, None), 'bark': ((.27, .21, .16), .95, 0, None),
    'glass': ((.05, .06, .07), .06, .5, None), 'grey': ((.42, .43, .44), .6, 0, None),
    'darkgrey': ((.20, .21, .22), .65, 0, None), 'brass': ((.80, .60, .28), .3, 1, None),
    'headlight': ((.90, .90, .86), .15, 0, (1, .95, .82)), 'taillight': ((.45, .03, .03), .2, 0, (1, .06, .03)),
    'amber': ((.75, .35, .05), .3, 0, (1, .45, .05)), 'lamp': ((.95, .93, .85), .4, 0, (1, .84, .58)),
    'neonred': ((.9, .2, .2), .4, 0, (1, .10, .12)), 'neonblue': ((.3, .7, .95), .4, 0, (.15, .62, 1)),
    'neonpink': ((.95, .35, .7), .4, 0, (1, .16, .55)), 'neongreen': ((.4, .9, .5), .4, 0, (.15, 1, .4)),
    'plate': ((.86, .86, .80), .5, 0, None), 'silver': ((.62, .63, .65), .4, .6, None),
}
PAL_N = 8
_names = list(PAL.keys())


def pal_uv(name):
    i = _names.index(name)
    return ((i % PAL_N + .5) / PAL_N, (i // PAL_N + .5) / PAL_N)


def make_palette():
    px = 8
    n = PAL_N * px
    A, E, O = np.zeros((n, n, 3)), np.zeros((n, n, 3)), np.zeros((n, n, 3))
    O[..., 0] = 1
    for i, k in enumerate(_names):
        c, r, m, e = PAL[k]
        y, x = (i // PAL_N) * px, (i % PAL_N) * px
        sl = (slice(y, y + px), slice(x, x + px))
        A[sl] = c
        O[sl] = (1, r, m)
        if e:
            E[sl] = e
    save_tex('palette_a', A, fmt='PNG')
    save_tex('palette_e', E, fmt='PNG')
    save_tex('palette_o', O, data=True, fmt='PNG')


def palette_material(name='palette'):
    return material(name, base='palette_a.png', orm='palette_o.png', emis='palette_e.png')


# ------------------------------------------------------------------ mesh builder
class MB:
    """Collects polygons with material, uv, vertex colour and smoothing, then builds one mesh object."""

    def __init__(s, name, pal=None, shade=None):
        s.name, s.pal, s.shade = name, pal, shade
        s.v, s.f, s.uv, s.col, s.mi, s.sm, s.mats = [], [], [], [], [], [], []

    def _m(s, m):
        if m not in s.mats:
            s.mats.append(m)
        return s.mats.index(m)

    def face(s, idx, m, uvs=None, c=None, sm=False):
        """idx: vertex indices. m: material, or palette swatch name."""
        P = [s.v[i] for i in idx]
        if isinstance(m, str):
            u = pal_uv(m)
            uvs, mm = [u] * len(idx), s.pal
        else:
            mm = m
        if uvs is None:
            n = (P[1] - P[0]).cross(P[-1] - P[0])
            t = 1.0 / TILE.get(mm.name, 1.0)
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            if az >= ax and az >= ay:
                uvs = [(p.x * t, p.y * t) for p in P]
            elif ax >= ay:
                uvs = [(p.y * t, p.z * t) for p in P]
            else:
                uvs = [(p.x * t, p.z * t) for p in P]
        if c is None:
            c = (1, 1, 1)
        if isinstance(c, (int, float)):
            c = (c, c, c)
        for k, i in enumerate(idx):
            cc = c[k] if isinstance(c, list) else c
            if isinstance(cc, (int, float)):
                cc = (cc, cc, cc)
            g = s.shade(P[k]) if s.shade else 1.0
            s.col.append((min(1, cc[0] * g), min(1, cc[1] * g), min(1, cc[2] * g), 1))
            s.uv.append(uvs[k])
        s.f.append(tuple(idx))
        s.mi.append(s._m(mm))
        s.sm.append(sm)

    def poly(s, pts, m, uvs=None, c=None, out=None, sm=False):
        """Unshared polygon. out: point inside the solid, used to orient the face outwards."""
        P = [Vector(p) for p in pts]
        if out is not None:
            n = Vector((0, 0, 0))
            for i in range(len(P)):
                n += (P[i] - P[0]).cross(P[(i + 1) % len(P)] - P[0])
            ctr = sum(P, Vector((0, 0, 0))) / len(P)
            if n.dot(ctr - Vector(out)) < 0:
                P.reverse()
                if uvs:
                    uvs = list(reversed(uvs))
                if isinstance(c, list):
                    c = list(reversed(c))
        i = len(s.v)
        s.v.extend(P)
        s.face(list(range(i, i + len(P))), m, uvs, c, sm)

    def grid(s, rows, m, uv=None, wrap=True, sm=True, c=None, cap0=False, cap1=False, flip=False):
        """rows of points; rings run counter-clockwise about the direction the rows advance in."""
        i0 = len(s.v)
        R, C = len(rows), len(rows[0])
        for r in rows:
            s.v.extend(Vector(p) for p in r)
        for r in range(R - 1):
            for k in range(C if wrap else C - 1):
                k2 = (k + 1) % C
                q = [i0 + r * C + k, i0 + r * C + k2, i0 + (r + 1) * C + k2, i0 + (r + 1) * C + k]
                uvs = None
                if uv:
                    uvs = [uv(r, k), uv(r, k + 1), uv(r + 1, k + 1), uv(r + 1, k)]
                cc = [c(r, k), c(r, k2), c(r + 1, k2), c(r + 1, k)] if callable(c) else c
                if flip:
                    q.reverse()
                    if uvs:
                        uvs.reverse()
                    if isinstance(cc, list):
                        cc.reverse()
                s.face(q, m, uvs, cc, sm)
        for on, r, rev in ((cap0, 0, True), (cap1, R - 1, False)):
            if on:
                P = list(rows[r])
                if rev != flip:
                    P = P[::-1]
                s.poly(P, m, c=c(r, 0) if callable(c) else c)

    def box(s, a, b, m, skip='', c=None):
        """Axis-aligned box. skip: any of 'xXyYzZ' (low/high side)."""
        x0, y0, z0 = a
        x1, y1, z1 = b
        F = {'x': [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], 'X': [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
             'y': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], 'Y': [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
             'z': [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], 'Z': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]}
        for k, q in F.items():
            if k not in skip:
                s.poly(q, m, c=c)

    def cbox(s, a, b, m, bev=.01, c=None, xf=None, taper=None):
        """Chamfered box (44 triangles). xf: optional Matrix. taper: (sx, sy) scale of the top."""
        a, b = Vector(a), Vector(b)
        ctr = (a + b) / 2
        h = (b - a) / 2
        bev = min(bev, h.x * .49, h.y * .49, h.z * .49)

        def V(sg, face):
            p = Vector([sg[i] * (h[i] if i == face else h[i] - bev) for i in range(3)])
            if taper and sg[2] > 0:
                p.x *= taper[0]
                p.y *= taper[1]
            p += ctr
            return xf @ p if xf else p
        o = xf @ ctr if xf else ctr
        S = (-1, 1)
        for ax in range(3):
            u, w = [(1, 2), (0, 2), (0, 1)][ax]
            for g in S:
                q = []
                for (gu, gw) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    sg = [0, 0, 0]
                    sg[ax], sg[u], sg[w] = g, gu, gw
                    q.append(V(sg, ax))
                s.poly(q, m, c=c, out=o)
            for gu in S:
                for gw in S:
                    sg0, sg1 = [0, 0, 0], [0, 0, 0]
                    sg0[ax], sg0[u], sg0[w] = -1, gu, gw
                    sg1[ax], sg1[u], sg1[w] = 1, gu, gw
                    s.poly([V(sg0, u), V(sg1, u), V(sg1, w), V(sg0, w)], m, c=c, out=o)
        for x in S:
            for y in S:
                for z in S:
                    s.poly([V((x, y, z), 0), V((x, y, z), 1), V((x, y, z), 2)], m, c=c, out=o)

    def cyl(s, p0, p1, r0, m, r1=None, seg=10, caps=True, sm=True, c=None):
        p0, p1 = Vector(p0), Vector(p1)
        r1 = r0 if r1 is None else r1
        t = (p1 - p0).normalized()
        e1 = t.orthogonal().normalized()
        if abs(t.z) > .99:
            e1 = Vector((1, 0, 0))
        e2 = t.cross(e1)
        A = [2 * math.pi * k / seg for k in range(seg)]
        ring = lambda p, r: [p + (e1 * math.cos(a) + e2 * math.sin(a)) * r for a in A]
        s.grid([ring(p0, r0), ring(p1, r1)], m, sm=sm, c=c)
        if caps:
            if r0 > 1e-4:
                s.poly(ring(p0, r0)[::-1], m, c=c)
            if r1 > 1e-4:
                s.poly(ring(p1, r1), m, c=c)

    def lathe(s, prof, m, seg=12, o=(0, 0, 0), crease=False, c=None, xf=None):
        """Revolve (radius, z) points about Z. crease: hard edges between segments."""
        o = Vector(o)
        A = [2 * math.pi * k / seg for k in range(seg)]

        def ring(r, z):
            P = [Vector((math.cos(a) * r, math.sin(a) * r, z)) + o for a in A]
            return [xf @ p for p in P] if xf else P
        if crease:
            for (a, b) in zip(prof[:-1], prof[1:]):
                s.grid([ring(*a), ring(*b)], m, c=c)
        else:
            s.grid([ring(*p) for p in prof], m, c=c)

    def tube(s, pts, rad, m, seg=6, caps=True, c=None):
        """Round tube through points; rad is a number or one per point."""
        pts = [Vector(p) for p in pts]
        rows, e1 = [], None
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            e1 = (t.orthogonal() if e1 is None else e1 - t * e1.dot(t)).normalized()
            e2 = t.cross(e1)
            r = rad if isinstance(rad, (int, float)) else rad[i]
            rows.append([p + (e1 * math.cos(a) + e2 * math.sin(a)) * r for a in [2 * math.pi * k / seg for k in range(seg)]])
        s.grid(rows, m, c=c, cap0=caps, cap1=caps)

    def build(s, loc=(0, 0, 0), rot=0, extras=None, color=True, parent=None, link=True):
        me = bpy.data.meshes.new(s.name)
        me.from_pydata([tuple(p) for p in s.v], [], s.f)
        for m in s.mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', s.mi)
        me.polygons.foreach_set('use_smooth', s.sm)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(s.uv, np.float32).ravel())
        if color:
            ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
            ca.data.foreach_set('color', np.array(s.col, np.float32).ravel())
            me.color_attributes.active_color = ca
        me.update()
        ob = bpy.data.objects.new(s.name, me)
        ob.location = loc
        ob.rotation_euler.z = rot
        for k, v in (extras or {}).items():
            ob[k] = v if isinstance(v, (int, float, str)) else json.dumps(v)
        if parent:
            ob.parent = parent
        if link:
            bpy.context.scene.collection.objects.link(ob)
        return ob


def empty(name, loc, extras=None, rot=0, parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.location = loc
    ob.rotation_euler.z = rot
    ob.empty_display_size = .3
    for k, v in (extras or {}).items():
        ob[k] = v if isinstance(v, (int, float, str)) else json.dumps(v)
    if parent:
        ob.parent = parent
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def export(name, anim=False, **kw):
    """Save the .blend next to its .glb. Transforms are already applied: meshes are built in place."""
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ASSETS, name + '.blend'), compress=True)
    out = os.path.join(ASSETS, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=not anim,
                              export_image_format='AUTO', export_extras=True, export_vertex_color='ACTIVE',
                              export_animations=anim, export_cameras=False, export_lights=False, **kw)
    rep = {o.name: tris(o) for o in bpy.data.objects if o.type == 'MESH'}
    print('REPORT', name, 'glb_kb', os.path.getsize(out) // 1024, 'tris', sum(rep.values()), json.dumps(rep))
