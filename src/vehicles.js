// Cars: arcade handling, collisions, damage, lights, parked cars and traffic, on the block and in the city.
// The block's own cars take two batched draws, the vans, trucks and buses (fleet.js) one more.
import * as THREE from 'three';
import { BLOCK, CARS as C, FLEET, LOOP, RENDER } from './config.js';
import { meshesOf } from './assets.js';
import { bound, heightAt, surfaceAt } from './physics.js';
import { routePath } from './fleet.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), R = Math.PI / 180;
const M = new THREE.Matrix4(), W = new THREE.Matrix4(), L = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), HIDE = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color(), P = new THREE.Vector3();
const TYPES = Object.keys(C.types), AXLES = 3;
// Where the round pieces sit that stand in for a body when things touch: more of them on a longer one.
const RINGS = {}, rings = (D) => { const k = D.len + ':' + D.wid; if (RINGS[k]) return RINGS[k]; const h = D.len / 2 - D.wid / 2, n = Math.max(3, Math.round(D.len / 2.4)); return (RINGS[k] = Array.from({ length: n }, (_, i) => h - 2 * h * i / (n - 1))); };
// Can the camera see this spot? Cars are only taken away, or put back, where it cannot.
const inView = (G, p) => { const c = G.camera.cam; V.set(p.x, 0.8, p.z); if (V.distanceToSquared(c.position) > 19600) return false; V.project(c); return V.z < 1 && Math.abs(V.x) < 1.15 && Math.abs(V.y) < 1.25 && G.physics.clear(c.position.x, c.position.y, c.position.z, p.x, 1.1, p.z); };

// A closed lane around the block as points one metre apart: straights joined by quarter circles.
export function lanePath({ at, corner, dir }) {
  const pts = [], r = at - corner, add = (x, z, bend) => pts.push({ x, z, bend });
  const sides = [[1, 0, 0, -1], [0, 1, 1, 0], [-1, 0, 0, 1], [0, -1, -1, 0]];          // travel direction and side of the block, clockwise from the north
  for (const [dx, dz, sx, sz] of sides) {
    for (let s = -corner; s < corner; s++) add(sx * at + dx * s, sz * at + dz * s, false);
    const cx = (sx + dx) * corner, cz = (sz + dz) * corner, n = Math.round(r * Math.PI / 2);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI / 2; add(cx + sx * r * Math.cos(a) + dx * r * Math.sin(a), cz + sz * r * Math.cos(a) + dz * r * Math.sin(a), true); }
  }
  if (dir < 0) pts.reverse();
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; p.yaw = Math.atan2(q.x - p.x, q.z - p.z); });
  return pts;
}

export class Car {
  constructor(sys, type, ids, dims) {
    this.sys = sys; this.G = sys.G; this.type = type; this.ids = ids; this.dims = dims; this.spec = C.types[type];
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.color = new THREE.Color(0xffffff); this.clear();
  }

  clear() {
    this.yaw = 0; this.speed = 0; this.side = 0; this.vel.set(0, 0, 0); this.steer = 0; this.spin = 0; this.roll = this.rollV = this.pitch = this.pitchV = this.heave = this.heaveV = 0; this.hp = this.maxHp = this.spec.hp; this.driver = null; this.ai = null; this.throttle = 0; this.turn = 0; this.hand = false;
    this.braking = false; this.burn = 0; this.wreck = false; this.rpm = 0; this.gear = 1; this.skid = 0; this.skidX = null; this.home = null; this.isTarget = false; this.siren = false; this.away = false; this.still = false; this.keep = false; this.bulletScale = C.bulletDamage; this.crashScale = 1; this.locked = false; this.hornT = 0; this.gp = this.gr = 0; this.idle = 0; this.crashT = 0; this.tag = null; this.shade = 1; this.frozen = false; this.lights = true; this.parkLights = this.blue = false; this.lastHit = null; this.yawRate = 0;
  }

  get alive() { return !this.wreck; }
  forward(o) { return o.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  local(x, y, z, o) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return o.set(this.pos.x + x * c + z * s, this.pos.y + y, this.pos.z - x * s + z * c); }
  doorPoint(side, o) { this.local(side * (this.dims.wid / 2 + 0.5), 0, this.dims.door[2], o); o.y = heightAt(o.x, o.z); return o; }

  damage(n, who, crash) {
    if (this.wreck || this.god) return;
    this.hp -= n; if (who) this.lastHit = who;
    if (this.hp <= this.maxHp * C.fireAt && this.burn <= 0) { this.hp = Math.min(this.hp, this.maxHp * C.fireAt); this.burn = C.burnTime; if (this.driver && this.driver.isPlayer) this.G.hud.toast('The engine is on fire. Get out!'); }
    if (this.hp <= -this.maxHp * 0.4) this.burn = Math.min(this.burn, 0.05);
    if (this.ai && !this.ai.chase && this.driver === 'ai' && !crash) this.sys.bail(this);
  }

  explode() {
    const { G } = this; this.wreck = true; this.burn = 0; this.hp = 0; this.sys.paint(this, 0x0a0a0a); this.shade = 0.1; this.lights = false; this.ai = null;
    G.fx.explosion(this.pos.x, this.pos.y + 0.4, this.pos.z); G.audio.play('boom', this.pos, { gain: 1.4 }); G.camera.shake(clamp(1.4 - G.camera.cam.position.distanceTo(this.pos) / 40, 0.15, 1));
    this.vel.y = 0; this.heaveV = 5;
    const d = this.driver; this.driver = null;
    if (d && d.isPlayer) { d.car = null; d.actor.group.visible = true; d.pos.copy(this.doorPoint(1, V)); d.shield = 0; d.hurt(999, V.set(1, 0, 0), null, 'torso'); }
    G.shots.blast(P.copy(this.pos), C.blastRadius, C.blastDamage, this.lastHit); G.npc.noise(this.pos, 60, this.lastHit);
    if (this.onWreck) this.onWreck();
  }

