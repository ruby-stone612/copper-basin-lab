// Starts everything, owns the frame loop, the game state, pausing and resets.
import * as THREE from 'three';
import { SEED, LOOP, RENDER, PLAYER, POST, CARS, FLOW } from './config.js';
import { Rng } from './rng.js';
import { Input } from './input.js';
import { Physics } from './physics.js';
import { loadAssets } from './assets.js';
import { World } from './world.js';
import { City, loadCity } from './city.js';
import { loadPeople } from './people.js';
import { loadFleet } from './fleet.js';
import { Room, loadRoom } from './room.js';
import { Street, loadStreet } from './street.js';
import { Sky } from './sky.js';
import { Effects } from './effects.js';
import { Post } from './post.js';
import { Ballistics } from './weapons.js';
import { CameraRig } from './camera.js';
import { Player } from './player.js';
import { Vehicles } from './vehicles.js';
import { Air } from './air.js';
import { Npcs } from './npc.js';
import { Pickups } from './pickups.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { Missions } from './missions.js';
import { attachDebug } from './debug.js';

class Events {
  constructor() { this.map = {}; }
  on(name, fn) { (this.map[name] = this.map[name] || []).push(fn); }
  clear() { this.map = {}; }
  emit(name, ...args) { for (const f of (this.map[name] || []).slice()) f(...args); }
}

const blank = () => ({ shots: 0, hits: 0, heads: 0, civilians: 0, kills: 0, deaths: 0, time: 0 });

class Game {
  constructor() {
    // states: loading, title, play, pause, failed, ending
    this.state = 'loading'; this.under = 'play'; this.time = 0; this.last = 0; this.fade = 0; this.grey = 0; this.boost = 1; this.focus = new THREE.Vector3(); this.people = []; this.stats = blank();
    this.pace = 1; this.scale = RENDER.maxScale; this.dirty = true; this.manual = false; this.lockTries = 0;
    this.load = { sum: 0, n: 0, wait: 0, hold: FLOW.scaleHold, ms: 0 };
    this.canvas = document.getElementById('view'); this.query = new URLSearchParams(location.search);
  }

  async boot() {
    this.hud = new Hud(this); this.hud.screen('loading');
    try {
      this.rng = new Rng(SEED); this.events = new Events(); this.scene = new THREE.Scene(); this.input = new Input(this.canvas); this.physics = new Physics();
      const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; r.setPixelRatio(1);
      this.audio = new Sound(this); const voices = this.audio.loadVoices('assets/voices/');
      const got = [0, 0, 0, 0, 0, 0], sharp = Math.min(8, r.capabilities.getMaxAnisotropy()), report = (i, k) => { got[i] = k; this.hud.progress((got[0] * 0.22 + got[1] * 0.33 + got[2] * 0.24 + got[3] * 0.12 + got[4] * 0.05 + got[5] * 0.04) * 0.8, 'Loading the city'); };
      const [assets, people, land, fleet, home, street] = await Promise.all([loadAssets('assets/', sharp, (k) => report(0, k)), loadPeople('assets/', sharp, (k) => report(1, k)), loadCity('assets/', sharp, (k) => report(2, k)), loadFleet('assets/', sharp, (k) => report(3, k)), loadRoom('assets/', sharp, (k) => report(4, k)), loadStreet('assets/', sharp, (k) => report(5, k))]); this.assets = assets; this.fleet = fleet; this.cityMap = land.map; this.rig = people.rig; this.figures = people.figures;
      await voices; this.hud.progress(0.82, 'Laying the streets'); await this.breathe();
      this.world = new World(this); this.world.build(); this.room = new Room(this); this.city = new City(this); this.city.build(land.pack, land.tex, land.info); this.street = new Street(this); this.street.build(street);
      this.sky = new Sky(this); this.fx = new Effects(this); this.post = new Post(r); this.shots = new Ballistics(this); this.camera = new CameraRig(this); this.pickups = new Pickups(this); this.pickups.build();
      this.hud.progress(0.87, 'Waking the neighbours'); await this.breathe();
      this.player = new Player(this); this.cars = new Vehicles(this); this.cars.build(); this.air = new Air(this); this.air.build(); this.room.build(home); this.npc = new Npcs(this); this.npc.build();
      this.missions = new Missions(this); this.hud.build();
      this.hud.progress(0.91, 'Tuning the radio'); await this.breathe();
      this.audio.prepare();
      this.hud.progress(0.95, 'Warming up the lights'); await this.breathe();
      this.listen(); this.reset(); this.resize();
      this.sky.update(0.001, this.focus); this.camera.update(0.001);
      if (r.extensions.has('KHR_parallel_shader_compile')) await r.compileAsync(this.scene, this.camera.cam); else r.compile(this.scene, this.camera.cam);
      attachDebug(this);
      this.toTitle();
      requestAnimationFrame((t) => { this.last = t; this.frame(t); });
    } catch (e) { this.hud.screen('error', e && e.message ? e.message : String(e)); if (this.query.has('debug')) throw e; }
  }

