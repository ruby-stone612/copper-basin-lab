// The block itself: merges the static city into a few big meshes, sets up colliders, lamps and knockable street furniture.
import * as THREE from 'three';
import { BLOCK, CITY, EMISSIVE, LAMPS, WORLD } from './config.js';
import { meshesOf } from './assets.js';
import { heightAt } from './physics.js';

const GROUND_MATS = new Set(['asphalt', 'sidewalk', 'paint']);
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
const AX = new THREE.Vector3(), Q2 = new THREE.Quaternion();

const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

// The part of a mesh south of a line. Faces that cross it are cut there, pictures and shading included.
function southOf(geo, z) {
  const names = Object.keys(geo.attributes), src = names.map((n) => geo.attributes[n]), ix = geo.index.array, out = src.map(() => []), index = [];
  const read = (i) => src.map((a) => { const v = []; for (let k = 0; k < a.itemSize; k++) v.push(a.getComponent(i, k)); return v; }), P = names.indexOf('position');
  const mix = (a, b, t) => a.map((v, n) => v.map((x, k) => x + (b[n][k] - x) * t)), put = (v) => { v.forEach((a, n) => out[n].push(...a)); return out[P].length / 3 - 1; };
  for (let i = 0; i < ix.length; i += 3) {
    const tri = [read(ix[i]), read(ix[i + 1]), read(ix[i + 2])], poly = [];
    for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3], da = a[P][2] - z, db = b[P][2] - z; if (da >= 0) poly.push(a); if (da * db < 0) poly.push(mix(a, b, da / (da - db))); }
    if (poly.length < 3) continue; const v = poly.map(put); for (let k = 1; k < v.length - 1; k++) index.push(v[0], v[k], v[k + 1]);
  }
  const g = new THREE.BufferGeometry(); names.forEach((n, k) => { const a = src[k], T = a.array.constructor; g.setAttribute(n, new THREE.BufferAttribute(a.normalized ? T.from(out[k], (v) => Math.round(v * (T === Uint8Array ? 255 : T === Uint16Array ? 65535 : T === Int8Array ? 127 : T === Int16Array ? 32767 : 1))) : new Float32Array(out[k]), a.itemSize, a.normalized)); });
  g.setIndex(index); return g;
}

// The far towers without the ones that would stand in the new city or its river.
function outsideCity(geo) {
  const p = geo.attributes.position, ix = geo.index.array, keep = [], g = geo.clone();
  for (let i = 0; i < ix.length; i += 3) { let x = 0, z = -1e9; for (let k = 0; k < 3; k++) { x += p.getX(ix[i + k]) / 3; z = Math.max(z, p.getZ(ix[i + k])); } let low = 1e9; for (let k = 0; k < 3; k++) low = Math.min(low, p.getZ(ix[i + k])); if (!(low < -50 && x < 128)) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
  g.setIndex(keep); return g;
}

class Merger {
  constructor() { this.bins = {}; }

  add(mesh, matrix, shadow, geo = mesh.geometry) {
    const n = mesh.material.name; if (!geo.index.count) return;
    (this.bins[n] = this.bins[n] || []).push({ geo, matrix: matrix.clone(), shadow });
  }

  // One set of vertex buffers per material, split into quarters of the map when it is worth culling them separately.
  build(name, uv1) {
    let nv = 0, ni = 0;
    const list = this.bins[name];
    for (const p of list) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Uint16Array(nv * 4), uvb = uv1 ? new Float32Array(nv * 2) : null;
    const quads = [[], [], [], []], shadow = [];
    let base = 0;
    const nm = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const p of list) {
      const a = p.geo.attributes, n = a.position.count;
      nm.getNormalMatrix(p.matrix);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(a.position, i).applyMatrix4(p.matrix).toArray(pos, (base + i) * 3);
        v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize().toArray(nor, (base + i) * 3);
        uv[(base + i) * 2] = a.uv.getX(i); uv[(base + i) * 2 + 1] = a.uv.getY(i);
        if (uvb) { uvb[(base + i) * 2] = a.uv1.getX(i); uvb[(base + i) * 2 + 1] = a.uv1.getY(i); }
      }
      if (a.color.array instanceof Uint16Array && !a.color.isInterleavedBufferAttribute) col.set(a.color.array.subarray(0, n * 4), base * 4); else for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) col[(base + i) * 4 + k] = Math.round((k < a.color.itemSize ? a.color.getComponent(i, k) : 1) * 65535);
      const ix = p.geo.index.array;
      for (let i = 0; i < ix.length; i += 3) {
        const i0 = ix[i] + base, i1 = ix[i + 1] + base, i2 = ix[i + 2] + base;
        const x = pos[i0 * 3] + pos[i1 * 3] + pos[i2 * 3], z = pos[i0 * 3 + 2] + pos[i1 * 3 + 2] + pos[i2 * 3 + 2];
        quads[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push(i0, i1, i2);
        if (p.shadow) shadow.push(i0, i1, i2);
      }
      base += n;
    }
    const attrs = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), uv: new THREE.BufferAttribute(uv, 2), color: new THREE.BufferAttribute(col, 4, true) };
    if (uvb) attrs.uv1 = new THREE.BufferAttribute(uvb, 2);
    const parts = ni / 3 > WORLD.splitAbove ? quads.filter((q) => q.length) : [quads.flat()];
    return { attrs, parts, shadow, pos };
  }
}

