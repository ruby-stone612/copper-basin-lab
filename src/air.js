// Planes and the helicopter: airliners that pass over the city, those on the airfield, Vin's jet, and a helicopter that follows somebody with a searchlight or is flown by the player.
import * as THREE from 'three';
import { AIR as A, CARS } from './config.js';
import { Car } from './vehicles.js';
import { heightAt } from './physics.js';

const R = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (r, dt) => 1 - Math.exp(-r * dt), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = new THREE.Vector3(), O = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0), heading = (h) => (180 - h) * R;

// Where an aircraft may be: over the block, or over the city north of it.
function keep(p) {
  const [x0, x1, z0, z1] = A.area, x = p.x, z = p.z; p.x = clamp(x, x0, x1); p.z = clamp(z, z0, z1);
  const over = Math.abs(p.x) - A.block; if (over > 0 && p.z > -A.edge) { if (over < p.z + A.edge) p.x = Math.sign(p.x) * A.block; else p.z = -A.edge; }
  return p.x !== x || p.z !== z;
}

export class Air {
  constructor(G) { this.G = G; this.passes = []; this.timer = 0; this.noise = { rotor: 0, plane: 0, pan: 0 }; this.heliAt = new THREE.Vector3(); }

  build() {
    const { G } = this, F = G.fleet, mat = F.mats.air, put = (k, at) => { const m = new THREE.Mesh(F.geo[k], mat); m.name = 'air_' + k; m.castShadow = m.receiveShadow = true; if (at) { m.position.set(at[0], heightAt(at[0], -at[1]) + (at[3] || 0), -at[1]); m.rotation.y = heading(at[2]); } G.scene.add(m); return m; };
    this.liner = put('airliner', A.liner); this.over = put('airliner'); this.over.castShadow = this.over.receiveShadow = false; this.jet = put('jet', A.jet); this.jet.rotation.order = this.over.rotation.order = 'YXZ';
    this.steps = put('steps'); this.steps.position.copy(this.jet.position); this.steps.rotation.copy(this.jet.rotation); this.steps.translateZ(A.door[1]);
    // the open door of the jet: a dark hole with a little light in it
    const hole = this.hole = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 1.42).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000 })); hole.position.set(A.door[0], A.door[2], A.door[1]); hole.rotation.z = A.door[3]; this.jet.add(hole);
    // solid parts: [half width along the wings, height from, height to, from, to] measured along the body
    const solid = (at, list) => { const y = heightAt(at[0], -at[1]), s = Math.sin(heading(at[2])), c = Math.cos(heading(at[2])); return list.map(([x0, x1, y0, y1, z0, z1]) => { const p = [[x0, z0], [x1, z1]].map(([x, z]) => [at[0] + x * c + z * s, -at[1] - x * s + z * c]); return G.physics.add(Math.min(p[0][0], p[1][0]), y + y0, Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), y + y1, Math.max(p[0][1], p[1][1]), 'metal'); }); };
    solid(A.liner, A.linerBoxes); this.jetBoxes = solid(A.jet, A.jetBoxes); this.pad(); this.buildHeli(); this.reset();
  }

  // The painted square where the helicopter waits.
  pad() {
    const { G } = this, c = document.createElement('canvas'), n = c.width = c.height = 256, g = c.getContext('2d'); g.strokeStyle = '#e8e4d6'; g.fillStyle = '#e8e4d6'; g.lineWidth = 13; g.beginPath(); g.arc(n / 2, n / 2, 108, 0, 7); g.stroke(); g.fillRect(82, 76, 20, 104); g.fillRect(154, 76, 20, 104); g.fillRect(100, 118, 56, 20);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { g.globalAlpha = 0.5; g.beginPath(); g.arc(G.rng.next() * n, G.rng.next() * n, G.rng.next() * 2.6, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const [x, y] = A.pad, m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.85, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.position.set(x, heightAt(x, -y) + 0.015, -y); m.receiveShadow = true; m.renderOrder = 5; m.name = 'helipad'; m.matrixAutoUpdate = false; m.updateMatrix(); G.scene.add(m);
  }

  // The helicopter is one of the vehicles, so getting in, the camera and bullets work as they do for a car. Only the flying is different.
  buildHeli() {
    const { G } = this, F = G.fleet, T = F.types.heli, mat = F.mats.air, group = this.body = new THREE.Group(); group.rotation.order = 'YXZ'; group.name = 'helicopter';
    const part = (k) => { const m = new THREE.Mesh(F.geo[k], mat); m.castShadow = m.receiveShadow = true; group.add(m); return m; }; part('heli'); this.rotor = part('rotor'); this.rotor.position.set(...T.rotor); this.tail = part('tailrotor'); this.tail.position.set(...T.tailrotor);
    const blur = (r) => new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x1b1f24, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); this.disc = blur(7.3); this.disc.rotation.x = -Math.PI / 2; this.disc.position.set(T.rotor[0], T.rotor[1] - A.heli.blades, T.rotor[2]); this.disc2 = blur(1.45); this.disc2.rotation.y = Math.PI / 2; this.disc2.position.set(...T.tailrotor); for (const d of [this.disc, this.disc2]) { d.renderOrder = 12; group.add(d); }
    G.scene.add(group);
    const cone = new THREE.CylinderGeometry(0.03, 1, 1, 28, 1, true); cone.translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ uniforms: { uPower: { value: 0 } }, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vY; varying vec3 vN,vE; void main(){ vY=uv.y; vec4 p=modelMatrix*vec4(position,1.); vec3 c=(modelMatrix*vec4(0.,position.y,0.,1.)).xyz; vN=normalize(p.xyz-c); vE=normalize(cameraPosition-p.xyz); gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: 'uniform float uPower; varying float vY; varying vec3 vN,vE; void main(){ float e=abs(dot(normalize(vN),normalize(vE))); gl_FragColor=vec4(vec3(.82,.92,1.)*pow(e,2.2)*(.10+.9*vY*vY)*uPower,1.); }' })); this.beam.name = 'searchlight'; this.beam.renderOrder = 22; this.beam.frustumCulled = false; this.beam.visible = false; G.scene.add(this.beam);
    const c = this.heli = new Car(G.cars, 'sedan', null, { len: 9, wid: 2.4, hgt: 3.3, wf: 2, wr: -2, track: 1, r: 0.4, door: [1, 0, 3.4], head: [0, 1, 5], tail: [0, 1, -6], hood: [0, 1.5, 0] }); c.air = true; c.role = 'heli'; c.type = 'heli'; c.aim = new THREE.Vector3(); c.vy = 0; c.rev = 0;
    c.doorPoint = (side, o) => { c.local(side * 1.75, 0, 2.6, o); o.y = G.physics.floor(o.x, o.z, c.pos.y, 0.6); return o; }; c.damage = () => {}; G.cars.list.push(c);
    this.lamp = { x: 0, y: 0, z: 0, flicker: 0, on: 1, color: 0xe6f0ff, power: 0, halo: 0, ground: 0, city: true, moving: true, r: 0.9, g: 0.95, b: 1 }; G.world.lamps.push(this.lamp);
  }

  reset() {
    const c = this.heli, [x, y, h] = A.pad; c.clear(); c.follow = null; c.keep = true; c.god = true; c.rev = 0; c.vy = 0; c.tilt = c.lean = 0; c.light = false; c.beam = 0; c.landed = true; c.high = false; c.pos.set(x, heightAt(x, -y), -y); c.yaw = heading(h);
    this.passes = []; this.over.visible = false; this.timer = A.first; this.jetGone = false; this.jet.position.set(A.jet[0], heightAt(A.jet[0], -A.jet[1]), -A.jet[1]); this.jet.rotation.set(0, heading(A.jet[2]), 0); this.open(true); for (const b of this.jetBoxes) b.on = true; this.engines = 0; this.update(0.001);
  }

  // The jet's door and steps.
  open(on) { this.steps.visible = this.hole.visible = on; }

  // ---------------------------------------------------------------- things that fly along a fixed line
  // Send an airliner over the city. name: one of the lines in the settings.
  pass(name, at = 0) { const L = A.lines[name], curve = new THREE.CatmullRomCurve3(L.at.map(([x, y, n]) => new THREE.Vector3(x, y, -n)), false, 'centripetal'); this.passes = this.passes.filter((p) => p.mesh !== this.over); this.passes.push({ mesh: this.over, curve, len: curve.getLength(), d: at, v: L.speed, up: 0, loud: 1 }); this.over.visible = true; }

  // The jet leaves without him.
  leave() {
    const L = A.lines.leave, curve = new THREE.CatmullRomCurve3(L.at.map(([x, y, n]) => new THREE.Vector3(x, y, -n)), false, 'centripetal'); this.open(false); this.jetGone = true; for (const b of this.jetBoxes) b.on = false; this.passes.push({ mesh: this.jet, curve, len: curve.getLength(), d: 0, v: L.speed, up: 0, loud: 0.8 });
  }

  glide(dt) {
    let near = 0, pan = 0; const e = this.G.camera.cam.position;
    for (const p of this.passes) {
      p.d += p.v * dt; const u = p.d / p.len; if (u >= 1) { p.over = true; p.mesh.visible = false; continue; }
      p.curve.getPointAt(u, p.mesh.position); p.curve.getTangentAt(u, V); p.curve.getTangentAt(Math.min(1, u + 0.02), N); const yaw = Math.atan2(V.x, V.z), turn = wrap(Math.atan2(N.x, N.z) - yaw); p.mesh.rotation.set(-Math.asin(V.y) - 0.05, yaw, clamp(-turn * 4, -0.5, 0.5)); p.mesh.visible = true; this.lights(p.mesh, p.mesh === this.over ? A.linerLights : A.jetLights, true);
      const d = p.mesh.position.distanceTo(e), behind = V.dot(N.copy(e).sub(p.mesh.position).normalize()), g = p.loud * (behind < 0 ? 1 : 0.62) / (1 + (d / 170) ** 2.2); if (g > near) { near = g; pan = d > 1 ? clamp((-Math.cos(this.G.camera.yaw) * (p.mesh.position.x - e.x) + Math.sin(this.G.camera.yaw) * (p.mesh.position.z - e.z)) / d, -1, 1) : 0; }
    }
    this.passes = this.passes.filter((p) => !p.over); this.noise.plane = near; this.noise.pan = pan;
  }

  // Red and green at the wing tips, a white flash, and the landing lights when it comes towards you.
  lights(m, L, flying) {
    const { G } = this, t = G.time, fx = G.fx, night = 0.35 + 0.65 * G.sky.night, e = G.camera.cam.position, d = m.position.distanceTo(e); if (d > 900) return; const k = night * clamp(d / 60, 0.35, 5), at = (p) => V.set(...p).applyMatrix4(m.matrixWorld);
    at(L.left); fx.glow(V.x, V.y, V.z, 0.9 * k, 2.6, 0.12, 0.1); at(L.right); fx.glow(V.x, V.y, V.z, 0.9 * k, 0.1, 2.0, 0.35);
    if (t % 1.3 < 0.07 || (t % 1.3 > 0.17 && t % 1.3 < 0.23)) { for (const p of [L.left, L.right, L.tail]) { at(p); fx.glow(V.x, V.y, V.z, 1.7 * k, 3, 3.1, 3.4); } } if ((t + 0.5) % 1.1 < 0.12) { at(L.top); fx.glow(V.x, V.y, V.z, 1.5 * k, 3.2, 0.2, 0.12); }
    if (flying) { N.set(0, 0, 1).applyQuaternion(m.quaternion); const f = N.dot(O.copy(e).sub(m.position).normalize()); if (f > 0.2) for (const p of L.land) { at(p); fx.glow(V.x, V.y, V.z, (1.4 + 2.4 * f) * k, 3.2 * f, 3 * f, 2.6 * f); } }
  }

  // ---------------------------------------------------------------- the helicopter
  under(p, y) { const h = this.G.physics.floor(p.x, p.z, y, 0.6); return h < -2.2 ? A.heli.water : h; }

  // Follow somebody from above and light them up. who has pos and vel. o: up, back, side.
  chase(who, o = {}) { const c = this.heli; c.follow = who ? { who, up: 22, back: 15, side: 9, yaw: who.yaw || 0, look: 0, roof: 0, ...o } : null; c.light = !!who; if (o.at) { c.pos.set(o.at[0], o.at[1], -o.at[2]); c.rev = 1; c.vy = 0; c.vel.set(0, 0, 0); c.aim.copy(who.pos); c.yaw = Math.atan2(who.pos.x - c.pos.x, who.pos.z - c.pos.z); } }

  // It has seen enough: the light goes out and it flies away over the roofs.
  depart() { const c = this.heli, s = Math.sin(c.yaw), k = Math.cos(c.yaw), at = new THREE.Vector3(c.pos.x + s * 700, 0, c.pos.z + k * 700); this.chase({ pos: at, vel: new THREE.Vector3() }, { up: 70, back: 0, side: 0, gone: true }); c.light = false; }

  step(c, dt, first) {
    if (c.follow && c.follow.gone && c.pos.distanceTo(this.G.camera.cam.position) > A.view * 1.2) { c.follow = null; c.away = true; return; }
    const { G } = this, H = A.heli, I = G.input, me = !!c.driver && c.driver.isPlayer, ok = me && G.state === 'play' && !c.driver.frozen; let fwd = 0, turn = 0, lift = 0;
    if (ok) { fwd = I.axis('back', 'forward'); turn = I.axis('right', 'left'); lift = (I.down('jump') ? 1 : 0) - (I.down('walk') || I.down('sprint') ? 1 : 0); if (first && I.hit('horn')) c.light = !c.light; }
    if (!me && !c.follow && c.landed && c.rev <= 0) { c.speed = 0; return; }
    c.rev = clamp(c.rev + (me || c.follow || !c.landed ? dt / H.spoolUp : -dt / H.spoolDown), 0, 1); const power = c.rev > 0.9, floor = this.under(c.pos, c.pos.y), low = c.pos.y - floor;
    if (c.follow) this.trail(c, dt);
    else {
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), stand = low < 0.04, air = power && !stand;
      c.yawRate += ((air ? turn * H.turn : 0) - c.yawRate) * ease(3.2, dt); const goal = air ? fwd * (fwd > 0 ? H.speed : H.back) : 0, q = stand ? ease(6, dt) : ease(fwd ? 0.8 : 0.6, dt); c.vel.x += (s * goal - c.vel.x) * q; c.vel.z += (k * goal - c.vel.z) * q;
      const want = !power ? (stand ? 0 : -2.5) : lift > 0 ? H.climb : lift < 0 ? -Math.min(H.sink, 1.4 + low * 1.1) : me ? 0 : -Math.min(H.sink, 1.4 + low); c.vy += (want - c.vy) * ease(2.4, dt); if (c.pos.y > H.ceiling && c.vy > 0) c.vy = 0;
    }
    c.yaw = wrap(c.yaw + c.yawRate * dt); c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt; c.pos.y += c.vy * dt;
    if (!c.follow) {
      const out = {}; V.copy(c.pos); if (G.physics.pushOut(V, H.radius, c.pos.y + 0.7, c.pos.y + 3.2, out)) { const v = c.vel.x * out.nx + c.vel.z * out.nz; c.pos.x = V.x; c.pos.z = V.z; if (v < 0) { c.vel.x -= out.nx * v * 1.5; c.vel.z -= out.nz * v * 1.5; if (v < -2) { G.audio.play(v < -9 ? 'crash' : 'bump', c.pos, { gain: Math.min(1, -v * 0.08) }); G.fx.sparks({ x: c.pos.x - out.nx * H.radius, y: c.pos.y + 1.4, z: c.pos.z - out.nz * H.radius }, out.nx, 0.3, out.nz, 12, 7); if (me) G.camera.shake(Math.min(0.7, -v * 0.05)); } } }
      if (keep(c.pos)) c.vel.multiplyScalar(0.9);
    }
    const f = this.under(c.pos, c.pos.y + 0.3); if (c.pos.y <= f) { if (c.vy < -3.2) { if (me) G.camera.shake(Math.min(0.5, -c.vy * 0.06)); G.audio.play('bump', c.pos, { gain: 0.6 }); } c.pos.y = f; c.vy = Math.max(0, c.vy); }
    c.landed = c.pos.y - f < 0.05 && f > H.water + 0.1; c.high = c.pos.y - f > 3; c.speed = c.vel.x * Math.sin(c.yaw) + c.vel.z * Math.cos(c.yaw);
    const ax = (c.vel.x - (c.px || 0)) / dt, az = (c.vel.z - (c.pz || 0)) / dt; c.px = c.vel.x; c.pz = c.vel.z; const fa = ax * Math.sin(c.yaw) + az * Math.cos(c.yaw), sa = ax * Math.cos(c.yaw) - az * Math.sin(c.yaw), up = c.landed ? 0 : 1;
    c.tilt += (up * clamp(fa * 0.028 + c.speed * 0.0042, -0.3, 0.36) - c.tilt) * ease(2.6, dt); c.lean += (up * clamp(-sa * 0.02 - c.yawRate * c.speed * 0.006, -0.42, 0.42) - c.lean) * ease(2.6, dt);
  }

  // Fly to a place above and behind whoever is followed, over the roofs, nose and light on them.
  trail(c, dt) {
    const { G } = this, F = c.follow, H = A.heli, t = F.who.pos, v = F.who.vel, moving = Math.hypot(v.x, v.z); if (moving > 2) F.yaw = wrap(F.yaw + wrap(Math.atan2(v.x, v.z) - F.yaw) * ease(0.9, dt)); else F.yaw = wrap(F.yaw + dt * 0.14);
    const s = Math.sin(F.yaw), k = Math.cos(F.yaw), side = Math.sin(G.time * 0.23) * F.side; O.set(t.x - s * F.back + k * side, 0, t.z - k * F.back - s * side);
    F.look -= dt; if (F.look <= 0) { F.look = 0.12; F.roof = -9; for (const u of [0, 1.1]) for (const [x, z] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) F.roof = Math.max(F.roof, G.physics.floor(c.pos.x + c.vel.x * u + x, c.pos.z + c.vel.z * u + z, 900, 0)); }
    O.y = Math.max(heightAt(t.x, t.z) + F.up, F.roof + 7); const dx = O.x - c.pos.x, dz = O.z - c.pos.z; let gx = dx * 0.75 + v.x * 0.9, gz = dz * 0.75 + v.z * 0.9; const l = Math.hypot(gx, gz); if (l > H.fast) { gx *= H.fast / l; gz *= H.fast / l; }
    c.vel.x += (gx - c.vel.x) * ease(1.5, dt); c.vel.z += (gz - c.vel.z) * ease(1.5, dt); c.vy += (clamp((O.y - c.pos.y) * 0.9, -9, 13) - c.vy) * ease(1.8, dt);
    c.yawRate += (clamp(wrap(Math.atan2(t.x - c.pos.x, t.z - c.pos.z) - c.yaw) * 1.6, -1.5, 1.5) - c.yawRate) * ease(3, dt); c.aim.lerp(V.set(t.x + v.x * 0.25, t.y, t.z + v.z * 0.25), ease(3.2, dt));
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    const { G } = this, c = this.heli, fx = G.fx, eye = G.camera.cam.position, night = G.sky.night, far = (m) => Math.hypot(m.position.x - eye.x, m.position.z - eye.z) < A.view;
    this.glide(dt); this.liner.visible = far(this.liner); if (this.liner.visible && night > 0.2) this.lights(this.liner, A.linerLights, false);
    if (!this.jetGone) { this.jet.visible = far(this.jet); this.steps.visible = this.hole.visible && this.jet.visible; if (this.jet.visible) { this.hole.material.color.setRGB(0.030 + 0.75 * night, 0.026 + 0.48 * night, 0.022 + 0.25 * night); if (this.engines > 0) this.lights(this.jet, A.jetLights, false); if (night > 0.05 && this.hole.visible) { V.set(A.door[0] + 1.6, 0, A.door[1]).applyMatrix4(this.jet.matrixWorld); fx.flat(V.x, heightAt(V.x, V.z) + 0.04, V.z, 5, 0.26 * night, 0.17 * night, 0.09 * night); } } }
    // now and then one goes over, when nobody is talking
    if (!G.missions || !G.missions.active) { this.timer -= dt; if (this.timer <= 0) { this.timer = G.rng.range(...A.every); if (!this.passes.length) this.pass(G.rng.pick(A.usual)); } }

    const g = this.body, near = c.pos.distanceTo(eye) < A.view * 1.3; g.visible = near && !c.away; g.position.copy(c.pos); g.position.y += c.rev > 0.8 && !c.landed ? Math.sin(G.time * 1.7) * 0.12 : 0; g.rotation.set(c.tilt, c.yaw, c.lean);
    this.spin = (this.spin || 0) + c.rev * c.rev * 31 * dt; this.rotor.rotation.y = this.spin % 6.2832; this.tail.rotation.x = (this.spin * 4.3) % 6.2832; const blur = smooth(0.45, 0.9, c.rev); this.disc.material.opacity = blur * 0.16; this.disc2.material.opacity = blur * 0.22; this.disc.visible = this.disc2.visible = blur > 0; this.rotor.castShadow = c.rev < 0.4;
    const d = c.pos.distanceTo(eye); this.noise.rotor = c.away ? 0 : smooth(0.05, 0.6, c.rev) / (1 + (d / 34) ** 1.7); this.noise.rate = 0.35 + 0.65 * c.rev; this.noise.side = clamp((-Math.cos(G.camera.yaw) * (c.pos.x - eye.x) + Math.sin(G.camera.yaw) * (c.pos.z - eye.z)) / Math.max(12, d), -1, 1);
    if (!c.driver) c.locked = !!G.missions && G.missions.active;      // during the story it stays on its pad
    if (!g.visible) { this.beam.visible = false; this.lamp.power = 0; this.lamp.x = 9999; return; } g.updateMatrixWorld();
    if (c.rev > 0.1) { const t = G.time, k = 0.5 + 0.5 * night, at = (x, y, z) => V.set(x, y, z).applyMatrix4(g.matrixWorld); at(1.5, 1.5, 1.6); fx.glow(V.x, V.y, V.z, 0.8 * k, 2.4, 0.1, 0.1); at(-1.5, 1.5, 1.6); fx.glow(V.x, V.y, V.z, 0.8 * k, 0.1, 1.8, 0.3); if (t % 1 < 0.09) { at(0, 3.2, -6.6); fx.glow(V.x, V.y, V.z, 1.9 * k, 3.2, 0.25, 0.15); } if ((t + 0.4) % 1.4 < 0.06) { at(0, 0.7, -1); fx.glow(V.x, V.y, V.z, 2 * k, 3, 3, 3.2); } }
    // dust under the blades
    const f = this.under(c.pos, c.pos.y), low = c.pos.y - f; if (c.rev > 0.75 && low < 13 && f > A.heli.water + 0.1 && d < 90) { const r = G.rng, k = (1 - low / 13) * c.rev; for (let i = 0; i < 2; i++) if (r.chance(dt * 26 * k)) { const a = r.range(0, 6.28), q = r.range(2.5, 6); fx.smoke(c.pos.x + Math.sin(a) * q, f + 0.2, c.pos.z + Math.cos(a) * q, Math.sin(a) * 6, 0.5, Math.cos(a) * 6, 1.3, 0.6, 2.8, 0.55, 0.13 * k * (1 - 0.7 * G.sky.wet)); } }
    this.search(c, dt, night, g);
  }

  // The searchlight: a cone, a pool of light on the ground, and a real lamp above whoever stands in it.
  search(c, dt, night, g) {
    const { G } = this, me = !!c.driver && c.driver.isPlayer; c.beam += ((c.light && c.rev > 0.5 ? 1 : 0) - c.beam) * ease(5, dt); const k = c.beam * clamp(night * 1.15, 0, 1); this.lamp.power = 0; if (k < 0.02) { this.beam.visible = false; this.lamp.x = 9999; return; }
    if (me || !c.follow) { G.camera.forward(N); if (!me || N.y > -0.12) { N.set(Math.sin(c.yaw), -0.75, Math.cos(c.yaw)).normalize(); } V.set(0, 0.9, 5.4).applyMatrix4(g.matrixWorld); const h = G.physics.ray(V, N, 120, { posts: false }); c.aim.copy(V).addScaledVector(N, h.t); }
    V.set(0, 0.75, 5.2).applyMatrix4(g.matrixWorld); O.copy(c.aim).sub(V); const l = Math.max(1, O.length()); O.divideScalar(l); const b = this.beam, r = clamp(l * 0.115, 1.2, 6); b.position.copy(V); b.quaternion.setFromUnitVectors(DOWN, O); b.scale.set(r, l, r); b.visible = true; b.material.uniforms.uPower.value = 0.24 * k;
    G.fx.glow(V.x, V.y, V.z, 2.6 * k, 3.4 * k, 3.6 * k, 4 * k); const y = Math.max(c.aim.y, heightAt(c.aim.x, c.aim.z)); G.fx.flat(c.aim.x, y + 0.05, c.aim.z, r * 2.7, 0.62 * k, 0.68 * k, 0.78 * k); this.lamp.x = c.aim.x; this.lamp.y = y + 5.4; this.lamp.z = c.aim.z; this.lamp.power = 1.9 * k; this.lamp.on = 1;
  }
}