  breathe() { return new Promise((ok) => setTimeout(ok, 0)); }

  listen() {
    const I = this.input;
    addEventListener('resize', () => { this.dirty = true; });
    I.onLock = () => { this.lockTries = 0; this.enter(); };
    I.onLockLost = () => { if (this.state === 'play' || this.state === 'failed' || this.state === 'ending') this.pause('The mouse was released.'); else this.noLock(); };
    I.onBlur = () => { if (this.state === 'play' || this.state === 'failed') { I.unlock(); this.pause('The game paused because the window lost focus.'); } };
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; I.unlock(); this.state = 'pause'; this.hud.screen('error', 'The graphics driver restarted. Reload the page to carry on.'); });
  }

  // The browser would not give up the mouse. Try again on the next click, then play without capturing it.
  noLock() {
    this.lockTries++;
    if (this.lockTries > 2) { this.input.free = true; this.input.locked = true; this.lockTries = 0; this.hud.toast('This browser will not capture the mouse. Move it over the game to look around.'); this.enter(); return; }
    this.hud.hint('The browser needs a moment before it can capture the mouse. Click again.');
  }

  // ---------------------------------------------------------------- states
  toTitle() { this.state = 'title'; this.fade = 1; this.missions.attract(); this.hud.screen('title'); }

  // Called by the buttons on the title and pause screens. Everything waits for the mouse to be captured.
  ask(what) { this.wish = what; this.audio.start(); if (this.input.locked) this.enter(); else this.input.lock(); }

  enter() {
    const w = this.wish; this.wish = null; this.input.clear(); this.hud.screen(null); this.audio.pause(false); this.last = performance.now(); this.load.wait = 0;
    if (w && w.chapter !== undefined) { this.reset(); this.state = 'play'; this.missions.begin(w.chapter); return; }
    if (w && w.retry) { this.state = 'play'; this.missions.retry(); return; }
    if (this.state === 'pause') { this.state = this.under; if (this.state === 'failed') this.hud.screen('failed', this.why); if (this.state === 'ending') this.hud.screen('ending'); return; }
    if (this.state === 'title') { this.reset(); this.state = 'play'; this.missions.begin(0); }
  }

  pause(why) {
    if (!['play', 'failed', 'ending'].includes(this.state)) return;
    this.under = this.state; this.state = 'pause'; this.input.clear(); this.audio.pause(true); this.hud.screen('pause', why || '');
  }

  // A mission failed or the player died. The world carries on slowly behind the message.
  fail(title, reason) { if (this.state !== 'play') return; this.why = { title, reason }; this.state = 'failed'; this.stats.deaths++; this.hud.screen('failed', this.why); this.audio.sting('fail'); }
  onPlayerDeath() { this.missions.died(); }

  reset() {
    this.rng.reset(SEED); this.events.clear(); this.stats = blank(); this.pace = 1; this.fade = 1; this.grey = 0; this.boost = 1; this.focus.set(0, 0, 0);
    this.sky.reset(); this.fx.reset(); this.shots.reset(); this.camera.reset(); this.world.reset(); this.pickups.reset(); this.player.reset(); this.player.teleport(this.world.marks.spawn); this.cars.reset(); this.air.reset(); this.room.reset(); this.npc.reset(); this.missions.reset(); this.hud.reset(); this.audio.reset();
  }

  // ---------------------------------------------------------------- frame
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    if (this.manual || this.lost) return;
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = raw > 0 ? Math.min(raw, LOOP.maxDelta) : 0;        // no time, or time running backwards, counts as nothing
    if (this.state === 'pause' && !this.dirty) { this.pausedKeys(); this.input.endFrame(); return; }
    this.adapt(raw * 1000, dt); this.tick(dt, true);
  }

  tick(dt, draw) {
    const I = this.input;
    if (I.hit('stats')) this.hud.toggleStats();
    if (I.hit('movie')) this.hud.toggleMovie();
    if (this.state === 'pause') this.pausedKeys();
    else if (I.hit('pause') && this.state !== 'title') { I.unlock(); this.pause(''); }
    if (this.state === 'failed' && (I.hit('retry') || I.mouseEdge[0])) { this.wish = null; this.hud.screen(null); this.state = 'play'; this.missions.retry(); I.clear(); }
    if (this.state === 'ending' && (I.hit('retry') || I.mouseEdge[0])) { this.hud.screen(null); this.state = 'play'; this.missions.afterEnding(); I.clear(); }
    if (dt > 0 && this.state !== 'pause' && this.state !== 'loading') this.advance(dt * (this.state === 'failed' ? FLOW.failSpeed : this.pace));     // pace is above 1 while hours go by
    this.hud.update(dt);
    if (draw) this.draw();
    I.endFrame();
  }

  pausedKeys() { if (this.input.hit('pause') || this.input.hit('retry')) this.ask(null); if (this.input.hit('stats')) this.hud.toggleStats(); if (this.input.hit('movie')) this.hud.toggleMovie(); }

  advance(dt) {
    const I = this.input, P = this.player, C = this.camera, n = Math.max(1, Math.min(LOOP.maxSubSteps, Math.ceil(dt / LOOP.subStep - 0.05))), h = dt / n;
    if (this.state === 'play') { C.look(I.dx, I.dy, P.aiming); this.stats.time += dt; }
    for (let i = 0; i < n; i++) {
      const first = i === 0; this.time += h;
      this.missions.step(h, first); if (first) this.controls();
      P.step(h, first); this.cars.step(h, first); this.npc.step(h);
    }
    if (C.shot && C.shot.type === 'free') this.focus.set(C.shot.to.x, this.room.inside ? C.shot.to.y : 0, C.shot.to.z); else this.focus.copy(P.pos);
    P.update(dt); this.npc.update(dt); C.update(dt); this.cars.update(dt); this.air.update(dt); this.room.update(dt); this.world.update(dt, this.focus); this.street.update(dt, C.cam.position); this.city.update(dt, C.cam.position, this.sky.night); this.pickups.update(dt); this.missions.update(dt); this.sky.update(dt, this.focus); this.fx.update(dt, C.cam); this.audio.update(dt);
    this.grey += ((P.dead || this.state === 'failed' ? 1 : 0) - this.grey) * Math.min(1, dt * 2.5);
  }

  // Getting in and out of cars, the radio and the map.
  controls() {
    const I = this.input, P = this.player; if (this.state !== 'play' || P.dead || P.frozen || P.entering) return;
    if (I.hit('car')) {
      if (!P.car) { const c = this.cars.nearest(P.pos, PLAYER.carRange); if (c) P.enter(c); }
      else if (P.car.air && !P.car.landed) this.hud.toast('Land before you get out.');
      else if (Math.abs(P.car.speed) < CARS.exitSpeed) this.cars.exit(P); else this.hud.toast('Slow down before you get out.');
    }
    if (I.hit('radio') && P.car) this.hud.toast(this.audio.nextStation());
    if (I.hit('map')) this.hud.zoomMap();
  }

  draw() {
    if (this.dirty) this.resize();
    const P = this.player, low = P.dead ? 0 : Math.max(0, (POST.lowHealth - P.hp) / POST.lowHealth), r = this.renderer; r.info.reset();
    this.post.render(this.scene, this.camera.cam, { exposure: this.sky.exposure * this.boost, clock: this.time, hurt: this.state === 'title' || this.camera.shot ? 0 : Math.max(P.hurtFlash, low * (0.55 + 0.25 * Math.sin(this.time * 5))), grey: this.grey, fade: this.fade, night: this.sky.night, grain: this.hud.movie ? POST.movieGrain : POST.grain });
    const c = this.post.cost, s = this.world.shadowCost; this.cost = { calls: c.calls - s.calls, tris: c.tris - s.tris, shadowCalls: s.calls, shadowTris: s.tris, allCalls: r.info.render.calls };
  }

  resize() {
    this.dirty = false; const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), k = Math.min(devicePixelRatio || 1, RENDER.maxPixelRatio);
    this.renderer.setSize(Math.round(w * k), Math.round(h * k), false); this.post.setSize(w * k * this.scale, h * k * this.scale);
    const c = this.camera.cam; c.aspect = w / h; c.updateProjectionMatrix();
  }

  // Lower the internal resolution when frames are late, and carefully try to raise it again later.
  adapt(ms, dt) {
    const L = this.load; L.ms += (ms - L.ms) * 0.06; if (this.state !== 'play' || dt <= 0 || ms > 250) { L.sum = L.n = 0; return; }
    L.wait += dt; if (L.wait < FLOW.scaleDelay) return; L.sum += ms; L.n++; if (L.sum < RENDER.adaptInterval * 1000) return;
    const avg = L.sum / L.n; L.sum = L.n = 0; let s = this.scale;
    if (avg > RENDER.slowMs) { s = Math.max(RENDER.minScale, s - RENDER.scaleStep); L.hold = Math.min(FLOW.scaleHoldMax, L.hold * 1.6); L.since = 0; }
    else if (avg < RENDER.fastMs || (avg < RENDER.targetMs * 1.06 && (L.since = (L.since || 0) + RENDER.adaptInterval) > L.hold)) { s = Math.min(RENDER.maxScale, s + RENDER.scaleStep); L.since = 0; }
    if (Math.abs(s - this.scale) > 0.001) { this.scale = s; this.dirty = true; }
  }
}

new Game().boot();
