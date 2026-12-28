"""BLOCK 9: weapons. Barrel along -Y (glTF +Z), origin where the right palm sits. Moving parts (slide, bolt, pump, magazine) are child meshes."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
PALM = palette_material()
rotx = lambda a, y=0., z=0.: Matrix.Translation((0, y, z)) @ Matrix.Rotation(math.radians(a), 4, 'X') @ Matrix.Translation((0, -y, -z))


def guard(m, y0, y1, z0, z1, w=.005):
    """Trigger guard loop and trigger."""
    m.tube([(0, y0, z1), (0, y0 - .001, z0 + .008), (0, y0 + .008, z0), (0, y1 - .008, z0), (0, y1, z0 + .008), (0, y1, z1)], w * .62, 'black', seg=5)
    m.tube([(0, (y0 + y1) / 2 + .004, z1), (0, (y0 + y1) / 2 + .001, (z0 + z1) / 2 + .002), (0, (y0 + y1) / 2 - .005, z0 + .008)], w * .5, 'steel', seg=4)


def node(name, w, loc, parent):
    return empty('%s_%s' % (name, w), loc, {'mark': name}, 0, parent)


def pistol():
    m = MB('W_pistol', PALM)
    m.cbox((-.0125, -.122, .018), (.0125, .046, .042), 'black', .003)                                 # frame
    for i in range(3):
        m.box((-.0132, -.112 + i * .012, .019), (.0132, -.106 + i * .012, .027), 'darkgrey', 'Z')       # accessory rail
    g = rotx(-14, .02, .02)
    m.cbox((-.0150, -.012, -.088), (.0150, .040, .024), 'black', .006, xf=g)                          # grip
    for i in range(6):
        for s in (-1, 1):
            a, b = sorted((s * .0148, s * .0166))
            m.cbox((a, -.004, -.074 + i * .013), (b, .034, -.066 + i * .013), 'rubber', .0008, xf=g)
    m.cbox((-.0135, .036, .022), (.0135, .054, .036), 'black', .004)                                  # beavertail
    guard(m, -.046, -.004, -.008, .020)
    m.cyl((0, -.139, .055), (0, -.10, .055), .0072, 'steel', seg=10)
    m.cyl((0, -.1396, .055), (0, -.139, .055), .0048, 'black', seg=10)
    m.box((.0125, -.030, .024), (.0142, -.004, .029), 'steel', 'x')                                   # slide stop
    ob = m.build(extras={'weapon': 'pistol'})
    s = MB('W_pistol_slide', PALM)
    s.cbox((-.0135, -.136, .042), (.0135, .054, .071), 'gunmetal', .0035)
    for i in range(6):
        for k in (-1, 1):
            a, b = sorted((k * .0133, k * .0146))
            s.box((a, .018 + i * .0055, .046), (b, .0205 + i * .0055, .066), 'black', 'x' if k > 0 else 'X')
        if i < 4:
            for k in (-1, 1):
                a, b = sorted((k * .0133, k * .0144))
                s.box((a, -.128 + i * .0055, .046), (b, -.1255 + i * .0055, .064), 'black', 'x' if k > 0 else 'X')
    s.box((.0100, -.052, .057), (.0140, -.020, .0714), 'black', 'xz')                                 # ejection port
    s.box((.0060, -.049, .0705), (.0132, -.024, .0716), 'steel', 'z')
    s.box((-.0020, -.130, .071), (.0020, -.122, .077), 'black', 'z')
    s.box((-.0014, -.1218, .0725), (.0014, -.1214, .0762), 'white', 'y')
    for x in (-.0072, .0032):
        s.box((x, .038, .071), (x + .0040, .046, .077), 'black', 'z')
    s.cyl((0, -.1375, .057), (0, -.136, .057), .0098, 'gunmetal', seg=10)
    s.build(parent=ob, extras={'part': 'slide', 'travel': .036})
    g2 = MB('W_pistol_mag', PALM)
    g2.cbox((-.0105, -.006, -.092), (.0105, .034, .016), 'gunmetal', .003, xf=g)
    g2.cbox((-.0155, -.016, -.102), (.0155, .043, -.090), 'black', .003, xf=g)
    g2.build(parent=ob, extras={'part': 'mag'})
    node('muzzle', 'pistol', (0, -.142, .055), ob)
    node('eject', 'pistol', (.016, -.036, .066), ob)
    node('fore', 'pistol', (-.018, -.004, -.018), ob)
    return ob


def smg():
    m = MB('W_smg', PALM)
    m.cbox((-.019, -.165, .022), (.019, .110, .070), 'gunmetal', .006)                                # receiver
    m.cbox((-.015, -.160, .068), (.015, .100, .083), 'black', .003)
    for i in range(14):
        m.box((-.010, -.154 + i * .018, .083), (.010, -.145 + i * .018, .088), 'black', 'z')            # top rail
    m.cbox((-.0205, -.300, .024), (.0205, -.160, .074), 'black', .008)                                # hand guard
    for i in range(4):
        for k in (-1, 1):
            a, b = sorted((k * .0200, k * .0212))
            m.box((a, -.288 + i * .031, .038), (b, -.268 + i * .031, .060), 'darkgrey', 'x' if k > 0 else 'X')
    m.cyl((0, -.345, .050), (0, -.295, .050), .0085, 'steel', seg=10)
    m.lathe([(.0085, 0), (.0150, .004), (.0150, .050), (.0120, .054), (.006, .054)], 'black', seg=12, xf=Matrix.Translation((0, -.330, .050)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    m.cyl((0, -.3846, .050), (0, -.384, .050), .0060, 'gunmetal', seg=10)
    g = rotx(-16, .02, .02)
    m.cbox((-.0155, -.012, -.092), (.0155, .036, .026), 'black', .007, xf=g)                          # pistol grip
    for i in range(5):
        m.cbox((-.0168, -.006, -.076 + i * .017), (.0168, .031, -.067 + i * .017), 'rubber', .001, xf=g)
    guard(m, -.052, -.004, -.010, .024)
    m.cbox((-.0165, -.112, -.012), (.0165, -.066, .026), 'black', .004)                               # magazine well
    m.lathe([(.013, 0), (.0165, .012), (.0150, .070), (.0175, .082), (.012, .092)], 'black', seg=9, xf=Matrix.Translation((0, -.232, .026)) @ Matrix.Rotation(math.pi, 4, 'X'))   # fore grip
    for x in (-.013, .013):
        m.cyl((x, .100, .058), (x, .262, .054), .0048, 'steel', seg=6)                                # wire stock
    m.cbox((-.0185, .256, -.012), (.0185, .274, .072), 'rubber', .005)
    m.cbox((-.0185, .100, .030), (.0185, .122, .070), 'black', .004)
    m.box((-.0030, -.150, .088), (.0030, -.142, .108), 'black', 'z')                                  # iron sights
    for x in (-.011, .007):
        m.box((x, .080, .088), (x + .004, .092, .108), 'black', 'z')
    m.box((.0185, -.060, .040), (.0198, -.018, .060), 'black', 'x')
    m.box((-.0205, -.030, .020), (-.0185, .000, .028), 'red', 'X')
    ob = m.build(extras={'weapon': 'smg'})
    s = MB('W_smg_slide', PALM)                                                                       # bolt and charging handle
    s.box((.0190, -.056, .044), (.0206, -.022, .057), 'steel', 'x')
    s.cbox((-.034, -.130, .062), (-.018, -.120, .070), 'steel', .002)
    s.build(parent=ob, extras={'part': 'slide', 'travel': .030})
    g2 = MB('W_smg_mag', PALM)
    rows = []
    for k in range(5):                                                                                # curved magazine
        t = k / 4
        y, z, a = -.089 - .030 * t * t, .010 - .168 * t, -.24 * t
        rows.append([(sx * .0105, y + sy * .0165 * math.cos(a), z + sy * .0165 * math.sin(a)) for sx, sy in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
    g2.grid(rows, 'gunmetal', sm=False, cap1=True)
    g2.cbox((-.013, -.140, -.170), (.013, -.099, -.156), 'black', .003)
    for i in range(3):
        for x in (-.0112, .0102):
            g2.box((x, -.098 - .006 * i, -.05 - .032 * i), (x + .001, -.084 - .006 * i, -.034 - .032 * i), 'brass')
    g2.build(parent=ob, extras={'part': 'mag'})
    node('muzzle', 'smg', (0, -.388, .050), ob)
    node('eject', 'smg', (.022, -.040, .055), ob)
    node('fore', 'smg', (-.004, -.232, -.022), ob)
    return ob


def shotgun():
    m = MB('W_shotgun', PALM)
    m.cbox((-.0185, -.135, .016), (.0185, .105, .076), 'gunmetal', .007)                              # receiver
    m.cyl((0, -.640, .062), (0, -.130, .062), .0112, 'gunmetal', seg=12)                              # barrel
    m.cyl((0, -.6408, .062), (0, -.640, .062), .0088, 'black', seg=12)
    m.box((-.0030, -.630, .072), (.0030, -.130, .077), 'black', 'z')                                  # vented rib
    m.cyl((0, -.632, .080), (0, -.626, .080), .0030, 'brass', seg=6)
    m.cyl((0, -.565, .034), (0, -.130, .034), .0125, 'gunmetal', seg=10)                              # magazine tube
    m.cyl((0, -.580, .034), (0, -.562, .034), .0140, 'black', seg=10)
    m.cbox((-.0150, -.548, .024), (.0150, -.530, .072), 'black', .004)
    m.box((.0180, -.052, .036), (.0192, .018, .060), 'black', 'x')                                    # ejection port
    guard(m, -.050, -.002, -.012, .018, .006)
    prof = [(.100, .048, .0165, .028), (.150, .036, .0160, .024), (.205, .024, .0170, .029), (.300, .010, .0200, .044), (.400, -.004, .0215, .058)]
    rows = []
    for (y, z, w, h) in prof:                                                                         # walnut stock
        rows.append([(w * math.copysign(abs(math.cos(a)) ** .8, math.cos(a)), y, z + h * math.copysign(abs(math.sin(a)) ** .8, math.sin(a))) for a in [2 * math.pi * k / 12 for k in range(12)]])
    m.grid(rows, 'darkwood', flip=True, c=1)
    m.grid([[(x, y + .022, z) for x, y, z in rows[-1]], [(x * .99, y + .001, z) for x, y, z in rows[-1]]], 'rubber', cap0=True)
    g = rotx(-26, .03, .02)
    m.cbox((-.0165, .000, -.078), (.0165, .044, .030), 'darkwood', .008, xf=g)                        # semi-pistol grip
    for i in range(4):                                                                                # side saddle with shells
        y = -.092 + i * .024
        m.cyl((-.0265, y, .024), (-.0265, y, .058), .0088, 'red', seg=8)
        m.cyl((-.0265, y, .058), (-.0265, y, .068), .0092, 'brass', seg=8)
    m.box((-.0200, -.106, .030), (-.0180, -.008, .054), 'black', 'X')
    ob = m.build(extras={'weapon': 'shotgun'})
    s = MB('W_shotgun_slide', PALM)                                                                   # pump
    prof = [(.0165, 0), (.0215, .006)] + [(.0215 if i % 2 else .0190, .014 + i * .0125) for i in range(12)] + [(.0215, .166), (.0165, .172)]
    s.lathe(prof, 'darkwood', seg=10, xf=Matrix.Translation((0, -.260, .036)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    s.build(parent=ob, extras={'part': 'slide', 'travel': .095})
    node('muzzle', 'shotgun', (0, -.646, .062), ob)
    node('eject', 'shotgun', (.021, -.018, .050), ob)
    node('fore', 'shotgun', (0, -.345, .010), ob)
    return ob


def flash():
    """Muzzle flash: a hot core with uneven petals. Vertex colour carries the glow, drawn additively at run time."""
    r = rng(5)
    m = MB('W_flash', PALM)
    hot, mid, off = (1, .95, .78), (1, .52, .16), (0, 0, 0)
    n = 7
    for k in range(n):                                                                                # side petals
        a = 2 * math.pi * k / n + r.uniform(-.2, .2)
        L, w = r.uniform(.07, .16), r.uniform(.016, .030)
        d, t = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        f = Vector((0, -r.uniform(.02, .10), 0))
        for flip in (0, 1):
            P = [Vector((0, .005, 0)), d * L * .45 + f * .5 + t * w, d * L + f, d * L * .45 + f * .5 - t * w]
            C = [hot, mid, off, mid]
            if flip:
                P, C = P[::-1], C[::-1]
            m.poly(P, 'lamp', c=C)
    for k in range(4):                                                                                # forward tongue
        a = math.pi * k / 4 + .2
        t = Vector((math.cos(a), 0, math.sin(a)))
        for flip in (0, 1):
            P = [Vector((0, .01, 0)), t * .036 + Vector((0, -.09, 0)), Vector((0, -.30, 0)), t * -.036 + Vector((0, -.09, 0))]
            C = [hot, mid, off, mid]
            if flip:
                P, C = P[::-1], C[::-1]
            m.poly(P, 'lamp', c=C)
    m.build()


def rounds():
    c = MB('W_casing', PALM)
    c.lathe([(0, 0), (.0056, 0), (.0056, .002), (.0049, .003), (.0050, .020), (.0040, .020)], 'brass', seg=7)
    c.build()
    c = MB('W_shell', PALM)
    c.lathe([(0, 0), (.0100, 0), (.0100, .003), (.0092, .004), (.0092, .016)], 'brass', seg=8)
    c.lathe([(.0091, .016), (.0091, .060), (.006, .064)], 'red', seg=8)
    c.build()


pistol(), smg(), shotgun(), flash(), rounds()
export('weapons')
