"""Generates every tiling texture and atlas. Seeded, so output is identical on every run."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()


def tint(v, c):
    return np.stack([v * c[0], v * c[1], v * c[2]], -1)


def mix(a, b, t):
    t = t[..., None] if t.ndim == 2 else t
    return a * (1 - t) + b * t


def asphalt():
    n = 1024
    big, mid = fbm(n, 11, 2.4, 1, 14), fbm(n, 12, 1.4, 10, 120)
    fine, grit = fbm(n, 13, 0., 150), fbm(n, 14, .3, 60, 300)
    ridge = np.abs(fbm(n, 15, 2.1, 3, 80) - .5)
    crack = (1 - smooth(0, .0045, ridge)) * smooth(.52, .62, fbm(n, 16, 2.5, 1, 6))
    oil = smooth(.62, .78, fbm(n, 17, 2.6, 2, 10))
    v = .345 + .10 * (big - .5) + .09 * (mid - .5) + .17 * (fine - .5) + .08 * (grit - .5) + .09 * smooth(.70, .84, fine)
    U, V = uvgrid(n)
    d = np.maximum(np.abs(U - .30) - .16, np.abs(V - .66) - .10)          # a repaired patch with a tar seam
    patch, seam = 1 - smooth(0, .004, d), 1 - smooth(.002, .008, np.abs(d))
    v = v - .045 * patch - .06 * oil - .17 * crack - .10 * seam
    h = .5 + .25 * (grit - .5) + .4 * (fine - .5) + .15 * (mid - .5) - .6 * crack
    save_tex('asphalt_a', tint(v, (1, .985, .96)))
    save_tex('asphalt_n', half(normal_map(h, 3.2)), data=True)
    save_tex('asphalt_o', half(orm(.92 - .2 * oil - .10 * smooth(.6, .85, fine) - .25 * seam, ao=1 - .5 * crack)), data=True)


def sidewalk():
    n = 1024
    U, V = uvgrid(n)
    sx, sy = (U * 2) % 1, (V * 2) % 1
    ed = np.minimum(np.minimum(sx, 1 - sx), np.minimum(sy, 1 - sy)) * 1.5
    groove = 1 - smooth(.004, .011, ed)
    slab = rng(21).uniform(-1, 1, (2, 2))[(V * 2).astype(int), (U * 2).astype(int)]
    big, mid, fine = fbm(n, 22, 2.4, 1, 16), fbm(n, 23, 1.5, 10, 140), fbm(n, 24, .2, 120)
    stain = smooth(.60, .80, fbm(n, 25, 2.3, 2, 24))
    ridge = np.abs(fbm(n, 26, 2.1, 2, 60) - .5)
    crack = (1 - smooth(0, .003, ridge)) * smooth(.60, .68, fbm(n, 27, 2.5, 1, 5))
    gum = np.zeros((n, n))
    R = rng(28)
    for _ in range(26):
        x, y, r = R.uniform(), R.uniform(), R.uniform(.0035, .007)
        du, dv = np.abs(U - x), np.abs(V - y)
        du, dv = np.minimum(du, 1 - du), np.minimum(dv, 1 - dv)
        gum = np.maximum(gum, 1 - smooth(r * .7, r, np.sqrt(du * du + dv * dv)))
    v = .60 + .022 * slab + .08 * (big - .5) + .07 * (mid - .5) + .10 * (fine - .5)
    v = v - .20 * groove - .05 * (1 - smooth(0, .10, ed)) - .07 * stain - .16 * crack - .17 * gum
    h = .5 + .10 * (mid - .5) + .16 * (fine - .5) + .7 * smooth(0, .022, ed) - .25 * crack + .1 * gum
    save_tex('sidewalk_a', tint(v, (1, .975, .93)))
    save_tex('sidewalk_n', half(normal_map(h, 3.)), data=True)
    save_tex('sidewalk_o', half(orm(.86 - .12 * stain - .2 * gum + .08 * (mid - .5), ao=1 - .55 * groove)), data=True)


def brick():
    n, rows, cols = 1024, 24, 8
    U, V = uvgrid(n)
    r = np.floor(V * rows).astype(int)
    cu = U * cols + (r % 2) * .5
    c = np.floor(cu).astype(int) % cols
    fu, fv, bh = (cu % 1) * .25, (V * rows % 1) * 2 / rows, 2 / rows
    wob = (fbm(n, 31, 1.2, 20, 200) - .5) * .007
    d = np.minimum(np.minimum(fu, .25 - fu), np.minimum(fv, bh - fv)) - .0055 + wob
    body = smooth(0, .005, d)
    R = rng(32)
    tone, odd = R.uniform(0, 1, (rows, cols))[r, c], R.uniform(0, 1, (rows, cols))[r, c]
    mid, fine, big = fbm(n, 33, 1.4, 12, 160), fbm(n, 34, .3, 120), fbm(n, 35, 2.4, 1, 10)
    col = mix(np.array([.47, .245, .185]), np.array([.61, .35, .26]), tone)
    col = mix(col, np.array([.33, .20, .175]), (odd > .86) * .8)
    col = mix(col, np.array([.66, .47, .37]), (odd < .08) * .7)
    col = col * (1 + .30 * (mid - .5) + .30 * (fine - .5))[..., None]
    mort = tint(.53 + .2 * (fine - .5) + .1 * (mid - .5), (1, .96, .90))
    A = mix(mort, col, body) * (1 + .22 * (big - .5))[..., None]
    soot = smooth(.6, .8, fbm(n, 36, 2.2, 1, 12, 1.0, .35))
    A = A * (1 - .18 * soot)[..., None]
    h = body * (.75 + .25 * tone) + .16 * (fine - .5) + .12 * (mid - .5)
    save_tex('brick_a', A)
    save_tex('brick_n', normal_map(h, 3.4), data=True, q=82)
    save_tex('brick_o', half(orm(.90 - .08 * body + .1 * (mid - .5), ao=.6 + .4 * smooth(-.004, .006, d))), data=True)


def plaster():
    n = 1024
    big, mid, fine = fbm(n, 41, 2.4, 1, 12), fbm(n, 42, 1.5, 8, 130), fbm(n, 43, .2, 120)
    streak = fbm(n, 44, 1.8, 2, 200, 9., .5)
    ridge = np.abs(fbm(n, 45, 2.1, 2, 50) - .5)
    crack = (1 - smooth(0, .0026, ridge)) * smooth(.6, .7, fbm(n, 46, 2.5, 1, 5))
    pit = smooth(.78, .86, fbm(n, 47, .8, 50, 220))
    v = .74 + .10 * (big - .5) + .07 * (mid - .5) + .06 * (fine - .5) - .10 * smooth(.55, .85, streak) - .13 * crack - .08 * pit
    h = .5 + .22 * (mid - .5) + .22 * (fine - .5) - .4 * crack - .35 * pit
    save_tex('plaster_a', tint(v, (1, .985, .955)))
    save_tex('plaster_n', half(normal_map(h, 2.4)), data=True)
    save_tex('plaster_o', half(orm(.88 + .10 * (mid - .5) - .08 * smooth(.55, .85, streak))), data=True)


def siding():
    n = 512
    U, V = uvgrid(n)
    p = (U * 14) % 1
    prof = smooth(.08, .24, p) * (1 - smooth(.76, .92, p))
    streak, mid = fbm(n, 51, 1.8, 2, 160, 8., .5), fbm(n, 52, 1.4, 6, 90)
    rust = smooth(.72, .90, fbm(n, 53, 1.8, 2, 60, 2.2, .7))
    v = .66 + .10 * (mid - .5) - .14 * smooth(.5, .85, streak) - .10 * (1 - prof)
    A = mix(tint(v, (1, 1, 1)), tint(.42 + .3 * (mid - .5), (1, .60, .38)), rust * .75)
    save_tex('siding_a', A)
    save_tex('siding_n', normal_map(prof + .05 * (mid - .5), 5.), data=True)
    save_tex('siding_o', orm(.50 + .35 * rust + .15 * (mid - .5), .35 * (1 - rust), .7 + .3 * prof), data=True)


def roof():
    n = 512
    mid, fine, big = fbm(n, 61, 1.4, 6, 80), fbm(n, 62, 0, 60), fbm(n, 63, 2.4, 1, 8)
    v = .36 + .2 * (fine - .5) + .12 * (mid - .5) + .16 * (big - .5)
    save_tex('roof_a', tint(v, (1, .98, .95)))


def curtains(R, u, v, a, kind):
    """Paints one window treatment over interior colours a; returns colour and light transmission."""
    cols = [(.74, .68, .57), (.44, .49, .54), (.47, .24, .23), (.42, .43, .32), (.66, .60, .60)]
    c = np.array(cols[R.integers(0, len(cols))])
    T = np.ones_like(u)
    if kind == 0:
        wl, wr = R.uniform(.12, .38), R.uniform(.12, .38)
        m = np.clip(smooth(wl, wl - .02, u) + smooth(1 - wr, 1 - wr + .02, u), 0, 1)
        f = .74 + .26 * np.sin(u * 2 * np.pi * 13 + 2 * np.sin(v * 3))
        a = mix(a, c * f[..., None], m)
        T = 1 - .45 * m
    elif kind == 1:
        L = R.uniform(.35, .95)
        st = (v * 24) % 1
        m = (v > 1 - L) * smooth(.05, .25, st) * (1 - smooth(.72, .95, st))
        a = mix(a, np.array([.66, .65, .61]) * (.8 + .2 * st)[..., None], m)
        T = 1 - .6 * m
    elif kind == 2:
        L = R.uniform(.25, .6)
        m = smooth(1 - L, 1 - L + .008, v)
        a = mix(a, c * 1.05, m)
        T = 1 - .3 * m
    else:
        for _ in range(9):
            x, y, r = R.uniform(.25, .75), R.uniform(.08, .32), R.uniform(.03, .08)
            m = 1 - smooth(r * .8, r, np.sqrt((u - x) ** 2 + ((v - y) * .8) ** 2))
            a = mix(a, np.array([.10, .19, .09]) * R.uniform(.7, 1.4), m)
            T = T * (1 - .8 * m)
    return a, T


def windows():
    n, cs = 1024, 256
    A, E, Ro, Me = np.zeros((n, n, 3)), np.zeros((n, n, 3)), np.zeros((n, n)), np.zeros((n, n))
    R = rng(71)
    u, v = uvgrid(cs)
    ed = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    warm = [(1, .70, .38), (1, .78, .50), (1, .64, .30), (.62, .74, 1), (1, .82, .60), (1, .70, .42), (1, .60, .34)]
    lit = {1: 0, 3: 1, 4: 2, 6: 3, 9: 4, 12: 5, 14: 6}
    for i in range(16):
        cy, cx = i // 4, i % 4
        sl = (slice(cy * cs, cy * cs + cs), slice(cx * cs, cx * cs + cs))
        room = np.array([.17, .165, .17]) * R.uniform(.7, 1.3)
        a = room[None, None, :] * (.55 + .5 * (1 - v))[..., None]
        a = mix(a, np.array([.30, .26, .22]) * R.uniform(.6, 1.1), ((u > .55) & (v < .42) & (v > .1)) * .5)
        a, T = curtains(R, u, v, a, int(R.integers(0, 4)))
        a = a * (.45 + .55 * smooth(0, .16, ed))[..., None]
        e = np.zeros((cs, cs, 3))
        if i in lit:
            lx, ly = R.uniform(.3, .7), R.uniform(.45, .8)
            g = .30 + .75 * np.exp(-((u - lx) ** 2 + (v - ly) ** 2) / .16)
            e = np.array(warm[lit[i]])[None, None, :] * (g * T)[..., None] * (.55 + 1.2 * a.mean(-1, keepdims=True))
        fr = (u < .055) | (u > .945) | (v < .05) | (v > .95)
        fr = fr | ((np.abs(v - .5) < .022) if i % 3 else (np.abs(u - .5) < .022))
        fc = np.array([.70, .68, .63]) if i % 3 else np.array([.17, .17, .18])
        a[fr] = fc * (.85 + .15 * R.uniform())
        e[fr] = 0
        A[sl], E[sl] = a, e
        Ro[sl], Me[sl] = np.where(fr, .55, .07), np.where(fr, 0, .55)
    save_tex('window_a', A)
    save_tex('window_e', E)
    save_tex('window_o', half(orm(Ro, Me)), data=True)


def shops():
    """Eight lit interiors, 512x256 each, drawn in one-point perspective: pawn, laundromat, diner, deli, hotel lobby, vacant unit, pharmacy, barber."""
    W, H = 512, 256
    A, E, Ro, Me = np.zeros((1024, 1024, 3)), np.zeros((1024, 1024, 3)), np.zeros((1024, 1024)), np.zeros((1024, 1024))
    R = rng(81)
    u, v = uvgrid(W, H)
    x0, x1, y0, y1 = .16, .84, .22, .82
    T = np.stack([u / x0, (1 - u) / (1 - x1), v / y0, (1 - v) / (1 - y1), np.ones_like(u)])
    side, dep = T.argmin(0), T.min(0)
    noise = fbm(512, 82, 1.6, 2)[:H]
    GOODS = [(.62, .16, .12), (.75, .55, .16), (.16, .30, .50), (.18, .40, .24), (.80, .76, .68), (.32, .20, .14), (.55, .34, .20), (.70, .72, .74), (.10, .12, .16), (.60, .42, .50)]
    LOOK = [((.33, .30, .22), (.24, .17, .12), (1, .78, .50), 1.0), ((.70, .74, .74), (.42, .46, .48), (.86, .95, 1), 1.15), ((.60, .22, .17), (.42, .36, .30), (1, .74, .46), 1.15),
            ((.62, .60, .52), (.46, .44, .40), (1, .93, .78), 1.1), ((.42, .25, .14), (.36, .09, .08), (1, .76, .46), 1.05), ((.20, .19, .18), (.16, .15, .14), (.60, .68, .80), .28),
            ((.78, .82, .80), (.60, .63, .62), (.92, 1, .98), 1.2), ((.52, .55, .52), (.30, .30, .32), (1, .88, .70), 1.0)]
    a, lamps = None, None

    def rect(p0, q0, p1, q1, c, g=.18):
        m = (u >= p0) & (u < p1) & (v >= q0) & (v < q1)
        t = ((v - q0) / max(q1 - q0, 1e-6))[m]
        a[m] = np.array(c) * (1 - g + g * 1.6 * t)[:, None]

    def disc(px, py, r, c, sx=2.0):
        m = ((u - px) * sx) ** 2 + (v - py) ** 2 < r * r
        a[m] = c

    def goods(p0, p1, q0, q1, dens=.9, pal=GOODS, wmin=.010, wmax=.028):
        x = p0
        while x < p1 - wmin:
            w = R.uniform(wmin, wmax)
            if R.uniform() < dens:
                c = np.array(pal[int(R.integers(len(pal)))]) * R.uniform(.75, 1.15)
                t = q0 + (q1 - q0) * R.uniform(.55, .95)
                rect(x, q0, min(x + w, p1), t, c)
                rect(x + w * .2, q0 + (t - q0) * .35, min(x + w * .8, p1), q0 + (t - q0) * .6, np.minimum(c * 1.5 + .08, 1), 0)
            x += w + R.uniform(.001, .006)

    def shelves(p0, p1, rows, hgt, **k):
        rect(p0 - .008, rows[0] - .02, p1 + .008, rows[-1] + hgt + .015, (.10, .09, .08))
        for r in rows:
            goods(p0, p1, r, r + hgt, **k)
            rect(p0 - .008, r - .014, p1 + .008, r, (.52, .46, .38))

    def lamp(px, py, r, k=1.0):
        d = np.sqrt(((u - px) * 2) ** 2 + (v - py) ** 2)
        np.maximum(lamps, k * (1 - smooth(r * .8, r, d)), out=lamps)
        np.maximum(lamps, k * .22 * np.exp(-(d / (r * 3)) ** 2), out=lamps)

    def person(px, base, s, coat, skin=(.55, .38, .29), hair=(.10, .07, .05)):
        rect(px - .035 * s, base, px + .035 * s, base + .22 * s, coat)
        disc(px, base + .215 * s, .070 * s, coat)
        disc(px, base + .325 * s, .044 * s, skin)
        disc(px, base + .345 * s, .043 * s, hair)
        disc(px, base + .320 * s, .034 * s, skin)

    for i in range(8):
        wall, floor, lc, gain = LOOK[i]
        a, lamps = np.zeros((H, W, 3)), np.zeros((H, W))
        a[:] = wall
        a[side == 2] = floor
        a[side == 3] = np.array(wall) * .35 + .40
        a[side < 2] *= .72
        if i in (2, 6, 7):                                             # chequered floor in perspective
            z = 1 / np.clip(.16 + v, .05, 9)
            k = (np.floor((u - .5) * z * 9) + np.floor(z * 5)) % 2
            m = side == 2
            a[m] *= (.55 + .55 * k)[m][:, None]
        if i == 0:                                                     # pawn shop
            shelves(.20, .52, (.40, .55, .69), .10, wmin=.02, wmax=.05)
            for px in (.58, .65, .72, .79):
                c = [(.50, .20, .08), (.12, .10, .10), (.62, .42, .18), (.45, .07, .06)][int(px * 100) % 4]
                rect(px - .004, .54, px + .004, .76, (.20, .13, .08))
                disc(px, .50, .050, c)
                disc(px, .57, .036, c)
                disc(px, .52, .014, (.03, .03, .03))
            for px in (.24, .37):
                rect(px, .42, px + .085, .52, (.05, .05, .06))
                rect(px + .008, .432, px + .077, .51, (.35, .50, .70))
            rect(.06, .0, .94, .24, (.24, .15, .09))
            rect(.08, .10, .92, .225, (.66, .62, .52))
            goods(.09, .91, .105, .175, .8, [(.85, .68, .28), (.80, .80, .84), (.30, .30, .34), (.62, .16, .14)], .006, .016)
            rect(.05, .235, .95, .255, (.74, .70, .60))
            person(.66, .245, 1.0, (.18, .22, .20))
            for px in (.25, .5, .75):
                lamp(px, .90, .028)
        if i == 1:                                                     # laundromat
            for r in (.245, .505):
                for k in range(8):
                    px = .175 + k * .083
                    rect(px, r, px + .078, r + .245, (.80, .82, .84), .1)
                    rect(px, r + .205, px + .078, r + .24, (.30, .42, .58), .1)
                    disc(px + .039, r + .10, .068, (.52, .55, .58))
                    disc(px + .039, r + .10, .054, (.10, .13, .18))
                    disc(px + .036, r + .085, .034, GOODS[int(R.integers(8))])
            rect(.30, .05, .72, .085, (.70, .40, .12))
            for px in (.33, .68):
                rect(px, .0, px + .015, .05, (.3, .3, .32))
            person(.44, .075, 1.05, (.42, .18, .16))
            for px in (.22, .50, .78):
                m = (np.abs(u - px) < .09) & (np.abs(v - .90) < .013)
                lamps[m] = 1
        if i == 2:                                                     # diner and noodle bar
            rect(.16, .22, .84, .46, (.74, .70, .60), .05)
            for k in range(3):
                rect(.20 + k * .15, .62, .32 + k * .15, .79, (.05, .05, .05))
                for l in range(5):
                    rect(.21 + k * .15, .645 + l * .026, .21 + k * .15 + R.uniform(.05, .10), .653 + l * .026, (.90, .84, .66), 0)
            rect(.66, .47, .82, .72, (.95, .80, .52), .3)
            goods(.67, .81, .47, .56, .8, [(.70, .70, .72), (.30, .30, .32), (.62, .30, .16)], .02, .03)
            rect(.18, .22, .82, .40, (.52, .10, .09))
            rect(.17, .395, .83, .42, (.82, .82, .80))
            goods(.20, .62, .42, .50, .45, [(.80, .20, .14), (.86, .66, .20), (.84, .84, .84)], .008, .016)
            person(.40, .40, .95, (.86, .86, .82), (.36, .23, .16))
            for px in (.27, .40, .53, .66):
                rect(px - .004, .12, px + .004, .30, (.66, .66, .66))
                disc(px, .315, .040, (.62, .12, .10), 1.3)
            person(.53, .30, 1.0, (.20, .26, .36))
            for s0, s1 in ((.0, .15), (.85, 1.0)):
                rect(s0, .0, s1, .40, (.50, .08, .07))
                rect(s0, .37, s1, .40, (.80, .78, .72))
            rect(.17, .10, .28, .13, (.80, .74, .62))
            rect(.72, .10, .83, .13, (.80, .74, .62))
            for px in (.24, .50, .76):
                rect(px - .002, .80, px + .002, 1.0, (.06, .06, .06))
                lamp(px, .78, .046)
        if i == 3:                                                     # deli
            shelves(.36, .82, (.27, .40, .53, .66), .10)
            for k in range(3):
                rect(.18 + k * .055, .24, .23 + k * .055, .78, (.70, .84, .90), .1)
                for l in range(4):
                    goods(.184 + k * .055, .226 + k * .055, .27 + l * .125, .37 + l * .125, 1, [(.16, .44, .26), (.62, .20, .14), (.80, .62, .16), (.22, .34, .58)], .006, .010)
            shelves(.02, .13, (.06, .22, .38, .54), .12)
            shelves(.87, .98, (.06, .22, .38, .54), .12)
            rect(.52, .0, .84, .20, (.36, .25, .16))
            rect(.51, .195, .85, .215, (.70, .66, .58))
            goods(.53, .70, .215, .30, .8)
            person(.76, .20, 1.05, (.20, .34, .26), (.62, .44, .32))
            for px in (.30, .55, .80):
                m = (np.abs(u - px) < .08) & (np.abs(v - .91) < .012)
                lamps[m] = 1
        if i == 4:                                                     # hotel lobby
            for k in range(7):
                rect(.16 + k * .11, .22, .175 + k * .11, .82, (.30, .17, .09))
            for l in range(5):
                for k in range(9):
                    rect(.37 + k * .030, .48 + l * .050, .393 + k * .030, .52 + l * .050, (.14, .08, .05))
                    if R.uniform() < .5:
                        rect(.375 + k * .030, .48 + l * .050, .387 + k * .030, .505 + l * .050, (.80, .72, .54))
            for px in (.21, .72):
                rect(px, .50, px + .09, .72, (.70, .52, .22))
                rect(px + .010, .52, px + .08, .70, (.22, .30, .32))
            rect(.33, .22, .67, .43, (.38, .20, .10))
            rect(.32, .425, .68, .45, (.72, .66, .56))
            person(.50, .44, .95, (.12, .14, .22), (.60, .44, .34))
            lamp(.36, .50, .030, .9)
            lamp(.64, .50, .030, .9)
            rect(.03, .05, .27, .20, (.42, .12, .10))
            rect(.03, .19, .27, .31, (.48, .14, .12))
            rect(.0, .05, .04, .25, (.36, .10, .09))
            for k in range(9):
                an = .5 + k * .27
                disc(.90 + .035 * np.cos(an), .36 + .10 * np.sin(an), .045, (.10, .26 + .02 * k, .12))
            rect(.875, .05, .925, .24, (.55, .50, .42))
            for k in range(9):
                lamp(.41 + k * .0225, .88 - .03 * np.sin(k / 8 * np.pi), .016)
        if i == 5:                                                     # vacant unit, papered over
            a *= .8 + .4 * noise[..., None]
            rect(.60, .22, .615, .62, (.40, .30, .18))
            rect(.68, .22, .695, .62, (.40, .30, .18))
            for l in range(6):
                rect(.60, .26 + l * .06, .695, .272 + l * .06, (.40, .30, .18))
            for k in range(6):
                c = np.array((.50, .42, .31)) * R.uniform(.8, 1.08)
                rect(.02 + k * .163, .0, .17 + k * .163, R.uniform(.46, .60), c, .12)
            rect(.62, .30, .80, .44, (.78, .76, .70))
            for l in range(3):
                rect(.64, .335 + l * .03, .78 - .02 * l, .345 + l * .03, (.45, .10, .09), 0)
            lamp(.30, .88, .018, .8)
        if i == 6:                                                     # pharmacy
            tidy = [(.86, .88, .88), (.30, .52, .72), (.36, .62, .48), (.86, .86, .80), (.72, .30, .28)]
            shelves(.19, .47, (.28, .41, .54, .67), .10, pal=tidy, wmin=.007, wmax=.014, dens=.97)
            shelves(.60, .81, (.28, .41, .54, .67), .10, pal=tidy, wmin=.007, wmax=.014, dens=.97)
            shelves(.02, .13, (.06, .22, .38, .54), .12, pal=tidy, wmin=.008, wmax=.016)
            rect(.50, .60, .57, .76, (.90, .93, .92))
            rect(.527, .62, .543, .74, (.08, .55, .30), 0)
            rect(.505, .665, .565, .695, (.08, .55, .30), 0)
            rect(.40, .0, .86, .22, (.80, .84, .83))
            rect(.40, .10, .86, .13, (.16, .54, .40), 0)
            rect(.39, .215, .87, .235, (.62, .66, .66))
            person(.62, .22, 1.0, (.92, .94, .94), (.48, .32, .24))
            for px in (.26, .50, .74):
                m = (np.abs(u - px) < .085) & (np.abs(v - .91) < .014)
                lamps[m] = 1
        if i == 7:                                                     # barber
            for k in range(4):
                px = .19 + k * .16
                rect(px, .46, px + .13, .77, (.74, .70, .60))
                rect(px + .008, .475, px + .122, .755, (.44, .54, .60), .5)
                rect(px - .005, .40, px + .135, .425, (.72, .70, .66))
                goods(px + .01, px + .12, .425, .475, .7, wmin=.005, wmax=.010)
                rect(px + .045, .10, px + .085, .16, (.70, .70, .70))
                rect(px + .020, .16, px + .110, .23, (.46, .08, .07))
                rect(px + .030, .23, px + .100, .40, (.52, .09, .08))
                lamp(px + .065, .80, .018, .9)
            person(.415, .20, 1.0, (.90, .90, .88), (.62, .46, .36))
            person(.50, .16, 1.25, (.14, .16, .20), (.34, .22, .16))
            for k in range(8):
                rect(.055, .30 + k * .045, .085, .345 + k * .045, [(.86, .86, .84), (.66, .10, .10), (.86, .86, .84), (.12, .22, .50)][k % 4], 0)
        light = .30 + .75 * np.exp(-((v - .72) ** 2) / .16) * (.55 + .45 * dep)
        e = a * light[..., None] * np.array(lc) * gain * 1.25 * (.90 + .2 * noise[..., None]) + lamps[..., None] * np.array(lc) * min(1, gain * 2)
        glass = .025 + .05 * noise * smooth(.0, .9, v)
        fr = (v < .035) | (v > .965) | (u < .010) | (u > .990) | (np.abs(u - .5) < .008)
        alb = a * .45 + glass[..., None]
        alb[fr], e[fr] = (.12, .12, .13), 0
        sl = (slice((i // 2) * H, (i // 2) * H + H), slice((i % 2) * W, (i % 2) * W + W))
        A[sl], E[sl] = alb, e
        Ro[sl], Me[sl] = np.where(fr, .5, .06), np.where(fr, .3, .35)
    save_tex('shop_a', A)
    save_tex('shop_e', E)
    save_tex('shop_o', orm(Ro, Me), data=True)


def office():
    n, cs = 1024, 128
    A, E, Ro, Me = np.zeros((n, n, 3)), np.zeros((n, n, 3)), np.zeros((n, n)), np.zeros((n, n))
    R = rng(91)
    u, v = uvgrid(cs)
    for i in range(64):
        cy, cx = i // 8, i % 8
        sl = (slice(cy * cs, cy * cs + cs), slice(cx * cs, cx * cs + cs))
        a = np.array([.13, .16, .18])[None, None, :] * (.8 + .4 * R.uniform()) * (.7 + .5 * v)[..., None]
        L = R.uniform(0, .7) if R.uniform() < .6 else 0
        st = (v * 22) % 1
        m = (v > 1 - L) * smooth(.1, .3, st)
        a = mix(a, np.array([.42, .43, .42]), m * .7)
        e = np.zeros((cs, cs, 3))
        if R.uniform() < .38:
            strip = np.exp(-((v - .88) ** 2) / .002) * (np.abs((u * 2) % 1 - .5) < .38)
            e = np.array([.86, .94, 1.])[None, None, :] * ((.22 + .25 * v) * (1 - .5 * m) + strip * .9)[..., None]
        fr = (u < .03) | (u > .97) | (v < .03) | (v > .97)
        a[fr], e[fr] = (.10, .11, .12), 0
        A[sl], E[sl] = a, e
        Ro[sl], Me[sl] = np.where(fr, .4, .05), .65
    save_tex('office_a', A)
    save_tex('office_e', E)
    save_tex('office_o', half(orm(Ro, Me)), data=True)


def leaves():
    n = 512
    U, V = uvgrid(n)
    A = np.zeros((n, n, 4))
    A[..., :3] = (.16, .24, .09)
    R = rng(101)
    for i in range(760):
        r = .44 * math.sqrt(R.uniform())
        th = R.uniform(0, 2 * math.pi)
        x, y, an = .5 + r * math.cos(th), .5 + r * math.sin(th), R.uniform(0, math.pi)
        L, W = R.uniform(.026, .042), R.uniform(.012, .019)
        x0, x1, y0, y1 = [int(np.clip(q * n, 0, n)) for q in (x - .05, x + .05, y - .05, y + .05)]
        du, dv = U[y0:y1, x0:x1] - x, V[y0:y1, x0:x1] - y
        a, b = du * math.cos(an) + dv * math.sin(an), -du * math.sin(an) + dv * math.cos(an)
        m = (np.abs(b) < W * (1 - (a / L) ** 2)) & (np.abs(a) < L)
        k = (.55 + .6 * i / 760) * R.uniform(.8, 1.2)
        c = np.array([.24 + R.uniform(-.05, .09), .36 + R.uniform(-.04, .05), .11]) * k
        shade = 1 - .22 * (np.abs(b) < .0016)
        blk = A[y0:y1, x0:x1]
        blk[m, :3] = (c[None, :] * shade[m][:, None])
        blk[m, 3] = 1
    save_tex('leaves_a', A, fmt='PNG')


def paint():
    """Road paint worn through to asphalt."""
    n = 1024
    im = bpy.data.images.load(os.path.join(TEX, 'asphalt_a.jpg'))
    a = np.array(im.pixels[:], np.float32).reshape(n, n, 4)[..., :3]
    bpy.data.images.remove(im)
    wear = smooth(.56, .72, fbm(n, 111, 1.3, 6, 260)) * .85 + .25 * smooth(.55, .7, fbm(n, 112, .2, 120))
    k = np.clip(1 - wear, 0, 1)[..., None]
    save_tex('paint_a', half(a * (1 - k) + np.array([.80, .79, .75]) * (.88 + .5 * (a - .34)) * k))


def fence():
    n = 128
    U, V = uvgrid(n)
    d = np.minimum(np.abs((U + V) % .5 - .25), np.abs((U - V) % .5 - .25))
    m = (d < .028).astype(np.float32)
    A = np.zeros((n, n, 4))
    A[..., :3], A[..., 3] = .52, m
    save_tex('fence_a', A, fmt='PNG')


make_palette()
for f in (asphalt, sidewalk, brick, plaster, siding, roof, windows, shops, office, leaves, paint, fence):
    f()

# contact sheet for review
names = ['asphalt_a.jpg', 'sidewalk_a.jpg', 'brick_a.jpg', 'plaster_a.jpg', 'siding_a.jpg', 'window_a.jpg', 'window_e.jpg', 'shop_a.jpg', 'shop_e.jpg', 'office_e.jpg', 'brick_n.jpg', 'leaves_a.png']
S = 384
sheet = np.zeros((3 * S, 4 * S, 3))
for i, nme in enumerate(names):
    im = bpy.data.images.load(os.path.join(TEX, nme))
    w, h = im.size
    a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)
    if nme.startswith('leaves'):
        a[..., :3] *= a[..., 3:]
    yi, xi = (np.arange(S) * h // S), (np.arange(S) * w // S)
    r, c = 2 - i // 4, i % 4
    sheet[r * S:(r + 1) * S, c * S:(c + 1) * S] = a[yi][:, xi, :3]
save_tex('_sheet', sheet)
print('TEXTURES_DONE')
