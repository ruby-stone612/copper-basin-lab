"""Animation clips. Poses are rotations in rest-pose axes (X right to left, Y back, Z up) carried by the parent; feet are planted by moving the hips."""
import json, math
import numpy as np
import bpy
from mathutils import Matrix, Quaternion, Vector

FPS = 30
I3 = np.eye(3)
H, PAR, ORDER = {}, {}, []
INFO = {}


def cs(d):
    return math.cos(d * math.pi / 180), math.sin(d * math.pi / 180)


def Rx(d):
    c, s = cs(d)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def Ry(d):
    c, s = cs(d)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def Rz(d):
    c, s = cs(d)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def Ra(ax, d):
    x, y, z = np.array(ax) / np.linalg.norm(ax)
    c, s = cs(d)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return I3 + s * K + (1 - c) * K @ K


def nrm(v):
    v = np.array(v, float)
    return v / np.linalg.norm(v)


def frame(a, b):
    a = nrm(a)
    n = nrm(np.array(b, float) - a * np.dot(a, b))
    return np.stack([a, n, np.cross(a, n)], 1)


class Pose:
    def __init__(s, o=None):
        s.r = dict(o.r) if o else {}
        s.loc = o.loc.copy() if o else np.zeros(3)


def mix(a, b, k):
    """Spherical blend of two poses."""
    p = Pose()
    p.loc = a.loc * (1 - k) + b.loc * k
    for n in set(a.r) | set(b.r):
        qa, qb = (Matrix(x.r.get(n, I3).tolist()).to_quaternion() for x in (a, b))
        p.r[n] = np.array(qa.slerp(qb, k).to_matrix())
    return p


def fk(p):
    out = {}
    for b in ORDER:
        Rp, tp = out[PAR[b]] if PAR[b] else (I3, np.zeros(3))
        R, h = p.r.get(b, I3), H[b]
        loc = p.loc if b == 'hips' else 0
        out[b] = (Rp @ R, Rp @ (h + loc - R @ h) + tp)
    return out


def at(o, b, x):
    return o[b][0] @ np.array(x, float) + o[b][1]


SOLE = [('foot_' + s, (g * x, y, z)) for s, g in (('L', 1), ('R', -1)) for (x, y, z) in ((.101, .078, 0), (.108, -.13, 0), (.110, -.20, .010))]
BODYP = SOLE + [('shin_' + s, (g * .095, -.075, .50)) for s, g in (('L', 1), ('R', -1))] + [('hips', (g * .11, y, .93)) for g in (1, -1) for y in (.135, -.135)] \
    + [('chest', (g * .11, y, z)) for g in (1, -1) for (y, z) in ((.125, 1.36), (-.140, 1.30))] + [('upperarm_' + s, (g * .22, y, 1.40)) for s, g in (('L', 1), ('R', -1)) for y in (.055, -.055)] \
    + [('head', v) for v in ((0, .100, 1.70), (0, -.125, 1.64), (.085, 0, 1.66), (-.085, 0, 1.66), (0, 0, 1.79))]


def ground(p, pts=SOLE, lift=0.):
    o = fk(p)
    p.loc[2] -= min(at(o, b, x)[2] for b, x in pts) - lift
    return p


S = math.sqrt(.5)
SG = {'L': 1, 'R': -1}


def arm(p, sd, swing=0, out=7, flex=14, twist=0, pron=0, bend=0):
    """swing: forwards, out: away from the body, flex: elbow."""
    g = SG[sd]
    d = (g * S, 0, -S)
    p.r['upperarm_' + sd] = Rx(-swing) @ Ry(g * (45 - out)) @ Ra(d, g * twist)
    p.r['forearm_' + sd] = Ra((-S, 0, -g * S), flex) @ Ra(d, g * pron)
    p.r['hand_' + sd] = Ra((0, g, 0), bend)


def leg(p, sd, hip=0, knee=0, pitch=0, out=1.5, turn=0):
    """hip: thigh forwards, pitch: absolute foot pitch, positive with the toes down."""
    g = SG[sd]
    p.r['thigh_' + sd] = Rx(-hip) @ Ry(-g * out) @ Rz(g * turn)
    p.r['shin_' + sd] = Rx(knee)
    p.r['foot_' + sd] = Rx(pitch - (knee - hip)) @ Ry(g * out)


