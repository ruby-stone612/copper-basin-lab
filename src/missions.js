// Runs the story. A chapter is a list of stages, and each stage is a generator that waits for things to happen in the world.
// Also here: dialogue, objectives, markers, checkpoints, failing and trying again, and walking about between chapters.
import * as THREE from 'three';
import { GUNS, MISSION as C, PLAYER } from './config.js';
import { heightAt } from './physics.js';
import { meshesOf } from './assets.js';
import { CHAPTERS, ROAM, attract } from './story.js';

const v = new THREE.Vector3(), M = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), toward = (a, b, d) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));

export class Missions {
  constructor(G) {
    this.G = G; this.now = 0; this.dt = 0; this.epilogue = ''; this.marks = G.world.marks;
    const g = new THREE.CylinderGeometry(1, 1, 1, 56, 1, true); g.translate(0, 0.5, 0);
    this.ringMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(C.markerColor) }, uPower: { value: 1 } },
      vertexShader: 'varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uPower; varying float vY; void main(){ float a=pow(max(1.-vY,0.),2.4); gl_FragColor=vec4(uColor*a*uPower,0.); }',
      transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.ring = new THREE.Mesh(g, this.ringMat); this.ring.name = 'marker'; this.ring.visible = false; this.ring.renderOrder = 8; G.scene.add(this.ring);
    const b = meshesOf(G.assets.nodes.P_bottle)[0]; this.glass = new THREE.InstancedMesh(b.geometry, b.material.clone(), C.bottles); this.glass.name = 'bottles'; this.glass.castShadow = true; this.glass.frustumCulled = false; this.glass.visible = false; G.scene.add(this.glass);
    this.reset();
  }

  // ---------------------------------------------------------------- what the rest of the game asks for
  list() { return CHAPTERS.map((c) => c.title); }
  where() { return this.active ? 'chapter ' + (this.i + 1) + ', part ' + (this.n + 1) : this.G.state === 'title' ? 'title' : 'between chapters'; }
  get markAt() { return this.mark; }

  reset() { this.active = false; this.i = 0; this.n = 0; this.nextUp = 0; this.save = null; this.tries = 0; this.epilogue = ''; this.fadeTo = 1; this.clearBottles(); this.clear(); }

  clear(speaking) {
    const { G } = this; if (G.npc) G.npc.keep = null; if (!speaking) G.audio.quiet(); this.co = null; this.watchers = []; this.queue = []; this.line = null; this.useAt = null; this.mark = null; this.clock = null; this.late = null; this.stopped = false; this.extras = null; this.dryT = 0; this.G.player.aimPoint = null; this.deadT = 0; this.goalText = ''; this.noteT = 0; this.bossOf = null; this.ring.visible = false; this.listeners = [];
    if (G.hud && G.hud.last) { G.hud.goal(''); G.hud.subtitle(null); G.hud.timer(null); G.hud.boss(null); G.hud.note(null); G.hud.choose(null); G.hud.words(''); G.hud.prompt(''); }
    for (const p of G.people) p.actor.talk = false;
  }

  attract() { this.clear(); this.fadeTo = 1; this.co = attract(this); }

  // Start a chapter from its beginning. kept is what the player was carrying when he walked into it.
  // on: he is standing there already, so the block carries on as it is and nobody is moved.
  begin(i, kept, on) {
    this.i = i; this.tries = 0; this.nextUp = i; this.active = true; this.save = { i, n: 0, arms: kept || null };
    if (on) { this.kit(CHAPTERS[i].stages[0]); this.open(0, false); } else this.open(0, true);
  }

  // What a stage hands the player, or takes away.
  kit(S) {
    const A = this.G.player.arms; for (const k of Object.keys(S.kit || {})) { const o = A.own[k]; if (S.kit[k] === null) { o.has = false; o.mag = o.spare = 0; continue; } o.has = true; o.mag = GUNS[k].mag; o.spare = Math.max(o.spare, S.kit[k]); }
    if (A.kind && !A.own[A.kind].has || A.next && A.next !== 'none' && !A.own[A.next].has) { A.kind = A.next = null; A.swap = 0; this.G.player.actor.setGun(null); }
  }

  retry() { if (!this.active) { this.respawn(); return; } this.tries++; this.open(this.n, true); }

  // Player death: let the fall play out, then show the message.
  died() { this.deadT = C.deathDelay; this.queue = []; this.line = null; this.G.hud.subtitle(null); this.G.audio.setMood(null); }

  lost() { if (this.active) this.fail(this.G.rng.pick(C.deathLines), 'Lucia is down'); else this.respawn(); }
  fail(reason, title = 'Not like this') { if (this.stopped) return; this.stopped = true; this.queue = []; this.line = null; this.G.hud.subtitle(null); this.G.hud.note(null); this.G.hud.prompt(''); this.G.fail(title, reason); }

  // ---------------------------------------------------------------- stages
  open(n, fresh) {
    const { G } = this, ch = CHAPTERS[this.i], S = ch.stages[n], { queue, line } = this; this.clear(!fresh && !!line); if (!fresh) { this.queue = queue; this.line = line; }   // what somebody is still saying on the phone carries over
    if (n === 0) G.player.heal(1000);                    // time has passed since the last chapter
    this.n = n; this.active = true; this.fresh = !!fresh; G.pace = 1; G.sky.running = false; G.sky.free = false; G.sky.rate = 0;
    if (fresh) this.place(S, ch);
    else { this.save = { i: this.i, n, arms: G.player.arms.snapshot() }; this.tries = 0; if ((S.hour - G.sky.hour + 24) % 24 < 12) { G.sky.setHour(S.hour, false); G.sky.rate = C.hourDrift; } }   // the light moves on slowly while you play
    this.co = S.run(this, this.tries > 0);
  }

  // Put the whole block into the state a stage expects. Used for a new chapter and after a failure.
  place(S, ch) {
    const { G } = this, P = G.player, arms = this.save && this.save.arms;
    G.events.clear(); G.fx.reset(); G.shots.reset(); G.camera.reset(); G.world.reset(); G.pickups.reset(); P.reset(); G.cars.reset(); G.air.reset(); G.room.reset(); G.npc.reset(); G.hud.reset(); this.clearBottles(); G.grey = 0; G.boost = 1; G.fade = 0; this.fadeTo = 1; G.audio.setMood(null); P.actor.mask(false); G.room.taken = this.i > 0 || this.n > 1;
    G.sky.setHour(S.hour, true); G.sky.set(S.weather, true);
    if (arms) P.arms.restore(arms);
    this.kit(S);
    P.teleport(S.at.x === undefined ? this.marks[S.at] : S.at); P.shield = PLAYER.spawnShield;
    if (S.setup) S.setup(this);
    G.focus.copy(P.pos); G.camera.update(0.001);
  }

  finish() {
    const { G } = this, ch = CHAPTERS[this.i]; if (this.n + 1 < ch.stages.length) { this.open(this.n + 1, false); return; }
    this.nextUp = this.i + 1;
    if (this.i === CHAPTERS.length - 1) { this.active = false; this.co = null; G.state = 'ending'; G.hud.screen('ending'); return; }
    if (ch.flow) { this.i++; this.tries = 0; this.nextUp = this.i; this.kit(CHAPTERS[this.i].stages[0]); this.open(0, false); return; }
    G.audio.setMood(null); G.audio.sting('pass'); G.hud.card('Chapter complete', ch.title, '', C.cardTime + 1); this.roam();
  }

  // The block between chapters: time runs, the weather changes, and there is somewhere to be when you are ready.
  roam() { const { G } = this; this.clear(); this.active = false; this.fadeTo = 1; G.player.frozen = false; G.sky.running = true; G.sky.free = true; this.co = ROAM.run(this, CHAPTERS[this.nextUp]); }

  respawn() {
    const { G } = this, P = G.player, arms = P.arms.snapshot(); this.clear(); G.fade = 0; this.fadeTo = 1; P.reset(); P.arms.restore(arms); P.teleport(this.marks.spawn); G.camera.reset(); G.camera.yaw = this.marks.spawn.yaw; this.roam();
  }

  afterEnding() { const { G } = this, arms = G.player.arms.snapshot(); this.active = false; this.i = 0; this.save = { i: 0, n: 0, arms }; this.place({ at: 'spawn', hour: 8.2, weather: 'clear' }); this.nextUp = CHAPTERS.length; this.roam(); }

  // ---------------------------------------------------------------- one simulation step
  step(dt, first) {
    const { G } = this; this.dt = dt; this.first = first; this.now += dt;
    if (G.fade !== this.fadeTo) G.fade = toward(G.fade, this.fadeTo, dt / C.fadeTime);
    if (this.stopped || G.state === 'failed') return;
    if (this.deadT > 0) { this.deadT -= dt; if (this.deadT <= 0) this.lost(); return; }
    this.speak(dt, first);
    if (this.clock !== null) { this.clock -= dt; if (this.clock <= 0) { const f = this.late; this.clock = null; this.late = null; G.hud.timer(null); if (f) f(); if (this.stopped) return; } }
    for (const w of this.watchers.slice()) { w(dt); if (this.stopped) return; }
    if (this.active) this.mercy(dt);
    if (this.co) { const was = this.co, r = was.next(); if (r.done && this.co === was) { this.co = null; if (this.active) this.finish(); } }
  }

  // Nobody gets stuck without bullets: when every gun has been dry for a while, a spare box turns up close by.
  mercy(dt) {
    const { G } = this, P = G.player, own = P.arms.own, has = Object.keys(own).filter((k) => own[k].has); if (!has.length || P.frozen || P.car || has.some((k) => own[k].mag + own[k].spare > 0)) { this.dryT = Math.min(this.dryT, 0); return; }
    this.dryT += dt; if (this.dryT < C.mercyDelay) return; this.dryT = -C.mercyAgain; const k = P.arms.kind || has[0]; G.pickups.drop('ammo', P.pos.x + Math.sin(P.actor.yaw) * 1.7, P.pos.z + Math.cos(P.actor.yaw) * 1.7, { gun: k, n: GUNS[k].mag }); G.hud.toast('Somebody left a box of rounds here');
  }

  // ---------------------------------------------------------------- pieces the story is written with
  *wait(t) { while (t > 0) { yield; t -= this.dt; } }
  *until(test) { while (!test()) yield; }
  *fade(to) { this.fadeTo = to; while (this.G.fade !== to) yield; }
  *words(text, time) { this.G.hud.words(text); yield* this.wait(time); this.G.hud.words(''); yield* this.wait(C.wordGap); }
  watch(fn) { this.watchers.push(fn); return fn; }
  unwatch(fn) { this.watchers = this.watchers.filter((w) => w !== fn); }
  goal(text) { this.goalText = text; this.G.hud.goal(text); }
  countdown(seconds, late) { this.clock = seconds; this.late = late; }
  stopClock() { this.clock = null; this.late = null; this.G.hud.timer(null); }
  title(sub) { this.G.hud.card('Chapter ' + (this.i + 1), CHAPTERS[this.i].title, sub, C.cardTime + 1); }
  note(text, by) { this.G.hud.note(text, by); this.noteT = C.noteTime; }
  at(name) { return typeof name === 'string' ? this.marks[name] : name; }

  // Make sure a story character is standing where the story needs them. Somebody who is already close by walks there.
  stand(name, at, base = 'idle') {
    const { G } = this, c = G.npc.cast[name], m = this.at(at || name), d = Math.hypot(c.pos.x - m.x, c.pos.z - m.z); c.low = false;
    if (c.gone || c.dead || d > C.standWalk || (this.fresh && d > 0.6)) return G.npc.bring(name, m.x, m.z, m.yaw, base);
    if (d > 0.6) this.send(c, m, 1.4, base); else { c.actor.play(base); c.face = m.yaw; c.stop(); } return c;
  }

  // Somebody walks to a mark, turns the right way and takes up a pose.
  send(c, to, pace = 1.4, base = 'idle') { c.actor.play('idle'); if (!c.go(to.x, to.z, pace)) { c.path = [{ x: to.x, z: to.z }]; c.pi = 0; c.pace = pace; } c.onArrive = () => { c.onArrive = null; if (to.yaw !== undefined) c.face = to.yaw; c.actor.play(base); }; return c; }

  // Lucia walks to a spot by herself. back: she steps backwards and keeps facing the same way.
  *walkTo(x, z, pace = PLAYER.walk, back) {
    const P = this.G.player, A = P.auto = { x, z, pace, back, left: Math.hypot(x - P.pos.x, z - P.pos.z) }; let t = A.left / pace + 1.4; P.arms.hold = 0;
    while (A.left > 0.06 && t > 0 && P.auto === A) { yield; t -= this.dt; } P.auto = null; return A.left < 0.35;
  }

  // Lucia turns on the spot.
  *turnTo(yaw, rate = 5) { const a = this.G.player.actor; for (let t = 1.3; t > 0; t -= this.dt) { const d = wrap(yaw - a.yaw); if (Math.abs(d) < 0.02) break; a.yaw = wrap(a.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * this.dt)); yield; } }

  // Before a conversation Lucia steps up to a natural distance, or back from too close, on her own feet.
  *stepUp(npc, o = {}) {
    const { G } = this, P = G.player, dx = P.pos.x - npc.pos.x, dz = P.pos.z - npc.pos.z, d = Math.hypot(dx, dz) || 1, want = o.gap || C.talkGap; npc.stop(); npc.turnTo(P.pos.x, P.pos.z);
    if (Math.abs(d - want) > (o.gap ? 0.12 : C.talkSlack)) yield* this.walkTo(npc.pos.x + dx / d * want, npc.pos.z + dz / d * want, o.pace || PLAYER.walk, d < want);
    const yaw = Math.atan2(npc.pos.x - P.pos.x, npc.pos.z - P.pos.z); if (!P.aimPoint && Math.abs(wrap(yaw - P.actor.yaw)) > 0.4) yield* this.turnTo(yaw);
  }

  // --- places to be
  point(at, r = C.markerRadius, y) { const m = this.at(at); this.mark = { x: m.x, z: m.z, r, y: y === undefined && m.y > 30 ? m.y : y, of: m.isObject3D || m.pos ? m : null }; return this.mark; }
  follow(thing, r = 0) { this.mark = { x: thing.pos.x, z: thing.pos.z, r, thing }; return this.mark; }
  noMark() { this.mark = null; }

  *reach(at, o = {}) {                                 // walk or drive into a marked circle
    const { G } = this, P = G.player, m = this.at(at), r = o.r || C.markerRadius, car = o.car, text = this.goalText; let lost = false; this.point(m, r);
    for (;;) {
      if (car && P.car !== car) { if (!lost && !P.entering) { lost = true; this.goal(o.back || 'Get back in the car'); } this.follow(car); }
      else {
        if (lost) { lost = false; this.goal(text); } if (!this.mark || this.mark.thing) this.point(m, r);
        const d = Math.hypot(P.pos.x - m.x, P.pos.z - m.z); if (d < r + (car ? 1 : 0.25) && (!o.stop || Math.abs(P.speed) < C.stopSpeed) && (o.stop || !o.onFoot || !P.car) && !P.entering) break;
      }
      yield;
    }
    this.noMark();
  }

  *use(at, text, o = {}) {                             // stand close and press E
    const { G } = this, m = this.at(at), p = m.pos || m; if (!o.quiet) { if (m.pos) this.follow(m, o.r || C.markerRadius * 0.7); else this.point(m, o.r || C.markerRadius); }
    this.useAt = { at: p, text, r: o.range || PLAYER.useRange, ready: o.ready }; while (!this.used()) yield; this.useAt = null; this.noMark();
  }

  close() { const { G } = this, P = G.player, u = this.useAt; if (!u || P.car || P.dead || P.frozen || P.entering || G.camera.shot || G.state !== 'play' || (u.ready && !u.ready())) return false; return Math.hypot(P.pos.x - u.at.x, P.pos.z - u.at.z) < u.r; }
  used() { const I = this.G.input; if (!this.first || !I.hit('use') || !this.close()) return false; I.eat('use'); I.eat('next'); this.G.audio.play('soft', null, { gain: 0.25 }); return true; }

  *choose(a, b) {
    const { G } = this, I = G.input; yield* this.wait(C.choiceDelay); G.hud.choose([a, b]); I.clear(); let k = -1; while (k < 0) { yield; if (this.first) { if (I.hit('weapon1')) k = 0; else if (I.hit('weapon2')) k = 1; } } I.eat('weapon1'); I.eat('weapon2'); G.hud.choose(null); return k;
  }

  // --- speech
  actorOf(who) { const { G } = this; if (who === 'cal') return G.player.actor; const c = G.npc.cast[who]; if (c && !c.gone) return c.actor; return this.extras && this.extras[who] ? this.extras[who].actor : null; }

  begin_(who, text, skip, hold) {
    const { G } = this, voice = G.audio.voiceOf(who, text), typed = text.length / C.typeRate, full = voice ? voice.time : typed, actor = this.actorOf(who); if (this.line && this.line.actor) this.line.actor.talk = false;
    this.line = { who, text, t: 0, typed, full, end: Math.max(C.lineMin, voice ? full + C.voiceTail : Math.max(typed, text.length / C.readRate) + C.lineHold) + (hold || 0), skip, actor, voice, all: false };
    if (actor) { actor.talk = /[a-z]/i.test(text); actor.mouth = voice ? 0 : -1; } if (voice) G.audio.speak(this.line); else G.audio.quiet();
  }

  speak(dt, first) {
    const { G } = this, L = this.line, I = G.input; if (this.noteT > 0) { this.noteT -= dt; if (this.noteT <= 0) G.hud.note(null); }
    if (!L) { if (this.queue.length) { const q = this.queue[0]; if (q.wait > 0) { q.wait -= dt; return; } this.queue.shift(); if (q.sound) G.audio.play(q.sound, null, { gain: 0.8 }); if (q.text) this.begin_(q.who, q.text, false, q.hold); } return; }
    L.t += dt; if (L.skip && first && (I.hit('next') || I.mouseEdge[0])) { I.eat('next'); I.eat('use'); I.eat('jump'); I.mouseEdge[0] = false; if (L.t < L.typed && !L.all) L.all = true; else L.t = L.end; }
    G.hud.subtitle(L.who, L.text, L.all ? L.text.length : Math.floor(L.t * C.typeRate)); if (L.actor) { if (L.t >= L.full) L.actor.talk = false; else if (L.voice) L.actor.mouth = (+L.voice.mouth[Math.floor(L.t * 30)] || 0) / 9; }
    if (L.t >= L.end) { G.audio.quiet(); if (L.actor) L.actor.talk = false; this.line = null; if (!this.queue.length || this.queue[0].wait > 0 || L.skip) G.hud.subtitle(null); }
  }

  // One line of a staged conversation. The player can skip it.
  *say(who, text, hold) { this.begin_(who, text, true, hold); while (this.line) yield; }

  // Lines that play while the player keeps moving: [who, text], a number of seconds to wait, or the name of a sound.
  chat(lines) { let wait = 0, sound = null; for (const l of lines) { if (typeof l === 'number') wait += l; else if (typeof l === 'string') this.queue.push({ sound: l, wait }), wait = 0; else { this.queue.push({ who: l[0], text: l[1], hold: l[2], wait }); wait = 0; } } if (wait) this.queue.push({ wait }); return sound; }
  hush() { this.queue = []; this.G.audio.quiet(); if (this.line) { if (this.line.actor) this.line.actor.talk = false; this.line = null; } this.G.hud.subtitle(null); }
  get talking() { return !!this.line || this.queue.length > 0; }
  *heard() { while (this.talking) yield; }

  // A conversation in cuts. lines: [who, text, {hold, shot, act}] or a function to run between lines.
  *talk(npc, lines, o = {}) {
    const { G } = this, P = G.player, name = npc.name; this.hush(); P.frozen = true; P.actor.mask(false); const gun = P.arms.next && P.arms.next !== 'none' ? P.arms.next : P.arms.kind; if (gun && !o.armed) P.arms.select(null); G.npc.clearOut(npc.pos.x, npc.pos.z, C.sceneRoom); yield* this.stepUp(npc, o); this.faceOff(npc, o); if (o.me && P.actor.base !== o.me) { P.actor.play(o.me); P.actor.prevW = 0; } const cast = o.cast || {}; let last = null, other = npc; for (const k of Object.keys(cast)) if (cast[k] !== npc) { cast[k].stop(); cast[k].turnTo(P.pos.x, P.pos.z); cast[k].actor.lookAt = P.pos.clone().setY(P.pos.y + 1.6); }
    for (const l of lines) {
      if (typeof l === 'function') { const r = l(this); if (r && r.next) yield* r; last = null; continue; }
      const [who, text, x = {}] = l, sp = who === 'cal' ? P.actor : (cast[who] || npc).actor, li = who === 'cal' ? (cast[x.to] || other).actor : P.actor; if (who !== 'cal') other = cast[who] || npc;
      if (x.free) G.camera.free(x.free[0], x.free[1], x.fov, x.drift, x.key); else if (x.front) { if (last !== who + 'f') G.camera.front(sp, who === 'cal' ? 1 : -1, x.front); last = who + 'f'; } else if (last !== who) { G.camera.over(sp, li, who === 'cal'); last = who; }
      const me = sp === P.actor, set = me ? o.me : o.me && o.base;       // in a staged scene everybody keeps their pose while they speak
      if (!me || !o.still) sp.play(x.act || set || (text.length > 14 ? 'talk' : o.base && !me ? o.base : 'idle')); li.play(li === P.actor ? o.me || 'idle' : o.base || 'idle');
      yield* this.say(who, text, x.hold);
    }
    P.actor.play('idle'); npc.actor.play(o.end || o.base || 'idle'); P.actor.lookAt = null; npc.actor.lookAt = null; for (const k of Object.keys(cast)) { cast[k].actor.lookAt = null; cast[k].actor.play('idle'); } G.camera.release(); G.camera.yaw = P.actor.yaw; P.frozen = false; G.npc.keep = null; if (gun && !o.armed && !o.disarm) P.arms.select(gun);
  }

  // Two people looking at each other. Nobody is moved here: stepUp has already walked Lucia to where she should be.
  faceOff(npc, o = {}) {
    const { G } = this, P = G.player;
    P.vel.set(0, 0, 0); P.actor.vel.set(0, 0, 0); npc.stop(); npc.vel.set(0, 0, 0); npc.turnTo(P.pos.x, P.pos.z); npc.face += o.turn || 0; npc.actor.yaw = npc.face; P.actor.yaw = Math.atan2(npc.pos.x - P.pos.x, npc.pos.z - P.pos.z); P.actor.place(); npc.actor.place();
    npc.actor.lookAt = P.pos.clone().setY(P.pos.y + 1.6); P.actor.lookAt = npc.pos.clone().setY(npc.pos.y + (o.headY || 1.6));
  }

  // --- bottles on the wall behind the garage
  setBottles() { const { G } = this; G.shots.targets = []; this.glass.visible = true; let i = 0; for (const k of Object.keys(this.marks)) { if (!k.startsWith('target') || i >= C.bottles) continue; const m = this.marks[k], n = i++, t = { pos: new THREE.Vector3(m.x, m.y + C.bottleMid, m.z), r: C.bottleRadius, done: false, hit: (p, d) => { this.glass.setMatrixAt(n, HIDE); this.glass.instanceMatrix.needsUpdate = true; G.audio.play('bottle', t.pos, { gain: 1 }); G.fx.shatter(t.pos, d); } }; this.glass.setMatrixAt(n, M.makeRotationY(n * 1.7).setPosition(m.x, m.y, m.z)); G.shots.targets.push(t); } for (; i < C.bottles; i++) this.glass.setMatrixAt(i, HIDE); this.glass.instanceMatrix.needsUpdate = true; }
  clearBottles() { this.G.shots.targets = []; this.glass.visible = false; }
  get bottlesLeft() { return this.G.shots.targets.filter((t) => !t.done).length; }

  // --- fights
  *fight(list, o = {}) {                               // wait until everyone in a group is down. more: how many are still on their way
    const { G } = this; let left = -1; G.player.actor.mask(true); while (true) { const n = list.filter((t) => !t.dead && !t.gone && !t.passive).length + (o.more ? o.more() : 0); if (n !== left) { left = n; if (o.goal) this.goal(o.goal(n)); } if (!n) break; yield; }
  }

  // ---------------------------------------------------------------- once a frame: prompts, markers, bars
  update(dt) {
    const { G } = this, P = G.player, h = G.hud; let text = '';
    if (G.state === 'play' && !P.dead && !P.frozen && !P.entering && !G.camera.shot) {
      if (this.useAt && this.close()) text = 'E ' + this.useAt.text;
      else if (!P.car) { const c = G.cars.nearest(P.pos, PLAYER.carRange); if (c) text = 'F ' + (c.driver === 'ai' ? 'Take this car' : 'Get in'); }
    }
    h.prompt(text); h.timer(this.clock); if (this.bossOf) { const b = this.bossOf(); if (b) h.boss(b[0], b[1]); else { this.bossOf = null; h.boss(null); } }
    const k = this.mark, show = k && !G.camera.shot && G.state === 'play'; this.ring.visible = !!(show && k.r > 0);
    if (!k) return; if (k.thing) { k.x = k.thing.pos.x; k.z = k.thing.pos.z; }
    if (!show) return; const y = k.y === undefined ? heightAt(k.x, k.z) : k.y, beat = 0.82 + 0.18 * Math.sin(G.time * 3.4), c = this.ringMat.uniforms.uColor.value; k.top = y + (k.thing && k.thing.dims ? k.thing.dims.hgt + 0.8 : 2.35);
    if (k.r > 0) { this.ring.position.set(k.x, y + 0.02, k.z); this.ring.scale.set(k.r, C.ringHeight * (k.r > 3 ? 1.7 : 1), k.r); this.ringMat.uniforms.uPower.value = beat * (0.75 + 0.35 * (1 - G.sky.night)); G.fx.flat(k.x, y + 0.03, k.z, k.r * 2.5, c.r * 0.26 * beat, c.g * 0.26 * beat, c.b * 0.26 * beat); }
  }
}
