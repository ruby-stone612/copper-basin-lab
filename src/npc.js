// Everyone who is not the player: path finding, pedestrians, gunmen and the scripted story characters.
import * as THREE from 'three';
import { BLOCK, BODY, CITY, ENEMY as E, GUNS, NAV, PEDS, PLAYER } from './config.js';
import { Actor } from './character.js';
import { tickFlash } from './weapons.js';
import { bound, heightAt, surfaceAt } from './physics.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const v = new THREE.Vector3(), w = new THREE.Vector3(), dir = new THREE.Vector3(), muz = new THREE.Vector3();
const onScreen = (G, p) => { const { x, y, z } = p; v.set(x, y + 0.3, z); const c = G.camera.cam, d = v.distanceToSquared(c.position); if (d > 19600) return false; v.project(c); return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.2 && (d < 2500 || G.physics.clear(c.position.x, c.position.y, c.position.z, x, y + 1.2, z)); };
const onRoad = (x, z) => { const s = surfaceAt(x, z); return s ? s === 'asphalt' : heightAt(x, z) < 0.05; };
const CIVS = ['m1', 'f1', 'm3', 'f2', 'f3', 'm4', 'f4', 'worker', 'f5', 'f6'], MEN = ['thug1', 'thug2', 'thug3', 'thug4', 'thug5'], CREW = ['crew1', 'crew2', 'crew3', 'crew4'], IDLES = ['idle', 'phone', 'hips', 'wait'];

// ---------------------------------------------------------------- path finding on a one metre grid
export class Nav {
  // A square of the map around (cx, cz). The block has its own; in the city one is kept around the player.
  constructor(G, cx = 0, cz = 0, half = BLOCK.half) { this.G = G; this.half = half; const n = this.n = Math.round(half * 2 / NAV.cell); this.cost = new Float32Array(n * n); this.g = new Float32Array(n * n); this.from = new Int32Array(n * n); this.seen = new Int32Array(n * n); this.shut = new Int32Array(n * n); this.zone = new Int32Array(n * n); this.stamp = 0; this.at(cx, cz); }

  at(cx, cz) { this.cx = cx; this.cz = cz; this.row = 0; this.walk = []; return this; }                                    // start again around another place
  build() { this.survey(Infinity); }

  // Look at some more of the map. Returns true once all of it is known.
  survey(cells) {
    const { n } = this; for (; cells > 0 && this.row < n; cells -= n) this.measure(this.row++); if (this.row < n) return false;
    this.divide(); this.walk = this.walk.filter((c) => this.zone[this.cell(c[0], c[1])] === this.main); return true;
  }

  atx(x) { return clamp(Math.floor((x - this.cx + this.half) / NAV.cell), 0, this.n - 1); }
  atz(z) { return clamp(Math.floor((z - this.cz + this.half) / NAV.cell), 0, this.n - 1); }
  midx(i) { return (i + 0.5) * NAV.cell - this.half + this.cx; }
  midz(j) { return (j + 0.5) * NAV.cell - this.half + this.cz; }
  cell(x, z) { return this.atz(z) * this.n + this.atx(x); }
  has(x, z) { return Math.abs(x - this.cx) < this.half && Math.abs(z - this.cz) < this.half; }

  measure(j) {
    const { n, cost } = this, k = NAV.inflate;
    for (let i = 0; i < n; i++) {
      const x = this.midx(i), z = this.midz(j), y = heightAt(x, z), city = surfaceAt(x, z), road = city ? city === 'asphalt' : y < 0.05, onZebra = road && BLOCK.crossings.some((c) => Math.abs(x - c) < BLOCK.crossingHalf) && Math.abs(z) > BLOCK.ringIn - 1;
      let c = onZebra ? NAV.crossingCost : road ? NAV.roadCost : NAV.walkCost;
      for (const b of this.G.physics.around(x, z, 1)) if (b.y1 > y + 0.35 && b.y0 < y + 1.5 && x > b.x0 - k && x < b.x1 + k && z > b.z0 - k && z < b.z1 + k) { c = 0; break; }
      if (y < -1 || (!city && (Math.abs(x) > BLOCK.playerLimit - 0.5 || Math.abs(z) > BLOCK.playerLimit - 0.5))) c = 0;
      cost[j * n + i] = c; if (c !== NAV.walkCost) continue;
      // pavement people like to stroll along
      if (city) { if (city === 'concrete' && -z < PEDS.north && y < 1.6) this.walk.push([x, z]); continue; }
      const m = Math.max(Math.abs(x), Math.abs(z)), a = Math.abs(x); if (y < BLOCK.lotHeight - 0.001 && ((m > 32 && m < 35.5) || (m > 48.5 && m < 52) || (a > 4.4 && a < 6.6 && m < 32))) this.walk.push([x, z]);
    }
  }

  // Number the parts of the map that hang together, so nobody searches for a way into a closed yard. The biggest part is where people live.
  divide() {
    const { n, cost, zone } = this, todo = this.from; zone.fill(0); let id = 0, most = 0; this.main = 0;
    for (let s = 0; s < n * n; s++) {
      if (!cost[s] || zone[s]) continue; let a = 0, b = 1; todo[0] = s; zone[s] = ++id;
      while (a < b) { const i = todo[a++], x = i % n; if (x > 0 && cost[i - 1] && !zone[i - 1]) { zone[i - 1] = id; todo[b++] = i - 1; } if (x < n - 1 && cost[i + 1] && !zone[i + 1]) { zone[i + 1] = id; todo[b++] = i + 1; } if (i >= n && cost[i - n] && !zone[i - n]) { zone[i - n] = id; todo[b++] = i - n; } if (i < n * n - n && cost[i + n] && !zone[i + n]) { zone[i + n] = id; todo[b++] = i + n; } }
      if (b > most) { most = b; this.main = id; }
    }
  }

