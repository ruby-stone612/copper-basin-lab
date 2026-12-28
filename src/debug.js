// Only active with ?debug=1: a handle for scripted tests, so a whole mission can be played without a person at the keyboard.
import * as THREE from 'three';
import { KEYS } from './config.js';

export function attachDebug(G) {
  if (!G.query.has('debug')) return;
  const I = G.input, errors = []; let auto = null;
  for (const k of ['error', 'warn']) { const was = console[k].bind(console); console[k] = (...a) => { errors.push(k + ': ' + a.map(String).join(' ').slice(0, 300)); was(...a); }; }
  addEventListener('error', (e) => errors.push('uncaught: ' + e.message)); addEventListener('unhandledrejection', (e) => errors.push('rejected: ' + e.reason));
  const B9 = window.B9 = {
    G, THREE, errors, KEYS,
    // stop the normal loop and hand time over to the script
    take() { G.manual = true; I.locked = true; I.free = false; },
    give() { G.manual = false; G.last = performance.now(); },
    chapter(i) { G.wish = { chapter: i }; G.enter(); },
    play() { G.wish = null; G.enter(); },
    step(dt = 1 / 60, n = 1, draw = false) { for (let i = 0; i < n; i++) { if (auto) auto(dt); G.tick(dt, draw && i === n - 1); } return G.state; },
    draw() { G.draw(); },
    // run until a test is true; returns the seconds it took, or -1
    until(test, max = 60, dt = 1 / 60) { let t = 0; while (t < max) { if (test()) return +t.toFixed(2); B9.step(dt, 1); t += dt; } return -1; },
    bot(fn) { auto = fn; },
    hold(action, on = true) { I.held[action] = on; if (on) I.edge[action] = true; },
    tap(action) { I.edge[action] = true; },
    mouse(b, on) { I.mouse[b] = on; if (on) I.mouseEdge[b] = true; },
    look(dx, dy) { I.dx += dx; I.dy += dy; },
    release() { I.clear(); },
    face(x, y, z) { const c = G.camera.cam.position, dx = x - c.x, dy = y - c.y, dz = z - c.z; G.camera.yaw = Math.atan2(dx, dz); G.camera.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
    info() { const P = G.player, k = G.cost || {}; return { state: G.state, t: +G.time.toFixed(2), pos: P.pos.toArray().map((v) => +v.toFixed(2)), hp: Math.round(P.hp), gun: P.arms.kind, car: P.car ? P.car.type : null, clock: G.sky.clock(), weather: G.sky.weather, mission: G.missions.where(), goal: G.missions.goalText, ...k, programs: G.renderer.info.programs.length, geometries: G.renderer.info.memory.geometries, textures: G.renderer.info.memory.textures, errors: errors.length }; },
  };
}