def ik(p, sd, target, pole, hand=None):
    """Two-bone arm: wrist to target, elbow towards pole. hand: (finger direction, thumb direction)."""
    o = fk(p)
    up, fo, ha = 'upperarm_' + sd, 'forearm_' + sd, 'hand_' + sd
    Rs = o['shoulder_' + sd][0]
    A = at(o, 'shoulder_' + sd, H[up])
    l1, l2 = np.linalg.norm(H[fo] - H[up]), np.linalg.norm(H[ha] - H[fo])
    v = np.array(target, float) - A
    d = min(np.linalg.norm(v), (l1 + l2) * .998)
    v = nrm(v)
    ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
    q = nrm(np.array(pole, float) - v * np.dot(v, pole))
    u = v * ca + q * math.sqrt(max(0, 1 - ca * ca))
    f = nrm(v * d - u * l1)
    ru, rf = nrm(H[fo] - H[up]), nrm(H[ha] - H[fo])
    n, rn = nrm(np.cross(u, f)), nrm(np.cross(ru, rf))
    Ru = frame(u, n) @ frame(ru, rn).T
    Rf = frame(f, n) @ frame(rf, rn).T
    p.r[up], p.r[fo] = Rs.T @ Ru, Ru.T @ Rf
    if hand:
        Rh = frame(*hand) @ frame((SG[sd] * S, 0, -S), (0, -1, 0)).T
        # half of the twist goes into the forearm
        w = Matrix((Rf.T @ Rh).tolist()).to_quaternion()
        ax = Vector(tuple(rf))
        tw = 2 * math.atan2(Vector((w.x, w.y, w.z)).dot(ax), w.w) * 180 / math.pi
        tw = (tw + 180) % 360 - 180
        Rf2 = Rf @ Ra(rf, tw * .6)
        p.r[fo], p.r[ha] = Ru.T @ Rf2, Rf2.T @ Rh
    else:
        p.r[ha] = I3
    return p


def per(tab, x):
    """Periodic cubic through (percent, value) points."""
    x = (x % 1) * 100
    P = [(a - 100, b) for a, b in tab] + tab + [(a + 100, b) for a, b in tab]
    i = max(j for j in range(len(P)) if P[j][0] <= x)
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = P[i - 1], P[i], P[i + 1], P[(i + 2) % len(P)]
    m1, m2 = (y2 - y0) / (x2 - x0), (y3 - y1) / (x3 - x1)
    h = x2 - x1
    t = (x - x1) / h
    return (2 * t ** 3 - 3 * t * t + 1) * y1 + (t ** 3 - 2 * t * t + t) * h * m1 + (3 * t * t - 2 * t ** 3) * y2 + (t ** 3 - t * t) * h * m2


W_HIP = [(0, 28), (10, 24), (20, 14), (30, 4), (40, -6), (50, -13), (60, -7), (70, 12), (80, 27), (90, 31)]
W_KNEE = [(0, 5), (8, 13), (15, 17), (25, 12), (40, 6), (50, 13), (60, 36), (70, 58), (76, 58), (86, 32), (95, 6)]
W_FOOT = [(0, -20), (6, -8), (12, 0), (25, 0), (38, 1), (48, 16), (58, 42), (66, 56), (76, 34), (86, 2), (94, -16)]
R_HIP = [(0, 38), (10, 28), (20, 9), (30, -9), (38, -16), (50, 4), (60, 29), (70, 50), (80, 57), (90, 48)]
R_KNEE = [(0, 20), (8, 34), (15, 40), (25, 31), (38, 20), (50, 60), (60, 94), (68, 102), (80, 74), (90, 34)]
R_FOOT = [(0, -5), (7, 0), (18, 0), (28, 16), (38, 44), (50, 74), (60, 82), (74, 44), (87, 8), (95, -5)]