  // One step of the arcade model. throttle -1..1, turn -1..1 (left is positive), hand is the handbrake.
  drive(dt) {
    const S = this.spec, D = this.dims, s = Math.sin(this.yaw), c = Math.cos(this.yaw), power = this.wreck || this.burn > 0 ? 0 : 1;
    let vf = this.vel.x * s + this.vel.z * c, vs = this.vel.x * c - this.vel.z * s; const was = vf, thr = this.throttle * power;
    this.braking = false;
    if (thr > 0) { if (vf < -0.4) { vf = Math.min(0, vf + S.brake * dt); this.braking = true; } else vf += S.accel * thr * Math.max(0, 1 - (vf / S.top) ** 2) * dt; }
    else if (thr < 0) { if (vf > 0.4) { vf = Math.max(0, vf + S.brake * thr * dt); this.braking = true; } else if (vf > -S.reverse) vf += S.accel * 0.6 * thr * dt; }
    else vf -= clamp(vf, -C.engineBrake * dt, C.engineBrake * dt);
    if (this.hand || (!this.driver && Math.abs(vf) > 0.05)) { vf -= clamp(vf, -C.handbrake * dt, C.handbrake * dt); this.braking = this.hand; }
    vf -= vf * Math.abs(vf) * C.drag * dt; vf -= clamp(vf, -C.roll * dt, C.roll * dt);
    const under = surfaceAt(this.pos.x, this.pos.z); if ((under ? under !== 'asphalt' : heightAt(this.pos.x, this.pos.z) > 0.05) && Math.abs(vf) > 6) vf *= under === 'concrete' ? C.offRoadHard : C.offRoad;

    const sliding = this.hand || Math.abs(vs) > C.skidSlip, k = clamp(Math.abs(vf) / C.steerFastAt, 0, 1), slip = Math.abs(vf) > 3 ? Math.atan2(vs, Math.abs(vf)) : 0;
    const lock = S.lock || 0.62, goal = this.turn * S.steer * R * (1 + (C.steerFast - 1) * (this.ai && !this.ai.chase ? 0 : Math.sqrt(k))) + (this.driver && this.driver.isPlayer ? slip * C.counterSteer : 0);
    this.steer += clamp(goal - this.steer, -C.steerRate * dt * 0.6, C.steerRate * dt * 0.6);
    const rate = vf * Math.tan(clamp(this.steer, -lock, lock)) / (D.wf - D.wr) * (this.hand && Math.abs(vf) > 5 ? 1.45 : 1);
    this.yawRate += (rate - this.yawRate) * Math.min(1, dt * (sliding ? 5 : 14)); this.yaw = wrap(this.yaw + this.yawRate * dt);
    const grip = (sliding ? S.slideGrip : S.grip) * (1 - 0.32 * this.G.sky.wet), latBefore = vs;
    vs *= Math.exp(-grip * dt);
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    // the momentum the tyres remove sideways mostly comes back as forward speed, so slides carry
    const keep = Math.sign(vf) * Math.abs(latBefore - vs) * 0.35;
    vf += Math.abs(vf) > 2 ? keep * Math.min(1, Math.abs(latBefore) / 6) : 0;
    this.vel.x = s * vf + c * vs; this.vel.z = c * vf - s * vs;
    // turning the body turns part of the velocity with it, the rest becomes slip
    const f2 = this.vel.x * s2 + this.vel.z * c2, l2 = this.vel.x * c2 - this.vel.z * s2; this.speed = f2; this.side = l2;
    this.accF = (vf - was) / dt; this.accS = this.yawRate * vf;
    this.skid = sliding && Math.abs(vf) + Math.abs(vs) > 5 ? clamp(Math.abs(l2) / 5 + (this.hand ? 0.5 : 0), 0, 1) : this.braking && Math.abs(vf) > 9 && this.driver && this.driver.isPlayer ? 0.35 : 0;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.spin += (this.hand && Math.abs(vf) > 3 ? 0 : f2) / D.r * dt;
  }

  pose(dt) {                                          // suspension: body leans on springs, the chassis follows the ground
    const D = this.dims, s = Math.sin(this.yaw), c = Math.cos(this.yaw), h = (x, z) => heightAt(this.pos.x + x * c + z * s, this.pos.z - x * s + z * c);
    const fl = h(D.track, D.wf), fr = h(-D.track, D.wf), rl = h(D.track, D.wr), rr = h(-D.track, D.wr), y = (fl + fr + rl + rr) / 4, k = Math.min(1, dt * 14);
    this.pos.y += (y - this.pos.y) * k; this.gp += (Math.atan2((rl + rr - fl - fr) / 2, D.wf - D.wr) - this.gp) * k; this.gr += (Math.atan2((fl + rl - fr - rr) / 2, D.track * 2) - this.gr) * k;
    const spring = (x, v, goal) => (goal - x) * C.springK - v * C.springD;
    this.rollV += spring(this.roll, this.rollV, clamp((this.accS || 0) * C.bodyRoll, -0.09, 0.09)) * dt; this.roll += this.rollV * dt;
    this.pitchV += spring(this.pitch, this.pitchV, clamp(-(this.accF || 0) * C.bodyPitch, -0.07, 0.07)) * dt; this.pitch += this.pitchV * dt;
    this.heaveV += spring(this.heave, this.heaveV, 0) * dt; this.heave = clamp(this.heave + this.heaveV * dt, -0.07, 0.9);
  }
}

export class Vehicles {
  constructor(G) { this.G = G; this.list = []; this.paths = { inner: lanePath(BLOCK.lanes.inner), outer: lanePath(BLOCK.lanes.outer), chase: lanePath(BLOCK.lanes.chase) }; for (const k of Object.keys(FLEET.routes)) this.paths[k] = routePath(FLEET.routes[k]);
    this.plan();
  }

  build() {
    const { G } = this, { nodes, mats } = G.assets, one = (n) => meshesOf(nodes['V_' + n])[0], plan = [];
    // a fixed pool: hero coupe, Vin's sedan, traffic, parked
    plan.push(['coupe', 'hero'], ['sedan', 'vin']);
    for (let i = 0; i < C.traffic; i++) plan.push([['sedan', 'suv', 'sedan', 'van', 'coupe', 'sedan', 'suv', 'sedan', 'van'][i % 9], 'traffic']);
    for (let i = 0; i < C.parked; i++) plan.push([['sedan', 'suv', 'coupe', 'sedan', 'van', 'suv'][i % 6], 'parked']);
    const paints = TYPES.map((t) => one(t + '_paint').geometry), details = TYPES.map((t) => one(t + '_detail').geometry), extra = { hero: one('wheel_hero').geometry, std: one('wheel_std').geometry, far: one('wheel_far').geometry, sign: one('taxisign').geometry };
    const size = (l) => [l.reduce((a, g) => a + g.attributes.position.count, 0), l.reduce((a, g) => a + g.index.count, 0)], dl = details.concat(Object.values(extra));
    this.body = new THREE.BatchedMesh(plan.length, ...size(paints), mats.carpaint); this.parts = new THREE.BatchedMesh(plan.length * 6, ...size(dl), mats.paletteCars);
    for (const b of [this.body, this.parts]) { b.castShadow = b.receiveShadow = true; b.sortObjects = false; b.frustumCulled = false; G.scene.add(b); }
    this.body.name = 'car_paint'; this.parts.name = 'car_parts';
    const pg = paints.map((g) => this.body.addGeometry(g)), dg = details.map((g) => this.parts.addGeometry(g)), eg = {}; for (const k of Object.keys(extra)) eg[k] = this.parts.addGeometry(extra[k]);
    for (const [type, role] of plan) {
      const i = TYPES.indexOf(type), dims = JSON.parse(one(type + '_paint').userData.dims || nodes['V_' + type + '_paint'].userData.dims), wheel = type === 'coupe' ? eg.hero : eg.std;
      const car = new Car(this, type, { paint: this.body.addInstance(pg[i]), detail: this.parts.addInstance(dg[i]), wheels: [0, 1, 2, 3].map(() => this.parts.addInstance(wheel)), sign: this.parts.addInstance(eg.sign) }, dims);
      car.role = role; car.wheelGeo = [wheel, eg.far]; car.wheelScales = [dims.r / (type === 'coupe' ? 0.345 : 0.33), dims.r / 0.33]; car.wheelLod = 0; this.list.push(car);
    }
    this.hero = this.list[0]; this.vin = this.list[1]; this.buildFleet();
    this.spot = new THREE.SpotLight(0xffeccb, 0, C.headlightDist, C.headlightAngle * R, 0.55, 1.5); G.scene.add(this.spot, this.spot.target);
    this.reset();
  }

