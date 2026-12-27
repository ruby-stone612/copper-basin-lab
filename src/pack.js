// Reads the game's own data files (see tools/pack.py): named number arrays plus a JSON description, gzipped.
import * as THREE from 'three';

const TYPES = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array };

export async function loadPack(url, progress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url + '. Start a local web server in the game folder and open the page through it.');
  const total = +res.headers.get('content-length') || 0, chunks = [], reader = res.body.getReader();
  let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; if (progress && total) progress(Math.min(1, got / total)); }
  let blob = new Blob(chunks);
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  // some servers unpack .gz-like files on the way: only unzip what is still zipped
  if (head[0] === 0x1f && head[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  return new PackFile(await blob.arrayBuffer());
}

export class PackFile {
  constructor(buf) {
    const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    this.buf = buf; this.base = 4 + n; this.arrays = h.arrays; this.meta = h.meta;
  }

  has(name) { return name in this.arrays; }

  get(name) {
    const a = this.arrays[name]; if (!a) throw new Error('No array ' + name);
    const [code, comps, n, off, delta] = a, T = TYPES[code], k = T.BYTES_PER_ELEMENT, raw = new Uint8Array(this.buf, this.base + off, n * k), rows = n / comps, out = new T(n);
    // undo the shuffle: bytes first, then columns, then differences
    let col = out;
    if (k === 1) col = new T(raw.buffer.slice(raw.byteOffset, raw.byteOffset + n));
    else { const b = new Uint8Array(n * k); for (let j = 0; j < k; j++) for (let i = 0, s = j * n; i < n; i++) b[i * k + j] = raw[s + i]; col = new T(b.buffer); }
    if (comps === 1 && !delta) return col;
    for (let c = 0; c < comps; c++) {
      const s = c * rows;
      if (delta) { let v = 0; const one = c; for (let i = 0; i < rows; i++) { out[i * comps + one] = v + col[s + i]; v = out[i * comps + one]; } } else for (let i = 0; i < rows; i++) out[i * comps + c] = col[s + i];
    }
    return out;
  }
}

// Positions are whole numbers on a grid: scale s, middle o. The pack uses Blender's axes; the game uses x east, y up, z south.
export function points(q, info) {
  const n = q.length, p = new Float32Array(n), { s, o } = info;
  for (let i = 0; i < n; i += 3) { p[i] = q[i] * s + o[0]; p[i + 1] = q[i + 2] * s + o[2]; p[i + 2] = -(q[i + 1] * s + o[1]); }
  return p;
}

export function turned(a) { const o = new a.constructor(a.length); for (let i = 0; i < a.length; i += 3) { o[i] = a[i]; o[i + 1] = a[i + 2]; o[i + 2] = -a[i + 1]; } return o; }

export function geometryOf(pack, key, info) {
  const g = new THREE.BufferGeometry(), add = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm));
  add('position', points(pack.get(key + '.p'), info), 3);
  add('normal', turned(pack.get(key + '.n')), 3, true);
  if (pack.has(key + '.u')) add('uv', pack.get(key + '.u'), 2, true);
  if (pack.has(key + '.c')) add('color', pack.get(key + '.c'), 3, true);
  if (pack.has(key + '.j')) { add('skinIndex', pack.get(key + '.j'), 4); add('skinWeight', pack.get(key + '.w'), 4, true); }
  g.setIndex(new THREE.BufferAttribute(pack.get(key + '.i'), 1));
  return g;
}
