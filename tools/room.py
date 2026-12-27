"""Builds the brother's room above the garage from the room props and Poly Haven furniture, lights it with Cycles, and writes assets/room.pack plus its pictures.
Run: blender -b -P ninth-block/tools/room.py -- <folder with props.glb> <folder with Poly Haven models and textures>
Room axes: x east, y north, z up, metres, floor at 0. The game puts it somewhere nobody looks and only shows it while the player is inside."""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.expanduser('~/work/py')]
from pack import Pack, quant
SRC, PH = sys.argv[sys.argv.index('--') + 1:][:2]
QUICK = '--quick' in sys.argv
OUT = os.path.join(HERE, '..', 'assets')
W, D, H = 3.0, 2.5, 2.75                            # half width, half depth, height
WIN = (-0.95, 0.75, 1.0, 2.15)                      # the window in the west wall: from, to, sill, top
SUN = Vector((0.889, 0.186, -0.417)).normalized()   # the way the light travels at 17:20 in the game
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
A, B, boxes, spots, weight = [], [], [], {}, {}      # the two pictures' objects, solid parts, places the game needs


# ------------------------------------------------------------------ bringing things in
def bounds(obs):
    p = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]
    return Vector([min(q[i] for q in p) for i in range(3)]), Vector([max(q[i] for q in p) for i in range(3)])


def merge(obs, name):
    for o in bpy.data.objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = name
    return o


def load(path, name, pick=None, drop=()):
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in old]
    ms = [o for o in new if o.type == 'MESH']
    for o in ms:
        m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
    keep = [o for o in ms if pick is None or pick(o)]
    for o in new:
        if o not in keep: bpy.data.objects.remove(o)
    for o in keep:                                   # one name for the picture coordinates, so parts can be joined
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
        o.data.uv_layers[0].name = 'UVMap'
    o = merge(keep, name)
    bad = [i for i, m in enumerate(o.data.materials) if any(d in m.name for d in drop)]
    if bad:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES'); bm.to_mesh(o.data); bm.free()
    lo, hi = bounds([o])
    o.data.transform(Matrix.Translation(-Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)))); o.matrix_world = Matrix()
    return o


def haven(name, tris=None, drop=('lass',), pick=None):
    o = load(os.path.join(PH, 'models', name, name + '.gltf'), name, pick, drop)
    if tris:
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if n > tris:
            bpy.context.view_layer.objects.active = o
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(o.data); bm.free()
            m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
    return o


props = {}
def prop(num, name):
    return load(os.path.join(SRC, 'props.glb'), name, lambda o: o.name.split('.')[0] == 'Object_%d' % num)


def put(o, x, y, z=0.0, turn=0.0, scale=1.0, tilt=None, group=B, w=1.0, solid=False):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    if tilt: m = m @ Matrix.Rotation(math.radians(tilt[0]), 4, 'X') @ Matrix.Rotation(math.radians(tilt[1]), 4, 'Y')
    o.data.transform(m @ Matrix.Scale(scale, 4)); o.data.update(); group.append(o); weight[o.name] = w
    if solid:
        lo, hi = bounds([o]); boxes.append([round(v, 3) for v in (lo.x, lo.y, lo.z, hi.x, hi.y, hi.z)])
    return o


def top(x, y, z0=2.4):                              # the height of whatever stands at a spot
    bpy.context.view_layer.update()
    hit, at, *_ = sc.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, z0)), Vector((0, 0, -1)))
    return at.z if hit else 0.0


# ------------------------------------------------------------------ plain parts
def material(name, tex=None, tint=(1, 1, 1), size=1.0, color=None, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); bs.inputs['Roughness'].default_value = 0.8
    if tex:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(PH, tex)); mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1
        nt.links.new(im.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = (*tint, 1); nt.links.new(mix.outputs[2], bs.inputs['Base Color'])
    elif color: bs.inputs['Base Color'].default_value = (*color, 1)
    m['size'] = size
    return m


def slab(name, lo, hi, mat, faces='xXyYzZ', group=A, w=1.0):
    """A box with only the faces you ask for, its picture laid on in metres."""
    x0, y0, z0 = lo; x1, y1, z1 = hi; s = mat['size']; v, f, uv = [], [], []
    quads = {'x': ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), 1), 'X': ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), 1), 'y': ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), 0),
             'Y': ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), 0), 'z': ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), 2), 'Z': ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), 2)}
    for k in faces:
        a = quads[k]; i = len(v); v += a[:4]; f.append((i, i + 1, i + 2, i + 3)); uv += [((q[1], q[2]) if a[4] == 1 else (q[0], q[2]) if a[4] == 0 else (q[0], q[1])) for q in a[:4]]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); l = me.uv_layers.new(name='UVMap'); 
    for i, q in enumerate(uv): l.data[i].uv = (q[0] / s, q[1] / s)
    me.materials.append(mat); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); group.append(o); weight[name] = w
    return o


