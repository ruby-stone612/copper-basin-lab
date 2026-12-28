// The player: walking, sprinting, jumping, health, stamina, getting in and out of cars, and holding guns.
import * as THREE from 'three';
import { BODY, BLOCK, CARS, GUNS, PLAYER as P } from './config.js';
import { Actor } from './character.js';
import { Arsenal, tickFlash } from './weapons.js';
import { bound, heightAt, surfaceAt } from './physics.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), v = new THREE.Vector3(), t = new THREE.Vector3(), f = new THREE.Vector3();
const SURF_STEP = { asphalt: 'step_road', concrete: 'step_stone', metal: 'step_metal', wood: 'step_wood', soft: 'step_road' };

export class Player {
  constructor(G) {
    this.G = G; this.isPlayer = true; this.name = 'Lucia'; this.team = 'player';
    this.actor = new Actor(G, 'lucia'); this.pos = this.actor.pos; this.vel = this.actor.vel;
    this.arms = new Arsenal(G, this); this.spawnAt = { x: 0, y: 0, z: 0, yaw: 0 };
    this.reset();
  }

  reset() {
    this.actor.reset(); this.actor.group.visible = true; this.arms.reset(); this.vy = 0; this.hp = P.hp; this.stamina = P.stamina; this.lastHurt = -99; this.lastRun = -99; this.dead = false; this.car = null; this.grounded = true; this.coyote = 0; this.buffer = 0; this.sprinting = false; this.aiming = false;
    this.speed = 0; this.viewY = 0; this.shield = P.spawnShield; this.frozen = false; this.tired = false; this.gone = false; this.entering = null; this.auto = null; this.hurtDir = 0; this.hurtFlash = 0; this.god = false; this.surface = 'concrete'; this.over = null;
    this.actor.onStep = (run, left) => this.step_(run, left);
  }

  get gunSpec() { return this.arms.kind ? GUNS[this.arms.kind] : null; }

  teleport(m) { if (this.entering) this.actor.play('idle'); this.entering = null; this.auto = null; this.pos.set(m.x, m.y === undefined ? heightAt(m.x, m.z) : m.y, m.z); this.vel.set(0, 0, 0); this.vy = 0; this.actor.yaw = m.yaw || 0; this.viewY = this.pos.y; this.grounded = true; this.G.camera.yaw = m.yaw || 0; this.G.camera.pitch = -6 * Math.PI / 180; this.actor.lean = [0, 0]; }

  muzzlePoint(out) {
    if (this.car) { const c = this.car; return out.set(c.pos.x, c.pos.y + c.dims.hgt * 0.72, c.pos.z).addScaledVector(this.G.camera.dir, 1.1); }
    return this.actor.gun ? this.actor.gunPoint('muzzle', out) : out.copy(this.pos).setY(this.pos.y + BODY.chestY);
  }

  step_(run, left) {
    const { G } = this, wet = G.sky.wet > 0.35, s = wet && this.surface !== 'metal' ? 'step_wet' : SURF_STEP[this.surface] || 'step_stone';
    G.audio.play(s, this.pos, { gain: run ? 0.5 : 0.26, rate: 0.94 + (left ? 0.05 : 0) + G.rng.next() * 0.08 });
    if (wet && run) for (let i = 0; i < 3; i++) G.fx.emit(5, this.pos.x, this.pos.y + 0.03, this.pos.z, G.rng.spread() * 1.2, G.rng.range(0.6, 1.6), G.rng.spread() * 1.2, 0.3, 0.02, 0.01, 1.1, 1.2, 1.3, 0.6, { grav: 9 });
  }

  hurt(dmg, dir, by, part) {
    if (this.dead || this.shield > 0 || this.god || this.G.state !== 'play') return;
    const { G } = this;
    this.hp -= dmg * (this.car ? 0.7 : 1); if (P.infiniteHealth) this.hp = P.hp; else if (P.cannotDie) this.hp = Math.max(this.hp, P.minHp); this.lastHurt = G.time; this.hurtFlash = Math.min(1, this.hurtFlash + 0.25 + dmg / 45);
    if (dir) G.hud.damageFrom(Math.atan2(-dir.x, -dir.z));
    G.camera.shake(Math.min(0.5, dmg / 45)); G.audio.play('hurt', null, { gain: 0.5 });
    if (!this.car) { this.actor.flinch = 1; if (dmg > 12) this.actor.act('hit', { upper: true, gain: 0.6 }); }
    if (this.hp <= 0) { this.hp = 0; this.die(dir); }
  }

