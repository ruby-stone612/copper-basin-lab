// The game's own data file, as tools/pack.py writes it: named number arrays plus a JSON description,
// each array shuffled (columns together, low bytes apart from high bytes) and the whole file gzipped. src/pack.js reads it.
import fs from 'fs';
import zlib from 'zlib';

const CODE = { Int8Array: 'i8', Uint8Array: 'u8', Int16Array: 'i16', Uint16Array: 'u16', Uint32Array: 'u32', Float32Array: 'f32' };

export class Pack {
  constructor() { this.arrays = {}; this.data = []; this.size = 0; this.meta = {}; }

  // comps is how many numbers belong together
  add(name, a, comps = 1) {
    if (name in this.arrays) throw new Error('twice: ' + name);
    const code = CODE[a.constructor.name], n = a.length, rows = n / comps, k = a.BYTES_PER_ELEMENT, col = new a.constructor(n);
    for (let c = 0; c < comps; c++) for (let i = 0; i < rows; i++) col[c * rows + i] = a[i * comps + c];
    let raw = new Uint8Array(col.buffer, col.byteOffset, n * k);
    if (k > 1) { const b = new Uint8Array(n * k); for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) b[j * n + i] = raw[i * k + j]; raw = b; }
    this.arrays[name] = [code, comps, n, this.size, 0]; this.data.push(Buffer.from(raw)); this.size += raw.length; return name;
  }

  save(path) {
    const head = Buffer.from(JSON.stringify({ arrays: this.arrays, meta: this.meta })), len = Buffer.alloc(4); len.writeUInt32LE(head.length);
    const body = Buffer.concat([len, head, ...this.data]), z = zlib.gzipSync(body, { level: 9 });
    fs.writeFileSync(path, z); console.log('PACK %s: %d arrays, %s MB, %s MB packed', path, Object.keys(this.arrays).length, (body.length / 1e6).toFixed(2), (z.length / 1e6).toFixed(2));
  }
}

// Positions as whole numbers on a grid just fine enough for the size of the thing. Returns numbers, scale, offset.
export function quant(v) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[i + c]); hi[c] = Math.max(hi[c], v[i + c]); }
  const mid = lo.map((l, c) => (l + hi[c]) / 2), s = Math.max(Math.max(...hi.map((h, c) => h - lo[c])) / 2, 1e-6) / 32767, q = new Int16Array(v.length);
  for (let i = 0; i < v.length; i++) q[i] = Math.round((v[i] - mid[i % 3]) / s);
  return [q, s, mid.map((x) => +x.toFixed(6))];
}