wall = material('wall', 'painted_plaster_wall_diff_1k.jpg', (0.52, 0.66, 0.66), 1.7); floor = material('floor', 'wood_floor_worn_diff_1k.jpg', (1.0, 0.86, 0.74), 1.6); white = material('white', color=(0.70, 0.68, 0.62)); rugm = material('rug', 'fabric_pattern_07_diff_1k.jpg', (1, 1, 1), 0.8); slat = material('slat', color=(0.78, 0.74, 0.64)); trim = material('trim', color=(0.62, 0.58, 0.50)); sill = material('sill', color=(0.66, 0.62, 0.55))
slab('floor', (-W, -D, -0.1), (W, D, 0), floor, 'Z', w=1.15)
slab('ceiling', (-W, -D, H), (W, D, H + 0.1), white, 'z', w=0.45)
slab('north', (-W, D, 0), (W, D + 0.1, H), wall, 'y'); slab('south', (-W, -D - 0.1, 0), (W, -D, H), wall, 'Y'); slab('east', (W, -D, 0), (W + 0.1, D, H), wall, 'x')
y0, y1, z0, z1 = WIN
for n, a, b in (('west1', (-D, 0), (y0, H)), ('west2', (y1, 0), (D, H)), ('west3', (y0, 0), (y1, z0)), ('west4', (y0, z1), (y1, H))): slab(n, (-W - 0.1, a[0], a[1]), (-W, b[0], b[1]), wall, 'X')
slab('reveal', (-W - 0.16, y0, z0), (-W, y1, z1), sill, '', w=0.6)
bpy.data.objects.remove(bpy.data.objects['reveal']); A.pop()
slab('sill', (-W - 0.16, y0 - 0.04, z0 - 0.04), (-W + 0.07, y1 + 0.04, z0), sill, 'XyYzZ', w=0.7); slab('lintel', (-W - 0.16, y0, z1), (-W + 0.0, y1, z1 + 0.03), sill, 'z', w=0.5); slab('jamb1', (-W - 0.16, y0 - 0.03, z0), (-W, y0, z1), sill, 'Y', w=0.5); slab('jamb2', (-W - 0.16, y1, z0), (-W, y1 + 0.03, z1), sill, 'y', w=0.5)
for i, (a, b) in enumerate((((-W, D - 0.02, 0), (W, D, 0.11)), ((-W, -D, 0), (W, -D + 0.02, 0.11)))): slab('skirt%d' % i, a, b, trim, 'yZ' if i == 0 else 'YZ', w=0.5)
slab('skirt2', (W - 0.02, -D, 0), (W, D, 0.11), trim, 'xZ', w=0.5); slab('skirt3', (-W, -D, 0), (-W + 0.02, D, 0.11), trim, 'XZ', w=0.5)
for y in (y0 + 0.001, (y0 + y1) / 2 - 0.02, y1 - 0.041): slab('bar%.1f' % y, (-W - 0.15, y, z0), (-W - 0.11, y + 0.04, z1), trim, 'xXyY', w=0.4)
for i in range(16):                                   # the blinds, a few of them hanging crooked
    z = z1 - 0.05 - i * 0.068; me = bpy.data.meshes.new('slat%d' % i); t = math.radians(24 if i not in (6, 11) else 52); dx, dz = 0.026 * math.cos(t), 0.026 * math.sin(t); sag = 0.03 if i == 11 else 0.0
    me.from_pydata([(-W - 0.05 - dx, y0 + 0.02, z - dz), (-W - 0.05 + dx, y0 + 0.02, z + dz), (-W - 0.05 + dx, y1 - 0.02, z + dz - sag), (-W - 0.05 - dx, y1 - 0.02, z - dz - sag)], [], [(0, 1, 2, 3)]); l = me.uv_layers.new(name='UVMap')
    for k, q in enumerate(((0, 0), (.05, 0), (.05, 1.6), (0, 1.6))): l.data[k].uv = q
    me.materials.append(slat); o = bpy.data.objects.new('slat%d' % i, me); sc.collection.objects.link(o); A.append(o); weight[o.name] = 0.8
