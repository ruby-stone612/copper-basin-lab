// Loads the Blender-made .glb files and hands out their meshes. Every surface keeps one shared material.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/three/loaders/GLTFLoader.js';
import { wetGround, wetSurface, leaves } from './shaders.js';

const FILES = ['city', 'props', 'vehicles', 'weapons'];
const GROUND = ['asphalt', 'sidewalk', 'paint'];
const WALLS = ['palette', 'plaster', 'shop', 'roof', 'signs', 'window', 'brick', 'mural', 'office', 'siding'];

export async function loadAssets(base, anisotropy, progress) {
  const loader = new GLTFLoader(), part = FILES.map(() => 0);
  const report = () => progress(part.reduce((a, b) => a + b, 0) / part.length);
  const gltf = {};
  await Promise.all(FILES.map((f, i) => new Promise((ok, no) => {
    loader.load(base + f + '.glb', (g) => { gltf[f] = g; part[i] = 1; report(); ok(); },
      (e) => { if (e.total) { part[i] = 0.9 * e.loaded / e.total; report(); } },
      () => no(new Error('Could not load ' + base + f + '.glb. Start a local web server in the game folder and open the page through it.')));
  })));

  const mats = {}, nodes = {};
  for (const f of FILES) {
    gltf[f].scene.updateMatrixWorld(true);
    gltf[f].scene.traverse((o) => {
      nodes[o.name] = o;
      if (!o.isMesh) return;
      const n = o.material.name || 'none';
      if (!mats[n]) { mats[n] = o.material; mats[n].name = n; }
      if (n !== 'none') o.material = mats[n];
    });
  }
  for (const n of Object.keys(mats)) {
    const m = mats[n];
    if (n === 'palette') continue;                 // every face points at one flat colour cell: nothing to sharpen, and some drivers return NaN for it
    for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'aoMap']) if (m[k]) m[k].anisotropy = anisotropy;
  }
  for (const n of GROUND) wetGround(mats[n]);
  for (const n of WALLS) wetSurface(mats[n]);
  mats.paint.polygonOffset = true; mats.paint.polygonOffsetFactor = -2; mats.paint.polygonOffsetUnits = -2;
  leaves(mats.leaves);
  for (const n of ['leaves', 'fence']) {
    const m = mats[n];
    m.transparent = false; m.depthWrite = true; m.alphaTest = 0.4; m.alphaToCoverage = true; m.side = THREE.DoubleSide;
  }
  // separate copies for the batched meshes, so one material is never switched between two shader variants every frame
  mats.paletteBatch = mats.palette.clone(); wetSurface(mats.paletteBatch, 'batch');
  mats.paletteCars = mats.palette.clone(); wetSurface(mats.paletteCars, 'cars'); mats.paletteCars.shadowSide = THREE.DoubleSide;
  mats.carpaint.shadowSide = THREE.DoubleSide;
  mats.carpaint.color.set(0xffffff);
  return { gltf, mats, nodes };
}

// All meshes under a node (a multi-material mesh is loaded as a group of meshes).
export function meshesOf(node) {
  const list = [];
  node.traverse((o) => { if (o.isMesh) list.push(o); });
  return list;
}
