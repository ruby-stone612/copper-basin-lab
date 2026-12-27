// A small generative band. Each mood is a tempo, a chord loop and a few playing rules; notes are picked with a seeded generator.
const hz = (m, base) => 2 ** ((m - base) / 12);
const PENTA = [0, 3, 5, 7, 10];

// chords are MIDI notes; root is the bass note of each chord
export const MOODS = {
  calm: { bpm: 74, gain: 0.8, chords: [[62, 65, 69, 72], [58, 62, 65, 69], [65, 69, 72, 76], [60, 64, 67, 70]], roots: [38, 34, 41, 36], play(b, t, i, bar, s) {
    if (i === 0) b.chord('keys', t, b.now, 0.30, 0.02); if (i === 10 && bar % 2) b.chord('keys', t, b.now.slice(1), 0.17, 0.015); if (i === 0 || i === 7 || (i === 10 && bar % 4 === 3)) b.note('bass', t, b.root, 0.42);
    if (i === 0 || i === 10) b.hit('kick', t, 0.30); if (i === 4 || i === 12) b.hit('rim', t, 0.16); if (i % 2 === 0) b.hit('hat', t + (i % 4 ? s * 0.18 : 0), i % 4 ? 0.07 : 0.045); if (i % 2 === 0 && b.r.chance(bar % 8 < 4 ? 0.10 : 0.22)) b.note('keys', t, 74 + b.r.pick(PENTA), 0.16); } },
  funk: { bpm: 98, gain: 1, chords: [[60, 63, 67, 70], [60, 63, 67, 70], [65, 69, 72, 75], [58, 62, 65, 68]], roots: [36, 36, 41, 34], play(b, t, i, bar) {
    if ([0, 3, 6, 10].includes(i)) b.note('bass', t, b.root + (i === 6 ? 12 : i === 10 ? 10 : 0), 0.6); if ([2, 5, 11, 14].includes(i)) b.chord('keys', t, b.now, 0.22, 0.004); if (i === 0 || i === 7 || i === 10) b.hit('kick', t, 0.6); if (i === 4 || i === 12) b.hit('snare', t, 0.42); b.hit(i === 14 ? 'open' : 'hat', t, i % 4 === 2 ? 0.17 : 0.09); if (bar % 4 > 1 && b.r.chance(0.2)) b.note('keys', t, 72 + b.r.pick(PENTA), 0.24); } },
  synth: { bpm: 112, gain: 1, chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], roots: [33, 29, 36, 31], play(b, t, i, bar) {
    if (i === 0) b.pad(t, b.now, 16, 0.10); if (i % 2 === 0) b.note('synth', t, b.root + (i % 4 ? 12 : 0), 0.42); if (i % 4 === 0) b.hit('kick', t, 0.6); if (i === 4 || i === 12) b.hit('snare', t, 0.5); if (i % 4 === 2) b.hit('open', t, 0.10); if (bar % 8 > 3) b.note('keys', t, b.now[i % 3] + 12 + (i % 8 > 4 ? 12 : 0), 0.13); } },
  tense: { bpm: 84, gain: 0.9, chords: [[50, 53, 57], [50, 53, 58], [50, 53, 57], [49, 52, 57]], roots: [38, 38, 34, 33], play(b, t, i, bar) {
    if (i === 0) b.pad(t, b.now, 16, 0.11); if (i % 2 === 0) b.note('synth', t, b.root, i % 8 === 0 ? 0.28 : 0.13); if (i === 0 || i === 3) b.hit('kick', t, i ? 0.22 : 0.38); if (i % 4 === 2) b.hit('hat', t, 0.05); if (bar % 4 === 3 && i === 8) b.chord('piano', t, [62, 63, 69], 0.16, 0.05); if (bar % 2 && i === 12 && b.r.chance(0.6)) b.hit('tom', t, 0.25); } },
  fight: { bpm: 126, gain: 1, chords: [[50, 53, 57], [48, 51, 55], [46, 50, 53], [45, 49, 52]], roots: [38, 36, 34, 33], play(b, t, i, bar) {
    b.note('synth', t, b.root + [0, 0, 12, 0, 3, 0, 12, 0, 5, 0, 12, 3, 7, 6, 5, 3][i], i % 4 === 0 ? 0.42 : 0.28); if (i === 0 || i === 6 || i === 8 || (i === 14 && bar % 2)) b.hit('kick', t, 0.72); if (i === 4 || i === 12) b.hit('snare', t, 0.55); if (i === 15 && b.r.chance(0.5)) b.hit('snare', t, 0.22); b.hit('hat', t, i % 2 ? 0.07 : 0.14); if (i === 0 && bar % 2 === 0) b.note('stab', t, b.root + 24, 0.30, 60); if (bar % 4 === 3 && i > 9 && i % 2 === 0) b.hit('tom', t, 0.45); } },
  chase: { bpm: 142, gain: 1, chords: [[57, 60, 64], [57, 60, 65], [55, 59, 62], [52, 56, 59]], roots: [33, 29, 31, 28], play(b, t, i, bar) {
    if (i === 0) b.pad(t, b.now, 16, 0.08); b.note('synth', t, b.root + (i % 4 === 2 ? 12 : i % 8 === 7 ? 7 : 0), i % 4 ? 0.28 : 0.42); if (i % 4 === 0) b.hit('kick', t, 0.72); if (i === 4 || i === 12) b.hit('snare', t, 0.6); b.hit(i % 4 === 2 ? 'open' : 'hat', t, 0.10); if (bar % 8 > 3 && i % 2 === 0) b.note('keys', t, b.now[(i / 2) % 3] + 24, 0.12); if (bar % 8 === 7 && i > 7) b.hit('snare', t, 0.12 + i * 0.022); } },
  sad: { bpm: 58, gain: 1, chords: [[58, 62, 65, 69], [57, 60, 65, 69], [62, 65, 69, 72], [60, 64, 67, 70]], roots: [46, 41, 38, 36], play(b, t, i, bar) {
    if (i === 0) b.note('piano', t, b.root, 0.34); if (i % 2 === 0) b.note('piano', t + b.r.range(0, 0.02), b.now[[0, 1, 2, 3, 2, 1, 2, 1][i / 2]], i ? 0.14 : 0.2); if ((i === 4 || i === 12) && b.r.chance(0.62)) b.note('piano', t, 74 + b.r.pick([0, 3, 5, 7]), 0.26); if (i === 0 && bar % 2 === 0) b.pad(t, b.now, 32, 0.035); } },
  end: { bpm: 66, gain: 1, chords: [[65, 69, 72, 76], [64, 67, 72, 76], [62, 65, 69, 72], [58, 62, 65, 69]], roots: [41, 40, 38, 34], play(b, t, i, bar) {
    if (i === 0) { b.note('piano', t, b.root, 0.36); b.pad(t, b.now, 16, 0.05); } if (i % 2 === 0) b.note('piano', t + b.r.range(0, 0.015), b.now[[0, 2, 1, 3, 2, 3, 1, 2][i / 2]], 0.16); if ([0, 6, 10].includes(i) && b.r.chance(0.55)) b.note('piano', t, 77 + b.r.pick([0, 2, 4, 7, -3]), 0.28); if (bar > 3) { if (i === 0 || i === 10) b.hit('kick', t, 0.3); if (i === 8) b.hit('rim', t, 0.12); } } },
};
const BASE = { keys: 60, piano: 60, bass: 36, synth: 36, stab: 60, pad: 60 };