  // Vans, trucks and buses: a pool of bodies that can be given any shape.
  buildFleet() {
    const { G } = this, F = G.fleet, names = Object.keys(F.geo).filter((k) => F.geo[k].userData.group === 'bus' && k !== 'platform'), total = FLEET.traffic.length + FLEET.parked.length + FLEET.extras.length, sum = (f) => names.reduce((a, k) => a + f(F.geo[k]), 0);
    const b = this.vans = new THREE.BatchedMesh(total * (1 + AXLES * 2), sum((g) => g.attributes.position.count), sum((g) => g.index.count), F.mats.bus); b.name = 'fleet'; b.castShadow = b.receiveShadow = true; b.sortObjects = false; b.frustumCulled = false; G.scene.add(b);
    this.shapes = {}; for (const k of names) this.shapes[k] = b.addGeometry(F.geo[k]);
    this.wheelSize = {}; for (const k of names) if (/^w(\d+|bus)$/.test(k)) { F.geo[k].computeBoundingBox(); const s = F.geo[k].boundingBox; this.wheelSize[k] = { r: (s.max.y - s.min.y) / 2, w: s.max.x - s.min.x }; }
    for (let i = 0; i < total; i++) {
      const ids = { body: b.addInstance(this.shapes.panel), wheels: Array.from({ length: AXLES * 2 }, () => b.addInstance(this.shapes.wfar)) }, car = new Car(this, 'sedan', ids, F.types.panel); car.fleet = true; col.setRGB(0, 0, 0); for (const w of ids.wheels) b.setColorAt(w, col); this.list.push(car); this.wear(car, 'panel');
    }
    // the raised strips of the bus station
    this.strips = FLEET.platforms.map(([x, y]) => {
      const m = new THREE.Mesh(F.geo.platform, F.mats.bus), g = heightAt(x, -y); m.position.set(x, g, -y); m.rotation.y = Math.PI / 2; m.castShadow = m.receiveShadow = true; m.name = 'platform'; G.scene.add(m);
      for (const s of [-6.4, -2.15, 2.15, 6.4]) G.physics.add(x - 6.8, g - 1, -y + s - 0.72, x + 6.8, g + 0.2, -y + s + 0.72, 'concrete'); return m;
    });
  }

  // Give a pooled one a body and a look (a paint number for vans, a livery for buses).
  wear(car, type, look = 0) {
    const F = this.G.fleet, D = F.types[type], kind = FLEET.kind[type] || 'van'; car.type = type; car.dims = D; car.spec = FLEET.drive[kind]; car.hp = car.maxHp = car.spec.hp; car.look = look; car.still = false; car.lit = false; car.wheelLod = -1;
    this.vans.setGeometryIdAt(car.ids.body, this.shapes[type]); this.tint(car);
  }

  tint(car) {
    const F = this.G.fleet; if (car.dims.bus) { const [u, v] = F.liveries[car.type][car.look % 3]; col.setRGB(0, u, v); } else col.set(FLEET.tints[car.look % FLEET.tints.length]);
    if (car.wreck) col.r += 4; else if (car.lit) col.r += 2; this.vans.setColorAt(car.ids.body, col);
  }

  // The story takes a waiting vehicle out of store and puts it somewhere, and brings it back later.
  fetch(type, m, look) { const c = this.list.find((x) => x.fleet && x.away && x.type === type) || this.list.find((x) => x.fleet && x.away); if (!c) return null; c.clear(); this.wear(c, type, look); c.keep = true; c.role = 'story'; this.park(c, m); return c; }
  store(c) { c.clear(); c.away = true; c.role = 'extra'; c.pos.set(500, -60, 0); this.draw(c, 0); }

  paint(car, hex) { if (car.fleet) { this.tint(car); return; } car.color.set(hex); this.body.setColorAt(car.ids.paint, car.color); }

  // Everything back to its starting place.
  reset() {
    this.rt = 0;
    const { G } = this, r = G.rng, bays = [];
    for (const side of [0, 1, 2, 3]) for (let s = -28; s <= 28; s += 6.2) for (const lane of [37.1, 46.9]) {
      if (side % 2 === 0 && Math.abs(Math.abs(s) - 7.6) < 5) continue;                // keep the crossings clear
      if (Math.abs(s) < 6 && side % 2 === 0) continue;
      if (side === 3 && s > 25 && lane < 42) continue;                                // the corner where the last chase ends
      bays.push({ side, s, lane });
    }
    let slot = 0;
    const lanes = ['inner', 'outer'];
    for (const car of this.list) {
      if (car.fleet || car.air) continue;
      car.clear(); car.taxi = false; car.god = false; car.onWreck = null;
      if (car.role === 'hero') { this.paint(car, C.heroColor); this.park(car, G.world.marks.car); car.locked = true; }
      else if (car.role === 'vin') { this.paint(car, 0x101114); this.park(car, G.world.marks.vincar); car.locked = true; car.maxHp = car.hp = C.vinHp; }
      else if (car.role === 'traffic') {
        car.taxi = car.type === 'sedan' && slot % 4 === 0; this.paint(car, car.taxi ? C.taxiColor : r.pick(C.colors));
        this.join(car, lanes[slot % 2], slot / C.traffic); slot++;
      } else { const b = bays.splice(r.int(bays.length), 1)[0], cw = b.lane < 42; this.paint(car, r.pick(C.colors)); const a = [[b.s, -b.lane, cw ? 90 : 270], [b.lane, b.s, cw ? 0 : 180], [-b.s, b.lane, cw ? 270 : 90], [-b.lane, -b.s, cw ? 180 : 0]][b.side]; this.park(car, { x: a[0], z: a[1], yaw: a[2] * R }); }
      this.draw(car, 0);
    }
    this.resetFleet();
  }

