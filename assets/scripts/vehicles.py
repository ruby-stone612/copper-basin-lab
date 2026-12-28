"""BLOCK 9: vehicles. Each car is a lofted paint shell plus one palette detail mesh; wheels are shared. Cars face -Y (glTF +Z)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
PALM = palette_material()
PAINT = material('carpaint', color=(1, 1, 1), rough=.34, metal=.25, coat=1.0)


def car(name, L, W, wheels, R, ty, tz, cab, roof, belt_w, roof_w, windows, look, doors, clear=.22, crown=.035, stripe=False, box=False):
    """ty, tz: hood-belt-deck profile. cab: y of windscreen base, windscreen top, roof rear, rear glass base. roof: height."""
    P, D = MB('V_%s_paint' % name, PALM), MB('V_%s_detail' % name, PALM)
    yf, yr, wf, wr = -L / 2, L / 2, wheels[0], wheels[1]
    Ra = R + .065
    top = lambda y: float(np.interp(y, ty, tz))
    plan = lambda y: W / 2 * float(np.interp(y, [yf, yf + .05, yf + .20, yf + .75, yr - .65, yr - .18, yr - .05, yr], [.84, .91, .97, 1, 1, .975, .94, .89]))
    sho = lambda y: top(y) - .055

    def low(y):
        z = float(np.interp(y, [yf, yf + .22, yr - .22, yr], [clear + .13, clear, clear, clear + .15]))
        for w in (wf, wr):
            if abs(y - w) < Ra:
                z = max(z, R + math.sqrt(Ra * Ra - (y - w) ** 2))
        return z

    def sx(y, z):
        t = max(0, min(1, (z - clear) / (sho(y) - clear)))
        x = plan(y) * float(np.interp(t, [0, .22, .55, .80, 1], [.945, .982, 1.0, .990, .955]))
        for w in (wf, wr):
            x += .028 * math.exp(-((y - w) / .44) ** 2) * math.exp(-((z - R - Ra * .7) / .26) ** 2)
        return x
    ys = {yf, yf + .05, yf + .20, yr - .20, yr - .05, yr}
    for w in (wf, wr):
        ys |= {w + Ra * k for k in (-1.001, -.92, -.70, -.35, 0, .35, .70, .92, 1.001)}
    a, b = wf + Ra, wr - Ra
    ys |= {a + (b - a) * k for k in (.33, .67)}
    ys = sorted(y for y in ys if yf <= y <= yr)
    ys = [y for i, y in enumerate(ys) if i == 0 or y - ys[i - 1] > .012]
    F = (0, .30, .66, 1.0)
    dirt = lambda z: .55 + .45 * min(1, max(0, (z - .2) / .42))
    side = lambda s: [[(s * sx(y, low(y) + (sho(y) - low(y)) * f), y, low(y) + (sho(y) - low(y)) * f) for f in F] for y in ys]
    for s in (1, -1):
        rows = side(s)
        P.grid(rows, PAINT, wrap=False, flip=s > 0, c=lambda r, k, rows=rows: dirt(rows[r][min(k, 3)][2]))
        D.grid([[(s * (abs(p[0][0]) - .07), p[0][1], p[0][2] + .005), p[0]] for p in rows], 'black', wrap=False, flip=s > 0)   # arch and sill return
    X = (-1, -.93, -.5, 0, .5, .93, 1)
    Z = (-.055, -.014, crown * .72, crown, crown * .72, -.014, -.055)
    tops = [[(sx(y, sho(y)) * k, y, top(y) + z) for k, z in zip(X, Z)] for y in ys]
    P.grid(tops, PAINT, wrap=False)
    for r, y, o in ((0, ys[0], 1), (-1, ys[-1], -1)):                    # nose and tail panels
        rs, ls = side(1)[r], side(-1)[r]
        P.poly(rs + tops[r][::-1][1:-1] + ls[::-1], PAINT, out=(0, y + o, .6))
    for w in (wf, wr):                                                 # wheel wells
        A = [math.pi * k / 6 for k in range(7)]
        for s in (1, -1):
            x1, x0 = s * (sx(w, R + Ra) - .03), s * (W / 2 - .42)
            arc = [(w + Ra * math.cos(a), R + Ra * math.sin(a)) for a in A]
            for (p, q) in zip(arc[:-1], arc[1:]):
                D.poly([(x0, *p), (x1, *p), (x1, *q), (x0, *q)], 'black', out=(s * W / 2, w + (p[0] + q[0] - 2 * w), R + (p[1] + q[1] - 2 * R)))
            D.poly([(x0, *p) for p in arc] + [(x0, w - Ra, .2), (x0, w + Ra, .2)], 'black', out=(0, w, R))
    D.poly([(-W * .40, yf + .15, clear + .01), (W * .40, yf + .15, clear + .01), (W * .40, yr - .15, clear + .01), (-W * .40, yr - .15, clear + .01)], 'black', out=(0, 0, 1))

    # ---- greenhouse
    y0, y1, y2, y3 = cab
    bw, rw = W / 2 * belt_w, W / 2 * roof_w
    e = .05
    A0, A1 = Vector((bw, y0 + .10, top(y0 + .1) - .02)), Vector((rw, y1, roof - e))
    B0, B1 = Vector((bw, y3 - .06, top(y3 - .06) - .02)), Vector((rw, y2, roof - e))
    RX = (-1, -.88, -.45, 0, .45, .88, 1)
    RZ = (-e, -.012, .012, .02, .012, -.012, -e)
    bow = lambda k, d: d * (1 - k * k)
    ry = [y1 + (y2 - y1) * k for k in (0, .12, .5, .88, 1)]
    dz = (-.012, 0, .008, 0, -.014)
    rrows = [[(rw * k, y - (bow(k, .06) if i == 0 else 0) + (bow(k, .04) if i == 4 else 0), roof + z + (dz[i] if abs(k) < 1 else 0)) for k, z in zip(RX, RZ)] for i, y in enumerate(ry)]
    P.grid(rrows, PAINT, wrap=False)
    wb = [(bw * k, y0 + .10 - bow(k, .18), top(y0) - .012 + (crown if abs(k) < .9 else 0) * .8) for k in RX]
    D.grid([wb, rrows[0]], 'glass', wrap=False)
    bb = [(bw * k, y3 - .06 + bow(k, .10), top(y3) - .012 + (crown if abs(k) < .9 else 0) * .8) for k in RX]
    D.grid([rrows[-1], bb], 'glass' if not box else 'black', wrap=False)
    if box:                                                            # van: painted rear doors
        P.grid([[(x, y + .004, z) for x, y, z in rrows[-1]], [(x, y + .004, z) for x, y, z in bb]], PAINT, wrap=False)
    for s in (1, -1):
        M = lambda v, o=0.: (s * (v.x + o), v.y, v.z + o * .25)
        P.poly([M(A0), M(A1), M(B1), M(B0)], PAINT, c=.96, out=(0, (y1 + y2) / 2, 1))
        PT = lambda u, t: A0.lerp(B0, u).lerp(A1.lerp(B1, u), t)
        u0, u1 = windows[0][0], windows[-1][1]
        D.poly([M(PT(u0 - .012, .05), .003), M(PT(u0 - .012, .95), .003), M(PT(u1 + .012, .95), .003), M(PT(u1 + .012, .05), .003)], 'black', out=(0, 0, roof - .4))
        for (a, b) in windows:
            D.poly([M(PT(a, .10), .006), M(PT(a, .90), .006), M(PT(b, .90), .006), M(PT(b, .10), .006)], 'glass', out=(0, 0, roof - .4))
        # door shuts, handles, sill trim
        for (yy, zz) in doors:
            for q in range(3):
                za, zb = low(yy) + .05 + (sho(yy) - low(yy) - .05) * q / 3, low(yy) + .05 + (sho(yy) - low(yy) - .05) * (q + 1) / 3
                D.poly([(s * (sx(yy, za) + .002), yy - .005, za), (s * (sx(yy, za) + .002), yy + .005, za), (s * (sx(yy, zb) + .002), yy + .005, zb), (s * (sx(yy, zb) + .002), yy - .005, zb)], 'black', out=(0, yy, .6))
            if zz:
                h = sho(yy) - .10
                x = sx(yy, h)
                D.box((min(s * (x - .005), s * (x + .022)), yy - .22, h - .015), (max(s * (x - .005), s * (x + .022)), yy - .08, h + .012), 'chrome', 'z')
        x = sx(0, clear + .10)
        D.box((min(s * x * .97, s * (x + .012)), wf + Ra + .04, clear), (max(s * x * .97, s * (x + .012)), wr - Ra - .04, clear + .075), 'darkgrey', 'x' if s > 0 else 'X')
        mz, my = top(y0) + .07, y0 + .32                               # mirrors
        P.cbox((min(s * (bw + .03), s * (bw + .21)), my - .05, mz), (max(s * (bw + .03), s * (bw + .21)), my + .05, mz + .12), PAINT, .025)
        D.poly([(s * (bw + .05), my + .052, mz + .02), (s * (bw + .19), my + .052, mz + .02), (s * (bw + .19), my + .052, mz + .10), (s * (bw + .05), my + .052, mz + .10)], 'chrome', out=(s * bw, my - 1, mz))
    # hood and boot shut lines
    for yy in (yf + .24, y0 - .10, yr - .14, y3 + .06):
        if box and yy > 0:
            continue
        w = sx(yy, sho(yy))
        pts = [(w * q, top(yy) + z + .004) for q, z in zip(X[1:-1], Z[1:-1])]
        for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
            D.poly([(x0, yy - .006, z0), (x1, yy - .006, z1), (x1, yy + .006, z1), (x0, yy + .006, z0)], 'black', out=(0, yy, 0))

    # ---- nose and tail dressing
    def fbox(x0, z0, x1, z1, sw, d=.02, y=yf, s=-1, skip=None):
        a, b = sorted((y, y + s * d))
        D.box((x0, a, z0), (x1, b, z1), sw, skip or ('Y' if s < 0 else 'y'))
    zf, zr = top(yf), top(yr)
    w0 = plan(yf) * .955
    fbox(-w0 - .015, clear + .02, w0 + .015, clear + .20, look.get('bumper', 'darkgrey'), .07)
    fbox(-w0 * .62, clear + .055, w0 * .62, clear + .165, 'black', .075)
    fbox(-.17, clear + .20, .17, clear + .31, 'plate', .035)
    fbox(-.14, clear + .23, .14, clear + .285, 'navy', .038)
    h0, h1, hx = look['head']
    for s in (1, -1):
        a, b = sorted((s * hx[0] * w0, s * hx[1] * w0))
        fbox(a - .012, zf - h1 - .012, b + .012, zf - h0 + .012, 'chrome', .012)
        if look.get('round'):
            for q in (.27, .73):
                c = a + (b - a) * q
                D.cyl((c, yf - .012, zf - (h0 + h1) / 2), (c, yf - .030, zf - (h0 + h1) / 2), (h1 - h0) * .46, 'headlight', seg=10)
        else:
            fbox(a, zf - h1, b, zf - h0, 'headlight', .024)
        a, b = sorted((s * w0 * .80, s * w0 * .97))
        fbox(a, clear + .215, b, clear + .255, 'amber', .03)
    g0, g1, gx, bars = look['grille']
    fbox(-gx * w0, zf - g1, gx * w0, zf - g0, 'black', .010)
    for i in range(bars):
        z = zf - g1 + (g1 - g0) * (i + .5) / bars
        fbox(-gx * w0, z - .007, gx * w0, z + .007, look.get('bar', 'chrome'), .020)
    w1 = plan(yr) * .955
    fbox(-w1 - .012, clear + .06, w1 + .012, clear + .23, look.get('bumper', 'darkgrey'), .06, yr, 1)
    t0, t1, tx = look['tail']
    for s in (1, -1):
        a, b = sorted((s * tx[0] * w1, s * tx[1] * w1))
        fbox(a - .01, zr - t1 - .01, b + .01, zr - t0 + .01, 'black', .010, yr, 1)
        n = look.get('tailn', 1)
        for i in range(n):
            q0, q1 = a + (b - a) * i / n + .008, a + (b - a) * (i + 1) / n - .008
            fbox(q0, zr - t1, q1, zr - t0, 'taillight', .022, yr, 1)
        a, b = sorted((s * w1 * .30, s * w1 * .42))
        fbox(a, clear + .10, b, clear + .15, 'white', .066, yr, 1)
        if look.get('exhaust'):
            D.cyl((s * w1 * .62, yr - .10, clear + .02), (s * w1 * .62, yr + .07, clear + .02), .038, 'chrome', seg=8)
    fbox(-.17, zr - t1 - .20 if not box else clear + .30, .17, zr - t1 - .09 if not box else clear + .41, 'plate', .02, yr, 1)
    fbox(-.14, zr - t1 - .175 if not box else clear + .325, .14, zr - t1 - .115 if not box else clear + .385, 'navy', .023, yr, 1)
    for s in (-.38, .12):                                              # wipers
        D.tube([(s, y0 - .055, top(y0) + crown + .012), (s + .42, y0 + .03, top(y0) + crown + .035)], .008, 'black', seg=3)
    if stripe:                                                         # twin racing stripes on hood, roof and deck
        for rows in (tops, rrows):
            for (r0, r1) in zip(rows[:-1], rows[1:]):
                m = (r0[3][1] + r1[3][1]) / 2
                if rows is tops and y0 - .05 < m < y3:
                    continue
                for (k0, k1) in ((-.36, -.09), (.09, .36)):
                    def at(r, k):
                        x = [p[0] for p in r]
                        q = k * x[-1]
                        return (q, float(np.interp(q, x, [p[1] for p in r])), float(np.interp(q, x, [p[2] for p in r])) + .004)
                    D.poly([at(r0, k0), at(r0, k1), at(r1, k1), at(r1, k0)], 'cream', out=(0, m, -1), sm=True)
    dims = {'len': L, 'wid': W, 'hgt': roof, 'wf': round(-wf, 3), 'wr': round(-wr, 3), 'r': R, 'track': round(W / 2 - .125, 3),
            'head': [round(w0 * (hx[0] + hx[1]) / 2, 3), round(zf - (h0 + h1) / 2, 3), round(-yf + .03, 3)], 'tail': [round(w1 * (tx[0] + tx[1]) / 2, 3), round(zr - (t0 + t1) / 2, 3), round(-yr - .03, 3)],
            'hood': [0, round(top(yf + .7) + .03, 3), round(-(yf + .7), 3)], 'door': [round(W / 2, 3), 0, round(-(y1 + .25), 3)]}
    return P, D, dims


def wheel(name, R, w, seg, spokes, hero):
    m = MB('V_wheel_' + name, PALM)
    X = Matrix.Rotation(math.pi / 2, 4, 'Y')                           # spin axis along X, outer face towards +X
    m.lathe([(R * .60, -w * .45), (R * .92, -w * .5), (R, -w * .34), (R, w * .34), (R * .93, w * .5), (R * .68, w * .47)], 'rubber', seg=seg, xf=X)
    m.lathe([(R * .68, w * .47), (R * .63, w * .30), (R * .61, w * .02)], 'steel' if not hero else 'chrome', seg=seg, xf=X)
    m.lathe([(R * .61, w * .03), (0, w * .03)], 'black', seg=seg, xf=X)
    m.lathe([(R * .36, w * .06), (0, w * .06)], 'iron', seg=max(8, seg - 4), xf=X)
    for i in range(spokes):
        T = Matrix.Rotation(2 * math.pi * i / spokes, 4, 'X')
        a, b = R * .085, R * (.13 if spokes < 7 else .075)
        q = [(w * .30, -a, R * .10), (w * .30, a, R * .10), (w * .36, b, R * .65), (w * .36, -b, R * .65)]
        back = [(w * .12, y * 1.25, z) for _, y, z in q]
        sw = 'silver' if not hero else 'steel'
        m.poly([T @ Vector(p) for p in q], sw, out=T @ Vector((-1, 0, R * .4)))
        m.poly([T @ Vector(p) for p in (q[0], q[3], back[3], back[0])], sw, c=.6, out=T @ Vector((0, 0, R * .4)))
        m.poly([T @ Vector(p) for p in (q[1], q[2], back[2], back[1])], sw, c=.6, out=T @ Vector((0, 0, R * .4)))
    m.lathe([(R * .16, w * .18), (R * .15, w * .36), (R * .08, w * .42), (0, w * .42)], 'chrome' if hero else 'silver', seg=8, xf=X)
    return m


def wheel_far(R, w, seg):
    """The same wheel for cars that are a long way off."""
    m = MB('V_wheel_far', PALM)
    X = Matrix.Rotation(math.pi / 2, 4, 'Y')
    m.lathe([(R * .66, -w * .5), (R, -w * .36), (R, w * .36), (R * .66, w * .5)], 'rubber', seg=seg, xf=X)
    m.lathe([(R * .66, w * .5), (0, w * .36)], 'steel', seg=seg, xf=X)
    return m


CARS = {
    'coupe': dict(L=4.82, W=1.92, wheels=(-1.50, 1.36), R=.345, ty=[-2.41, -2.33, -2.1, -1.0, -.45, .6, 1.45, 2.30, 2.41], tz=[.70, .765, .80, .875, .90, .93, .945, .90, .86],
                  cab=(-.42, .30, .98, 1.78), roof=1.325, belt_w=.905, roof_w=.665, windows=[(.17, .60), (.635, .80)], doors=[(-.36, 0), (.86, 1)], clear=.19, crown=.042, stripe=True,
                  look=dict(head=(.075, .225, (.60, .97)), round=1, grille=(.065, .235, .56, 5), tail=(.06, .185, (.34, .97)), tailn=3, bumper='chrome', exhaust=1, bar='iron')),
    'sedan': dict(L=4.70, W=1.84, wheels=(-1.42, 1.36), R=.325, ty=[-2.35, -2.27, -2.0, -1.05, -.78, .9, 1.55, 2.25, 2.35], tz=[.70, .775, .83, .945, .965, .985, 1.0, .98, .93],
                  cab=(-.86, -.12, 1.02, 1.62), roof=1.445, belt_w=.915, roof_w=.69, windows=[(.15, .48), (.51, .84)], doors=[(-.70, 0), (.28, 1), (1.02, 1)], clear=.21,
                  look=dict(head=(.07, .185, (.56, .985)), grille=(.075, .205, .50, 4), tail=(.05, .185, (.55, .985)), bumper='darkgrey')),
    'suv': dict(L=4.72, W=1.94, wheels=(-1.40, 1.40), R=.375, ty=[-2.36, -2.27, -2.0, -1.1, -.92, 1.2, 2.05, 2.28, 2.36], tz=[.86, .95, 1.01, 1.09, 1.11, 1.12, 1.13, 1.12, 1.08],
                cab=(-1.02, -.34, 1.86, 2.20), roof=1.76, belt_w=.93, roof_w=.76, windows=[(.12, .39), (.415, .66), (.685, .92)], doors=[(-.80, 0), (.16, 1), (1.0, 1)], clear=.27,
                look=dict(head=(.07, .20, (.55, .985)), grille=(.05, .27, .50, 3), tail=(.04, .32, (.74, .985)), bumper='black')),
    'van': dict(L=5.20, W=2.00, wheels=(-1.62, 1.48), R=.355, ty=[-2.60, -2.50, -2.25, -1.75, -1.62, 1.4, 2.35, 2.55, 2.60], tz=[.88, .98, 1.05, 1.17, 1.20, 1.21, 1.21, 1.21, 1.20],
                cab=(-1.70, -1.02, 2.40, 2.52), roof=2.22, belt_w=.95, roof_w=.86, windows=[(.085, .235)], doors=[(-1.02, 0), (-.40, 1), (.85, 1)], clear=.25, box=True,
                look=dict(head=(.07, .22, (.60, .985)), grille=(.10, .22, .54, 3), tail=(-.30, .10, (.88, .985)), bumper='black')),
}
for i, (n, k) in enumerate(CARS.items()):
    P, D, dims = car(n, **k)
    x = i * 3.2
    P.build(loc=(x, 0, 0), extras={'car': n, 'dims': dims})
    D.build(loc=(x, 0, 0), extras={'car': n})
wheel('hero', .345, .245, 16, 5, True).build(loc=(-3, 0, .345))
wheel('std', .33, .205, 12, 6, False).build(loc=(-3, 1.5, .33))
wheel_far(.33, .205, 9).build(loc=(-3, 0.75, .33))
s = MB('V_taxisign', PALM)
s.cbox((-.24, -.07, 0), (.24, .07, .15), 'yellow', .02)
for y in (-.072, .072):
    s.box((-.18, min(y, 0), .035), (.18, max(y, 0), .115), 'lamp', 'Yz' if y < 0 else 'yz')
s.build(loc=(-3, 3, 0))
export('vehicles')
