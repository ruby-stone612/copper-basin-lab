// Orbit camera with collision, aiming, recoil and shake, plus the car camera and the dialogue shots.
import * as THREE from 'three';
import { CAMERA as C, LAMPS, LOOK, RENDER, ROOM } from './config.js';

const R = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, ease = (r, dt) => 1 - Math.exp(-r * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const f = new THREE.Vector3(), r = new THREE.Vector3(), pv = new THREE.Vector3(), o = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();

export class CameraRig {
  constructor(G) {
    this.G = G;
    this.cam = new THREE.PerspectiveCamera(RENDER.fov, 1, RENDER.near, RENDER.far);
    this.dir = new THREE.Vector3(0, 0, 1); this.bars = 0;
    this.reset();
  }

  reset() {
    this.yaw = Math.PI; this.pitch = -6 * R; this.d = C.dist; this.side = C.side; this.aim = 0; this.fov = RENDER.fov;
    this.kp = this.ky = this.vp = this.vy = 0; this.trauma = 0; this.idle = 0; this.shot = null; this.blend = 0; this.sprint = 0; this.mode = null; this.mix = 1; this.swing = 0;
  }

  // Mouse movement in pixels.
  look(dx, dy, aiming) {
    if (this.shot) return;
    const s = LOOK.sensitivity * (aiming ? LOOK.aimFactor : 1);
    if (dx || dy) { this.idle = 0; this.swing = 0; }
    this.yaw = wrap(this.yaw - dx * s);
    this.pitch = Math.max(C.minPitch * R, Math.min(C.maxPitch * R, this.pitch - dy * s * (LOOK.invertY ? -1 : 1)));
  }

  kick(up, side) { this.vp += up * R * C.recoilKick; this.vy += side * R * C.recoilKick; this.pitch = Math.min(C.maxPitch * R, this.pitch + up * R * C.recoilKeep); }
  shake(k) { this.trauma = Math.min(1, this.trauma + k); }
  forward(out) { const p = this.pitch + this.kp, y = this.yaw + this.ky; return out.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)); }

  // Dialogue framing: over(listener shoulder, on the speaker), front(one person), or free(position, target).
  over(speaker, listener, flip) { this.shot = { type: 'over', a: speaker, b: listener, s: flip ? -1 : 1, t: 0 }; }
  front(actor, side = 1, dist = C.talkDist) { this.shot = { type: 'front', a: actor, s: side, d: dist, t: 0 }; }
  free(from, to, fov, drift, key) { this.shot = { type: 'free', from: from.clone(), to: to.clone(), fov: fov || C.talkFov, drift, key, t: 0 }; }
  release() { if (!this.shot) return; this.shot = null; this.idle = 0; }

  // Where the soft light for a close-up goes: between the camera and the face, a little to one side.
  light(S, at, side) {
    f.subVectors(this.cam.position, at).setY(0).normalize(); r.set(f.z, 0, -f.x);
    S.face = (S.face || new THREE.Vector3()).copy(at).addScaledVector(f, LAMPS.keyAhead).addScaledVector(r, LAMPS.keySide * side); S.face.y += LAMPS.keyUp;
  }

  // Move from a point along a direction without passing through walls.
  sweep(from, dir, dist, grow) { const h = this.G.physics.ray(from, dir, dist, { grow, posts: false }); return h.hit ? Math.max(0, h.t) : dist; }

  update(dt) {
    const { G, cam } = this, P = G.player;
    // springs and shake run in every mode
    this.vp += (-C.recoilSpring * this.kp - C.recoilDamp * this.vp) * dt; this.kp += this.vp * dt;
    this.vy += (-C.recoilSpring * this.ky - C.recoilDamp * this.vy) * dt; this.ky += this.vy * dt;
    this.trauma = Math.max(0, this.trauma - C.shakeDecay * dt);
    const s2 = this.trauma * this.trauma, T = G.time, n = (k) => Math.sin(T * 37 * k + k * 11) * 0.6 + Math.sin(T * 61 * k + k * 3) * 0.4;
    this.bars += ((this.shot ? 1 : 0) - this.bars) * ease(7, dt);

    // getting in or out of a car glides from one view to the other instead of jumping
    const mode = this.shot ? 'shot' : P.car ? 'car' : 'foot'; if (mode !== this.mode) { if (this.mode && mode !== 'shot' && this.mode !== 'shot') { this.was = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov }; this.mix = 0; } else this.mix = 1; this.mode = mode; }
    if (this.shot) this.frameShot(dt);
    else if (P.car) this.follow(dt, P.car);
    else this.orbit(dt, P);
    let fov = this.fov; if (this.mix < 1) { this.mix = Math.min(1, this.mix + dt / C.blendTime); const k = this.mix * this.mix * (3 - 2 * this.mix), w = this.was; cam.position.lerpVectors(w.p, cam.position, k); cam.quaternion.slerpQuaternions(w.q, cam.quaternion, k); fov = lerp(w.fov, fov, k); }

    if (s2 > 1e-4) {
      cam.position.x += n(1.1) * C.shakeMove * s2; cam.position.y += n(1.3) * C.shakeMove * s2;
      cam.rotateX(n(0.9) * C.shakeAngle * R * s2); cam.rotateY(n(1.2) * C.shakeAngle * R * s2); cam.rotateZ(n(0.7) * C.shakeAngle * R * s2);
    }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    cam.getWorldDirection(this.dir);
  }

  orbit(dt, P) {
    const { G, cam } = this;
    this.aim += ((P.aiming ? 1 : 0) - this.aim) * ease(C.zoomRate, dt);
    this.sprint += ((P.sprinting ? 1 : 0) - this.sprint) * ease(4, dt);
    const k = this.aim, z = P.gunSpec ? P.gunSpec.zoom : 1;
    this.fov = lerp(lerp(RENDER.fov, C.sprintFov, this.sprint), C.aimFov * z, k);
    this.forward(f); r.set(-Math.cos(this.yaw + this.ky), 0, Math.sin(this.yaw + this.ky));
    pv.set(P.pos.x, P.viewY + lerp(C.height, C.aimHeight, k), P.pos.z);
    let side = lerp(C.side, C.aimSide, k);
    side = Math.min(side, Math.max(0, this.sweep(pv, r, side + C.radius, 0) - C.radius));
    this.side += (side - this.side) * (side < this.side ? 1 : ease(8, dt));
    pv.addScaledVector(r, this.side);
    t.copy(f).negate();
    const want = lerp(G.room.inside ? ROOM.camera : C.dist, C.aimDist, k), d = Math.max(C.minDist, this.sweep(pv, t, want, C.radius));
    this.d = d < this.d ? lerp(this.d, d, d < want - 0.01 ? 1 : ease(C.zoomRate, dt)) : this.d + (d - this.d) * ease(C.zoomRate * 0.6, dt);
    cam.position.copy(pv).addScaledVector(t, this.d);
    cam.lookAt(o.copy(cam.position).add(f));
    P.actor.show(this.d > C.hideBelow);
  }

  follow(dt, car) {
    const { G, cam } = this, v = Math.hypot(car.vel.x, car.vel.z), k = Math.min(1, v / 30);
    this.idle += dt; this.aim *= 0.9; this.d = C.dist;
    if (this.idle > C.carRecentreDelay && v > 2) {
      const back = car.speed < -1, goal = back ? this.yaw : Math.atan2(car.vel.x, car.vel.z);
      this.yaw = wrap(this.yaw + wrap(goal - this.yaw) * ease(C.carRecentre, dt));
      this.pitch += (-C.carPitch * R - this.pitch) * ease(C.carRecentre, dt);
    }
    if (this.swing > 0) { this.swing -= dt; const s = ease(C.carSwing, dt); this.yaw = wrap(this.yaw + wrap(car.yaw - this.yaw) * s); this.pitch += (-C.carPitch * R - this.pitch) * s; }      // just got in: come round behind the car
    this.fov += (lerp(C.carFov, C.carFovFast, k * k) - this.fov) * ease(5, dt);
    this.forward(f); t.copy(f).negate();
    pv.set(car.pos.x, car.pos.y + C.carHeight, car.pos.z);
    const want = C.carDist * (car.dims.len / 4.7) * lerp(1, 0.92, k), d = Math.max(1.6, this.sweep(pv, t, want, C.radius));
    this.cd = this.cd === undefined ? d : d < this.cd ? d : this.cd + (d - this.cd) * ease(4, dt);
    cam.position.copy(pv).addScaledVector(t, this.cd);
    cam.position.y = Math.max(cam.position.y, 0.4);
    cam.lookAt(o.copy(cam.position).add(f));
    if (v > 18) this.trauma = Math.max(this.trauma, (v - 18) / 60);
  }

  frameShot(dt) {
    const { cam } = this, S = this.shot; S.t += dt; this.G.player.actor.show(true);
    const breathe = Math.sin(S.t * 0.7) * 0.012, creep = Math.min(S.t, C.creepMax);   // a slow push in that stops, however long the player waits
    if (S.type === 'free') {
      cam.position.copy(S.from); if (S.drift) cam.position.addScaledVector(S.drift, Math.min(S.t, C.driftMax));
      cam.lookAt(S.to); this.fov = S.fov; if (S.key) this.light(S, S.to, S.key); return;
    }
    S.a.bone('head', a); a.y += 0.09;
    if (S.type === 'over') {
      S.b.bone('head', b); b.y += 0.09;
      f.subVectors(a, b); f.y = 0; const gap = f.length() || 1; f.divideScalar(gap); r.set(-f.z, 0, f.x).multiplyScalar(S.s);
      t.copy(f).multiplyScalar(-C.talkBack + creep * 0.012).addScaledVector(r, C.talkSide); t.y += 0.10 + breathe;
      const l = t.length(); t.divideScalar(l);
      cam.position.copy(b).addScaledVector(t, Math.max(0.35, this.sweep(b, t, l, 0.15)));
      o.copy(a).addScaledVector(r, 0.14); o.y -= 0.10; cam.lookAt(o); this.fov = C.talkFov; this.light(S, a, -S.s);
    } else {
      const y = S.a.yaw + S.s * 0.55; t.set(Math.sin(y), 0.02 + breathe, Math.cos(y)).normalize();
      cam.position.copy(a).addScaledVector(t, Math.max(0.5, this.sweep(a, t, S.d - creep * 0.015, 0.15)));
      o.copy(a); o.y -= 0.10; cam.lookAt(o); this.fov = C.talkFov; this.light(S, a, S.s);
    }
  }
}