export class Band {
  constructor(ctx, notes, out, rng) { this.ctx = ctx; this.notes = notes; this.r = rng; this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(out); this.mood = null; this.next = 0; this.i = 0; this.bar = 0; }

  // Change what is playing. The old mood fades while the new one starts on a fresh bar.
  set(mood, fade = 1.2) { if (mood === this.mood) return; const g = this.bus.gain, t = this.ctx.currentTime; this.mood = mood; g.cancelScheduledValues(t); if (!mood) { g.setTargetAtTime(0, t, fade / 3); return; } g.setTargetAtTime(0, t, 0.09); g.setTargetAtTime(MOODS[mood].gain, t + 0.35, 0.25); this.i = 0; this.bar = 0; this.next = t + 0.4; }

  play(name, t, rate, gain, cut) { const { ctx } = this, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = this.notes[name]; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(this.bus); s.start(t); if (cut) { g.gain.setTargetAtTime(0, t + cut, 0.12); s.stop(t + cut + 0.8); } return [s, g]; }
  note(name, t, midi, gain, base) { this.play(name, t, hz(midi, base || BASE[name]), gain); }
  hit(name, t, gain) { this.play(name, t, 1, gain); }
  chord(name, t, notes, gain, strum) { notes.forEach((m, k) => this.note(name, t + k * strum, m, gain)); }
  pad(t, notes, steps, gain) { const d = steps * this.beat; for (const m of notes) { const [s, g] = this.play('pad', t, hz(m, 60), 0); s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + d * 0.3); g.gain.setValueAtTime(gain, t + d * 0.75); g.gain.linearRampToValueAtTime(0, t + d * 1.12); s.stop(t + d * 1.15); } }

  update() {                                           // plan a little ahead of the clock, so a slow frame never leaves a gap
    const m = MOODS[this.mood], now = this.ctx.currentTime; if (!m) return; if (this.next < now - 0.5) this.next = now + 0.05;
    this.beat = 60 / m.bpm / 4; while (this.next < now + 0.32) { const c = this.bar % m.chords.length; this.now = m.chords[c]; this.root = m.roots[c]; m.play(this, this.next, this.i, this.bar, this.beat); this.next += this.beat; if (++this.i === 16) { this.i = 0; this.bar++; } }
  }
}