function sphereOf(pos, index) {                      // bounding sphere of only the vertices this part uses
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (const i of index) b.expandByPoint(v.fromArray(pos, i * 3));
  return b.getBoundingSphere(new THREE.Sphere());
}

export class World {
  constructor(G) {
    this.G = G;
    this.group = new THREE.Group();
    G.scene.add(this.group);
    this.marks = {}; this.lamps = []; this.loose = []; this.mapBoxes = []; this.spots = {}; this.proxies = [];
    this.night = -1; this.wet = 0; this.jets = []; this.power = this.wantPower = 1; this.shadowCost = { calls: 0, tris: 0 };
  }

  build() {
    const { G } = this, { nodes, mats, gltf } = G.assets, merge = new Merger();
    for (const node of gltf.city.scene.children) {
      const ex = node.userData;
      if (ex.mark) { this.marks[ex.mark] = { x: node.position.x, y: node.position.y, z: node.position.z, yaw: Math.PI - (ex.face || 0) * Math.PI / 180 }; continue; }
      if (ex.prop && ['barrier', 'cone'].includes(ex.prop) && node.position.z < -CITY.keepProps && Math.abs(node.position.x) < 9) continue;      // the north street is open now
      if (ex.prop) { this.place(merge, ex.prop, node.position.x, node.position.y, node.position.z, new THREE.Euler().setFromQuaternion(node.quaternion, 'YXZ').y); continue; }
      const solid = node.name.startsWith('B_');
      const cut = { B_front_N: CITY.edge, G_road: CITY.gate, Skyline: 1 }[node.name];
      for (const m of meshesOf(node)) merge.add(m, m.matrixWorld, solid, cut === undefined ? m.geometry : cut === 1 ? outsideCity(m.geometry) : southOf(m.geometry, cut - node.position.z));
      for (const c of ex.col ? parse(ex.col) : []) {
        if (c[6] === 'none' && c[2] < CITY.gate) continue;
        const b = G.physics.add(c[0], c[1], c[2], c[3], c[4], c[5], c[6]);
        if (c[6] !== 'none' && c[4] > WORLD.mapMinHeight) this.mapBoxes.push(b);
      }
    }
    for (const [prop, x, z, yaw, lift = 0] of BLOCK.extraProps) this.place(merge, prop, x, heightAt(x, z) + lift, z, yaw * Math.PI / 180);

    let proxyPos = [], proxyIndex = [], n = 0;
    for (const name of Object.keys(merge.bins)) {
      const mat = mats[name], r = merge.build(name, !!mat.aoMap), ground = GROUND_MATS.has(name);
      for (const part of r.parts) {
        const g = new THREE.BufferGeometry();
        for (const k of Object.keys(r.attrs)) g.setAttribute(k, r.attrs[k]);
        g.setIndex(part);
        g.boundingSphere = sphereOf(r.pos, part);
        const m = new THREE.Mesh(g, mat);
        m.name = 'static_' + name; m.receiveShadow = true; m.matrixAutoUpdate = false;
        if (ground) m.renderOrder = 2;               // drawn after the buildings so hidden road costs nothing
        this.group.add(m);
      }
      if (!r.shadow.length) continue;
      if (name === 'leaves' || name === 'fence') {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', r.attrs.position); g.setAttribute('uv', r.attrs.uv); g.setIndex(r.shadow);
        this.proxy(g, new THREE.MeshBasicMaterial({ map: mat.map, alphaTest: 0.45, side: THREE.DoubleSide }));
      } else { proxyPos.push(r.pos); for (const i of r.shadow) proxyIndex.push(i + n); n += r.pos.length / 3; }
    }
    const all = new Float32Array(n * 3);
    let o = 0;
    for (const p of proxyPos) { all.set(p, o); o += p.length; }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(all, 3)); pg.setIndex(proxyIndex);
    this.proxy(pg, new THREE.MeshBasicMaterial({ shadowSide: THREE.DoubleSide }));
    const sm = G.renderer.shadowMap, render = sm.render;   // the merged shadow casters only exist while the shadow map is drawn
    sm.render = (lights, scene, camera) => {
      const c = G.renderer.info.render, calls = c.calls, tris = c.triangles;
      for (const p of this.proxies) p.visible = !G.room.inside;
      render.call(sm, lights, scene, camera);
      if (lights.length) this.shadowCost = { calls: c.calls - calls, tris: c.triangles - tris };
      for (const p of this.proxies) p.visible = false;
    };
    this.buildLoose();
    this.buildLights();
  }

  proxy(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; m.name = 'shadow_proxy';
    this.group.add(m); this.proxies.push(m);
  }

  place(merge, prop, x, y, z, yaw) {
    const node = this.G.assets.nodes['P_' + prop], ex = node.userData, boxes = [];
    M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, yaw), ONE);
    (this.spots[prop] = this.spots[prop] || []).push({ x, y, z, yaw });
    if (ex.light) {
      const l = parse(ex.light), p = new THREE.Vector3(l[0], l[1], l[2]).applyMatrix4(M);
      const small = !!ex.small; this.lamps.push({ x: p.x, y: p.y, z: p.z, flicker: 0, on: 1, color: LAMPS.color, power: small ? LAMPS.wallPower : 1, halo: small ? LAMPS.wallHalo : 1, ground: small ? LAMPS.wallGround : 1 });
    }
    for (const c of ex.col ? parse(ex.col) : []) {
      const b = new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5])).applyMatrix4(M);
      boxes.push(this.G.physics.add(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, c[6] || 'metal'));
    }
    if (WORLD.loose[prop]) { this.loose.push({ kind: prop, home: { x, y, z, yaw }, boxes }); return; }
    for (const m of meshesOf(node)) merge.add(m, M, true);
  }

  // Street furniture that cars and bullets can knock over, spent casings and pickups: one batched draw.
  buildLoose() {
    const { nodes, mats } = this.G.assets, geos = {}, kinds = Object.keys(WORLD.loose), extra = ['casing', 'shell'], count = this.loose.length + WORLD.casings * 2;
    let nv = 0, ni = 0;
    const src = (k) => meshesOf(nodes[(extra.includes(k) ? 'W_' : 'P_') + k])[0].geometry;
    for (const k of kinds.concat(extra)) { nv += src(k).attributes.position.count; ni += src(k).index.count; }
    const b = new THREE.BatchedMesh(count, nv, ni, mats.paletteBatch);
    b.name = 'loose'; b.castShadow = b.receiveShadow = true; b.sortObjects = false; b.frustumCulled = false;
    for (const k of kinds.concat(extra)) geos[k] = b.addGeometry(src(k));
    for (const o of this.loose) {
      const g = src(o.kind); if (!g.boundingBox) g.computeBoundingBox();
      Object.assign(o, WORLD.loose[o.kind], { id: b.addInstance(geos[o.kind]), pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), low: 0, box: g.boundingBox, awake: false, broken: false });
    }
    this.casings = [];
    for (let i = 0; i < WORLD.casings * 2; i++) {
      const kind = i < WORLD.casings ? 'casing' : 'shell', id = b.addInstance(geos[kind]);
      b.setVisibleAt(id, false);
      this.casings.push({ id, kind, life: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), spin: new THREE.Vector3() });
    }
    this.nextCasing = { casing: 0, shell: 0 };
    this.batch = b; this.group.add(b);
    this.resetLoose();
  }

  resetLoose() {
    for (const o of this.loose) {
      o.pos.set(o.home.x, o.home.y, o.home.z); if (o.home.q) o.quat.copy(o.home.q); else o.quat.setFromAxisAngle(UP, o.home.yaw); o.vel.set(0, 0, 0); o.spin.set(0, 0, 0);
      o.awake = o.broken = false;
      for (const c of o.boxes) c.on = true;
      (o.batch || this.batch).setMatrixAt(o.id, M.compose(o.pos, o.quat, ONE));
    }
    for (const c of this.casings) { c.life = 0; this.batch.setVisibleAt(c.id, false); }
    this.jets.length = 0;
  }

  // Send a loose object flying. Returns true if it actually broke free.
  knock(o, vx, vy, vz) {
    const { G } = this, r = G.rng;
    if (!o.broken) {
      o.broken = true;
      for (const c of o.boxes) c.on = false;
      if (o.kind === 'hydrant') { this.jets.push({ x: o.home.x, y: o.home.y, z: o.home.z, t: WORLD.jetTime }); }
      G.audio.play(o.sound, o.pos, { gain: 0.9 });
    }
    o.awake = true;
    o.vel.set(vx * o.fly, vy, vz * o.fly);
    o.spin.set(r.range(-1, 1), r.range(-0.4, 0.4), r.range(-1, 1)).multiplyScalar(2 + Math.hypot(vx, vz) * 0.8);
  }

  updateLoose(dt) {
    const { G } = this;
    for (const o of this.loose) {
      if (!o.awake) continue;
      o.vel.y -= WORLD.gravity * dt;
      o.pos.addScaledVector(o.vel, dt);
      const w = o.spin.length();
      if (w > 1e-3) o.quat.premultiply(Q2.setFromAxisAngle(AX.copy(o.spin).divideScalar(w), w * dt)).normalize();
      // height of the lowest corner decides ground contact
      let low = Infinity;
      for (let i = 0; i < 8; i++) { V.set(i & 1 ? o.box.max.x : o.box.min.x, i & 2 ? o.box.max.y : o.box.min.y, i & 4 ? o.box.max.z : o.box.min.z).applyQuaternion(o.quat); low = Math.min(low, V.y); }
      const g = heightAt(o.pos.x, o.pos.z) - low;
      if (o.pos.y < g) {
        const hard = -o.vel.y;
        o.pos.y = g;
        if (hard > WORLD.bounceSound) G.audio.play(o.sound, o.pos, { gain: Math.min(0.5, hard * 0.07) });
        o.vel.y = hard > 1 ? hard * WORLD.bounce : 0;
        const f = Math.max(0, 1 - WORLD.slide * dt);
        o.vel.x *= f; o.vel.z *= f; o.spin.multiplyScalar(Math.max(0, 1 - WORLD.spinDrag * dt));
        this.layDown(o, dt);
      }
      if (G.physics.pushOut(o.pos, 0.3, o.pos.y + 0.1, o.pos.y + 0.9, null)) { o.vel.x *= -0.3; o.vel.z *= -0.3; }
      if (o.vel.lengthSq() < 0.02 && o.spin.lengthSq() < 0.02 && o.settled) o.awake = false;
      (o.batch || this.batch).setMatrixAt(o.id, M.compose(o.pos, o.quat, ONE));
    }
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { this.batch.setVisibleAt(c.id, false); continue; }
      if (c.still) continue;
      c.vel.y -= WORLD.gravity * dt; c.pos.addScaledVector(c.vel, dt);
      const w = c.spin.length();
      if (w > 1e-3) c.quat.premultiply(Q2.setFromAxisAngle(AX.copy(c.spin).divideScalar(w), w * dt)).normalize();
      const g = G.physics.floor(c.pos.x, c.pos.z, c.pos.y, 0.1) + 0.008;
      if (c.pos.y < g) {
        c.pos.y = g;
        if (c.vel.y < -1) { G.audio.play(c.kind, c.pos, { gain: Math.min(0.5, -c.vel.y * 0.12) }); c.vel.y *= -0.38; } else c.vel.y = 0;
        c.vel.x *= 0.6; c.vel.z *= 0.6; c.spin.multiplyScalar(0.55);
        if (c.vel.lengthSq() < 0.03) c.still = true;
      }
      this.batch.setMatrixAt(c.id, M.compose(c.pos, c.quat, ONE));
    }
    for (const j of this.jets) {
      j.t -= dt;
      if (j.t > 0) G.fx.jet(j.x, j.y, j.z, Math.min(1, j.t), dt);
    }
    if (this.jets.length && this.jets[0].t <= 0) this.jets.shift();
  }

  layDown(o, dt) {                                   // ease towards the nearest resting face so nothing ends up balanced on a corner
    V.set(0, 1, 0).applyQuaternion(o.quat);
    const upright = Math.abs(V.y) > 0.8;
    AX.copy(V);
    if (upright) AX.set(0, Math.sign(V.y), 0); else AX.set(V.x, 0, V.z).normalize();
    Q2.setFromUnitVectors(V, AX);
    o.settled = Math.abs(Q2.w) > 0.9999;
    Q.identity().slerp(Q2, Math.min(1, dt * 9));
    o.quat.premultiply(Q).normalize();
  }

  spawnCasing(kind, p, vel, quat) {
    const list = this.casings, off = kind === 'casing' ? 0 : WORLD.casings, c = list[off + this.nextCasing[kind]], r = this.G.rng;
    this.nextCasing[kind] = (this.nextCasing[kind] + 1) % WORLD.casings;
    c.life = WORLD.casingLife; c.still = false;
    c.pos.copy(p); c.vel.copy(vel); c.quat.copy(quat); c.spin.set(r.range(-20, 20), r.range(-20, 20), r.range(-20, 20));
    this.batch.setVisibleAt(c.id, true); this.batch.setMatrixAt(c.id, M.compose(c.pos, c.quat, ONE));
  }

  // ---------------------------------------------------------------- street lights
  buildLights() {
    this.pool = []; const street = this.lamps.filter((l) => l.halo === 1);
    for (const [x, y, z, color, power] of LAMPS.shops) this.lamps.push({ x, y, z, flicker: 0, on: 1, color, power, halo: 0, ground: power });
    { const [x, y, z, color, power] = LAMPS.backup; this.lamps.push({ x, y, z, flicker: 0, on: 1, color, power, halo: 0.5, ground: 0.4, backup: true }); }
    for (const l of this.lamps) { const k = new THREE.Color(l.color); l.r = k.r / Math.max(k.r, k.g, k.b); l.g = k.g / Math.max(k.r, k.g, k.b); l.b = k.b / Math.max(k.r, k.g, k.b); }
    for (let i = 0; i < LAMPS.pool; i++) {
      const l = new THREE.PointLight(LAMPS.color, 0, LAMPS.distance, LAMPS.decay);
      l.userData.lamp = null; l.userData.w = 0;
      this.group.add(l); this.pool.push(l);
    }
    street[this.G.rng.int(street.length)].flicker = 1;
    this.lampTimer = 0;
  }

  lightUp(p, lamp) { const u = p.userData, l = u.lamp = lamp || u.lamp; u.keep = true; if (l) { p.position.set(l.x, l.y - 0.25 * l.halo, l.z); p.color.set(l.color); } }

  updateLights(dt, night, focus, dark = 0) {          // dark: how much of the power is gone; only the battery lamp lives on that
    const { G } = this, cut = !this.lampAt || this.lampAt.distanceToSquared(focus) > LAMPS.cutDist ** 2; this.lampAt = (this.lampAt || new THREE.Vector3()).copy(focus);
    if (cut) this.lampTimer = 0;                      // the camera jumped: swap the lights at once instead of fading them
    this.lampTimer -= dt;
    if (this.lampTimer <= 0) {
      this.lampTimer = LAMPS.refresh;
      for (const l of this.lamps) l.d = (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2;
      const near = G.room.inside ? G.room.lamps : this.lamps.filter((l) => !!l.backup === dark > 0.5).sort((a, b) => a.d - b.d).slice(0, LAMPS.pool);
      for (const p of this.pool) p.userData.keep = near.includes(p.userData.lamp);
      this.want = near.filter((l) => !this.pool.some((p) => p.userData.lamp === l));
      if (cut) for (const p of this.pool) { const u = p.userData; if (!u.keep) this.lightUp(p, this.want.shift()); u.w = 1; }
    }
    for (const l of this.lamps) if (l.flicker) l.on = Math.sin(G.time * 31) + Math.sin(G.time * 13.7) * 1.3 > -1.35 ? 1 : 0.12;
    for (const p of this.pool) {
      const u = p.userData; if (u.lamp && u.lamp.moving && !u.key) p.position.set(u.lamp.x, u.lamp.y, u.lamp.z);
      if (!u.keep || !u.lamp) {
        u.w -= dt / LAMPS.fade;
        if (u.w <= 0) { u.w = 0; this.lightUp(p, this.want.shift()); }
      } else u.w = Math.min(1, u.w + dt / LAMPS.fade);
      p.intensity = u.lamp ? LAMPS.intensity * u.lamp.power * (u.lamp.room ? 1 : u.lamp.backup ? dark : u.lamp.city ? G.sky.night : night) * u.w * u.lamp.on : 0;
    }
    // In a close-up the farthest lamp steps in as a soft light on the face.
    const shot = G.camera.shot, face = shot && shot.face, k = this.pool.reduce((a, b) => (a.userData.key || (!b.userData.key && a.position.distanceToSquared(focus) > b.position.distanceToSquared(focus)) ? a : b));
    if (face && G.sky.night > 0.1) { k.userData.key = true; k.position.copy(face); k.color.set(LAMPS.keyColor); k.distance = LAMPS.keyDist; k.intensity = LAMPS.keyPower * G.sky.night; }
    else if (k.userData.key) { k.userData.key = false; k.distance = LAMPS.distance; this.lightUp(k); }
    if ((night > 0.05 || dark > 0.05) && !G.room.inside) {
      const eye = G.camera.cam.position;
      for (const l of this.lamps) {
        const k = (l.backup ? dark : l.city ? G.sky.night : night) * l.on; if (k < 0.01) continue;
        const away = Math.hypot(l.x - eye.x, l.z - eye.z); if (l.city ? away > CITY.lampView : eye.z < -90 && away > 90) continue;
        const h = k * LAMPS.haloStrength, q = k * LAMPS.groundStrength * l.ground;
        if (l.halo) G.fx.glow(l.x, l.y - 0.05, l.z, LAMPS.haloSize * l.halo, l.r * h, l.g * 1.2 * h, l.b * 1.5 * h);
        G.fx.flat(l.x, heightAt(l.x, l.z) + 0.03, l.z, LAMPS.groundSize * (0.4 + 0.6 * l.ground), l.r * q, l.g * 1.15 * q, l.b * 1.3 * q);
      }
    }
  }

  update(dt, focus) {
    const { G } = this, { mats } = G.assets, n = G.sky.night;
    if (this.power !== this.wantPower) this.power = Math.abs(this.wantPower - this.power) < 0.03 ? this.wantPower : this.power + Math.sign(this.wantPower - this.power) * dt * WORLD.powerRate;
    const pw = this.power < 1 && this.power > 0 ? this.power * (Math.sin(G.time * 47) > -0.2 ? 1 : 0.3) : this.power, key = n + pw * 10;
    this.updateLoose(dt);
    this.updateLights(dt, n * pw, focus, n * (1 - pw));
    if (Math.abs(key - this.night) > 0.004) {
      this.night = key;
      const mix = (a, b) => (a + (b - a) * n) * pw;
      mats.window.emissiveIntensity = EMISSIVE.window * n * pw;
      mats.office.emissiveIntensity = EMISSIVE.office * n * pw;
      mats.shop.emissiveIntensity = mix(EMISSIVE.shopDay, EMISSIVE.shopNight);
      mats.signs.emissiveIntensity = mix(EMISSIVE.signsDay, EMISSIVE.signsNight);
      const p = mix(EMISSIVE.paletteDay, EMISSIVE.paletteNight);
      mats.palette.emissiveIntensity = mats.paletteBatch.emissiveIntensity = mats.paletteCars.emissiveIntensity = p;
    }
  }

  // Nearest loose object within reach of a point, used by cars, bullets and feet.
  looseNear(x, z, r, fn) {
    for (const o of this.loose) { const dx = o.pos.x - x, dz = o.pos.z - z; if (dx * dx + dz * dz < (r + o.r) ** 2) fn(o, dx, dz); }
  }

  reset() { this.resetLoose(); this.power = this.wantPower = 1; }
}