for y in (y0 + 0.25, y1 - 0.25): slab('cord%.1f' % y, (-W - 0.022, y, z0 + 0.03), (-W - 0.018, y + 0.004, z1), trim, 'X', w=0.4)
slab('rug', (-1.85, -0.35, 0.0), (0.45, 1.25, 0.012), rugm, 'xXyYZ', w=1.3)

# ------------------------------------------------------------------ furniture
put(prop(36, 'cabinet'), -0.75, D - 0.312, 0, 0, group=A, w=1.3, solid=True); books = put(prop(38, 'books'), -0.75, D - 0.312 - 0.14, 0.45, 0, group=A, w=1.8)
tv = put(prop(4, 'tv'), -0.75, D - 0.33, 0.842, 4, group=A, w=1.7, solid=True); put(prop(6, 'wardrobe'), 1.05, D - 0.285, 0, 0, 1.06, group=A, w=1.1, solid=True)
put(prop(10, 'door'), -1.45, -D + 0.045, 0, 180, 1.08, group=A, w=1.25)
for a, b in (((-1.93, 0), (-1.87, 2.02)), ((-1.03, 0), (-0.97, 2.02)), ((-1.95, 2.02), (-0.95, 2.1))): slab('frame%.2f%.1f' % a, (a[0], -D, a[1]), (b[0], -D + 0.07, b[1]), trim, 'xXYZz', w=0.6)
put(haven('vintage_day_bed'), W - 0.44, -0.62, 0, -90, group=A, w=1.25, solid=True)
put(haven('SchoolDesk_01', 2200), -W + 0.36, -0.12, 0, 90, group=A, w=1.1, solid=True); put(haven('SchoolChair_01', 2400), -W + 1.12, -0.32, 0, -62, w=1.0, solid=True)
put(haven('painted_wooden_nightstand'), W - 0.30, 0.72, 0, -90, w=1.1, solid=True); put(haven('painted_wooden_shelves'), 0.05, -D + 0.20, 0, 180, w=1.1, solid=True)
amp = put(prop(14, 'amp'), -2.12, D - 0.32, 0, 14, 1.25, w=1.9, solid=True); put(prop(16, 'guitar'), -2.62, D - 0.30, 0.0, 22, 1.0, (-13, 3), w=2.2)
put(haven('boombox', 3600), -W + 0.42, 1.30, 0, 74, w=1.5, solid=True)
put(prop(30, 'console'), -0.62, 1.02, 0.012, -7, w=2.0); put(prop(32, 'pad1'), -1.02, 0.60, 0.02, 24, 1.0, (-78, 0), w=2.2); put(prop(34, 'pad2'), -0.25, 0.52, 0.02, -31, 1.0, (-78, 0), w=2.2)
put(haven('throw_pillows_01', 2200), -0.66, 0.02, 0.012, 172, 0.95, w=1.2); cases = haven('vintage_suitcase', 3200, pick=lambda o: '02' not in o.data.materials[0].name)
put(cases, 2.32, D - 0.32, 0, 8, w=1.3, solid=True); put(haven('cardboard_box_01', 900), 2.62, D - 0.95, 0, 80, w=1.0, solid=True)
put(haven('dirty_football', 1000), 1.35, -1.55, 0, 40, w=1.1); put(haven('baseball_bat', 700), W - 0.13, -D + 0.16, 0.02, 0, 1.0, (-7, 7), w=1.0); put(haven('plastic_crate_01', 2600), 0.86, -D + 0.30, 0, 96, 1.15, w=1.1, solid=True)
put(haven('dartboard', 1400), 1.72, -D + 0.02, 1.36, 180, w=1.5); lamp = put(haven('modern_ceiling_lamp_01', 1600, drop=('zzz',)), 0.1, 0.1, H - 0.86, 0, 0.9, w=0.8)
put(prop(12, 'clock'), -0.75, D - 0.02, 2.02, 0, 0.62, w=2.0)
for k, (num, x, y, z, t) in enumerate(((18, -2.56, D - 0.006, 1.42, 1.5), (20, -1.90, D - 0.006, 1.52, -2), (22, W - 0.006, -1.42, 1.42, 1), (24, W - 0.006, -0.84, 1.50, -1.5), (26, W - 0.006, -0.26, 1.42, 2), (28, W - 0.006, 0.34, 1.47, -1))):
    o = prop(num, 'poster%d' % k); o.data.transform(Matrix.Rotation(math.radians(t), 4, 'Y')); put(o, x, y, z, 0 if k < 2 else -90, 1.95, w=3.0)

