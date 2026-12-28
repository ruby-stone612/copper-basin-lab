// Skinned people: samples the Blender clips, blends them, then layers aiming, arm IK, head turning and speech on top.
// Works in character space on plain arrays and writes the bone texture directly, so no Bone objects are updated per frame.
import * as THREE from 'three';
import { BODY, GUNS, HOLD, RENDER } from './config.js';
import { meshesOf } from './assets.js';

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const UPPER = new Set(['spine', 'chest', 'neck', 'head', 'jaw', 'shoulder_L', 'shoulder_R', 'upperarm_L', 'upperarm_R', 'forearm_L', 'forearm_R', 'hand_L', 'hand_R', 'fingers_L', 'fingers_R', 'tips_L', 'tips_R']);
const RIG_ORDER = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', ...['L', 'R'].flatMap((s) => ['shoulder_', 'upperarm_', 'forearm_', 'hand_', 'fingers_', 'thigh_', 'shin_', 'foot_'].map((b) => b + s)), 'tips_L', 'tips_R'];   // as in tools/rig.py
const STRIDE_BONES = ['thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'upperarm_L', 'upperarm_R'];

// ---------------------------------------------------------------- small quaternion helpers on [x,y,z,w] slices
const mul = (o, i, a, ai, b, bi) => {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[i] = ax * bw + aw * bx + ay * bz - az * by; o[i + 1] = ay * bw + aw * by + az * bx - ax * bz; o[i + 2] = az * bw + aw * bz + ax * by - ay * bx; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
const turn = (o, i, q, qi, x, y, z) => {
  const a = q[qi], b = q[qi + 1], c = q[qi + 2], w = q[qi + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[i] = x + w * tx + b * tz - c * ty; o[i + 1] = y + w * ty + c * tx - a * tz; o[i + 2] = z + w * tz + a * ty - b * tx;
};
const mix = (o, i, a, ai, b, bi, t) => {
  const s = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -t : t, r = 1 - t;
  const x = a[ai] * r + b[bi] * s, y = a[ai + 1] * r + b[bi + 1] * s, z = a[ai + 2] * r + b[bi + 2] * s, w = a[ai + 3] * r + b[bi + 3] * s, l = 1 / Math.hypot(x, y, z, w);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
};
const axis = (v, a) => { const s = Math.sin(a / 2); return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; };
const pre = (q, i, r) => mul(q, i, r, 0, q.slice(i, i + 4), 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), tq = new THREE.Quaternion(), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), eul = new THREE.Euler();

// Rotation that carries the frame (d0, n0) onto (d, n); d is kept exact, n as close as possible.
function frame(d0, n0, d, n) {
  const set = (m, a, b) => { const c = norm(cross(a, b)), e = cross(c, a); m.makeBasis(vx.fromArray(a), vy.fromArray(e), vz.fromArray(c)); };
  set(mA, d0, n0); set(mB, d, n);
  tq.setFromRotationMatrix(mB.multiply(mA.transpose()));
  return [tq.x, tq.y, tq.z, tq.w];
}

const conj = (q, i) => [-q[i], -q[i + 1], -q[i + 2], q[i + 3]];
const TIPS = ['tips_L', 'tips_R'];

// The skeleton everybody shares, with all the movements. person() gives the same skeleton the proportions of one body.
export class Rig {
  constructor(pack) {
    const M = pack.meta, m = M.names.length;
    this.names = M.names.concat(TIPS); const n = this.n = this.names.length;
    this.index = {}; this.names.forEach((b, i) => { this.index[b] = i; });
    this.parent = this.names.map((b, i) => (i < m ? (M.parent[i] ? this.index[M.parent[i]] : -1) : this.index['fingers_' + b.slice(-1)]));
    this.order = this.names.map((_, i) => i).sort((p, q) => this.depth(p) - this.depth(q));
    this.lp = new Float32Array(n * 3); this.lq = new Float32Array(n * 4); this.bq = M.bq; this.bp = M.bp;
    for (let i = 0; i < m; i++) { this.lp.set(M.lp[i], i * 3); this.lq.set(M.lq[i], i * 4); }
    for (const t of TIPS) { const i = this.index[t]; this.lp.set([0, 0.042, 0], i * 3); this.lq[i * 4 + 3] = 1; }
    this.dummies = this.names.map(() => new THREE.Bone());
    this.rq = new Float32Array(n * 4); this.rp = new Float32Array(n * 3); this.hipK = 0; this.fk(this.lq, null, this.rq, this.rp, null);
    this.rp0 = this.rp; this.lp0 = this.lp; this.measure(); this.armK = 1; this.pivY = 1.40; this.ear = BODY.phoneAt;
    // hands hang a little closed; the finger tips have no track of their own in the clips
    this.lazy = {}; for (const s of ['L', 'R']) { const f = this.index['fingers_' + s] * 4, q = [0, 0, 0, 1], o = [0, 0, 0, 1]; mul(q, 0, conj(this.rq, f), 0, axis(this.arm[s].curl, 0.42), 0); mul(o, 0, q, 0, this.rq, f); this.lazy['tips_' + s] = o; }
    this.clips = {};
    for (const k of Object.keys(M.clips)) {
      const i = M.clips[k], raw = pack.get('clip.' + k + '.q'), h = pack.get('clip.' + k + '.h'), q = new Float32Array(i.n * n * 4);
      for (let f = 0; f < i.n; f++) { for (let j = 0; j < m * 4; j++) q[f * n * 4 + j] = raw[f * m * 4 + j] / 32767; TIPS.forEach((t) => q.set(this.lazy[t], (f * n + this.index[t]) * 4)); }
      this.clips[k] = { n: i.n, dur: i.dur, q, h, speed: i.speed };
    }
  }

  // rest frames used by the arm solver
  measure() {
    this.arm = {};
    for (const s of ['L', 'R']) {
      const at = (b) => Array.from(this.rp.subarray(this.index[b + '_' + s] * 3, this.index[b + '_' + s] * 3 + 3)), S = at('upperarm'), E = at('forearm'), W = at('hand');
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], side = s === 'L' ? 1 : -1, d = [side * Math.SQRT1_2, -Math.SQRT1_2, 0], u = norm(sub(E, S)), f = norm(sub(W, E));
      this.arm[s] = { l1: Math.hypot(...sub(E, S)), l2: Math.hypot(...sub(W, E)), u, f, n: norm(cross(d, Z)), d, t: Z, curl: norm(cross(d, s === 'L' ? cross(d, Z) : cross(Z, d))), S };
    }
  }

  // joints: where this body has its joints, in Blender's axes, in the order of tools/rig.py.
  person(info) {
    const r = Object.create(this), n = this.n, v = [0, 0, 0]; r.rp = new Float32Array(n * 3); r.lp = new Float32Array(n * 3); r.inv = []; r.inverses = [];
    RIG_ORDER.forEach((b, k) => { const j = info.joints[k]; r.rp.set([j[0], j[2], -j[1]], this.index[b] * 3); });
    for (let i = 0; i < n; i++) {
      const p = this.parent[i], from = p < 0 ? this.bp : r.rp.subarray(p * 3, p * 3 + 3), q = p < 0 ? [-this.bq[0], -this.bq[1], -this.bq[2], this.bq[3]] : conj(this.rq, p * 4);
      turn(v, 0, q, 0, r.rp[i * 3] - from[0], r.rp[i * 3 + 1] - from[1], r.rp[i * 3 + 2] - from[2]); r.lp.set(v, i * 3);
      const m = new THREE.Matrix4().compose(vx.fromArray(r.rp, i * 3), tq.fromArray(this.rq, i * 4), vy.set(1, 1, 1)).invert(); r.inverses.push(m); r.inv.push(m.elements.slice());
    }
    r.measure();
    const H = this.index.hips * 3, T = this.index.thigh_L * 3 + 1; r.hipK = r.rp[T] / this.rp0[T];
    r.armK = (r.arm.R.l1 + r.arm.R.l2) / (this.arm.R.l1 + this.arm.R.l2); r.pivY = r.arm.R.S[1] - 0.025; r.headY = r.rp[this.index.head * 3 + 1] + 0.07; r.height = info.height;
    if (info.ear) r.ear = [-info.ear[0] - 0.014, info.ear[2] - 0.004, -info.ear[1] + 0.02]; else r.ear = [-0.098, r.rp[this.index.head * 3 + 1] + 0.05, 0.0];
    // the clips move the hips of the shared skeleton: this body starts from its own hips and moves in proportion to its legs
    r.hip0 = [this.lp0[H], this.lp0[H + 1], this.lp0[H + 2]]; r.hip1 = [r.lp[H], r.lp[H + 1], r.lp[H + 2]];
    return r;
  }

  depth(i) { let d = 0; while (this.parent[i] >= 0) { i = this.parent[i]; d++; } return d; }

  sample(clip, u, q, h) {                             // u is 0..1 through the clip
    const f = clamp(u, 0, 1) * (clip.n - 1), a = Math.min(clip.n - 2, Math.floor(f)), t = f - a, w = this.n * 4, k = this.hipK;
    for (let i = 0; i < w; i += 4) mix(q, i, clip.q, a * w + i, clip.q, (a + 1) * w + i, t);
    for (let i = 0; i < 3; i++) { h[i] = clip.h[a * 3 + i] + (clip.h[(a + 1) * 3 + i] - clip.h[a * 3 + i]) * t; if (k) h[i] = this.hip1[i] + (h[i] - this.hip0[i]) * k; }
  }

  // Forward kinematics. extra maps a bone index to a rotation applied in character space.
  fk(q, h, oq, op, extra) {
    const v = [0, 0, 0], hips = this.index.hips;
    for (const i of this.order) {
      const p = this.parent[i], l = i * 3, src = h && i === hips ? h : null, x = src ? src[0] : this.lp[l], y = src ? src[1] : this.lp[l + 1], z = src ? src[2] : this.lp[l + 2];
      if (p < 0) { mul(oq, i * 4, this.bq, 0, q, i * 4); turn(v, 0, this.bq, 0, x, y, z); op[l] = this.bp[0] + v[0]; op[l + 1] = this.bp[1] + v[1]; op[l + 2] = this.bp[2] + v[2]; } else {
        mul(oq, i * 4, oq, p * 4, q, i * 4); turn(v, 0, oq, p * 4, x, y, z);
        op[l] = op[p * 3] + v[0]; op[l + 1] = op[p * 3 + 1] + v[1]; op[l + 2] = op[p * 3 + 2] + v[2];
      }
      if (extra && extra[i]) pre(oq, i * 4, extra[i]);
    }
  }
}

// ---------------------------------------------------------------- guns held by people
export function makeGun(assets, kind) {
  const { nodes, mats } = assets, root = new THREE.Group(), body = new THREE.Group(), src = nodes['W_' + kind], parts = { root, body, kind };
  body.scale.setScalar(GUNS.scale); root.add(body);
  const clone = (n) => { const o = new THREE.Mesh(meshesOf(n)[0].geometry, mats.palette); o.castShadow = true; o.receiveShadow = true; return o; };
  parts.mesh = clone(src); body.add(parts.mesh);
  for (const c of src.children) {
    if (c.isMesh && c.userData.part) { const o = clone(c); o.position.copy(c.position); o.quaternion.copy(c.quaternion); o.userData.home = c.position.clone(); o.userData.travel = c.userData.travel || 0; parts[c.userData.part] = o; body.add(o); }
    for (const tag of ['muzzle', 'eject', 'fore']) if (c.name.startsWith(tag)) parts[tag] = c.position.clone().multiplyScalar(GUNS.scale);
  }
  const f = nodes.W_flash;
  if (!assets.flashMat) assets.flashMat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, color: new THREE.Color(5, 4, 3) });
  parts.flash = new THREE.Mesh(meshesOf(f)[0].geometry, assets.flashMat); parts.flash.position.copy(parts.muzzle).divideScalar(GUNS.scale); parts.flash.visible = false; body.add(parts.flash);
  return parts;
}