  resetFleet() {
    const pool = this.list.filter((c) => c.fleet), at = (h) => (180 - h) * R; let i = 0;
    for (const c of pool) { c.clear(); c.taxi = false; c.god = false; c.onWreck = null; c.route = null; }
    for (const [type, route, u, look] of FLEET.traffic) { const c = pool[i++]; this.wear(c, type, look); c.role = 'traffic'; c.route = route; this.join(c, route, u); c.pose(1); this.draw(c, 0); }
    for (const [type, x, y, h, look] of FLEET.parked) { const c = pool[i++]; this.wear(c, type, look); c.role = 'parked'; this.park(c, { x, z: -y, yaw: at(h) }); this.draw(c, 0); }
    for (const type of FLEET.extras) { const c = pool[i++]; this.wear(c, type, 0); this.store(c); }
  }

  // A burnt-out car comes back whole. Only used while the camera is elsewhere.
  renew(car, m) { car.clear(); car.god = false; car.onWreck = null; if (car.role === 'hero') { this.paint(car, C.heroColor); car.locked = false; } this.park(car, m); }

  park(car, m) { car.pos.set(m.x, heightAt(m.x, m.z), m.z); car.yaw = m.yaw; car.home = { x: m.x, z: m.z, yaw: m.yaw }; car.vel.set(0, 0, 0); car.speed = 0; car.pose(1); }

  // Put a car into the traffic at a fraction of a lane.
  join(car, lane, u) {
    const path = this.paths[lane], i = Math.floor(u * path.length) % path.length, p = path[i], cruise = this.G.rng.span(car.fleet ? (car.dims.bus ? FLEET.busCruise : FLEET.cruise) : C.trafficSpeed);
    car.ai = { path, i, cruise, wait: 0, hold: -1, lane, chase: false, corner: car.dims.bus ? 4.2 : 0 }; car.driver = 'ai'; car.pos.set(p.x, 0, p.z); car.yaw = p.yaw; car.vel.set(Math.sin(p.yaw) * cruise * 0.8, 0, Math.cos(p.yaw) * cruise * 0.8); car.speed = cruise * 0.8; car.lights = true;
  }