# small things that stand on other things
put(haven('alarm_clock_01', 1500), W - 0.33, 0.60, top(W - 0.33, 0.60), -70, w=1.6); put(haven('potted_plant_04', 2600), W - 0.26, 0.86, top(W - 0.26, 0.86), 30, 0.8, w=1.2)
desk = top(-W + 0.36, -0.12); photo = put(haven('standing_picture_frame_01', 500), -W + 0.26, -0.22, top(-W + 0.26, -0.22), 14, 1.2, w=2.8); put(prop(8, 'can'), -W + 0.22, 0.16, top(-W + 0.22, 0.16), 60, 0.72, w=2.0)
put(haven('book_encyclopedia_set_01', 3000), 0.05, -D + 0.22, top(0.05, -D + 0.22) + 0.002, 180, 0.72, w=1.2)

# her things: the keys and the old red bandana, which the game can take away
def plain(name, bm, mat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

bm = bmesh.new(); n = 22; rnd = np.random.default_rng(7); wave = [(rnd.uniform(2, 9), rnd.uniform(2, 9), rnd.uniform(0, 6.3), rnd.uniform(.3, 1)) for _ in range(9)]
grid = {}
for i in range(n + 1):
    for j in range(n + 1 - i):                       # a folded triangle, thicker where it is folded, with creases
        u, v = i / n, j / n; h = sum(a * math.sin(p * u * 2 + q * v * 2 + c) for p, q, c, a in wave) / 9; e = min(u, v, 1 - u - v) * 6
        grid[i, j] = bm.verts.new((u * 0.27 + 0.012 * h, v * 0.27 - 0.012 * h, 0.004 + min(1, e) * (0.012 + 0.012 * h)))
for i in range(n):
    for j in range(n - i):
        bm.faces.new((grid[i, j], grid[i + 1, j], grid[i, j + 1]))
        if i + j < n - 1: bm.faces.new((grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]))
uvl = bm.loops.layers.uv.new('UVMap')
for f in bm.faces:
    for l in f.loops: l[uvl].uv = (l.vert.co.x * 3.4, l.vert.co.y * 3.4)
red = material('bandana', color=(0.42, 0.018, 0.022)); nt = red.node_tree; vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 17; vo.inputs['Randomness'].default_value = 0.25; uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'; nt.links.new(uvn.outputs[0], vo.inputs[0]); ra = nt.nodes.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].position = 0.10; ra.color_ramp.elements[0].color = (0.75, 0.70, 0.62, 1); ra.color_ramp.elements[1].position = 0.17; ra.color_ramp.elements[1].color = (0.40, 0.016, 0.02, 1); nt.links.new(vo.outputs['Distance'], ra.inputs[0]); nt.links.new(ra.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
bandana = put(plain('bandana', bm, red), -W + 0.42, -0.02, desk + 0.002, 18, w=2.6)
bm = bmesh.new(); steel = material('steel', color=(0.62, 0.60, 0.55)); 
ring = [(math.cos(a) * 0.016, math.sin(a) * 0.016) for a in np.linspace(0, 2 * math.pi, 15)[:-1]]
for a, b in zip(ring, ring[1:] + ring[:1]):
    q = [bm.verts.new((p[0] * k, p[1] * k, z)) for p in (a, b) for k, z in ((1, 0.001), (1, 0.004), (0.86, 0.004))]; bm.faces.new((q[0], q[3], q[4], q[1])); bm.faces.new((q[1], q[4], q[5], q[2]))
for ang, ln in ((20, 0.062), (68, 0.055), (118, 0.045)):
    r = Matrix.Rotation(math.radians(ang), 4, 'Z')
    for x0_, x1_, w_ in ((0.012, 0.034, 0.011), (0.034, ln, 0.0042)):
        c = [bm.verts.new(r @ Vector((x, y, z))) for z in (0.001, 0.0038) for x, y in ((x0_, -w_), (x1_, -w_), (x1_, w_), (x0_, w_))]
        for q in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([c[i] for i in q])
