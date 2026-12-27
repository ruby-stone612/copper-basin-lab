// Collision against static axis-aligned boxes, the stepped ground, and moving bodies (people as upright capsules, cars as oriented boxes).
import { BLOCK, BODY, CAMERA, CITY } from './config.js';

const EPS = 1e-6, CELL = 8, MARGIN = 0.32;

let city = null;                                                 // ground heights and surfaces north of the block, set once by city.js
export function setCity(map) { city = map; }
const inCity = (x, z) => city && z < CITY.gate && (z < CITY.edge || Math.abs(x) < CITY.gateHalf);

function cityHeight(x, z) {
  const { w, h, r, ground: g } = city, u = (x - city.x0) / r - 0.5, v = (-z - city.y0) / r - 0.5, i = Math.max(0, Math.min(w - 2, Math.floor(u))), j = Math.max(0, Math.min(h - 2, Math.floor(v)));
  const a = Math.max(0, Math.min(1, u - i)), b = Math.max(0, Math.min(1, v - j)), q = j * w + i, h0 = g[q], h1 = g[q + 1], h2 = g[q + w], h3 = g[q + w + 1], lo = Math.min(h0, h1, h2, h3), hi = Math.max(h0, h1, h2, h3);
  if (hi - lo < 18) return ((h0 + (h1 - h0) * a) * (1 - b) + (h2 + (h3 - h2) * a) * b) / 50;
  const n = g[q + (b < 0.5 ? 0 : w) + (a < 0.5 ? 0 : 1)];
  return n > -120 ? n / 50 : hi > -100 ? hi / 50 : -9;           // a hole next to a wall counts as the ground beside it, open water does not
}

// What lies under a point of the city: the name used for steps and bullet marks.
export function surfaceAt(x, z) {
  if (!inCity(x, z)) return null;
  const i = Math.floor((x - city.x0) / city.r), j = Math.floor((-z - city.y0) / city.r); if (i < 0 || j < 0 || i >= city.w || j >= city.h) return 'soft';
  return city.feel[city.kind[j * city.w + i]] || 'concrete';
}

// Keep a point where the world is. Returns true if it had to be moved.
export function bound(p, pad = 0) {
  const L = BLOCK.playerLimit - pad, x = p.x, z = p.z;
  if (!city || z > -L || (Math.abs(x) > CITY.gateHalf + 0.6 && z > CITY.edge + 1)) { p.x = Math.max(-L, Math.min(L, x)); p.z = Math.max(-L, Math.min(L, z)); if (city && Math.abs(x) < CITY.gateHalf) p.z = Math.min(L, z); }
  else if (z > CITY.edge) p.x = Math.max(0.5 + pad * 0.5 - CITY.gateHalf, Math.min(CITY.gateHalf - 0.5 - pad * 0.5, x));
  else { const m = 1.2 + pad; p.x = Math.max(city.x0 + m, Math.min(city.x0 + city.w * city.r - m, x)); p.z = Math.max(-(city.y0 + city.h * city.r) + m, z); }
  return p.x !== x || p.z !== z;
}

export function groundHeight(x, z) {
  const ax = Math.abs(x), az = Math.abs(z), m = Math.max(ax, az), B = BLOCK;
  if (m > B.ringIn && m < B.ringOut) return 0;
  if (m <= B.ringIn) {                                             // inside the block: mid street and rounded corners are road
    if (ax < B.midHalf) return 0;
    const c = B.innerCorner, d = B.midCorner;
    if (ax > c.c && az > c.c && Math.hypot(ax - c.c, az - c.c) > c.r) return 0;
    if (ax < d.x && az > d.z && Math.hypot(ax - d.x, az - d.z) > d.r) return 0;
    return B.curbHeight;
  }
  if (ax < B.closedHalf && az > B.ringOut) return 0;               // closed streets north and south
  return B.curbHeight;
}

export function onOuterCorner(x, z) {
  const ax = Math.abs(x), az = Math.abs(z), c = BLOCK.outerCorner;
  return ax > c.c && az > c.c && Math.hypot(ax - c.c, az - c.c) > c.r;
}

export function heightAt(x, z) { return inCity(x, z) ? cityHeight(x, z) : onOuterCorner(x, z) ? BLOCK.curbHeight : groundHeight(x, z); }

const NONE = [];

export class Physics {
  constructor() { this.boxes = []; this.cells = new Map(); this.stamp = 0; }

  // Boxes are filed by the squares of the map they touch, so a test only looks at what is close.
  add(x0, y0, z0, x1, y1, z1, surf) {
    const b = { x0, y0, z0, x1, y1, z1, surf, on: true, seen: 0 };
    this.boxes.push(b);
    for (let i = Math.floor((x0 - MARGIN) / CELL); i <= Math.floor((x1 + MARGIN) / CELL); i++) for (let j = Math.floor((z0 - MARGIN) / CELL); j <= Math.floor((z1 + MARGIN) / CELL); j++) { const k = i * 4096 + j, l = this.cells.get(k); if (l) l.push(b); else this.cells.set(k, [b]); }
    return b;
  }