  free(i) {                                            // nearest open cell to a blocked one
    const { n, cost } = this; if (cost[i]) return i; const x = i % n, y = (i / n) | 0;
    for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const a = x + dx, b = y + dy; if (Math.max(Math.abs(dx), Math.abs(dy)) === r && a >= 0 && b >= 0 && a < n && b < n && cost[b * n + a]) return b * n + a; }
    return -1;
  }

  // Highest cost met on a straight line, or Infinity when something is in the way.
  line(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), s = Math.ceil(d / 0.4); let top = 0;
    for (let k = 0; k <= s; k++) { const t = s ? k / s : 0, c = this.cost[this.cell(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)]; if (!c) return Infinity; if (c > top) top = c; }
    return top;
  }

  // A* with a heap. flat ignores road cost, for people who are not being careful.
  find(x0, z0, x1, z1, flat) {
    const { n, cost, g, from, seen, shut } = this, a = this.free(this.cell(x0, z0)), b = this.free(this.cell(x1, z1)); if (a < 0 || b < 0 || this.zone[a] !== this.zone[b]) return null;
    const id = ++this.stamp, bx = b % n, by = (b / n) | 0, heap = [], key = [], h = (i) => { const dx = Math.abs(i % n - bx), dy = Math.abs(((i / n) | 0) - by); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const push = (i, k) => { let c = heap.length; heap.push(i); key.push(k); while (c > 0) { const p = (c - 1) >> 1; if (key[p] <= k) break; heap[c] = heap[p]; key[c] = key[p]; c = p; } heap[c] = i; key[c] = k; };
    const pop = () => { const top = heap[0], i = heap.pop(), k = key.pop(); if (heap.length) { let c = 0; for (;;) { let m = 2 * c + 1; if (m >= heap.length) break; if (m + 1 < heap.length && key[m + 1] < key[m]) m++; if (key[m] >= k) break; heap[c] = heap[m]; key[c] = key[m]; c = m; } heap[c] = i; key[c] = k; } return top; };
    g[a] = 0; from[a] = -1; seen[a] = id; push(a, h(a)); let count = 0, found = false;
    while (heap.length && count++ < NAV.maxExpand) {
      const i = pop(); if (shut[i] === id) continue; shut[i] = id; if (i === b) { found = true; break; }
      const x = i % n, y = (i / n) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const p = x + dx, q = y + dy; if (p < 0 || q < 0 || p >= n || q >= n) continue; const j = q * n + p; if (!cost[j] || shut[j] === id || (dx && dy && (!cost[y * n + p] || !cost[q * n + x]))) continue;
        const k = g[i] + (dx && dy ? 1.414 : 1) * (flat ? 1 : cost[j]); if (seen[j] !== id || k < g[j]) { g[j] = k; from[j] = i; seen[j] = id; push(j, k + h(j)); }
      }
    }
    if (!found) return null;
    const cells = []; for (let i = b; i >= 0; i = from[i]) cells.push(i); cells.reverse();
    const out = []; let i = 0;                         // pull the string tight without cutting across worse ground
    while (i < cells.length - 1) {
      let j = Math.min(cells.length - 1, i + 24); const px = this.midx(cells[i] % n), pz = this.midz((cells[i] / n) | 0);
      for (; j > i + 1; j--) { const top = this.line(px, pz, this.midx(cells[j] % n), this.midz((cells[j] / n) | 0)); if (top === Infinity) continue; if (flat) break; let most = 0; for (let k = i; k <= j; k++) most = Math.max(most, cost[cells[k]]); if (top <= most) break; }
      out.push({ x: this.midx(cells[j] % n), z: this.midz((cells[j] / n) | 0) }); i = j;
    }
    if (out.length && this.has(x1, z1) && cost[this.cell(x1, z1)]) { out[out.length - 1].x = x1; out[out.length - 1].z = z1; }
    return out;
  }
}

// ---------------------------------------------------------------- shared by everybody
export class Person {
  constructor(sys, look, opt = {}) {
    this.sys = sys; this.G = sys.G; this.name = opt.name || ''; this.team = opt.team || 'civ'; this.actor = new Actor(this.G, look, opt); this.pos = this.actor.pos; this.vel = this.actor.vel; this.hp = this.maxHp = opt.hp || PEDS.hp;
    this.dead = this.gone = false; this.path = null; this.pi = 0; this.pace = 0; this.push = new THREE.Vector3(); this.face = null; this.car = null; this.deadT = 0; this.speedNow = 0; this.vy = 0; this.immortal = !!opt.immortal; this.slow = 1;
    this.actor.onStep = (run) => { if (this.pos.distanceToSquared(this.G.focus) < 300) this.G.audio.play(this.G.sky.wet > 0.35 ? 'step_wet' : 'step_stone', this.pos, { gain: run ? 0.26 : 0.12, rate: 0.9 + this.G.rng.next() * 0.2 }); };
  }

  put(x, z, yaw = 0) { this.pos.set(x, this.G.physics.floor(x, z, 0.5), z); this.actor.yaw = yaw; this.vel.set(0, 0, 0); this.path = null; this.actor.place(); return this; }

  go(x, z, pace, flat) { const n = this.sys.navAt(this.pos), p = n && n.has(x, z) ? n.find(this.pos.x, this.pos.z, x, z, flat) : null; this.path = p && p.length ? p : null; this.pi = 0; this.pace = pace; return !!this.path; }
  stop() { this.path = null; }
  look(t) { this.actor.lookAt = t; }
  turnTo(x, z) { this.face = Math.atan2(x - this.pos.x, z - this.pos.z); }