def gait(n, hip, knee, foot, amp, yaw, tilt, lean, arms, shift, hop=0, k=1.):
    keys = []
    for i in range(n + 1):
        f, p = i / n, Pose()
        c, s = math.cos(2 * math.pi * f), math.sin(2 * math.pi * f)
        y, ls = -yaw * c, -tilt * s
        p.r['hips'] = Rz(y) @ Ry(ls) @ Rx(lean * .35)
        p.r['spine'] = Rz(-y * .9) @ Ry(-ls * .5) @ Rx(lean * .40)
        p.r['chest'] = Rz(-y * 1.2) @ Ry(-ls * .6) @ Rx(lean * .25)
        p.r['neck'] = Rz(y * .5) @ Rx(-lean * .45)
        p.r['head'] = Rz(y * .6) @ Rx(-lean * .40)
        for sd, ph in (('L', f), ('R', f + .5)):
            leg(p, sd, per(hip, ph) * k, per(knee, ph) * k, per(foot, ph), out=.8)
            arms(p, sd, ph, amp)
        p.loc[0] = shift * s
        ground(p, lift=hop * max(0, math.cos(4 * math.pi * (f - .44))) ** 1.5)
        keys.append(p)
    return keys


def arms_walk(p, sd, ph, amp):
    sw = -math.cos(2 * math.pi * ph)
    arm(p, sd, amp * sw + 3, 6, 16 + 13 * max(0, sw) + 4 * sw, pron=10)
    p.r['shoulder_' + sd] = Rz(-SG[sd] * 3 * sw)


def arms_run(p, sd, ph, amp):
    sw = -math.cos(2 * math.pi * ph)
    arm(p, sd, amp * sw - 4, 11 + 3 * sw, 88 + 14 * sw, twist=8, pron=14)
    p.r['shoulder_' + sd] = Rz(-SG[sd] * 5 * sw)
    p.r['fingers_' + sd] = Ra((0, SG[sd], 0), 35)


def speed(keys, T, a, b):
    """Speed at which the left foot travels backwards while planted."""
    n = len(keys) - 1
    i, j = round(a * n), round(b * n)
    y = [at(fk(keys[q]), 'foot_L', (.105, -.02, 0))[1] for q in (i, j)]
    return (y[1] - y[0]) / ((j - i) / n * T)


def stand(sway=0., breathe=0., bend=4):
    p = Pose()
    p.loc[0] = sway * .014
    p.r['hips'] = Ry(sway * 1.2) @ Rz(sway * 2)
    p.r['spine'] = Ry(-sway * 1.0) @ Rx(1.5 - breathe * .7)
    p.r['chest'] = Ry(-sway * .8) @ Rx(1 - breathe * 1.1) @ Rz(-sway * 2)
    p.r['neck'] = Rx(-2 + breathe * .8)
    p.r['head'] = Ry(sway * .8) @ Rx(breathe * .6)
    for sd, g in SG.items():
        leg(p, sd, bend * .5, bend + 2 * sway * g, 0, out=3.2, turn=8)
        p.r['shoulder_' + sd] = Ry(-g * (1.0 + breathe * 1.3))
        arm(p, sd, 3 + breathe * .8 + sway * g, 7.5 + breathe * .6, 17 + breathe * 1.5, pron=12)
    return ground(p)


def look(p, yaw, pitch=0):
    p.r['neck'] = p.r.get('neck', I3) @ Rz(yaw * .4) @ Rx(pitch * .4)
    p.r['head'] = p.r.get('head', I3) @ Rz(yaw * .6) @ Rx(pitch * .6)
    return p


def loop(T, n, fn):
    ks = [(T * i / n, fn(i / n)) for i in range(n)]
    return ks + [(T, ks[0][1])]