  // Everything filed around a point.
  around(x, z, r) {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    if (i0 === i1 && j0 === j1) return this.cells.get(i0 * 4096 + j0) || NONE;
    const out = [], id = ++this.stamp;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.cells.get(i * 4096 + j); if (l) for (const b of l) if (b.seen !== id) { b.seen = id; out.push(b); } }
    return out;
  }

  // Push a circle out of every box that overlaps its height range. Returns true if anything was touched.
  pushOut(p, r, yLow, yHigh, out) {
    let hit = false; const near = this.around(p.x, p.z, r + 1);
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of near) {
        if (!b.on || b.y1 <= yLow || b.y0 >= yHigh || p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
        let nx = p.x - cx, nz = p.z - cz;
        const d2 = nx * nx + nz * nz;
        if (d2 >= r * r) continue;
        let depth;
        if (d2 > EPS) { const d = Math.sqrt(d2); nx /= d; nz /= d; depth = r - d; } else {
          const l = p.x - b.x0, q = b.x1 - p.x, n = p.z - b.z0, s = b.z1 - p.z, m = Math.min(l, q, n, s);
          nx = m === l ? -1 : m === q ? 1 : 0; nz = nx ? 0 : m === n ? -1 : 1; depth = m + r;
        }
        p.x += nx * depth; p.z += nz * depth;
        moved = hit = true;
        if (out) { out.nx = nx; out.nz = nz; out.depth = Math.max(out.depth || 0, depth); out.surf = b.surf; }
      }
      if (!moved) break;
    }
    return hit;
  }

  // Highest thing to stand on at (x, z) that is not above y + step.
  floor(x, z, y, step = BODY.stepUp) {
    let h = heightAt(x, z);
    const e = 0.12;
    for (const b of this.around(x, z, e)) {
      if (b.on && b.y1 > h && b.y1 <= y + step && x > b.x0 - e && x < b.x1 + e && z > b.z0 - e && z < b.z1 + e) h = b.y1;
    }
    return h;
  }

  // Nearest hit along a unit direction. grow inflates the boxes (camera). Fences and invisible walls can be skipped.
  ray(o, d, max, { grow = 0, bullets = false, ground = true, sight = false, posts = true } = {}) {
    let best = max, box = null, axis = 0;
    const ix = 1 / (Math.abs(d.x) < EPS ? EPS : d.x), iy = 1 / (Math.abs(d.y) < EPS ? EPS : d.y), iz = 1 / (Math.abs(d.z) < EPS ? EPS : d.z);
    // walk through the squares the ray crosses, nearest first
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL); const sx = d.x < 0 ? -1 : 1, sz = d.z < 0 ? -1 : 1, dx = Math.abs(CELL * ix), dz = Math.abs(CELL * iz), id = ++this.stamp;
    let tx = ((cx + (sx > 0 ? 1 : 0)) * CELL - o.x) * ix, tz = ((cz + (sz > 0 ? 1 : 0)) * CELL - o.z) * iz, from = 0;
    for (let guard = 0; guard < 400 && from <= best; guard++) {
     const list = this.cells.get(cx * 4096 + cz);
     if (tx < tz) { from = tx; tx += dx; cx += sx; } else { from = tz; tz += dz; cz += sz; }
     if (!list) continue;
     for (const b of list) {
      if (b.seen === id) continue; b.seen = id;
      if (!b.on || (!posts && b.x1 - b.x0 < CAMERA.thin && b.z1 - b.z0 < CAMERA.thin) || ((bullets || sight) && (b.surf === 'none' || b.surf === 'fence')) || (sight && b.surf === 'glass')) continue;
      const ax = (b.x0 - grow - o.x) * ix, bx = (b.x1 + grow - o.x) * ix, ay = (b.y0 - grow - o.y) * iy, by = (b.y1 + grow - o.y) * iy, az = (b.z0 - grow - o.z) * iz, bz = (b.z1 + grow - o.z) * iz;
      const nx = Math.min(ax, bx), ny = Math.min(ay, by), nz = Math.min(az, bz);
      let t0 = Math.max(nx, ny, nz), t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (t1 < Math.max(t0, 0) || t0 >= best) continue;
      if (t0 < 0) {                                    // already inside the margin: measure to the wall itself
        if (!grow) continue;
        const g = grow * Math.abs(ix), h = grow * Math.abs(iy), i = grow * Math.abs(iz);
        t0 = Math.max(nx + g, ny + h, nz + i); t1 = Math.min(Math.max(ax, bx) - g, Math.max(ay, by) - h, Math.max(az, bz) - i);
        if (t1 < Math.max(t0, 0) || t0 >= best || t0 < 0) continue;
      }
      best = t0; box = b; axis = t0 === nx ? 0 : t0 === ny ? 1 : 2;
     }
    }
    const hit = { t: best, hit: !!box, surf: box ? box.surf : null, box, nx: 0, ny: 0, nz: 0 };
    if (box) { if (axis === 0) hit.nx = -Math.sign(d.x); else if (axis === 1) hit.ny = -Math.sign(d.y); else hit.nz = -Math.sign(d.z); }
    if (ground && d.y < -EPS) {
      for (const h of [BLOCK.curbHeight, 0]) {
        const t = (h + grow - o.y) * iy;
        if (t < 0 || t >= hit.t) continue;
        if (inCity(o.x + d.x * t, o.z + d.z * t)) continue;
        if (heightAt(o.x + d.x * t, o.z + d.z * t) >= h - EPS) {
          hit.t = t; hit.hit = true; hit.box = null; hit.nx = hit.nz = 0; hit.ny = 1;
          hit.surf = h === 0 ? 'asphalt' : 'concrete';
          break;
        }
      }
      if (city && (o.z < CITY.gate || o.z + d.z * hit.t < CITY.gate)) {   // uneven ground: step down to it, then narrow it down
        let a = Math.max(0, (2.4 + grow - o.y) * iy), b = Math.min(hit.t, (-0.6 - o.y) * iy);
        if (b > a) {
          const n = Math.min(40, Math.max(2, Math.ceil((b - a) / 0.6))), under = (t) => { const x = o.x + d.x * t, z = o.z + d.z * t; return inCity(x, z) && o.y + d.y * t - grow < cityHeight(x, z); };
          for (let k = 1; k <= n; k++) {
            const t = a + (b - a) * k / n; if (!under(t)) continue;
            let lo = a + (b - a) * (k - 1) / n, hi = t; for (let q = 0; q < 6; q++) { const m = (lo + hi) / 2; if (under(m)) hi = m; else lo = m; }
            hit.t = hi; hit.hit = true; hit.box = null; hit.nx = hit.nz = 0; hit.ny = 1; hit.surf = surfaceAt(o.x + d.x * hi, o.z + d.z * hi); break;
          }
        }
      }
    }
    return hit;
  }

  clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return true;
    return !this.ray({ x: ax, y: ay, z: az }, { x: dx / l, y: dy / l, z: dz / l }, l - 0.05, { sight: true, ground: false }).hit;
  }
}

