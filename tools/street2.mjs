// More street props from Poly Haven (CC0), made light enough for the game: shapes in assets/street2.pack, all pictures on two sheets.
// Works like tools/street.py but needs no Blender. Run from tools/: npm i && node street2.mjs <folder with Poly Haven models, 1k glTF>
// Leave the folder out to download the models first. street2.webp holds colour, with roughness in its alpha; street2_n.webp holds the bumps.
// Models stand on the ground with their middle at 0, in Blender's axes like every other pack.
import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { weld, simplify, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Pack, quant } from './pack.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(HERE, '..', 'assets'), W = 2048, H = 1024;
// name: model, triangles wanted, what it is made of, small (a quarter of a tile), most error allowed (the lid of the long crate goes first),
// end of the part names to keep when a file holds two versions. The simplifier stops before shapes start to lose parts,
// so some end up above what was wanted.
const OPEN = ['wetsign'];                       // made of open panels, seen from both sides
const MODELS = {
  wetsign: ['WetFloorSign_01', 228, 'soft', 1], chair: ['plastic_monobloc_chair_01', 420, 'soft', 0], crate2: ['plastic_crate_02', 420, 'wood', 1],
  drum: ['Barrel_02', 420, 'metal', 0], longcrate: ['wooden_crate_02', 420, 'wood', 0, 0.01], propane: ['propane_tank', 380, 'metal', 1],
  lpg: ['small_lpg_tank', 420, 'metal', 1], cement: ['cement_bag', 220, 'soft', 1], generator: ['portable_generator', 760, 'metal', 0],      // made of many small parts: stays near 4,000
  milcrate: ['wooden_military_crate', 700, 'wood', 0], case: ['old_military_crate', 600, 'wood', 0, 0.04, '_a'], tote: ['plastic_container', 420, 'soft', 1], barrel3: ['barrel_03', 520, 'metal', 1],
};

async function download(root) {
  const get = async (u) => { for (let t = 0; ; t++) { try { const r = await fetch(u); if (r.ok) return Buffer.from(await r.arrayBuffer()); throw new Error(r.status); } catch (e) { if (t > 2) throw new Error(u + ': ' + e.message); } } };
  for (const [model] of Object.values(MODELS)) {
    const dir = path.join(root, model); if (fs.existsSync(path.join(dir, model + '.gltf'))) continue;
    const g = JSON.parse(await get('https://api.polyhaven.com/files/' + model)).gltf['1k'].gltf; fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, model + '.gltf'), await get(g.url));
    for (const [p, v] of Object.entries(g.include || {})) { const f = path.join(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, await get(v.url)); }
  }
}

const root = process.argv[2] || path.join(HERE, 'polyhaven');
if (!process.argv[2]) await download(root);

const io = new NodeIO(), pack = new Pack(), meta = {}, tiles = new Map(), colorTiles = [], bumpTiles = [];
const big = []; for (let y = 0; y < H / 512; y++) for (let x = 0; x < W / 512; x++) big.push([x * 512, y * 512]); const little = [];

