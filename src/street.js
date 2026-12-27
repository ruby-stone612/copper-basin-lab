// Street furniture from Poly Haven: shapes from assets/street.pack, pictures from street.webp (colour, with roughness in its alpha) and street_n.webp (bumps). All made by tools/street.py.
import * as THREE from 'three';
import { loadPack, geometryOf } from './pack.js';
import { STREET } from './config.js';
import { heightAt } from './physics.js';
import { U } from './shaders.js';

const UP = new THREE.Vector3(0, 1, 0), FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), ONE = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4();

export async function loadStreet(base, anisotropy, progress) {
  const image = async (n, color) => { const t = await new THREE.TextureLoader().loadAsync(base + n); t.flipY = false; if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; return t; };
  const [pack, map, normalMap] = await Promise.all([loadPack(base + 'street.pack', progress), image('street.webp', true), image('street_n.webp')]); return { pack, map, normalMap };
}

function paint(map, normalMap) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(1, -1), roughness: 1, metalness: 0 }); m.name = 'street'; m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = U.uWet;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv); diffuseColor.rgb*=tx.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tx.a;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ndiffuseColor.rgb*=1.-.24*uWet; roughnessFactor*=1.-.34*uWet;');
  };
  m.customProgramCacheKey = () => 'street'; return m;
}

export class Street {
  constructor(G) { this.G = G; this.timer = 0; this.things = []; this.last = new THREE.Vector3(1e6, 0, 0); }

  build({ pack, map, normalMap }) {
    const { G } = this, meta = pack.meta, geo = {}, ids = {}, names = Object.keys(meta).filter((k) => STREET.things.some((t) => t[0] === k)); let nv = 0, ni = 0;
    for (const k of names) { const g = geo[k] = geometryOf(pack, k, meta[k]); g.computeBoundingBox(); g.computeBoundingSphere(); nv += g.attributes.position.count; ni += g.index.count; }
    const b = this.batch = new THREE.BatchedMesh(STREET.things.length, nv, ni, paint(map, normalMap)); b.name = 'street'; b.castShadow = b.receiveShadow = true; b.sortObjects = false; for (const k of names) ids[k] = b.addGeometry(geo[k]);
    for (const [kind, x, north, turn = 0, lift = 0, lay = 0] of STREET.things) {
      const z = -north, box = geo[kind].boundingBox, q = new THREE.Quaternion().setFromAxisAngle(UP, turn * Math.PI / 180), loose = STREET.loose[kind], at = new THREE.Vector3(x, heightAt(x, z) + lift, z);
      if (lay) { q.multiply(FLAT); at.y += box.max.z; at.add(new THREE.Vector3(0, -box.max.y / 2, 0).applyQuaternion(q)); }      // on its side, still over the same spot
      const id = b.addInstance(ids[kind]); M.compose(at, q, ONE); b.setMatrixAt(id, M); const c = box.clone().applyMatrix4(M), s = loose ? 0.02 : 0;
      const solid = G.physics.add(c.min.x + s, c.min.y - (lift ? 0 : 0.5), c.min.z + s, c.max.x - s, c.max.y, c.max.z - s, meta[kind].stuff); this.things.push({ id, x, z, seen: true });
      if (loose) G.world.loose.push({ kind, home: { x: at.x, y: at.y, z: at.z, yaw: 0, q }, boxes: [solid], batch: b, id, stuff: meta[kind].stuff, box, pos: at.clone(), quat: q.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), low: 0, awake: false, broken: false, ...loose });
    }
    G.scene.add(b); b.computeBoundingSphere(); b.frustumCulled = false;
  }

  // Far away they are too small to see.
  update(dt, cam) {
    this.timer -= dt; if (this.timer > 0 && this.last.distanceToSquared(cam) < 100) return; this.timer = 0.5; this.last.copy(cam);
    for (const t of this.things) { const d = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2, on = d < (t.seen ? STREET.far + 6 : STREET.far) ** 2; if (on !== t.seen) { t.seen = on; this.batch.setVisibleAt(t.id, on); } }
  }
}