  shove(d, speed) { this.push.addScaledVector(d, speed * 0.75); this.vy = Math.min(4, speed * 0.28); }
  nudge(x, z, s) { this.push.x += x * s * 0.25; this.push.z += z * s * 0.25; if (this.onNudge) this.onNudge(s); }

  hurt(dmg, d, by, part) {
    if (this.dead || this.gone) return;
    if (!this.immortal) this.hp -= dmg;
    this.actor.flinch = 1;
    if (this.hp <= 0) this.die(d, by); else { this.actor.act('hit', { upper: true, fade: 0.06, gain: 0.8 }); this.flinchT = E.flinch; if (this.onHurt) this.onHurt(dmg, d, by, part); }
  }

  die(d, by) {
    const a = this.actor; this.hp = 0; this.dead = true; a.dead = true; a.aimOn = false; a.talk = false; this.path = null; this.deadT = 0; a.lookAt = null;
    const back = d ? Math.sin(a.yaw) * d.x + Math.cos(a.yaw) * d.z < 0 : this.G.rng.chance(0.5);
    a.act(back ? 'die_a' : 'die_b', { hold: true, fade: 0.08, rate: 1.1 }); if (d) this.push.addScaledVector(d, GUNS.knock);
    if (by && by.isPlayer && this.team === 'gang') this.G.stats.kills++;
    this.G.audio.play('body', this.pos, { gain: 0.6, delay: 0.45 }); if (a.gun) { this.dropGun(); }
    if (this.onDeath) this.onDeath(by);
  }

  dropGun() { this.actor.setGun(null); }

  // Walk the path, keep out of walls and each other, stay on the ground.
  step(dt) {
    const { G } = this, a = this.actor, p = this.pos; if (this.gone) return;
    if (this.dead) { this.deadT += dt; if (this.deadT > BODY.corpseTime && !onScreen(G, p)) this.remove(); }   // bodies are only cleared away while nobody is looking
    let gx = 0, gz = 0;
    if (this.path && !this.dead) {
      let t = this.path[this.pi], dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.35 || (this.pi < this.path.length - 1 && d < 0.6)) { this.pi++; if (this.pi >= this.path.length) { this.path = null; d = 0; if (this.onArrive) this.onArrive(); } else { t = this.path[this.pi]; dx = t.x - p.x; dz = t.z - p.z; d = Math.hypot(dx, dz); } }
      if (this.path && d > 0.01) { const s = this.pace * this.slow; gx = dx / d * s; gz = dz / d * s; }
    }
    if (!this.dead) for (const o of G.people) {        // keep a little distance
      if (o === this || o.dead || o.gone || o.car) continue; const dx = p.x - o.pos.x, dz = p.z - o.pos.z, d = Math.hypot(dx, dz); if (d > PEDS.personal || d < 1e-3) continue; const k = (PEDS.personal - d) * 2.6; gx += dx / d * k + (this.path ? -dz / d * k * 0.6 : 0); gz += dz / d * k + (this.path ? dx / d * k * 0.6 : 0); if (this.path === null && d > BODY.radius * 1.6) { gx = gz = 0; }
    }
    const k = 1 - Math.exp(-(this.dead ? 20 : 9) * dt); this.vel.x += (gx - this.vel.x) * k; this.vel.z += (gz - this.vel.z) * k;
    p.x += (this.vel.x + this.push.x) * dt; p.z += (this.vel.z + this.push.z) * dt; this.push.multiplyScalar(Math.exp(-(this.dead ? 3.2 : 6) * dt));
    const x = p.x, z = p.z, out = {}; G.physics.pushOut(p, 0.28, p.y + 0.36, p.y + 1.6, out); if (!this.inCar && !this.dead && G.cars.pushOut(p, 0.28, p.y, out, this.exitCar) && this.path) {   // walk round a parked car instead of into it
       const t = this.path[this.pi], s = this.round || (this.round = (t.x - p.x) * -out.nz + (t.z - p.z) * out.nx < 0 ? -1 : 1), q = this.pace * this.slow * dt; p.x += -out.nz * s * q; p.z += out.nx * s * q; this.roundT = 0.6;
     } else if (this.roundT > 0) { this.roundT -= dt; if (this.roundT <= 0) this.round = 0; }
    if (this.path && Math.hypot(p.x - x, p.z - z) > 0.004) { this.stuck = (this.stuck || 0) + dt; if (this.stuck > 1.2) { this.stuck = 0; const e = this.path[this.path.length - 1]; this.go(e.x, e.z, this.pace, this.flat); } } else this.stuck = 0;
    const f = G.physics.floor(p.x, p.z, p.y); if (p.y > f + 0.02 || this.vy > 0) { this.vy -= PLAYER.gravity * dt; p.y = Math.max(f, p.y + this.vy * dt); if (p.y <= f) this.vy = 0; } else { p.y += (f - p.y) * Math.min(1, dt * 14); this.vy = 0; }
    bound(p);
    this.speedNow = Math.hypot(this.vel.x, this.vel.z); this.flinchT = Math.max(0, (this.flinchT || 0) - dt);
    if (!this.dead) { const want = a.aimOn ? a.aimYaw : this.speedNow > 0.35 ? Math.atan2(this.vel.x, this.vel.z) : this.face; if (want !== null && want !== undefined) a.yaw = wrap(a.yaw + clamp(wrap(want - a.yaw), -BODY.turnRate * 0.62 * dt, BODY.turnRate * 0.62 * dt)); }
  }

  remove() { this.gone = true; this.actor.group.visible = false; }
  update(dt, stride) { if (this.gone) return; tickFlash(this.actor.gun, dt); this.actor.update(dt, stride); }
}