def build(rig, bones):
    for b, (par, h, t) in bones.items():
        H[b], PAR[b] = np.array(h, float), par
        ORDER.append(b)
    tau = 2 * math.pi
    sn = lambda f, k=1, o=0: math.sin(tau * (f * k + o))
    C = {}
    C['idle'] = loop(4.4, 11, lambda f: look(stand(.8 * sn(f), sn(f, 2, .1)), 5 * sn(f, 1, .3), 1.5 * sn(f, 1, .6)))
    w = gait(18, W_HIP, W_KNEE, W_FOOT, 20, 5, 3, 3.5, arms_walk, .016)
    C['walk'] = [(1.04 * i / 18, p) for i, p in enumerate(w)]
    INFO['walk'] = dict(speed=speed(w, 1.04, .17, .38))
    r = gait(18, R_HIP, R_KNEE, R_FOOT, 37, 8, 4, 11, arms_run, .010, .050)
    C['run'] = [(.68 * i / 18, p) for i, p in enumerate(r)]
    INFO['run'] = dict(speed=speed(r, .68, .06, .28))

    def arms_panic(p, sd, ph, amp):
        g = SG[sd]
        k = math.sin(tau * ph)
        ik(p, sd, (g * (.25 + .04 * k), -.16, 1.66 + .07 * k), (g, .2, -.6), ((g * .1, .1, 1), (-g, .3, 0)))
    r2 = gait(18, R_HIP, R_KNEE, R_FOOT, 0, 7, 4, 14, arms_panic, .010, .045, .92)
    C['panic'] = [(.66 * i / 18, p) for i, p in enumerate(r2)]
    INFO['panic'] = dict(speed=speed(r2, .66, .06, .28))

    def talk(f):
        p = look(stand(.7 * sn(f), sn(f, 3)), 6 * sn(f, 1, .2) + 3 * sn(f, 3), 3 * sn(f, 4) - 1)
        a, b = .5 + .5 * sn(f, 2, .05), .5 + .5 * sn(f, 3, .4)
        ik(p, 'R', (-.24 - .05 * b, -.24 - .10 * a, 1.05 + .13 * a), (-.5, .7, -.6), ((.25 - .5 * b, -1, .10 + .35 * a), (-.55, -.05, .8)))
        k = .5 + .5 * sn(f, 1, .75)
        q = Pose(p)
        ik(q, 'L', (.24, -.26, 1.08 + .05 * b), (.5, .7, -.6), ((-.2, -1, .2), (.55, 0, .8)))
        return mix(p, q, k ** 2)
    C['talk'] = loop(5.2, 26, talk)

    def crossed(f):
        p = look(stand(.6 * sn(f), sn(f, 2)), 5 * sn(f, 1, .25))
        ik(p, 'L', (-.085, -.225, 1.200 + .004 * sn(f, 2)), (.8, .1, -.5), ((-1, .10, .10), (0, -.1, 1)))
        ik(p, 'R', (.080, -.245, 1.165 + .004 * sn(f, 2)), (-.8, .1, -.5), ((1, .32, .06), (0, .1, 1)))
        return p
    C['wait'] = loop(4.8, 8, crossed)

    def akimbo(f):
        p = look(stand(1.0 * sn(f), sn(f, 2)), 6 * sn(f, 1, .25), 2)
        for sd, g in SG.items():
            ik(p, sd, (g * .222 + p.loc[0], .005, 1.055), (g, .55, .1), ((-g * .55, -.62, -.55), (g * .3, .75, -.6)))
        return p
    C['hips'] = loop(4.6, 8, akimbo)

    def phone(f):
        p = look(stand(.8 * sn(f), sn(f, 2)), 8 * sn(f, 1, .3) - 4, 3 + 3 * sn(f, 2, .2))
        o = fk(p)
        e = at(o, 'head', (-.140, -.032, 1.540))
        hd = o['head'][0]
        ik(p, 'R', e, (-.32, -.26, -1), (hd @ np.array((.20, .42, .90)), hd @ np.array((.15, .9, -.4))))
        p.r['fingers_R'] = Ra((0, -1, 0), 30)
        return p
    C['phone'] = loop(4.4, 9, phone)

    def cower(f):
        p = Pose()
        p.loc[1] = .10
        p.r['hips'] = Rx(24)
        p.r['spine'], p.r['chest'] = Rx(20), Rx(18 + 1.5 * sn(f, 4))
        p.r['neck'], p.r['head'] = Rx(14), Rx(10) @ Rz(4 * sn(f, 2))
        leg(p, 'L', 88, 124, 24, out=5)
        leg(p, 'R', 66, 128, 48, out=6)
        p.r['thigh_L'] = Rx(-24) @ p.r['thigh_L']
        p.r['thigh_R'] = Rx(-24) @ p.r['thigh_R']
        o = fk(p)
        for sd, g in SG.items():
            ik(p, sd, at(o, 'head', (g * .085, -.015, 1.800)), (g, -.5, -.3), (o['head'][0] @ np.array((-g * .5, .85, -.1)), o['head'][0] @ np.array((-g * .5, -.3, -.8))))
        return ground(p, BODYP)
    C['cower'] = loop(1.6, 12, cower)

    def sit(f, limp=0.):
        """Sitting against something with a hand pressed to the stomach. limp: 1 when it is over."""
        p = Pose()
        b = (1 - limp) * sn(f, 2)
        p.r['hips'] = Rx(-13)
        p.r['spine'] = Rx(5 + .8 * b + 5 * limp) @ Ry(3 + 5 * limp)
        p.r['chest'] = Rx(11 + 1.7 * b + 9 * limp) @ Ry(2 + 5 * limp)
        p.r['neck'] = Rx(3 + 15 * limp)
        p.r['head'] = Rx(2 + 1.3 * (1 - limp) * sn(f) + 24 * limp) @ Ry(2 * (1 - limp) * sn(f, 1, .2) + 12 * limp)
        leg(p, 'L', 148, 133, 0, out=7, turn=6)
        leg(p, 'R', 93, 12, -62, out=9, turn=-14)
        for sd in 'LR':
            p.r['thigh_' + sd] = Rx(13) @ p.r['thigh_' + sd]
        ground(p, BODYP)
        o = fk(p)
        if limp:
            ik(p, 'R', at(o, 'thigh_R', H['shin_R'] * .30 + H['thigh_R'] * .70) + np.array((.03, -.02, .085)), (-.8, .3, -.5), ((.45, -.80, -.12), (-.3, -.3, .8)))
            ik(p, 'L', np.array((.36, .02, .055)), (.8, .5, .2), ((.35, -.90, -.05), (-.9, -.3, .1)))
        else:
            ik(p, 'R', at(o, 'chest', (-.090, -.175, 1.115)), (-.8, .2, -.6), ((1, .10, -.22), (.05, -.15, 1)))
            ik(p, 'L', at(o, 'shin_L', H['shin_L']) + np.array((.0, .035, .085)), (.9, .2, -.4), ((-.12, -.80, -.55), (-1, .05, .1)))
        p.r['fingers_R'], p.r['fingers_L'] = Ra((0, -1, 0), 22), Ra((0, 1, 0), 26)
        return p
    C['sit'] = loop(2.6, 14, sit)
    C['slump'] = loop(4.0, 2, lambda f: sit(f, 1.))

    def kneel(f):
        p = Pose()
        b = sn(f, 2)
        p.r['hips'] = Rx(12)
        p.r['spine'], p.r['chest'] = Rx(7 + .6 * b), Rx(5 + 1.1 * b)
        p.r['neck'], p.r['head'] = Rx(-4), Rx(-3) @ Rz(2 * sn(f))

        def low(q, b_):
            o = fk(q)
            return min(at(o, n, x)[2] for n, x in BODYP if n in b_)
        for hip in range(70, 110):                                          # find the height where the knee and the other foot both touch
            leg(p, 'L', hip, hip + 2, 0, out=7, turn=6)
            leg(p, 'R', -4, 88, 60, out=3)
            for sd in 'LR':
                p.r['thigh_' + sd] = Rx(-12) @ p.r['thigh_' + sd]
            if low(p, ('foot_L',)) >= low(p, ('shin_R', 'foot_R')):
                break
        ground(p, BODYP)
        o = fk(p)
        ik(p, 'L', at(o, 'shin_L', H['shin_L']) + np.array((-.01, .045, .085)), (.9, .2, -.4), ((-.35, -.85, -.40), (-1, .2, .1)))
        ik(p, 'R', np.array((-.13, -.47, .70 + .004 * b)), (-.8, .3, -.6), ((.22, -.95, -.10), (.85, .15, .45)))
        p.r['fingers_R'], p.r['fingers_L'] = Ra((0, -1, 0), 18), Ra((0, 1, 0), 26)
        return p
    C['kneel'] = loop(3.6, 10, kneel)

    # ---- one-shot moves, as keyed poses
    def crouch(k, armk=0):
        p = stand()
        p.r['hips'] = Rx(20 * k)
        p.r['spine'], p.r['chest'] = Rx(12 * k + 1.5), Rx(8 * k + 1)
        p.r['neck'] = Rx(-20 * k)
        for sd, g in SG.items():
            leg(p, sd, 62 * k + 2, 92 * k + 4, 0, out=5, turn=8)
            p.r['thigh_' + sd] = Rx(-20 * k) @ p.r['thigh_' + sd]
            arm(p, sd, -30 * k + armk, 12 + 8 * k, 20 + 20 * k)
        return ground(p)

    def air(h1, k1, h2, k2, a1, a2, out=22):
        p = Pose()
        p.r['spine'], p.r['chest'], p.r['neck'] = Rx(5), Rx(4), Rx(-6)
        leg(p, 'L', h1, k1, 30, out=4)
        leg(p, 'R', h2, k2, 34, out=4)
        arm(p, 'L', a1, out, 40)
        arm(p, 'R', a2, out, 40)
        return p
    up, tuck, fall = air(18, 34, -10, 26, -20, 34), air(46, 66, 12, 48, 18, 34, 30), air(26, 42, 4, 30, 24, 14, 44)
    for q in (up, tuck, fall):
        q.loc[2] = 0
    C['jump'] = [(0, crouch(.30)), (.07, crouch(.42, -6)), (.18, up), (.42, tuck), (.62, fall)]
    f2 = mix(fall, tuck, .25)
    C['fall'] = [(0, fall), (.3, f2), (.6, fall)]
    C['land'] = [(0, fall), (.07, crouch(.38, 12)), (.16, crouch(.52, 20)), (.34, crouch(.14)), (.50, stand())]
    s0 = stand()

    def flinch(k):
        p = stand()
        p.r['spine'] = Rx(-9 * k) @ Rz(12 * k)
        p.r['chest'] = Rx(-12 * k) @ Rz(16 * k)
        p.r['neck'], p.r['head'] = Rx(10 * k), Rx(12 * k) @ Rz(-14 * k)
        arm(p, 'L', 24 * k, 7 + 22 * k, 17 + 55 * k)
        arm(p, 'R', -18 * k, 7 + 26 * k, 17 + 40 * k)
        leg(p, 'L', 2 + 10 * k, 4 + 22 * k, 0, out=4, turn=8)
        leg(p, 'R', 2 - 8 * k, 4 + 12 * k, 12 * k, out=5, turn=8)
        return ground(p)
    C['hit'] = [(0, s0), (.06, flinch(1)), (.15, flinch(.75)), (.40, s0)]

    def lie(pitch, y, legs, armsv, head=(0, 0), sp=0, roll=0, pts=BODYP, ch=0):
        p = Pose()
        p.loc[1] = y
        p.r['hips'] = Rz(roll) @ Rx(pitch)
        p.r['spine'], p.r['chest'] = Rx(sp), Rx(sp * .7) @ Rz(ch)
        p.r['neck'], p.r['head'] = Rx(head[0] * .5) @ Rz(head[1] * .4), Rx(head[0] * .5) @ Rz(head[1] * .6)
        for sd, (hip, knee, pit, out) in zip('LR', legs):
            g = SG[sd]
            p.r['thigh_' + sd], p.r['shin_' + sd], p.r['foot_' + sd] = Rx(-hip) @ Ry(-g * out) @ Rz(g * 14), Rx(knee), Rx(pit)
        for sd, v in zip('LR', armsv):
            arm(p, sd, *v)
        return ground(p, pts)
    C['die_a'] = [
        (0, s0),
        (.08, lie(-6, .02, ((4, 10, -4, 3), (6, 14, -4, 4)), ((38, 34, 60), (30, 38, 66)), (14, 8), -14)),
        (.26, lie(-16, .10, ((22, 46, 0, 5), (12, 40, 6, 7)), ((62, 40, 52), (44, 52, 58)), (-16, 14), -12)),
        (.50, lie(-46, .28, ((52, 74, 4, 8), (38, 66, 10, 10)), ((70, 50, 40), (52, 62, 44)), (-26, 16), 4)),
        (.74, lie(-82, .50, ((46, 62, 10, 10), (30, 44, 14, 14)), ((40, 66, 34), (14, 74, 40)), (-18, 22), 3)),
        (.86, lie(-86, .54, ((38, 50, 14, 12), (22, 30, 18, 16)), ((4, 70, 40), (-12, 76, 46)), (10, 26), -2)),
        (1.10, lie(-88, .56, ((26, 44, 20, 14), (5, 9, 26, 18)), ((-14, 62, 44), (-16, 78, 58)), (2, 34), 0)),
        (1.35, lie(-88, .56, ((24, 42, 22, 15), (4, 7, 30, 19)), ((-15, 60, 42), (-17, 78, 60)), (2, 38), 0)),
    ]
    C['die_b'] = [
        (0, s0),
        (.09, lie(8, -.02, ((14, 22, -2, 3), (6, 18, 4, 4)), ((26, 12, 92), (22, 14, 98)), (16, 0), 18)),
        (.32, lie(10, -.05, ((42, 84, 8, 5), (30, 78, 16, 6)), ((20, 16, 84), (26, 12, 90)), (24, -6), 20, roll=6)),
        (.52, lie(6, -.09, ((8, 96, 44, 6), (2, 92, 50, 7)), ((16, 18, 70), (30, 14, 72)), (30, -10), 22, roll=10)),
        (.80, lie(46, -.34, ((2, 62, 46, 7), (-2, 52, 50, 8)), ((34, 30, 60), (62, 34, 50)), (10, -24), 10, roll=14)),
        (.98, lie(84, -.58, ((-2, 22, 46, 9), (0, 14, 50, 10)), ((66, 46, 66), (110, 44, 48)), (-10, -52), -2, roll=17)),
        (1.12, lie(88, -.60, ((3, 14, 52, 11), (-2, 8, 54, 12)), ((40, 44, 70), (118, 46, 52)), (-6, -62), 0, roll=18)),
        (1.35, lie(88, -.60, ((4, 18, 52, 12), (-2, 6, 56, 13)), ((34, 42, 74), (118, 46, 54)), (-6, -66), 0, roll=18)),
    ]

    # ---- write the keys
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    bpy.context.scene.render.fps = FPS
    pb = rig.pose.bones
    M = {b: rig.data.bones[b].matrix_local.to_3x3() for b in ORDER}
    ad = rig.animation_data_create()
    acts = []
    for name, keys in C.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ad.action = act
        last = {}
        for b in ORDER:
            if b in ('root', 'jaw'):
                continue
            pb[b].rotation_mode = 'QUATERNION'
            moving = any(b in p.r for _, p in keys)
            for i, (t, p) in enumerate(keys):
                if not moving and 0 < i < len(keys) - 1:
                    continue
                R = Matrix(p.r.get(b, I3).tolist())
                q = (M[b].inverted() @ R @ M[b]).to_quaternion()
                if b in last and last[b].dot(q) < 0:
                    q.negate()
                last[b] = q
                pb[b].rotation_quaternion = q
                pb[b].keyframe_insert('rotation_quaternion', frame=t * FPS)
                if b == 'hips':
                    pb[b].location = M[b].inverted() @ Vector(p.loc.tolist())
                    pb[b].keyframe_insert('location', frame=t * FPS)
        acts.append(act)
        INFO.setdefault(name, {})['dur'] = keys[-1][0]
    ad.action = None
    for act in acts:
        tr = ad.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, 0, act)
        if hasattr(st, 'action_slot') and act.slots:
            st.action_slot = act.slots[0]
        tr.mute = True
    for b in ORDER:
        pb[b].rotation_quaternion = (1, 0, 0, 0)
        pb[b].location = (0, 0, 0)
    rig['clips'] = json.dumps(INFO)
    print('CLIPS', json.dumps(INFO))
