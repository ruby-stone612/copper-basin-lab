"""Ten people on one shared skeleton. One atlas, one material, one draw call each. Clips are added by clips.py.
Characters face -Y (glTF +Z), their right side is -X, rest pose is an A-pose with the arms 45 degrees down."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

RAD = math.pi / 180
S2 = math.sqrt(.5)
SHO, L1, L2 = Vector((.176, 0, 1.425)), .29, .26                          # shoulder joint, upper arm, forearm
BONES = {
    'root': (None, (0, 0, 0), (0, 0, .12)),
    'hips': ('root', (0, 0, .96), (0, 0, 1.06)),
    'spine': ('hips', (0, 0, 1.06), (0, 0, 1.22)),
    'chest': ('spine', (0, 0, 1.22), (0, 0, 1.48)),
    'neck': ('chest', (0, .012, 1.50), (0, .002, 1.59)),
    'head': ('neck', (0, .002, 1.59), (0, .002, 1.78)),
    'jaw': ('head', (0, -.004, 1.640), (0, -.085, 1.585)),
}
for sd, sg in (('L', 1), ('R', -1)):
    e = SHO.x + L1 * S2
    w = e + L2 * S2
    BONES.update({
        'shoulder_' + sd: ('chest', (sg * .03, .005, 1.440), (sg * .165, 0, 1.428)),
        'upperarm_' + sd: ('shoulder_' + sd, (sg * SHO.x, 0, SHO.z), (sg * e, .010, SHO.z - L1 * S2)),
        'forearm_' + sd: ('upperarm_' + sd, (sg * e, .010, SHO.z - L1 * S2), (sg * w, 0, SHO.z - (L1 + L2) * S2)),
        'hand_' + sd: ('forearm_' + sd, (sg * w, 0, SHO.z - (L1 + L2) * S2), (sg * (w + .06), 0, SHO.z - (L1 + L2) * S2 - .06)),
        'fingers_' + sd: ('hand_' + sd, (sg * (w + .062), 0, SHO.z - (L1 + L2) * S2 - .062), (sg * (w + .12), 0, SHO.z - (L1 + L2) * S2 - .12)),
        'thigh_' + sd: ('hips', (sg * .092, 0, .93), (sg * .095, -.008, .50)),
        'shin_' + sd: ('thigh_' + sd, (sg * .095, -.008, .50), (sg * .100, .012, .09)),
        'foot_' + sd: ('shin_' + sd, (sg * .100, .012, .09), (sg * .104, -.13, .02)),
    })

# ------------------------------------------------------------------ atlas
CELL = {'head': (0, 0, 4, 4), 'jeans': (4, 2, 2, 2), 'slacks': (6, 2, 2, 2), 'sleeve': (4, 0, 2, 2), 'hair': (6, 1, 1, 1),
        'shoe': (7, 1, 1, 1), 'eye': (6, 0, 1, 1), 'skin': (7, 0, 1, 1)}
for i in range(8):
    CELL['g%d' % i] = ((i % 4) * 2, 6 - 2 * (i // 4), 2, 2)


def cuv(cell, a, t):
    x, y, w, h = CELL[cell]
    e = .012
    return ((x + (e + (1 - 2 * e) * a) * w) / 8, (y + (e + (1 - 2 * e) * t) * h) / 8)


def lin(c):
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def mul(c, k):
    return (c[0] * k, c[1] * k, c[2] * k) if isinstance(k, (int, float)) else (c[0] * k[0], c[1] * k[1], c[2] * k[2])


def sm(a, b, x):
    return float(smooth(a, b, x))


def lerp(tab, x):
    return float(np.interp(x, [p[0] for p in tab], [p[1] for p in tab]))


# ------------------------------------------------------------------ mesh with bone weights
class Body(MB):
    def __init__(s, name, mat):
        super().__init__(name)
        s.mat, s.w = mat, []

    def skin(s, fn):
        """Weights for every vertex added since the last call."""
        for i in range(len(s.w), len(s.v)):
            w = {k: float(v) for k, v in fn(s.v[i]).items() if v > .01}
            top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
            n = sum(v for _, v in top)
            s.w.append({k: v / n for k, v in top})

    def sgrid(s, rows, cell, at, col, wrap=True, flip=False):
        """Rings run counter-clockwise about the direction the rows advance in. at(r, k, e): atlas (a, t) of column k + e inside face k."""
        i0, C = len(s.v), len(rows[0])
        for r in rows:
            s.v.extend(Vector(p) for p in r)
        for r in range(len(rows) - 1):
            for k in range(C if wrap else C - 1):
                k2 = (k + 1) % C
                q = [i0 + r * C + k, i0 + r * C + k2, i0 + (r + 1) * C + k2, i0 + (r + 1) * C + k]
                uv = [cuv(cell, *at(r, k, 0)), cuv(cell, *at(r, k, 1)), cuv(cell, *at(r + 1, k, 1)), cuv(cell, *at(r + 1, k, 0))]
                cc = [col(r, k), col(r, k2), col(r + 1, k2), col(r + 1, k)]
                if flip:
                    q.reverse(), uv.reverse(), cc.reverse()
                s.face(q, s.mat, uv, cc, True)

    def cap(s, ring, cell, c, rev=False):
        P = list(ring)[::-1] if rev else list(ring)
        n = len(P)
        s.poly(P, s.mat, [cuv(cell, .5 + .3 * math.cos(2 * math.pi * k / n), .5 + .3 * math.sin(2 * math.pi * k / n)) for k in range(n)], c, sm=True)

    def stube(s, pts, rad, cell, c, seg=6, a=(0, 1), t=(0, 1), caps=(True, True), e1=None, flat=1.):
        """Tube through points. flat: thickness ratio along the second axis."""
        pts = [Vector(p) for p in pts]
        rows = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            e1 = (d.orthogonal() if e1 is None else Vector(e1) - d * Vector(e1).dot(d)).normalized()
            e2 = d.cross(e1)
            r = rad if isinstance(rad, (int, float)) else rad[i]
            rows.append([p + (e1 * math.cos(x) + e2 * math.sin(x) * flat) * r for x in [2 * math.pi * k / seg for k in range(seg)]])
        n = len(rows) - 1
        cf = c if callable(c) else (lambda r, k: c)
        s.sgrid(rows, cell, lambda r, k, e: (a[0] + (a[1] - a[0]) * (k + e) / seg, t[0] + (t[1] - t[0]) * r / n), cf)
        if caps[0]:
            s.cap(rows[0], cell, cf(0, 0), True)
        if caps[1]:
            s.cap(rows[-1], cell, cf(n, 0))


# ------------------------------------------------------------------ weights by position
def w_torso(hem=.40, z0=.97, z1=.78):
    def f(p):
        x, y, z = p
        sd, ax = ('L' if x > 0 else 'R'), abs(x)
        a, b, c = sm(.94, 1.06, z), sm(1.12, 1.26, z), sm(1.505, 1.57, z)
        w = {'hips': 1 - a, 'spine': a * (1 - b), 'neck': a * b * c}
        ch = a * b * (1 - c)
        k, u = .55 * sm(.09, .18, ax) * sm(1.32, 1.41, z), .30 * sm(.150, .20, ax) * sm(1.22, 1.34, z)
        w['chest'], w['shoulder_' + sd], w['upperarm_' + sd] = ch * (1 - k - u), ch * k, ch * u
        h = hem * sm(z0, z1, z) * w['hips']
        l = sm(-.06, .06, x)
        w['hips'] -= h
        w['thigh_L'], w['thigh_R'] = h * l, h * (1 - l)
        if z < .62:                                                       # long coats: the hem trails the shins a little
            q = .35 * sm(.62, .48, z)
            for d in 'LR':
                w['shin_' + d] = w['thigh_' + d] * q
                w['thigh_' + d] *= 1 - q
        return w
    return f


def along(p):
    return ((abs(p[0]) - SHO.x) + (SHO.z - p[2])) * S2


def w_arm(p):
    sd, s = ('L' if p[0] > 0 else 'R'), along(p)
    sh, f, h = 1 - .95 * sm(-.040, .055, s), sm(L1 - .055, L1 + .055, s), sm(L1 + L2 - .02, L1 + L2 + .02, s)
    return {'shoulder_' + sd: sh, 'upperarm_' + sd: (1 - sh) * (1 - f), 'forearm_' + sd: f * (1 - h), 'hand_' + sd: h}


def w_leg(p):
    sd, z = ('L' if p[0] > 0 else 'R'), p[2]
    h, k, a = .55 * sm(.86, .99, z), sm(.56, .44, z), sm(.115, .075, z)
    return {'hips': h, 'thigh_' + sd: (1 - h) * (1 - k), 'shin_' + sd: (1 - h) * k * (1 - a), 'foot_' + sd: k * a}


# ------------------------------------------------------------------ torso surface: point at (a around, z up), front at a = .5
TT = np.array([(.40, .225, .200, .012), (.62, .212, .172, .010), (.80, .190, .142, .006), (.86, .186, .136, .005), (.93, .187, .137, 0), (1.02, .172, .122, 0), (1.10, .165, .115, 0),
               (1.20, .176, .120, -.002), (1.30, .191, .129, -.004), (1.38, .193, .127, 0), (1.45, .182, .112, .006), (1.50, .130, .088, .012),
               (1.53, .076, .072, .010), (1.58, .066, .064, .004)])


def tpoint(sp, a, z, grow=0.):
    rx, ry, cy = (float(np.interp(z, TT[:, 0], TT[:, i])) for i in (1, 2, 3))
    rx, ry = rx * lerp(sp['wx'], z) + grow, ry * lerp(sp['wy'], z) + grow
    an = math.pi / 2 + 2 * math.pi * a
    c, s = math.cos(an), math.sin(an)
    x, y = rx * math.copysign(abs(c) ** .80, c), ry * math.copysign(abs(s) ** .80, s)
    for (bx, bz, sx, sz, push) in sp.get('brush', ()):
        for g in ((-1, 1) if bx else (1,)):
            y += push * math.exp(-((x - g * bx) / sx) ** 2 - ((z - bz) / sz) ** 2) * (sm(.02, -.06, y) if push < 0 else sm(-.02, .06, y))
    return Vector((x, y + cy, z))


def ao_torso(p):
    x, y, z = p
    return 1 - .30 * sm(.12, .19, abs(x)) * sm(1.18, 1.34, z) * (1 - sm(1.36, 1.44, z)) - .12 * sm(.92, .80, z)


ZR = {0: [.0, .03, .10, .18, .28, .39, .50, .61, .72, .81, .90, .955, 1.0], 1: [.0, .04, .16, .30, .46, .62, .77, .89, 1.0]}


def closed_top(b, sp, cell, tint, grow, hem, top=1.53, hemw=.40, z1=.78, puff=0., dip=.022):
    n = 18 if sp['lod'] == 0 else 14
    fr = ZR[sp['lod']]
    zs = [hem + .012] + [hem + (top - hem) * f for f in fr]
    ts = [0.] + fr
    rows = []
    for r, z in enumerate(zs):
        g = grow - .016 if r == 0 else grow + puff * math.sin(math.pi * min(1, ts[r] * 6)) - (.006 if r == len(zs) - 1 else 0)
        rows.append([tpoint(sp, k / n, z - dip * sm(.74, 1, ts[r]) * math.exp(-((k / n - .5) / .15) ** 2), g) for k in range(n)])
    b.sgrid(rows, cell, lambda r, k, e: ((k + e) / n, ts[r]), lambda r, k: mul(tint, ao_torso(rows[r][k]) * (.45 if r == 0 else 1)))
    b.skin(w_torso(hemw, .97, z1))


def open_top(b, sp, cell, tint, grow, hem, gap, top=1.53, hemw=.40, z1=.78, zipuv=True):
    """Open jacket: runs from the left front edge round the back to the right front edge, with a turned-in lip."""
    n = 18 if sp['lod'] == 0 else 14
    fr = ZR[sp['lod']]
    zs = [hem + .012] + [hem + (top - hem) * f for f in fr]
    ts = [0.] + fr
    rows, aa = [], []
    for r, z in enumerate(zs):
        g0, gr = lerp(gap, z), grow - (.016 if r == 0 else 0)
        A = [.5 + g0 + (1 - 2 * g0) * k / n for k in range(n + 1)]
        row = [tpoint(sp, x % 1, z, gr) for x in A]
        row = [tpoint(sp, (A[0] + .010) % 1, z, gr - .020)] + row + [tpoint(sp, (A[-1] - .010) % 1, z, gr - .020)]
        rows.append(row)
    N = n + 2

    def at(r, k, e):
        j = min(max(k + e - 1, 0), n) / n
        f = (.004 if zipuv else lerp(gap, zs[r]))
        x = .5 + f + (1 - 2 * f) * j
        left = (k - 1 + .5) / n < .5
        return (x if left else x - 1), ts[r]
    b.sgrid(rows, cell, at, lambda r, k: mul(tint, ao_torso(rows[r][k]) * (.45 if r == 0 or k in (0, N) else 1)), wrap=False)
    b.skin(w_torso(hemw, .97, z1))


def panel(b, sp, cell, tint, grow, z0, z1, a0, a1, n=8, m=8, hemw=.40, zl=.78, ts=(0, 1), dip=0.):
    """Front panel between two angles: shirt fronts, tie, apron."""
    zs = [z0 + (z1 - z0) * i / m for i in range(m + 1)]
    f = lambda v, z: v(z) if callable(v) else v
    A = lambda z, k: f(a0, z) + (f(a1, z) - f(a0, z)) * k / n
    rows = [[tpoint(sp, A(z, k), z - dip * sm(.74, 1, i / m) * math.exp(-((A(z, k) - .5) / .12) ** 2), grow) for k in range(n + 1)] for i, z in enumerate(zs)]
    b.sgrid(rows, cell, lambda r, k, e: (f(a0, zs[r]) + (f(a1, zs[r]) - f(a0, zs[r])) * (k + e) / n, ts[0] + (ts[1] - ts[0]) * r / m), lambda r, k: tint, wrap=False)
    b.skin(w_torso(hemw, .97, zl))


def collar(b, sp, tint, cell, gap, r=1., h=.040, fold=.030, z=1.522):
    """Standing collar that folds over outwards."""
    n = 14
    rows = []
    for (dz, g) in ((-.008, .003), (h, .008), (h + .003, .016), (h - fold, .032)):
        A = [.5 + gap + (1 - 2 * gap) * k / n for k in range(n + 1)]
        rows.append([Vector((math.cos(math.pi / 2 + 2 * math.pi * x) * (.076 * r + g), math.sin(math.pi / 2 + 2 * math.pi * x) * (.074 * r + g) + .010,
                             z + dz * (1 - .30 * sm(.18, 0, abs(x - .5) - gap) * (dz > 0)) + .014 * math.cos(2 * math.pi * x) - (.016 * sm(.10, 0, abs(x - .5) - gap) if g > .03 else 0))) for x in A])
    b.sgrid(rows, cell, lambda r, k, e: (.62 + .3 * (k + e) / n, .84 + .04 * r), lambda r, k: mul(tint, (.5, .9, 1.05, 1.0)[r]), wrap=False, flip=True)
    b.skin(lambda p: {'chest': .45, 'neck': .55})


# ------------------------------------------------------------------ limbs
def arm_pt(sg, s, out=0., fwd=0.):
    """Point on the arm axis, s metres from the shoulder. out: along the outer normal, fwd: towards the front."""
    y = .010 * (1 - abs(s - L1) / L1) if 0 < s < L1 + L2 else 0
    return Vector((sg * (SHO.x + (s + out) * S2), max(y, 0) - fwd, SHO.z - (s - out) * S2))


def sleeves(b, sp, cell, tint, grow, a=(0, 1), end=.545, rad=1.):
    seg = 10 if sp['lod'] == 0 else 8
    pro = [(-.050, .031, -.004), (-.022, .050, -.004), (.018, .0590, -.002), (.065, .0605, .002), (.135, .0560, .001), (.215, .0515, 0), (.265, .050, 0), (.295, .0505, 0),
           (.330, .050, 0), (.400, .047, 0), (.470, .043, 0), (end - .012, .040, 0), (end, .0385, 0), (end - .006, .029, 0)]
    if sp['lod']:
        pro = [q for i, q in enumerate(pro) if i not in (3, 6, 9)]
    for sg in (1, -1):
        d = Vector((sg * S2, 0, -S2))
        e1 = Vector((0, 1, 0))
        e2 = d.cross(e1)
        rows = []
        for (s, r, o) in pro:
            c, rr = arm_pt(sg, s, o), (r * rad + (grow if r > .03 else 0)) * sp.get('arm', 1)
            rows.append([c + (e1 * math.cos(x) + e2 * math.sin(x)) * rr for x in [2 * math.pi * k / seg for k in range(seg)]])
        n = len(pro)
        ts = [1 - max(0, min(1, (p[0] + .05) / (end + .05))) for p in pro]
        b.sgrid(rows, cell, lambda r, k, e: (a[0] + (a[1] - a[0]) * (k + e) / seg, ts[r]),
                lambda r, k: mul(tint, (.4 if r == n - 1 else 1) * (1 - .22 * sm(.02, -.05, (rows[r][k] - arm_pt(sg, pro[r][0])).dot(Vector((sg * S2, 0, S2)))) * sm(.16, .0, pro[r][0]))))
        b.skin(w_arm)


def hands(b, sp, tint, arm_from=.50):
    """Wrist, palm, four fingers and a thumb in a relaxed curl."""
    for sg in (1, -1):
        sd = 'L' if sg > 0 else 'R'
        W = arm_pt(sg, L1 + L2)
        d, n, th = Vector((sg * S2, 0, -S2)), Vector((sg * S2, 0, S2)), Vector((0, -1, 0))
        k = sp.get('hand', 1.)
        X = lambda s, l, o: W + (d * s + th * l + n * o) * k
        rs = [(arm_from - L1 - L2, .0285, .025), (-.008, .0265, .0205), (.022, .033, .0185), (.055, .041, .0165), (.085, .042, .0140), (.098, .037, .0105)]
        rows = []
        for (s, l, o) in rs:
            rows.append([X(s, math.copysign(abs(math.cos(x)) ** .75, math.cos(x)) * l, 0) + n * math.copysign(abs(math.sin(x)) ** .85, math.sin(x)) * o * k * -sg for x in [2 * math.pi * j / 8 for j in range(8)]])
        b.sgrid(rows, 'skin', lambda r, j, e: ((j + e) / 8, r / 5), lambda r, j: mul(tint, .80 if r == 0 else 1), flip=False)
        b.cap(rows[-1], 'skin', tint)
        b.skin(w_arm)
        for (l, ln, r) in ((.0305, .074, .0088), (.0105, .083, .0092), (-.0100, .077, .0088), (-.0290, .060, .0078)):
            p, pts, ang = X(.086, l, 0), [], 10
            pts.append(p)
            for f, da in ((.42, 8), (.32, 30), (.26, 26)):
                ang += da
                p = p + (d * math.cos(ang * RAD) - n * math.sin(ang * RAD)) * ln * f * k
                pts.append(p)
            b.stube(pts, [r * k, r * 1.02 * k, r * .92 * k, r * .66 * k], 'skin', lambda q, j: mul(tint, (.82, .95, 1, 1.02)[q]), seg=5, caps=(False, True), e1=th)
            b.skin(lambda p: {'fingers_' + sd: 1})
        p0 = X(.020, .030, -.004)
        p1 = p0 + (d * .60 + th * .62 - n * .30).normalized() * .038 * k
        p2 = p1 + (d * .86 + th * .30 - n * .30).normalized() * .030 * k
        b.stube([p0, p1, p2], [.0125 * k, .0108 * k, .0075 * k], 'skin', tint, seg=5, caps=(False, True), e1=n)
        b.skin(lambda p: {'hand_' + sd: 1})


def legs(b, sp, cell, tint, rad=1., hem=1.):
    seg = 10 if sp['lod'] == 0 else 8
    pro = [(.965, .080, 0), (.90, .0905, -.002), (.80, .0880, -.006), (.68, .0765, -.008), (.565, .0660, -.008), (.50, .0635, -.009), (.44, .0610, -.002), (.34, .0600, .008),
           (.21, .0530, .010), (.115, .0520 * hem, .008), (.070, .0540 * hem, .004), (.078, .042, .006)]
    if sp['lod']:
        pro = [q for i, q in enumerate(pro) if i not in (3, 7)]
    pro = pro[::-1]
    for sg in (1, -1):
        rows = []
        for (z, r, cy) in pro:
            cx = sg * float(np.interp(z, (.09, .5, .93), (.100, .095, .090)))
            q = r * lerp(sp['leg'], z) * (rad if z > .12 else 1)
            rows.append([Vector((cx + math.cos(x) * q, cy + math.sin(x) * q * 1.07, z)) for x in [math.pi / 2 + 2 * math.pi * k / seg for k in range(seg)]])
        n = len(pro)
        b.sgrid(rows, cell, lambda r, k, e: ((k + e) / seg, (pro[r][0] - .07) / .90),
                lambda r, k: mul(tint, (.4 if r == 0 else 1) * (1 - .30 * sm(.055, .0, abs(rows[r][k].x)) * sm(.45, .75, pro[r][0]))))
        b.skin(w_leg)


def pelvis(b, sp, cell, tint):
    n = 14
    zs = [.785, .825, .88, .95, 1.03]
    rows = [[tpoint(sp, k / n, z, -.005) for k in range(n)] for z in zs]
    for r, q in ((0, (.26, .48)), (1, (.55, .74)), (2, (.93, .97))):
        rows[r] = [Vector((p.x * q[0], p.y * q[1], p.z)) for p in rows[r]]
    b.sgrid(rows, cell, lambda r, k, e: ((k + e) / n, .84 + .16 * r / 4), lambda r, k: mul(tint, (.6, .85, 1, 1, 1)[r]))
    b.cap(rows[0], cell, mul(tint, .5), True)
    b.skin(w_torso(.35))


def shoes(b, sp, tint, boot=False):
    seg = 8
    Y = [(.082, .024, .052), (.066, .036, .092), (.020, .040, .118 if boot else .100), (-.045, .043, .088), (-.105, .049, .064), (-.160, .046, .050), (-.195, .033, .036), (-.207, .016, .024)]
    for sg in (1, -1):
        rows = []
        for (y, w, h) in Y:
            row = []
            for k in range(seg):
                x = 2 * math.pi * k / seg + math.pi / 8
                c, s = math.cos(x), math.sin(x)
                z = h * (.5 + .5 * math.copysign(min(1, abs(s) * 1.10), s))
                narrow = 1 if z < h * .5 else .80
                row.append(Vector((sg * (.101 + .010 * sm(-.02, -.2, y)) + math.copysign(min(1, abs(c) * 1.10), c) * w * narrow, y, max(0, z))))
            rows.append(row)
        b.sgrid(rows, 'shoe', lambda r, k, e: (r / 7, min(1, rows[r][(k + e) % seg].z / .11)), lambda r, k: tint)
        b.cap(rows[0], 'shoe', tint, True)
        b.cap(rows[-1], 'shoe', tint)
        b.skin(lambda p: {'foot_' + ('L' if p.x > 0 else 'R'): 1})


# ------------------------------------------------------------------ head: rays from C0 into two merged ellipsoids, then sculpt brushes placed in the coordinates of the painted face
C0 = Vector((0, -.005, 0))
HEAD = Vector((0, -.012, 1.668))
RP = .096                                                                 # radius the face was painted on


def ang(xp, zp):
    ph = math.asin(max(-1, min(1, zp / RP)))
    return math.asin(max(-1, min(1, xp / (RP * math.cos(ph))))), ph


def ray(d, c, r):
    o = [(C0[i] - c[i]) / r[i] for i in range(3)]
    v = [d[i] / r[i] for i in range(3)]
    A, B, C = sum(x * x for x in v), sum(x * y for x, y in zip(o, v)), sum(x * x for x in o) - 1
    return (-B + math.sqrt(max(0, B * B - A * C))) / A


def surf(f, th, ph):
    """Point on the head (local to HEAD) for a direction, with the outward direction."""
    d = Vector((math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph)))
    jw = f.get('jaw', 1.)
    t1, t2 = ray(d, (0, .010, .030), (.0765, .098, .087)), ray(d, (0, -.024, -.040), (.0600 * jw, .0705, .0785 * f.get('long', 1.)))
    K = 120
    t = math.log(math.exp(K * t1) + math.exp(K * t2)) / K
    p = C0 + d * t
    p.x *= 1 + .13 * sm(-.01, -.07, p.y) * sm(-.095, -.03, p.z)
    x, z, front = RP * d.x, RP * d.z, sm(-.05, .25, -d.y)
    N, B, CH = f.get('nose', 1.), f.get('brow', 1.), f.get('chin', 1.)
    for (cx, cz, sx, sz, vx, vy) in (
            (.028, .0225, .016, .0065, 0, -.0045 * B), (.031, .004, .0150, .0115, 0, .0105), (.0145, .005, .0055, .009, 0, .0060),
            (0, .010, .0068, .012, 0, -.0085 * N), (0, -.010, .0074, .011, 0, -.0135 * N), (0, -.0255, .0092 * f.get('nwid', 1), .0088, 0, -.0200 * N), (.0125 * f.get('nwid', 1), -.0300, .0062, .0062, 0, -.0095),
            (0, -.0505, .0185, .0046, 0, -.0058 * f.get('lips', 1.)), (0, -.0600, .0165, .0050, 0, -.0066 * f.get('lips', 1.)), (0, -.0705, .018, .0050, 0, .0030), (0, -.0830, .0165, .0105, 0, -.0085 * CH),
            (.0470, -.0120, .0165, .0125, .0040, -.0035 * f.get('cheek', 1.)), (.0480, -.0450, .0145, .0165, -.0045 * f.get('gaunt', 1.), .0035 * f.get('gaunt', 1.)),
            (.0660, -.0670, .0130, .0170, .0050 * jw, 0), (.0760, .0300, .0140, .0200, -.0040, 0), (0, .050, .030, .018, 0, -.0030)):
        for g in ((-1, 1) if cx else (1,)):
            w = math.exp(-((x - g * cx) / sx) ** 2 - ((z - cz) / sz) ** 2) * front
            p.x += vx * g * w
            p.y += vy * w
    return p, d


TH = {0: [0, 5, 10, 16, 22, 29, 37, 47, 60, 76, 95, 120, 150], 1: [0, 7, 15, 24, 36, 54, 78, 105, 140]}
PH = {0: [-62, -50, -44, -38, -33.5, -29.5, -23, -17, -10, -4, 2, 8, 15, 25, 38, 53, 70, 88], 1: [-60, -46, -38, -33.5, -29.5, -23, -16.5, -8, 2, 10, 22, 40, 62, 88]}


def cols(lod):
    T = TH[lod]
    return [-180] + [-t for t in T[:0:-1]] + T


def hua(th):
    """Head atlas: angle in degrees to the horizontal coordinate."""
    x = th / 180
    return .5 + .5 * math.copysign(abs(x) ** .62, x)


def w_head(p):
    q = p - HEAD
    v = q - C0
    r = v.length
    z, front = RP * v.z / r, -v.y / r
    j = sm(-.0530, -.0592, z) * sm(-.05, .45, front)
    n = .5 * sm(-.080, -.105, q.z)
    return {'jaw': j * (1 - n), 'head': (1 - j) * (1 - n), 'neck': n}


def head(b, sp, tint):
    f, lod = sp['face'], sp['lod']
    T, P = cols(lod), PH[lod]
    C = len(T)
    rows = [[surf(f, t * RAD, ph * RAD)[0] + HEAD for t in T] for ph in P]
    stub, lips = f.get('stubble', 0), f.get('lipc')

    def col(r, k):
        t, ph = T[k % C], P[r]
        c = mul(tint, 1 - .32 * sm(-46, -62, ph) - .10 * sm(60, 100, abs(t)) * sm(10, -30, ph))
        if stub:
            c = mul(c, tuple(1 - stub * s * sm(-20, -27, ph) * sm(110, 80, abs(t)) for s in (.92, .86, .74)))
        if lips and abs(t) < 13 and -39 < ph < -29:
            c = mul(c, lips)
        return c
    b.sgrid(rows, 'head', lambda r, k, e: (hua(T[k + e] if k + e < C else 180), (P[r] + 90) / 180), col)
    # neck
    n = 10
    nr = f.get('neck', 1.)
    N = [(1.490, .080, .070, .016), (1.525, .064, .062, .012), (1.560, .0585, .060, .006), (1.590, .057, .060, 0), (1.625, .054, .058, -.004)]
    rn = [[Vector((math.cos(x) * rx * nr, math.sin(x) * ry * nr + cy, z)) for x in [math.pi / 2 + 2 * math.pi * k / n for k in range(n)]] for (z, rx, ry, cy) in N]
    b.sgrid(rn, 'skin', lambda r, k, e: ((k + e) / n, r / 4), lambda r, k: mul(tint, (.86, .86, .80, .66, .55)[r]))
    i1 = len(b.v) - len(N) * n
    b.skin(lambda p: w_head(p))
    for i in range(i1, len(b.v)):
        z = b.v[i].z
        h, c = sm(1.56, 1.62, z), sm(1.545, 1.49, z)
        b.w[i] = {k: v for k, v in {'head': h, 'neck': (1 - h) * (1 - c), 'chest': (1 - h) * c}.items() if v > .01}
    eyes(b, sp, tint)
    if sp['hair'].get('ears', True):
        ears(b, sp, tint)


def eyes(b, sp, tint):
    f = sp['face']
    n = 6 if sp['lod'] == 0 else 4
    hw, hu, hl = .0152, .0058 * f.get('eye', 1.), .0046
    for g in (1, -1):
        def P(a, z, off):
            """a: 0 inner corner .. 1 outer corner; z in painted metres above the eye line."""
            th, ph = ang(g * (.0310 + (a - .5) * 2 * hw), .0030 + z + .0016 * (a - .5))
            p, d = surf(f, th, ph)
            return p + HEAD + Vector((d.x * .55, d.y, d.z * .4)).normalized() * off, th, ph
        env = lambda a: max(0, 1 - abs(2 * a - 1) ** 2.2) ** .75
        up = lambda a: hu * env(a) * (1.06 - .12 * a)
        lo = lambda a: -hl * env(a)
        # eyeball surface
        A = [i / n for i in range(n + 1)]
        bulge = lambda a, t: .0010 + .0016 * env(a) * (1 - (2 * t - 1) ** 2)
        rows = [[P(a, lo(a) + (up(a) - lo(a)) * t, bulge(a, t))[0] for a in A] for t in (0, .33, .66, 1)]
        b.sgrid(rows, 'eye', lambda r, k, e: (.5 + (((k + e) / n) - .5) * .84 * g, .47 + (r / 3 - .5) * .56), lambda r, k: (.86, .86, .88), wrap=False, flip=g < 0)
        # lids reuse the painted head skin, with a dark lash line at the rim
        def lid(prof):
            R, UV = [], []
            for (fn, dz, off) in prof:
                q = [P(a, fn(a) + dz * (.35 + .65 * env(a)), off) for a in A]
                R.append([x[0] for x in q])
                UV.append([(hua(x[1] / RAD), (x[2] / RAD + 90) / 180) for x in q])
            return R, UV
        R, UV = lid([(up, -.0006, .0016), (up, .0003, .0034), (up, .0024, .0030), (up, .0068, .0002)])
        lash = mul(tint, f.get('lash', .16))
        b.sgrid(R, 'head', lambda r, k, e: UV[r][k + e], lambda r, k: (lash, lash, mul(tint, .92), tint)[r], wrap=False, flip=g < 0)
        R, UV = lid([(lo, -.0034, .0001), (lo, -.0008, .0022), (lo, .0003, .0014)])
        b.sgrid(R, 'head', lambda r, k, e: UV[r][k + e], lambda r, k: (tint, mul(tint, (.92, .80, .78)), mul(tint, (.55, .42, .40)))[r], wrap=False, flip=g < 0)
    b.skin(lambda p: {'head': 1})


def ears(b, sp, tint):
    f = sp['face']
    n = 9
    for g in (1, -1):
        base, _ = surf(f, g * 97 * RAD, -3 * RAD)
        c = base + HEAD + Vector((0, .004, -.002))
        rows = []
        for (k, out, sq) in ((.66, -.006, 0), (1.0, .0055, .0050), (.95, .0085, .0060), (.60, .0030, .0035), (.18, .0005, .002)):
            row = []
            for j in range(n):
                x = 2 * math.pi * j / n
                y, z = math.cos(x) * .0155, math.sin(x) * .0285
                if z < 0:
                    y *= .74
                row.append(c + Vector((g * (out + sq * y / .0165), y * k + .16 * z * k, z * k)))
            rows.append(row)
        b.sgrid(rows, 'skin', lambda r, k, e: ((k + e) / n, r / 4), lambda r, k: mul(tint, ((.80, .77, .76), (1, .96, .95), (1.0, .95, .94), (.74, .66, .64), (.55, .46, .44))[r]), flip=g < 0)
    b.skin(lambda p: {'head': 1})


# ------------------------------------------------------------------ hair and headwear
LINES = {
    'short': [(0, 46), (16, 46), (30, 45), (42, 41), (54, 32), (63, 14), (72, -13), (82, -10), (88, 14), (108, 16), (117, -8), (140, -31), (180, -36)],
    'slick': [(0, 50), (14, 51), (30, 57), (44, 50), (56, 35), (66, 10), (76, -6), (83, -4), (88, 14), (108, 16), (117, -8), (140, -28), (180, -32)],
    'back': [(0, 47), (25, 46), (42, 41), (58, 29), (72, 9), (80, 8), (88, 15), (108, 17), (120, 2), (150, -18), (180, -26)],
    'part': [(0, 53), (10, 50), (24, 46), (42, 41), (58, 29), (72, 9), (80, 8), (88, 15), (108, 17), (120, 2), (150, -18), (180, -26)],
    'curly': [(0, 43), (22, 42), (42, 37), (58, 24), (68, 4), (78, -8), (88, 15), (108, 17), (117, -10), (140, -34), (180, -40)],
}


def hair_shell(b, sp, tint, line, thick, vol=None, cell='hair', seed=1, rows=None, jit=.16):
    f, lod = sp['face'], sp['lod']
    T = cols(lod)
    C = len(T)
    r0 = rng(seed)
    F = rows or ([0, .05, .14, .28, .47, .68, .86, 1.0] if lod == 0 else [0, .08, .28, .55, .82, 1.0])
    out, cc = [], []
    for i, fr in enumerate(F):
        row, rc = [], []
        for t in T:
            h = lerp(line, abs(t)) + (2.2 * math.sin(t * 1.7 + seed) if cell == 'hair' and abs(t) < 50 else 0)
            ph = h + (89.5 - h) * fr
            p, d = surf(f, t * RAD, ph * RAD)
            soft = cell == 'hair'
            rise = (-.10, .42 if soft else .80, .82 if soft and lod == 0 else 1)[i] if i < 3 else 1
            o = thick * rise
            if vol and i:
                o += vol(t, ph) * ((.18, .62)[i - 1] if soft and lod == 0 and i < 3 else .5 if i == 1 else 1)
            if i and i < len(F) - 1:
                o *= 1 + jit * r0.uniform(-1, 1)
            row.append(p + HEAD + d * o)
            c = mul(tint, (.55 if i == 0 else 1) * (1 + (.22 * r0.uniform(-1, 1) if cell == 'hair' else 0)))
            if i == 0 and cell == 'hair':
                c = tuple(.55 * u + .30 * v for u, v in zip(tint, lin(sp['skin'])))
            rc.append(c)
        out.append(row)
        cc.append(rc)
    tri = lambda k: abs((k % 8) / 4 - 1) if cell == 'hair' else k / C
    b.sgrid(out, cell, lambda r, k, e: (tri(k + e), F[r]), lambda r, k: cc[r][k % C])
    b.skin(lambda p: {'head': 1})
    return out


def curtain(b, sp, tint, seed=5, z1=-.165):
    """Long hair hanging from the sides and back of the head."""
    f = sp['face']
    r0 = rng(seed)
    A = [64, 74, 88, 104, 124, 150, 180, 210, 236, 256, 272, 286, 296]
    zz = [34, 14, -8, None, None, None]
    rows, cc = [], []
    for i, ph in enumerate(zz):
        row, rc = [], []
        for t in A:
            tt = t if t <= 180 else t - 360
            p, d = surf(f, tt * RAD, (ph if ph is not None else -8) * RAD)
            q = p + d * (.0075, .0130, .0180, .022, .025, .027)[i]
            if ph is None:
                u = (i - 2) / 3
                q.z = p.z + (z1 - p.z) * u
                q.x *= 1 + .18 * u * abs(math.sin(tt * RAD))
                q.y += .020 * u * (1 if abs(tt) > 100 else -.4)
            row.append(q + HEAD + Vector((r0.uniform(-1, 1), r0.uniform(-1, 1), 0)) * .0022 * i)
            rc.append(mul(tint, (1 - .06 * i) * (1 + .22 * r0.uniform(-1, 1))))
        rows.append(row)
        cc.append(rc)
    for r, row in enumerate(rows):                                          # turned-in edges give the curtain thickness
        a, z = row[0].copy(), row[-1].copy()
        row.insert(0, a + Vector((-.016, .012, 0)))
        row.append(z + Vector((.016, .012, 0)))
        cc[r].insert(0, mul(tint, .5))
        cc[r].append(mul(tint, .5))
    n = len(rows[0])
    tri = lambda k: abs((k % 8) / 4 - 1)
    b.sgrid(rows[::-1], 'hair', lambda r, k, e: (tri(k + e), r / 5), lambda r, k: cc[5 - r][k], wrap=False)
    b.sgrid([[p + (HEAD + Vector((0, .01, p.z - HEAD.z)) - p) * .10 for p in row] for row in rows[::-1]], 'hair', lambda r, k, e: (tri(k + e), r / 5), lambda r, k: mul(cc[5 - r][k], .45), wrap=False, flip=True)
    b.skin(lambda p: (lambda c: {'head': 1 - c, 'chest': c})(.45 * sm(1.60, 1.50, p.z)))


def ball(b, c, r, cell, tint, seg=8, rings=5, squash=(1, 1, 1), bone='head'):
    rows = []
    for i in range(rings + 1):
        p = -math.pi / 2 + math.pi * (.02 + .96 * i / rings)
        rows.append([Vector(c) + Vector((math.cos(x) * math.cos(p) * r * squash[0], math.sin(x) * math.cos(p) * r * squash[1], math.sin(p) * r * squash[2])) for x in [2 * math.pi * k / seg for k in range(seg)]])
    b.sgrid(rows, cell, lambda q, k, e: (abs(((k + e) % 8) / 4 - 1), q / rings), lambda q, k: mul(tint, .75 + .25 * q / rings))
    b.skin(lambda p: {bone: 1})


def hair(b, sp):
    h = sp['hair']
    st, tint = h['style'], lin(h['tint'])
    seed = h.get('seed', 3)
    g = lambda x, w: math.exp(-(x / w) ** 2)
    if st == 'short':
        hair_shell(b, sp, tint, LINES['short'], .0060, lambda t, p: .013 * g(p - 66, 22) * sm(100, 15, abs(t)) + .008 * sm(25, 60, p), seed=seed)
    if st == 'crop':
        hair_shell(b, sp, tint, LINES['short'], .0050, lambda t, p: .003 * sm(30, 60, p), seed=seed, jit=.08)
    if st == 'curly':
        hair_shell(b, sp, tint, LINES['curly'], .0200, lambda t, p: .010 * sm(10, 50, p), seed=seed, jit=.30)
    if st == 'slick':
        hair_shell(b, sp, tint, LINES['slick'], .0060, lambda t, p: .005 * g(p - 60, 20) * sm(100, 20, abs(t)), seed=seed, jit=.07)
    if st in ('bun', 'pony'):
        hair_shell(b, sp, tint, LINES['part' if st == 'pony' else 'back'], .0070, lambda t, p: .004 * sm(30, 70, p), seed=seed, jit=.10)
        if st == 'bun':
            ball(b, HEAD + Vector((0, .078, .108)), .036, 'hair', tint, seg=8, rings=5, squash=(1.05, .9, .95))
        else:
            q = HEAD + Vector((0, .100, .050))
            b.stube([q + Vector(v) for v in ((0, -.018, .004), (0, .020, .004), (0, .036, -.040), (0, .034, -.105), (0, .020, -.170), (0, .012, -.200))], [.016, .021, .026, .023, .015, .004], 'hair', lambda r, k: mul(tint, .8 + .2 * (k % 2)), seg=7)
            b.skin(lambda p: (lambda c: {'head': 1 - c, 'chest': c})(.4 * sm(1.62, 1.50, p.z)))
    if st == 'long':
        hair_shell(b, sp, tint, LINES['part'], .0110, lambda t, p: .007 * sm(20, 65, p), seed=seed)
        curtain(b, sp, tint, seed + 1)
    if st == 'bob':
        hair_shell(b, sp, tint, LINES['part'], .0120, lambda t, p: .008 * sm(20, 65, p), seed=seed)
        curtain(b, sp, tint, seed + 1, -.092)
    if st == 'beanie':
        ln = [(0, 24), (50, 20), (75, 10), (90, 8), (110, 2), (180, -8)]
        hair_shell(b, sp, tint, [(a, p - 1) for a, p in ln], .0120, cell='g7', rows=[0, .03, .20, .24, .45, .7, .9, 1.0], vol=lambda t, p: .004 * sm(20, 26, p) - .005 * sm(26, 32, p) + .008 * sm(60, 88, p), jit=.04)
    if st == 'cap':
        hair_shell(b, sp, lin(h.get('under', (.12, .09, .07))), LINES['short'], .0045, seed=seed, jit=.05)
        ln = [(0, 25), (60, 22), (90, 19), (130, 10), (180, 4)]
        hair_shell(b, sp, tint, ln, .0120, cell='g7', vol=lambda t, p: .005 * sm(30, 70, p), jit=.02)
        V = [-52, -36, -18, 0, 18, 36, 52]
        top, bot = [], []
        for (u, dz) in ((0, 0), (.5, -.004), (1, -.014)):
            rt, rb = [], []
            for t in V:
                p, d = surf(sp['face'], t * RAD, 25 * RAD)
                q = p + HEAD + d * .010 + Vector((0, -1, 0)) * .074 * u * math.cos(t * RAD * 1.25) + Vector((0, 0, dz - .010 * (1 - math.cos(t * RAD * 1.5)) * u))
                rt.append(q)
                rb.append(q - Vector((0, 0, .0035)))
            top.append(rt)
            bot.append(rb)
        for R, fl, k in ((top, True, 1.), (bot, False, .55)):
            b.sgrid(R, 'g7', lambda r, c, e: (.3 + .05 * (c + e), .4 + .1 * r), lambda r, c: mul(tint, k), wrap=False, flip=fl)
        b.sgrid([bot[2], top[2]], 'g7', lambda r, c, e: (.3 + .05 * (c + e), .4 + .02 * r), lambda r, c: mul(tint, .9), wrap=False)
        b.skin(lambda p: {'head': 1})
    if st == 'hood':
        hood(b, sp, tint)


def hood(b, sp, tint):
    """Rings around the view axis: the opening frames the face, the back closes over the skull."""
    n = 14
    rows = []
    for (al, r, dy) in ((50, .098, .004), (50, .112, -.006), (60, .118, 0), (80, .120, 0), (104, .118, 0), (130, .118, .004), (156, .122, .006), (178, .124, .006)):
        row = []
        for k in range(n):
            be = 2 * math.pi * k / n
            d = Vector((math.sin(al * RAD) * math.sin(be), -math.cos(al * RAD), math.sin(al * RAD) * math.cos(be)))
            q = Vector((d.x * r * .86, d.y * r + dy + .004, d.z * r * 1.05 + .012))
            if q.z < -.05:
                q.x *= 1 + 2.2 * (-.05 - q.z)
            q.z = max(q.z, -.150)
            row.append(q + HEAD)
        rows.append(row)
    b.sgrid(rows, 'g7', lambda r, k, e: ((k + e) / n, r / 7), lambda r, k: mul(tint, (.28, .85, 1, 1, 1, .95, .9, .85)[r]))
    b.skin(lambda p: (lambda c: {'head': 1 - c, 'chest': c})(sm(1.60, 1.50, p.z)))


def mask(b, sp, tint):
    """Bandana over the lower face."""
    f = sp['face']
    T, P = [-100, -76, -56, -38, -22, -10, 0, 10, 22, 38, 56, 76, 100], [-64, -52, -40, -28, -18, -11]
    rows = []
    for i, ph in enumerate(P):
        row = []
        for t in T:
            p, d = surf(dict(f, lips=2.2, nwid=1.2, nose=1.12), t * RAD, (ph + 4 * (1 - abs(t) / 100)) * RAD)
            row.append(p + HEAD + d * (.0075 if i < 5 else .0045))
        rows.append(row)
    b.sgrid(rows, 'g7', lambda r, k, e: (.2 + .05 * (k + e), .3 + .08 * r), lambda r, k: tint, wrap=False)
    b.skin(w_head)