  // --- people and cars
  nearest(pos, range) {
    let best = null, bd = range;
    for (const c of this.list) { if (c.wreck || c.locked || c.away || c.high || c.burn > 0 || Math.abs(c.speed) > 4 || Math.abs(pos.y - c.pos.y) > 3) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = pos.x - c.pos.x, dz = pos.z - c.pos.z, lx = Math.max(0, Math.abs(dx * k - dz * s) - c.dims.wid / 2), lz = Math.max(0, Math.abs(dx * s + dz * k) - c.dims.len / 2), d = Math.hypot(lx, lz); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  board(car, who) {
    const { G } = this; if (car.driver === 'ai') this.bail(car, true);
    car.driver = who; car.ai = null; car.role = car.role === 'traffic' || car.role === 'parked' ? 'taken' : car.role; if (car.air) for (const t of ['Space: up', 'C: down', 'W A S D: fly', 'G: searchlight']) G.hud.toast(t, 11); else G.audio.play('start', car.pos, { gain: 0.7 });
    G.camera.cd = undefined; G.camera.swing = 1.8; G.events.emit('enter', car);
  }

  bail(car, pulled) {                                 // the driver gets out and runs
    if (car.driver !== 'ai') return;
    car.driver = null; car.ai = null; car.role = 'taken'; this.G.npc.driverFlees(car, pulled);
  }

  // Let the player out on a side that is not blocked.
  exit(who) {
    const { G } = this, car = who.car, p = new THREE.Vector3();
    for (const side of [1, -1]) { car.doorPoint(side, p); const q = p.clone(); if (!G.physics.pushOut(q, 0.3, p.y + 0.36, p.y + 1.7, null) && !this.pushOut(q, 0.3, p.y, null, car)) { this.release(car, who, p); return true; } }
    car.local(0, 0, -car.dims.len / 2 - 0.6, p); p.y = heightAt(p.x, p.z); this.release(car, who, p); return true;
  }

  release(car, who, p) { car.driver = null; car.throttle = car.turn = 0; car.hand = false; who.leave(p); this.G.audio.play('door', car.pos, { gain: 0.8 }); this.G.events.emit('exit', car); }
  eject(who) { const car = who.car, p = new THREE.Vector3(); car.doorPoint(1, p); car.driver = null; car.throttle = car.turn = 0; who.leave(p, true); }

  racing() { return this.list.some((c) => c.ai && c.ai.chase); }

  // Push a round body out of every car. Returns true if it touched one.
  pushOut(p, r, y, out, skip) {
    let hit = false;
    for (const c of this.list) {
      if (c === skip || y > c.pos.y + c.dims.hgt || y < c.pos.y - 1.5) continue;
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z, far = c.dims.len / 2 + 1.4; if (dx * dx + dz * dz > far * far) continue;
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), lx = dx * k - dz * s, lz = dx * s + dz * k, w = c.dims.wid / 2, l = c.dims.len / 2, cx = clamp(lx, -w, w), cz = clamp(lz, -l, l);
      let nx = lx - cx, nz = lz - cz, d = Math.hypot(nx, nz), depth;
      if (d >= r) continue;
      if (d > 1e-5) { nx /= d; nz /= d; depth = r - d; } else { const a = w - Math.abs(lx), b = l - Math.abs(lz); if (a < b) { nx = Math.sign(lx) || 1; nz = 0; depth = a + r; } else { nx = 0; nz = Math.sign(lz) || 1; depth = b + r; } }
      const wx = nx * k + nz * s, wz = -nx * s + nz * k; p.x += wx * depth; p.z += wz * depth; hit = true; if (out) { out.nx = wx; out.nz = wz; }
    }
    return hit;
  }

  // ---------------------------------------------------------------- simulation
  step(dt, first) {
    const { G } = this, I = G.input;
    for (const c of this.list) {
      if (c.away) continue; if (c.air) { G.air.step(c, dt, first); continue; }
      if (c.driver && c.driver.isPlayer) {
        const ok = G.state === 'play' && !c.driver.frozen;
        c.throttle = ok ? I.axis('back', 'forward') : 0; c.turn = ok ? I.axis('right', 'left') : 0; c.hand = ok ? I.down('jump') : true;
        if (ok && first && I.hit('horn')) { if (c.dims.beacon) c.siren = !c.siren; else G.audio.play('horn', c.pos, { gain: 0.9, rate: c.dims.bus ? 0.72 : 1 }); G.npc.noise(c.pos, 12, null); }
      } else if (c.ai) this.steerAi(c, dt);
      const moving = Math.abs(c.vel.x) + Math.abs(c.vel.z) > 0.02 || c.throttle !== 0;
      if (!moving && !c.driver && c.still && !c.burn) continue;                         // parked and settled: nothing to work out
      if (!moving && !c.driver) { c.accF = c.accS = 0; c.speed = 0; c.yawRate = 0; c.skid = 0; c.vel.set(0, 0, 0); } else { c.drive(dt); this.collide(c, dt); }
      c.pose(dt); c.crashT = Math.max(0, c.crashT - dt); c.hornT = Math.max(0, c.hornT - dt);
      if (c.burn > 0 && !c.wreck) { c.burn -= dt; if (c.burn <= 0) c.explode(); }
    }
    const list = this.list; for (let i = 0; i < list.length; i++) { const a = list[i]; if (a.away || a.air) continue; for (let j = i + 1; j < list.length; j++) if (!list[j].away && !list[j].air && !(a.still && list[j].still)) this.bump(a, list[j]); }
    this.recycle(dt);
  }

  collide(c, dt) {
    const { G } = this, D = c.dims, s = Math.sin(c.yaw), k = Math.cos(c.yaw), v = Math.hypot(c.vel.x, c.vel.z), r = D.wid / 2;
    if (v > 0.5) G.world.looseNear(c.pos.x, c.pos.z, D.len / 2, (o, ox, oz) => {
      const lx = ox * k - oz * s, lz = ox * s + oz * k;
      if (Math.abs(lx) < r + o.r && Math.abs(lz) < D.len / 2 + o.r && v > o.need && !(o.awake && o.vel.lengthSq() > v * v * 0.4)) { G.world.knock(o, c.vel.x + ox * 0.6, 1.2 + v * 0.16, c.vel.z + oz * 0.6); if (o.need > 3) { c.vel.multiplyScalar(0.93); if (c.driver && c.driver.isPlayer) G.camera.shake(0.2); c.damage(v * 0.35, null, true); } }
    });
    const out = {};
    for (const z of rings(D)) {
      P.set(c.pos.x + z * s, 0, c.pos.z + z * k); const px = P.x, pz = P.z; out.depth = 0;
      if (!G.physics.pushOut(P, r, c.pos.y + 0.25, c.pos.y + 1.1, out)) continue;
      const dx = P.x - px, dz = P.z - pz, l = Math.hypot(dx, dz); if (l < 1e-5) continue;
      c.pos.x += dx; c.pos.z += dz; const nx = dx / l, nz = dz / l, vn = c.vel.x * nx + c.vel.z * nz;
      if (vn < 0) {
        c.vel.x -= nx * vn * (1 + C.bounce); c.vel.z -= nz * vn * (1 + C.bounce); c.vel.multiplyScalar(C.scrape);
        const lever = z * (s * nz - k * nx); c.yaw = wrap(c.yaw - clamp(lever * vn * 0.012, -0.12, 0.12)); this.crash(c, -vn, px - nx * r, pz - nz * r, nx, nz);
      }
    }
    if (bound(c.pos, 1.4)) c.vel.multiplyScalar(0.5);
    if (!Number.isFinite(c.pos.x + c.pos.z + c.yaw)) { const h = c.home || { x: 40, z: 0, yaw: 0 }; c.vel.set(0, 0, 0); this.park(c, h); }
    // people in the way
    if (v > 0.6) for (const b of G.people) {
      if (b.dead || b.gone || b.car || b.entering) continue;
      const ox = b.pos.x - c.pos.x, oz = b.pos.z - c.pos.z, lx = ox * k - oz * s, lz = ox * s + oz * k; if (Math.abs(lx) > r + 0.22 || Math.abs(lz) > D.len / 2 + 0.25) continue;
      if (v > C.pedSpeed && Math.sign(lz) === Math.sign(c.speed)) {
        const d = new THREE.Vector3(c.vel.x / v, 0, c.vel.z / v); if (b.isPlayer && c.driver === 'ai' && v < 6) continue;
        G.audio.play('thud', b.pos, { gain: Math.min(1, v * 0.1) }); if (v > 7) G.fx.blood(P.copy(b.pos).setY(b.pos.y + 0.9), d, 0.8);
        b.hurt((v - C.pedSpeed) * C.pedDamage, d, c.driver && c.driver.isPlayer ? c.driver : null, 'torso'); if (b.shove) b.shove(d, v); c.vel.multiplyScalar(0.94); if (c.driver && c.driver.isPlayer) G.camera.shake(0.25);
      }
    }
  }

  crash(c, v, x, z, nx, nz, who) {
    const { G } = this; if (v < 1.2) return;
    if (c.crashT <= 0) { G.audio.play(v > 7 ? 'crash' : 'bump', c.pos, { gain: Math.min(1.2, 0.25 + v * 0.07) }); c.crashT = 0.22; if (v > 3) G.fx.sparks({ x, y: c.pos.y + 0.5, z }, nx, 0.3, nz, Math.min(18, Math.round(v * 1.5)), 6); }
    if (v > C.crashSpeed && !(c.driver === 'ai' && !(c.ai && c.ai.chase) && !who)) c.damage((v - C.crashSpeed) * C.crashDamage * c.crashScale, null, true);
    c.rollV += (nx * Math.cos(c.yaw) - nz * Math.sin(c.yaw)) * v * 0.06; c.pitchV += (nx * Math.sin(c.yaw) + nz * Math.cos(c.yaw)) * v * 0.05; c.heaveV += v * 0.02;
    if (c.driver && c.driver.isPlayer) { G.camera.shake(Math.min(0.8, v * 0.05)); if (v > 11) c.driver.hurt((v - 11) * 2.4, null, null, 'torso'); }
  }

  bump(a, b) {
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, far = (a.dims.len + b.dims.len) / 2 + 0.6; if (dx * dx + dz * dz > far * far) return;
    const av = Math.abs(a.vel.x) + Math.abs(a.vel.z), bv = Math.abs(b.vel.x) + Math.abs(b.vel.z); if (av + bv < 0.01) return;
    const ra = a.dims.wid / 2, rb = b.dims.wid / 2; let best = 0, bn = null;
    for (const za of rings(a.dims)) for (const zb of rings(b.dims)) {
      const ax = a.pos.x + Math.sin(a.yaw) * za, az = a.pos.z + Math.cos(a.yaw) * za, bx = b.pos.x + Math.sin(b.yaw) * zb, bz = b.pos.z + Math.cos(b.yaw) * zb, x = bx - ax, z = bz - az, d = Math.hypot(x, z), depth = ra + rb - d;
      if (depth > best && d > 1e-3) { best = depth; bn = { x: x / d, z: z / d, za, zb, px: (ax + bx) / 2, pz: (az + bz) / 2 }; }
    }
    if (!bn) return;
    const ma = a.spec.mass, mb = b.spec.mass, t = ma + mb, rel = (b.vel.x - a.vel.x) * bn.x + (b.vel.z - a.vel.z) * bn.z;
    best = Math.min(best, C.ease + Math.max(0, -rel) * LOOP.subStep * 1.3);          // cars that are pressed together slide apart, they never jump
    a.pos.x -= bn.x * best * mb / t; a.pos.z -= bn.z * best * mb / t; b.pos.x += bn.x * best * ma / t; b.pos.z += bn.z * best * ma / t;
    a.still = b.still = false; if (rel >= 0) return;
    const j = -rel * (1 + C.bounce) * ma * mb / t; a.vel.x -= bn.x * j / ma; a.vel.z -= bn.z * j / ma; b.vel.x += bn.x * j / mb; b.vel.z += bn.z * j / mb;
    const twist = (c, z, sg) => { c.yaw = wrap(c.yaw + clamp(sg * z * (Math.sin(c.yaw) * bn.z - Math.cos(c.yaw) * bn.x) * rel * 0.012, -0.10, 0.10)); }; twist(a, bn.za, -1); twist(b, bn.zb, 1);
    const who = a.driver && a.driver.isPlayer ? a.driver : b.driver && b.driver.isPlayer ? b.driver : null; this.crash(a, -rel, bn.px, bn.pz, -bn.x, -bn.z, who); this.crash(b, -rel, bn.px, bn.pz, bn.x, bn.z, who);
    if (who) { a.lastHit = b.lastHit = who; if (-rel > 5) this.G.npc.noise(a.pos, 14, null); }
  }

  // --- traffic: follow the lane, slow for corners, people and other cars
  steerAi(c, dt) {
    const { G } = this, A = c.ai, path = A.path, n = path.length, v = Math.max(0, c.speed);
    for (let k = 0; k < 12; k++) { const a = path[A.i], b = path[(A.i + 1) % n]; if ((b.x - c.pos.x) ** 2 + (b.z - c.pos.z) ** 2 <= (a.x - c.pos.x) ** 2 + (a.z - c.pos.z) ** 2) A.i = (A.i + 1) % n; else break; }
    const look = Math.round(3.2 + v * 0.42 + Math.max(0, c.dims.len - 5) * 0.18), t = path[(A.i + look) % n], want = wrap(Math.atan2(t.x - c.pos.x, t.z - c.pos.z) - c.yaw);
    c.turn = clamp(want * 2.1, -1, 1); c.hand = false;
    let goal = A.cruise; const b1 = path[(A.i + Math.round(3 + v * 0.7)) % n], b0 = path[A.i]; if (b1.bend || b0.bend) goal = Math.min(goal, A.corner || Math.min(b0.bend ? b0.slow || C.cornerSpeed : 99, b1.bend ? b1.slow || C.cornerSpeed : 99));
    A.check = (A.check || 0) - dt;
    if (A.check <= 0) {
      A.check = 0.12; A.gap = 99; const reach = A.chase ? 9 : 5 + v * 1.25;
      const test = (x, z, r, sameDir) => { for (let q = 2; q < reach + c.dims.len / 2; q += 1.5) { const p = path[(A.i + Math.round(q)) % n]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) { const g = q - c.dims.len / 2 - (sameDir || 0); if (g < A.gap) A.gap = g; return; } } };
      for (const o of this.list) { if (o === c || o.away || o.high) continue; const d = (o.pos.x - c.pos.x) ** 2 + (o.pos.z - c.pos.z) ** 2; if (d > 700) continue; for (const z of rings(o.dims)) test(o.pos.x + Math.sin(o.yaw) * z, o.pos.z + Math.cos(o.yaw) * z, 1.75, 0.9); }
      if (!A.chase || A.careful) for (const b of G.people) { if (b.dead || b.gone || b.car) continue; if ((b.pos.x - c.pos.x) ** 2 + (b.pos.z - c.pos.z) ** 2 < 600) test(b.pos.x, b.pos.z, 1.7, 0.7); }
    }
    if (A.gap < 99) goal = Math.min(goal, Math.max(0, (A.gap - 1.4) * 1.15));
    if (!A.chase) goal = Math.min(goal, this.yield(c, A, path, n, v));
    if (goal < 0.4 && !A.chase) { A.wait += dt; if (A.wait > C.hornTime && c.hornT <= 0 && G.rng.chance(0.4)) { c.hornT = 5; if (c.pos.distanceTo(G.focus) < 40) G.audio.play('horn', c.pos, { gain: 0.5, rate: 0.9 + G.rng.next() * 0.25 }); } } else if (goal > 1 && v < 0.35 && !A.chase) A.wait += dt; else A.wait = Math.max(0, A.wait - dt * 2);
    if (A.chase) { A.stuck = v < 0.8 && goal > 2 ? (A.stuck || 0) + dt : 0; if (A.stuck > 1.3) { A.stuck = 0; A.back = 1.2; } if (A.back > 0) { A.back -= dt; c.throttle = -1; c.turn = clamp(-want * 2, -1, 1); return; } }      // nose against a wall: back up and turn
    const err = goal - v; c.throttle = goal < 0.3 && v < 0.6 ? 0 : clamp(err * (err < 0 ? 0.45 : 0.6), -1, 1); if (goal < 0.3 && v < 0.6) { c.vel.multiplyScalar(0.8); c.braking = true; }
  }

