// The single seeded random source. Everything random in the game draws from here, never from Math.random.
export class Rng {
  constructor(seed) { this.reset(seed); }

  reset(seed) { this.s = (seed >>> 0) || 1; }

  next() {                                        // mulberry32
    this.s = (this.s + 0x6D2B79F5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a, b) { return a + (b - a) * this.next(); }
  span(p) { return this.range(p[0], p[1]); }
  int(n) { return Math.floor(this.next() * n); }
  pick(list) { return list[this.int(list.length)]; }
  chance(p) { return this.next() < p; }
  spread() { return this.next() + this.next() - 1; }              // triangular, -1..1
}
