"""Everybody except Lucia. Source: Microsoft Rocketbox avatars, MIT license. Run: blender -b -P tools/people.py [-- name ...]"""
import glob, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figure import *

SRC = os.environ.get('ROCKETBOX', os.path.expanduser('~/work/rb'))
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
CAST = {                                                                     # name in the game: source, seen close up
    'mags': ('Business_Female_02', True), 'vin': ('Business_Male_04', True), 'rourke': ('Business_Female_01', True), 'dez': ('Male_Adult_12', True),
    'thug1': ('Male_Adult_11', False), 'thug2': ('Male_Adult_20', False), 'thug3': ('Male_Adult_07', False), 'thug4': ('Male_Adult_09', False), 'thug5': ('Delivery_Male_01', False),
    'crew1': ('Male_Adult_04', False), 'crew2': ('Male_Adult_17', False), 'crew3': ('Male_Adult_10', False), 'crew4': ('Wood_Male_01', False),
    'f1': ('Female_Adult_01', False), 'f2': ('Female_Adult_05', False), 'f3': ('Female_Adult_07', False), 'f4': ('Female_Adult_12', False), 'f5': ('Female_Adult_15', False), 'f6': ('Female_Adult_17', False),
    'm1': ('Male_Adult_05', False), 'm2': ('Male_Adult_08', False), 'm3': ('Male_Adult_13', False), 'm4': ('Male_Adult_16', False),
    'worker': ('Construction_Male_03', False), 'pilot': ('Pilot_Male_01', False), 'police': ('Police_Male_01', False),
}
B = 'Bip01 '
BMAP = {'Bip01': 'hips', B + 'Pelvis': 'hips', B + 'Spine': 'spine', B + 'Spine1': {'spine': .55, 'chest': .45}, B + 'Spine2': 'chest', B + 'Neck': 'neck', B + 'Head': 'head',
        B + 'MJaw': 'jaw', B + 'MBottomLip': 'jaw', B + 'MTongue': 'jaw', B + 'LMouthBottom': 'jaw', B + 'RMouthBottom': 'jaw',
        B + 'LMouthCorner': {'head': .6, 'jaw': .4}, B + 'RMouthCorner': {'head': .6, 'jaw': .4}}
for s in 'LR':
    BMAP.update({B + s + ' Clavicle': 'shoulder_' + s, B + s + ' UpperArm': 'upperarm_' + s, B + s + ' Forearm': 'forearm_' + s, B + s + ' Hand': 'hand_' + s,
                 B + s + ' Thigh': 'thigh_' + s, B + s + ' Calf': 'shin_' + s, B + s + ' Foot': 'foot_' + s, B + s + ' Toe0': 'foot_' + s})
    for k in ('0', '01', '02'):
        BMAP[B + s + ' Finger' + k] = 'hand_' + s
    for f in '1234':
        BMAP.update({B + s + ' Finger' + f: 'fingers_' + s, B + s + ' Finger' + f + '1': 'tips_' + s, B + s + ' Finger' + f + '2': 'tips_' + s})


def split(p, mats, me):
    """One part per material."""
    idx = np.empty(len(me.loop_triangles), int)
    me.loop_triangles.foreach_get('material_index', idx)
    out = {}
    for i, m in enumerate(mats):
        k = idx == i
        if k.any():
            q = Part(m, p.v, p.f, p.uv, p.w)
            q.keep(k)
            out[m] = q
    return out