// ---------------------------------------------------------------- pedestrians
class Ped extends Person {
  constructor(sys, look, i) { super(sys, look, sys.style()); this.i = i; this.state = 'idle'; this.wait = 0; this.cool = 0; }

  revive(x, z) {
    const { G } = this, a = this.actor, step = a.onStep; a.reset(); a.onStep = step; this.pos = a.pos; this.hp = this.maxHp; this.dead = this.gone = false; this.push.set(0, 0, 0); this.vy = 0; this.scared = 0; if (this.partner) { this.partner.partner = null; this.partner.wait = 0; } this.partner = null; this.pace = this.stroll = G.rng.span(PEDS.speed); this.put(x, z, G.rng.range(-3, 3)); this.next();
  }

  next() {                                             // stroll somewhere, or stand about for a bit
    const { G, sys } = this, r = G.rng, a = this.actor; a.panic = 0;
    if (r.chance(PEDS.idleChance)) { this.state = 'idle'; this.wait = r.span(PEDS.idleTime); a.play(r.pick(IDLES)); this.path = null; return; }
    this.state = 'walk'; a.play('idle'); this.pace = this.stroll; this.want = true;
  }

  plan() {
    const { G, sys } = this, r = G.rng, nav = sys.navAt(this.pos); this.want = false;
    if (nav && nav.walk.length) for (let k = 0; k < 8; k++) { const c = r.pick(nav.walk), d = Math.hypot(c[0] - this.pos.x, c[1] - this.pos.z); if (d < 14 || d > 62) continue; if (this.go(c[0], c[1], this.stroll) && !this.trespass()) return; }
    this.path = null; this.state = 'idle'; this.wait = 2;
  }

  trespass() {                                         // nobody takes a short cut through a private yard, or through a scene that is being played
    const S = this.sys.keep, inside = (a, b) => S && Math.hypot(a - S.x, b - S.z) < S.r; let x = this.pos.x, z = this.pos.z, out = !inside(x, z);
    for (const p of this.path || []) { const n = Math.ceil(Math.hypot(p.x - x, p.z - z) / 1.5); for (let k = 1; k <= n; k++) { const a = x + (p.x - x) * k / n, b = z + (p.z - z) * k / n; if (!inside(a, b)) out = true; else if (out) return true; for (const y of PEDS.yards) if (a > y[0] && a < y[1] && b > y[2] && b < y[3]) return true; } x = p.x; z = p.z; }
    return false;
  }

  scare(from, hard) {
    if (this.dead || this.gone) return; const { G, sys } = this, r = G.rng; this.scared = PEDS.calmTime * r.range(0.7, 1.3); if (this.state === 'panic' || this.state === 'cower') return;
    if (this.partner) { this.partner.partner = null; this.partner = null; }
    if (!hard && r.chance(PEDS.cowerChance)) { this.state = 'cower'; this.path = null; this.actor.play('cower'); return; }
    this.state = 'panic'; this.actor.play('idle'); this.actor.panic = 1; this.flee(from);
    if (r.chance(0.5)) G.audio.play('scream', this.pos, { gain: 0.5, rate: this.name === 'f' ? r.range(1.05, 1.25) : r.range(0.75, 0.9) });
  }

  crosses(c) { const dx = c[0] - this.pos.x, dz = c[1] - this.pos.z, n = Math.ceil(Math.hypot(dx, dz)); let off = false; for (let k = 0; k < n; k++) { if (!onRoad(this.pos.x + dx * k / n, this.pos.z + dz * k / n)) off = true; else if (off) return true; } return false; }

  clearRoad() {                                        // the nearest bit of pavement, at a run
    let best = null, bd = 1e9; const nav = this.sys.navAt(this.pos); for (const c of nav ? nav.walk : []) { const d = (c[0] - this.pos.x) ** 2 + (c[1] - this.pos.z) ** 2; if (d < bd) { bd = d; best = c; } }
    if (!best) return; if (this.partner) { this.partner.partner = null; this.partner = null; } this.state = 'panic'; this.scared = Math.max(this.scared, 3); this.slow = 1; this.actor.play('idle'); this.actor.panic = 1; this.go(best[0], best[1], PEDS.panicSpeed, true);
  }

  flee(from) {
    const { G, sys } = this, r = G.rng; let best = null, bs = -1e9;
    const race = G.cars.racing(), nav = sys.navAt(this.pos);
    if (nav && nav.walk.length) for (let k = 0; k < 10; k++) { const c = r.pick(nav.walk); if (race && this.crosses(c)) continue; const s = Math.hypot(c[0] - from.x, c[1] - from.z) - 0.6 * Math.hypot(c[0] - this.pos.x, c[1] - this.pos.z); if (s > bs) { bs = s; best = c; } }
    if (!best) { this.state = 'cower'; this.path = null; this.actor.play('cower'); return; }
    this.flat = true; this.go(best[0], best[1], PEDS.panicSpeed * r.range(0.85, 1.1), true); this.flat = false;
  }

  onHurt(dmg, d) { this.scare({ x: this.pos.x - d.x * 5, z: this.pos.z - d.z * 5 }, true); }
  onNudge(s) { if (s > 4.5 && this.cool <= 0 && !this.scared) { this.cool = 4; this.actor.act('hit', { upper: true, gain: 0.5 }); } }
  onDeath(by) { this.sys.noise(this.pos, 16, by); if (by && by.isPlayer) this.G.stats.civilians++; }
  onArrive() { if (this.state === 'panic') { if (this.scared > 0) this.flee(this.G.focus); else this.next(); } else if (this.state === 'walk') this.next(); }