// Puts a material's pictures on the sheets once, and says where.
async function tile(mat, small) {
  const key = mat.getBaseColorTexture() ? mat.getBaseColorTexture().getURI() : mat; if (tiles.has(key)) return tiles.get(key);      // the generator's glass shares its picture
  let at, s; if (small) { if (!little.length) { const [x, y] = big.pop(); little.push([x, y], [x + 256, y], [x, y + 256], [x + 256, y + 256]); } at = little.shift(); s = 256; } else { at = big.shift(); s = 512; }
  if (!at) throw new Error('the sheets are full');
  const pic = (t) => t && sharp(Buffer.from(t.getImage())).resize(s, s, { fit: 'fill', kernel: 'lanczos3' });
  const c = mat.getBaseColorTexture(), r = mat.getMetallicRoughnessTexture(), n = mat.getNormalTexture(), f = mat.getBaseColorFactor();
  const rgb = c ? await pic(c).removeAlpha().raw().toBuffer() : Buffer.alloc(s * s * 3).fill(0);
  if (!c) for (let i = 0; i < s * s; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = Math.round(255 * Math.pow(f[k], 1 / 2.2));
  const rough = r ? await pic(r).removeAlpha().extractChannel(1).raw().toBuffer() : Buffer.alloc(s * s).fill(Math.round(255 * mat.getRoughnessFactor()));
  const rgba = Buffer.alloc(s * s * 4); for (let i = 0; i < s * s; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = Math.max(20, rough[i]); }
  colorTiles.push({ rgba, left: at[0], top: at[1], s });
  bumpTiles.push({ input: n ? await pic(n).removeAlpha().png().toBuffer() : await sharp({ create: { width: s, height: s, channels: 3, background: { r: 128, g: 128, b: 255 } } }).png().toBuffer(), left: at[0], top: at[1] });
  const t = [at[0], at[1], s]; tiles.set(key, t); return t;
}

await MeshoptSimplifier.ready;
for (const [name, [model, faces, stuff, small, most = 0.04, keep = '']] of Object.entries(MODELS)) {
  const doc = await io.read(path.join(root, model, model + '.gltf')), scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  const count = () => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
  if (keep) { for (const n of doc.getRoot().listNodes()) if (!n.getName().endsWith(keep)) n.setMesh(null); await doc.transform(prune()); }      // both versions can share meshes
  const before = count(); await doc.transform(weld());
  // allow a little more error each time until it is near the target
  for (let error = 0.01; faces < before && count() > faces * 1.15 && error <= most; error *= 2) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: faces / before, error }));
  const P = [], N = [], T = [];
  const nodes = []; scene.traverse((n) => { if (n.getMesh()) nodes.push(n); });
  for (const node of nodes) {
    const m = node.getWorldMatrix(), nm = normalMatrix(m);
    for (const prim of node.getMesh().listPrimitives()) {
      const [x, y, s] = await tile(prim.getMaterial(), small), pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
      const list = idx ? idx.getArray() : Array.from({ length: pos.getCount() }, (_, i) => i), v = [0, 0, 0], w = [0, 0, 0], u = [0, 0];
      for (const i of list) {
        pos.getElement(i, v); const p = apply(m, v); nor.getElement(i, w); const q = apply3(nm, w), l = Math.hypot(...q) || 1; uv.getElement(i, u);
        P.push(p[0], -p[2], p[1]); N.push(q[0] / l, -q[2] / l, q[1] / l);                // glTF is y up; the packs keep Blender's z up
        T.push((x + clamp(u[0]) * s) / W, (y + clamp(u[1]) * s) / H);
      }
      // the game draws front faces only: open panels get a turned copy
      if (OPEN.includes(name)) {
        const p0 = P.length / 3 - list.length;
        for (let t = 0; t < list.length; t += 3) for (const k of [0, 2, 1]) { const i = p0 + t + k; P.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); N.push(-N[i * 3], -N[i * 3 + 1], -N[i * 3 + 2]); T.push(T[i * 2], T[i * 2 + 1]); }
      }
    }
  }
  // stand it on the ground, middle at 0
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i + c]); hi[c] = Math.max(hi[c], P[i + c]); }
  const shift = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]; for (let i = 0; i < P.length; i++) P[i] -= shift[i % 3];
  // share corners that are the same in every way
  const seen = new Map(), first = [], back = new Uint16Array(P.length / 3), n8 = new Int8Array(N.length), t16 = new Uint16Array(T.length);
  for (let i = 0; i < N.length; i++) n8[i] = Math.max(-127, Math.min(127, Math.round(N[i] * 127)));
  for (let i = 0; i < T.length; i++) t16[i] = Math.round(T[i] * 65535);
  for (let i = 0; i < back.length; i++) {
    const k = [Math.round(P[i * 3] * 5000), Math.round(P[i * 3 + 1] * 5000), Math.round(P[i * 3 + 2] * 5000), n8[i * 3], n8[i * 3 + 1], n8[i * 3 + 2], t16[i * 2], t16[i * 2 + 1]].join(',');
    let j = seen.get(k); if (j === undefined) { j = first.length; if (j > 65535) throw new Error(name + ' has too many corners'); seen.set(k, j); first.push(i); } back[i] = j;
  }
  const pick = (a, c, T) => { const o = new T(first.length * c); first.forEach((i, j) => { for (let k = 0; k < c; k++) o[j * c + k] = a[i * c + k]; }); return o; };
  const [p16, sc, o] = quant(pick(P, 3, Float64Array));
  pack.add(name + '.p', p16, 3); pack.add(name + '.n', pick(n8, 3, Int8Array), 3); pack.add(name + '.u', pick(t16, 2, Uint16Array), 2); pack.add(name + '.i', back, 1);
  meta[name] = { s: sc, o, size: [+((hi[0] - lo[0]) / 2).toFixed(3), +((hi[1] - lo[1]) / 2).toFixed(3), +(hi[2] - lo[2]).toFixed(3)], stuff };
  console.log('SHAPE', name, back.length / 3, 'triangles (from ' + before + ')', first.length, 'corners', meta[name].size);
}

pack.meta = meta; pack.save(path.join(OUT, 'street2.pack'));
const blank = () => sharp({ create: { width: W, height: H, channels: 3, background: { r: 128, g: 128, b: 255 } } });
// copied in, not laid over: the alpha is roughness, not see-through
const sheet = Buffer.alloc(W * H * 4); for (let i = 0; i < W * H; i++) sheet[i * 4 + 3] = 255;
for (const { rgba, left, top, s } of colorTiles) for (let y = 0; y < s; y++) rgba.copy(sheet, ((top + y) * W + left) * 4, y * s * 4, (y + 1) * s * 4);
await sharp(sheet, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 78, alphaQuality: 60, effort: 6 }).toFile(path.join(OUT, 'street2.webp'));
await blank().composite(bumpTiles).webp({ quality: 84, effort: 6 }).toFile(path.join(OUT, 'street2_n.webp'));
console.log('SHEETS', fs.statSync(path.join(OUT, 'street2.webp')).size, fs.statSync(path.join(OUT, 'street2_n.webp')).size);

function clamp(v) { return Math.min(0.996, Math.max(0.004, v)); }
function apply(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; }
function apply3(m, v) { return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]; }
// inverse transpose of the upper 3x3, column-major
function normalMatrix(m) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
  return [A / det, B / det, C / det, -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det, (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det];
}