  // Work out once which ways through a crossing get in each other's way.
  plan() {
    const J = FLEET.junctions, P2 = this.passes = [];
    for (const k of Object.keys(this.paths)) {
      const path = this.paths[k], n = path.length, at = (i) => path[(i % n + n) % n]; for (const p of path) { p.j = J.findIndex(([x0, y0, x1, y1]) => p.x > x0 && p.x < x1 && -p.z > y0 && -p.z < y1); p.pass = -1; }
      for (let i = 0; i < n; i++) if (at(i).j >= 0 && at(i - 1).j !== at(i).j) {
        const pass = { id: P2.length, j: at(i).j, pts: [] }; let q = i; while (at(q).j === pass.j && q < i + n) { at(q).pass = pass.id; pass.pts.push(at(q)); q++; }
        pass.long = true; for (let m = 0; m < 26; m++) if (at(q + m).j >= 0) pass.long = false; P2.push(pass);
      }
    }
    const near = (a, b, r) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;
    this.clash = P2.map((a) => P2.map((b) => { if (a.j !== b.j) return false; const la = a.pts[a.pts.length - 1], lb = b.pts[b.pts.length - 1]; if (near(a.pts[0], b.pts[0], 1.6)) return near(la, lb, 1.6) && !a.long; return a.pts.some((p) => b.pts.some((q) => near(p, q, 2.4))); }));
  }