  think(dt) {
    const { G } = this, a = this.actor; if (this.dead || this.gone) return; this.cool = Math.max(0, this.cool - dt); this.scared = Math.max(0, (this.scared || 0) - dt); this.slow = 1;
    const P = G.player, near = this.pos.distanceTo(P.pos);
    if (G.cars.racing() && onRoad(this.pos.x, this.pos.z)) { if (!this.clearing) { this.clearing = true; this.clearRoad(); } } else this.clearing = false;
    if (this.state === 'idle') { this.wait -= dt; if (this.partner) { this.turnTo(this.partner.pos.x, this.partner.pos.z); a.lookAt = v.copy(this.partner.pos).setY(this.partner.pos.y + 1.6).clone(); } else a.lookAt = near < PEDS.greetDist * 1.6 && !P.car ? w.copy(P.pos).setY(P.pos.y + 1.62).clone() : null; if (this.wait <= 0 && !this.partner) this.next(); }
    else if (this.state === 'walk') {
      a.lookAt = near < PEDS.greetDist && !P.car ? w.copy(P.pos).setY(P.pos.y + 1.62).clone() : null;
      if (this.path && this.path[this.pi]) this.curb();
    } else if (this.state === 'cower' && this.scared <= 0) { a.play('idle'); this.next(); }
    else if (this.state === 'panic' && !this.path) { if (this.scared <= 0) this.next(); else this.flee(G.focus); }
    if (this.state !== 'panic' && this.state !== 'cower') for (const c of G.cars.list) {     // jump out of the way of a car bearing down
      if (Math.abs(c.speed) < 7 || c.high) continue; const dx = this.pos.x - c.pos.x, dz = this.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > 14) continue; const s = Math.hypot(c.vel.x, c.vel.z), t = (dx * c.vel.x + dz * c.vel.z) / (s * s), miss = Math.abs(dx * c.vel.z - dz * c.vel.x) / s;
      if (t > 0 && t < 1.1 && miss < 1.6) { const side = Math.sign(dx * c.vel.z - dz * c.vel.x) || 1; this.push.set(c.vel.z / s * side * 5, 0, -c.vel.x / s * side * 5); this.scare(c.pos, true); break; }
    }
  }

  curb() {                                             // look before stepping off the pavement
    const t = this.path[this.pi], d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z) || 1, ax = this.pos.x + (t.x - this.pos.x) / d * 1.1, az = this.pos.z + (t.z - this.pos.z) / d * 1.1;
    if (onRoad(this.pos.x, this.pos.z) || !onRoad(ax, az)) return;
    if (this.G.cars.racing()) { this.slow = 0; return; }                               // nobody crosses in front of a car chase
    for (const c of this.G.cars.list) { const s = Math.hypot(c.vel.x, c.vel.z); if (s < 1.5 || c.high) continue; const dx = ax - c.pos.x, dz = az - c.pos.z, tt = (dx * c.vel.x + dz * c.vel.z) / (s * s); if (tt > -0.2 && tt < 2.4 && Math.hypot(dx, dz) < 24) { this.slow = 0; return; } }
  }
}

// ---------------------------------------------------------------- gunmen
class Thug extends Person {
  constructor(sys, look, kind, opt = {}) { super(sys, look, { team: 'gang', hp: E.hp, ...opt }); this.kind = kind; this.role = opt.role || ''; }

  arm(kind, o = {}) {
    const { G } = this, a = this.actor, step = a.onStep; a.reset(); a.onStep = step; this.pos = a.pos; this.kind = kind; this.hp = this.maxHp = o.hp || E.hp; this.dead = this.gone = false; this.push.set(0, 0, 0); this.vy = 0; a.setGun(kind); this.mag = GUNS[kind].mag; this.cool = 0; this.burst = 0; this.rest = G.rng.span(E.burstGap); this.reloadT = 0;
    this.state = o.calm ? 'guard' : 'fight'; this.mode = 'peek'; this.modeT = 0; this.sight = 0; this.see = false; this.seeT = 0; this.last = null; this.target = o.target || null; this.repath = 0; this.silent = !!o.calm; this.onDeath = o.onDeath || null; this.damageScale = o.damage || 1; this.post = null; this.name = o.name || ''; this.flat = true; this.passive = !!o.passive; this.immortal = false; this.low = false; delete this.onHurt; a.play(o.base || 'idle');
  }

  alert(at) { if (this.state !== 'guard' || this.dead || this.passive) return; this.state = 'fight'; this.sight = -this.G.rng.span(E.reaction); this.last = at ? at.clone() : null; this.actor.play('idle'); for (const o of this.sys.thugs) if (o !== this && !o.gone && o.pos.distanceTo(this.pos) < 24) o.alert(at); }
  onHurt(d, dr, by) { this.passive = false; if (by && by.isPlayer) this.target = null; this.alert(by ? by.pos : null); this.rest = Math.max(this.rest, 0.2); }

  dropGun() {
    const { G } = this, r = G.rng; this.actor.setGun(null); if (this.silentDrop) return;
    G.pickups.drop('ammo', this.pos.x + r.spread() * 0.5, this.pos.z + r.spread() * 0.5, { gun: this.kind, n: E.dropAmmo[this.kind] }); if (r.chance(E.medkitChance)) G.pickups.drop('medkit', this.pos.x + r.spread() * 0.9, this.pos.z + r.spread() * 0.9, { heal: E.medkitHp });
  }

  eye(o) { return o.set(this.pos.x, this.pos.y + BODY.eyeHeight * 0.9, this.pos.z); }

