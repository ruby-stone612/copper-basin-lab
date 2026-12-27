// The mixer: places sounds in the street, runs engine, weather and city loops, and looks after the music and the car radio.
import { Vector3 } from 'three';
import { AUDIO as A, SEED, SPEAKERS } from './config.js';
import { Rng } from './rng.js';
import { RATE, buildSounds } from './sounds.js';
import { Band } from './music.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), V = new Vector3();

export class Sound {
  constructor(G) { this.G = G; this.rng = new Rng(SEED + 1); this.ctx = null; this.volume = 1; this.musicVolume = 1; this.live = []; this.station = 0; this.mood = null; this.duck = 0; this.far = 20; this.turn = {}; this.lines = null; this.pack = null; this.said = null; this.saying = 0; this.decoding = null; }

  prepare() { this.data = buildSounds(this.rng); }       // done while loading, before any audio device is opened

  // Speech: one pack of small mp3 files, and a list with the place, the length and the mouth movement of every line. Without them the game runs on its subtitles.
  async loadVoices(base) { try { const [a, b] = await Promise.all(['voices.json', 'voices.pack'].map((f) => fetch(base + f))); if (!a.ok || !b.ok) return; const list = await a.json(); this.pack = await b.arrayBuffer(); this.lines = list; } catch (e) { this.lines = null; } }
  voiceOf(who, text) { const l = this.lines && this.lines[who + '|' + text]; return l ? { at: l[0], size: l[1], time: l[2], mouth: l[3] } : null; }