export class Actor {
  constructor(G, name, opt = {}) {
    const fig = this.figure = G.figures[name], rig = this.rig = fig.rig, n = rig.n;
    this.G = G; this.name = name; this.group = new THREE.Group(); this.group.name = 'actor_' + name;
    const sk = new THREE.Skeleton(rig.dummies, rig.inverses); sk.computeBoneTexture(); sk.update = () => {}; sk.frame = -1;
    const skin = (geo, mat) => { const m = new THREE.SkinnedMesh(geo, mat); m.bindMode = 'detached'; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); m.skeleton = sk; this.group.add(m); return m; };
    this.mesh = skin(fig.near, fig.mat); this.hair = fig.hair ? skin(fig.hair, fig.hairMat) : null; this.band = fig.band ? skin(fig.band, fig.mat) : null; if (this.band) this.band.visible = false;
    this.parts = [this.mesh, this.hair, this.band].filter(Boolean); this.isFar = false; this.on = true; this.masked = false;
    this.scale = opt.scale || 1; this.group.scale.setScalar(this.scale);
    G.scene.add(this.group);
    this.pose = new Float32Array(n * 4); this.tmp = new Float32Array(n * 4); this.tmp2 = new Float32Array(n * 4); this.h = [0, 0, 0]; this.h2 = [0, 0, 0]; this.h3 = [0, 0, 0];
    this.q = new Float32Array(n * 4); this.p = new Float32Array(n * 3); this.extra = new Array(n).fill(null);
    this.guns = {}; this.phones = {}; this.reset();
  }

  reset() {
    this.pos = this.pos || new THREE.Vector3(); this.vel = this.vel || new THREE.Vector3(); this.pos.set(0, 0, 0); this.vel.set(0, 0, 0);
    this.yaw = 0; this.base = 'idle'; this.baseT = this.G.rng.next() * 4; this.prev = null; this.prevW = 0; this.phase = 0; this.move = 0; this.runW = 0; this.strafe = 0; this.back = false; this.panic = 0;
    this.action = null; this.oldAction = null; this.air = false; this.dead = false; this.armed = 0; this.gun = null; this.aim = 0; this.aimOn = false; this.aimPitch = 0; this.aimYaw = 0; this.runHold = 0;
    this.lookAt = null; this.lookY = 0; this.lookP = 0; this.talk = false; this.mouth = -1; this.jaw = 0; this.kick = { p: 0, v: 0, f: 0, fv: 0, s: 0, sv: 0 }; this.reload = -1; this.slide = 0; this.lean = [0, 0]; this.onStep = null; this.sink = 0; this.skip = 0; this.count = 0; this.ready = false; this.flinch = 0; this.pump = -1;
    for (const k of Object.keys(this.guns)) this.guns[k].root.visible = false;
    this.setGun(null); this.group.visible = true; this.phoneKind = 'mobile';
  }

  dispose() { this.G.scene.remove(this.group); this.mesh.skeleton.dispose(); }
  get headY() { return this.rig.headY; }

  setGun(kind) {
    if (this.gun && this.gun.kind === kind) return;
    if (this.gun) this.gun.root.visible = false;
    if (!kind) { this.gun = null; return; }
    if (!this.guns[kind]) { this.guns[kind] = makeGun(this.G.assets, kind); this.group.add(this.guns[kind].root); }
    this.gun = this.guns[kind]; this.gun.root.visible = true;
  }

  play(base) { if (base === this.base) return; this.prev = this.base; this.prevT = this.baseT; this.prevW = 1; this.base = base; this.baseT = 0; }

  act(name, o = {}) {
    const c = this.rig.clips[name];
    this.oldAction = this.action && this.action.w > 0.01 ? this.action : null;
    this.action = { name, clip: c, t: 0, rate: o.rate || 1, fade: o.fade || 0.12, hold: !!o.hold, upper: !!o.upper, w: 0, gain: o.gain || 1 };
  }

  stopAction() { if (this.action) this.action.hold = false, this.action.t = Math.max(this.action.t, this.action.clip.dur - this.action.fade); }

  // Called every frame. far actors update less often.
  update(dt, stride = 1) {
    this.skip += dt;
    if (++this.count % stride !== 0 && this.ready) { this.place(); return; }
    dt = this.skip; this.skip = 0; this.ready = true;
    const { rig, extra } = this, C = rig.clips, B = BODY;
    const speed = Math.hypot(this.vel.x, this.vel.z);

    // --- legs: idle, walk and run, blended by speed and kept in step with each other
    const moveGoal = this.air || this.dead ? 0 : clamp((speed - B.walkFrom) / (B.walkFull - B.walkFrom), 0, 1), k = 1 - Math.exp(-B.blendRate * dt);
    this.move += (moveGoal - this.move) * k;
    this.runW += (clamp((speed - B.runFrom) / (B.runFull - B.runFrom), 0, 1) - this.runW) * k;
    let rel = speed > 0.15 ? wrap(Math.atan2(this.vel.x, this.vel.z) - this.yaw) : 0, back = false;
    if (Math.abs(rel) > (this.back ? 1.35 : 1.75)) { rel = wrap(rel + Math.PI); back = true; }
    this.back = back; rel = clamp(rel, -B.hipTurn, B.hipTurn); this.strafe += clamp(rel - this.strafe, -6 * dt, 6 * dt);     // no wrap here: the short way round would lead through the spine
    const run = this.panic ? C.panic : C.run, rate = (1 - this.runW) * speed / C.walk.speed / C.walk.dur + this.runW * speed / (run.speed || C.run.speed) / run.dur;
    const gain = 1 + clamp((speed - B.runFull - 0.6) * B.strideGain, 0, B.strideMax), last = this.phase;
    this.phase = (this.phase + (back ? -1 : 1) * rate / gain * dt + 1) % 1;
    if (this.onStep && this.move > 0.5) for (const s of [0.02, 0.52]) if ((last < s && this.phase >= s && this.phase - last < 0.5) || (last > this.phase && (s >= last || s <= this.phase) && last - this.phase > 0.5)) this.onStep(this.runW > 0.5, s < 0.5);

    const base = C[this.base]; this.baseT = (this.baseT + dt) % base.dur;
    rig.sample(base, this.baseT / base.dur, this.pose, this.h);
    if (this.prevW > 0) {
      const p = C[this.prev]; this.prevT = (this.prevT + dt) % p.dur; this.prevW = Math.max(0, this.prevW - dt * 3.2);
      rig.sample(p, this.prevT / p.dur, this.tmp, this.h2); this.blend(this.tmp, this.h2, this.prevW * this.prevW * (3 - 2 * this.prevW), null);
    }
    if (this.move > 0.01) {
      rig.sample(C.walk, this.phase, this.tmp, this.h2);
      if (this.runW > 0.01) {
        rig.sample(run, this.phase, this.tmp2, this.h3);
        if (gain > 1.01) for (const b of STRIDE_BONES) { const i = rig.index[b] * 4; mix(this.tmp2, i, this.pose, i, this.tmp2, i, gain); }
        for (let i = 0; i < rig.n * 4; i += 4) mix(this.tmp, i, this.tmp, i, this.tmp2, i, this.runW);
        for (let i = 0; i < 3; i++) this.h2[i] += (this.h3[i] - this.h2[i]) * this.runW;
      }
      this.blend(this.tmp, this.h2, this.move, null);
    }

    // --- one-shot actions
    const a = this.action;
    if (a) {
      a.t += dt * a.rate;
      const end = a.clip.dur, out = a.hold ? 1 : clamp((end - a.t) / a.fade, 0, 1);
      a.w = Math.min(clamp(a.t / a.fade, 0, 1), out) * a.gain;
      if (this.oldAction && a.t < a.fade) { const o = this.oldAction; rig.sample(o.clip, Math.min(1, o.t / o.clip.dur), this.tmp, this.h2); this.blend(this.tmp, this.h2, o.w, o.upper ? UPPER : null); }
      if (a.w > 0) { rig.sample(a.clip, Math.min(1, a.t / end), this.tmp, this.h2); this.blend(this.tmp, this.h2, a.w, a.upper ? UPPER : null); }
      if (!a.hold && a.t >= end) this.action = null;
    }

    // --- body turns that sit on top of the clips
    extra.fill(null);
    const I = rig.index, aimGoal = this.aimOn && this.gun && !this.dead ? 1 : 0;
    this.aim += clamp(aimGoal - this.aim, -dt * 6, dt * 7.5);
    this.armed += clamp((this.gun && !this.dead ? 1 : 0) - this.armed, -dt * 6, dt * 5);
    this.runHold += ((this.move > 0.6 && speed > PACE && !this.aimOn ? 1 : 0) - this.runHold) * (1 - Math.exp(-8 * dt));
    const st = this.strafe * this.move, sm = this.aim * this.aim * (3 - 2 * this.aim), yawOff = this.aim > 0 ? clamp(wrap(this.aimYaw - this.yaw), -1.3, 1.3) * sm : 0, pit = this.aimPitch * sm;
    const lean = axis(X, this.lean[0]), roll = axis(Z, this.lean[1]), hq = [0, 0, 0, 1];
    mul(hq, 0, lean, 0, roll, 0); extra[I.hips] = [0, 0, 0, 1]; mul(extra[I.hips], 0, hq, 0, axis(Y, st), 0);
    const share = (b, y, p) => { const e = [0, 0, 0, 1]; mul(e, 0, axis(Y, y), 0, axis([Math.cos(yawOff), 0, -Math.sin(yawOff)], -p), 0); extra[b] = e; };
    // rotations are applied from the parent outwards, so every bone adds its own part of the total
    share(I.spine, -st * 0.55 + yawOff * 0.45, pit * 0.25); share(I.chest, -st * 0.45 + yawOff * 0.55, pit * 0.35 - this.kick.p * 0.5);

    // --- head
    let ly = 0, lp = 0;
    if (this.lookAt && !this.dead) {
      const dx = this.lookAt.x - this.pos.x, dy = this.lookAt.y - (this.pos.y + B.headY * this.scale), dz = this.lookAt.z - this.pos.z, lim = B.lookMax * Math.PI / 180;
      ly = wrap(Math.atan2(dx, dz) - this.yaw); lp = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.6); if (Math.abs(ly) > 2.1) ly = lp = 0; ly = clamp(ly, -lim, lim);
    } else if (this.aim > 0.01) { ly = 0; lp = pit * 0.4; }
    const lk = 1 - Math.exp(-7 * dt); this.lookY += (ly - this.lookY) * lk; this.lookP += (lp - this.lookP) * lk;
    const f = this.flinch = Math.max(0, this.flinch - dt * 4);
    share(I.neck, this.lookY * 0.4, this.lookP * 0.35 - f * 0.25); share(I.head, this.lookY * 0.6, this.lookP * 0.65 - f * 0.3);

    rig.fk(this.pose, this.h, this.q, this.p, extra);

    // --- jaw
    const open = B.jawOpen * this.figure.jaw, want = this.talk && this.mouth >= 0 ? this.mouth * open * 1.2 : this.talk ? (0.25 + 0.75 * Math.abs(Math.sin(this.G.time * B.jawRate) * Math.sin(this.G.time * 5.3 + 1))) * open : 0; this.jaw += (want - this.jaw) * (1 - Math.exp(-22 * dt));
    if (this.jaw > 0.05) { const v = [0, 0, 0]; turn(v, 0, this.q, I.head * 4, 0, 0, 0); this.preBone(I.jaw, axis(this.headAxis(I.head), this.jaw * Math.PI / 180)); }

    if (this.gun) this.holdGun(dt, yawOff, pit, sm);
    this.holdPhone();
    this.writeBones();
    this.place();
  }

  show(on) { this.on = on; this.dress(); if (this.gun) this.gun.root.visible = on; }

  // Which pieces are drawn: far away the light body does the work alone, and a scarf only shows while it is worn.
  dress() { const f = this.figure; this.mesh.visible = this.on; if (this.hair) this.hair.visible = this.on && (!this.isFar || !!f.farHair); if (this.band) this.band.visible = this.on && this.masked; }

  // Pull the scarf up over the face, or take it down again.
  mask(on) { if (this.band && this.masked !== on) { this.masked = on; this.dress(); } }

  castShadows(on) { for (const m of this.parts) m.castShadow = on; }

  headAxis(i) {                                        // the character's side axis as currently carried by a bone
    const r = this.rig, inv = [-r.rq[i * 4], -r.rq[i * 4 + 1], -r.rq[i * 4 + 2], r.rq[i * 4 + 3]], d = [0, 0, 0, 1], v = [0, 0, 0];
    mul(d, 0, this.q, i * 4, inv, 0); turn(v, 0, d, 0, 1, 0, 0); return v;
  }

  preBone(i, rot) { pre(this.q, i * 4, rot); }

  // A phone between ear and mouth, for anybody who is on a call. It moves with the head.
  holdPhone() {
    const on = this.base === 'phone' && !this.gun && this.move < 0.2 && this.prevW < 0.45 && !this.dead, r = this.rig, i = r.index.head, j = i * 3;
    if (this.phone && (!on || this.phone.kind !== this.phoneKind)) this.phone.visible = false; if (!on) return;
    if (!this.phones[this.phoneKind]) { const m = new THREE.Mesh(meshesOf(this.G.assets.nodes['P_' + this.phoneKind])[0].geometry, this.G.assets.mats.palette); m.kind = this.phoneKind; m.castShadow = true; this.group.add(m); this.phones[this.phoneKind] = m; }
    this.phone = this.phones[this.phoneKind];
    const inv = [-r.rq[i * 4], -r.rq[i * 4 + 1], -r.rq[i * 4 + 2], r.rq[i * 4 + 3]], d = [0, 0, 0, 1], v = [0, 0, 0]; mul(d, 0, this.q, i * 4, inv, 0); turn(v, 0, d, 0, r.ear[0] - r.rp[j], r.ear[1] - r.rp[j + 1], r.ear[2] - r.rp[j + 2]);
    this.phone.position.set(v[0] + this.p[j], v[1] + this.p[j + 1], v[2] + this.p[j + 2]); this.phone.quaternion.fromArray(d).multiply(EAR_TURN); this.phone.visible = true;
  }

  blend(q, h, w, mask) {
    const { rig, pose } = this;
    for (let i = 0; i < rig.n; i++) if (!mask || mask.has(rig.names[i])) mix(pose, i * 4, pose, i * 4, q, i * 4, w);
    if (!mask) for (let i = 0; i < 3; i++) this.h[i] += (h[i] - this.h[i]) * w;
  }

  // The gun leads and the arms follow: place the gun from the hold pose, recoil and reload motion, then reach for it.
  holdGun(dt, yawOff, pit, sm) {
    const { rig, gun, kick } = this, H = HOLD[gun.kind], I = rig.index, D = Math.PI / 180, S = GUNS.spring;
    for (const [p, v] of [['p', 'v'], ['f', 'fv'], ['s', 'sv']]) { kick[v] += (-S.k * kick[p] - S.d * kick[v]) * dt; kick[p] += kick[v] * dt; }
    const lerp3 = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t), quat = (a) => tq.setFromEuler(eul.set(a[3] * D, a[4] * D, a[5] * D, 'YXZ')).toArray();
    const low = lerp3(H.ready, H.run, this.runHold), lq = [0, 0, 0, 1], gq = [0, 0, 0, 1];
    mix(lq, 0, quat(H.ready), 0, quat(H.run), 0, this.runHold);
    let gp = lerp3(low, H.aim, sm); mix(gq, 0, lq, 0, quat(H.aim), 0, sm);
    if (sm < 1) gp[1] += Math.sin(this.G.time * 1.7) * 0.004 * (1 - sm) + Math.sin(this.phase * 12.566) * 0.02 * this.move * (1 - sm);
    // reload: tip the gun up and in
    let re = 0;
    if (this.reload >= 0) { re = Math.sin(Math.min(1, this.reload * 1.02) * Math.PI) ** 0.6; gp = [gp[0] + 0.02 * re, gp[1] - 0.10 * re, gp[2] - 0.07 * re]; mul(gq, 0, gq.slice(), 0, quat([0, 0, 0, -28 * re, 18 * re, 24 * re]), 0); }
    gp[2] -= kick.p; mul(gq, 0, gq.slice(), 0, axis(X, -kick.f), 0); mul(gq, 0, gq.slice(), 0, axis(Y, kick.s), 0);
    // carry it with the chest: pivot at the base of the neck. Shorter arms hold it closer.
    gp = [gp[0] * rig.armK, rig.pivY + (gp[1] - 1.40) * rig.armK, gp[2] * rig.armK];
    const chest = I.chest * 3, off = [this.p[chest] - rig.rp[chest], this.p[chest + 1] - rig.rp[chest + 1], this.p[chest + 2] - rig.rp[chest + 2]], piv = [0, rig.pivY, 0], turnQ = [0, 0, 0, 1], v = [0, 0, 0];
    mul(turnQ, 0, axis(Y, yawOff), 0, axis(X, -pit), 0); turn(v, 0, turnQ, 0, gp[0] - piv[0], gp[1] - piv[1], gp[2] - piv[2]);
    const pos = [v[0] + piv[0] + off[0], v[1] + piv[1] + off[1] * 0.9, v[2] + piv[2] + off[2]], rot = [0, 0, 0, 1]; mul(rot, 0, turnQ, 0, gq, 0);
    gun.root.position.fromArray(pos); gun.root.quaternion.fromArray(rot);

    const at = (p) => { const o = [0, 0, 0]; turn(o, 0, rot, 0, p[0], p[1], p[2]); return [o[0] + pos[0], o[1] + pos[1], o[2] + pos[2]]; }, dir = (d) => { const o = [0, 0, 0]; turn(o, 0, rot, 0, d[0], d[1], d[2]); return norm(o); };
    const g = H.grip, w = this.armed;
    this.reach('R', at(g), dir([g[3], g[4], g[5]]), dir(H.thumb || [0.12, 1, 0.1]), [-0.55, -1, -0.35], w, 64);
    // left hand: on the fore-end, or fetching a magazine or shell
    let lt = at([gun.fore.x + H.fore[0], gun.fore.y + H.fore[1], gun.fore.z + H.fore[2] - this.pumpAmount * 0.095]), ld = dir([H.fore[3], H.fore[4], H.fore[5]]), th = dir(H.foreThumb), lw = w;
    if (this.reload >= 0) {
      const u = this.reload, M = H.mag, mag = at([M[0], M[1] - 0.02, M[2] - 0.02]), belt = [0.17 * rig.armK, rig.pivY - 0.40, 0.09], e = (a, b) => { const t = clamp((u - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      const go = e(0, 0.16), down = e(0.2, 0.42), up = e(0.46, 0.68), home = e(0.78, 0.95);
      lt = lerp3(lerp3(lerp3(lt, mag, go), belt, down), mag, up); const fore = at([gun.fore.x + H.fore[0], gun.fore.y + H.fore[1], gun.fore.z + H.fore[2]]); lt = lerp3(lt, fore, home);
      ld = norm(lerp3(ld, dir([-0.5, 0.75, 0.35]), go * (1 - home))); th = norm(lerp3(th, dir([0.2, 0.2, 1]), go * (1 - home)));
      if (gun.mag) { gun.mag.visible = u < 0.2 || u > 0.42; const drop = u < 0.2 ? go * 0.02 : (1 - up) * 0.16; gun.mag.position.copy(gun.mag.userData.home); gun.mag.position.y -= drop; }
    } else if (gun.mag) { gun.mag.visible = true; gun.mag.position.copy(gun.mag.userData.home); }
    this.reach('L', lt, ld, th, [0.5, -1, -0.2], lw, 58);
    if (gun.slide) { const back = Math.max(this.slide, this.pumpAmount); gun.slide.position.copy(gun.slide.userData.home); gun.slide.position.z -= gun.slide.userData.travel * back; }
    this.slide = Math.max(0, this.slide - dt * 16);
  }

  get pumpAmount() { return this.pump < 0 ? 0 : Math.sin(clamp(this.pump, 0, 1) * Math.PI); }

  // Two-bone arm IK to a wrist position with a given hand direction and thumb direction.
  reach(side, target, hand, thumb, pole, w, curl) {
    if (w <= 0) return;
    const { rig, q, p } = this, I = rig.index, A = rig.arm[side], u = I['upperarm_' + side], f = I['forearm_' + side], h = I['hand_' + side], fg = I['fingers_' + side], tp = I['tips_' + side];
    const S = [p[u * 3], p[u * 3 + 1], p[u * 3 + 2]], to = [target[0] - S[0], target[1] - S[1], target[2] - S[2]], L = Math.hypot(...to) || 1e-3, d = clamp(L, Math.abs(A.l1 - A.l2) + 0.02, (A.l1 + A.l2) * 0.998), dirn = [to[0] / L, to[1] / L, to[2] / L];
    const cs = (A.l1 * A.l1 + d * d - A.l2 * A.l2) / (2 * A.l1 * d), sn = Math.sqrt(Math.max(0, 1 - cs * cs)), k = dot(pole, dirn), b = norm([pole[0] - dirn[0] * k, pole[1] - dirn[1] * k, pole[2] - dirn[2] * k]);
    const E = [0, 1, 2].map((i) => S[i] + A.l1 * (dirn[i] * cs + b[i] * sn)), W = [0, 1, 2].map((i) => S[i] + dirn[i] * d), du = norm([E[0] - S[0], E[1] - S[1], E[2] - S[2]]), df = norm([W[0] - E[0], W[1] - E[1], W[2] - E[2]]), n = norm(cross(b, dirn));
    const set = (bone, rot, rest) => { const o = [0, 0, 0, 1]; mul(o, 0, rot, 0, rig.rq, rest * 4); mix(q, bone * 4, q, bone * 4, o, 0, w); };
    set(u, frame(A.u, A.n, du, n), u);
    // share the wrist twist with the forearm
    const nat = cross(n, df), along = dot(thumb, df), flat = norm([thumb[0] - df[0] * along, thumb[1] - df[1] * along, thumb[2] - df[2] * along]), tw = Math.atan2(dot(cross(nat, flat), df), dot(nat, flat)), n2 = [0, 0, 0]; turn(n2, 0, axis(df, clamp(tw, -2, 2) * 0.55), 0, n[0], n[1], n[2]);
    set(f, frame(A.f, A.n, df, n2), f);
    set(h, frame(A.d, A.t, hand, thumb), h);
    const v = [0, 0, 0];
    for (const [c, pr] of [[f, u], [h, f], [fg, h]]) { turn(v, 0, q, pr * 4, rig.lp[c * 3], rig.lp[c * 3 + 1], rig.lp[c * 3 + 2]); for (let i = 0; i < 3; i++) p[c * 3 + i] = p[pr * 3 + i] + v[i]; }
    // fingers wrap around whatever is held
    const hq = [0, 0, 0, 1], inv = [-rig.rq[h * 4], -rig.rq[h * 4 + 1], -rig.rq[h * 4 + 2], rig.rq[h * 4 + 3]]; mul(hq, 0, q, h * 4, inv, 0);
    const c1 = [0, 0, 0, 1], c2 = [0, 0, 0, 1]; const close = (b, deg) => { mul(c1, 0, axis(A.curl, deg * Math.PI / 180), 0, rig.rq, b * 4); mul(c2, 0, hq, 0, c1, 0); mix(q, b * 4, q, b * 4, c2, 0, w); };
    close(fg, curl); turn(v, 0, q, fg * 4, rig.lp[tp * 3], rig.lp[tp * 3 + 1], rig.lp[tp * 3 + 2]); for (let i = 0; i < 3; i++) p[tp * 3 + i] = p[fg * 3 + i] + v[i]; close(tp, curl + 62);
  }

  writeBones() {
    const { rig, q, p } = this, out = this.mesh.skeleton.boneMatrices;
    for (let i = 0; i < rig.n; i++) {
      const j = i * 4, x = q[j], y = q[j + 1], z = q[j + 2], w = q[j + 3], m = rig.inv[i], o = i * 16;
      const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w), r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w), r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y), t = i * 3;
      for (let c = 0; c < 4; c++) {
        const a = m[c * 4], b = m[c * 4 + 1], d = m[c * 4 + 2], e = c === 3 ? 1 : 0;
        out[o + c * 4] = r00 * a + r01 * b + r02 * d + e * p[t]; out[o + c * 4 + 1] = r10 * a + r11 * b + r12 * d + e * p[t + 1]; out[o + c * 4 + 2] = r20 * a + r21 * b + r22 * d + e * p[t + 2]; out[o + c * 4 + 3] = e;
      }
    }
    this.mesh.skeleton.boneTexture.needsUpdate = true;
  }

  place() {
    this.group.position.set(this.pos.x, this.pos.y - this.sink, this.pos.z); this.group.rotation.y = this.yaw;
    const { cam } = this.G.camera, d = cam.position.distanceTo(this.pos) * cam.fov / RENDER.fov, far = d > this.figure.detail * (this.isFar ? 0.92 : 1);
    if (far !== this.isFar) { const f = this.figure; this.isFar = far; this.mesh.geometry = far ? f.far : f.near; if (this.hair && f.farHair) this.hair.geometry = far ? f.farHair : f.hair; this.dress(); }
  }

  // Kick from a shot: metres back, degrees up, degrees sideways.
  recoil(back, flip, side) { const S = GUNS.spring.k; this.kick.v += back * Math.sqrt(S) * 2.2; this.kick.fv += flip * Math.PI / 180 * Math.sqrt(S) * 2.2; this.kick.sv += side * Math.PI / 180 * Math.sqrt(S); this.slide = 1; }

  bone(name, out) { const i = this.rig.index[name] * 3; return out.set(this.p[i], this.p[i + 1], this.p[i + 2]).multiplyScalar(this.scale).applyAxisAngle(UPV, this.yaw).add(this.pos); }

  // World position and direction of a point on the held gun.
  gunPoint(tag, out) { const g = this.gun; this.group.updateMatrixWorld(true); return g.root.localToWorld(out.copy(g[tag])); }
}
const UPV = new THREE.Vector3(0, 1, 0), PACE = 3.0;
const EAR_TURN = (() => { const z = new THREE.Vector3(...BODY.phoneDown).normalize(), y = new THREE.Vector3(1, 0, 0).addScaledVector(z, -z.x).normalize(), x = new THREE.Vector3().crossVectors(y, z); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); })();
Actor.prototype.count = 0;