  think(dt) {
    const { G } = this, a = this.actor, r = G.rng; if (this.dead || this.gone) return; const T = this.target && !this.target.dead ? this.target : G.player;
    const dx = T.pos.x - this.pos.x, dz = T.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
    this.seeT -= dt;
    if (this.seeT <= 0) { this.seeT = 0.13; const e = this.eye(v); this.see = !T.dead && dist < E.sight && G.physics.clear(e.x, e.y, e.z, T.pos.x, T.pos.y + (T.low ? E.lowAim : T.car ? 1 : 1.35), T.pos.z); if (this.see) this.last = T.pos.clone(); }
    if (this.state === 'guard') { a.aimOn = false; const ahead = wrap(Math.atan2(dx, dz) - a.yaw); if (this.passive) { a.lookAt = this.see && dist < 14 ? w.copy(T.pos).setY(T.pos.y + 1.6).clone() : null; return; } if (this.see && (dist < 6 || (dist < 26 && Math.abs(ahead) < 1.1 && T.isPlayer && (T.arms.kind || dist < 11)))) this.alert(T.pos); return; }
    this.sight = this.see ? this.sight + dt : Math.min(0, this.sight) - dt * 0.2; if (!this.see && this.sight < -0.4) this.sight = -0.4;

    // --- move: duck behind something, then step out and shoot
    this.modeT -= dt; this.repath -= dt;
    if (this.modeT <= 0 || (this.mode === 'peek' && !this.see && !this.path && this.repath <= 0)) this.pickSpot(T, dist);
    if (this.mode === 'peek' && this.see && !this.path) { this.weave = (this.weave || 0) - dt; if (this.weave <= 0) { this.weave = r.range(0.7, 1.6); const s = r.chance(0.5) ? 1 : -1, x = this.pos.x + dz / dist * s * 1.8, z = this.pos.z - dx / dist * s * 1.8; if (this.sys.lineAt(this.pos, x, z) < Infinity) { this.path = [{ x, z }]; this.pi = 0; this.pace = E.strafe; } } }
    if (dist < 3.2 && this.see && !this.path) { const x = this.pos.x - dx / dist * 3, z = this.pos.z - dz / dist * 3; if (this.sys.lineAt(this.pos, x, z) < Infinity) { this.path = [{ x, z }]; this.pi = 0; this.pace = E.walk * 1.4; } }

    // --- aim and fire
    const g = GUNS[this.kind], up = this.see || this.sight > -0.35; a.aimOn = up && this.reloadT <= 0; const running = this.path && this.pace > 2.6; if (running && !this.see) a.aimOn = false;
    if (this.last) { const tx = this.last.x - this.pos.x, tz = this.last.z - this.pos.z, ty = this.last.y + (T.car ? 0.9 : 1.2) - (this.pos.y + 1.45), wy = Math.atan2(tx, tz); a.aimYaw = wrap(a.aimYaw + clamp(wrap(wy - a.aimYaw), -E.aimRate * dt, E.aimRate * dt)); a.aimPitch += (Math.atan2(ty, Math.hypot(tx, tz)) - a.aimPitch) * Math.min(1, E.aimRate * dt); }
    if (this.reloadT > 0) { this.reloadT -= dt; a.reload = 1 - Math.max(0, this.reloadT) / (g.shells ? 2.4 : g.reload); if (this.reloadT <= 0) { a.reload = -1; this.mag = g.mag; G.audio.play('mag_in', this.pos, { gain: 0.4 }); } return; }
    if (this.mag <= 0) { this.reloadT = g.shells ? 2.4 : g.reload; G.audio.play('mag_out', this.pos, { gain: 0.4 }); if (this.mode === 'peek') { this.mode = 'peek'; this.modeT = 0; } return; }
    this.cool -= dt; if (a.pump >= 0) { a.pump += dt / 0.4; if (a.pump >= 1) a.pump = -1; }
    if (!this.see || this.flinchT > 0 || a.aim < 0.9 || this.sight < E.reaction[0] || Math.abs(wrap(Math.atan2(dx, dz) - a.aimYaw)) > 0.2 || G.state !== 'play') return;
    if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0) this.burst = g.auto ? E.burst[0] + r.int(E.burst[1] - E.burst[0] + 1) : g.pellets > 1 ? 1 : 1 + r.int(3); return; }
    if (this.cool > 0) return;
    this.fire(g, T, dist); if (--this.burst <= 0) this.rest = r.span(E.burstGap) * (g.pellets > 1 ? 1.5 : 1);
  }

  fire(g, T, dist) {
    const { G } = this, r = G.rng, a = this.actor; this.cool = g.auto ? g.rate * 1.15 : Math.max(g.rate, 0.26); this.mag--; a.gunPoint('muzzle', muz);
    dir.set(T.pos.x - muz.x, T.pos.y + (T.low ? E.lowAim : T.car ? 0.8 : r.range(0.95, 1.35)) - muz.y, T.pos.z - muz.z).normalize();
    const block = G.shots.trace(muz, dir, dist, this); if (block.what === 'body' && block.body.team === 'gang') { this.modeT = 0; return; }
    const settle = this.sight < E.reaction[0] + E.settle ? 1.9 : 1, spread = (E.spread + dist * E.spreadFar + (T.speed || 0) * 0.32) * settle * (g.pellets > 1 ? 0.75 : 1);
    if (g.pellets > 1) dir.x += r.spread() * 0.03, dir.z += r.spread() * 0.03, dir.normalize();
    G.shots.fire(this, this.kind, muz.clone(), dir.clone(), muz.clone(), spread + (g.pellets > 1 ? g.spread : 0), { scale: E.damageScale * this.damageScale });
    a.recoil(g.back, g.flip * 0.6, r.spread() * 2); a.gun.flash.visible = true; a.gun.flash.rotation.z = r.range(0, 6); a.gun.flash.scale.setScalar(r.range(0.8, 1.2) * (g.pellets > 1 ? 1.6 : 1)); a.gun.flashT = GUNS.flashTime; if (g.pump) a.pump = 0;
    G.fx.muzzle(muz, dir, g.pellets > 1); G.audio.play(this.kind, muz, { gain: 0.75 });
  }

  // Look for a nearby cell that is either hidden from the target or has a clear shot at a sensible range.
  pickSpot(T, dist) {
    const { G, sys } = this, r = G.rng, nav = sys.navAt(this.pos) || sys.home, hide = this.mode === 'peek' && r.chance(0.6) && this.see; this.mode = hide ? 'cover' : 'peek'; this.modeT = r.span(hide ? E.coverTime : E.peekTime); this.repath = E.repath;
    const at = this.last || T.pos; let best = null, bs = -1e9;
    for (let k = 0; k < 26; k++) {
      const q = r.range(0, 6.283), l = r.range(1.5, hide ? E.coverRange * 0.7 : E.coverRange), x = this.pos.x + Math.cos(q) * l, z = this.pos.z + Math.sin(q) * l; if (!nav.cost[nav.cell(x, z)]) continue;
      const d = Math.hypot(x - at.x, z - at.z), y = heightAt(x, z), clear = G.physics.clear(x, y + 1.3, z, at.x, at.y + (T.low ? E.lowAim : 1.4), at.z); if (hide === clear) continue;
      let s = -l * (hide ? 1 : 0.45) - Math.max(0, E.keepMin - d) * 3 - Math.max(0, d - E.keepMax) * 0.9; for (const o of sys.thugs) if (o !== this && !o.dead && !o.gone) { const e = Math.hypot((o.goal || o.pos).x - x, (o.goal || o.pos).z - z); if (e < 3) s -= (3 - e) * 2.5; }
      s += r.range(0, 2.5); if (s > bs) { bs = s; best = { x, z }; }
    }
    if (!best && !hide) best = { x: at.x + r.spread() * 3, z: at.z + r.spread() * 3 };              // nowhere to shoot from yet: come closer
    if (!best) { this.mode = 'peek'; this.modeT = 0.8; return; }
    this.goal = best; this.go(best.x, best.z, E.speed, true);
  }
}

