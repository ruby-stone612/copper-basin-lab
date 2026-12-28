// Bullets: finds what each one hits, applies damage and calls up the right effects. Also the player's guns: ammo, reloads, recoil.
import * as THREE from 'three';
import { ENEMY, GUNS } from './config.js';
import { rayBody, rayCar } from './physics.js';

const R = Math.PI / 180, KINDS = ['pistol', 'smg', 'shotgun'];
const d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

// Tilt a direction by a random angle inside a cone given in degrees.
function scatter(dir, deg, rng) {
  u.crossVectors(Math.abs(dir.y) > 0.95 ? w.set(1, 0, 0) : UP, dir).normalize(); w.crossVectors(dir, u);
  const a = rng.range(0, Math.PI * 2), k = Math.tan(deg * R * Math.sqrt(rng.next()));
  return d.copy(dir).addScaledVector(u, Math.cos(a) * k).addScaledVector(w, Math.sin(a) * k).normalize();
}

export class Ballistics {
  constructor(G) { this.G = G; this.count = 0; this.targets = []; }

  reset() { this.targets = []; this.count = 0; }

  // Nearest thing a bullet would meet. skip is the shooter, from is how far along the ray to start counting.
  trace(o, dir, max, skip, from = 0) {
    const { G } = this;
    const start = from ? o.clone().addScaledVector(dir, from) : o, best = { t: max, what: null };
    const g = G.physics.ray(start, dir, max, { bullets: true });
    if (g.hit) { best.t = g.t; best.what = 'world'; best.hit = g; }
    for (const b of G.people) {
      if (b === skip || b.gone || (b.dead && b.actor.action && b.actor.action.t > 0.5) || b.car) continue;
      const h = rayBody(start, dir, best.t, b.pos.x, b.pos.y, b.pos.z, b.actor.scale * (b.low ? ENEMY.lowScale : 1));
      if (h) { best.t = h.t; best.what = 'body'; best.body = b; best.part = h.part; }
    }
    for (const c of G.cars.list) {
      if (c === (skip && skip.car)) continue;
      const h = rayCar(start, dir, best.t, c);
      if (h) { best.t = h.t; best.what = 'car'; best.car = c; best.n = h; }
    }
    for (const x of this.targets) {
      if (x.done) continue;
      w.subVectors(x.pos, start); const k = w.dot(dir);
      if (k > 0 && k < best.t && w.addScaledVector(dir, -k).lengthSq() < x.r * x.r) { best.t = k; best.what = 'target'; best.target = x; }
    }
    G.world.looseNear(start.x + dir.x * best.t * 0.5, start.z + dir.z * best.t * 0.5, best.t * 0.5 + 1, (l) => {
      w.subVectors(l.pos, start); w.y += l.box.max.y * 0.5; const k = w.dot(dir);
      if (k > 0 && k < best.t && Math.hypot(w.x - dir.x * k, w.z - dir.z * k) < l.r && Math.abs(w.y - dir.y * k) < l.box.max.y * 0.55) { best.t = k; best.what = 'loose'; best.loose = l; }
    });
    best.t += from;
    return best;
  }

  // One trigger pull. eye is where the ray starts, muzzle where it is seen to come from.
  fire(who, kind, eye, dir, muzzle, spread, { scale = 1, from = 0 } = {}) {
    const { G } = this, g = GUNS[kind]; let struck = null;
    for (let i = 0; i < g.pellets; i++) {
      scatter(dir, spread, G.rng);
      let h = this.trace(eye, d, GUNS.range, who, from);
      p.copy(eye).addScaledVector(d, h.t);
      if (who === G.player) {                             // a wall between the gun and the target stops the shot there
        m.subVectors(p, muzzle); const l = m.length();
        if (l > 0.5) { m.divideScalar(l); const k = G.physics.ray(muzzle, m, l - 0.25, { bullets: true, ground: false }); if (k.hit) { h = { t: k.t, what: 'world', hit: k }; p.copy(muzzle).addScaledVector(m, k.t); d.copy(m); } }
      }
      const far = muzzle.distanceTo(p), fall = g.falloff ? Math.max(0.25, 1 - Math.max(0, far - g.falloff * 0.4) / g.falloff) : 1;
      const r = this.land(who, g, h, p, d.clone(), scale * fall);
      if (r && (!struck || r.kill || r.head)) struck = r;
      if (g.pellets > 1 ? i % 3 === 0 : (this.count++ % GUNS.tracerEvery) === 0) G.fx.tracer(muzzle, p, 5);
    }
    G.npc.noise(muzzle, GUNS.noiseRadius, who);
    return struck;
  }