keys = put(plain('keys', bm, steel), -W + 0.50, -0.30, top(-W + 0.50, -0.30) + 0.001, -40, 1.25, w=1.6)

# ------------------------------------------------------------------ materials that bake well
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for bs in [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']:
        for k in ('Metallic', 'Transmission Weight', 'Alpha'):
            for l in list(bs.inputs[k].links): m.node_tree.links.remove(l)
            bs.inputs[k].default_value = 1.0 if k == 'Alpha' else 0.0
    if 'globe' in m.name or 'glass' in m.name:
        bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        for l in list(bs.inputs['Base Color'].links): m.node_tree.links.remove(l)
        bs.inputs['Base Color'].default_value = (0.85, 0.82, 0.74, 1)
PHOTO = os.path.join(HERE, 'photo.jpg')
if os.path.exists(PHOTO):
    m = next(m for m in photo.data.materials if 'artwork' in m.name); nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(PHOTO); nt.links.new(im.outputs[0], bs.inputs['Base Color'])
    idx = photo.data.materials.find(m.name); me = photo.data; uv = me.uv_layers['UVMap'].data; loops = [l for p in me.polygons if p.material_index == idx for l in p.loop_indices]; q = np.array([uv[l].uv for l in loops]); lo, hi = q.min(0), q.max(0)
    for l in loops: uv[l].uv = ((uv[l].uv[0] - lo[0]) / (hi[0] - lo[0]), (uv[l].uv[1] - lo[1]) / (hi[1] - lo[1]))

# ------------------------------------------------------------------ one picture for many things
def overlap(o):
    """Does the thing use the same piece of its picture twice? Then it cannot carry its own light."""
    me = o.data; me.calc_loop_triangles(); uv = np.array([l.uv[:] for l in me.uv_layers['UVMap'].data]); g = np.zeros((256, 256), np.int32); used = 0
    if uv.min() < -0.01 or uv.max() > 1.01: return 9.0
    for t in me.loop_triangles:
        p = uv[list(t.loops)] * 256; a = p.min(0).astype(int); b = np.minimum(p.max(0).astype(int) + 1, 256); d = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[1, 1] - p[0, 1]) * (p[2, 0] - p[0, 0])
        if abs(d) < 1e-6: continue
        X, Y = np.meshgrid(np.arange(a[0], b[0]) + .5, np.arange(a[1], b[1]) + .5); e = [((p[(k + 1) % 3, 0] - p[k, 0]) * (Y - p[k, 1]) - (p[(k + 1) % 3, 1] - p[k, 1]) * (X - p[k, 0])) * np.sign(d) for k in range(3)]; m = (e[0] > 0) & (e[1] > 0) & (e[2] > 0); g[a[1]:b[1], a[0]:b[0]] += m
    return float((g > 1).sum()) / max(1, (g > 0).sum())


def edit(obs):
    for o in bpy.data.objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')


sc.tool_settings.use_uv_select_sync = True
for o in A + B:
    k = overlap(o); src = o.data.uv_layers['UVMap']; new = o.data.uv_layers.new(name='atlas'); src.active_render = True; o.data.uv_layers.active = new
    if k > 0.04 and len(o.data.polygons) > 1: edit([o]); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0); bpy.ops.object.mode_set(mode='OBJECT')
for group in (A, B):
    edit(group); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in group:
        d = o.data.uv_layers['atlas'].data; w = weight[o.name]
        for l in d: l.uv = l.uv * w
    edit(group); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0028, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    print('GROUP', len(group), 'things', sum(len(p.vertices) - 2 for o in group for p in o.data.polygons), 'triangles')

