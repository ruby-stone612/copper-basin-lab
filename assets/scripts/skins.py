"""Character atlas, 1024 px: eight torso garments, sleeve, trousers, skin with painted face, hair, shoe, eye. Values multiply the vertex tint."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
N = 1024
A, H, Ro, Me = np.ones((N, N, 3)) * .8, np.zeros((N, N)), np.ones((N, N)) * .85, np.zeros((N, N))
grain = fbm(N, 301, .6, 40)
soft = fbm(N, 302, 2.2, 3)
wide = fbm(N, 303, 2.0, 2, 40)


def region(x, y, w, h):
    """x, y, w, h in 1/8 of the atlas. Returns slices and local coordinates: a across, t upwards."""
    c = N // 8
    sl = (slice(int(y * c), int((y + h) * c)), slice(int(x * c), int((x + w) * c)))
    a, t = uvgrid(int(w * c), int(h * c))
    return sl, a, t


def g(x, w):
    return np.exp(-(x / w) ** 2)


def folds(a, t, seed, n, t0, t1, amp=1., slope=.05, w=.02, a0=None, spread=.5):
    """Slanted wrinkles that wrap part of the way round a tube."""
    r = rng(seed)
    h = np.zeros_like(a)
    for _ in range(n):
        c = r.uniform(0, 1) if a0 is None else a0 + r.uniform(-spread, spread)
        d = (a - c + .5) % 1 - .5
        h += amp * r.uniform(.4, 1) * g(t - r.uniform(t0, t1) - slope * r.uniform(-1.6, 1.6) * np.sin(2 * np.pi * d), w * r.uniform(.6, 1.6)) * g(d, r.uniform(.14, .34)) * r.choice((-1, 1, 1))
    return h


def cloth(sl, base, h, rough=.88, metal=0., k=.16, gr=.10, tint=(1, 1, 1)):
    gg = grain[sl] - .5
    v = base * (1 + k * np.clip(h, -1.6, 1.6)) * (1 + gr * gg) * (.94 + .12 * wide[sl])
    A[sl] = np.clip(v, 0, 1)[..., None] * np.array(tint)
    H[sl] = h + gg * .10
    Ro[sl] = rough + .06 * gg
    Me[sl] = metal


def line(a, x, w=.006):
    return g(a - x, w)


# ---- torso garments (front centre at a = .5, hem at t = 0, collar at t = 1)
def torso(i):
    sl, a, t = region((i % 4) * 2, 6 - 2 * (i // 4), 2, 2)
    f = np.abs(a - .5)
    F = folds(a, t, 310 + i, 26, .02, .62, .8, .07, .020) + folds(a, t, 330 + i, 12, .55, .95, .6, .12, .025)
    if i == 0:                                                         # leather jacket
        h = F * .7 + (soft[sl] - .5) * 1.2
        seam = line(a, .5, .004) + line(f, .17, .005) * (t < .95) + line(t, .80, .005) * (f > .05) + line(t, .055, .007)
        teeth = (f < .008) * (np.sin(t * 400) > 0)
        pocket = line(t - (f - .12) * .9, .30, .006) * (f > .08) * (f < .16)
        cloth(sl, .80, h - 1.3 * seam - 1.4 * pocket, .42, k=.22)
        A[sl] *= (1 - .55 * np.clip(seam + pocket, 0, 1))[..., None]
        m = teeth > 0
        A[sl][m], Ro[sl][m], Me[sl][m] = 1.0, .3, .0
    if i == 1:                                                         # suit jacket
        lap = line(f - .035, (t - .42) * .24, .006) * (t > .42) * (t < .97)
        notch = line(t, .80, .006) * (f > .05) * (f < .13)
        flap = (np.abs(t - .27) < .022) * (np.abs(f - .13) < .05)
        edge = np.clip(line(t, .249, .004) + line(t, .291, .004), 0, 1) * (np.abs(f - .13) < .05)
        breast = line(t, .66, .007) * (np.abs(a - .63) < .035)
        cloth(sl, .86, F * .45 - 1.2 * (lap + notch + edge + breast) - .6 * line(a, .5, .004) * (t < .45), .82, k=.12, gr=.05)
        A[sl] *= (1 - .5 * np.clip(lap + notch + edge + .8 * line(a, .5, .004) * (t < .45), 0, 1))[..., None]
        A[sl][breast > .5] = 1.0
        for tb in (.40, .28):
            m = ((a - .512) * 1.6) ** 2 + (t - tb) ** 2 < .00016
            A[sl][m], H[sl][m] = .35, 1
    if i == 2:                                                         # hoodie
        kang = np.clip(line(f, .13 - np.clip(t - .16, 0, .2) * .30, .006) * (t > .10) * (t < .34) + line(t, .34, .006) * (f < .076) + line(t, .10, .006) * (f < .13), 0, 1)
        rib = (t < .075) * np.sin(a * 2 * np.pi * 70) * .8
        cloth(sl, .88, F * 1.1 - 1.2 * kang + rib - .8 * line(t, .078, .006), .93, k=.17, gr=.16)
        A[sl] *= (1 - .42 * kang)[..., None]
        for s in (-1, 1):
            m = (np.abs(a - .5 - s * (.030 + .012 * (1 - t))) < .0045) & (t > .66) & (t < .94)
            A[sl][m], H[sl][m] = 1.0, .8
    if i == 3:                                                         # shirt
        plk = np.clip(line(f, .018, .003), 0, 1)
        pocket = np.clip(line(np.abs(a - .60), .045, .003) * (t > .58) * (t < .74) + line(t, .74, .005) * (np.abs(a - .60) < .045) + line(t, .58, .005) * (np.abs(a - .60) < .045), 0, 1)
        cloth(sl, .92, F * .9 - .8 * plk - .7 * pocket, .86, k=.14, gr=.06)
        A[sl] *= (1 - .22 * plk - .22 * pocket)[..., None]
        for tb in np.linspace(.08, .92, 8):
            m = ((a - .5) * 1.7) ** 2 + (t - tb) ** 2 < .00007
            A[sl][m] = .50
    if i == 4:                                                         # trench coat (longer, belt at t = .56)
        lap = line(f - .03, (t - .62) * .30, .006) * (t > .62) * (t < .97)
        belt = (np.abs(t - .56) < .020).astype(float)
        be = line(np.abs(t - .56), .021, .004)
        cloth(sl, .88, F * .6 - 1.1 * lap - 1.2 * be - .9 * line(a, .455, .004) * (t < .75) + (soft[sl] - .5) * .6, .78, k=.13, gr=.07)
        A[sl] *= (1 - .5 * np.clip(lap + be + line(a, .455, .004) * (t < .75), 0, 1) - .22 * belt)[..., None]
        for tb in (.47, .66, .76):
            for ab in (.475, .535):
                m = ((a - ab) * 2.0) ** 2 + (t - tb) ** 2 < .00013
                A[sl][m], H[sl][m] = .30, 1
        m = (np.abs(t - .56) < .026) & (np.abs(a - .5) < .017)
        A[sl][m], Ro[sl][m] = 1.0, .35
    if i == 5:                                                         # cardigan, knit
        kn = np.sin(a * 2 * np.pi * 64) * .25 + np.sin(t * 2 * np.pi * 52) * .15
        cloth(sl, .88, F * .8 + kn - .9 * line(a, .5, .006), .95, k=.13, gr=.12)
        A[sl] *= (1 - .35 * line(a, .5, .006))[..., None]
        for tb in np.linspace(.12, .88, 6):
            m = ((a - .513) * 1.7) ** 2 + (t - tb) ** 2 < .00012
            A[sl][m] = .45
    if i == 6:                                                         # quilted vest
        q = np.abs(np.sin(t * np.pi * 9.5 + .3 * np.sin(a * 21))) ** .55
        cloth(sl, .90, (q - .6) * 3.0 + F * .5 - 1.0 * line(a, .5, .006), .55, k=.10, gr=.05)
        A[sl] *= (.72 + .28 * q - .35 * line(a, .5, .006))[..., None]
    if i == 7:                                                         # plain jersey
        cloth(sl, .92, F * .9, .9, k=.13, gr=.08)


for i in range(8):
    torso(i)

# ---- sleeve, jeans, slacks
sl, a, t = region(4, 0, 2, 2)
F = folds(a, t, 341, 26, .36, .62, .95, .05, .016) + folds(a, t, 342, 14, .03, .22, .8, .03, .013) + folds(a, t, 343, 14, .66, .98, .6, .08, .02)
cloth(sl, .90, F * .8 - .9 * line(t, .055, .006) + (soft[sl] - .5) * .5, .84, k=.17, gr=.08)
A[sl] *= (1 - .3 * line(t, .055, .006))[..., None]

sl, a, t = region(4, 2, 2, 2)
F = folds(a, t, 344, 20, .38, .56, .9, .05, .014) + folds(a, t, 345, 22, .0, .16, 1.0, .025, .011) + folds(a, t, 346, 16, .84, 1.0, .8, .08, .014, .5, .3)
fade = .20 * g(a - .5, .14) * (g(t - .78, .20) + .8 * g(t - .46, .07))
seam = np.clip(line(np.abs(a - .5), .25, .003) + line(np.abs(a - .5), .262, .002) + line(t, .025, .004), 0, 1)
cloth(sl, .74, F * .8 - .8 * seam, .92, k=.20, gr=.22)
A[sl] = np.clip(A[sl] + fade[..., None] * np.array((1, 1, .96)), 0, 1) * (1 - .30 * seam)[..., None]

sl, a, t = region(6, 2, 2, 2)
F = folds(a, t, 347, 12, .38, .56, .6, .05, .02) + folds(a, t, 348, 10, .0, .14, .7, .025, .014)
cr = line(a, .5, .004)
cloth(sl, .88, F * .6 + 1.0 * cr - .5 * line(np.abs(a - .5), .25, .003), .84, k=.12, gr=.05)
A[sl] = np.clip(A[sl] * (1 + .12 * cr - .15 * line(np.abs(a - .5), .25, .003))[..., None], 0, 1)

# ---- hair, shoe, eye, plain skin
sl, a, t = region(6, 1, 1, 1)
s = fbm(N, 350, 1.0, 6, 300, 1.0, .10)[sl]
cloth(sl, .80, (s - .5) * 5, .46, k=.24, gr=.0)
sl, a, t = region(7, 1, 1, 1)
sole = (t < .20).astype(float)
cloth(sl, .85, folds(a, t, 351, 8, .4, .8, .5, .05, .03) - 1.2 * line(t, .20, .02), .50, k=.12, gr=.05)
A[sl] = np.where(sole[..., None] > 0, .55 + .1 * (np.sin(a * 200) > 0)[..., None], A[sl])
sl, a, t = region(6, 0, 1, 1)                                             # eye: almond patch uses the whole cell, iris in the middle
r = np.sqrt(((a - .5) * 2.05) ** 2 + ((t - .47) * 1.0) ** 2)
e = np.ones((*a.shape, 3)) * np.array((.76, .72, .70))
e *= (1 - .22 * np.clip(np.abs(a - .5) * 2, 0, 1) ** 2)[..., None]
ir = r < .33
rad = .75 + .25 * np.sin(np.arctan2(t - .47, (a - .5) * 2.05) * 26)
e[ir] = (np.array((.27, .18, .10))[None, :] * (rad * (1.25 - 1.1 * np.abs(r / .33 - .55)))[ir][:, None])
e[(r > .29) & (r < .35)] *= .35
e[r < .145] = .015
e *= (1 - .55 * smooth(.62, 1.0, t))[..., None]                           # shadow of the upper lid
e[((a - .57) * 2.05) ** 2 + (t - .60) ** 2 < .0022] = .97                 # catch light
A[sl], H[sl], Ro[sl] = e, 0, .20
sl, a, t = region(7, 0, 1, 1)
cloth(sl, .93, (grain[sl] - .5) * .25, .60, k=.04, gr=.05)

# ---- head skin: u is a stretched angle around the head, v the elevation (see head() in characters.py)
sl, a, t = region(0, 0, 4, 4)
th = np.sign(a - .5) * np.pi * np.abs((a - .5) * 2) ** (1 / .62)
ph = (t - .5) * np.pi
x, z, ax = .096 * np.sin(th) * np.cos(ph), .096 * np.sin(ph), None
front = np.cos(th) * np.cos(ph)
ax = np.abs(x)
fr = smooth(.15, .5, front)
S = np.ones((*a.shape, 3)) * .93
S *= (1 + .05 * (soft[sl] - .5) + .07 * (grain[sl] - .5))[..., None]
blush = .16 * g(ax - .040, .017) * g(z + .022, .018) + .20 * g(x, .012) * g(z + .027, .012) + .10 * g(z + .092, .012) * g(x, .018)
S *= 1 - (blush * fr)[..., None] * np.array((.05, .36, .34))
dark = .30 * g(ax - .031, .017) * g(z - .008, .0095) + .20 * g(ax - .014, .008) * g(z - .006, .010) + .16 * g(ax - .031, .015) * g(z + .010, .005)
dark += .13 * g(ax - (.017 + np.clip(-z - .032, 0, .03) * .55), .0032) * (z < -.028) * (z > -.062)
dark += .20 * g(z + .071, .004) * g(x, .014) + .22 * g(z + .0385, .0035) * g(x, .011) + .08 * g(ax - .058, .012) * g(z - .030, .025)
S *= 1 - (dark * fr)[..., None] * np.array((.85, 1, 1))
bz = .0235 + .0055 * np.sin(np.clip((ax - .010) / .036, 0, 1) * np.pi * .8) - .0035 * smooth(.036, .050, ax)
bw = .0040 * (1 - .55 * smooth(.022, .049, ax))
brow = np.clip(1.25 - np.abs(z - bz) / bw, 0, 1) * smooth(.008, .013, ax) * (1 - smooth(.044, .050, ax))
brow *= .72 + .5 * (fbm(512, 352, .2, 60) - .3)
S *= 1 - (np.clip(brow, 0, 1) * .80 * fr)[..., None]
crease = g(z - (.0135 - (ax - .031) ** 2 * 11), .0011) * (np.abs(ax - .031) < .016)
S *= 1 - (crease * .35 * fr)[..., None]
up = np.clip(1 - np.abs(z + .0505 - .0022 * g(ax - .006, .005) + .0010 * g(x, .003)) / (.0046 * np.sqrt(np.clip(1 - (ax / .0245) ** 2, 0, 1)) + 1e-6), 0, 1)
lo = np.clip(1 - np.abs(z + .0595) / (.0058 * np.sqrt(np.clip(1 - (ax / .0215) ** 2, 0, 1)) + 1e-6), 0, 1)
lip = smooth(0, .35, np.maximum(up * (ax < .0245), lo * (ax < .0215)))
S *= 1 - (lip * fr)[..., None] * np.array((.05, .17, .15))
S *= 1 + (smooth(.3, .9, lo * (ax < .0215)) * .05 * fr)[..., None]
mouth = g(z + .0548 - .0008 * np.cos(ax * 260), .0010) * (1 - smooth(.022, .0265, ax))
S *= 1 - (mouth * .60 * fr)[..., None]
nost = g((ax - .0068) / .0030, 1) * g((z + .0362) / .0021, 1)
S *= 1 - (np.clip(nost * 1.2, 0, 1) * .75 * fr)[..., None]
A[sl] = np.clip(S, 0, 1)
hh = (grain[sl] - .5) * .9 - crease * 1.4 * fr - mouth * 2.0 * fr + lip * .8 * fr + brow * .8 * fr
hh -= .8 * g(ax - (.017 + np.clip(-z - .032, 0, .03) * .55), .0032) * (z < -.028) * (z > -.062) * fr
H[sl] = hh * .6
Ro[sl] = np.clip(.58 - .10 * g(x, .015) * fr - .14 * lip * fr + .12 * (grain[sl] - .5), 0, 1)
save_tex('body_a', A, q=90)
save_tex('body_n', normal_map(H, .9), data=True, q=88)
save_tex('body_o', half(orm(Ro, Me)), data=True, q=86)
print('ATLAS_DONE')