  die(dir) {
    const { G } = this; this.dead = true; this.actor.dead = true; this.aiming = this.sprinting = false; this.arms.reloading = -1; this.actor.reload = -1; this.actor.aimOn = false;
    if (this.car) G.cars.eject(this);
    const back = dir ? Math.sin(this.actor.yaw) * dir.x + Math.cos(this.actor.yaw) * dir.z < 0 : true;
    this.actor.act(back ? 'die_a' : 'die_b', { hold: true, fade: 0.08 }); this.actor.setGun(null); this.arms.kind = null;
    G.audio.play('down', null, { gain: 0.8 }); G.onPlayerDeath();
  }

  heal(n) { this.hp = Math.min(P.hp, this.hp + n); }

  // One simulation step. first is true on the first step of a frame, when key presses count.
  step(dt, first) {
    const { G } = this, I = G.input, a = this.actor, C = G.camera, free = !this.frozen && !this.dead && G.state === 'play';
    this.shield = Math.max(0, this.shield - dt); this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.5);
    if (!this.dead && G.time - this.lastHurt > P.regenDelay && this.hp < P.regenTo) this.hp = Math.min(P.regenTo, this.hp + P.regenRate * dt);
    if (free && first) {
      for (const [k, w] of [['weapon1', 'pistol'], ['weapon2', 'smg'], ['weapon3', 'shotgun']]) if (I.hit(k) && (!this.car || GUNS[w].carUse)) this.arms.select(w);
      if (I.hit('holster')) this.arms.select(null);
      if (Math.abs(I.wheel) > 8) this.cycle(Math.sign(I.wheel));
      if (I.hit('reload')) this.arms.startReload();
    }
    const canShoot = free && !this.entering && !(this.car && !(this.gunSpec && this.gunSpec.carUse));
    if (this.car) { this.aiming = false; this.arms.step(dt, free && I.mouse[0], free && first && I.mouseEdge[0], canShoot); this.ride(); return; }
    if (this.entering) { this.enterStep(dt); return; }

    // --- where the keys want to go, relative to the camera
    let mx = free ? I.axis('left', 'right') : 0, mz = free ? I.axis('back', 'forward') : 0, l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    const cy = C.yaw, A = this.auto; let wx = Math.sin(cy) * mz - Math.cos(cy) * mx, wz = Math.cos(cy) * mz + Math.sin(cy) * mx;
    if (A) { const ax = A.x - this.pos.x, az = A.z - this.pos.z, d = A.left = Math.hypot(ax, az); l = 1; wx = ax / (d || 1); wz = az / (d || 1); }   // the story walks him to a mark
    this.aiming = free && !!this.arms.kind && I.mouse[2] && this.arms.swap <= 0;
    const aimBody = !!this.arms.kind && (this.aiming || this.arms.hold > 0 || this.aimPoint) && !this.dead;
    if (this.stamina <= 0) this.tired = true; if (this.stamina > P.sprintMin) this.tired = false;
    this.sprinting = l > 0 && free && I.down('sprint') && !this.aiming && !this.tired && this.arms.hold <= 0 && this.arms.reloading < 0;
    const top = A ? Math.min(A.pace, 0.15 + A.left * 5) : this.aiming ? P.aimMove : this.sprinting ? P.sprint : I.down('walk') ? P.walk : P.run, goalX = wx * top, goalZ = wz * top;
    const rate = this.grounded ? (l > 0 ? P.accel : P.friction) : P.airAccel, dx = goalX - this.vel.x, dz = goalZ - this.vel.z, need = Math.hypot(dx, dz), can = rate * dt;
    if (this.grounded || l > 0) { const k = need > can ? can / need : 1; this.vel.x += dx * k; this.vel.z += dz * k; }
    if (this.sprinting && this.grounded && this.speed > 1) { this.stamina = Math.max(0, this.stamina - P.sprintCost * dt); this.lastRun = G.time; } else if (G.time - this.lastRun > P.staminaDelay) this.stamina = Math.min(P.stamina, this.stamina + P.staminaRegen * dt);

