"""Lucia, the player's character. Source: "gta 6 Lucia" by Uususykoolaid on Sketchfab, CC BY 4.0. Run: blender -b -P tools/lucia.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figure import *
from PIL import ImageDraw

SRC = os.environ.get('LUCIA', os.path.expanduser('~/work/in/lucia.blend'))
TEX = os.environ.get('LUCIA_TEX', '/tmp/luc/0/')
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
bpy.ops.wm.open_mainfile(filepath=SRC)
K = 1.722 / 2.65                                                            # her height in metres, shoes and hair included

BMAP = {'n93': 'hips', 'n94': 'spine', 'n95': {'spine': .45, 'chest': .55}, 'n96': 'chest', 'n97': 'neck', 'n98': 'head', 'n99': 'head',
        'n100': 'shoulder_L', 'n101': 'upperarm_L', 'n102': 'forearm_L', 'n103': 'hand_L', 'n104': 'fingers_L', 'n105': 'tips_L', 'n106': 'tips_L', 'n107': 'tips_L',
        'n108': 'shoulder_R', 'n109': 'upperarm_R', 'n110': 'forearm_R', 'n111': 'hand_R', 'n112': 'fingers_R', 'n113': 'tips_R', 'n114': 'tips_R', 'n115': 'tips_R',
        'n116': 'thigh_L', 'n117': 'shin_L', 'n118': 'foot_L', 'n119': 'foot_L', 'n120': 'foot_L', 'n121': 'thigh_R', 'n122': 'shin_R', 'n123': 'foot_R', 'n124': 'foot_R', 'n125': 'foot_R'}
OBS = {}
for o in bpy.data.objects:
    if o.type == 'MESH':
        OBS[o.name.split('_', 3)[3] if False else o.name] = o


def ob(key):
    r = [o for n, o in OBS.items() if key in n]
    assert len(r) == 1, (key, [o.name for o in r])
    return r[0]


def get(key, tris=None, tag=''):
    o = ob(key)
    if tris:
        decimate(o, tris)
    p = grab(o, BMAP, K, tag)
    p.name = key
    p.uv = p.uv - np.floor(p.uv.reshape(-1, 2).min(0) + 1e-3)               # the source keeps every picture on its own tile
    return p


# ------------------------------------------------------------------ parts
face, ears, neck = get('_Face_1_30', tag='skin'), get('_Ears_1_30', 420, 'skin'), get('_Neck_1_40', tag='skin')
body, legs = get('_Body_1_40', tag='skin'), get('_Legs_1_40', tag='skin')
arms, nails = get('_Arms_1_40', tag='skin'), get('_FingerNails_1', tag='skin')
shorts = [get('_Shorts_02_0', 5200), get('_Shorts_01_0', 1000), get('_Shorts_06_0', 900), get('_Shorts_08_0', 1300)]
belt, buckle = get('_Shorts_04_1', 700), get('_Shorts_05_0', 420)
tank = [get('_Tanktop_01_0', 2400), get('_Tanktop_01_part', 1900)]
shoes = [get('_ShoeLeft_ShoeLeft_0', 3600), get('_ShoeRight_ShoeRight_0', 3600)]
bandana = get('_Bandana_Bandana', tag='bandana')
teeth, eyes, lash = get('_Teeth_0', 1300), get('_EyeIris_1', tag='eye'), get('_Eyelashes_1')
ring = get('_Earrings_01', 360)
cap, h1, h2, h4 = get('_HairBase_1', 1500, 'hair'), get('_Hair01_0', tag='hair'), get('_Hair02_0', tag='hair'), get('_Hair04_0', tag='hair')

# the lips came without a picture: read their place in the face picture from the skin around the mouth
lips = get('_Lips_1', tag='skin')
fu = np.zeros((len(face.v), 2))
fu[face.f.reshape(-1)] = face.uv.reshape(-1, 2)
mid = np.array((0, -.13, 2.357)) * K
near = np.nonzero((np.abs(face.v - mid) < np.array((.055, .05, .035)) * K).all(1))[0]
poly = lambda v: np.stack([np.ones(len(v)), *(v - mid).T / .02, *((v - mid).T[[0, 2]] / .02) ** 2, (v - mid)[:, 0] ** 2 * (v - mid)[:, 2] / 8e-6], 1)
wt = np.exp(-(((face.v[near] - mid) / np.array((.04, .06, .017)) / K) ** 2).sum(1))[:, None] + .02
fit = np.linalg.lstsq(poly(face.v[near]) * wt, fu[near] * wt, rcond=None)[0]
lu = poly(lips.v) @ fit
lips.uv = lu[lips.f]
print('LIPS off by', np.abs(poly(face.v[near]) @ fit - fu[near]).max(0), lu.min(0), lu.max(0))
nf = len(face.v)
lips.w[:, INDEX['head']] = 1
face = Part('_Face_1_30', np.concatenate([face.v, lips.v]), np.concatenate([face.f, lips.f + nf]), np.concatenate([face.uv, lips.uv]), np.concatenate([face.w, lips.w]), 'skin')

# the right hand is closed round a pistol in the source: use the open left one on both sides
for p in (arms, nails):
    p.keep(p.v[p.f].mean(1)[:, 0] > 0)
armsR, nailsR = arms.mirrored('arms_R'), nails.mirrored('nails_R')

# ------------------------------------------------------------------ joints in the source pose, metres
A = bpy.data.objects['skeleton']


def j(n, tail=False):
    b = A.data.bones[n]
    return np.array(A.matrix_world @ (b.tail_local if tail else b.head_local)) * K


J = {'root': np.zeros(3), 'hips': j('n93'), 'spine': j('n94'), 'chest': j('n95') * .7 + j('n96') * .3, 'neck': j('n97'), 'head': j('n98') + [0, -.018, .035]}
J['jaw'] = J['head'] + [0, -.012, .006]
for s, sg, (cl, up, fo, ha, f1, f2), (th, kn, an, to) in (('L', 1, ('n100', 'n101', 'n102', 'n103', 'n104', 'n105'), ('n116', 'n117', 'n118', 'n119')),
                                                         ('R', -1, ('n100', 'n101', 'n102', 'n103', 'n104', 'n105'), ('n121', 'n122', 'n123', 'n124'))):
    m = np.array([sg, 1, 1])
    J.update({'shoulder_' + s: j(cl) * m, 'upperarm_' + s: j(up) * m, 'forearm_' + s: j(fo) * m, 'hand_' + s: j(ha) * m, 'fingers_' + s: j(f1) * m, 'tips_' + s: j(f2) * m,
              'thigh_' + s: j(th), 'shin_' + s: j(kn), 'foot_' + s: j(an)})
R = {}
for s, sg in (('L', 1), ('R', -1)):
    u = between(J['forearm_' + s] - J['upperarm_' + s], DIR['upperarm_' + s])
    f = between(J['hand_' + s] - J['forearm_' + s], DIR['forearm_' + s])
    h = between(J['fingers_' + s] - J['hand_' + s], DIR['hand_' + s])
    t = between(J['shin_' + s] - J['thigh_' + s], DIR['thigh_' + s])
    k = between(J['foot_' + s] - J['shin_' + s], DIR['shin_' + s])
    R.update({'upperarm_' + s: u, 'forearm_' + s: f, 'hand_' + s: h, 'thigh_' + s: t, 'shin_' + s: k, 'foot_' + s: rot_z(-sg * 7)})

# jaw: the lower lip and chin, split from the upper lip along the open mouth
g = lambda q: int(np.argmin(((face.v - np.array(q) * K) ** 2).sum(1)))
lo, up = geodesic(face.v, face.f, [g((0, -.13, 2.300))]), geodesic(face.v, face.f, [g((0, -.16, 2.385))])
q = sm(-.16, .16, (up - lo) / np.maximum(up + lo, 1e-6)) * sm(.004, -.030, face.v[:, 1]) * sm(2.285 * K, 2.302 * K, face.v[:, 2] + .012)
hd = face.w[:, INDEX['head']]
face.w[:, INDEX['jaw']] = q * hd
face.w[:, INDEX['head']] = hd * (1 - q)
smooth_weights(face, 1)
low = teeth.uv[:, :, 1].mean(1) < .5
lv = np.zeros(len(teeth.v), bool)
lv[teeth.f[low].reshape(-1)] = True
teeth.w[:] = 0
teeth.w[lv, INDEX['jaw']] = 1
teeth.w[~lv, INDEX['head']] = 1

soft = [face, ears, neck, body, legs, arms, armsR, nails, nailsR, *shorts, belt, buckle, *tank, *shoes, bandana, teeth, eyes, lash, ring, cap, h1, h2, h4]
for p in (ears, bandana, eyes, lash, ring, cap, h1, h4):                     # the head is stiff
    p.w[:] = 0
    p.w[:, INDEX['head']] = 1
# the ponytail hangs from the head and swings a little less than it turns
k = sm(2.46 * K, 2.24 * K, h2.v[:, 2])
h2.w[:] = 0
h2.w[:, INDEX['head']] = 1 - .45 * k
h2.w[:, INDEX['neck']] = .45 * k
J = repose(soft, J, R)
floor = min(p.v[:, 2].min() for p in shoes)
for p in soft:
    p.v[:, 2] -= floor
for n in J:
    J[n] = J[n] - [0, 0, floor if n != 'root' else 0]

# the source bends her fingers in one place: move the joints to where a real hand has them, and leave the thumb with the palm
for s, sg, ps in (('L', 1, (arms, nails)), ('R', -1, (armsR, nailsR))):
    E = J['forearm_' + s]
    d = unit(J['hand_' + s] - E)
    J['hand_' + s], J['fingers_' + s], J['tips_' + s] = E + d * .236, E + d * .320 + [0, 0, .006], E + d * .364 + [0, 0, .003]
    for p in ps:
        t = (p.v - E) @ d
        on = (p.v[:, 0] * sg > 0) & (t > .19)
        thumb = p.v[:, 1] < .008
        h, f, k = sm(.208, .258, t), sm(.302, .336, t) * ~thumb, sm(.350, .378, t) * ~thumb
        w = np.zeros_like(p.w)
        w[:, INDEX['forearm_' + s]], w[:, INDEX['hand_' + s]] = 1 - h, h * (1 - f)
        w[:, INDEX['fingers_' + s]], w[:, INDEX['tips_' + s]] = f * (1 - k), f * k
        p.w[on] = w[on]

# ------------------------------------------------------------------ drop what nobody can see
solid = [face, ears, neck, body, legs, arms, armsR, *shorts, *tank, *shoes, cap]
hide([body], solid, 40, 2)
hide([legs], solid, 40, 1)
hide([neck, *shorts, *tank, *shoes, cap], solid, 28, 1)

# ------------------------------------------------------------------ one picture
at = Atlas((2048, 2048))
T = lambda n: Image.open(TEX + n)


def cut(parts, src, box, rough, margin=.006, edit=None, keepall=False, metal=0.):
    """Cuts the part of a picture these triangles use into the atlas; everything they do not use is painted over."""
    uv = np.concatenate([p.uv.reshape(-1, 2) for p in parts])
    c = (*(uv.min(0) - margin), *(uv.max(0) + margin))
    s = src.convert('RGB')
    W, H = s.size
    if not keepall:
        m = Image.new('L', (W, H), 0)
        d = ImageDraw.Draw(m)
        for p in parts:
            for t in p.uv:
                d.polygon([(float(a) * W, (1 - float(b)) * H) for a, b in t], fill=255, outline=255)
        m = m.filter(ImageFilter.MaxFilter(3))
        s = bleed(Image.merge('RGBA', (*s.split(), m)), 30)
        s.putalpha(255)
    to = at.cell(s, box, c, rough, metal, edit)
    for p in parts:
        p.uv = to(p.uv)


def grade(mul=(1, 1, 1), gain=1., gamma=1.):
    def f(t):
        a = np.asarray(t).astype(float) / 255
        a[..., :3] = np.clip(a[..., :3] ** gamma * np.array(mul) * gain, 0, 1)
        return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
    return f


skin = T('22_Ears_1_30_0mat_baseColor.jpg')
cut([face, ears], skin, (0, 0, 1024, 1024), .56, keepall=True)
cut([arms, armsR, nails, nailsR], T('22_Arms_1_40_0mat_baseColor.jpg'), (1024, 0, 832, 416), .58)
cut([neck], T('22_Neck_1_40_0mat_baseColor.jpg'), (1024, 1696, 352, 352), .58)
cut([body], T('22_Body_1_40_0mat_baseColor.jpg'), (1376, 1696, 512, 352), .58)
cut([legs], T('22_Legs_1_40_0mat_baseColor.jpg'), (1792, 416, 256, 640), .56)
cut(shorts, T('22_Shorts.02_0.2_20_0mat_baseColor.jpg'), (1024, 416, 768, 768), .88)
cut(shoes, T('22_ShoeLeft.ShoeLeft_0.2_30_10mat_baseColor.jpg'), (1024, 1184, 512, 512), .74)
cut([bandana], T('22_Bandana.Bandana_0.2_10_0mat_baseColor.jpg'), (1536, 1184, 512, 320), .86, keepall=True)
cut(tank, T('22_Tanktop.01.part.001_0.2_10_0mat_baseColor.jpg'), (1856, 0, 192, 192), .84, keepall=True, edit=grade((1, 1, 1.04), 1.05))
cut([eyes], T('25_EyeIris_1_0_0mat_baseColor.jpg'), (1856, 192, 128, 128), .12, keepall=True, edit=grade((1, 1, 1.02), .92))
cut([teeth], T('24_Teeth_0.2_0_0.001mat_baseColor.jpg'), (1856, 320, 128, 96), .35, keepall=True, edit=grade((1, .96, .9), .8))
for p, c, box, r, me in ((ring, (222, 214, 200), (1984, 256, 64, 64), .28, 1.), (buckle, (190, 178, 150), (1984, 320, 64, 48), .34, 1.),
                         (belt, (38, 27, 22), (1984, 368, 64, 48), .5, 0)):
    to = at.cell(c, box, (0, 0, 1, 1), r, me)
    p.uv = to(np.full_like(p.uv, .5))


def strands(im, tint, lo=14, hi=52):
    """Hair pictures come on black: the black becomes see-through."""
    a = np.asarray(im.convert('RGB')).astype(float)
    m = a.max(2)
    al = np.clip((m - lo) / (hi - lo), 0, 1)
    return bleed(Image.fromarray(np.dstack([np.clip(a * tint, 0, 255), al * 255]).astype(np.uint8), 'RGBA'), 40)


# eyelashes: their picture is lost, so draw a few fine hairs along every little card, from the lid outwards
lw, lh, v0, v1 = 2048, 1024, .02, .99
pic = Image.new('L', (lw, lh), 0)
d = ImageDraw.Draw(pic)
lt = tree_of([face])
lg = weld(lash.v, 1e-6)
root = np.arange(lg.max() + 1)


def top(a):
    while root[a] != a:
        a = root[a]
    return a


for t in lg[lash.f]:
    a, b, q = top(t[0]), top(t[1]), top(t[2])
    root[b] = root[q] = a
    root[top(b)] = root[top(q)] = a
lc = np.array([top(i) for i in lg])
luv = np.zeros((len(lash.v), 2))
luv[lash.f.reshape(-1)] = lash.uv.reshape(-1, 2)
dist = np.array([lt.find_nearest(Vector(p))[3] for p in lash.v])
rnd = np.random.default_rng(4)
px = lambda q: (float(q[0]) * lw, float(1 - (q[1] - v0) / (v1 - v0)) * lh)
for i in np.unique(lc):
    k = lc == i
    o, dd = luv[k], dist[k]
    s = np.argsort(dd)
    a, b = o[s[:3]].mean(0), o[s[-2:]].mean(0)
    side = np.array((b - a)[::-1]) * (1, -1)
    for _ in range(5):
        a1, b1 = a + side * rnd.uniform(-.22, .22) - (b - a) * .12, b + side * rnd.uniform(-.20, .20) - (b - a) * rnd.uniform(0, .3)
        m = (a1 + b1) / 2 + side * .05
        pts = [px(a1 * (1 - t) ** 2 + 2 * m * t * (1 - t) + b1 * t * t) for t in np.linspace(0, 1, 7)]
        for n in range(6):
            d.line([pts[n], pts[n + 1]], fill=255, width=max(3, round(11 * (1 - n / 6.5))))
pic = pic.resize((512, 184), Image.LANCZOS)
to = at.cell(Image.merge('RGBA', (*[Image.new('L', pic.size, x) for x in (16, 11, 9)], pic)), (1536, 1508, 512, 184), (0, 0, 1, 1), .8)
lash.uv = to(np.stack([lash.uv[..., 0], np.clip((lash.uv[..., 1] - v0) / (v1 - v0), 0, 1)], -1))

DARK = np.array((.62, .56, .55))
st = strands(T('27_Hair03_0.2_1_0mat_baseColor.jpg'), DARK)
to = at.cell(st, (0, 1024, 1024, 1024), (0, 0, 1, 1), .62)
h1.uv, h2.uv = to(h1.uv), to(h2.uv)
u = h4.uv.copy()
c = np.arange(len(u)) * 0
par = weld(h4.v, 1e-5)
h4.uv = to(np.stack([.25 + u[..., 0] * .125, .0 + u[..., 1] * .5], -1))
dome = T('27_Hair01_0.1_1_0mat_baseColor.jpg').convert('RGB')
a = np.asarray(dome).astype(float)
under = np.array((46., 32., 27.))                                          # the scalp shows a little between the hairs, never as bare grey
a = np.where(a.max(2, keepdims=True) > 14, a * DARK, under)
dm = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
to = at.cell(dm.resize((256, 256), Image.LANCZOS), (1792, 1056, 256, 128), (0, 0, 1, 1), .6)
cap.uv = to(cap.uv)

# ------------------------------------------------------------------ light and shade in the corners
tree = tree_of([face, ears, neck, body, legs, arms, armsR, *shorts, belt, *tank, *shoes, cap])
for p in soft:
    n = p.nrm = normals(p)
    if p in (h1, h2, h4):
        c = J['head'] + [0, .012, .075]
        out = unit(p.v - (c if p is not h2 else c + [0, .07, -.10]))
        n = p.nrm = unit(out + n * np.sign((n * out).sum(1, keepdims=True)) * .35)
        ao = np.clip(openness(p.v, out, tree, 20, .25, .004) * 1.25, .35, 1)
    elif p is lash:
        n = p.nrm = np.repeat([[0, -1., .2]], len(p.v), 0)
        ao = np.ones(len(p.v))
    elif p in (eyes, teeth):
        ao = np.full(len(p.v), .82 if p is eyes else .55)
    else:
        ao = np.clip(openness(p.v, n, tree, 48, .35) * 1.12 + .06, .22, 1)
    p.tint = np.repeat(ao[:, None], 3, 1)
    if p.tag == 'skin':                                                     # light that enters skin comes back warm
        p.tint = np.stack([ao ** .72, ao ** .95, ao ** 1.05], 1)

# ------------------------------------------------------------------ out
pk = Pack()
near = [p for p in soft if p is not bandana]
hairy = [h1, h2, h4, lash]
plain = [p for p in near if p not in hairy]
M = merge(plain)
print('PLAIN', len(M['f']))
info = {'joints': joint_list(J), 'height': 1.722}
info['near'] = store(pk, 'lucia.near', M)
info['hair'] = store(pk, 'lucia.hair', merge(hairy))
info['band'] = store(pk, 'lucia.band', merge([bandana]))
drop = (teeth, nails, nailsR, ring, buckle)
far = lighter(merge([p for p in plain if p not in drop]), 3400)
info['far'] = store(pk, 'lucia.far', far)
tail = Part('tail', h2.v.copy(), h2.f.copy(), h2.uv.copy(), h2.w.copy())
tail.tint, tail.nrm = h2.tint, h2.nrm
info['farhair'] = store(pk, 'lucia.farhair', merge([tail, h1]) if False else merge([tail]))
pk.meta = info
os.makedirs(OUT, exist_ok=True)
pk.save(os.path.join(OUT, 'lucia.pack'))
at.im.save(os.path.join(OUT, 'lucia.webp'), quality=88, method=6, exact=True)
orm = Image.merge('RGB', (Image.new('L', at.im.size, 255), at.rough, at.metal)).resize((256, 256), Image.BOX)
orm.save(os.path.join(OUT, 'lucia_r.png'), optimize=True)
at.im.convert('RGB').resize((1024, 1024)).save('/tmp/lucia_atlas.jpg', quality=85)
print('LUCIA_DONE', {n: [round(float(x), 3) for x in J[n]] for n in J})