  land(who, g, h, at, dir, scale) {
    const { G } = this, dmg = g.damage * scale;
    if (h.what === 'body') {
      const k = h.part === 'head' ? GUNS.headshot : h.part === 'legs' ? GUNS.limb : 1, was = h.body.dead;
      G.fx.blood(at, dir, h.part === 'head' ? 1.4 : 0.9); G.audio.play('flesh', at, { gain: 0.8 });
      h.body.hurt(dmg * k, dir, who, h.part);
      return was ? null : { kill: h.body.dead, head: h.part === 'head' };
    }
    if (h.what === 'car') {
      G.fx.impact(at, h.n.nx, h.n.ny, h.n.nz, 'metal', dir); G.audio.play('ping', at, { gain: 0.7 });
      h.car.damage(dmg * h.car.bulletScale, who);
      return h.car.isTarget ? { kill: false, head: false } : null;
    }
    if (h.what === 'target') { h.target.done = true; h.target.hit(at, dir); return { kill: true, head: false }; }
    if (h.what === 'loose') { G.fx.impact(at, -dir.x, 0, -dir.z, h.loose.stuff || (h.loose.kind === 'cardbox' || h.loose.kind === 'cone' ? 'soft' : 'metal'), dir); if (h.loose.kind !== 'hydrant' || h.loose.broken) G.world.knock(h.loose, dir.x * 2.2 * Math.min(2, dmg / 20), 1.4, dir.z * 2.2 * Math.min(2, dmg / 20)); else G.world.knock(h.loose, dir.x, 2, dir.z); return null; }
    if (h.what === 'world') { G.fx.impact(at, h.hit.nx, h.hit.ny, h.hit.nz, h.hit.surf, dir); G.audio.play(IMPACT[h.hit.surf] || 'hit_stone', at, { gain: 0.55 }); }
    return null;
  }

  // Damage and shove everything near a blast.
  blast(at, radius, damage, who) {
    const { G } = this;
    const near = (b, y) => { w.set(b.x - at.x, b.y + y - at.y, b.z - at.z); return w.length(); };
    for (const b of G.people) { const l = near(b.pos, 0.9); if (l < radius && !b.dead) b.hurt(damage * (1 - l / radius), w.normalize().clone(), who, 'torso'); }
    for (const c of G.cars.list) { const l = near(c.pos, 0.5); if (l < radius && l > 0.5) { c.damage(damage * 1.3 * (1 - l / radius), who); c.vel.x += w.x / l * 5 * (1 - l / radius); c.vel.z += w.z / l * 5 * (1 - l / radius); } }
    G.world.looseNear(at.x, at.z, radius, (o, dx, dz) => { const l = Math.hypot(dx, dz) || 1; G.world.knock(o, dx / l * 8, 5, dz / l * 8); });
  }
}
const IMPACT = { metal: 'ping', glass: 'hit_glass', wood: 'hit_wood', soft: 'hit_wood', brick: 'hit_stone', concrete: 'hit_stone', asphalt: 'hit_stone' };

export class Arsenal {
  constructor(G, owner) { this.G = G; this.who = owner; this.reset(); }

  reset() {
    this.own = {}; for (const k of KINDS) this.own[k] = { has: false, mag: 0, spare: 0 };
    this.kind = null; this.next = null; this.cool = 0; this.swap = 0; this.reloading = -1; this.bloom = 0; this.hold = 0; this.pump = 0; this.dry = 0; this.queued = false;
  }