// Ray against an upright capsule-ish body: legs and torso as a cylinder, head as a sphere. Returns {t, part} or null.
export function rayBody(o, d, max, x, y, z, scale = 1) {
  let best = null;
  const hy = y + BODY.headY * scale, ox = o.x - x, oy = o.y - hy, oz = o.z - z;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - BODY.headR * BODY.headR;
  const q = b * b - c;
  if (q > 0) { const t = -b - Math.sqrt(q); if (t > 0 && t < max) best = { t, part: 'head' }; }
  const a = d.x * d.x + d.z * d.z;
  if (a > EPS) {
    const r = BODY.torsoR, bb = ox * d.x + oz * d.z, cc = ox * ox + oz * oz - r * r, disc = bb * bb - a * cc;
    if (disc > 0) {
      const t = (-bb - Math.sqrt(disc)) / a, h = o.y + d.y * t - y;
      if (t > 0 && t < max && h > 0 && h < 1.54 * scale && (!best || t < best.t)) best = { t, part: h < 0.86 * scale ? 'legs' : 'torso' };
    }
  }
  return best;
}

// Ray against a car: slab test in the car's own axes. Returns {t, nx, ny, nz} or null.
export function rayCar(o, d, max, car) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), rx = o.x - car.pos.x, rz = o.z - car.pos.z, ry = o.y - car.pos.y;
  const lx = rx * c - rz * s, lz = rx * s + rz * c, dx = d.x * c - d.z * s, dz = d.x * s + d.z * c, D = car.dims;
  let t0 = 0, t1 = max, ax = -1, sg = 0;
  const slab = (p, v, lo, hi, k) => {
    if (Math.abs(v) < EPS) return p >= lo && p <= hi;
    let a = (lo - p) / v, b = (hi - p) / v, g = -1;
    if (a > b) { const w = a; a = b; b = w; g = 1; }
    if (a > t0) { t0 = a; ax = k; sg = g; }
    if (b < t1) t1 = b;
    return t0 <= t1;
  };
  const low = slab(lx, dx, -D.wid / 2, D.wid / 2, 0) && slab(lz, dz, -D.len / 2, D.len / 2, 2) && slab(ry, d.y, 0.18, D.hgt, 1);
  if (!low || ax < 0) return null;
  const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0;
  return { t: t0, nx: nx * c + nz * s, ny: ax === 1 ? sg : 0, nz: -nx * s + nz * c };
}
