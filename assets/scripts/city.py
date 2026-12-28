"""BLOCK 9: the walkable block. Roads, six hero buildings, street fronts, skyline, prop spots and gameplay markers."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
R = rng(1)
BRICK = material('brick', 'brick_a.jpg', normal='brick_n.jpg', orm='brick_o.jpg', tile=2.0)
PLASTER = material('plaster', 'plaster_a.jpg', normal='plaster_n.jpg', orm='plaster_o.jpg', tile=4.0)
SIDING = material('siding', 'siding_a.jpg', normal='siding_n.jpg', orm='siding_o.jpg', tile=2.3)
ROOF = material('roof', 'roof_a.jpg', rough=.95, tile=4.0)
WINDOW = material('window', 'window_a.jpg', orm='window_o.jpg', emis='window_e.jpg')
SHOP = material('shop', 'shop_a.jpg', orm='shop_o.jpg', emis='shop_e.jpg')
OFFICE = material('office', 'office_a.jpg', orm='office_o.jpg', emis='office_e.jpg')
SIGNS = material('signs', 'signs_a.jpg', rough=.45, emis='signs_e.jpg')
MURAL = material('mural', 'mural_a.jpg', rough=.85)
PALM = palette_material()
PAINT = material('paint', 'paint_a.jpg', normal='asphalt_n.jpg', rough=.7, tile=6.0)
COL = {}


def ss(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def grime(p):
    return .60 + .40 * ss(.1, 2.8, p.z)


def solid(name, a, b, surf='concrete'):
    """Collision box in Blender axes, stored in glTF axes (x, y up, z = -north)."""
    COL.setdefault(name, []).append([round(q, 3) for q in (a[0], a[2], -b[1], b[0], b[2], -a[1])] + [surf])


class Face:
    """Frame on a vertical wall seen from outside: a = metres to the right, z = height, d = metres outwards."""

    def __init__(s, mb, x, y, deg):
        a = math.radians(deg)
        s.mb, s.o, s.u = mb, Vector((x, y, 0)), Vector((round(math.cos(a), 6), round(math.sin(a), 6), 0))
        s.n = s.u.cross(UP)

    def p(s, a, z, d=0):
        return s.o + s.u * a + UP * z + s.n * d

    def poly(s, pts, m, c=None, out=None, uvs=None):
        s.mb.poly([s.p(*q) for q in pts], m, uvs, c, s.p(*out) if out else None)

    def quad(s, a0, z0, a1, z1, d, m, uvs=None, c=None):
        s.mb.poly([s.p(a0, z0, d), s.p(a1, z0, d), s.p(a1, z1, d), s.p(a0, z1, d)], m, uvs, c)

    def box(s, a0, z0, d0, a1, z1, d1, m, skip='b', c=None):
        """Faces: f front, b back, l left, r right, t top, u under."""
        o = ((a0 + a1) / 2, (z0 + z1) / 2, (d0 + d1) / 2)
        F = {'f': [(a0, z0, d1), (a1, z0, d1), (a1, z1, d1), (a0, z1, d1)], 'b': [(a0, z0, d0), (a1, z0, d0), (a1, z1, d0), (a0, z1, d0)],
             'l': [(a0, z0, d0), (a0, z0, d1), (a0, z1, d1), (a0, z1, d0)], 'r': [(a1, z0, d0), (a1, z0, d1), (a1, z1, d1), (a1, z1, d0)],
             't': [(a0, z1, d0), (a1, z1, d0), (a1, z1, d1), (a0, z1, d1)], 'u': [(a0, z0, d0), (a1, z0, d0), (a1, z0, d1), (a0, z0, d1)]}
        for k, q in F.items():
            if k not in skip:
                s.poly(q, m, c, o)


def sides(mb, x0, y0, x1, y1):
    return {'S': (Face(mb, x0, y0, 0), x1 - x0), 'E': (Face(mb, x1, y0, 90), y1 - y0), 'N': (Face(mb, x1, y1, 180), x1 - x0), 'W': (Face(mb, x0, y1, 270), y1 - y0)}


def ring(mb, x0, y0, x1, y1, z0, z1, o, m, c=None):
    """A band of depth o running round a footprint: front, top and underside."""
    q = lambda e: [(x0 - e, y0 - e), (x1 + e, y0 - e), (x1 + e, y1 + e), (x0 - e, y1 + e)]
    A, B = q(o), q(0)
    ctr = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    for i in range(4):
        j = (i + 1) % 4
        mb.poly([(*A[i], z0), (*A[j], z0), (*A[j], z1), (*A[i], z1)], m, c=c)
        mb.poly([(*A[i], z1), (*A[j], z1), (*B[j], z1), (*B[i], z1)], m, c=c, out=(ctr[0], ctr[1], z1 - 9))
        mb.poly([(*A[i], z0), (*A[j], z0), (*B[j], z0), (*B[i], z0)], m, c=.5, out=(ctr[0], ctr[1], z0 + 9))


def cell_uv():
    i = int(R.integers(0, 16))
    x, y, e = (i % 4) / 4, (i // 4) / 4, .003
    a, b = (x + e, x + .25 - e) if R.uniform() < .5 else (x + .25 - e, x + e)
    return [(a, y + e), (b, y + e), (b, y + .25 - e), (a, y + .25 - e)]


def windows_on(f, a0, W, z0, floors, fh, cols, ww, wh, sh, wall, tint, top, hi=99, ac=.10, rec=.2, trim=(.92, .90, .85)):
    pitch, zp, dk = W / cols, z0, tuple(.5 * q for q in tint)
    for k in range(floors):
        zb = z0 + k * fh + sh
        zt, rich = zb + wh, k < hi
        f.quad(a0, zp, a0 + W, zb, 0, wall, c=tint)
        for i in range(cols + 1):
            l = a0 + (0 if i == 0 else (i - .5) * pitch + ww / 2)
            r = a0 + (W if i == cols else (i + .5) * pitch - ww / 2)
            f.quad(l, zb, r, zt, 0, wall, c=tint)
        for i in range(cols):
            x0 = a0 + (i + .5) * pitch - ww / 2
            x1, mid = x0 + ww, (zb + zt) / 2
            f.poly([(x0, zb, 0), (x0, zb, -rec), (x0, zt, -rec), (x0, zt, 0)], wall, dk, (x0 - 1, mid, -rec / 2))
            f.poly([(x1, zb, 0), (x1, zb, -rec), (x1, zt, -rec), (x1, zt, 0)], wall, dk, (x1 + 1, mid, -rec / 2))
            f.poly([(x0, zt, 0), (x0, zt, -rec), (x1, zt, -rec), (x1, zt, 0)], wall, .38, ((x0 + x1) / 2, zt + 1, -rec / 2))
            f.quad(x0, zb, x1, zt, -rec, WINDOW, cell_uv())
            f.box(x0 - .07, zb - .09, -rec, x1 + .07, zb, .08, PLASTER, 'b' if rich else 'blru', trim)
            if rich:
                f.box(x0 - .10, zt, 0, x1 + .10, zt + .22, .03, PLASTER, 'bt', trim)
            if R.uniform() < ac:
                m = (x0 + x1) / 2
                f.box(m - .34, zb, -.1, m + .34, zb + .42, .34, 'grey', 'b')
                f.quad(m - .28, zb + .06, m + .28, zb + .36, .345, 'black')
        zp = zt
    f.quad(a0, zp, a0 + W, top, 0, wall, c=tint)


def sign_uv(i, e=.002):
    u, v = (i % 2) * .5, 1 - (i // 2 + 1) * .125
    return [(u + e, v + e), (u + .5 - e, v + e), (u + .5 - e, v + .125 - e), (u + e, v + .125 - e)]


def signbox(f, ac, zc, w, i, d=.16, d0=0):
    h = w / 4
    f.box(ac - w / 2, zc - h / 2, d0, ac + w / 2, zc + h / 2, d, 'black', 'bf')
    f.quad(ac - w / 2, zc - h / 2, ac + w / 2, zc + h / 2, d, SIGNS, sign_uv(i))


def awning(f, a0, a1, z, c1, c2, dep=1.15, drop=.5):
    n = max(4, int((a1 - a0) / .6)) // 2 * 2
    st = (a1 - a0) / n
    for i in range(n):
        x0, m = a0 + i * st, (c1, c2)[i % 2]
        x1 = x0 + st
        q = [(x0, z, .02), (x0, z - drop, dep), (x1, z - drop, dep), (x1, z, .02)]
        f.poly(q, m, None, (x0, z - 3, 0))
        f.poly(q, m, .42, (x0, z + 3, dep * 2))
        f.box(x0, z - drop - .2, dep - .015, x1, z - drop, dep, m, 'lrtu')


def door(f, a, w, h, d, m='darkgrey'):
    f.box(a - .07, 0, d - .02, a + w + .07, h + .07, d + .06, 'black', 'b')
    f.quad(a, .15, a + w, h, d + .065, m)
    f.box(a + w - .16, .95, d + .065, a + w - .11, 1.25, d + .12, 'steel', 'b')


SHOPS = {1: 0, 2: 4, 6: 2, 7: 1, 8: 7, 9: 3, 10: 6, 11: 5}               # sign index -> interior in the shop atlas


def shop_uv(i, h0=0., h1=1., e=.003):
    u, v = (i % 2) * .5, (i // 2) * .25
    a, b = u + e + (.5 - 2 * e) * h0, u + e + (.5 - 2 * e) * h1
    return [(a, v + e), (b, v + e), (b, v + .25 - e), (a, v + .25 - e)]


def storefront(f, a0, a1, g, sign=None, shop=0, awn=None, wall=None, tint=(.60, .57, .53), base='darkgrey'):
    wall = wall or PLASTER
    w, zt, d = a1 - a0, 2.95, -.22
    g0, g1 = a0 + .45, a1 - .45
    for a in (a0, a1 - .45):
        f.box(a, 0, -.25, a + .45, g - .22, .10, wall, 'b', tint)
    f.quad(a0, zt, a1, g, 0, wall, c=tint)
    f.poly([(g0, zt, 0), (g0, zt, d), (g1, zt, d), (g1, zt, 0)], wall, .3, ((g0 + g1) / 2, zt + 1, d / 2))
    dw = 1.15
    ge = g1 - dw if w > 3.6 else g1
    f.box(g0, 0, d - .02, ge, .55, -.05, base, 'blru')
    n = max(1, round((ge - g0) / 4.4))
    bw = (ge - g0) / n
    shop = SHOPS.get(sign, shop)
    for i in range(n):
        f.quad(g0 + i * bw, .55, g0 + (i + 1) * bw, zt, d, SHOP, shop_uv(shop))
        f.box(g0 + i * bw - .04, .55, d, g0 + i * bw + .04, zt, d + .1, 'black', 'btu')
    if ge < g1:
        f.quad(ge, 0, g1, zt, d, 'glass')
        for a in (ge, g1 - .07):
            f.box(a, 0, d, a + .07, zt, d + .07, 'black', 'btu')
        f.box(ge, 2.4, d, g1, 2.48, d + .07, 'black', 'blr')
        f.quad(ge + .07, .15, g1 - .07, .42, d + .02, 'steel')
        f.box(ge + .16, 1.0, d, ge + .20, 1.5, d + .08, 'steel', 'b')
    if sign is not None:
        sh = min(w * .8 / 4, g - 3.12)
        signbox(f, (a0 + a1) / 2, (zt + g) / 2 + .02, sh * 4, sign)
    if awn:
        awning(f, a0 + .3, a1 - .3, 2.98, *awn)


def fire_escape(f, a, zs, w=3.4, dep=1.05):
    for i, z in enumerate(zs):
        f.box(a, z - .06, 0, a + w, z, dep, 'iron', 'b')
        for h in (.5, 1.0):
            f.box(a, z + h - .02, dep - .03, a + w, z + h + .02, dep, 'iron', 'b')
        for x in np.linspace(a, a + w - .03, 7):
            f.box(x, z, dep - .03, x + .03, z + 1.0, dep, 'iron', 'btu')
        for x in (a, a + w - .03):
            f.box(x, z + .98, 0, x + .03, z + 1.02, dep, 'iron', 'b')
        if i + 1 < len(zs):
            z2 = zs[i + 1]
            for d in (.22, .72):
                f.poly([(a + .3, z, d), (a + .5, z, d), (a + w - .3, z2, d), (a + w - .5, z2, d)], 'iron', None, (a, z, d - 1))
                f.poly([(a + .3, z, d), (a + .5, z, d), (a + w - .3, z2, d), (a + w - .5, z2, d)], 'iron', None, (a, z, d + 1))
            for t in np.linspace(.05, .95, 9):
                x, y = a + .4 + (w - .8) * t, z + (z2 - z) * t
                f.box(x - .11, y - .02, .22, x + .11, y, .72, 'iron', 'blr')


def roof_kit(mb, x0, y0, x1, y1, z, n=3, tank=False):
    """Mechanical clutter on a flat roof."""
    for _ in range(n):
        x, y, w, d, h = R.uniform(x0 + 2, x1 - 4), R.uniform(y0 + 2, y1 - 4), R.uniform(1.2, 2.4), R.uniform(1, 1.8), R.uniform(.8, 1.4)
        mb.cbox((x, y, z), (x + w, y + d, z + h), 'grey', .05)
        mb.box((x + .15, y - .01, z + .2), (x + w - .15, y, z + h - .15), 'black', 'xXYzZ')
        mb.cyl((x + w / 2, y + d / 2, z + h), (x + w / 2, y + d / 2, z + h + .12), .38, 'darkgrey', seg=10)
    if tank:
        x, y = (x0 + x1) / 2 + 3, (y0 + y1) / 2
        for dx in (-1.1, 1.1):
            for dy in (-1.1, 1.1):
                mb.box((x + dx - .08, y + dy - .08, z), (x + dx + .08, y + dy + .08, z + 2.6), 'iron', 'zZ')
        mb.cyl((x, y, z + 2.6), (x, y, z + 5.6), 1.7, 'darkwood', seg=14)
        mb.cyl((x, y, z + 5.6), (x, y, z + 6.7), 1.85, 'iron', r1=.05, seg=14, caps=False)


def shell(mb, x0, y0, x1, y1, H, par=.9, c=None, wall=None):
    """Roof slab, parapet inside and coping."""
    mb.poly([(x0, y0, H), (x1, y0, H), (x1, y1, H), (x0, y1, H)], ROOF)
    for (p, q) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        mb.poly([(*q, H), (*p, H), (*p, H + par), (*q, H + par)], wall or PLASTER, c=c or (.6, .58, .55))
    ring(mb, x0, y0, x1, y1, H + par - .12, H + par, .08, PLASTER, (.8, .78, .74))


# ------------------------------------------------------------------ the six buildings
def hotel():
    mb = MB('B_hotel', PALM, grime)
    x0, y0, x1, y1, g, fh, n = -31.5, 11.5, -6.5, 31.5, 4.2, 3.3, 6
    H = g + fh * n + .3
    F = sides(mb, x0, y0, x1, y1)
    for k, c in (('S', 8), ('E', 6), ('N', 8), ('W', 6)):
        f, W = F[k]
        windows_on(f, 0, W, g, n, fh, c, 1.3, 1.8, .85, BRICK, (1, 1, 1), H + .9, hi=3)
    f, W = F['S']
    f.quad(0, 0, W, g, 0, BRICK)
    door(f, 17, 1.1, 2.2, 0)
    f.box(18.4, 2.5, 0, 18.7, 2.7, .3, 'lamp', 'b')
    for a in (2, 13.5):
        f.box(a, 0, 0, a + .12, H, .12, 'iron', 'btu')
    fire_escape(f, 6.2, [g + fh * i + .05 for i in range(n)])
    f, W = F['E']                                                      # lobby
    f.quad(0, 0, 6.2, g, 0, PLASTER, c=(.80, .74, .62))
    f.quad(13.8, 0, W, g, 0, PLASTER, c=(.80, .74, .62))
    f.quad(6.2, 3.1, 13.8, g, 0, PLASTER, c=(.80, .74, .62))
    for a in (1.0, 15.0):
        f.quad(a, .7, a + 4.2, 3.0, .02, SHOP, shop_uv(4, 0, .5) if a < 9 else shop_uv(4, .5, 1))
        f.box(a - .08, .6, 0, a + 4.28, .7, .12, PLASTER, 'b', (.9, .86, .78))
    f.quad(6.2, 0, 13.8, 3.1, -.5, SHOP, shop_uv(4))
    for a in (6.2, 13.8):
        s = 1 if a > 10 else -1
        f.poly([(a, 0, 0), (a, 0, -.5), (a, 3.1, -.5), (a, 3.1, 0)], PLASTER, .5, (a + s, 1, -.25))
    for a in (8.7, 11.3):
        f.box(a - .05, 0, -.5, a + .05, 3.1, -.38, 'brass', 'btu')
    f.box(5.4, 3.1, 0, 14.6, 3.7, 2.1, 'navy', 'bf')                   # marquee
    f.quad(5.4, 3.1, 14.6, 3.7, 2.1, 'navy')
    f.box(5.5, 3.06, .3, 14.5, 3.1, 2.0, 'lamp', 'bflrt')
    signbox(f, 10, 3.4, 2.4, 2, 2.16, 2.1)
    for a in (5.7, 14.1):
        f.box(a, 0, 1.75, a + .14, 3.1, 1.89, 'brass', 'tu')
    f, W = F['N']
    storefront(f, 0, 8.4, g, 8, 0, ('darkred', 'cream'), BRICK, (.8, .8, .8))
    storefront(f, 8.4, 17.0, g, 10, 1, None, PLASTER, (.75, .78, .74))
    storefront(f, 17.0, 25.0, g, 11, 3, None, PLASTER, (.55, .52, .48))
    f, W = F['W']
    storefront(f, 0, 10, g, 9, 1, ('green', 'white'), PLASTER, (.55, .60, .52))
    storefront(f, 10, 20, g, 7, 3, None, PLASTER, (.72, .74, .76))
    for k in 'NE':                                                     # blade signs
        f, W = F[k]
        a = 1.0 if k == 'N' else W - 1.0
        f.box(a - .1, 8, .25, a + .1, 13.2, 1.75, 'navy', 'lr')
        U = [(.876, .002), (.999, .002), (.999, .249), (.876, .249)]
        f.poly([(a - .1, 8, .25), (a - .1, 8, 1.75), (a - .1, 13.2, 1.75), (a - .1, 13.2, .25)], SIGNS, None, (a, 10, 1), [U[1], U[0], U[3], U[2]])
        f.poly([(a + .1, 8, 1.75), (a + .1, 8, .25), (a + .1, 13.2, .25), (a + .1, 13.2, 1.75)], SIGNS, None, (a, 10, 1), [U[1], U[0], U[3], U[2]])
    ring(mb, x0, y0, x1, y1, g - .2, g + .15, .14, PLASTER, (.85, .82, .75))
    ring(mb, x0, y0, x1, y1, H + .15, H + .45, .22, PLASTER, (.85, .82, .75))
    ring(mb, x0, y0, x1, y1, H + .45, H + .95, .5, PLASTER, (.85, .82, .75))
    shell(mb, x0, y0, x1, y1, H)
    roof_kit(mb, x0, y0, x1, y1, H, 4, True)
    solid('B_hotel', (x0, y0, 0), (x1, y1, H + .9), 'brick')
    return mb


def pawn():
    mb = MB('B_pawn', PALM, grime)
    x0, y0, x1, y1, g, fh, n = -31.5, -8, -12, 7.5, 4.0, 3.3, 3
    H, T = g + fh * n + .3, (.86, .80, .70)
    F = sides(mb, x0, y0, x1, y1)
    f, W = F['E']
    windows_on(f, 0, W, g, n, fh, 5, 1.25, 1.75, .85, BRICK, T, H + .9)
    storefront(f, 0, 9.6, g, 1, 0, None, BRICK, T, 'green')
    storefront(f, 9.6, 15.5, g, 11, 3, None, BRICK, T)
    fire_escape(f, 5.9, [g + fh * i + .05 for i in range(n)])
    f, W = F['W']
    windows_on(f, 0, W, g, n, fh, 5, 1.25, 1.75, .85, BRICK, T, H + .9)
    storefront(f, 0, 7.8, g, 6, 2, ('black', 'red'), PLASTER, (.30, .28, .30), 'black')
    storefront(f, 7.8, 15.5, g, 7, 3, None, PLASTER, (.70, .74, .78))
    f, W = F['N']
    windows_on(f, 0, W, g, n, fh, 6, 1.15, 1.6, .9, BRICK, T, H + .9, hi=1)
    f.quad(0, 0, W, g, 0, BRICK, c=T)
    door(f, 6, 1.1, 2.2, 0, 'darkred')
    f, W = F['S']                                                      # Eli's mural faces the diner lot
    f.quad(0, 0, W, g + 3.4, 0, BRICK, c=T)
    windows_on(f, 0, W, g + 3.3, 2, fh, 6, 1.25, 1.75, .95, BRICK, T, H + .9, hi=1)
    f.quad(3.6, .75, 16.4, 7.15, .012, MURAL, [(0, 0), (1, 0), (1, 1), (0, 1)])
    for a in (6.0, 14.0):
        f.box(a - .03, 7.55, 0, a + .03, 7.62, .9, 'iron', 'b')
        f.box(a - .25, 7.46, .7, a + .25, 7.6, .95, 'lamp', 'b')
    ring(mb, x0, y0, x1, y1, g - .15, g + .12, .1, PLASTER, (.8, .75, .66))
    ring(mb, x0, y0, x1, y1, H + .4, H + .92, .38, PLASTER, (.8, .75, .66))
    shell(mb, x0, y0, x1, y1, H)
    roof_kit(mb, x0, y0, x1, y1, H, 3)
    solid('B_pawn', (x0, y0, 0), (x1, y1, H + .9), 'brick')
    return mb


def diner():
    mb = MB('B_diner', PALM, grime)
    x0, y0, x1, y1, H = -26, -29.5, -11, -19.5, 4.1
    F = sides(mb, x0, y0, x1, y1)
    for k in 'SENW':
        f, W = F[k]
        f.quad(0, 0, W, .95, 0, 'darkred')
        f.box(0, .95, 0, W, 1.05, .06, 'chrome', 'blr')
        f.quad(0, 2.9, W, H, 0, PLASTER, c=(1, .95, .84))
        d0 = 6.2 if k == 'N' else None
        n = round(W / 2.5)
        bw = W / n
        for i in range(n):
            a = i * bw
            if d0 and abs(a + bw / 2 - 7.5) < bw / 2:
                f.quad(a, 0, a + bw, 2.9, .03, 'glass')
                for q in (a, a + bw / 2 - .04, a + bw - .08):
                    f.box(q, 0, .03, q + .08, 2.9, .10, 'chrome', 'btu')
                f.box(a + .5, 1.0, .1, a + .56, 1.5, .16, 'chrome', 'b')
                continue
            f.quad(a, 1.05, a + bw, 2.9, -.02, SHOP, shop_uv(2, (i % 2) * .5, (i % 2) * .5 + .5))
            f.box(a - .04, 1.05, -.02, a + .04, 2.9, .06, 'chrome', 'btu')
        f.box(0, 3.45, 0, W, 3.6, .02, 'red', 'blrtu')
    ring(mb, x0, y0, x1, y1, H - .35, H + .15, .75, PLASTER, (1, .97, .90))
    ring(mb, x0, y0, x1, y1, H - .18, H - .10, .78, 'neonred')
    ring(mb, x0, y0, x1, y1, H + .02, H + .08, .78, 'neonblue')
    mb.poly([(x0, y0, H + .15), (x1, y0, H + .15), (x1, y1, H + .15), (x0, y1, H + .15)], ROOF)
    for k, a in (('N', 7.5), ('S', 7.5), ('E', 5)):                    # roof signs
        f, W = F[k]
        w = 7.6 if k != 'E' else 5.6
        for s in (-.36, .36):
            f.box(a + w * s - .06, H + .1, -.55, a + w * s + .06, H + .7, -.45, 'iron', '')
        f.box(a - w / 2 - .1, H + .55, -.62, a + w / 2 + .1, H + .75 + w / 4, -.42, 'chrome', 'f')
        f.quad(a - w / 2, H + .65, a + w / 2, H + .65 + w / 4, -.415, SIGNS, sign_uv(0))
    mb.cbox((x0 + 2, y0 + 2, H + .15), (x0 + 4.2, y0 + 3.8, H + 1.3), 'grey', .05)
    mb.cyl((x0 + 6.5, y0 + 3, H + .15), (x0 + 6.5, y0 + 3, H + 1.5), .28, 'steel', seg=10)
    solid('B_diner', (x0, y0, 0), (x1, y1, H + .15), 'metal')
    return mb


def tower():
    mb = MB('B_tower', PALM, grime)
    x0, y0, x1, y1, g, fh, n = 8, 10, 31.5, 31.5, 5.2, 3.6, 8
    H = g + fh * n
    F = sides(mb, x0, y0, x1, y1)
    T = (.62, .63, .66)
    for k in 'SENW':
        f, W = F[k]
        for i in range(n):
            z = g + i * fh
            j = (i + 'SENW'.index(k) * 3) % 8
            f.quad(0, z + .5, W, z + fh, -.16, OFFICE, [(0, j / 8 + .002), (1, j / 8 + .002), (1, j / 8 + .123), (0, j / 8 + .123)])
            f.box(0, z, -.16, W, z + .5, .02, PLASTER, 'blr', T)
        for i in range(9):
            a = min(W - .07, max(.07, i * W / 8))
            f.box(a - .07, g, -.16, a + .07, H + .9, .20, PLASTER, 'bu', (.80, .81, .83))
        f.quad(0, H, W, H + .9, 0, PLASTER, c=T)
        f.quad(0, .3, W, g - .7, -1.0, OFFICE, [(0, .002), (1, .002), (1, .123), (0, .123)])
        f.quad(0, 0, W, .3, -1.0, 'black')
        f.poly([(0, g - .7, 0), (0, g - .7, -1), (W, g - .7, -1), (W, g - .7, 0)], PLASTER, .45, (W / 2, g, -.5))
        f.box(0, g - .7, -1.0, W, g, .05, PLASTER, 'blru', T)
        for i in range(5):
            a = .35 + i * (W - .7) / 4
            f.box(a - .35, 0, -.7, a + .35, g - .7, 0, PLASTER, '', (.78, .79, .80))
    f, W = F['W']
    signbox(f, W / 2, g - .35, 2.4, 3, .1, .05)
    f.box(W / 2 - 1.6, 0, -1.0, W / 2 + 1.6, 2.7, -.9, 'steel', 'b')
    f.quad(W / 2 - 1.5, .1, W / 2 + 1.5, 2.6, -.89, 'glass')
    f.box(W / 2 - 2.6, 3.0, -1, W / 2 + 2.6, 3.16, 1.4, 'steel', 'b')
    for k in 'SW':
        f, W = F[k]
        signbox(f, W / 2, H - 1.6, 9, 3, .32, .2)
    ring(mb, x0, y0, x1, y1, H + .7, H + 1.0, .25, PLASTER, T)
    shell(mb, x0, y0, x1, y1, H)
    roof_kit(mb, x0, y0, x1, y1, H, 4)
    mb.cyl((22, 22, H), (22, 22, H + 11), .12, 'steel', r1=.04, seg=6)
    mb.cyl((22, 22, H + 11), (22, 22, H + 11.25), .1, 'neonred', seg=6)
    solid('B_tower', (x0, y0, 0), (x1, y1, H + .9), 'concrete')
    return mb


def garage():
    mb = MB('B_garage', PALM, grime)
    x0, y0, x1, y1, H = 15, -9, 31.5, 6, 6.6
    F = sides(mb, x0, y0, x1, y1)
    T = (.98, .97, .93)
    for k in 'SENW':
        f, W = F[k]
        f.quad(0, 0, W, 1.1, 0, PLASTER, c=(.24, .30, .36))
        f.quad(0, 1.1, W, H + .8, 0, PLASTER, c=T)
        f.box(0, 4.55, 0, W, 4.85, .015, 'yellow', 'blrtu')
    f, W = F['W']                                                      # u runs north to south
    for a in (.9, 5.7):
        f.box(a - .18, 0, 0, a + 4.38, 4.0, .10, 'darkgrey', 'b')
        for i in range(9):
            f.box(a, .15 + i * .41, .10, a + 4.2, .15 + i * .41 + .37, .15, 'grey' if i != 5 else 'glass', 'blr')
    door(f, 11.0, 1.0, 2.2, .02, 'blue')
    f.quad(12.5, 1.0, 14.6, 2.4, .03, SHOP, shop_uv(0, 0, .5))
    f.box(12.4, .9, 0, 14.7, 1.0, .1, 'black', 'b')
    signbox(f, 7.5, 5.55, 5.6, 4)
    for a in (2.9, 7.7, 11.5):
        f.box(a - .2, 4.12, 0, a + .2, 4.24, .55, 'lamp', 'b')
    for k in 'ENS':
        f, W = F[k]
        n = int(W / 3.6)
        for i in range(n):
            a = (i + .5) * W / n
            f.quad(a - 1.1, 2.7, a + 1.1, 3.9, .02, WINDOW, cell_uv())
            f.box(a - 1.2, 2.6, 0, a + 1.2, 2.7, .1, PLASTER, 'b', (.6, .6, .6))
    signbox(F['E'][0], 7.5, 5.55, 5.6, 4)
    ring(mb, x0, y0, x1, y1, H + .6, H + .85, .15, PLASTER, (.5, .52, .55))
    shell(mb, x0, y0, x1, y1, H, .8)
    roof_kit(mb, x0, y0, x1, y1, H, 3)
    solid('B_garage', (x0, y0, 0), (x1, y1, H + .8), 'concrete')
    return mb


def warehouse():
    mb = MB('B_warehouse', PALM, grime)
    x0, y0, x1, y1, H = 13, -31.5, 31.5, -16, 8.2
    F = sides(mb, x0, y0, x1, y1)
    T = (.62, .74, .80)
    for k in 'SENW':
        f, W = F[k]
        f.box(0, 0, 0, W, 1.0, .06, PLASTER, 'blr', (.62, .60, .56))
        f.quad(0, 1.0, W, H + .5, 0, SIDING, c=T)
        n = int(W / 4.2)
        for i in range(n):
            a = (i + .5) * W / n
            f.quad(a - 1.3, 6.1, a + 1.3, 7.2, .02, WINDOW, cell_uv())
            f.box(a - 1.4, 6.0, 0, a + 1.4, 6.1, .08, 'iron', 'b')
    f, W = F['N']                                                      # loading dock onto the yard
    for a in (2.2, 8.0, 13.8):
        f.box(a - .2, 0, 0, a + 3.6, 4.2, .12, 'yellow', 'b')
        f.quad(a, .15, a + 3.4, 4.0, .13, SIDING, c=(.55, .57, .60))
    door(f, 6.3, 1.0, 2.2, .06, 'darkred')
    f, W = F['W']
    door(f, 7, 1.1, 2.2, .06, 'darkred')
    signbox(f, 7.7, 5.0, 6.4, 5)
    signbox(F['S'][0], 9.2, 4.6, 8.4, 5)
    signbox(F['E'][0], 7.7, 4.6, 7.2, 5)
    f, W = F['S']
    for a in (1.6, 14.0):
        f.box(a, 0, 0, a + 2.8, 3.4, .1, 'darkgrey', 'b')
        f.quad(a + .1, .1, a + 2.7, 3.3, .11, SIDING, c=(.5, .5, .52))
    ring(mb, x0, y0, x1, y1, H + .3, H + .55, .12, 'iron')
    shell(mb, x0, y0, x1, y1, H, .5)
    for i in range(4):
        mb.cyl((x0 + 3 + i * 4, -24, H), (x0 + 3 + i * 4, -24, H + .9), .45, 'steel', seg=10)
    solid('B_warehouse', (x0, y0, 0), (x1, y1, H + .5), 'metal')
    return mb


# ------------------------------------------------------------------ street fronts on the far side of the ring road
def fronts():
    out = []
    looks = [(BRICK, (1, .97, .94)), (PLASTER, (.86, .80, .68)), (BRICK, (.72, .66, .62)), (PLASTER, (.62, .68, .70)), (BRICK, (.95, .86, .70)), (PLASTER, (.80, .60, .50)), (PLASTER, (.90, .90, .88))]
    aw = [('darkred', 'cream'), None, ('navy', 'white'), None, ('olive', 'cream'), None, ('teal', 'white')]
    runs = {'S': [(53, -53, 180, [(0, 24), (24, 23), (59, 21), (80, 26)])], 'N': [(-53, 53, 0, [(0, 25), (25, 22), (59, 26), (85, 21)])],
            'E': [(53, 53, 270, [(0, 22), (22, 24), (46, 18), (64, 21), (85, 21)])], 'W': [(-53, -53, 90, [(0, 21), (21, 25), (46, 19), (65, 20), (85, 21)])]}
    q = 0
    for side, rs in runs.items():
        mb = MB('B_front_' + side, PALM, grime)
        for (x, y, deg, segs) in rs:
            f = Face(mb, x, y, deg)
            for (a0, w) in segs:
                wall, T = looks[q % len(looks)]
                fl = [5, 4, 6, 3, 5, 7, 4, 5, 3, 6][(q * 7 + 3) % 10]
                g, fh = 4.1, 3.3
                top = g + fl * fh + 1.1
                windows_on(f, a0, w, g, fl, fh, round(w / 3.1), 1.25, 1.75, .85, wall, T, top, hi=1, ac=.12)
                nb = 3 if w > 23 else 2
                for b in range(nb):
                    storefront(f, a0 + b * w / nb, a0 + (b + 1) * w / nb, g, [9, 11, 8, 7, 6, 10][(q + b * 2) % 6], (q + b) % 4, aw[(q + b) % 7], wall if b % 2 else PLASTER, T if b % 2 else [(.5, .48, .46), (.7, .66, .58), (.42, .46, .5)][(q + b) % 3])
                f.box(a0, g - .18, 0, a0 + w, g + .12, .12, PLASTER, 'b', (.8, .77, .7))
                f.box(a0, top - .55, 0, a0 + w, top, .42, PLASTER, 'b', tuple(.9 * t for t in T))
                f.box(a0, top - .85, 0, a0 + w, top - .55, .2, PLASTER, 'b', tuple(.9 * t for t in T))
                for (a, s) in ((a0, -1), (a0 + w, 1)):                 # side walls above lower neighbours and along closed streets
                    dep = 60 if (side in 'NS' and abs(a - 53) < 7) else 9
                    f.poly([(a, 0, 0), (a, 0, -dep), (a, top, -dep), (a, top, 0)], wall, tuple(.8 * t for t in T), (a - s, 5, -4))
                f.poly([(a0, top - .02, 0), (a0, top - .02, -9), (a0 + w, top - .02, -9), (a0 + w, top - .02, 0)], ROOF, None, (a0, 0, -4))
                if q % 4 == 1:                                         # rooftop billboard
                    b = (q // 4) % 2
                    c = a0 + w / 2
                    for p in (-3, 3):
                        f.box(c + p - .1, top, -1.6, c + p + .1, top + 1.4, -1.4, 'iron', '')
                    f.box(c - 4.6, top + 1.2, -1.65, c + 4.6, top + 6.4, -1.45, 'iron', 'f')
                    f.quad(c - 4.5, top + 1.3, c + 4.5, top + 6.3, -1.44, SIGNS, [(.4375 * b + .002, .002), (.4375 * b + .4355, .002), (.4375 * b + .4355, .248), (.4375 * b + .002, .248)])
                q += 1
        n = 'B_front_' + side
        if side in 'NS':
            s = 1 if side == 'N' else -1
            for (xa, xb) in ((-62, -6), (6, 62)):
                solid(n, (xa, min(53 * s, 62 * s), 0), (xb, max(53 * s, 62 * s), 24), 'brick')
            solid(n, (-6, min(57.5 * s, 62 * s), 0), (6, max(57.5 * s, 62 * s), 24), 'none')
        else:
            s = 1 if side == 'E' else -1
            solid(n, (min(53 * s, 62 * s), -62, 0), (max(53 * s, 62 * s), 62, 24), 'brick')
        out.append(mb)
    return out


# ------------------------------------------------------------------ ground
def arc(cx, cy, r, a0, a1, n=6):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


CURB = (.62, .61, .58)


def pavement(mb, poly, curb):
    """poly: counter-clockwise outline. curb: set of edge indices facing the road."""
    n, h, w = len(poly), .15, .17
    P = [Vector((*p, 0)) for p in poly]
    ins = []
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        n1, n2 = (b - a).normalized().cross(UP), (c - b).normalized().cross(UP)
        e1, e2 = (i - 1) % n in curb, i in curb
        if e1 and e2:
            v = (n1 + n2).normalized()
            ins.append(b - v * (w / max(.3, v.dot(n1))))
        elif e1 or e2:
            t = (b - a).normalized() if e2 else (c - b).normalized()
            m = n2 if e2 else n1
            k = t.dot(m)
            ins.append(b - t * (w / k) if abs(k) > .2 else b - m * w)
        else:
            ins.append(b.copy())
    mb.poly([p + UP * h for p in ins], WALK)
    for i in range(n):
        j = (i + 1) % n
        if i in curb:
            mb.poly([P[i], P[j], P[j] + UP * (h - .02), P[i] + UP * (h - .02)], PLASTER, c=(.45, .44, .42))
            mb.poly([P[i] + UP * (h - .02), P[j] + UP * (h - .02), ins[j] + UP * h, ins[i] + UP * h], PLASTER, c=CURB)


ASPHALT = material('asphalt', 'asphalt_a.jpg', normal='asphalt_n.jpg', orm='asphalt_o.jpg', tile=6.0)
WALK = material('sidewalk', 'sidewalk_a.jpg', normal='sidewalk_n.jpg', orm='sidewalk_o.jpg', tile=3.0)


def ground():
    rd = MB('G_road', PALM)
    N = 12
    for i in range(N):
        for j in range(N):
            x, y, q = -60 + i * 10, -60 + j * 10, 10
            rd.poly([(x, y, 0), (x + q, y, 0), (x + q, y + q, 0), (x, y + q, 0)], ASPHALT)
    for s in (1, -1):                                                 # closed streets beyond the barriers
        ys = sorted((60 * s, 118 * s))
        rd.poly([(-6, ys[0], 0), (6, ys[0], 0), (6, ys[1], 0), (-6, ys[1], 0)], ASPHALT)
    wk = MB('G_walk', PALM)
    west = arc(-31, -31, 5, 180, 270) + arc(-7, -33, 3, -90, 0) + arc(-7, 33, 3, 0, 90) + arc(-31, 31, 5, 90, 180)
    pavement(wk, west, set(range(len(west))))
    east = [(-x, y) for x, y in reversed(west)]
    pavement(wk, east, set(range(len(east))))
    d = 39 + 9 * math.cos(math.radians(45))
    for q in range(4):                                                # outer pavement, one quadrant half at a time
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][q]
        rot = lambda p: (p[0] * c - p[1] * s, p[0] * s + p[1] * c)
        inner = [(d, -d)] + arc(39, -39, 9, -45, -90, 3)[1:]
        # south edge, right half then left half, rotated into place
        if q in (0, 2):
            r_half = [(6, -60), (60, -60)] + inner + [(6, -48)]
            l_half = [(-60, -60), (-6, -60), (-6, -48)] + [(-x, y) for x, y in reversed(inner)]
            k = len(inner)
            pavement(wk, [rot(p) for p in r_half], set(range(2, 2 + k)) | {len(r_half) - 1})
            pavement(wk, [rot(p) for p in l_half], {1} | set(range(2, 2 + k)))
        else:
            full = [(-60, -60), (60, -60)] + inner + [(-x, y) for x, y in reversed(inner)]
            k = len(inner)
            pavement(wk, [rot(p) for p in full], set(range(2, 1 + 2 * k)))
    # the diner lot and the yard are surfaced with asphalt on top of the pavement
    lot = MB('G_lot', PALM)
    for (x0, y0, x1, y1) in ((-31.2, -19.3, -6.7, -8.2), (6.7, -15.8, 31.2, -9.2), (6.7, -31.2, 12.9, -15.8), (6.7, -9.2, 14.9, 6.0)):
        lot.poly([(x0, y0, .16), (x1, y0, .16), (x1, y1, .16), (x0, y1, .16)], ASPHALT, c=(.86, .86, .88))
    mk = MB('G_paint', PALM)
    Y = (1, .72, .22)

    def line(x0, y0, x1, y1, z=.012, c=(1, 1, 1)):
        mk.poly([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], PAINT, c=c)
    for s in (1, -1):
        for o in (-.16, .10):
            r = 42 + o
            a, b = sorted((r * s, (r + .1) * s))
            for (p, q) in ((-35, -9.5), (9.5, 35)):
                line(p, a, q, b, c=Y)
            line(a, -35, b, 35, c=Y)
            for sy in (1, -1):
                A = arc(0, 0, 7 + o, 0, 90, 7)
                B = arc(0, 0, 7.1 + o, 0, 90, 7)
                for i in range(7):
                    q = [A[i], B[i], B[i + 1], A[i + 1]]
                    q = [((35 + x) * s, (35 + y) * sy, .012) for x, y in q]
                    mk.poly(q, PAINT, c=Y, out=(0, 0, -50))
        for i in range(-5, 6):                                        # parking bays
            p = i * 6.2
            for (r0, r1) in ((36.1, 38.3), (45.7, 47.9)):
                a, b = sorted((r0 * s, r1 * s))
                line(a, p - .05, b, p + .05)
                if abs(p) > 11:
                    line(p - .05, a, p + .05, b)
        for cx in (-7.6, 7.6):                                        # zebra crossings over the ring road
            for i in range(11):
                y = 36.6 + i * 1.03
                a, b = sorted((y * s, (y + .55) * s))
                line(cx - 1.4, a, cx + 1.4, b)
        a, b = sorted((34.4 * s, 34.8 * s))
        line(*((-3.8, a, -.2, b) if s > 0 else (.2, a, 3.8, b)))
    for i in range(-10, 11):
        if abs(i * 3.2) < 32:
            line(-.06, i * 3.2 - .8, .06, i * 3.2 + .8, c=Y)
    for i in range(7):                                                # diner parking stalls
        x = -30 + i * 2.9
        line(x - .05, -13.6, x + .05, -8.6, .17)
    for (x, y) in ((-40, 12), (-44, -20), (40, -14), (44, 22), (12, 40), (-20, -44), (24, -40), (1.6, 14), (-1.8, -18)):
        mk.cyl((x, y, .004), (x, y, .016), .34, 'iron', seg=14)
    for (x, y) in ((-36.6, 6), (36.6, 0), (47.4, -25), (-47.4, 28), (20, 36.6), (-22, -36.6)):
        mk.box((x - .3, y - .3, 0), (x + .3, y + .3, .014), 'black', 'xXyYz')
    return [rd, wk, lot, mk]


def skyline():
    mb = MB('Skyline', PALM)
    for i in range(54):
        a = 2 * math.pi * (i + R.uniform(-.3, .3)) / 54
        r, w, d, h = R.uniform(100, 250), R.uniform(16, 34), R.uniform(16, 34), R.uniform(22, 60) + (45 if R.uniform() < .22 else 0)
        x, y = r * math.cos(a), r * math.sin(a)
        if abs(x) < 26 and abs(y) < 140:
            x += 40 * (1 if x > 0 else -1)
        t = R.uniform(.55, 1.0)
        c = (t, t * R.uniform(.92, 1), t * R.uniform(.88, 1.04))
        for k, (f, W) in sides(mb, x - w / 2, y - d / 2, x + w / 2, y + d / 2).items():
            u0, v0, nu, nv = int(R.integers(0, 8)) / 8, int(R.integers(0, 8)) / 8, round(W / 3.2) / 8, round(h / 3.5) / 8
            f.quad(0, 0, W, h, 0, OFFICE, [(u0, v0), (u0 + nu, v0), (u0 + nu, v0 + nv), (u0, v0 + nv)], c)
        mb.poly([(x - w / 2, y - d / 2, h), (x + w / 2, y - d / 2, h), (x + w / 2, y + d / 2, h), (x - w / 2, y + d / 2, h)], ROOF)
    return mb


# ------------------------------------------------------------------ build
gnd = [m.build(color=True) for m in ground()]
objs = []
for fn in (hotel, pawn, diner, tower, garage, warehouse):
    mb = fn()
    objs.append(mb.build(extras={'col': COL[mb.name], 'kind': 'building'}))
for mb in fronts():
    objs.append(mb.build(extras={'col': COL[mb.name], 'kind': 'front'}))
objs.append(skyline().build(extras={'kind': 'skyline'}))

# prop spots: (prop, x, y, degrees)
SP = []
for s in (1, -1):
    for p in (-30, -15, 14, 29):
        SP += [('lamp', p, 48.7 * s, 90 * -s), ('lamp', 48.7 * s, p, 180 if s > 0 else 0)]
        SP += [('tree' if p != 14 else 'tree2', p + 7.4, 49.4 * s, p * 11), ('tree2' if p != 14 else 'tree', 49.4 * s, p - 6.8, p * 7)]
    for p in (-22, 22):
        SP += [('lamp', p, 35.3 * s, 90 * s), ('lamp', 35.3 * s, p, 0 if s > 0 else 180)]
SP += [('lamp', 4.6, -24, 180), ('lamp', -4.6, -10, 0), ('lamp', 4.6, 4, 180), ('lamp', -4.6, 18, 0)]
SP += [('tree', -9.2, 5.2, 20), ('tree2', -9.2, -5.6, 100), ('bench', -9.3, 0, 90), ('planter', -7.6, 7.2, 0), ('planter', -7.6, -7.4, 0)]
SP += [('hydrant', -35.2, -12, 0), ('hydrant', 35.2, 14, 0), ('hydrant', 18, -48.8, 0), ('hydrant', -5.2, 27, 0)]
SP += [('bin', -5.2, 9.2, 0), ('bin', 5.3, -7, 0), ('bin', -35, 24, 0), ('bin', 35, -20, 0), ('bin', -24, 35, 0), ('bin', 26, -35, 0), ('bin', -12.2, -18.6, 0)]
SP += [('dumpster', -20, 8.5, 0), ('dumpster', -28, 10.5, 180), ('dumpster', 24, 9.0, 180), ('dumpster', -27.2, -22, 90), ('dumpster', 14.2, -8.0, 90)]
SP += [('mailbox', -6.0, 10.4, 90), ('newsbox', 5.2, 9.0, 180), ('newsbox', -35.1, -3, 0), ('payphone', -5.4, -31.6, 90), ('busstop', 27, 49.6, 180), ('busstop', -26, -49.6, 0)]
SP += [('container', 27.4, -11.2, 90), ('container', 19.2, -13.6, 90), ('container2', 9.7, -27.6, 0)]
SP += [('crate', 13.6, -11.0, 8), ('crate', 14.5, -11.2, 0), ('crate', 14.0, -11.1, 20, .95), ('crate', 23.4, -14.6, 5), ('crate', 9.4, -20.4, 12), ('crate', 10.4, -20.6, 0), ('crate', 8.6, -14.4, 0), ('crate', 22.6, -10.2, 6)]
SP += [('pallet', 11.2, -16.8, 10), ('pallet', 11.2, -16.8, 4, .14), ('barrel', 17.4, -9.8, 0), ('barrel', 18.1, -9.9, 0), ('barrel', 12.4, -24, 0), ('barrel', 7.4, -25.2, 0), ('cardbox', -22, 10.8, 30), ('cardbox', -21.2, 10.6, 5), ('cardbox', 26.5, 6.8, 12)]
for x in (-4, -1.3, 1.3, 4):
    SP += [('barrier', x, 53.2, 0), ('barrier', x, -53.2, 0)]
SP += [('cone', x, y, 0) for x, y in ((-5, 51.5), (5, 51.4), (-5, -51.5), (5, -51.4), (12.6, 3.4), (12.9, -6.2))]
for y in (-29.6, -26.6, -23.6, -18.0):
    SP.append(('fence', 6.75, y, 90))
SP += [('fence', 8.3, -31.3, 0), ('fence', 11.3, -31.3, 0)]
SP += [('acunit', -13.4, 7.9, 0), ('acunit', 30, 6.35, 0), ('bollard', -6.9, 20.4, 0), ('bollard', -6.9, 22.6, 0), ('bollard', 7.3, 18, 0), ('bollard', 7.3, 24, 0)]
SP += [('meter', x, 35.5, 0) for x in (-28, -15, 12, 25)] + [('meter', x, -35.5, 180) for x in (-28, -15, 14, 28)] + [('meter', -35.5, y, 90) for y in (-26, -6, 14)] + [('meter', 35.5, y, -90) for y in (-28, -8, 6)]
SP += [('tvsat', -20, 14, 0, 24.3), ('bench', 51.9, 4, 90), ('bench', -51.9, -8, -90), ('bench', 12, 51.9, 180)]
for i, t in enumerate(SP):
    x, y = t[1], t[2]
    z = t[4] if len(t) > 4 else None
    on_road = max(abs(x), abs(y)) < 48 and (max(abs(x), abs(y)) > 36 or abs(x) < 4)
    gz = 0 if on_road or (abs(x) < 6 and abs(y) > 48) else .15
    empty('spot_%s_%d' % (t[0], i), (x, y, gz + (z or 0)), {'prop': t[0]}, math.radians(t[3]))

# gameplay markers: name -> (x, y, facing degrees, 0 = north, clockwise)
MK = {'spawn': (-9, -33.4, 0), 'mags': (-17.2, -18.3, 20), 'car': (10.6, -3.2, 270), 'vin': (-5.4, 21.5, 90), 'vincar': (-2.6, 26.4, 0), 'range': (9.4, -12.4, 90),
      'pawn': (-10.8, -2.2, 90), 'dealer': (-14.0, 9.4, 90), 'stash': (8.6, -22.4, 0), 'mural': (-17.0, -10.2, 0), 'payphone': (-4.9, -31.6, 270), 'crash': (-34.0, 34.0, 0),
      'cache': (12.1, -29.8, 180), 'rourke': (-8.4, -12.4, 270), 'counter': (-18.6, -18.4, 0)}
for k, (x, y, a) in MK.items():
    empty('mark_' + k, (x, y, .15 if abs(x) > 4 else 0), {'mark': k, 'face': a})
for i, (x, y, h) in enumerate(((17.4, -9.8, 1.06), (14.0, -11.1, 2.06), (16.8, -12.9, 2.76), (24.8, -11.2, 2.76), (22.6, -10.2, 1.11))):  # bottles on barrels, crates and containers
    empty('mark_target%d' % i, (x, y, h), {'mark': 'target%d' % i, 'face': 270})

# ------------------------------------------------------------------ bake ground shading (Cycles ambient occlusion) into a second UV set
bpy.context.view_layer.update()
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.world = bpy.data.worlds.new('w')
sc.world.light_settings.distance = 7.0
img = bpy.data.images.new('ground_ao', 1024, 1024)
img.colorspace_settings.name = 'Non-Color'
img.generated_color = (1, 1, 1, 1)
mats = {ASPHALT, WALK, PLASTER, PALM, PAINT}
tmp = []
for m in mats:
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = img
    m.node_tree.nodes.active = t
    t.select = True
    tmp.append((m, t))
for o in gnd:
    uv = o.data.uv_layers.new(name='AO')
    v = np.zeros(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', v)
    li = np.zeros(len(o.data.loops), np.int32)
    o.data.loops.foreach_get('vertex_index', li)
    v = v.reshape(-1, 3)[li]
    uv.data.foreach_set('uv', np.clip((v[:, :2] + 60) / 120, 0, 1).ravel())
for o in (gnd[0], gnd[1], gnd[2]):                                      # lots last: they cover the pavement below them
    for q in bpy.data.objects:
        q.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.data.uv_layers.active = o.data.uv_layers['AO']
    bpy.ops.object.bake(type='AO', margin=2, use_clear=False, uv_layer='AO')
    o.data.uv_layers.active = o.data.uv_layers['UVMap']
a = np.array(img.pixels[:], np.float32).reshape(1024, 1024, 4)[..., 0]
b = sum(np.roll(np.roll(a, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
save_tex('ground_ao', np.clip(b, 0, 1) ** 1.1, data=True, q=90)
for m, t in tmp:
    m.node_tree.nodes.remove(t)
bpy.data.images.remove(img)
for m in (ASPHALT, WALK):
    nt = m.node_tree
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn, t, u = nt.nodes.new('ShaderNodeGroup'), nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeUVMap')
    gn.node_tree, t.image, u.uv_map = g, load_tex('ground_ao.jpg', True), 'AO'
    nt.links.new(u.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], gn.inputs[0])
for o in (gnd[3],):
    o.data.uv_layers.remove(o.data.uv_layers['AO'])
sc.render.engine = 'BLENDER_EEVEE'
export('city')