  give(kind, mag, spare) {
    const o = this.own[kind], g = GUNS[kind], fresh = !o.has;
    o.has = true; if (fresh) o.mag = Math.min(g.mag, mag === undefined ? g.mag : mag);
    o.spare = Math.min(g.maxSpare, o.spare + (spare === undefined ? g.spare : spare));
    return fresh;
  }

  addAmmo(kind, n) { const o = this.own[kind], g = GUNS[kind]; if (!o.has) return 0; const was = o.spare; o.spare = Math.min(g.maxSpare, o.spare + n); return o.spare - was; }
  snapshot() { return JSON.parse(JSON.stringify({ own: this.own, kind: this.kind })); }
  restore(s) { this.reset(); this.own = JSON.parse(JSON.stringify(s.own)); this.kind = null; if (s.kind) this.select(s.kind); this.who.actor.setGun(this.kind); }

  select(kind) {
    if (kind && !this.own[kind].has) return;
    if (kind === this.kind && !this.next) return;
    this.next = kind || 'none'; this.swap = GUNS.swapTime; this.reloading = -1; this.who.actor.reload = -1;
  }

  startReload() {
    if (!this.kind || this.reloading >= 0 || this.swap > 0) return;
    const o = this.own[this.kind], g = GUNS[this.kind];
    if (o.mag >= g.mag || o.spare <= 0) return;
    this.reloading = 0; this.stage = 0; this.G.audio.play(g.shells ? 'shell_in' : 'mag_out', this.who.pos, { gain: 0.7, delay: g.shells ? 0.2 : 0.15 });
  }

  // want: fire held, fire pressed. Runs once per simulation step.
  step(dt, held, pressed, allowed) {
    const { G, who } = this, a = who.actor;
    this.cool = Math.max(-0.05, this.cool - dt); this.hold = Math.max(0, this.hold - dt); this.dry = Math.max(0, this.dry - dt);
    this.bloom = Math.max(0, this.bloom - GUNS.spreadRecover * dt * (who.speed > 1 ? 0.7 : 1));
    if (this.swap > 0) {
      this.swap -= dt;
      if (this.next && this.swap < GUNS.swapTime / 2) { this.kind = this.next === 'none' ? null : this.next; this.next = null; a.setGun(who.car ? null : this.kind); if (this.kind) G.audio.play('draw', who.pos, { gain: 0.5 }); }
      return;
    }
    const kind = this.kind; if (!kind) return;
    const o = this.own[kind], g = GUNS[kind];
    if (g.pump && this.pump > 0) {
      const was = this.pump; this.pump -= dt;
      a.pump = this.pump > 0 && this.pump < g.pump ? 1 - this.pump / g.pump : -1;
      if (was >= g.pump && this.pump < g.pump) G.audio.play('pump', who.pos, { gain: 0.8 });
      if (was >= g.pump * 0.5 && this.pump < g.pump * 0.5 && !who.car) this.eject('shell');
    }
    if (this.reloading >= 0) {
      this.reloading += dt; a.reload = Math.min(1, this.reloading / g.reload);
      if (!g.shells && this.stage === 0 && this.reloading > g.reload * 0.62) { this.stage = 1; G.audio.play('mag_in', who.pos, { gain: 0.8 }); }
      if (!g.shells && this.stage === 1 && this.reloading > g.reload * 0.88) { this.stage = 2; G.audio.play('slide', who.pos, { gain: 0.8 }); a.slide = 1; }
      if (g.shells && pressed && o.mag > 0) this.queued = true;
      if (this.reloading >= g.reload) {
        if (g.shells) {
          o.mag++; o.spare--;
          if (o.mag < g.mag && o.spare > 0 && !this.queued) { this.reloading = 0; G.audio.play('shell_in', who.pos, { gain: 0.7, delay: 0.2 }); } else { this.reloading = -1; a.reload = -1; if (!this.queued) { this.pump = g.pump; } }
        } else { const n = Math.min(g.mag - o.mag, o.spare); o.mag += n; o.spare -= n; this.reloading = -1; a.reload = -1; }
      }
      if (!(g.shells && this.queued && this.reloading < 0)) return;
    }
    const pull = g.auto ? held : pressed || this.queued;
    this.queued = false;
    if (!pull || !allowed) return;
    this.hold = GUNS.aimHold;
    if (o.mag <= 0) { if (this.dry <= 0) { this.dry = GUNS.dryDelay; G.audio.play('dry', who.pos, { gain: 0.7 }); this.startReload(); } return; }
    if (this.cool > 0) { if (!g.auto && this.cool < 0.12) this.queued = true; return; }
    if (a.aim < 0.75 && !who.car) { this.queued = true; return; }        // wait until the gun is actually up
    this.shot(kind, g, o);
  }