  // Right of way: nobody enters a crossing while someone whose way cuts theirs is in it, or without room to drive out. Returns the speed allowed.
  yield(c, A, path, n, v) {
    const half = c.dims.len / 2, at = (k) => path[((A.i + k) % n + n) % n];
    if (A.hold >= 0) { for (let k = -Math.ceil(half + 1); k <= 14; k++) if (at(k).pass === A.hold) return 99; A.hold = -1; }
    if (at(0).pass >= 0) { A.hold = at(0).pass; return 99; }                            // already in it, for example after a restart
    const reach = Math.ceil(half + 2 + v * 1.3); let k0 = -1; for (let k = 1; k <= reach; k++) if (at(k).pass >= 0) { k0 = k; break; } if (k0 < 0) return 99;
    const id = at(k0).pass, busy = this.list.some((o) => o !== c && !o.away && o.ai && o.ai.hold >= 0 && this.clash[id][o.ai.hold]);
    if (!busy) {
      let out = k0; while (out < k0 + 60 && at(out).pass === id) out++;
      const m = at(out), full = this.list.some((o) => { if (o === c || o.away || o.high || (o.pos.x - m.x) ** 2 + (o.pos.z - m.z) ** 2 > 600) return false; for (let k = out; k < out + c.dims.len + 2; k += 1.5) { const p = at(Math.round(k)); for (const z of rings(o.dims)) if ((p.x - o.pos.x - Math.sin(o.yaw) * z) ** 2 + (p.z - o.pos.z - Math.cos(o.yaw) * z) ** 2 < 2.6) return !(o.speed > 5 && Math.cos(o.yaw - p.yaw) > 0.8); } return false; });
      if (!full || A.wait > 45) { A.hold = id; return 99; }
    }
    return Math.max(0, (k0 - half - 0.8) * 1.15);
  }

  // Bring abandoned, wrecked or stuck traffic back somewhere the player is not looking.
  recycle(dt) {
    const { G } = this; this.rt = (this.rt || 0) - dt; if (this.rt > 0) return; this.rt = 0.6;
    for (const c of this.list) {
      if (c.role === 'hero' || c.role === 'vin' || c.role === 'parked' || c.role === 'extra' || c.role === 'story' || (c.driver && c.driver.isPlayer) || c.keep) continue;
      const far = c.pos.distanceTo(G.focus) > C.respawnFar, stuck = c.ai && c.ai.wait > C.stuckTime * 2, off = !c.ai || stuck; c.idle = off ? c.idle + 0.6 : 0;
      if (!off || !far || c.idle < C.stuckTime || inView(G, c.pos) || !c.fleet && this.list.filter((x) => !x.fleet && x.ai && !x.ai.chase).length >= C.traffic && !stuck) continue;
      const lane = c.fleet ? c.route || G.rng.pick(['a', 'c', 'g']) : G.rng.pick(['inner', 'outer']), path = this.paths[lane];
      for (let k = 0; k < 12; k++) {
        const p = path[G.rng.int(path.length)]; if (Math.hypot(p.x - G.focus.x, p.z - G.focus.z) < C.respawnFar + 12 || inView(G, p) || this.list.some((o) => o !== c && (o.pos.x - p.x) ** 2 + (o.pos.z - p.z) ** 2 < 110)) continue;
        c.clear(); c.role = 'traffic'; if (c.fleet) this.wear(c, c.type, c.look); else { c.taxi = c.type === 'sedan' && G.rng.chance(0.35); this.paint(c, c.taxi ? C.taxiColor : G.rng.pick(C.colors)); } this.join(c, lane, path.indexOf(p) / path.length); break;
      }
    }
  }

  // ---------------------------------------------------------------- drawing
  drawVan(c) {
    const D = c.dims, b = this.vans, cam = this.G.camera.cam, lod = c.pos.distanceTo(cam.position) * cam.fov / RENDER.fov > FLEET.wheelFar ? 1 : 0, lit = !!D.bus && (!!c.driver || c.parkLights) && !c.wreck && this.G.sky.night > 0.1;
    if (lit !== c.lit) { c.lit = lit; this.tint(c); }
    if (c.still && lod === c.wheelLod) return;
    W.compose(c.pos, Q.setFromEuler(E.set(c.gp, c.yaw, c.gr, 'YXZ')), ONE); L.compose(V.set(0, c.heave * 0.3 - (c.wreck ? 0.07 : 0), 0), Q.setFromEuler(E.set(c.pitch, 0, c.roll * 1.25, 'YXZ')), ONE); M.multiplyMatrices(W, L); b.setMatrixAt(c.ids.body, M);
    for (let i = 0; i < AXLES * 2; i++) {
      const id = c.ids.wheels[i], axle = D.axles[i >> 1]; if (!axle) { b.setMatrixAt(id, HIDE); continue; }
      const sx = i % 2 ? -1 : 1, s = this.wheelSize[axle[2]]; if (lod !== c.wheelLod) b.setGeometryIdAt(id, this.shapes[lod ? 'wfar' : axle[2]]);
      E.set(sx > 0 ? c.spin : -c.spin, (i < 2 && D.axles.length > 1 ? c.steer : 0) + (sx > 0 ? 0 : Math.PI), 0, 'YXZ'); const k = lod ? D.r : D.r / s.r;
      L.compose(P.set(sx * axle[1], D.r - (c.wreck ? 0.05 : 0), axle[0]), Q.setFromEuler(E), V.set(lod ? s.w : k, k, k)); L.premultiply(W); b.setMatrixAt(id, L);
    }
    c.wheelLod = lod; c.still = !c.driver && !c.wreck && !c.parkLights && Math.abs(c.vel.x) + Math.abs(c.vel.z) < 0.02 && Math.abs(c.rollV) + Math.abs(c.pitchV) + Math.abs(c.heaveV) < 0.002 && Math.abs(c.heave) + Math.abs(c.roll) + Math.abs(c.pitch) < 0.002;
  }

