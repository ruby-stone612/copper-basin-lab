"""BLOCK 9: street furniture, trees, yard clutter and pickups. One mesh per prop, origin at its base, laid out on a grid in the .blend."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
PALM = palette_material()
SIDING = material('siding', 'siding_a.jpg', normal='siding_n.jpg', orm='siding_o.jpg', tile=2.3)
LEAVES = material('leaves', 'leaves_a.png', rough=.75, alpha=True, double=True)
FENCE = material('fence', 'fence_a.png', rough=.5, metal=.5, alpha=True, double=True)
OUT = []


def col(x0, y0, z0, x1, y1, z1, surf='metal'):
    """Collision box given in Blender axes, stored in glTF axes."""
    return [x0, z0, -y1, x1, z1, -y0, surf]


def prop(name, *cols, **ex):
    def deco(fn):
        mb = MB('P_' + name, PALM)
        mb.centre = None
        fn(mb)
        OUT.append((name, mb, list(cols), ex))
        return fn
    return deco


def cards(m, C, rad, n, r, size, tint=(1, 1, 1)):
    """Leaf cards spread over an ellipsoid shell; shading normals later point away from its centre."""
    C, rad = Vector(C), Vector(rad)
    m.centre = C
    for i in range(n):
        y, th = 1 - 2 * (i + .5) / n, i * 2.39996
        q = math.sqrt(max(0, 1 - y * y))
        d = Vector((math.cos(th) * q, math.sin(th) * q, y))
        rr = r.uniform(.55, 1.0)
        c = C + Vector((d.x * rad.x, d.y * rad.y, d.z * rad.z)) * rr
        nrm = (d + Vector(r.uniform(-.7, .7, 3))).normalized()
        a = nrm.orthogonal().normalized()
        b = nrm.cross(a)
        t = r.uniform(0, 6.28)
        a, b = a * math.cos(t) + b * math.sin(t), b * math.cos(t) - a * math.sin(t)
        s = size * r.uniform(.8, 1.2)
        k = (.50 + .50 * max(0, min(1, (c.z - C.z + rad.z) / (2 * rad.z)))) * (.72 + .28 * rr) * r.uniform(.88, 1.1)
        m.poly([c - a * s - b * s, c + a * s - b * s, c + a * s + b * s, c - a * s + b * s], LEAVES, [(0, 0), (1, 0), (1, 1), (0, 1)], tuple(min(1, k * q) for q in tint))


def tree(m, H, spread, n, seed, lean, tint):
    r = rng(seed)
    m.box((-.72, -.72, 0), (.72, .72, .02), 'soil', 'z')
    for a, b in (((-.8, -.8, 0), (.8, -.72, .04)), ((-.8, .72, 0), (.8, .8, .04)), ((-.8, -.72, 0), (-.72, .72, .04)), ((.72, -.72, 0), (.8, .72, .04))):
        m.box(a, b, 'iron', 'z')
    m.tube([(0, 0, 0), (.02, 0, .35), (lean * .4, .03, H * .30), (lean, -.02, H * .55), (lean * 1.3, .05, H * .80)], [.17, .12, .10, .075, .03], 'bark', seg=7, caps=False)
    C = (lean, 0, H * .69)
    for i in range(5):
        a = i * 2.4 + r.uniform(-.3, .3)
        z = H * (.36 + .06 * i)
        p = Vector((lean * (.5 + .1 * i), 0, z))
        e = Vector((C[0] + math.cos(a) * spread * .75, math.sin(a) * spread * .75, z + H * r.uniform(.14, .22)))
        m.tube([p, (p + e) / 2 + Vector((0, 0, .12)), e], [.05, .035, .012], 'bark', seg=4, caps=False)
    cards(m, C, (spread, spread, H * .30), n, r, spread * .60, tint)


@prop('lamp', col(-.12, -.12, 0, .12, .12, 6.3), light=[1.55, 6.38, 0.0])
def _(m):
    m.lathe([(.20, 0), (.20, .08), (.14, .14), (.13, .55), (.082, .66)], 'iron', seg=8)
    m.tube([(0, 0, .64), (0, 0, 5.85), (.12, 0, 6.22), (.45, 0, 6.42), (1.25, 0, 6.5)], [.080, .052, .048, .044, .040], 'iron', seg=6)
    m.cbox((1.12, -.15, 6.43), (1.98, .15, 6.56), 'darkgrey', .04)
    m.box((1.22, -.11, 6.405), (1.90, .11, 6.43), 'lamp', 'Z')
    m.box((-.05, -.115, .22), (.05, -.10, .46), 'darkgrey', 'Y')


@prop('tree', col(-.16, -.16, 0, .16, .16, 3.0, 'wood'))
def _(m):
    tree(m, 6.4, 1.9, 38, 21, .12, (1, 1, .95))


@prop('tree2', col(-.15, -.15, 0, .15, .15, 3.4, 'wood'))
def _(m):
    tree(m, 7.6, 1.45, 36, 22, -.10, (.86, .95, .80))


@prop('bench', col(-.85, -.34, 0, .85, .30, .88, 'wood'))
def _(m):
    for x in (-.68, .68):
        m.tube([(x, .26, 0), (x, .23, .43), (x, -.20, .43)], .022, 'iron', seg=4)
        m.tube([(x, -.28, 0), (x, -.18, .42), (x, -.31, .88)], .022, 'iron', seg=4)
        m.box((x - .02, -.24, .63), (x + .02, .25, .655), 'iron')
    for i in range(4):
        y = -.18 + i * .118
        m.box((-.85, y, .44), (.85, y + .092, .475), 'wood', c=.9 + .05 * (i % 3))
    for i in range(3):
        y, z = -.225 - .034 * i, .55 + i * .115
        m.box((-.85, y - .03, z), (.85, y, z + .092), 'wood', c=.95 - .06 * i)


@prop('busstop', col(-1.7, -.68, 0, 1.7, -.56, 2.4, 'glass'), col(1.53, -.6, 0, 1.74, .52, 2.3, 'glass'), col(-1.3, -.52, 0, 1.2, -.12, .5), col(-2.15, .45, 0, -2.05, .55, 2.7))
def _(m):
    for x in (-1.65, 1.65):
        for y in (-.62, .55):
            m.box((x - .04, y - .04, 0), (x + .04, y + .04, 2.36), 'darkgrey', 'zZ')
    m.cbox((-1.85, -.82, 2.36), (1.85, .86, 2.48), 'darkgrey', .03)
    m.box((-1.75, -.7, 2.34), (1.75, .75, 2.36), 'white', 'Z')
    m.box((-1.2, -.05, 2.31), (1.2, .05, 2.34), 'lamp', 'Z')
    for z in (.30, 1.25, 2.20):
        m.box((-1.61, -.64, z), (1.61, -.61, z + .04), 'steel')
    for i in range(5):
        x = -1.62 + i * .8
        m.box((x - .015, -.64, .3), (x + .015, -.61, 2.24), 'steel', 'zZ')
    m.cbox((1.56, -.58, .32), (1.72, .50, 2.22), 'darkgrey', .02)          # poster light box, inner and outer face
    for (x, s) in ((1.555, -1), (1.725, 1)):
        def P(y0, z0, y1, z1, sw, e=0):
            X = x + s * e
            m.poly([(X, y0, z0), (X, y1, z0), (X, y1, z1), (X, y0, z1)], sw, out=(1.64, 0, 1.2))
        P(-.50, .42, .42, 2.12, 'teal')
        P(-.50, .42, .42, .95, 'navy', .002)
        P(-.36, 1.05, .28, 1.12, 'neonblue', .003)
        P(-.36, 1.62, .10, 1.92, 'cream', .003)
        P(-.36, 1.30, .28, 1.50, 'orange', .003)
    m.box((-1.3, -.50, .43), (1.2, -.14, .48), 'steel')
    for x in (-1.1, 1.0):
        m.box((x - .03, -.36, 0), (x + .03, -.30, .43), 'darkgrey', 'zZ')
    m.cyl((-2.1, .5, 0), (-2.1, .5, 2.75), .035, 'steel', seg=6)
    m.box((-2.34, .47, 2.15), (-1.86, .53, 2.72), 'blue')
    for y in (.465, .535):
        m.box((-2.28, min(y, .5), 2.42), (-1.92, max(y, .5), 2.62), 'white')


@prop('payphone', col(-.45, -.30, 0, .45, .26, 2.12))
def _(m):
    m.box((-.07, .08, 0), (.07, .22, 1.96), 'steel', 'zZ')
    m.cbox((-.45, -.32, 1.95), (.45, .27, 2.16), 'navy', .03)
    m.box((-.40, -.335, 1.99), (.40, -.32, 2.11), 'lamp', 'Y')
    for i, x in enumerate((-.28, -.15, -.02, .11, .24)):
        m.box((x - .035, -.34, 2.02), (x + .035, -.335, 2.08), 'navy', 'Y')
    for x in (-.44, .40):
        m.box((x, -.28, .85), (x + .04, .24, 1.95), 'steel')
    m.box((-.40, .18, .85), (.40, .22, 1.95), 'darkgrey')
    m.cbox((-.16, -.02, 1.05), (.16, .18, 1.62), 'black', .02)
    m.box((.0, -.035, 1.28), (.11, -.02, 1.42), 'steel', 'Y')
    m.box((-.13, -.035, 1.08), (.13, -.02, 1.19), 'chrome', 'Y')
    m.tube([(-.10, -.05, 1.57), (-.10, -.09, 1.50), (-.10, -.09, 1.38), (-.10, -.05, 1.31)], .024, 'rubber', seg=5)
    m.tube([(-.10, -.05, 1.31), (-.17, -.10, 1.05), (-.02, -.08, .98), (.02, -.02, 1.10)], .010, 'steel', seg=4)


@prop('planter', col(-.62, -.62, 0, .62, .62, .64, 'concrete'))
def _(m):
    m.cbox((-.62, -.62, 0), (.62, .62, .62), 'concrete', .04, c=.92)
    m.box((-.50, -.50, .61), (.50, .50, .635), 'soil', 'z')
    cards(m, (0, 0, .98), (.40, .40, .30), 12, rng(31), .36, (.95, 1, .9))


@prop('hydrant', col(-.16, -.16, 0, .16, .16, .76))
def _(m):
    m.lathe([(.16, 0), (.16, .05), (.11, .07), (.11, .43), (.145, .45), (.145, .49), (.11, .51), (.095, .62), (.04, .71), (0, .73)], 'red', seg=9)
    m.cyl((-.20, 0, .36), (.20, 0, .36), .052, 'steel', seg=7)
    m.cyl((0, -.21, .32), (0, 0, .32), .068, 'steel', seg=7)


@prop('bin', col(-.28, -.28, 0, .28, .28, .96), loose=1)
def _(m):
    m.lathe([(.24, 0), (.27, .76), (.30, .79), (.30, .84), (.22, .95), (.13, .97)], 'green', seg=10)
    m.lathe([(.13, .968), (0, .93)], 'black', seg=10)
    m.lathe([(.262, .40), (.266, .50)], 'white', seg=10)


@prop('dumpster', col(-1.0, -.62, 0, 1.0, .62, 1.36))
def _(m):
    m.cbox((-.95, -.52, .16), (.95, .54, 1.18), 'green', .03, taper=(1.04, 1.10))
    for x in (-.72, -.24, .24, .72):
        m.box((x - .035, -.60, .22), (x + .035, -.50, 1.12), 'green', 'Yz', c=.85)
    m.box((-1.02, -.64, 1.10), (1.02, .64, 1.20), 'green', 'z', c=.8)
    for x in (-.51, .51):
        m.cbox((x - .49, -.62, 1.20), (x + .49, .60, 1.27), 'rubber', .02, xf=Matrix.Translation((0, .6, 1.2)) @ Matrix.Rotation(-.07, 4, 'X') @ Matrix.Translation((0, -.6, -1.2)))
    for x in (-1.0, 1.0):
        m.box((x - .06, -.10, .62), (x + .06, .10, .84), 'iron')
    for x in (-.78, .78):
        for y in (-.38, .40):
            m.cyl((x - .03, y, .09), (x + .03, y, .09), .09, 'rubber', seg=8)


@prop('mailbox', col(-.28, -.26, 0, .28, .26, 1.28))
def _(m):
    ring = [(-.24, .26), (.24, .26), (.24, 1.0)] + [(.24 * math.cos(a), 1.0 + .24 * math.sin(a)) for a in [math.pi * k / 6 for k in range(1, 6)]] + [(-.24, 1.0)]
    m.grid([[(x, y, z) for y, z in ring] for x in (-.27, .27)], 'blue', sm=False, cap0=True, cap1=True)
    m.box((-.20, -.255, .92), (.20, -.24, 1.02), 'darkgrey', 'Y')
    m.box((-.20, -.25, .55), (.20, -.24, .74), 'white', 'Y')
    for x in (-.22, .22):
        for y in (-.19, .19):
            m.box((x - .03, y - .03, 0), (x + .03, y + .03, .27), 'navy', 'zZ')


@prop('newsbox', col(-.25, -.23, 0, .25, .23, 1.12))
def _(m):
    m.cbox((-.24, -.22, .34), (.24, .22, 1.10), 'yellow', .02)
    m.box((-.19, -.232, .66), (.19, -.22, 1.02), 'glass', 'Y')
    m.box((-.13, -.236, .70), (.13, -.232, .94), 'cream', 'Y')
    m.box((-.11, -.239, .86), (.11, -.236, .92), 'black', 'Y')
    m.box((-.19, -.235, .44), (.19, -.22, .56), 'white', 'Y')
    m.box((-.06, -.08, 0), (.06, .08, .35), 'darkgrey', 'zZ')
    m.box((-.22, -.20, 0), (.22, .20, .03), 'darkgrey', 'z')


def container(m, tint, frame, k):
    x, y, h = 1.19, 3.0, 2.56
    m.poly([(-x, y, .12), (-x, -y, .12), (-x, -y, h - .06), (-x, y, h - .06)], SIDING, None, tint)
    m.poly([(x, -y, .12), (x, y, .12), (x, y, h - .06), (x, -y, h - .06)], SIDING, None, tint)
    m.poly([(-x, -y, .12), (x, -y, .12), (x, -y, h - .06), (-x, -y, h - .06)], SIDING, None, tint)
    m.poly([(x, y, .12), (-x, y, .12), (-x, y, h - .06), (x, y, h - .06)], frame, c=k)
    m.poly([(-x, -y, h - .03), (x, -y, h - .03), (x, y, h - .03), (-x, y, h - .03)], frame, c=k * .8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((sx * 1.15 - .07, sy * 2.96 - .07, 0), (sx * 1.15 + .07, sy * 2.96 + .07, h + .03), frame, 'z', c=k * .9)
        for z0, z1 in ((0, .15), (h - .11, h)):
            m.box((sx * 1.18 - .04, -2.9, z0), (sx * 1.18 + .04, 2.9, z1), frame, 'yYz', c=k * .9)
    for sy in (-1, 1):
        for z0, z1 in ((0, .15), (h - .11, h)):
            m.box((-1.1, sy * 3.0 - .04, z0), (1.1, sy * 3.0 + .04, z1), frame, 'xXz', c=k * .9)
    for px in (-.85, -.35, .35, .85):
        m.cyl((px, 3.05, .12), (px, 3.05, h - .1), .02, 'steel', seg=5, caps=False)
        m.box((px - .02, 3.05, 1.0), (px + .24, 3.09, 1.05), 'steel')
    m.box((-.03, 3.0, .15), (.03, 3.03, h - .1), 'black', 'zZ')
    m.poly([(1.02, 3.006, 1.75), (.45, 3.006, 1.75), (.45, 3.006, 1.90), (1.02, 3.006, 1.90)], 'white')
    m.poly([(1.02, 3.006, 1.58), (.60, 3.006, 1.58), (.60, 3.006, 1.68), (1.02, 3.006, 1.68)], 'white')


@prop('container', col(-1.23, -3.05, 0, 1.23, 3.05, 2.6))
def _(m):
    container(m, (.72, .30, .20), 'rust', .95)


@prop('container2', col(-1.23, -3.05, 0, 1.23, 3.05, 2.6))
def _(m):
    container(m, (.26, .48, .56), 'teal', .95)


@prop('crate', col(-.47, -.47, 0, .47, .47, .95, 'wood'))
def _(m):
    m.box((-.43, -.43, .02), (.43, .43, .91), 'wood', 'z', c=.80)
    for x in (-1, 1):
        for y in (-1, 1):
            m.box((x * .42 - .05, y * .42 - .05, 0), (x * .42 + .05, y * .42 + .05, .95), 'wood', 'z')
    for s in (-1, 1):
        for z in (.0, .85):
            m.box((-.37, s * .435 - .032, z), (.37, s * .435 + .032, z + .10), 'wood', 'xXz', c=.95)
            m.box((s * .435 - .032, -.37, z), (s * .435 + .032, .37, z + .10), 'wood', 'yYz', c=.95)
    for i in range(4):                                                 # diagonal braces
        a = math.pi / 2 * i
        X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((math.sin(a), -math.cos(a), 0))
        o = Y * .445
        m.poly([o - X * .37 + UP * .10, o - X * .26 + UP * .10, o + X * .37 + UP * .85, o + X * .26 + UP * .85], 'wood', c=.92, out=(0, 0, .5))


@prop('pallet', col(-.60, -.50, 0, .60, .50, .14, 'wood'))
def _(m):
    for y in (-.45, 0, .45):
        m.box((-.60, y - .05, .02), (.60, y + .05, .12), 'wood', 'z', c=.75)
    for i in range(6):
        x = -.60 + i * .22
        m.box((x, -.50, .12), (x + .10, .50, .14), 'wood', 'z', c=.9 + .05 * (i % 2))


@prop('barrel', col(-.30, -.30, 0, .30, .30, .9))
def _(m):
    m.lathe([(.29, 0), (.29, .29), (.308, .31), (.29, .33), (.29, .60), (.308, .62), (.29, .64), (.295, .90)], 'blue', seg=11)
    m.lathe([(.295, .90), (.27, .90), (.27, .87), (0, .87)], 'steel', seg=11, crease=True)
    m.cyl((.14, .06, .87), (.14, .06, .90), .04, 'iron', seg=6)


@prop('cardbox', col(-.32, -.24, 0, .32, .24, .44, 'wood'), loose=1)
def _(m):
    m.box((-.30, -.22, 0), (.30, .22, .40), 'cardboard', 'zZ')
    m.poly([(-.30, -.22, .30), (.30, -.22, .30), (.30, .22, .30), (-.30, .22, .30)], 'cardboard', c=.45)
    for s in (-1, 1):
        m.poly([(-.30, s * .22, .40), (.30, s * .22, .40), (.30, s * .36, .50), (-.30, s * .36, .50)], 'cardboard', out=(0, 0, 0))
        m.poly([(-.30, s * .218, .40), (.30, s * .218, .40), (.30, s * .358, .50), (-.30, s * .358, .50)], 'cardboard', c=.7, out=(0, s * 2, 2))
    for y in (-.219, .219):
        m.poly([(-.30, y, .30), (.30, y, .30), (.30, y, .40), (-.30, y, .40)], 'cardboard', c=.6, out=(0, y * 9, .35))
    m.poly([(-.18, -.222, .1), (.12, -.222, .1), (.12, -.222, .24), (-.18, -.222, .24)], 'white', c=.9)


@prop('barrier', col(-1.32, -.28, 0, 1.32, .28, 1.12, 'wood'))
def _(m):
    for x in (-1.05, 1.05):
        for y in (-.28, .28):
            m.tube([(x, y, 0), (x, 0, 1.10)], .028, 'grey', seg=4)
        m.box((x - .015, -.18, .34), (x + .015, .18, .38), 'grey')
    for z in (.52, .86):
        for i in range(6):
            a = -1.32 + i * .44
            m.box((a, -.055, z), (a + .44, -.02, z + .20), 'orange' if i % 2 else 'white', '' if i in (0, 5) else 'xX')
    for x in (-1.05, 1.05):
        m.lathe([(.05, 1.08), (.07, 1.12), (.07, 1.20), (.04, 1.25), (0, 1.26)], 'amber', seg=7, o=(x, 0, 0))


@prop('cone', loose=1)
def _(m):
    m.box((-.19, -.19, 0), (.19, .19, .03), 'orange', 'z', c=.7)
    m.lathe([(.135, .03), (.105, .22)], 'orange', seg=9)
    m.lathe([(.105, .22), (.075, .38)], 'white', seg=9)
    m.lathe([(.075, .38), (.035, .60), (.03, .62), (0, .60)], 'orange', seg=9)


@prop('fence', col(-1.5, -.04, 0, 1.5, .04, 2.15, 'fence'))
def _(m):
    t = .24
    m.poly([(-1.5, 0, .06), (1.5, 0, .06), (1.5, 0, 2.08), (-1.5, 0, 2.08)], FENCE, [(0, 0), (3 / t, 0), (3 / t, 2.02 / t), (0, 2.02 / t)])
    for x in (-1.5, 0, 1.5):
        m.cyl((x, 0, 0), (x, 0, 2.18), .032, 'steel', seg=5, c=.8)
    m.cyl((-1.5, 0, 2.10), (1.5, 0, 2.10), .022, 'steel', seg=5, caps=False, c=.8)


@prop('acunit', col(-.58, -.30, 0, .58, .30, 1.0))
def _(m):
    m.cbox((-.56, -.28, .08), (.56, .28, .98), 'grey', .03, c=1)
    m.poly([(-.46, -.285, .18), (.30, -.285, .18), (.30, -.285, .90), (-.46, -.285, .90)], 'black')
    m.cyl((-.08, -.30, .54), (-.08, -.285, .54), .30, 'darkgrey', seg=12)
    for i in range(5):
        m.box((-.46, -.31, .24 + i * .14), (.30, -.30, .26 + i * .14), 'grey', 'xXY')
    m.box((-.5, -.2, 0), (-.42, .2, .09), 'iron', 'zZ')
    m.box((.42, -.2, 0), (.5, .2, .09), 'iron', 'zZ')


@prop('bollard', col(-.09, -.09, 0, .09, .09, .92))
def _(m):
    m.lathe([(.085, 0), (.085, .60)], 'darkgrey', seg=9)
    m.lathe([(.086, .60), (.086, .76)], 'yellow', seg=9)
    m.lathe([(.085, .76), (.085, .84), (.05, .91), (0, .92)], 'darkgrey', seg=9)


@prop('meter', col(-.06, -.06, 0, .06, .06, 1.45))
def _(m):
    m.cyl((0, 0, 0), (0, 0, 1.12), .032, 'steel', seg=6, caps=False)
    m.cbox((-.09, -.07, 1.10), (.09, .07, 1.36), 'grey', .02)
    m.lathe([(.088, 1.35), (.07, 1.42), (0, 1.45)], 'grey', seg=8)
    m.box((-.06, -.075, 1.24), (.06, -.07, 1.33), 'glass', 'Y')
    m.box((-.05, -.075, 1.14), (.05, -.07, 1.19), 'black', 'Y')


@prop('tvsat')
def _(m):
    m.cyl((0, 0, 0), (0, 0, .9), .035, 'iron', seg=5)
    X = Matrix.Translation((0, -.05, .95)) @ Matrix.Rotation(math.radians(52), 4, 'X')
    m.lathe([(0, 0), (.25, .04), (.48, .14)], 'white', seg=12, xf=X, c=.9)
    m.grid([[X @ Vector((math.cos(a) * r, math.sin(a) * r, z)) for a in [2 * math.pi * k / 12 for k in range(12)]] for r, z in ((.48, .14), (.25, .03), (.001, -.01))], 'white', c=.7, flip=False)
    m.tube([X @ Vector((0, -.4, .1)), X @ Vector((0, 0, .55))], .012, 'iron', seg=4)


@prop('stopsign', col(-.05, -.05, 0, .05, .05, 2.7))
def _(m):
    m.cyl((0, 0, 0), (0, 0, 2.72), .032, 'steel', seg=5)
    for r, y, sw in ((.40, -.045, 'white'), (.365, -.047, 'red')):
        P = [(r * math.cos(math.pi * (k + .5) / 4), y, 2.32 + r * math.sin(math.pi * (k + .5) / 4)) for k in range(8)]
        m.poly(P, sw, out=(0, 1, 2.3))
    P = [(.40 * math.cos(math.pi * (k + .5) / 4), -.034, 2.32 + .40 * math.sin(math.pi * (k + .5) / 4)) for k in range(8)]
    m.poly(P, 'grey', out=(0, -1, 2.3))
    w, h, t = .118, .215, .027                                           # letter width, height and stroke
    BARS = {'S': ((0, h - t, w, h), (0, (h - t) / 2, w, (h + t) / 2), (0, 0, w, t), (0, (h + t) / 2, t, h - t), (w - t, t, w, (h - t) / 2)),
            'T': ((0, h - t, w, h), ((w - t) / 2, 0, (w + t) / 2, h - t)),
            'O': ((0, h - t, w, h), (0, 0, w, t), (0, t, t, h - t), (w - t, t, w, h - t)),
            'P': ((0, 0, t, h), (t, h - t, w, h), (t, (h - t) / 2, w, (h + t) / 2), (w - t, (h + t) / 2, w, h - t))}
    for i, ch in enumerate('STOP'):
        X, Z = -.281 + i * .148, 2.32 - h / 2
        for x0, z0, x1, z1 in BARS[ch]:
            m.box((X + x0, -.052, Z + z0), (X + x1, -.050, Z + z1), 'white', 'xXYzZ')


@prop('cart', col(-.80, -.45, 0, .80, .45, 1.15))
def _(m):
    m.cbox((-.75, -.38, .34), (.75, .38, .98), 'steel', .03)
    m.box((-.75, -.392, .48), (.75, -.38, .84), 'red', 'Y')
    m.box((-.58, -.398, .56), (.58, -.392, .76), 'cream', 'Y')
    for i in range(6):
        m.box((-.50 + i * .17, -.402, .60), (-.50 + i * .17 + .11, -.398, .72), 'darkred', 'Y')
    m.cbox((-.82, -.45, .98), (.82, .42, 1.03), 'steel', .01)
    m.cbox((-.60, -.10, 1.03), (.05, .30, 1.18), 'chrome', .02)
    for i, sw in enumerate(('red', 'yellow', 'white')):
        m.cyl((.30 + i * .11, -.20, 1.03), (.30 + i * .11, -.20, 1.17), .032, sw, r1=.018, seg=6)
    for x in (-.42, .42):
        for y in (-.40, .40):
            m.cyl((x, y - .02, .22), (x, y + .02, .22), .22, 'rubber', seg=12)
            m.cyl((x, y - .03, .22), (x, y + .03, .22), .06, 'chrome', seg=6)
    m.tube([(.75, 0, .9), (.98, 0, .95), (.98, 0, 1.0)], .02, 'chrome', seg=5)
    m.cyl((0, .22, .98), (0, .22, 2.52), .022, 'steel', seg=5)
    n = 8
    for k in range(n):                                                 # umbrella
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        p, q, t = (1.25 * math.cos(a), .22 + 1.25 * math.sin(a), 2.12), (1.25 * math.cos(b), .22 + 1.25 * math.sin(b), 2.12), (0, .22, 2.58)
        c = 'red' if k % 2 else 'cream'
        m.poly([p, q, t], c, out=(0, .22, 1.5))
        m.poly([p, q, t], c, c=.55, out=(0, .22, 4))
        m.poly([p, q, (q[0], q[1], 1.98), (p[0], p[1], 1.98)], c, out=(0, .22, 2.1))
        m.poly([p, q, (q[0], q[1], 1.98), (p[0], p[1], 1.98)], c, c=.6, out=(p[0] * 3, .22 + (p[1] - .22) * 3, 2.1))
    m.box((-.3, .20, 2.05), (.3, .24, 2.08), 'lamp')


@prop('trash', col(-.45, -.40, 0, .45, .40, .5, 'soft'))
def _(m):
    r = rng(41)
    for (x, y, s, sw) in ((-.20, .02, .30, 'black'), (.24, .10, .27, 'rubber'), (.08, -.24, .24, 'black')):
        rows = []
        for (q, z) in ((.60, 0), (.98, .22), (1.0, .55), (.72, .95), (.22, 1.22), (.13, 1.34), (.26, 1.46)):
            rows.append([(x + math.cos(a) * s * q * r.uniform(.88, 1.12), y + math.sin(a) * s * q * r.uniform(.88, 1.12), z * s) for a in [2 * math.pi * k / 8 for k in range(8)]])
        m.grid(rows, sw, c=1.0)
    m.box((.32, -.34, 0), (.62, -.12, .22), 'cardboard')


@prop('shrine', col(-.75, -.22, 0, .75, .22, .5, 'soft'))
def _(m):
    r = rng(42)
    m.cbox((-.17, .06, .22), (.17, .10, .66), 'brass', .01)              # framed photo on a crate
    m.poly([(-.14, .055, .25), (.14, .055, .25), (.14, .055, .63), (-.14, .055, .63)], 'cream')
    m.poly([(-.10, .053, .25), (.10, .053, .25), (.07, .053, .42), (-.07, .053, .42)], 'navy')
    m.cyl((0, .053, .50), (0, .050, .50), .062, 'cardboard', seg=9)
    m.poly([(-.066, .049, .50), (.066, .049, .50), (.05, .049, .575), (-.05, .049, .575)], 'black')
    m.box((-.26, .0, 0), (.26, .20, .22), 'wood', 'z', c=.8)
    for i in range(11):                                                # candles
        x, y, h = r.uniform(-.70, .70), r.uniform(-.20, .02), r.uniform(.07, .20)
        if abs(x) < .24:
            y -= .02
        m.cyl((x, y, 0), (x, y, h), .026, ('cream', 'red', 'white')[i % 3], seg=6)
        m.lathe([(.004, h), (.012, h + .018), (.0, h + .055)], 'lamp', seg=5, o=(x, y, 0))
    for (x, y, sw, t) in ((-.52, .10, 'red', .5), (-.36, .14, 'yellow', .2), (.44, .10, 'white', -.4), (.60, .12, 'red', -.7), (.30, .14, 'neonpink', -.2)):
        X = Matrix.Translation((x, y, .02)) @ Matrix.Rotation(t, 4, 'Y') @ Matrix.Rotation(-.35, 4, 'X')
        m.lathe([(.015, 0), (.075, .26)], 'green', seg=6, xf=X)
        for k in range(5):
            a = 2 * math.pi * k / 5
            m.lathe([(0, .24), (.036, .275), (.026, .31), (0, .32)], sw, seg=5, xf=X @ Matrix.Translation((math.cos(a) * .045, math.sin(a) * .045, 0)), c=.9)


@prop('phone', pickup=1)
def _(m):
    m.cbox((-.038, -.078, 0), (.038, .078, .010), 'black', .003)
    m.poly([(-.033, -.070, .0105), (.033, -.070, .0105), (.033, .070, .0105), (-.033, .070, .0105)], 'neonblue')


@prop('mobile')                                                             # held to an ear: long axis from ear to mouth, screen side dark
def _(m):
    m.cbox((-.037, -.076, 0), (.037, .076, .010), 'black', .004)


@prop('handset')                                                            # the payphone's receiver
def _(m):
    m.cbox((-.016, -.086, -.024), (.016, .086, -.004), 'black', .007)
    m.cyl((0, .080, -.020), (0, .080, .010), .028, 'black', r1=.024, seg=9)
    m.cyl((0, -.080, -.020), (0, -.080, .014), .028, 'black', r1=.023, seg=9)


@prop('bag', pickup=1)
def _(m):
    rows = []
    for (x, s) in ((-.33, .55), (-.31, .85), (-.22, 1), (0, 1.03), (.22, 1), (.31, .85), (.33, .55)):
        rows.append([(x, .15 * s * math.copysign(abs(math.cos(a)) ** .7, math.cos(a)), .145 + .145 * s * math.copysign(abs(math.sin(a)) ** .7, math.sin(a))) for a in [2 * math.pi * k / 10 for k in range(10)]])
    m.grid(rows, 'olive', cap0=True, cap1=True)
    for x in (-.13, .13):
        m.grid([[(x - .02, y * 1.02, z * 1.02 + .0) for _, y, z in rows[3]], [(x + .02, y * 1.02, z * 1.02) for _, y, z in rows[3]]], 'black')
    m.tube([(-.13, .06, .28), (-.10, .10, .40), (.10, .10, .40), (.13, .06, .28)], .012, 'black', seg=4)
    m.box((-.28, -.006, .285), (.28, .006, .297), 'steel')


@prop('ledger', pickup=1)
def _(m):
    m.box((-.12, -.16, 0), (.12, .16, .008), 'darkred')
    m.box((-.112, -.152, .008), (.114, .152, .040), 'cream', 'zZ')
    m.box((-.12, -.16, .040), (.12, .16, .048), 'darkred')
    m.box((-.126, -.16, 0), (-.112, .16, .048), 'darkred')
    m.box((-.06, .04, .048), (.07, .09, .050), 'brass', 'z')


@prop('medkit', pickup=1)
def _(m):
    m.cbox((-.17, -.12, 0), (.17, .12, .14), 'white', .015)
    m.box((-.055, -.018, .14), (.055, .018, .143), 'red', 'z')
    m.box((-.018, -.055, .14), (.018, .055, .143), 'red', 'z')
    m.box((-.045, -.123, .055), (.045, -.12, .085), 'red', 'Y')
    m.box((-.015, -.123, .025), (.015, -.12, .115), 'red', 'Y')
    m.tube([(-.05, 0, .135), (-.05, .0, .165), (.05, 0, .165), (.05, 0, .135)], .008, 'black', seg=4)


@prop('ammo', pickup=1)
def _(m):
    m.cbox((-.15, -.085, 0), (.15, .085, .17), 'olive', .008)
    m.cbox((-.155, -.09, .15), (.155, .09, .185), 'olive', .006, c=.85)
    m.box((-.10, -.087, .05), (.10, -.085, .10), 'yellow', 'Y')
    m.tube([(-.06, 0, .183), (-.05, 0, .215), (.05, 0, .215), (.06, 0, .183)], .008, 'iron', seg=4)
    m.box((.15, -.03, .07), (.165, .03, .16), 'iron')


@prop('bottle')
def _(m):
    m.lathe([(.034, 0), (.037, .02), (.037, .145), (.015, .195), (.013, .255), (.017, .258), (.017, .268), (0, .268)], 'green', seg=9)
    m.lathe([(.0375, .045), (.0375, .12)], 'cream', seg=9)


@prop('toolbox', col(-.29, -.15, 0, .29, .15, .28))
def _(m):
    m.cbox((-.27, -.13, 0), (.27, .13, .20), 'red', .012)
    m.cbox((-.275, -.135, .195), (.275, .135, .26), 'darkred', .02)
    m.tube([(-.13, 0, .25), (-.11, 0, .315), (.11, 0, .315), (.13, 0, .25)], .012, 'steel', seg=5)
    for x in (-.16, .16):
        m.box((x - .028, -.146, .15), (x + .028, -.13, .225), 'steel', 'Y')
    m.box((-.06, -.137, .06), (.06, -.13, .11), 'cream', 'Y')


@prop('locker', col(-.46, -.26, 0, .46, .26, 1.92))
def _(m):
    m.box((-.43, -.20, 0), (.43, .23, .09), 'black', 'zZ')
    m.cbox((-.45, -.22, .08), (.45, .25, 1.90), 'olive', .012)
    for s in (-1, 1):
        a, b = sorted((s * .012, s * .436))
        m.box((a, -.238, .11), (b, -.22, 1.87), 'olive', 'Y', c=1.12)
        for k in range(4):
            m.box((a + .09, -.244, 1.60 + k * .055), (b - .09, -.238, 1.62 + k * .055), 'black', 'Y')
        m.box((s * .06 - .014, -.262, .93), (s * .06 + .014, -.238, 1.07), 'steel')
    m.box((-.05, -.275, 1.09), (.05, -.24, 1.15), 'brass')
    m.box((.14, -.243, 1.30), (.33, -.238, 1.40), 'cream', 'Y')


@prop('counter', col(-1.6, -.36, 0, 1.6, .36, 1.06), *[col(x - .19, -.98, 0, x + .19, -.60, .76) for x in (-1.05, 0, 1.05)])
def _(m):
    m.box((-1.54, -.26, 0), (1.54, .30, .10), 'black', 'zZ')
    m.cbox((-1.56, -.30, .10), (1.56, .32, .98), 'darkred', .02)
    for z in (.30, .52, .74):
        m.box((-1.57, -.312, z), (1.57, -.30, z + .05), 'chrome', 'Y')
    m.cbox((-1.62, -.38, .98), (1.62, .38, 1.06), 'cream', .02)
    m.box((-1.625, -.385, 1.005), (1.625, .385, 1.035), 'chrome', 'zZ')
    m.box((-1.38, -.10, 1.06), (-1.22, .06, 1.19), 'chrome')
    m.box((-1.36, -.06, 1.19), (-1.24, .02, 1.23), 'white')
    for x, c in ((-1.05, 'red'), (-.96, 'yellow')):
        m.lathe([(.032, 1.06), (.034, 1.19), (.012, 1.235), (.008, 1.265), (0, 1.265)], c, seg=7, o=(x, -.03, 0))
    m.lathe([(.05, 1.06), (.055, 1.16), (0, 1.16)], 'white', seg=9, o=(.42, .06, 0))
    m.lathe([(.13, 1.062), (.17, 1.085), (0, 1.075)], 'white', seg=12, o=(.86, -.08, 0))
    for x in (-1.05, 0, 1.05):
        m.lathe([(.17, 0), (.17, .02), (.03, .045), (.028, .66), (.10, .68), (.18, .69), (.185, .74), (.16, .765), (0, .77)], 'chrome', seg=10, o=(x, -.79, 0))
        m.lathe([(.187, .695), (.19, .74), (.165, .768), (0, .774)], 'red', seg=10, o=(x, -.79, 0))


@prop('thermos')
def _(m):
    m.lathe([(.042, 0), (.046, .01), (.046, .20), (.040, .225), (.036, .23)], 'green', seg=9)
    m.lathe([(.040, .225), (.040, .29), (.034, .30), (0, .30)], 'steel', seg=9)
    m.tube([(.045, 0, .17), (.075, 0, .16), (.075, 0, .07), (.045, 0, .06)], .007, 'black', seg=4)


@prop('walllamp', light=[0, -.17, .45], small=1)
def _(m):
    m.cbox((-.07, -.035, -.10), (.07, 0, .10), 'darkgrey', .012)
    m.tube([(0, -.03, .02), (0, -.12, .14), (0, -.30, .19), (0, -.43, .12), (0, -.45, .0)], .016, 'iron', seg=5)
    m.lathe([(.03, .03), (.06, .0), (.165, -.10), (.175, -.13)], 'iron', seg=10, o=(0, -.45, 0))
    m.lathe([(.055, -.005), (.155, -.10), (.165, -.125)], 'cream', seg=10, o=(0, -.45, 0))
    m.cbox((-.055, -.505, -.135), (.055, -.395, -.04), 'lamp', .03)


for i, (name, mb, cols, ex) in enumerate(OUT):
    e = {'prop': name, 'col': [[round(q, 3) if not isinstance(q, str) else q for q in c] for c in cols]}
    e.update(ex)
    ob = mb.build(loc=((i % 7) * 4.5, -(i // 7) * 7.5, 0), extras=e)
    if mb.centre:                                                      # leaves: soft shading normals from the crown centre
        me = ob.data
        lm = [k for k, m in enumerate(me.materials) if m.name == 'leaves'][0]
        cn = [tuple(c.vector) for c in me.corner_normals]
        for p in me.polygons:
            for l in p.loop_indices:
                if p.material_index == lm:
                    d = me.vertices[me.loops[l].vertex_index].co - mb.centre
                    cn[l] = tuple((d.normalized() + Vector((0, 0, .35))).normalized())
        me.normals_split_custom_set(cn)
export('props')