  shot(kind, g, o) {
    const { G, who } = this, a = who.actor, C = G.camera, r = G.rng;
    this.cool += g.rate; if (this.cool < 0) this.cool = g.rate;
    o.mag--; G.stats.shots++;
    who.muzzlePoint(m); const muzzle = m.clone();
    C.forward(p); const dir = p.clone(), eye = C.cam.position.clone();
    const from = who.car ? 0.5 : Math.max(0.2, eye.distanceTo(who.pos) * 0.9), res = G.shots.fire(who, kind, eye, dir, muzzle, this.spreadNow(), { from });
    this.bloom = Math.min(g.bloomMax, this.bloom + g.bloom);
    const side = r.spread() * g.side, up = g.up * r.range(0.85, 1.15);
    C.kick(up, side); C.shake(g.shake);
    a.recoil(g.back, g.flip, side * 3); a.gun && this.flashMesh(a.gun, r);
    G.fx.muzzle(muzzle, dir, g.pellets > 1); G.audio.play(kind, muzzle, { gain: 1, near: true });
    if (g.casing && !who.car) this.eject('casing');
    if (g.pump) this.pump = g.rate - 0.12;
    if (res) { G.hud.hitMarker(res.kill, res.head); G.audio.play(res.kill ? 'tick_kill' : 'tick', null, { gain: 0.5 }); G.stats.hits++; if (res.head) G.stats.heads++; }
  }

  flashMesh(gun, r) { gun.flash.visible = true; gun.flash.rotation.z = r.range(0, 6.28); gun.flash.scale.setScalar(r.range(0.8, 1.25) * (gun.kind === 'shotgun' ? 1.6 : gun.kind === 'smg' ? 1.05 : 1)); gun.flashT = GUNS.flashTime; }

  eject(kind) {
    const { G, who } = this, a = who.actor, r = G.rng; if (!a.gun || !a.gun.eject) return;
    a.gunPoint('eject', p); a.gun.root.getWorldQuaternion(q);
    w.set(-1, 0.55 + r.spread() * 0.25, -0.12 + r.spread() * 0.3).applyQuaternion(q).multiplyScalar(r.range(1.7, 2.7));   // guns throw brass to their right
    w.x += who.vel.x * 0.7; w.z += who.vel.z * 0.7;
    G.world.spawnCasing(kind, p, w, q);
    if (kind === 'casing') G.fx.casingSmoke(p, w);
  }

  spreadNow() { const g = GUNS[this.kind], who = this.who; if (who.car) return g.spread + GUNS.carSpread + this.bloom * GUNS.carBloom; return (who.aiming ? g.spread : g.hipSpread) + this.bloom + Math.min(1.6, who.speed * 0.28) + (who.grounded ? 0 : 2); }
}

// Shared by the player and enemies: hide the flash mesh again after a frame or two.
export function tickFlash(gun, dt) { if (gun && gun.flashT > 0) { gun.flashT -= dt; if (gun.flashT <= 0) gun.flash.visible = false; } }