// ---------------------------------------------------------------- the crowd
export class Npcs {
  constructor(G) { this.G = G; this.home = this.nav = new Nav(G); this.towns = [0, 1].map(() => new Nav(G, 0, -200, PEDS.town)); this.town = this.work = null; this.peds = []; this.thugs = []; this.cast = {}; }

  // The map for somebody standing here: the block's own, or the one that moves through the city with the player.
  navAt(p) { return p.z > -BLOCK.half + 1 ? this.home : this.town && this.town.has(p.x, p.z) ? this.town : null; }
  lineAt(p, x, z) { const n = this.navAt(p); return n && n.has(x, z) ? n.line(p.x, p.z, x, z) : Infinity; }

  // In the city, the map follows the player: a few rows of the next one are measured in every step, and it takes over when it is complete.
  explore() {
    const { G } = this, f = G.focus, P = G.player, v0 = P.car ? P.car.vel : P.vel; if (f.z > CITY.gate + 6 || G.room.inside) { this.town = this.work = null; return; }
    const lead = (s) => clamp(s * 1.3, -PEDS.lead, PEDS.lead), x = Math.round(f.x + lead(v0.x)), z = Math.round(f.z + lead(v0.z));
    if (this.work) { if (this.work.survey(PEDS.survey)) { this.town = this.work; this.work = null; } } else if (!this.town || Math.hypot(x - this.town.cx, z - this.town.cz) > PEDS.recentre) this.work = this.towns.find((t) => t !== this.town).at(x, z);
  }

  // People who are gone, or left far behind, turn up again somewhere the player is not looking.
  settle() {
    const { G } = this, f = G.focus, r = G.rng, out = f.z < CITY.gate - 4, nav = out ? this.town : this.home; if (!nav || !nav.walk.length) return; const n = this.peds.length;
    for (let i = 0; i < n; i++) {
      const p = this.peds[(this.turn = ((this.turn || 0) + 1) % n)], d = Math.hypot(p.pos.x - f.x, p.pos.z - f.z), lost = out ? d > PEDS.leash : p.pos.z < CITY.gate - 4; if (!(p.gone || (p.dead && p.deadT > PEDS.respawnDelay && d > PEDS.respawnDist) || (!p.dead && lost && !p.car))) continue;
      if (!p.gone && d < PEDS.farAway && onScreen(G, p.pos)) continue;
      for (let k = 0; k < 9; k++) { const c = r.pick(nav.walk), q = Math.hypot(c[0] - f.x, c[1] - f.z); if (out ? q < PEDS.closest || q > PEDS.farAway : q < PEDS.respawnDist) continue; if (!(out && q > PEDS.popFrom) && onScreen(G, w.set(c[0], heightAt(c[0], c[1]), c[1]))) continue; p.revive(c[0], c[1]); return; }
    }
  }

  build() {
    this.nav.build(); const { G } = this;
    for (let i = 0; i < PEDS.count; i++) { const look = CIVS[i % CIVS.length], p = new Ped(this, look, i); p.name = look[0] === 'f' ? 'f' : 'm'; this.peds.push(p); }
    for (let i = 0; i < E.pool; i++) this.thugs.push(new Thug(this, MEN[i % MEN.length], 'pistol'));     // Vin's men
    for (const n of CREW) this.thugs.push(new Thug(this, n, 'pistol', { role: 'crew' }));                       // the lot crew
    this.thugs.push(new Thug(this, 'dez', 'pistol', { role: 'dez' }));
    for (const n of ['mags', 'vin', 'rourke', 'police', 'pilot']) this.cast[n] = new Person(this, n, { name: n, team: 'story', immortal: true, hp: 100 });
    this.reset();
  }

