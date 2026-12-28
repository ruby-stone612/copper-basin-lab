"""Street furniture from Poly Haven (CC0), made light enough for the game: shapes in assets/street.pack, all pictures on two sheets.
Run: blender -b -P ninth-block/tools/street.py -- <folder with Poly Haven models>
street.webp holds colour, with roughness in its alpha; street_n.webp holds the bumps. Models stand on the ground with their middle at 0."""
import bpy, json, os, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.expanduser('~/work/py')]
from pack import Pack, quant
from PIL import Image
PH = sys.argv[sys.argv.index('--') + 1]
OUT, SHEET = os.path.join(HERE, '..', 'assets'), 2048

# name: model, parts to keep (start of the object name), triangles, what it is made of
MODELS = {
    'bench': ('painted_wooden_bench', '', 630, 'wood'), 'bag': ('trashbag', '', 520, 'soft'), 'can': ('metal_trash_can', 'metal_trash_can!', 760, 'metal'), 'rust': ('metal_trash_can', 'metal_trash_can_rust', 760, 'metal'),
    'barrel': ('Barrel_01', '', 560, 'metal'), 'barrier': ('concrete_road_barrier_02', '', 640, 'concrete'), 'planter': ('planter_box_01', '', 700, 'wood'), 'trough': ('planter_box_02', '', 900, 'metal'),
    'seats': ('outdoor_table_chair_set_01', '', 2900, 'metal'), 'picnic': ('wooden_picnic_table', '', 1300, 'wood'), 'box1': ('utility_box_01', '', 520, 'metal'), 'box2': ('utility_box_02', '', 640, 'metal'),
    'cover': ('covered_car', '', 2700, 'metal'), 'tyre': ('old_tyre', '', 420, 'soft'), 'crate': ('wooden_crate_01', '', 620, 'wood'), 'basket': ('plastic_crate_01', '', 1100, 'wood'), 'jerry': ('metal_jerrycan', '', 460, 'metal'),
}
SMALL = ('table_diff', 'bottom_diff', 'old_tyre', 'plastic_crate', 'jerrycan')      # these get a quarter of a tile

tiles, pack, meta = {}, Pack(), {}
color, bump = Image.new('RGBA', (SHEET, SHEET)), Image.new('RGB', (SHEET, SHEET), (128, 128, 255))
big, little = [(x * 512, y * 512) for y in range(4) for x in range(4)], []


def tile(folder, j, m):
    """Puts a material's pictures on the sheets once, and says where."""
    img = lambda t: os.path.join(folder, j['images'][j['textures'][t['index']]['source']]['uri'].replace('%20', ' '))
    p = m['pbrMetallicRoughness']; c, r, n = img(p['baseColorTexture']), img(p['metallicRoughnessTexture']), img(m['normalTexture'])
    if c in tiles: return tiles[c]
    small = any(s in c for s in SMALL)
    if small:
        if not little: x, y = big.pop(); little.extend([(x, y), (x + 256, y), (x, y + 256), (x + 256, y + 256)])
        at, s = little.pop(0), 256
    else: at, s = big.pop(0), 512
    a = Image.open(c).convert('RGB').resize((s, s), Image.LANCZOS); b = Image.open(r).convert('RGB').resize((s, s), Image.LANCZOS).split()[1]
    a.putalpha(b.point(lambda v: max(20, v))); color.paste(a, at); bump.paste(Image.open(n).convert('RGB').resize((s, s), Image.LANCZOS), at)
    tiles[c] = (at[0], at[1], s); return tiles[c]


for name, (model, pick, faces, stuff) in MODELS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    folder = os.path.join(PH, model); path = os.path.join(folder, model + '.gltf'); j = json.load(open(path)); bpy.ops.import_scene.gltf(filepath=path)
    look = {m['name']: tile(folder, j, m) for m in j['materials'] if pick == '' or ('rust' in m['name']) == ('rust' in pick)}
    obs = [o for o in bpy.data.objects if o.type == 'MESH' and (pick == '' or ('rust' in o.name) == ('rust' in pick))]; total = sum(len(o.data.polygons) for o in obs)
    P, N, T, I, n = [], [], [], [], 0
    for o in obs:
        me = o.data; me.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix(); bpy.context.view_layer.objects.active = o
        share = faces * (0.075 if 'wheel' in o.name else 0.7 if model == 'covered_car' else len(me.polygons) / total)
        if share < len(me.polygons): d = o.modifiers.new('d', 'DECIMATE'); d.ratio = share / len(me.polygons); d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
        me = o.data
        if me.has_custom_normals: o.select_set(True); bpy.ops.mesh.customdata_custom_splitnormals_clear()
        me.shade_smooth(); me.set_sharp_from_angle(angle=0.75); me.calc_loop_triangles()
        tri = np.array([t.loops[:] for t in me.loop_triangles]); mi = np.array([t.material_index for t in me.loop_triangles]); vi = np.array([l.vertex_index for l in me.loops]); co = np.array([v.co[:] for v in me.vertices]); no = np.array([c.vector[:] for c in me.corner_normals]); uv = np.array([u.uv[:] for u in me.uv_layers[0].data])
        for k, mat in enumerate(me.materials):
            t = tri[mi == k].reshape(-1)
            if not len(t): continue
            x, y, s = look[mat.name.split('.')[0]] if mat.name.split('.')[0] in look else look[mat.name]; q = np.clip(uv[t], 0.004, 0.996); q = np.stack([(x + q[:, 0] * s) / SHEET, (y + (1 - q[:, 1]) * s) / SHEET], 1)
            P.append(co[vi[t]]); N.append(no[t]); T.append(q)
    P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T); lo, hi = P.min(0), P.max(0); P = P - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]
    n8, t16 = np.clip(np.round(N * 127), -127, 127).astype(np.int8), np.round(T * 65535).astype(np.uint16); key = np.concatenate([np.round(P * 5000), n8, t16], 1).astype(np.int64); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    p16, s, o = quant(P[first]); pack.add(name + '.p', p16, 3); pack.add(name + '.n', n8[first], 3); pack.add(name + '.u', t16[first], 2); pack.add(name + '.i', back.reshape(-1).astype(np.uint16), 1)
    half = (hi - lo) / 2; meta[name] = {'s': s, 'o': o, 'size': [round(float(half[0]), 3), round(float(half[1]), 3), round(float(hi[2] - lo[2]), 3)], 'stuff': stuff}; print('SHAPE', name, len(back) // 3, 'triangles', len(first), 'corners', meta[name]['size'])

pack.meta = meta; pack.save(os.path.join(OUT, 'street.pack')); color.save(os.path.join(OUT, 'street.webp'), quality=78, alpha_quality=60, method=6); bump.save(os.path.join(OUT, 'street_n.webp'), quality=84, method=6)
print('SHEETS', os.path.getsize(os.path.join(OUT, 'street.webp')), os.path.getsize(os.path.join(OUT, 'street_n.webp')))
