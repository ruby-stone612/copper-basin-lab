// Eli's room over the garage. Its light is painted in by tools/room.py; here it is put into the game, shown only while somebody is in it, and lit to match the hour.
import * as THREE from 'three';
import { ROOM as R, RENDER } from './config.js';
import { loadPack, points } from './pack.js';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
// The light pictures hold the square root of a quarter of the light, so dark corners keep their steps.
const FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D tColor,tDay,tLamp; uniform vec3 uDay,uLamp; uniform float uLift;
void main(){
  vec3 d=texture2D(tDay,vUv).rgb,l=texture2D(tLamp,vUv).rgb,s=4.*(d*d*uDay+l*l*uLamp);
  s*=1.+uLift/(1.+7.*max(s.r,max(s.g,s.b)));                       // eyes get used to a dark corner
  gl_FragColor=vec4(texture2D(tColor,vUv).rgb*s,1.);
}`;

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v) => Math.max(0, Math.min(1, v));

export async function loadRoom(base, anisotropy, progress) {
  const loader = new THREE.TextureLoader(), tex = {};
  const picture = async (n, color) => { const t = tex[n] = await loader.loadAsync(base + 'room_' + n + '.webp'); t.flipY = false; t.anisotropy = anisotropy; if (color) t.colorSpace = THREE.SRGBColorSpace; };
  const [pack] = await Promise.all([loadPack(base + 'room.pack', progress), picture('a', true), picture('b', true), picture('a_day'), picture('b_day'), picture('a_lamp'), picture('b_lamp')]);
  return { pack, tex };
}

export class Room {
  constructor(G) { this.G = G; this.inside = false; this.boxes = []; this.parts = {}; this.lamps = []; }

  build({ pack, tex }) {
    const { G } = this, m = pack.meta, [X, Y, Z] = R.at, [W, D, H] = m.half, g = this.group = new THREE.Group(); g.name = 'room'; g.position.set(X, Y, Z); g.visible = false; G.scene.add(g);
    this.uDay = { value: new THREE.Vector3() }; this.uLamp = { value: new THREE.Vector3() }; this.uLift = { value: 0 }; this.env = new THREE.Scene();
    const mats = {}; for (const k of ['a', 'b']) mats[k] = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: { tColor: { value: tex[k] }, tDay: { value: tex[k + '_day'] }, tLamp: { value: tex[k + '_lamp'] }, uDay: this.uDay, uLamp: this.uLamp, uLift: this.uLift } });
    for (const k of Object.keys(m.geo)) {
      const i = m.geo[k], geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(points(pack.get(k + '.p'), i), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(pack.get(k + '.u'), 2, true)); geo.setIndex(new THREE.BufferAttribute(pack.get(k + '.i'), 1));
      const o = this.parts[k] = new THREE.Mesh(geo, mats[i.g]); o.castShadow = true; o.name = 'room_' + k; g.add(o);
      if (k.length === 1) { const c = new THREE.Mesh(geo, mats[i.g]); c.position.set(0, -1.35, 0); this.env.add(c); }        // the same room again, seen from its middle: what shines on the people in it
    }
    // walls, floor, ceiling and furniture to bump into
    const solid = (x0, y0, z0, x1, y1, z1, surf) => { const b = G.physics.add(X + x0, Y + z0, Z - y1, X + x1, Y + z1, Z - y0, surf); b.on = false; this.boxes.push(b); }, w = R.wall;
    solid(-W - w, -D - w, -0.5, W + w, D + w, 0, 'wood'); solid(-W - w, -D - w, H, W + w, D + w, H + w, 'brick'); solid(-W - w, -D - w, 0, -W, D + w, H, 'brick'); solid(W, -D - w, 0, W + w, D + w, H, 'brick'); solid(-W, -D - w, 0, W, -D, H, 'brick'); solid(-W, D, 0, W, D + w, H, 'brick');
    for (const b of m.boxes) solid(...b, 'wood');
    // the game he left on pause
    const c = this.canvas = document.createElement('canvas'); c.width = 160; c.height = 120; const t = this.screenTex = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    const s = this.screen = new THREE.Mesh(new THREE.PlaneGeometry(R.screen[0], R.screen[1]), new THREE.MeshBasicMaterial({ map: t, fog: false, toneMapped: false })); s.position.set(m.tv[0] + R.screen[2], m.tv[2] + R.screen[3], -m.tv[1] + R.screen[4]); s.rotation.set(-0.05, R.screen[5], 0); s.renderOrder = 7; g.add(s); this.paint(true);
    const light = (p, color, power) => { const k = new THREE.Color(color), q = Math.max(k.r, k.g, k.b), l = { x: X + p[0], y: Y + p[2], z: Z - p[1], flicker: 0, on: 1, color, power, r: k.r / q, g: k.g / q, b: k.b / q, halo: 0, ground: 0, room: true, moving: true }; this.lamps.push(l); return l; };
    this.bulb = light([m.lamp[0], m.lamp[1], m.lamp[2] - 0.1], 0xffb469, 0); this.tube = light([m.tv[0], m.tv[1] - 0.35, m.tv[2]], 0x7fb0ff, 0); this.meta = m; this.reset();
  }

  // A place in the room, given in its own axes, as a place in the game.
  spot(p, yaw) { const [X, Y, Z] = R.at; return { x: X + p[0], y: Y + (p[2] || 0), z: Z - p[1], yaw }; }
  point(x, y, z, out = new THREE.Vector3()) { const [X, Y, Z] = R.at; return out.set(X + x, Y + z, Z - y); }

  reset() { this.taken = false; this.set(false); }

  // Her things on the desk: gone once she has them.
  set taken(v) { this.took = v; if (this.parts.keys) { this.parts.keys.visible = this.parts.bandana.visible = !v; } }
  get taken() { return this.took; }

  // Step through the door, one way or the other.
  go(on) { const { G } = this, P = G.player; this.set(on); P.teleport(on ? this.spot(R.enter, Math.PI) : { x: R.outside[0], z: R.outside[1], yaw: R.outside[2] }); G.camera.reset(); G.camera.yaw = P.actor.yaw; G.focus.copy(P.pos); }

  set(on) {
    const { G } = this; if (!this.group || on === this.inside && this.known) return; this.known = true; this.inside = on; this.group.visible = on; for (const b of this.boxes) b.on = on;
    if (G.city.group) G.city.group.visible = !on; for (const o of G.world.group.children) if (!o.isLight && !G.world.proxies.includes(o)) o.visible = !on;      // nothing of the town can be seen from in here
    const h = on ? R.shadowHalf : RENDER.shadowHalf, c = G.sky.sun.shadow.camera; Object.assign(c, { left: -h, right: h, top: h, bottom: -h }); c.updateProjectionMatrix(); G.sky.half = h; G.sky.envTimer = 0; G.sky.envHour = -99;
  }

  paint(lit) {                                          // a race at night, with the word blinking over it
    const g = this.canvas.getContext('2d'), r = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); }; r(0, 0, 160, 120, '#0a0b1e'); for (let i = 0; i < 34; i++) r(i * 37 % 160, i * 23 % 44, 1, 1, '#8d93c8'); r(112, 10, 12, 12, '#e8e2c0'); for (let i = 0; i < 16; i++) { const h = 8 + i * 29 % 24; r(i * 10, 52 - h, 9, h, i % 3 ? '#171a3c' : '#20204a'); for (let k = 0; k < 4; k++) if ((i * 7 + k * 5) % 3) r(i * 10 + 2 + k % 2 * 4, 54 - h + k * 5, 2, 2, '#c9a24a'); }
    r(0, 52, 160, 68, '#12301f'); for (let y = 52; y < 120; y++) { const t = (y - 52) / 68, w = 8 + t * 74, x = 80 - w + Math.sin(t * 2.2) * 9; r(x, y, w * 2, 1, '#34343f'); const k = Math.floor(22 / (t + 0.16)) % 2; r(x, y, 1 + t * 5, 1, k ? '#d8d8d8' : '#c03a30'); r(x + w * 2 - 1 - t * 5, y, 1 + t * 5, 1, k ? '#d8d8d8' : '#c03a30'); if (k) r(80 - 0.5 - t + Math.sin(t * 2.2) * 9, y, 1 + t * 2, 1, '#cfcfcf'); }
    const car = (x, y, s, a, b) => { r(x - 9 * s, y - 7 * s, 18 * s, 7 * s, a); r(x - 6 * s, y - 11 * s, 12 * s, 5 * s, b); r(x - 9 * s, y - 5 * s, 4 * s, 2 * s, '#ff5040'); r(x + 5 * s, y - 5 * s, 4 * s, 2 * s, '#ff5040'); r(x - 8 * s, y, 4 * s, 2 * s, '#08080c'); r(x + 4 * s, y, 4 * s, 2 * s, '#08080c'); }; car(96, 70, 0.7, '#c9b04a', '#3a3320'); car(75, 108, 1.7, '#1f6a66', '#10302f');
    g.font = '700 9px monospace'; g.fillStyle = '#ffe9a0'; g.fillText('1ST', 6, 12); g.fillText('LAP 3/3', 114, 34); if (lit) { r(50, 60, 60, 15, 'rgba(6,6,20,.8)'); g.fillStyle = '#ffffff'; g.font = '700 13px monospace'; g.fillText('PAUSED', 57, 72); } for (let y = 0; y < 120; y += 2) r(0, y, 160, 1, 'rgba(0,0,0,.28)'); this.screenTex.needsUpdate = true;
  }

  update(dt) {
    if (!this.inside) return; const { G } = this, S = G.sky, n = S.night, k = 1 / Math.max(0.2, S.exposure * G.boost), on = clamp((n - 0.1) * 4), sun = R.sun * (1 - n) * lerp(1, 0.42, S.cur.cloud * S.cur.cloud) * k, moon = 0.018 * n * k, T = G.time;
    this.uDay.value.set(sun + moon * 0.7, sun + moon * 0.85, sun + moon * 1.3); const beat = 1 + 0.03 * Math.sin(T * 9.1) * Math.sin(T * 3.7); this.uLamp.value.setScalar(R.lamp * on * k * beat); this.uLift.value = lerp(R.lift[0], R.lift[1], on);
    this.bulb.power = R.bulb * on * k; this.tube.power = R.tube * on * k * beat; this.screen.material.color.setScalar((0.55 + 0.5 * on) * k * beat);
    const blink = T % 1.4 < 0.9; if (blink !== this.blink) { this.blink = blink; this.paint(blink); }
    if (on > 0.02) { const l = this.bulb, s = R.glow * on * k; G.fx.glow(l.x, l.y + 0.08, l.z, 0.62, s, s * 0.74, s * 0.42); }
  }
}
