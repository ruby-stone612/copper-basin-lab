// Everything drawn over the picture: bars, map, crosshair, subtitles, prompts, mission cards and the menu screens.
import * as THREE from 'three';
import { BLOCK, CAMERA, GUNS, HUD as H, LOOK, PLAYER, SPEAKERS } from './config.js';
import { onOuterCorner } from './physics.js';

const way = new THREE.Vector3(), $ = (s, root = document) => root.querySelector(s), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const CONTROLS = [['W A S D', 'Walk, drive'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['C', 'Walk slowly'], ['Space', 'Jump, handbrake'], ['F', 'Get in or out of a car'], ['E', 'Talk, take, use'], ['1 2 3', 'Pistol, SMG, shotgun'], ['H', 'Put the gun away'], ['Right mouse', 'Aim'], ['Left mouse', 'Fire'], ['R', 'Reload'], ['G', 'Horn, searchlight'], ['Q', 'Radio'], ['Space, C', 'Helicopter up, down'], ['M', 'Map zoom'], ['V', 'Movie mode'], ['F3', 'Frame statistics'], ['P or Esc', 'Pause']];

export class Hud {
  constructor(G) {
    this.G = G; this.root = $('#hud'); this.last = {}; this.toasts = []; this.hurts = []; this.hitT = 0; this.zoom = 0; this.statsOn = false; this.movie = false; this.say = null; this.cardT = 0; this.wordT = 0; this.mapT = 0;
    this.e = {}; for (const k of ['bars', 'hurt', 'cross', 'hit', 'way', 'goal', 'clock', 'toasts', 'timer', 'boss', 'map', 'gun', 'speed', 'prompt', 'note', 'subs', 'choice', 'card', 'words', 'screen', 'stats']) this.e[k] = $('#' + k);
    this.hp = $('.hp i'); this.st = $('.st i'); this.vit = $('#vitals');
  }

  // Set a property only when it changed, so the page is not laid out again every frame.
  set(key, value, fn) { if (this.last[key] === value) return; this.last[key] = value; fn(value); }

  build() {                                            // the map is painted once from the real colliders and then only turned
    const S = H.mapPixels, n = BLOCK.half * 2 * S, c = this.plan = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n; const at = (v) => (v + BLOCK.half) * S, box = (x0, z0, x1, z1, f) => { g.fillStyle = f; g.fillRect(at(x0), at(z0), (x1 - x0) * S, (z1 - z0) * S); };
    const walk = '#3a4048', road = '#1b1f25'; box(-60, -60, 60, 60, walk); box(-48, -48, 48, 48, road);
    for (let x = 38; x < 48; x += 0.5) for (let z = 38; z < 48; z += 0.5) if (onOuterCorner(x, z)) for (const a of [1, -1]) for (const b of [1, -1]) box(a > 0 ? x : -x - 0.5, b > 0 ? z : -z - 0.5, a > 0 ? x + 0.5 : -x, b > 0 ? z + 0.5 : -z, walk);
    g.fillStyle = walk; g.beginPath(); g.roundRect(at(-36), at(-36), 72 * S, 72 * S, 5 * S); g.fill(); box(-4, -37, 4, 37, road); box(-6, -60, 6, -48, road); box(-6, 48, 6, 60, road);
    for (const x of BLOCK.crossings) for (const z of [-42, 42]) for (let k = -5; k <= 5; k += 2) box(x - 1.4, z + k - 0.45, x + 1.4, z + k + 0.45, '#59606a');
    for (const b of this.G.world.mapBoxes) { box(b.x0, b.z0, b.x1, b.z1, '#8a8f98'); g.strokeStyle = '#c9ccd2'; g.lineWidth = 1.5; g.strokeRect(at(b.x0), at(b.z0), (b.x1 - b.x0) * S, (b.z1 - b.z0) * S); }
    const m = this.e.map, d = Math.min(2, devicePixelRatio || 1); m.width = m.height = Math.round(H.mapSize * d); this.ctx = m.getContext('2d');
  }

  reset() { for (const t of this.toasts) t.e.remove(); this.toasts = []; for (const h of this.hurts) h.e.remove(); this.hurts = []; this.goal(''); this.prompt(''); this.subtitle(null); this.note(null); this.choose(null); this.timer(null); this.boss(null); this.words(''); this.e.card.className = ''; this.cardT = 0; this.zoom = 0; }

  // ---------------------------------------------------------------- pieces other systems call
  toast(text, time = H.toastTime) { if (!text) return; const e = el('p', '', text); this.e.toasts.append(e); this.toasts.push({ e, t: time }); if (this.toasts.length > 4) this.toasts.shift().e.remove(); }
  hitMarker(kill, head) { this.hitT = GUNS.hitMarker * (kill ? 1.6 : 1); this.e.hit.className = (kill ? 'kill' : '') + (head ? ' head' : ''); }
  damageFrom(yaw) { const e = el('i'); this.e.hurt.append(e); this.hurts.push({ e, yaw, t: H.damageTime }); if (this.hurts.length > 6) this.hurts.shift().e.remove(); }
  goal(text, label = 'Objective') { this.set('goal', label + '|' + text, () => { this.e.goal.className = text ? 'on' : ''; if (text) { $('small', this.e.goal).textContent = label; $('p', this.e.goal).textContent = text; } }); }
  prompt(text) { this.set('prompt', text, () => { const p = this.e.prompt; p.className = text ? 'on' : ''; if (!text) return; const [k, ...rest] = text.split(' '); p.replaceChildren(el('kbd', '', k), document.createTextNode(rest.join(' '))); }); }
  timer(s) { this.set('timer', s === null || s === undefined ? '' : Math.floor(Math.max(0, s) / 60) + ':' + String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0'), (v) => { this.e.timer.textContent = v; this.e.timer.className = v && s < 10 ? 'late' : ''; }); }
  boss(label, k) { this.set('bossName', label || '', (v) => { this.e.boss.className = v ? 'on' : ''; $('small', this.e.boss).textContent = v; }); if (label) this.set('bossBar', Math.round(k * 200), (v) => { $('i', this.e.boss).style.width = Math.max(0, v / 2) + '%'; }); }
  note(text, by) { this.e.note.className = text ? 'on' : ''; if (text) this.e.note.replaceChildren(el('p', '', text), el('b', '', by || '')); }
  subtitle(who, text, shown) {
    this.set('subWho', who || '', (v) => { const s = SPEAKERS[v]; this.e.subs.className = v ? 'on' + (s && s.style ? ' ' + s.style : '') : ''; $('b', this.e.subs).textContent = s ? s.name : ''; $('b', this.e.subs).style.color = s ? s.color : ''; });
    this.set('subText', who ? text.slice(0, shown) + '|' + text : '', () => { const sp = $('span', this.e.subs); if (!who) { sp.textContent = ''; return; } const rest = el('i', '', text.slice(shown)); sp.replaceChildren(document.createTextNode(text.slice(0, shown)), rest); });   // the hidden rest keeps the line from jumping as it types
  }
  choose(list) { const c = this.e.choice; c.className = list ? 'on' : ''; if (list) c.replaceChildren(...list.map((t, i) => { const p = el('p'); p.append(el('kbd', '', String(i + 1)), document.createTextNode(t)); return p; })); }
  card(small, big, sub, time) { const c = this.e.card; $('small', c).textContent = small; $('h2', c).textContent = big; $('p', c).textContent = sub || ''; c.className = 'on'; this.cardT = time; }
  words(text) { this.set('words', text, () => { this.e.words.className = text ? 'on' : ''; if (text) this.e.words.textContent = text; }); }
  zoomMap() { this.zoom = (this.zoom + 1) % H.mapRadii.length; }
  toggleStats() { this.statsOn = !this.statsOn; this.e.stats.hidden = !this.statsOn; }
  // Movie mode: black bars, nothing on screen but subtitles and chapter cards, more grain (see main.js draw).
  toggleMovie() { this.movie = !this.movie; this.root.classList.toggle('movie', this.movie); }
  hint(text) { const h = $('.hint', this.e.screen); if (h) h.textContent = text; }

  // ---------------------------------------------------------------- full screens
  progress(k, text) { const b = $('.load i', this.e.screen); if (b) { b.style.width = Math.round(k * 100) + '%'; $('.hint', this.e.screen).textContent = text; } }

  screen(name, data) {
    const s = this.e.screen, G = this.G; s.className = name || 'off'; s.replaceChildren(); this.root.className = !name || name === 'pause' ? '' : 'off'; this.root.classList.toggle('movie', this.movie); delete this.last.quiet; if (!name) return;      // keep movie mode, and quiet again on the next update
    const box = el('div', 'inner'), button = (text, fn, cls) => { const b = el('button', cls, text); b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; }, table = () => { const t = el('dl'); for (const [k, v] of CONTROLS) { t.append(el('dt', '', k), el('dd', '', v)); } return t; };
    const chapters = () => { const d = el('div', 'chapters'); d.append(el('small', '', 'Chapters')); G.missions.list().forEach((m, i) => d.append(button((i + 1) + '. ' + m, () => G.ask({ chapter: i }), 'plain'))); return d; };
    if (name === 'loading') { const l = el('div', 'load'); l.append(el('i')); box.append(el('h1', '', 'Ninth Block'), l, el('p', 'hint', 'Loading')); }
    if (name === 'title') { const left = el('div', 'left'); left.append(el('h1', '', 'Ninth Block'), el('p', 'tag', 'Six years inside. One day late for the funeral.'), button('Start', () => G.ask(null)), el('p', 'hint', 'The game captures the mouse. Esc gives it back.'), chapters()); box.append(left, table()); }
    if (name === 'pause') {
      const left = el('div', 'left'), range = (label, min, max, step, value, fn) => { const l = el('label', '', label), i = el('input'); Object.assign(i, { type: 'range', min, max, step, value }); i.addEventListener('input', () => fn(+i.value)); l.append(i); return l; }, tick = (label, on, fn) => { const l = el('label', '', label), i = el('input'); i.type = 'checkbox'; i.checked = on; i.addEventListener('change', () => fn(i.checked)); l.append(i); return l; };
      left.append(el('h1', '', 'Paused'), el('p', 'hint', data || ''), button('Resume', () => G.ask(null))); if (G.missions.active) left.append(button('Restart this part', () => G.ask({ retry: true }), 'plain')); left.append(button('Restart the game', () => G.ask({ chapter: 0 }), 'plain'));
      left.append(range('Mouse speed', 0.3, 3, 0.05, LOOK.sensitivity / LOOK.base, (v) => { LOOK.sensitivity = LOOK.base * v; }), range('Volume', 0, 1, 0.02, G.audio.volume, (v) => G.audio.setVolume(v)), range('Music', 0, 1, 0.02, G.audio.musicVolume, (v) => G.audio.setMusic(v)), tick('Invert vertical look', LOOK.invertY, (v) => { LOOK.invertY = v; }), tick('Wet street reflections', G.post.reflections, (v) => { G.post.reflections = v; }), chapters()); box.append(left, table());
    }
    if (name === 'failed') box.append(el('h1', '', data.title), el('p', 'tag', data.reason), el('p', 'hint', 'Press Enter or click to try again'));
    if (name === 'ending') { const S = G.stats, acc = S.shots ? Math.round(100 * Math.min(1, S.hits / S.shots)) : 0, m = Math.floor(S.time / 60); box.append(el('h1', '', 'Ninth Block'), el('p', 'tag', G.missions.epilogue || ''), el('p', 'credits', 'For everyone who washes a car for somebody who is coming back.'), el('p', 'numbers', 'Time ' + m + ' min   Shots ' + S.shots + '   Accuracy ' + acc + '%   Headshots ' + S.heads + '   Bystanders hurt ' + S.civilians + '   Times you fell ' + S.deaths), el('p', 'hint', 'Press Enter or click to stay on the block')); }
    if (name === 'error') box.append(el('h1', '', 'Something went wrong'), el('p', 'tag', data));
    s.append(box);
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    const { G } = this, P = G.player, C = G.camera; if (!P || !C) return; const shot = !!C.shot, play = G.state === 'play' || G.state === 'failed';
    this.set('bars', Math.round((this.movie ? 1 : C.bars) * 200), (v) => { const h = (v / 200 * CAMERA.letterbox * 100).toFixed(2) + 'vh'; for (const b of this.e.bars.children) b.style.height = h; });
    this.set('quiet', this.movie || shot || !play, (v) => { this.root.classList.toggle('quiet', v); });
    this.set('hp', Math.ceil(P.hp / PLAYER.hp * 100), (v) => { this.hp.style.width = v + '%'; this.vit.classList.toggle('low', v < 30); });
    this.set('st', Math.round(P.stamina / PLAYER.stamina * 100), (v) => { this.st.style.width = v + '%'; }); this.set('tired', P.tired, (v) => this.vit.classList.toggle('tired', v));

    const gun = P.arms.next && P.arms.next !== 'none' ? P.arms.next : P.arms.kind, own = gun && P.arms.own[gun];
    this.set('gun', gun ? gun + own.mag + '/' + own.spare + (P.arms.reloading >= 0) : '', (v) => { this.e.gun.className = v ? 'on' : ''; if (!v) return; $('small', this.e.gun).textContent = P.arms.reloading >= 0 ? 'Reloading' : GUNS[gun].name; $('b', this.e.gun).textContent = own.mag; $('span', this.e.gun).textContent = own.spare; this.e.gun.classList.toggle('empty', own.mag <= GUNS[gun].mag * 0.2); });
    this.set('speed', P.car ? Math.round(Math.abs(P.car.speed) * 3.6) : -1, (v) => { this.e.speed.className = v >= 0 ? 'on' : ''; if (v >= 0) $('b', this.e.speed).textContent = v; });
    this.set('clock', G.sky.clock().slice(0, 4) + '0  ' + G.sky.weather, (v) => { this.e.clock.textContent = v; });

    // crosshair: the gap is the real cone the next bullet can land in
    const show = play && !shot && P.arms.kind && !P.dead && G.state === 'play'; this.set('cross', show ? 1 : 0, (v) => { this.e.cross.className = v ? 'on' : ''; });
    if (show) { const px = Math.tan(P.arms.spreadNow() * Math.PI / 180) / Math.tan(C.fov * Math.PI / 360) * innerHeight / 2; this.set('gap', Math.round(Math.max(3, px)), (v) => { this.e.cross.style.setProperty('--gap', v + 'px'); }); this.set('over', !!(P.over && P.over.what === 'body' && P.over.body.team === 'gang' && !P.over.body.dead), (v) => this.e.cross.classList.toggle('foe', v)); }
    // goal marker: over the goal while it is in view, otherwise at the edge of the screen on that side
    const k = G.missions.mark, far = k && k.top !== undefined && G.state === 'play' && !shot ? Math.hypot(k.x - P.pos.x, k.z - P.pos.z) : 0, on = far > H.wayFrom; this.set('way', on, (v) => { this.e.way.className = v ? 'on' : ''; });
    if (on) {
      way.set(k.x, k.top, k.z).applyMatrix4(C.cam.matrixWorldInverse); const t = Math.tan(C.cam.fov * Math.PI / 360), [x0, x1, y0, y1] = H.wayBox; let x = way.x / t / C.cam.aspect, y = way.y / t; if (way.z < -0.2) { x /= -way.z; y /= -way.z; } else { x *= 99; y = -99 * way.z - 9; }
      const m = Math.max(1, x / (x < 0 ? x0 : x1), y / (y < 0 ? y0 : y1)); x /= m; y /= m;
      this.set('wayAt', Math.round((x + 1) * innerWidth / 2) + 'px,' + Math.round((1 - y) * innerHeight / 2) + 'px', (v) => { this.e.way.style.transform = 'translate(' + v + ')'; }); this.set('wayFar', Math.round(far) + ' m', (v) => { $('span', this.e.way).textContent = v; });
    }
    if (this.hitT > 0) { this.hitT -= dt; this.e.hit.style.opacity = Math.max(0, Math.min(1, this.hitT / 0.12)); this.e.hit.style.transform = 'translate(-50%,-50%) scale(' + (1 + this.hitT * 1.6).toFixed(3) + ')'; if (this.hitT <= 0) this.e.hit.style.opacity = 0; }
    for (const h of this.hurts) { h.t -= dt; h.e.style.opacity = Math.max(0, h.t / H.damageTime); h.e.style.transform = 'rotate(' + ((C.yaw - h.yaw) * 180 / Math.PI).toFixed(1) + 'deg)'; if (h.t <= 0) h.e.remove(); } this.hurts = this.hurts.filter((h) => h.t > 0);
    for (const t of this.toasts) { t.t -= dt; if (t.t < 0.4) t.e.className = 'out'; if (t.t <= 0) t.e.remove(); } this.toasts = this.toasts.filter((t) => t.t > 0);
    if (this.cardT > 0) { this.cardT -= dt; if (this.cardT <= 0) this.e.card.className = ''; }
    if (play && !shot) { this.mapT -= dt; if (this.mapT <= 0) { this.mapT = H.mapRate; this.drawMap(); } }
    if (this.statsOn) this.drawStats();
  }

  drawMap() {
    const { G, ctx: g } = this, W = this.e.map.width, R = H.mapRadii[this.zoom], k = W / 2 / R, y = G.camera.yaw, c = Math.cos(y), s = Math.sin(y), px = G.player.pos.x, pz = G.player.pos.z, B = BLOCK.half, d = W / H.mapSize;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#12151a'; g.fillRect(0, 0, W, W);
    g.setTransform(-c * k, -s * k, s * k, -c * k, W / 2 - (-c * px + s * pz) * k, W / 2 - (-s * px - c * pz) * k); g.imageSmoothingEnabled = true; const F = G.city.meta.grid; g.drawImage(G.cityMap, F[0], -(F[1] + F[3] * F[4]), F[2] * F[4], F[3] * F[4]); g.drawImage(this.plan, -B, -B, B * 2, B * 2);
    const car = (o, f) => { g.save(); g.translate(o.pos.x, o.pos.z); g.rotate(-o.yaw); g.fillStyle = f; g.fillRect(-1, -2.2, 2, 4.4); g.restore(); };
    for (const o of G.cars.list) { if (o === G.player.car || o.wreck) continue; car(o, o.isTarget ? '#ff5a45' : o === G.cars.hero ? '#4fd6c8' : '#9aa1ab'); }
    g.setTransform(1, 0, 0, 1, 0, 0); const to = (x, z) => { const a = x - px, b = z - pz; return [W / 2 + (-c * a + s * b) * k, W / 2 + (-s * a - c * b) * k]; }, edge = (p, m) => { const x = p[0] - W / 2, z = p[1] - W / 2, l = Math.max(Math.abs(x), Math.abs(z)), f = W / 2 - m * d; return l > f ? [W / 2 + x * f / l, W / 2 + z * f / l] : p; };
    const dot = (p, r, f) => { g.beginPath(); g.arc(p[0], p[1], r * d, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = d; g.strokeStyle = '#0b0d10'; g.stroke(); };
    for (const o of G.pickups.items) if (o.on && !o.story) dot(to(o.pos.x, o.pos.z), 2.4, o.kind === 'medkit' ? '#7be08a' : '#d9c37a');
    for (const t of G.npc.thugs) if (!t.gone && !t.dead && (t.state === 'fight' || t.pos.distanceTo(G.player.pos) < H.senseRange)) dot(edge(to(t.pos.x, t.pos.z), 6), 3.6, '#ff5a45');
    for (const n of Object.keys(G.npc.cast)) { const p = G.npc.cast[n]; if (!p.gone) dot(to(p.pos.x, p.pos.z), 3.4, '#79b8ff'); }
    const at = G.missions.markAt; if (at) { const p = edge(to(at.x, at.z), 9), r = 6 * d; g.beginPath(); g.moveTo(p[0], p[1] - r); g.lineTo(p[0] + r, p[1]); g.lineTo(p[0], p[1] + r); g.lineTo(p[0] - r, p[1]); g.closePath(); g.fillStyle = '#ffc64a'; g.fill(); g.lineWidth = 1.5 * d; g.strokeStyle = '#0b0d10'; g.stroke(); }
    g.save(); g.translate(W / 2, W / 2); g.rotate(y - (G.player.car ? G.player.car.yaw : G.player.actor.yaw)); g.beginPath(); g.moveTo(0, -7 * d); g.lineTo(5 * d, 6 * d); g.lineTo(0, 3 * d); g.lineTo(-5 * d, 6 * d); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.2 * d; g.strokeStyle = '#0b0d10'; g.stroke(); g.restore();
    const n = edge(to(px, pz - 500), 9); g.font = '700 ' + 11 * d + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8e6e1'; g.fillText('N', n[0], n[1]);
  }

  drawStats() {
    const { G } = this, k = G.cost || {}, ms = G.load.ms;
    this.e.stats.textContent = Math.round(1000 / Math.max(1, ms)) + ' fps  ' + ms.toFixed(1) + ' ms  resolution ' + Math.round(G.scale * 100) + '%\nscene    ' + k.tris + ' triangles  ' + k.calls + ' draws\nshadows  ' + k.shadowTris + ' triangles  ' + k.shadowCalls + ' draws\nall      ' + k.allCalls + ' draws including picture effects\nsprites  ' + G.fx.used + '   people ' + G.people.length + '   cars ' + G.cars.list.length + '\nposition ' + G.player.pos.x.toFixed(1) + ', ' + G.player.pos.z.toFixed(1) + '   ' + G.missions.where();
  }
}
