// Every sound in the game is calculated here at start-up. There are no audio files. Noise comes from a seeded generator.
export const RATE = 44100;
const TAU = Math.PI * 2;

export function buildSounds(rng) {
  const len = (s) => Math.max(1, Math.round(s * RATE)), zero = (s) => new Float32Array(len(s));
  const noise = (s) => { const a = zero(s); for (let i = 0; i < a.length; i++) a[i] = rng.next() * 2 - 1; return a; };
  const filt = (a, type, f, q = 0.71, twice) => {        // one resonant filter over a whole array; twice lets a loop settle first
    const w = TAU * Math.min(f, RATE * 0.45) / RATE, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; let b0 = al, b1 = 0, b2 = -al;
    if (type === 'low') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else if (type === 'high') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; }
    b0 /= a0; b1 /= a0; b2 /= a0; const a1 = -2 * c / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const src = twice ? a.slice() : a; for (let pass = twice ? 0 : 1; pass < 2; pass++) for (let i = 0; i < a.length; i++) { const x = src[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; if (pass) a[i] = y; }
    return a;
  };
  const low = (a, f, q, t) => filt(a, 'low', f, q, t), high = (a, f, q, t) => filt(a, 'high', f, q, t), band = (a, f, q, t) => filt(a, 'band', f, q, t);
  const decay = (a, tau, rise = 0) => { for (let i = 0; i < a.length; i++) { const t = i / RATE; a[i] *= Math.exp(-t / tau) * (rise ? Math.min(1, t / rise) : 1); } return a; };
  const shape = (a, fn) => { for (let i = 0; i < a.length; i++) a[i] *= fn(i / RATE, i / a.length); return a; };
  const peak = (a, p = 1) => { let m = 1e-9; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= p / m; return a; };
  const add = (a, b, g = 1, at = 0) => { const o = Math.round(at * RATE), n = Math.min(b.length, a.length - o); for (let i = 0; i < n; i++) a[i + o] += b[i] * g; return a; };
  const drive = (a, k) => { const d = Math.tanh(k); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * k) / d; return a; };
  const osc = (s, freq, wave = Math.sin) => { const a = zero(s); let p = 0; for (let i = 0; i < a.length; i++) { a[i] = wave(p); p += TAU * freq(i / RATE) / RATE; } return a; };
  const saw = (p) => { const x = p / TAU % 1; return x * 2 - 1; };
  const sweep = (s, f0, f1, bend, tau) => decay(osc(s, (t) => f1 + (f0 - f1) * Math.exp(-t / bend)), tau);
  const ring = (s, list) => { const a = zero(s); for (const [f, g, tau] of list) { const ph = rng.next() * TAU; for (let i = 0; i < a.length; i++) { const t = i / RATE, e = Math.exp(-t / tau); if (e < 1e-4) break; a[i] += Math.sin(TAU * f * t + ph) * g * e; } } return a; };
  const done = (a, p = 0.9) => { const n = Math.min(a.length, 900); for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n; return peak(a, p); };
  const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const loop = (a, s) => { const c = len(s), n = a.length - c, o = a.slice(0, n); for (let i = 0; i < c; i++) { const k = i / c; o[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k); } return o; };
  const jit = (v, k) => v * (1 + (rng.next() * 2 - 1) * k), B = {}, L = {};

  // ---------------------------------------------------------------- guns: snap, crack, thump, muffled body, the street's answer, then the action working
  const shot = (o) => {
    const a = zero(o.dur);
    add(a, peak(decay(high(noise(0.02), 2600), 0.0014)), 0.9); add(a, peak(decay(band(noise(o.dur * 0.5), jit(o.crack, 0.06), 0.5), o.crackTau, 0.0003)), 1.0);
    add(a, sweep(o.dur * 0.8, jit(o.body[0], 0.04), o.body[1], o.body[2], o.body[3]), o.body[4]); add(a, peak(decay(low(noise(o.dur * 0.8), o.mid), o.midTau, 0.0008)), o.midGain);
    drive(a, o.push); const dry = a.slice();
    add(a, peak(decay(band(noise(o.dur), o.air, 0.4), o.airTau, 0.018)), o.airGain);
    for (const [t, g, f] of o.echo) add(a, low(dry.slice(), f), g, jit(t, 0.05));
    for (const [t, f, g] of o.mech) add(a, ring(0.09, [[jit(f, 0.03), 1, 0.012], [f * 1.53, 0.7, 0.009], [f * 2.31, 0.5, 0.006]]), g, t);
    return done(a, 0.98);
  };
  B.pistol = make(4, () => shot({ dur: 0.85, crack: 2600, crackTau: 0.022, body: [240, 68, 0.018, 0.060, 1.05], mid: 1100, midTau: 0.075, midGain: 0.75, push: 2.4, air: 700, airTau: 0.24, airGain: 0.15, echo: [[0.11, 0.10, 1400], [0.19, 0.06, 900]], mech: [[0.045, 2900, 0.06], [0.085, 2100, 0.07]] }));
  B.smg = make(5, () => shot({ dur: 0.6, crack: 2050, crackTau: 0.018, body: [195, 74, 0.014, 0.046, 1.05], mid: 950, midTau: 0.056, midGain: 0.8, push: 2.6, air: 620, airTau: 0.17, airGain: 0.12, echo: [[0.10, 0.08, 1200]], mech: [[0.030, 2400, 0.08]] }));
  B.shotgun = make(3, () => shot({ dur: 1.6, crack: 1650, crackTau: 0.036, body: [155, 41, 0.030, 0.19, 1.2], mid: 780, midTau: 0.16, midGain: 1.0, push: 3.2, air: 420, airTau: 0.52, airGain: 0.24, echo: [[0.13, 0.17, 1100], [0.24, 0.10, 700], [0.39, 0.06, 480]], mech: [] }));
  const click = (f, g = 1, tau = 0.010) => add(ring(0.06, [[f, 1, tau], [f * 1.47, 0.8, tau * 0.8], [f * 2.63, 0.6, tau * 0.6]]), peak(decay(high(noise(0.02), 2000), 0.003)), 0.8 * g);
  const seq = (dur, parts) => { const a = zero(dur); for (const [t, b, g] of parts) add(a, b, g, t); return a; };
  B.dry = [done(seq(0.12, [[0, click(2600), 0.8], [0.012, click(1500), 0.4]]), 0.5)];
  B.draw = [done(seq(0.32, [[0, decay(band(noise(0.2), 2400, 0.6), 0.07, 0.03), 0.8], [0.16, click(1900), 0.7]]), 0.5)];
  B.mag_out = [done(seq(0.35, [[0, click(1700), 0.8], [0.03, decay(band(noise(0.16), 1900, 0.8), 0.05, 0.02), 0.7], [0.17, click(900, 0.4, 0.02), 0.5]]), 0.6)];
  B.mag_in = [done(seq(0.3, [[0, decay(band(noise(0.09), 1500, 0.9), 0.03, 0.02), 0.6], [0.075, click(1250, 1, 0.014), 1], [0.082, sweep(0.08, 210, 110, 0.02, 0.022), 0.9]]), 0.75)];
  B.slide = [done(seq(0.35, [[0, click(1500, 1, 0.012), 0.8], [0.02, decay(band(noise(0.08), 2600, 0.8), 0.03), 0.6], [0.115, click(1150, 1, 0.016), 1], [0.118, sweep(0.08, 240, 120, 0.02, 0.02), 0.7]]), 0.75)];
  B.pump = [done(seq(0.5, [[0, click(1000, 1, 0.018), 0.9], [0.01, decay(band(noise(0.12), 1700, 0.7), 0.045), 0.8], [0.19, decay(band(noise(0.1), 2100, 0.7), 0.035), 0.7], [0.225, click(1300, 1, 0.018), 1.1], [0.228, sweep(0.1, 230, 95, 0.02, 0.028), 1]]), 0.8)];
  B.shell_in = [done(seq(0.22, [[0, decay(band(noise(0.08), 1400, 0.9), 0.03, 0.015), 0.6], [0.07, click(1450, 1, 0.012), 0.9]]), 0.55)];
  B.casing = make(4, () => done(seq(0.5, [[0, ring(0.25, [[jit(4300, 0.05), 1, 0.05], [jit(6250, 0.05), 0.8, 0.035], [jit(8900, 0.04), 0.5, 0.025]]), 1], [jit(0.09, 0.2), ring(0.2, [[jit(4500, 0.05), 1, 0.035], [6700, 0.6, 0.025]]), 0.45], [jit(0.16, 0.2), ring(0.12, [[4700, 1, 0.025]]), 0.22]]), 0.4));
  B.shell = make(3, () => done(seq(0.3, [[0, ring(0.1, [[jit(1250, 0.06), 1, 0.016], [jit(2150, 0.06), 0.8, 0.012]]), 1], [jit(0.08, 0.2), ring(0.1, [[1400, 1, 0.012], [2300, 0.6, 0.01]]), 0.4]]), 0.4));
  B.tick = [done(ring(0.05, [[2350, 1, 0.008], [3500, 0.5, 0.006]]), 0.4)]; B.tick_kill = [done(seq(0.16, [[0, ring(0.08, [[1500, 1, 0.014], [2250, 0.6, 0.01]]), 1], [0.055, ring(0.1, [[980, 1, 0.026], [1470, 0.5, 0.016]]), 1]]), 0.5)];

  // ---------------------------------------------------------------- bullets landing
  const bits = (dur, n, f0, f1, spread, tau) => { const a = zero(dur); for (let i = 0; i < n; i++) add(a, ring(0.2, [[f0 + (f1 - f0) * rng.next(), 0.4 + rng.next() * 0.6, tau * (0.5 + rng.next())]]), 1 - 0.6 * i / n, spread * rng.next() ** 1.6); return a; };
  B.ping = make(4, () => done(seq(0.4, [[0, decay(high(noise(0.03), 1800), 0.004), 1], [0, ring(0.35, [[jit(2350, 0.12), 0.8, 0.09], [jit(3600, 0.12), 0.7, 0.07], [jit(5250, 0.1), 0.5, 0.05], [jit(880, 0.1), 0.6, 0.03]]), 0.8]]), 0.6));
  B.hit_stone = make(4, () => done(seq(0.4, [[0, decay(band(noise(0.12), jit(1700, 0.15), 0.6), 0.016), 2.2], [0, sweep(0.08, 260, 120, 0.01, 0.014), 0.7], [0.03, bits(0.3, 9, 1500, 4200, 0.2, 0.006), 0.25]]), 0.6));
  B.hit_wood = make(3, () => done(seq(0.25, [[0, decay(band(noise(0.08), 900, 0.7), 0.012), 1.8], [0, ring(0.2, [[jit(310, 0.1), 1, 0.030], [jit(540, 0.1), 0.7, 0.022]]), 0.9]]), 0.6));
  B.hit_glass = make(3, () => done(seq(0.5, [[0, decay(high(noise(0.05), 3000), 0.007), 1], [0, bits(0.45, 14, 2600, 8800, 0.16, 0.035), 0.4]]), 0.6));
  B.bottle = make(3, () => done(seq(0.8, [[0, decay(high(noise(0.08), 2300), 0.013), 1.2], [0, ring(0.2, [[1900, 1, 0.02], [3100, 0.8, 0.016]]), 0.7], [0.01, bits(0.7, 26, 2400, 9800, 0.42, 0.045), 0.42]]), 0.85));
  B.flesh = make(3, () => done(seq(0.22, [[0, sweep(0.14, 170, 70, 0.02, 0.030), 1], [0, decay(low(noise(0.12), 850), 0.020), 1.7], [0.012, decay(band(noise(0.1), 2100, 0.7), 0.014, 0.004), 0.5]]), 0.7));

  // ---------------------------------------------------------------- the street
  const step = (f, tau, extra) => make(5, () => { const a = seq(0.26, [[0, peak(decay(low(noise(0.08), jit(f, 0.12)), tau)), 1], [jit(0.058, 0.2), peak(decay(low(noise(0.07), jit(f * 1.25, 0.12)), tau * 0.8)), 0.5], [0.004, peak(decay(band(noise(0.1), 3300, 0.6), 0.020, 0.004)), 0.18]]); if (extra) extra(a); return done(a, 0.5); });
  B.step_road = step(620, 0.014); B.step_stone = step(1000, 0.011, (a) => add(a, click(jit(1700, 0.1), 0.3, 0.005), 0.16)); B.step_wood = step(520, 0.013, (a) => add(a, ring(0.12, [[jit(155, 0.08), 1, 0.035], [jit(268, 0.08), 0.6, 0.028]]), 0.5));
  B.step_metal = step(760, 0.012, (a) => add(a, ring(0.24, [[jit(318, 0.05), 1, 0.07], [jit(497, 0.05), 0.7, 0.055], [jit(935, 0.05), 0.5, 0.035]]), 0.4)); B.step_wet = step(820, 0.013, (a) => add(a, peak(decay(band(noise(0.2), jit(3900, 0.15), 0.5), 0.045, 0.012)), 0.55));
  B.jump = [done(seq(0.25, [[0, decay(band(noise(0.2), 1100, 0.6), 0.05, 0.02), 1], [0, decay(low(noise(0.08), 500), 0.02), 1.2]]), 0.5)]; B.land = [done(seq(0.35, [[0, sweep(0.2, 125, 52, 0.02, 0.05), 1], [0, decay(low(noise(0.14), 900), 0.024), 1.5], [0.03, decay(band(noise(0.2), 2300, 0.6), 0.04, 0.01), 0.4]]), 0.8)];
  B.thud = [done(seq(0.4, [[0, sweep(0.3, 120, 44, 0.03, 0.08), 1.1], [0, decay(low(noise(0.2), 700), 0.035), 1.6], [0.01, decay(band(noise(0.2), 1500, 0.6), 0.03), 0.4]]), 0.9)]; B.body = [done(seq(0.55, [[0, sweep(0.25, 100, 45, 0.02, 0.05), 1], [0, decay(low(noise(0.2), 600), 0.03), 1.3], [0.17, decay(low(noise(0.2), 480), 0.04), 0.8], [0.05, decay(band(noise(0.3), 1700, 0.5), 0.09, 0.03), 0.3]]), 0.7)];
  const metal = (dur, base, tau, n = 7) => ring(dur, make(n, (i) => [jit(base * [1, 1.56, 2.27, 2.81, 3.9, 5.1, 6.7][i], 0.05), 1 / (1 + i * 0.35), tau / (1 + i * 0.4)]));
  B.tin = make(3, () => done(seq(0.7, [[0, decay(band(noise(0.1), 2300, 0.5), 0.014), 2], [0, metal(0.6, 330, 0.17), 0.45], [0.12, metal(0.4, 370, 0.1), 0.2]]), 0.7)); B.soft = make(2, () => done(seq(0.25, [[0, decay(low(noise(0.15), 700), 0.028), 1.6], [0.02, decay(band(noise(0.15), 1900, 0.6), 0.03, 0.01), 0.4]]), 0.6));
  B.crash = make(3, () => done(drive(seq(1.3, [[0, sweep(0.4, 130, 45, 0.03, 0.09), 1.1], [0, peak(decay(low(noise(0.6), 2600), 0.09)), 1.2], [0, metal(1.0, 185, 0.22), 0.42], [0.05, metal(0.8, 260, 0.16), 0.3], [0.04, bits(1.1, 30, 2200, 9000, 0.7, 0.03), 0.16]]), 1.7), 0.95));
  B.locker = [done(seq(1.1, [[0, click(1250, 1, 0.014), 0.7], [0.09, metal(0.5, 240, 0.11), 0.5], [0.1, decay(band(noise(0.3), 700, 0.7), 0.05, 0.01), 0.8], [0.52, metal(0.5, 205, 0.16), 0.7], [0.52, peak(decay(low(noise(0.2), 900), 0.025)), 0.9]]), 0.7)];
  B.bump = make(3, () => done(seq(0.4, [[0, sweep(0.25, 140, 62, 0.02, 0.05), 1], [0, peak(decay(low(noise(0.2), 900), 0.03)), 0.9], [0, metal(0.3, 210, 0.06), 0.25]]), 0.8));
  B.door = [done(seq(0.5, [[0, click(1500, 0.7, 0.012), 0.5], [0.13, sweep(0.2, 150, 62, 0.02, 0.045), 1.2], [0.13, peak(decay(low(noise(0.15), 800), 0.022)), 1], [0.135, click(1050, 0.6, 0.012), 0.5]]), 0.8)];
  B.start = [done((() => { const a = zero(1.5); for (let t = 0; t < 0.55; t += 0.088) add(a, peak(decay(band(noise(0.08), 620, 1.2), 0.03, 0.01)), 0.5, t); add(a, shape(low(osc(0.55, () => 96, saw), 900), (t) => 0.35 + 0.3 * Math.sin(t * 72)), 0.5); for (let t = 0.55, d = 0.026; t < 1.4; t += d) { d = 0.0125 + 0.010 * Math.max(0, (t - 0.75) / 0.7); add(a, sweep(0.04, 125, 68, 0.008, 0.010), 1.0 * Math.exp(-(t - 0.55) / 0.55), t); } return a; })(), 0.7)];
  B.horn = [done(shape(low(add(osc(0.6, () => 415, saw), osc(0.6, () => 521, saw)), 2300), (t) => Math.min(1, t / 0.015) * Math.min(1, (0.6 - t) / 0.05)), 0.6)];
  B.boom = make(2, () => done(drive(seq(4, [[0, peak(decay(band(noise(0.5), 1100, 0.5), 0.06)), 0.9], [0, sweep(2.2, 98, 27, 0.10, 0.55), 1.4], [0, peak(decay(low(noise(2.2), 420), 0.42)), 1.3], [0.05, peak(decay(low(noise(3.8), 240), 1.2, 0.05)), 0.7], [0.2, bits(2.6, 40, 700, 5200, 2, 0.018), 0.10]]), 2.4), 1));
  B.thunder = make(3, () => { const d = 5.6, a = zero(d), kn = make(9, () => [rng.next() * 3.4, 0.4 + rng.next(), 0.25 + rng.next() * 0.7]); add(a, peak(shape(low(noise(d), 150), (t) => kn.reduce((s, [at, g, w]) => s + g * Math.exp(-(((t - at - 0.3) / w) ** 2)), 0) * Math.exp(-t / 2.6))), 1.2); add(a, peak(shape(band(noise(1.2), 620, 0.5), (t) => Math.exp(-t / 0.22) * (0.35 + 0.65 * Math.abs(Math.sin(t * 61) * Math.sin(t * 23))))), 0.6); return done(drive(a, 1.4), 0.95); });

  // ---------------------------------------------------------------- people: short vocal noises from a buzzing source and three formants. No words.
  const voice = (d, f0, forms, breath, env) => { const src = osc(d, f0, saw); add(src, noise(d), breath); const a = zero(d); for (const [f, q, g] of forms) add(a, peak(band(src.slice(), f, q)), g); return shape(a, env); };
  B.scream = make(4, (i) => { const d = 0.75 + rng.next() * 0.45, b = 470 + i * 60; return done(voice(d, (t) => b * (1 + 0.42 * Math.sin(Math.PI * Math.min(1, t / d * 1.15))) + 16 * Math.sin(t * 39), [[930, 7, 1], [1480, 8, 0.7], [2900, 7, 0.35]], 0.25, (t, u) => Math.min(1, t / 0.05) * (1 - u) ** 0.7), 0.6); });
  const grunt = (d, f, v) => voice(d, (t) => f * (1 - 0.32 * t / d), [[590 * v, 6, 1], [1080 * v, 7, 0.55], [2380, 7, 0.18]], 0.35, (t, u) => Math.min(1, t / 0.018) * (1 - u) ** 1.4);
  B.hurt = make(3, (i) => done(seq(0.35, [[0, grunt(0.19, 232 + i * 17, 1.17 + i * 0.04), 1], [0, sweep(0.12, 150, 70, 0.02, 0.03), 0.8]]), 0.7)); B.down = [done(seq(1.4, [[0, grunt(0.55, 214, 1.13), 1], [0.5, sweep(0.4, 95, 40, 0.03, 0.09), 1.1], [0.5, peak(decay(low(noise(0.3), 500), 0.05)), 0.7]]), 0.85)];

  // ---------------------------------------------------------------- phones, menus, distant life
  B.ring = [done((() => { const a = zero(2.2); for (let t = 0; t < 1.8; t += 0.043) add(a, ring(0.3, [[1340, 1, 0.05], [1690, 0.8, 0.045], [2760, 0.45, 0.03], [4100, 0.2, 0.02]]), 0.6 + 0.12 * rng.next(), t); return a; })(), 0.8)];
  B.buzz = [done(shape(low(osc(1.0, () => 168, saw), 700), (t) => (t < 0.36 || (t > 0.55 && t < 0.91) ? 1 : 0)), 0.5)]; B.beep = [done(shape(osc(0.32, () => 1000), (t) => Math.min(1, t / 0.01, (0.32 - t) / 0.01)), 0.35)];
  B.hangup = [done(seq(0.3, [[0, click(1150, 1, 0.014), 1], [0.06, click(850, 0.6, 0.02), 0.8]]), 0.6)]; B.pickup = [done(seq(0.3, [[0, decay(band(noise(0.12), 1900, 0.6), 0.03, 0.015), 0.6], [0.07, ring(0.2, [[880, 1, 0.05], [1320, 0.7, 0.05]]), 0.4]]), 0.5)];
  B.off = [done(seq(2.2, [[0, click(520, 1, 0.03), 1], [0, sweep(0.2, 110, 45, 0.03, 0.05), 1.2], [0.02, shape(low(osc(2.1, (t) => 18 + 100 * Math.exp(-t / 0.7), saw), 420), (t, u) => (1 - u) ** 1.3), 0.7]]), 0.9)]; B.on = [done(seq(1.8, [[0, click(560, 1, 0.03), 1], [0.02, shape(low(osc(1.7, (t) => 118 - 80 * Math.exp(-t / 0.35), saw), 500), (t, u) => Math.min(1, t / 0.3) * (1 - u)), 0.6]]), 0.8)];
  B.strum = [[40, 47, 52, 55, 59, 64], [45, 52, 57, 60, 64, 69]].map((notes) => done((() => { const a = zero(2.6); notes.forEach((m, i) => { const n = Math.round(RATE / (440 * 2 ** ((m - 69) / 12))), s = noise(n / RATE), o = zero(2.4); for (let k = 0; k < o.length; k++) { const j = k % n, v = s[j]; o[k] = v; s[j] = 0.4985 * (v + s[(j + 1) % n]); } add(a, peak(low(o, 3400)), 0.7, i * 0.021); }); return a; })(), 0.55));
  B.unlock = [done(seq(0.7, [[0, bits(0.25, 7, 2600, 6200, 0.16, 0.016), 0.5], [0.24, click(1900, 1, 0.010), 0.7], [0.36, click(980, 1, 0.022), 1], [0.42, ring(0.2, [[260, 1, 0.03], [410, 0.6, 0.025]]), 0.5]]), 0.6)]; B.room_door = [done(seq(0.9, [[0, click(1300, 0.8, 0.012), 0.6], [0.05, shape(band(osc(0.42, (t) => 210 + 60 * Math.sin(t * 9), saw), 900, 2.2), (t, u) => Math.sin(Math.PI * u) ** 2), 0.12], [0.52, sweep(0.2, 130, 60, 0.02, 0.05), 1], [0.52, ring(0.25, [[185, 1, 0.045], [322, 0.7, 0.035]]), 0.8], [0.55, click(1100, 0.7, 0.012), 0.4]]), 0.7)];
  B.siren = [done(shape(low(osc(9, (t) => 780 + 330 * Math.sin(TAU * t / 4.4 - 1.4), (p) => Math.tanh(2 * Math.sin(p))), 1000), (t, u) => Math.sin(Math.PI * u) ** 1.2), 0.6)];
  B.dog = make(3, (i) => done((() => { const a = zero(1.6); for (let k = 0, t = 0; k < 2 + i % 2; k++, t += 0.32 + rng.next() * 0.2) add(a, voice(0.17, (u) => 330 - 700 * u + i * 40, [[620, 4, 1], [1250, 5, 0.7], [2500, 5, 0.2]], 0.7, (u, v) => Math.min(1, u / 0.012) * (1 - v)), 1, t); return a; })(), 0.6));
  B.train = [done(shape(low([311, 370, 415, 494, 622].map((f) => osc(4.2, (t) => f * (1 + 0.002 * Math.sin(t * 9)), saw)).reduce((a, b) => add(a, b)), 900), (t, u) => Math.min(1, t / 0.35) * Math.min(1, (1 - u) / 0.25)), 0.6)];
  B.pass = [done(seq(3.4, [[0, 62, 0.8], [0.13, 69, 0.7], [0.26, 74, 0.75], [0.42, 77, 0.8], [0.42, 81, 0.5]].map(([t, m, g]) => [t, ring(3, [[440 * 2 ** ((m - 69) / 12), 1, 0.9], [880 * 2 ** ((m - 69) / 12), 0.35, 0.5], [1320 * 2 ** ((m - 69) / 12), 0.12, 0.25]]), g])), 0.6)];
  B.fail = [done(seq(3.6, [[0, peak(low(osc(3.4, () => 73.4, saw), 420)), 0.7], [0, peak(low(osc(3.4, () => 103.8, saw), 500)), 0.5], [0, sweep(1, 80, 36, 0.06, 0.3), 1]].map(([t, b, g]) => [t, decay(b, 1.1, 0.01), g])), 0.8)]; B.eartone = [done(shape(osc(3.2, () => 5900), (t, u) => (1 - u) ** 2), 0.16)];

  // ---------------------------------------------------------------- loops
  const cyl = make(8, () => 0.72 + rng.next() * 0.5), engine = (bright) => { const n = len(1), a = new Float32Array(n), fire = 96; for (let i = 0; i < fire; i++) { const at = Math.round((i + (rng.next() - 0.5) * 0.05) / fire * n), p = add(sweep(0.035, bright ? 210 : 135, 64, 0.006, 0.0075), decay(noise(0.02), 0.003), bright ? 0.55 : 0.18); for (let k = 0; k < p.length; k++) a[(at + k + n) % n] += p[k] * cyl[i % 8]; } if (bright) { drive(peak(a, 1), 2.6); const b = band(a.slice(), 1350, 0.9, true); low(a, 2900, 0.7, true); add(a, b, 0.6); } else low(a, 430, 0.9, true); return peak(a, 0.8); };
  L.engine_lo = engine(false); L.engine_hi = engine(true);
  L.tyre = peak(loop((() => { const a = band(noise(2), 960, 7), b = band(noise(2), 1420, 9); add(a, b, 0.8); return shape(a, (t) => 0.8 + 0.2 * Math.sin(t * 27)); })(), 0.3), 0.7); L.road = peak(loop(add(peak(low(noise(3), 260)), peak(band(noise(3), 900, 0.6)), 0.25), 0.4), 0.8);
  L.rain = peak(loop((() => { const a = peak(high(low(noise(4), 7800), 800)), d = zero(4); for (let i = 0; i < 260; i++) add(d, ring(0.02, [[1600 + rng.next() * 4200, 1, 0.003]]), 0.2 + 0.6 * rng.next(), rng.next() * 3.9); return add(a, d, 0.5); })(), 0.5), 0.7);
  L.city = peak(loop(shape(add(peak(low(noise(9), 150)), peak(band(noise(9), 520, 0.5)), 0.16), (t) => 0.75 + 0.25 * Math.sin(TAU * t / 4.1) * Math.sin(t * 0.7)), 1.2), 0.8); L.wind = peak(loop(shape(band(noise(7), 430, 1.1), (t) => 0.55 + 0.45 * Math.sin(t * 1.1) * Math.sin(t * 0.47 + 1)), 1), 0.7);
  L.cricket = peak((() => { const a = zero(2); for (let c = 0; c < 4; c++) for (let k = 0; k < 3; k++) { const t = c * 0.5 + 0.05 + k * 0.034 + rng.next() * 0.004; add(a, shape(osc(0.02, () => 4350 + c * 25), (u, v) => Math.sin(Math.PI * v)), 0.7 + 0.3 * rng.next(), t); } return a; })(), 0.4);
  L.fire = peak(loop((() => { const a = peak(low(noise(3), 480)); for (let i = 0; i < 70; i++) add(a, decay(high(noise(0.012), 1500), 0.002), 0.4 + rng.next() * 1.2, rng.next() * 2.9); return a; })(), 0.4), 0.7);

  // helicopter blades over a turbine, a passing airliner, and a siren that does not end
  L.rotor = peak((() => { const n = len(1), a = new Float32Array(n), beats = 10; for (let i = 0; i < beats; i++) { const at = Math.round(i / beats * n), p = add(sweep(0.1, 128, 50, 0.018, 0.030), peak(decay(band(noise(0.1), 430, 0.8), 0.024, 0.006)), 0.7), g = i % 2 ? 0.84 : 1; for (let k = 0; k < p.length; k++) a[(at + k) % n] += p[k] * g; } const w = peak(low(noise(1), 1100, 0.7, true)); for (let i = 0; i < n; i++) { const t = i / n; a[i] += w[i] * (0.12 + 0.16 * Math.max(0, Math.cos(TAU * t * beats))) + 0.030 * Math.sin(TAU * 1240 * t) + 0.018 * Math.sin(TAU * 2470 * t + Math.sin(TAU * 3 * t)); } return a; })(), 0.85);
  L.plane = peak(loop(add(add(peak(low(noise(4.6), 170)), peak(band(noise(4.6), 560, 0.5)), 0.5), peak(band(noise(4.6), 2100, 0.6)), 0.13), 0.6), 0.8);
  L.wail = peak(low(osc(4.4, (t) => 780 + 330 * Math.sin(TAU * t / 4.4 - 1.4), (p) => Math.tanh(2 * Math.sin(p))), 1700, 0.7, true), 0.5);

  // ---------------------------------------------------------------- instruments, one note each, played at other pitches by the band
  const N = {}, hz = (m) => 440 * 2 ** ((m - 69) / 12);
  N.keys = done((() => { const f = hz(60), a = zero(2.8); for (let i = 0; i < a.length; i++) { const t = i / RATE; a[i] = Math.sin(TAU * f * t + 1.5 * Math.exp(-t / 0.45) * Math.sin(TAU * f * t)) * Math.exp(-t / 1.0) + 0.05 * Math.sin(TAU * f * 14 * t) * Math.exp(-t / 0.05); } return a; })(), 0.7);
  N.piano = done((() => { const f = hz(60), l = make(11, (i) => { const n = i + 1; return [n * f * Math.sqrt(1 + 0.0004 * n * n), 1 / n ** 1.25, 1.9 / (1 + 0.32 * i)]; }), a = ring(4, l); add(a, ring(4, l.map(([p, g, t]) => [p * 1.0009, g * 0.7, t * 0.8]))); add(a, decay(low(noise(0.06), 1600), 0.01), 0.35); return a; })(), 0.75);
  N.bass = done(decay(low(osc(1.2, () => hz(36), (p) => saw(p) * 0.6 + Math.sin(p)), 520), 0.42, 0.004), 0.8); N.synth = done(decay(drive(low(osc(0.5, () => hz(36), saw), 1500, 1.4), 1.8), 0.16, 0.002), 0.7);
  N.pad = peak(loop(low([1, 1.004, 0.9965, 2.003].map((k) => osc(5, () => hz(60) * k, saw)).reduce((a, b) => add(a, b)), 1250), 1), 0.5); N.stab = done(decay(low([48, 51, 55, 60].map((m) => osc(0.6, () => hz(m), saw)).reduce((a, b) => add(a, b)), 2100), 0.13, 0.002), 0.6);
  N.kick = done(add(sweep(0.4, 160, 46, 0.025, 0.12), decay(high(noise(0.01), 2000), 0.0015), 0.25), 0.95); N.snare = done(add(peak(decay(high(noise(0.25), 1100), 0.055)), sweep(0.15, 230, 165, 0.02, 0.035), 0.8), 0.8); N.rim = done(ring(0.08, [[1680, 1, 0.010], [820, 0.8, 0.012]]), 0.6);
  N.hat = done(decay(high(noise(0.07), 7200), 0.014), 0.5); N.open = done(decay(high(noise(0.32), 6800), 0.08), 0.5); N.tom = done(sweep(0.5, 140, 62, 0.05, 0.14), 0.8);
  return { shots: B, loops: L, notes: N };
}