# ------------------------------------------------------------------ light
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True; bg = world.node_tree.nodes['Background']
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.rotation_euler = SUN.to_track_quat('-Z', 'Y').to_euler(); sun.data.angle = math.radians(0.9); sun.data.color = (1.0, 0.70, 0.40)
port = bpy.data.objects.new('portal', bpy.data.lights.new('portal', 'AREA')); sc.collection.objects.link(port); port.data.shape = 'RECTANGLE'; port.data.size = WIN[1] - WIN[0]; port.data.size_y = WIN[3] - WIN[2]; port.location = (-W - 0.155, (WIN[0] + WIN[1]) / 2, (WIN[2] + WIN[3]) / 2); port.rotation_euler = Vector((1, 0, 0)).to_track_quat('-Z', 'Y').to_euler(); port.data.color = (0.80, 0.88, 1.0)
lamp_at = Vector((0.1, 0.1, H - 0.86 + 0.18)); bulb = bpy.data.objects.new('bulb', bpy.data.lights.new('bulb', 'POINT')); sc.collection.objects.link(bulb); bulb.location = lamp_at; bulb.data.shadow_soft_size = 0.14; bulb.data.color = (1.0, 0.70, 0.40)
lo, hi = bounds([tv]); glow = bpy.data.objects.new('glow', bpy.data.lights.new('glow', 'AREA')); sc.collection.objects.link(glow); glow.data.shape = 'RECTANGLE'; glow.data.size = 0.62; glow.data.size_y = 0.46; glow.location = ((lo.x + hi.x) / 2 - 0.14, lo.y - 0.03, (lo.z + hi.z) / 2); glow.rotation_euler = Vector((0.07, -1, -0.05)).to_track_quat('-Z', 'Y').to_euler(); glow.data.color = (0.50, 0.72, 1.0)
lamp.visible_shadow = False                          # the bulb sits inside its globe
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 5; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False


def modes(day, lamps):
    bg.inputs[0].default_value = (0.62, 0.72, 0.92, 1); bg.inputs[1].default_value = 0.6 if day else 0.012; sun.data.energy = 30 if day else 0; port.data.energy = 105 if day else 1.6; bulb.data.energy = 76 if lamps else 0; glow.data.energy = 9 if lamps else 0


def look(path, at, to, lens=20):
    cam = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if not cam.users_collection: sc.collection.objects.link(cam)
    cam.data.lens = lens; cam.location = at; cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam; sc.render.resolution_x, sc.render.resolution_y = 960, 600; sc.render.filepath = path; sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)


sc.view_settings.view_transform = 'Standard'
if '--desk' in sys.argv:
    sc.cycles.samples = 24; sc.cycles.use_denoising = True; modes(True, False); look('/tmp/t/desk.jpg', (-1.95, -0.05, 1.25), (-2.75, -0.15, 0.85), 34); sys.exit(0)
if QUICK:
    sc.cycles.samples = 40; sc.cycles.use_denoising = True
    modes(True, False); look('/tmp/t/room0.jpg', (2.2, -2.2, 1.7), (-1.2, 1.2, 0.8)); look('/tmp/t/room1.jpg', (-1.6, -2.2, 1.6), (1.8, 1.0, 0.8)); look('/tmp/t/room2.jpg', (-0.6, 1.9, 1.7), (-0.4, -2.0, 0.7)); look('/tmp/t/room3.jpg', (-1.9, -0.15, 1.35), (-2.75, -0.1, 0.82), 32)
    modes(False, True); look('/tmp/t/room4.jpg', (2.2, -2.2, 1.7), (-1.2, 1.2, 0.8)); look('/tmp/t/room5.jpg', (-2.4, 0.9, 1.6), (2.4, -1.2, 0.8))
    sys.exit(0)

# ------------------------------------------------------------------ bake
def bake(group, name, size, samples, kind, passes):
    im = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'
    for m in {m for o in group for m in o.data.materials}:
        n = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = im; m.node_tree.nodes.active = n
    for o in bpy.data.objects: o.select_set(False)
    for o in group: o.select_set(True); o.data.uv_layers.active = o.data.uv_layers['atlas']
    bpy.context.view_layer.objects.active = group[0]; sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, pass_filter=passes, margin=0, use_clear=True, target='IMAGE_TEXTURES') if passes else bpy.ops.object.bake(type=kind, margin=0, use_clear=True)
    a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); print('BAKED', name, flush=True)
    return a.reshape(size, size, 4)[::-1, :, :3]