  style() { return { scale: this.G.rng.span(PEDS.heights) }; }

  reset() {
    const { G } = this, r = G.rng; for (const t of this.thugs) { t.remove(); t.onDeath = null; } for (const k of Object.keys(this.cast)) { const c = this.cast[k]; c.actor.reset(); c.pos = c.actor.pos; c.dead = c.gone = false; c.hp = c.maxHp = 100; c.immortal = true; c.path = null; c.face = null; c.low = false; c.onDeath = c.onHurt = c.onArrive = null; c.remove(); }
    this.peds.forEach((p) => { const c = r.pick(this.nav.walk); p.revive(c[0], c[1]); }); this.pair(this.peds[0], this.peds[2], -30.5, 33.6); this.pair(this.peds[1], this.peds[3], 6.0, -8.4); this.queue = 0; this.tidy = 0; this.refresh();
  }

  pair(a, b, x, z) { a.put(x, z); b.put(x + 0.95, z + 0.35); for (const [p, o] of [[a, b], [b, a]]) { p.state = 'idle'; p.wait = 60; p.partner = o; p.path = null; p.want = false; p.actor.play(p === a ? 'talk' : 'hips'); p.turnTo(o.pos.x, o.pos.z); p.actor.yaw = p.face; } a.actor.talk = true; }

  // A scene is about to play here. Passers-by who cannot be seen are moved on, the others walk away, and nobody strolls through until it is over.
  clearOut(x, z, r) {
    const { G } = this, C = G.camera.cam.position; this.keep = { x, z, r };
    for (const p of this.peds) {
      if (p.gone || p.dead || p.partner || p.car || Math.hypot(p.pos.x - x, p.pos.z - z) > r + 1.5) { if (p.state === 'walk' && p.path && p.trespass()) p.plan(); continue; }
      if (onScreen(G, p.pos) || p.pos.distanceTo(C) < 2.5) { if (p.state === 'idle' || p.state === 'walk') { p.state = 'walk'; p.actor.play('idle'); p.pace = p.stroll; p.plan(); } continue; }
      for (let k = 0; k < 14; k++) { const c = G.rng.pick(this.nav.walk); v.set(c[0], 0.15, c[1]); if (Math.hypot(c[0] - x, c[1] - z) < r + 14 || z < CITY.gate || Math.hypot(c[0] - G.focus.x, c[1] - G.focus.z) < 18 || onScreen(G, v)) continue; p.revive(c[0], c[1]); break; }
    }
  }

  refresh() { this.G.people = [this.G.player, ...this.peds, ...this.thugs.filter((t) => !t.gone), ...Object.values(this.cast).filter((c) => !c.gone)]; }

  // Bring a gunman in at a place. Returns the person.
  thug(kind, x, z, yaw, o = {}) { const pool = this.thugs.filter((p) => p.role === (o.role || '')); let t = pool.find((p) => p.gone) || pool.filter((p) => p.dead).sort((a, b) => (onScreen(this.G, a.pos) - onScreen(this.G, b.pos)) || b.deadT - a.deadT)[0]; if (!t) return null; t.arm(kind, o); t.put(x, z, yaw); t.actor.aimYaw = yaw; this.refresh(); return t; }
  bring(name, x, z, yaw, base = 'idle') { const c = this.cast[name], step = c.actor.onStep; c.actor.reset(); c.actor.onStep = step; c.pos = c.actor.pos; c.gone = c.dead = false; c.car = null; c.hp = c.maxHp; c.put(x, z, yaw); c.face = yaw; c.actor.play(base); this.refresh(); return c; }
  get alive() { return this.thugs.filter((t) => !t.gone && !t.dead); }

  noise(at, radius, by) {
    for (const p of this.peds) { const d = p.pos.distanceTo(at); if (d < radius && !(by === p)) p.scare(at, d < 6); }
    if (by && by.isPlayer && radius > 20) for (const t of this.thugs) if (!t.gone && !t.dead && t.pos.distanceTo(at) < E.hear) t.alert(by.pos);
  }

  driverFlees(car) {                                   // whoever was driving becomes a frightened pedestrian
    const far = this.peds.filter((p) => (!p.partner || p.dead) && (p.gone || !onScreen(this.G, p.pos))).sort((a, b) => b.pos.distanceToSquared(this.G.focus) - a.pos.distanceToSquared(this.G.focus))[0]; if (!far) return; car.doorPoint(1, v); const x = v.x, z = v.z; far.revive(x, z); far.exitCar = null; far.scare(car.pos, true);
  }

  step(dt) {
    const { G } = this; for (const p of G.people) { if (p === G.player) continue; if (p.think) p.think(dt); p.step(dt); }
    const w1 = this.peds[this.queue++ % this.peds.length]; if (w1.want && !w1.dead && !w1.gone) w1.plan();       // at most one search per step
    this.explore(); this.moveT = (this.moveT || 0) - dt; if (this.moveT <= 0) { this.moveT = PEDS.moveEvery; this.settle(); }
    this.tidy = (this.tidy || 0) - dt; if (this.tidy <= 0) { this.tidy = 1; this.refresh(); }
  }

  update(dt) {
    const f = this.G.focus, cam = this.G.camera.cam.position;
    for (const p of this.G.people) { if (p === this.G.player) continue; const d = p.pos.distanceTo(cam); p.actor.castShadows(d < BODY.shadowDist); p.update(dt, d > BODY.animFar ? BODY.animFarEvery : 1); }
    this.near = f;
  }
}