  // Says a line. In a staged shot, on the phone or in the car the voice is close; otherwise it comes from where the speaker stands.
  speak(line) {
    this.quiet(); const c = this.ctx, v = line.voice, { G } = this; if (!c || !v) return; const id = this.said = { s: null, g: null }, from = c.currentTime; this.saying = from + v.time; let g = 1, pan = 0, far = 0;
    if (line.actor && line.who !== 'cal' && !G.camera.shot) { const e = G.camera.cam.position, p = line.actor.group.position, dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), y = G.camera.yaw; far = Math.min(1, d / 30); g = Math.max(A.speechFar, A.refDistance / (A.refDistance + A.rolloff * 0.7 * Math.max(0, d - A.refDistance))); pan = clamp((-Math.cos(y) * dx + Math.sin(y) * dz) / Math.max(d, 3), -1, 1) * 0.6; }
    this.decoding = c.decodeAudioData(this.pack.slice(v.at, v.at + v.size)).then((b) => {
      if (this.said !== id) return; const s = id.s = c.createBufferSource(), k = id.g = c.createGain(), p = c.createStereoPanner(), w = c.createGain(), t = c.currentTime; s.buffer = b; k.gain.value = g; p.pan.value = pan; w.gain.value = SPEAKERS[line.who].style === 'phone' ? 0 : A.speechRoom * (1 + far * 3);
      s.connect(k).connect(p).connect(this.speech); p.connect(w).connect(this.verb); s.onended = () => p.disconnect(); s.start(t, Math.min(b.duration, Math.max(0, t - from - 0.03)));
    }).catch(() => {});
  }
  quiet() { const o = this.said; this.said = null; this.saying = 0; if (o && o.s) { const t = this.ctx.currentTime; o.g.gain.setTargetAtTime(0, t, 0.02); try { o.s.stop(t + 0.12); } catch (e) { /* already over */ } } }

  // Browsers only allow sound after a click, so this is called by the start button.
  start() {
    if (this.ctx || !window.AudioContext) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }), gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, buf = (d) => { const b = c.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); return b; };
    this.bank = {}; for (const k of Object.keys(this.data.shots)) this.bank[k] = this.data.shots[k].map(buf); this.loops = {}; for (const k of Object.keys(this.data.loops)) this.loops[k] = buf(this.data.loops[k]); this.notes = {}; for (const k of Object.keys(this.data.notes)) this.notes[k] = buf(this.data.notes[k]); this.data = null;
    const press = c.createDynamicsCompressor(); press.threshold.value = -13; press.ratio.value = 5; press.attack.value = 0.002; press.release.value = 0.17; press.connect(c.destination);
    this.out = gain(A.master * this.volume, press); this.sfx = gain(A.sfx, this.out); this.amb = gain(A.ambience, this.out); this.music = gain(A.music * this.musicVolume, this.out); this.speech = gain(A.speech, this.out);
    // the sound of the street: early slaps off the walls, then a darkening tail
    const n = Math.round(A.reverbTime * RATE), ir = c.createBuffer(2, n, RATE); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / RATE, k = 0.55 * Math.exp(-t * 2.2) + 0.04; y += ((this.rng.next() * 2 - 1) - y) * k; d[i] = y * Math.exp(-t * 6.2 / A.reverbTime) * Math.min(1, t / 0.012); } for (const [t, g] of [[0.031, 0.5], [0.052, 0.42], [0.087, 0.34], [0.121, 0.22]]) { const at = Math.round((t + ch * 0.0043) * RATE); for (let i = 0; i < 40; i++) d[at + i] += g * (this.rng.next() * 2 - 1) * (1 - i / 40); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; this.verb.connect(gain(A.reverbMix * 3, this.out));
    this.beds = {}; for (const k of ['rain', 'city', 'wind', 'cricket', 'road', 'tyre', 'fire']) this.beds[k] = this.bed(k, k === 'road' || k === 'tyre' || k === 'fire' ? this.sfx : this.amb);
    this.beds.jet = this.bed('rain', this.sfx); for (const k of ['rotor', 'plane', 'wail']) this.beds[k] = this.placed(k); this.engines = Array.from({ length: A.engines }, (_, i) => this.engine(i === 0));
    this.score = new Band(c, this.notes, this.music, this.rng); this.cabin = c.createBiquadFilter(); this.cabin.type = 'bandpass'; this.cabin.frequency.value = 1150; this.cabin.Q.value = 0.42; this.cabin.connect(gain(A.radio, this.music)); this.radio = new Band(c, this.notes, this.cabin, this.rng);
    if (c.state === 'suspended') c.resume(); if (this.mood) this.score.set(this.mood);
  }

  bed(name, to) { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.loops[name]; s.loop = true; f.type = 'lowpass'; f.frequency.value = 18000; g.gain.value = 0; s.connect(f).connect(g).connect(to); s.start(0, this.rng.next() * s.buffer.duration * 0.8); return { s, f, g: g.gain, v: 0 }; }
  placed(name) { const c = this.ctx, b = this.bed(name, this.sfx), g = c.createGain(), p = c.createStereoPanner(); b.f.disconnect(); g.gain.value = 0; b.f.connect(g).connect(p).connect(this.sfx); p.connect(this.verb); return { s: b.s, f: b.f, g: g.gain, pan: p.pan }; }     // a loop that comes from somewhere
  engine(near) { const c = this.ctx, lo = this.bed('engine_lo', this.sfx), hi = this.bed('engine_hi', this.sfx), p = c.createStereoPanner(); for (const b of [lo, hi]) { b.f.disconnect(); const g = c.createGain(); g.gain.value = 0; b.f.connect(g).connect(p); b.g = g.gain; } p.connect(this.sfx); if (!near) p.connect(this.verb); return { lo, hi, pan: p.pan }; }

  setVolume(v) { this.volume = v; if (this.ctx) this.out.gain.value = A.master * v; }
  setMusic(v) { this.musicVolume = v; if (this.ctx) this.music.gain.value = A.music * v; }
  pause(on) { if (this.ctx) { if (on) this.ctx.suspend(); else this.ctx.resume(); } }
  reset() { this.quiet(); this.setMood(null); this.station = 0; if (this.radio) this.radio.set(null); this.far = 20; }
  setMood(m) { this.mood = m; if (this.score) this.score.set(m && !(this.G.player && this.G.player.car && this.station) ? m : null); }
  sting(name) { this.play(name, null, { gain: 0.7 }); if (name === 'fail') { this.setMood(null); this.quiet(); } }
  nextStation() { this.station = (this.station + 1) % A.stations.length; const s = A.stations[this.station]; if (this.radio) this.radio.set(s.mood, 0.4); return s.name; }

  // ---------------------------------------------------------------- one-shot sounds
  play(name, pos, { gain = 1, rate = 1, delay = 0, near = false } = {}) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const set = this.bank[name]; if (!set) return;
    let g = gain * (A.levels[name] === undefined ? 1 : A.levels[name]), pan = 0, cut = 0, wet = A.wet[name] === undefined ? 0.10 : A.wet[name]; const { G } = this;
    if (pos && !near) {
      const e = G.camera.cam.position, dx = pos.x - e.x, dy = (pos.y || 0) - e.y, dz = pos.z - e.z, d = Math.hypot(dx, dy, dz); if (d > A.maxDistance * (A.loud[name] || 1)) return;
      g *= A.refDistance / (A.refDistance + A.rolloff * Math.max(0, d - A.refDistance)) * (A.loud[name] || 1); if (g < 0.004) return;
      const y = G.camera.yaw; pan = clamp((-Math.cos(y) * dx + Math.sin(y) * dz) / Math.max(d, 2.5), -1, 1) * 0.85; cut = 700 + 17000 * Math.exp(-d / 26); wet *= 1 + d / 22;
      if (d > 4 && !G.physics.clear(e.x, e.y, e.z, pos.x, (pos.y || 0) + 1, pos.z)) { g *= 0.55; cut = Math.min(cut, 1500); wet *= 1.5; }     // behind a wall
    }
    if (this.live.length >= A.voices) { if (g < 0.12) return; const old = this.live.shift(); old.stop(); }
    const s = c.createBufferSource(), v = c.createGain(), t = c.currentTime + delay; const k = this.turn[name] = ((this.turn[name] || 0) + 1) % set.length; s.buffer = set[k]; s.playbackRate.value = rate * (1 + (this.rng.next() - 0.5) * 0.05); v.gain.value = g; let node = s;
    if (cut && cut < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; node.connect(f); node = f; } node.connect(v); let end = v; if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; v.connect(p); end = p; } end.connect(this.sfx); if (wet > 0) { const w = c.createGain(); w.gain.value = Math.min(1, wet); end.connect(w).connect(this.verb); }
    s.onended = () => { const i = this.live.indexOf(s); if (i >= 0) this.live.splice(i, 1); end.disconnect(); }; this.live.push(s); s.start(t);
    if (near && A.loud[name]) this.duck = 1; if (name === 'boom' && g > 0.7) this.play('eartone', null, { gain: g * 0.8, delay: 0.1 });
  }

  // ---------------------------------------------------------------- everything continuous
  update(dt) {
    const c = this.ctx, { G } = this; if (!c || c.state !== 'running') return; const t = c.currentTime, to = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k), P = G.player, car = P.car, S = G.sky, home = G.room.inside, inside = car ? 0.6 : home ? 0.4 : 1, wet = S.cur.rain;
    const D = A.speechDuck, talk = this.saying > t ? 1 : 0; this.duck = Math.max(0, this.duck - dt * 2.4); to(this.sfx.gain, A.sfx * (1 - D.sfx * talk), 0.1); to(this.amb.gain, A.ambience * (1 - 0.5 * this.duck) * (1 - D.ambience * talk), this.duck > 0.5 ? 0.03 : 0.12); to(this.music.gain, A.music * this.musicVolume * (1 - 0.35 * this.duck) * (1 - D.music * talk) * (G.camera.shot && G.camera.shot.type !== 'free' ? A.talkDuck : 1), 0.12);
    const b = this.beds; to(b.rain.g, wet * 0.75 * inside); to(b.rain.f.frequency, car ? 1900 : home ? 1300 : 9000); to(b.city.g, (0.55 - 0.2 * S.night) * G.world.power * (home ? 0.35 : 1), 0.4); to(b.wind.g, home ? 0.02 : 0.10 + wet * 0.5 + (car ? Math.min(0.5, Math.abs(car.speed) / 60) : 0), 0.3); to(b.cricket.g, S.night * (1 - Math.min(1, wet * 2)) * 0.13 * inside, 0.6);
    const v = car ? Math.abs(car.speed) : 0; to(b.road.g, car && !car.air ? Math.min(0.55, v / 38) : 0); to(b.road.s.playbackRate, 0.7 + v / 32); let skid = 0; for (const k of G.cars.list) if (k.skid > 0.1) skid = Math.max(skid, k.skid * (k === car ? 1 : 0.8 * this.near(k.pos))); to(b.tyre.g, Math.min(0.5, skid * 0.55) * (1 - 0.75 * S.wet), 0.05); to(b.tyre.s.playbackRate, 0.86 + Math.min(0.4, v / 60), 0.1);
    let jet = 0; for (const j of G.world.jets) jet = Math.max(jet, this.near(V.set(j.x, j.y + 1, j.z)) * Math.min(1, j.t)); to(b.jet.g, jet * 0.9, 0.1);      // a broken hydrant
    let hot = 0; for (const k of G.cars.list) if (k.burn > 0 || (k.wreck && k.idleFire > 0 && k.idleFire < 14)) hot = Math.max(hot, this.near(k.pos)); to(b.fire.g, hot * 0.7, 0.2);
    // aircraft and blue-light cars
    const N = G.air.noise, own_ = car && car.air; to(b.rotor.g, Math.min(0.9, N.rotor * (own_ ? 0.62 : 1.1)), 0.1); to(b.rotor.f.frequency, 380 + 7000 * N.rotor, 0.1); to(b.rotor.s.playbackRate, Math.max(0.2, N.rate || 0), 0.1); to(b.rotor.pan, own_ ? 0 : (N.side || 0) * 0.8, 0.1);
    to(b.plane.g, Math.min(0.85, N.plane * 0.95) * inside, 0.15); to(b.plane.f.frequency, 260 + 5200 * N.plane, 0.15); to(b.plane.pan, N.pan * 0.8, 0.15);
    let wail = 0, from = null; for (const k of G.cars.list) if (k.siren && !k.away && !k.wreck) { const q = Math.min(1, 1.7 * this.near(k.pos)); if (q > wail) { wail = q; from = k.pos; } } to(b.wail.g, wail * 0.34, 0.2); to(b.wail.f.frequency, 500 + 6000 * wail, 0.2); if (from) { const dx = from.x - G.camera.cam.position.x, dz = from.z - G.camera.cam.position.z, y = G.camera.yaw; to(b.wail.pan, clamp((-Math.cos(y) * dx + Math.sin(y) * dz) / Math.max(6, Math.hypot(dx, dz)), -1, 1) * 0.8, 0.1); }
    // engines: the player's car first, then the closest traffic
    const others = G.cars.list.filter((k) => k !== car && k.driver && !k.wreck && !k.air).sort((x, y) => x.pos.distanceToSquared(G.focus) - y.pos.distanceToSquared(G.focus)), cars = [own_ ? null : car, ...others], e = G.camera.cam.position, yaw = G.camera.yaw;
    this.engines.forEach((n, i) => {
      const k = cars[i], own = i === 0; if (!k) { to(n.lo.g, 0, 0.1); to(n.hi.g, 0, 0.1); return; }
      const rev = Math.max(0.2, k.rpm), th = Math.max(0, k.throttle), rate = (0.32 + rev * 1.95) * k.spec.engine, near = own ? 1 : this.near(k.pos) * 0.62, dx = k.pos.x - e.x, dz = k.pos.z - e.z, push = own ? th : 0.35 + th * 0.4;
      to(n.lo.s.playbackRate, rate, 0.05); to(n.hi.s.playbackRate, rate, 0.05); to(n.lo.g, near * (0.42 + rev * 0.16), 0.06); to(n.hi.g, near * (0.05 + rev * 0.12 + push * (0.12 + rev * 0.22)), 0.06); to(n.hi.f.frequency, 700 + 3600 * rev * (0.4 + push * 0.6), 0.06); to(n.pan, own ? 0 : clamp((-Math.cos(yaw) * dx + Math.sin(yaw) * dz) / Math.max(4, Math.hypot(dx, dz)), -1, 1) * 0.8, 0.05);
    });
    // now and then something happens a few streets away
    this.far -= dt; if (this.far <= 0) { this.far = this.rng.range(A.distant[0], A.distant[1]); const n = this.rng.pick(S.night > 0.5 ? ['siren', 'dog', 'train', 'siren', 'dog'] : ['siren', 'dog', 'horn', 'train']); this.play(n, { x: e.x + this.rng.range(-1, 1) * 30, y: 8, z: e.z + this.rng.range(-1, 1) * 30 }, { gain: 0.32, near: false }); }
    const tuned = car && this.station; if (tuned !== this.wasTuned) { this.wasTuned = tuned; this.radio.set(tuned ? A.stations[this.station].mood : null, 0.4); this.score.set(tuned ? null : this.mood); }
    this.score.update(); this.radio.update();
  }

  near(p) { const d = p.distanceTo(this.G.camera.cam.position); return d > A.maxDistance ? 0 : A.refDistance / (A.refDistance + A.rolloff * Math.max(0, d - A.refDistance)); }
}