    // --- jumping and falling
    this.coyote = this.grounded ? P.coyote : Math.max(0, this.coyote - dt); this.buffer = Math.max(0, this.buffer - dt);
    if (free && first && I.hit('jump')) this.buffer = P.jumpBuffer;
    if (this.buffer > 0 && this.coyote > 0 && this.stamina >= P.jumpCost && !this.aiming) {
      this.vy = P.jumpSpeed; this.grounded = false; this.coyote = this.buffer = 0; this.stamina -= P.jumpCost; this.lastRun = G.time;
      a.act('jump', { fade: 0.06 }); a.air = true; G.audio.play('jump', this.pos, { gain: 0.35 });
    }
    if (!this.grounded) this.vy -= P.gravity * dt;

    // --- move, then resolve against walls, cars and people
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.pos.y += this.vy * dt;
    const out = {}, px = this.pos.x, pz = this.pos.z;
    if (G.physics.pushOut(this.pos, BODY.radius, this.pos.y + BODY.stepUp, this.pos.y + BODY.height, out)) this.slide(out.nx, out.nz);
    if (G.cars.pushOut(this.pos, BODY.radius, this.pos.y, out)) this.slide(out.nx, out.nz);
    for (const o of G.people) {
      if (o === this || o.dead || o.gone || o.car) continue;
      const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, q = Math.hypot(ox, oz), min = BODY.radius * 1.7;
      if (q < min && q > 1e-3 && Math.abs(o.pos.y - this.pos.y) < 1.5) { const k = (min - q) / q; this.pos.x += ox * k * 0.6; this.pos.z += oz * k * 0.6; if (o.nudge) o.nudge(-ox / q, -oz / q, this.speed); }
    }
    if (first) G.world.looseNear(this.pos.x, this.pos.z, BODY.radius, (o, ox, oz) => { if (o.kick && this.speed > 0.8 && o.vel.lengthSq() < 1) G.world.knock(o, this.vel.x * 1.1 + ox, 1.2, this.vel.z * 1.1 + oz); });
    const pushed = Math.hypot(this.pos.x - px, this.pos.z - pz) > 1e-4;
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    const fl = G.physics.floor(this.pos.x, this.pos.z, this.pos.y), below = this.pos.y - fl;
    if (this.vy <= 0 && below <= (this.grounded ? BODY.stepUp : 0.001)) {
      if (!this.grounded) this.land(-this.vy);
      this.pos.y = fl; this.vy = 0; this.grounded = true; a.air = false;
    } else if (this.grounded && below > BODY.stepUp) { this.grounded = false; this.vy = 0; }
    if (!this.grounded && this.vy < -1.5 && !this.dead) { a.air = true; if (!a.action || a.action.name === 'jump' && a.action.t > a.action.clip.dur * 0.9) a.act('fall', { hold: true, fade: 0.2 }); }
    this.surface = G.room.inside ? 'wood' : fl > heightAt(this.pos.x, this.pos.z) + 0.05 ? 'metal' : surfaceAt(this.pos.x, this.pos.z) || (fl < 0.05 ? 'asphalt' : 'concrete');
    this.bounds();

