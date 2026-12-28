// Things lying on the ground: ammunition, medkits and story items. One batched draw for all of them.
import * as THREE from 'three';
import { GUNS, PICKUPS as C, PLAYER } from './config.js';
import { meshesOf } from './assets.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

export class Pickups {
  constructor(G) { this.G = G; this.items = []; }

  build() {
    const { nodes, mats } = this.G.assets, kinds = Object.keys(C.slots), geo = {}, src = (k) => meshesOf(nodes['P_' + k])[0].geometry; let nv = 0, ni = 0, n = 0;
    for (const k of kinds) { nv += src(k).attributes.position.count; ni += src(k).index.count; n += C.slots[k]; }
    const b = this.batch = new THREE.BatchedMesh(n, nv, ni, mats.paletteBatch); b.name = 'pickups'; b.castShadow = b.receiveShadow = true; b.sortObjects = false; b.frustumCulled = false;
    for (const k of kinds) { geo[k] = b.addGeometry(src(k)); for (let i = 0; i < C.slots[k]; i++) this.items.push({ kind: k, id: b.addInstance(geo[k]), on: false, life: 0, pos: new THREE.Vector3(), yaw: 0 }); }
    this.G.scene.add(b); this.reset();
  }

  reset() { for (const o of this.items) this.hide(o); }
  hide(o) { o.on = false; o.story = false; o.life = 0; this.batch.setMatrixAt(o.id, HIDE); this.batch.setVisibleAt(o.id, false); }

  slot(kind) { const l = this.items.filter((o) => o.kind === kind); return l.find((o) => !o.on) || l.sort((a, b) => a.life - b.life)[0]; }
  show(o, x, y, z, yaw) { o.on = true; o.pos.set(x, y, z); o.yaw = yaw; this.batch.setVisibleAt(o.id, true); this.batch.setMatrixAt(o.id, M.compose(o.pos, Q.setFromAxisAngle(UP, yaw), S.setScalar(1))); return o; }

  // Dropped by enemies and collected by walking over it.
  drop(kind, x, z, what) { const { G } = this, o = this.slot(kind), p = { x, z }; G.physics.pushOut(p, 0.3, G.physics.floor(x, z, 0.3) + 0.05, 1, null); o.what = what; o.life = C.life; o.story = false; return this.show(o, p.x, G.physics.floor(p.x, p.z, 0.3) + 0.01, p.z, G.rng.range(0, 6.28)); }

  // Placed by a mission and collected with the use key.
  story(kind, x, y, z, yaw) { const o = this.slot(kind); o.story = true; o.life = Infinity; o.what = null; return this.show(o, x, y, z, yaw); }

  take(o) {
    const { G } = this, P = G.player, w = o.what;
    if (w.heal) { if (P.hp >= PLAYER.hp - 1) return false; P.heal(w.heal); G.hud.toast('Patched up'); } else {
      let kind = w.gun, n = 0; if (!P.arms.own[kind].has) return false;
      n = P.arms.addAmmo(kind, w.n); if (!n) return false; G.hud.toast('+' + n + ' ' + GUNS[kind].name);
    }
    G.audio.play('pickup', null, { gain: 0.5 }); this.hide(o); return true;
  }

  update(dt) {
    const { G } = this, P = G.player, pulse = 0.65 + 0.35 * Math.sin(G.time * 3.2);
    for (const o of this.items) {
      if (!o.on) continue;
      if (!o.story) { o.life -= dt; if (o.life <= 0) { this.hide(o); continue; } if (!P.car && !P.dead && G.state === 'play' && o.pos.distanceTo(P.pos) < PLAYER.pickupRange && this.take(o)) continue; }
      const c = o.kind === 'medkit' ? C.healGlow : C.glow, k = pulse * (o.life < 5 ? (Math.sin(G.time * 14) > 0 ? 1 : 0.2) : 1); G.fx.flat(o.pos.x, o.pos.y + 0.02, o.pos.z, C.glowSize, c[0] * k, c[1] * k, c[2] * k);
    }
  }
}