def cover(group, size):
    """Which pixels belong to something, and to which island they belong."""
    g = np.zeros((size, size), bool)
    for o in group:
        me = o.data; me.calc_loop_triangles(); uv = np.array([l.uv[:] for l in me.uv_layers['atlas'].data])
        for t in me.loop_triangles:
            p = uv[list(t.loops)] * size; a = np.maximum(np.floor(p.min(0)).astype(int), 0); b = np.minimum(np.ceil(p.max(0)).astype(int), size); d = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[1, 1] - p[0, 1]) * (p[2, 0] - p[0, 0])
            if abs(d) < 1e-9: continue
            X, Y = np.meshgrid(np.arange(a[0], b[0]) + .5, np.arange(a[1], b[1]) + .5); e = [((p[(k + 1) % 3, 0] - p[k, 0]) * (Y - p[k, 1]) - (p[(k + 1) % 3, 1] - p[k, 1]) * (X - p[k, 0])) * np.sign(d) for k in range(3)]; g[a[1]:b[1], a[0]:b[0]] |= (e[0] >= 0) & (e[1] >= 0) & (e[2] >= 0)
    return g[::-1]


from scipy import ndimage as nd
from PIL import Image
def spread(a, m, sigma=0.0):
    """Smooth inside the used pixels only, then let the colours run out into the gaps so nothing dark bleeds in."""
    m = m.astype(np.float32); out = a
    if sigma: k = nd.gaussian_filter(m, sigma) + 1e-6; out = np.stack([nd.gaussian_filter(a[..., c] * m, sigma) / k for c in range(3)], -1); out = np.where(m[..., None] > 0, out, 0)
    i = nd.distance_transform_edt(m < 0.5, return_distances=False, return_indices=True); return out[i[0], i[1]]


BIG, SMALL = 2048, 1024
for g, group in (('a', A), ('b', B)):
    full, half = cover(group, BIG), cover(group, SMALL); print('USED', g, '%.2f' % full.mean())
    modes(True, False); color = bake(group, 'color', BIG, 6, 'DIFFUSE', {'COLOR'}); color = spread(color, full & (color.max(-1) > 0) | full); s = np.clip(np.where(color <= 0.0031308, color * 12.92, 1.055 * np.maximum(color, 1e-9) ** (1 / 2.4) - 0.055), 0, 1); Image.fromarray((s * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'room_%s.webp' % g), quality=84, method=6)
    for n, (day, lamps) in (('day', (True, False)), ('lamp', (False, True))):
        modes(day, lamps); light = bake(group, n, SMALL, 260, 'DIFFUSE', {'DIRECT', 'INDIRECT'}); light = spread(light, half, 0.85); print('LIGHT', g, n, 'mean %.3f  99%% %.3f  max %.3f' % (light[half].mean(), np.percentile(light[half], 99), light.max()), flush=True)
        Image.fromarray((np.sqrt(np.clip(light / 4, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'room_%s_%s.webp' % (g, n)), quality=88, method=6)

# ------------------------------------------------------------------ write the shapes
P = Pack(); P.meta = {'boxes': boxes, 'half': [W, D, H], 'window': WIN, 'geo': {}, 'lamp': list(lamp_at), 'tv': list(glow.location), 'desk': [-W + 0.42, -0.15, desk]}
def shape(key, obs, group):
    p, u, n = [], [], []
    for o in obs:
        me = o.data; me.calc_loop_triangles(); uv = me.uv_layers['atlas'].data
        for t in me.loop_triangles:
            for l, v in zip(t.loops, t.vertices): p.append(me.vertices[v].co[:]); u.append(uv[l].uv[:])
    p, u = np.array(p), np.array(u); u[:, 1] = 1 - u[:, 1]; q, s, o_ = quant(p); uq = np.clip(np.round(u * 65535), 0, 65535).astype(np.uint16); rows = np.concatenate([q.astype(np.int32), uq.astype(np.int32)], 1); un, first, inv = np.unique(rows, axis=0, return_index=True, return_inverse=True); order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order)); un = un[order]; inv = rank[inv.reshape(-1)]
    P.add(key + '.p', un[:, :3].astype(np.int16), 3, True); P.add(key + '.u', un[:, 3:].astype(np.uint16), 2, True); P.add(key + '.i', inv.astype(np.uint16 if len(un) < 65536 else np.uint32), 1, False); P.meta['geo'][key] = {'s': s, 'o': o_, 'g': group}; print('SHAPE', key, len(un), 'corners', len(inv) // 3, 'triangles')
shape('a', A, 'a'); shape('b', [o for o in B if o not in (keys, bandana)], 'b'); shape('keys', [keys], 'b'); shape('bandana', [bandana], 'b')
P.save(os.path.join(OUT, 'room.pack'))