def person(pk, name, src, close):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = os.path.join(SRC, src)
    bpy.ops.wm.fbx_import(filepath=os.path.join(d, src + '.fbx'))
    A = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    M = A.matrix_world
    j = lambda b: np.array(M @ A.data.bones[B + b].head_local)
    J = {'root': np.zeros(3), 'hips': j('Pelvis') + [0, 0, .03], 'spine': j('Spine'), 'chest': j('Spine1') * .6 + j('Spine2') * .4, 'neck': j('Neck'), 'head': j('Head'), 'jaw': j('MJaw')}
    R = {}
    for s, sg in (('L', 1), ('R', -1)):
        J.update({'shoulder_' + s: j(s + ' Clavicle'), 'upperarm_' + s: j(s + ' UpperArm'), 'forearm_' + s: j(s + ' Forearm'), 'hand_' + s: j(s + ' Hand'),
                  'fingers_' + s: np.mean([j(s + ' Finger' + f) for f in '1234'], 0), 'tips_' + s: np.mean([j(s + ' Finger' + f + '1') for f in '1234'], 0),
                  'thigh_' + s: j(s + ' Thigh'), 'shin_' + s: j(s + ' Calf'), 'foot_' + s: j(s + ' Foot')})
        u = between(J['forearm_' + s] - J['upperarm_' + s], DIR['upperarm_' + s])
        f = between(J['hand_' + s] - J['forearm_' + s], DIR['forearm_' + s])
        h = between(J['fingers_' + s] - J['hand_' + s], DIR['hand_' + s])
        ax = unit(DIR['hand_' + s])
        t = h @ (j(s + ' Finger01') - J['hand_' + s])                        # turn the hand until the thumb points forward
        t = unit(t - ax * (t @ ax))
        a = math.atan2(np.cross(t, [0, -1, 0]) @ ax, t @ [0, -1, 0])
        tw = lambda k: np.array(Matrix.Rotation(a * k, 3, Vector(ax)))
        toe = j(s + ' Toe0') - J['foot_' + s]
        splay = math.degrees(math.atan2(sg * toe[0], -toe[1]))
        R.update({'upperarm_' + s: u, 'forearm_' + s: tw(.45) @ f, 'hand_' + s: tw(1) @ h, 'thigh_' + s: between(J['shin_' + s] - J['thigh_' + s], DIR['thigh_' + s]),
                  'shin_' + s: between(J['foot_' + s] - J['shin_' + s], DIR['shin_' + s]), 'foot_' + s: rot_z(-sg * max(0, splay - 6))})
    parts = {}
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        p = grab(o, BMAP)
        un = p.w.sum(1) < 1e-4
        p.w[un, INDEX['hips']] = 1
        for m, q in split(p, [x.name for x in o.data.materials], o.data).items():
            parts.setdefault(m, []).append(q)
    every = [p for l in parts.values() for p in l]
    J = repose(every, J, R)
    low = min(p.v[:, 2].min() for p in every)
    for p in every:
        p.v[:, 2] -= low
    for n in J:
        J[n] = J[n] - [0, 0, low if n != 'root' else 0]

    # one picture. Close people: 2048 x 1536, the others 1024 x 1536
    tex = {os.path.basename(f)[:-4]: f for f in glob.glob(d + '/*.png')}
    find = lambda *k: next((f for n, f in sorted(tex.items()) if all(x in n for x in k) and ('glasses' in k) == ('glasses' in n)), None)
    if close:
        at, cells = Atlas((2048, 1536)), {'body': (0, 0, 1024, 1024), 'head': (1024, 0, 1024, 1024), 'opacity': (0, 1024, 1024, 512), 'glasses': (1024, 1024, 256, 128)}
        nm = Atlas((2048, 1536), (128, 128, 255))
    else:
        at, cells, nm = Atlas((1024, 1536)), {'body': (0, 0, 1024, 1024), 'head': (0, 1024, 512, 512), 'opacity': (512, 1024, 512, 384), 'equipment': (512, 1408, 256, 128), 'helmet': (512, 1408, 256, 128), 'tools': (768, 1408, 256, 128), 'pistol': (768, 1408, 256, 128)}, None
    rough = {'body': .84, 'head': .58, 'opacity': .62, 'glasses': .3}
    solid, clear = [], []
    for m, l in parts.items():
        kind = next(k for k in ('glasses', 'opacity', 'equipment', 'helmet', 'tools', 'pistol', 'body', 'head') if k in m)
        see = kind in ('glasses', 'opacity')
        f = find(kind, 'color')
        im = Image.open(f).convert('RGBA')
        if see:
            im = bleed(im, 12) if max(im.size) <= 512 else bleed(im.resize((1024, 1024), Image.LANCZOS), 16)
        else:
            im.putalpha(255)
        to = at.cell(im, cells[kind], (0, 0, 1, 1), rough.get(kind, .7))
        if nm and find(kind, 'normal'):
            nm.cell(Image.open(find(kind, 'normal')).convert('RGB'), cells[kind])
        for p in l:
            p.uv = to(p.uv - np.floor(p.uv.reshape(-1, 2).min(0) + 1e-3))
            (clear if see else solid).append(p)
    tree = tree_of(solid)
    for p in every:
        p.nrm = normals(p)
        ao = np.clip(openness(p.v, p.nrm, tree, 40, .35) * 1.12 + .06, .25, 1)
        if p in clear:
            c = J['head'] + [0, 0, .09]
            out = unit(p.v - c)
            p.nrm = unit(out + p.nrm * np.sign((p.nrm * out).sum(1, keepdims=True)) * .6)
            ao = np.clip(ao + .25, .5, 1)
        p.tint = np.repeat(ao[:, None], 3, 1)
    N = merge(solid)
    info = {'joints': joint_list(J), 'height': round(float(max(p.v[:, 2].max() for p in solid)), 3), 'near': store(pk, name + '.near', N)}
    if clear:
        info['hair'] = store(pk, name + '.hair', merge(clear))
    info['far'] = store(pk, name + '.far', lighter(N, 1500 if close else 1200))
    hd = np.concatenate([p.v[p.w[:, INDEX['head']] > .6] for p in solid])
    z = J['head'][2] + .055
    ring = hd[np.abs(hd[:, 2] - z) < .02]
    info['ear'] = [round(float(np.abs(ring[:, 0]).max()), 4), round(float(ring[np.argmax(np.abs(ring[:, 0])), 1]), 4), round(float(z), 4)]
    info['close'] = close
    os.makedirs(OUT + '/people', exist_ok=True)
    at.im.save(OUT + '/people/%s.webp' % name, quality=84 if close else 78, method=6, exact=True)
    if nm:
        nm.im.convert('RGB').resize((1024, 768), Image.LANCZOS).save(OUT + '/people/%s_n.webp' % name, quality=82, method=6)
    orm = Image.merge('RGB', (Image.new('L', at.im.size, 255), at.rough, at.metal)).resize((128, 96) if close else (64, 96), Image.BOX)
    orm.save(OUT + '/people/%s_r.png' % ('close' if close else 'plain'), optimize=True)
    return info


if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    pk = Pack()
    for n, (src, close) in CAST.items():
        if only and n not in only:
            continue
        print('PERSON', n, src)
        pk.meta[n] = person(pk, n, src, close)
    pk.save(os.path.join(OUT, 'people.pack' if not only else 'people_test.pack'))
    print('PEOPLE_DONE')