    // --- facing and body language
    if (!aimBody) this.over = null;
    if (aimBody) { this.aimAt(); a.yaw = wrap(a.yaw + wrap(a.aimYaw - a.yaw) * Math.min(1, BODY.turnRate * 1.6 * dt)); } else if (this.speed > 0.3 && !this.dead && (l > 0 || pushed) && !(A && A.back)) {
      const want = l > 0 ? Math.atan2(wx, wz) : Math.atan2(this.vel.x, this.vel.z), turnBy = wrap(want - a.yaw), k = Math.min(1, BODY.turnRate * dt);
      a.yaw = wrap(a.yaw + turnBy * k); a.lean[1] += (Math.max(-0.16, Math.min(0.16, -turnBy * this.speed * 0.03)) - a.lean[1]) * Math.min(1, 8 * dt);
    }
    if (l === 0 || aimBody) a.lean[1] *= 1 - Math.min(1, 8 * dt);
    a.lean[0] += ((this.sprinting ? 0.10 : 0) + (this.grounded && l === 0 && this.speed > 2 ? -0.10 : 0) - a.lean[0]) * Math.min(1, 7 * dt);
    a.aimOn = aimBody && this.arms.reloading < 0 && this.arms.swap <= 0;
    this.viewY += (this.pos.y - this.viewY) * (1 - Math.exp(-(this.grounded ? 14 : 40) * dt));
    this.arms.step(dt, free && I.mouse[0], free && first && I.mouseEdge[0], canShoot);
  }

  slide(nx, nz) { const k = this.vel.x * nx + this.vel.z * nz; if (k < 0) { this.vel.x -= nx * k; this.vel.z -= nz * k; } }

  land(speed) {
    const { G } = this; if (this.dead) return;
    if (speed > 2.5) { this.actor.act('land', { fade: 0.08, rate: 1.25 }); G.audio.play('land', this.pos, { gain: Math.min(0.9, speed * 0.09) }); G.camera.shake(Math.min(0.3, speed * 0.02)); } else this.actor.stopAction();
    if (speed > P.hardLanding) this.hurt((speed - P.hardLanding) * P.fallDamage, null, null, 'legs');
  }

  // Leaving the block, falling through or a bad position puts the player back on solid ground.
  bounds() {
    const p = this.pos, ok = Number.isFinite(p.x + p.y + p.z) && p.y > BLOCK.fallLimit;
    if (!ok) { this.teleport(this.safe || this.G.world.marks.spawn); return; }
    if (bound(p)) this.vel.set(0, 0, 0);
    if (this.grounded && !this.G.room.inside && this.G.time > (this.safeT || 0)) { this.safeT = this.G.time + 1; this.safe = { x: p.x, z: p.z, yaw: this.actor.yaw }; }
  }

  // Aim the gun, not the camera, at whatever is under the crosshair.
  aimAt() {
    const { G } = this, C = G.camera, a = this.actor;
    if (this.aimPoint) { a.bone('chest', v); v.y += 0.14; t.copy(this.aimPoint).sub(v); a.aimYaw = Math.atan2(t.x, t.z); a.aimPitch = Math.atan2(t.y, Math.hypot(t.x, t.z)); return; }   // held on somebody during a scene
    C.forward(f); const from = C.cam.position, start = Math.max(0.2, from.distanceTo(this.pos) * 0.9);
    const h = this.over = G.shots.trace(from, f, 90, this, start); t.copy(from).addScaledVector(f, Math.max(h.t, start + 1.2));
    a.bone('chest', v); v.y += 0.14; t.sub(v);
    a.aimYaw = Math.atan2(t.x, t.z); a.aimPitch += (Math.atan2(t.y, Math.hypot(t.x, t.z)) - a.aimPitch) * 0.5;
  }

  cycle(dir) {
    const list = ['pistol', 'smg', 'shotgun'].filter((k) => this.arms.own[k].has && (!this.car || GUNS[k].carUse)); if (!list.length) return;
    const all = [null, ...list], i = all.indexOf(this.arms.next === 'none' ? null : this.arms.next || this.arms.kind);
    this.arms.select(all[(i + dir + all.length) % all.length]);
  }

  // --- cars
  enter(car) {
    if (this.entering || this.car || this.dead) return; const l = this.pos.clone().sub(car.pos), side = l.x * Math.cos(car.yaw) - l.z * Math.sin(car.yaw) > 0 ? 1 : -1, d = car.doorPoint(side, v);
    this.entering = { car, side, t: 0, x: this.pos.x, z: this.pos.z, walk: Math.max(CARS.enterMin, Math.hypot(d.x - this.pos.x, d.z - this.pos.z) / CARS.enterPace) }; this.vel.set(0, 0, 0); this.arms.reloading = -1; this.actor.reload = -1; this.actor.aimOn = false; this.arms.hold = 0; this.G.audio.play('door', car.pos, { gain: 0.8, delay: this.entering.walk * 0.7 });
  }

  // Where the driver sits, in the world.
  seat(c, side, out) { const s = CARS.seat; c.local(side * (c.air ? 0.2 : s[0]), 0, c.air ? 2.6 : c.dims.door[2] - s[2], out); out.y = c.pos.y + s[1] + (c.air ? 0.9 : c.fleet ? 0.42 : 0); return out; }

  enterStep(dt) {
    const e = this.entering, c = e.car, a = this.actor, S = CARS.seatTime, ease = (k) => k * k * (3 - 2 * k), px = this.pos.x, pz = this.pos.z; e.t += dt;
    if (e.out) {                                        // climbing out: from the seat to the road beside the door
      const k = ease(Math.min(1, e.t / S)), s = this.seat(c, e.side, t); this.pos.set(s.x + (e.x - s.x) * k, s.y + (e.y - s.y) * k, s.z + (e.z - s.z) * k); a.yaw = wrap(c.yaw + e.side * k * Math.PI / 2); if (e.t > S * 0.3) a.play('idle');
      if (e.t >= S) { this.entering = null; this.pos.set(e.x, e.y, e.z); a.setGun(this.arms.kind); } return;
    }
    const d = c.doorPoint(e.side, v);
    if (e.t < e.walk) {
      const s = ease(e.t / e.walk); this.pos.x = e.x + (d.x - e.x) * s; this.pos.z = e.z + (d.z - e.z) * s; this.pos.y = this.G.physics.floor(this.pos.x, this.pos.z, this.pos.y); this.vel.set((this.pos.x - px) / dt, 0, (this.pos.z - pz) / dt); this.speed = this.vel.length();
      a.yaw = wrap(a.yaw + wrap((s < 0.6 && this.speed > 0.6 ? Math.atan2(this.vel.x, this.vel.z) : c.yaw - e.side * Math.PI / 2) - a.yaw) * Math.min(1, 9 * dt)); return;
    }
    const k = ease(Math.min(1, (e.t - e.walk) / S)), s = this.seat(c, e.side, t); this.vel.set(0, 0, 0); this.speed = 0; a.setGun(null); a.play('sit'); this.pos.set(d.x + (s.x - d.x) * k, d.y + (s.y - d.y) * k, d.z + (s.z - d.z) * k); a.yaw = wrap(a.yaw + wrap(c.yaw - a.yaw) * Math.min(1, 12 * dt));
    if (e.t >= e.walk + S) { this.entering = null; this.car = c; this.G.cars.board(c, this); a.group.visible = false; a.play('idle'); }
  }

  ride() {
    const c = this.car, a = this.actor; this.pos.set(c.pos.x, c.pos.y + 0.3, c.pos.z); this.vel.set(c.vel.x, 0, c.vel.z); this.speed = Math.abs(c.speed); this.viewY = this.pos.y; this.grounded = true; a.yaw = c.yaw; a.vel.set(0, 0, 0); this.sprinting = false;
    if (this.G.time - this.lastRun > P.staminaDelay) this.stamina = Math.min(P.stamina, this.stamina + P.staminaRegen * 0.016);
  }

  leave(point, thrown) {
    const c = this.car, a = this.actor; this.car = null; a.group.visible = true; this.vy = 0; this.viewY = point.y; a.yaw = c.yaw; this.shield = 0.3;
    if (thrown) { this.pos.set(point.x, point.y, point.z); this.vel.set(c.vel.x * 0.3, 0, c.vel.z * 0.3); a.setGun(this.arms.kind); return; }
    const side = (point.x - c.pos.x) * Math.cos(c.yaw) - (point.z - c.pos.z) * Math.sin(c.yaw) > 0 ? 1 : -1; this.entering = { car: c, side, out: true, t: 0, x: point.x, y: point.y, z: point.z }; this.vel.set(0, 0, 0); a.setGun(null); a.play('sit'); a.prevW = 0; this.seat(c, side, this.pos);
  }

  update(dt) { tickFlash(this.actor.gun, dt); if (!this.car) this.actor.update(dt); }
}