  draw(c, dt) {
    if (c.fleet) { this.drawVan(c); return; }
    const D = c.dims, b = this.body, p = this.parts;
    W.compose(c.pos, Q.setFromEuler(E.set(c.gp, c.yaw, c.gr, 'YXZ')), ONE);
    L.compose(V.set(0, c.heave * 0.3 - (c.wreck ? 0.07 : 0), 0), Q.setFromEuler(E.set(c.pitch, 0, c.roll, 'YXZ')), ONE); M.multiplyMatrices(W, L);
    b.setMatrixAt(c.ids.paint, M); p.setMatrixAt(c.ids.detail, M);
    if (c.taxi && !c.wreck) { L.makeTranslation(0, D.hgt - 0.01, -0.15); L.premultiply(M); p.setMatrixAt(c.ids.sign, L); } else p.setMatrixAt(c.ids.sign, HIDE);
    const lod = c.pos.distanceTo(this.G.camera.cam.position) * this.G.camera.cam.fov / RENDER.fov > C.wheelFar ? 1 : 0, k = c.wheelScales[lod]; if (lod !== c.wheelLod) { c.wheelLod = lod; for (const w of c.ids.wheels) p.setGeometryIdAt(w, c.wheelGeo[lod]); }
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 ? -1 : 1, front = i < 2;
      E.set(sx > 0 ? c.spin : -c.spin, (front ? c.steer : 0) + (sx > 0 ? 0 : Math.PI), 0, 'YXZ');
      L.compose(P.set(sx * D.track, D.r - (c.wreck ? 0.05 : 0), front ? D.wf : D.wr), Q.setFromEuler(E), V.set(k, k, k)); L.premultiply(W); p.setMatrixAt(c.ids.wheels[i], L);
    }
  }

  update(dt) {
    const { G } = this, night = G.sky.night, cam = G.camera.cam.position, fx = G.fx, f = new THREE.Vector3(), o = new THREE.Vector3(); let lit = null;
    for (const c of this.list) {
      if (c.away || c.air) continue;
      this.draw(c, dt); const D = c.dims; if (c.still) { c.rpm = 0; continue; } c.forward(f);
      const on = (c.driver || c.parkLights) && c.lights && !c.wreck, dx = cam.x - c.pos.x, dz = cam.z - c.pos.z, dl = Math.hypot(dx, dz) || 1, facing = (dx * f.x + dz * f.z) / dl;
      if (on && night > 0.1) {
        const k = night * clamp((facing + 0.15) * 1.1, 0, 1); if (k > 0.02) for (const sx of [1, -1]) { c.local(sx * D.head[0], D.head[1], D.head[2] + 0.04, o); const near = clamp(o.distanceTo(G.camera.cam.position) / 9, 0.34, 1); fx.glow(o.x, o.y, o.z, (0.85 + k * 0.7) * near, 1.7 * k * near, 1.55 * k * near, 1.25 * k * near); }   // no blinding halo when the camera stands right in front
        if (!(c.driver && c.driver.isPlayer)) { c.local(0, 0, D.len / 2 + 3.4, o); fx.flat(o.x, heightAt(o.x, o.z) + 0.035, o.z, 7.5, 0.30 * night, 0.27 * night, 0.21 * night); }
      }
      if ((c.driver || c.parkLights) && !c.wreck) {
        const b = c.braking ? 1 : 0, k = (night * 0.35 + b * (0.9 - night * 0.2)) * clamp(-facing * 1.2 + 0.25, 0, 1); if (k > 0.03) for (const sx of [1, -1]) { c.local(sx * D.tail[0], D.tail[1], D.tail[2] - 0.04, o); fx.glow(o.x, o.y, o.z, 0.5 + 0.4 * k, 2.2 * k, 0.13 * k, 0.08 * k); }
      }
      if ((c.siren || c.blue) && D.beacon && !c.wreck) this.flash(c, D.beacon, o, night);
      const h = c.hp / c.maxHp;
      if (!c.wreck && h < C.smokeAt && dl < 60) { c.local(D.hood[0], D.hood[1], D.hood[2], o); if (c.burn > 0) fx.fire(o.x, o.y, o.z, 1.2, dt); else if (G.rng.chance(dt * (4 + 12 * (1 - h / C.smokeAt)))) fx.smoke(o.x, o.y, o.z, c.vel.x * 0.3, 1.2, c.vel.z * 0.3, 1.3, 0.25, 1.1, 0.32, 0.26); }
      if (c.wreck && dl < 60) { c.idleFire = (c.idleFire || 14) - dt; if (c.idleFire > 0) { c.local(D.hood[0], D.hood[1] - 0.2, D.hood[2], o); fx.fire(o.x, o.y, o.z, Math.min(0.9, c.idleFire / 6), dt); } } else c.idleFire = 14;
      if (c.skid > 0.1) {
        const L2 = c.local(D.track, 0, D.wr, new THREE.Vector3()), R2 = c.local(-D.track, 0, D.wr, new THREE.Vector3());
        if (c.skidX && c.skidX[0].distanceTo(L2) < 3) { if (c.skidX[0].distanceTo(L2) > 0.35) { const a = Math.min(0.75, c.skid) * (1 - 0.6 * G.sky.wet); fx.skid(c.skidX[0].x, c.skidX[0].z, L2.x, L2.z, 0.2, a); fx.skid(c.skidX[1].x, c.skidX[1].z, R2.x, R2.z, 0.2, a); c.skidX = [L2, R2]; } } else c.skidX = [L2, R2];
        if (G.rng.chance(dt * 22 * c.skid)) fx.smoke(L2.x, 0.12, L2.z, c.vel.x * 0.12, 0.5, c.vel.z * 0.12, 0.9, 0.25, 1.25, G.sky.wet > 0.4 ? 0.9 : 0.7, 0.15 * c.skid);
        if (G.rng.chance(dt * 22 * c.skid)) fx.smoke(R2.x, 0.12, R2.z, c.vel.x * 0.12, 0.5, c.vel.z * 0.12, 0.9, 0.25, 1.25, G.sky.wet > 0.4 ? 0.9 : 0.7, 0.15 * c.skid);
      } else c.skidX = null;
      if (G.sky.wet > 0.4 && Math.abs(c.speed) > 6 && dl < 40 && G.rng.chance(dt * Math.abs(c.speed) * 1.2)) { c.local(G.rng.chance(0.5) ? D.track : -D.track, 0.1, D.wr - 0.3, o); fx.smoke(o.x, o.y, o.z, c.vel.x * 0.4, 0.9, c.vel.z * 0.4, 0.55, 0.2, 0.95, 1.0, 0.11); }
      if (c.driver && c.driver.isPlayer) lit = c;
      // engine note: a simple automatic gearbox decides the revs
      const v = Math.abs(c.speed), top = c.spec.top, g = clamp(Math.floor(v / top * 5) + 1, 1, 5), lo = (g - 1) / 5 * top, goal = c.driver ? 0.18 + 0.62 * clamp((v - lo) / (top / 5), 0, 1) * (g === 1 ? 0.9 : 0.75) + (g > 1 ? 0.12 : 0) + Math.max(0, c.throttle) * 0.10 : 0;
      c.rpm += (goal - c.rpm) * Math.min(1, dt * 7);
    }
    const s = this.spot;
    if (lit && night > 0.08 && !lit.wreck) { lit.local(0, 0.72, lit.dims.head[2] - 0.1, o); s.position.copy(o); lit.local(0, 0.1, lit.dims.head[2] + 12, o); s.target.position.copy(o); s.intensity = C.headlight * night; } else s.intensity = 0;
  }

  // Blue lights: one side, then the other, with a gap.
  flash(c, b, o, night) {
    const { G } = this, t = (G.time * 2.3 + c.ids.body * 0.37) % 1, side = t < 0.5 ? 1 : -1, u = (t % 0.5) / 0.5; if (u > 0.62 || (u > 0.26 && u < 0.36)) return;
    c.local(side * b[3] * 0.62, b[1] + 0.02, b[2], o); G.fx.glow(o.x, o.y, o.z, 1.7, 0.35, 0.75, 3.4); if (night > 0.05) { c.local(side * 2.6, 0, b[2] * 0.4, o); G.fx.flat(o.x, heightAt(o.x, o.z) + 0.04, o.z, 9, 0.02 * night, 0.05 * night, 0.34 * night); }
  }
}
