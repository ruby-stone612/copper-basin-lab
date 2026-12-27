// The story of NINTH BLOCK: who says what, where they stand, and what has to happen before the next thing can.
import * as THREE from 'three';
import { CARS, MISSION as C, ROOM } from './config.js';
import { routePath } from './fleet.js';
import { heightAt } from './physics.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ================================================================ behind the title screen
export function* attract(m) {
  const { G } = m, P = G.player, body = P.actor.group; P.frozen = true; G.sky.running = false; G.sky.free = false; G.sky.setHour(18.05, true); G.sky.set('clear', true); m.stand('mags'); m.stand('vin', 'vin', 'phone');
  const shots = [       // where she is (last number: 1 when she is in the picture), and the camera: from, to, angle, drift
    [[-6.12, 22.05, 0.42, 1], V(-4.4, 1.5, 24.2), V(-9.4, 1.72, 19.6), 38, V(0.05, 0, -0.03)], [[-70, -139, 0, 0], V(-88, 5, -176), V(-60, 14, -140), 48, V(0.9, 0.1, 0.3)],
    [[-3, 20, 0, 0], V(6.5, 2.1, 38), V(0, 7, 0), 42, V(-0.35, 0.05, -0.5)], [[1, -214, 0, 0], V(4, 3, -196), V(-2, 12, -262), 50, V(-0.1, 0.05, -0.7)],
    [[-3.2, 12, 0, 0], V(-3.2, 1.3, 15.5), V(-17, 2.6, 8), 38, V(-0.25, 0, -0.1)], [[-60, -139, 0, 0], V(-52, 3.2, -133), V(-140, 14, -143), 44, V(-0.5, 0.04, 0.02)],
    [[-13, -318, 0, 0], V(-19.5, 1.5, -341.5), V(-6, 2.7, -330), 44, V(0.12, 0.02, -0.14)], [[18, 10, 0, 0], V(70, 62, 70), V(4, 6, -120), 46, V(-1.6, -0.3, -1.2)],
  ];
  for (let i = 0; ; i = (i + 1) % shots.length) { const [[x, z, yaw, own], from, to, fov, drift] = shots[i]; P.teleport({ x, z, yaw }); body.visible = !!own; G.camera.free(from, to, fov, drift); yield* m.fade(1); yield* m.wait(9); yield* m.fade(0); body.visible = true; }
}

// ================================================================ chapter 1
const heroWatch = (m) => { const { G } = m, hero = G.cars.hero; m.watch(() => { if (hero.wreck) m.fail('The car was all that was left of him.'); }); };

// The bus that brings her home: it stands at the kerb, and drives on once she is out.
const BUS = { x: -5.2, z: 38.2, yaw: -Math.PI / 2 }, KERB = { x: -9.8, z: 36.55, yaw: Math.PI };
const busAway = (m, bus) => { const { G } = m, path = G.cars.paths.inner; bus.ai = { path, i: nearest(path, bus.pos.x - 6, 40.1), cruise: 7.5, corner: 4.2, wait: 0, hold: -1, lane: 'inner', chase: false }; G.audio.play('horn', bus.pos, { gain: 0.25, rate: 0.7 }); let t = 9; const w = m.watch((dt) => { t -= dt; if (t < 0 && !eyeOn(m, bus.pos)) { m.unwatch(w); G.cars.store(bus); } }); };

// Eli's room: things to look at, and what she says about them.
const GARAGE = { x: ROOM.door[0], z: ROOM.door[1] };
const THINGS = {
  guitar: ['Play the guitar', 'He never learned a second song.'], console: ['Look at the game', 'Still paused. He was winning.'], posters: ['Look at the posters', 'My posters. He never took one down.'],
  wardrobe: ['Open the wardrobe', 'My clothes. All of them. Washed and folded.'], desk: ['Look at the photo', 'Eli, the car, and me.'],
};
const things = (m) => { const { G } = m, R = G.room; return Object.keys(ROOM.spots).filter((k) => THINGS[k] || k === 'door' || (k === 'bed' && m.nextUp >= CHAPTERS.length && !m.active)).map((k) => ({ k, at: R.spot(ROOM.spots[k]), r: k === 'desk' ? 1.45 : 1.25, get text() { return k === 'door' ? 'Go out' : k === 'bed' ? 'Sleep until ' + (G.sky.night < 0.5 ? 'night' : 'morning') : k === 'desk' && !R.taken ? 'Take the keys' : k === 'wardrobe' && !m.active && m.nextUp >= CHAPTERS.length ? (G.player.actor.masked ? 'Take the bandana off' : 'Put the bandana on') : THINGS[k][0]; }, say() { if (k === 'door') { m.chat([['cal', 'Not without the keys.']]); return; } if (k === 'guitar') G.audio.play('strum', R.point(-2.6, 2.2, 0.8), { gain: 0.9 }); if (k === 'console') G.audio.play('beep', R.point(-0.7, 2.1, 0.8), { gain: 0.4, rate: 0.5 }); m.chat([k === 'guitar' ? 1.3 : 0.1, ['cal', THINGS[k][1]]]); } })); };
// Through the door: the picture goes dark for a moment, and you are on the other side.
function* door(m, on, wait) { const { G } = m, P = G.player; P.frozen = true; P.vel.set(0, 0, 0); P.arms.select(null); if (on) G.audio.play('unlock', P.pos, { gain: 0.7 }); G.audio.play('room_door', P.pos, { gain: 0.7, delay: on ? 0.55 : 0 }); yield* m.fade(0); G.room.go(on); yield* m.wait(0.2); if (wait) return; m.fadeTo = 1; P.frozen = false; }
// Look around until something that matters is used. Returns its name.
function* around(m, ends) {
  const { G } = m, P = G.player, list = things(m);
  for (;;) {
    let best = null, bd = 9; for (const s of list) { const d = far(P, s.at); if (d < s.r && d < bd) { bd = d; best = s; } } m.useAt = best && !m.talking ? { at: best.at, text: best.text, r: 1.7 } : null;
    if (m.useAt && m.used()) { m.useAt = null; if (ends.includes(best.k) && !(best.k === 'desk' && G.room.taken)) return best.k; best.say(); } yield;
  }
}

const ch1 = {
  title: 'Welcome Home',
  stages: [
    {
      at: 'spawn', hour: 17.1, weather: 'clear', kit: { pistol: null, smg: null, shotgun: null },
      *run(m, again) {
        const { G } = m, P = G.player, mags = m.stand('mags'); m.stand('vin', 'vin', 'phone'); G.cars.hero.locked = true;
        if (!again) {
          // the bus sets her down, a plane goes over the roofs
          const bus = G.cars.fetch('citybus', BUS, 1); bus.driver = 'ai'; bus.locked = true; P.teleport(KERB); P.frozen = true; G.fade = 0; m.fadeTo = 0; shot(m, [-15.4, 1.35, 32.9], [-8.6, 1.55, 36.8], 44, [0.1, 0.01, 0.02]); yield* m.wait(0.8); yield* m.words('Six years inside.', 2.3); G.air.pass('home'); yield* m.words('One day late for the funeral.', 2.6);
          G.audio.setMood('sad'); m.fadeTo = 1; yield* m.wait(0.5); G.audio.play('room_door', bus.pos, { gain: 0.5, rate: 1.2 }); yield* m.walkTo(-10.2, 34.3, 1.25); busAway(m, bus); yield* m.wait(0.9);
          P.actor.lookAt = G.air.over.position; P.actor.yaw = 2.6; shot(m, [-8.7, 0.85, 30.6], [-10.0, 2.5, 36.4], 46, [0, 0.02, 0.05]); yield* m.wait(2.5);
          shot(m, [-8.6, 1.35, 37.2], [-7.2, 7.4, 6], 50, [0.03, 0.06, -0.08]); m.title('Thursday, 17:06'); yield* m.wait(4.4); P.actor.lookAt = null; P.teleport(m.marks.spawn); P.frozen = true;
          G.camera.front(P.actor, 1, 2.1); yield* m.wait(0.5); yield* m.say('cal', 'Nothing moved. Six years, and nothing moved.'); yield* m.wait(0.3);
          G.camera.free(V(-14.6, 1.5, 12.6), V(-17, 2.5, 8), 44, V(-0.16, 0.03, -0.12)); yield* m.wait(0.9); yield* m.say('cal', 'Except you, Eli.', 1.1);
          G.camera.release(); G.camera.yaw = P.actor.yaw; P.frozen = false;
        }
        m.goal('Find Mags at the diner'); G.hud.toast('W A S D to walk, mouse to look, Shift to sprint');
        yield* m.use(mags, 'Talk to Mags', { r: 1.1 });
        m.goal(''); G.audio.setMood('sad');
        yield* m.talk(mags, [
          ['mags', 'Look what the bus dragged in.'], ['cal', 'Hey, Mags.'],
          ['mags', 'Six years I set out a plate for you. Yesterday I had to set one out for him.'], ['cal', 'I asked them for one day early. One day. They said no.'],
          ['mags', 'I know. I stood in your spot, baby. I stood there and I was you.', { front: 1.6 }], ['cal', 'They told me it was a robbery.'],
          ['mags', 'That boy never owned a thing worth stealing. Except your car.'], ['mags', "Washed it every Sunday. Six years of Sundays. 'Lucia's going to want it clean.'", { front: 1.5 }],
          ['cal', '...Where is it?', { hold: 0.4 }], ['mags', 'Across the street, by the garage. The keys are up in his room. Here, take mine for the door.'], ['mags', "I haven't touched a thing up there. It's how he left it.", { front: 1.6 }],
          ['mags', 'And go see Vin. He paid for the flowers. Paid for everything. Cried louder than I did.'], ['cal', "Vin doesn't cry."], ['mags', "No. He doesn't, does he.", { front: 1.5, hold: 0.8 }],
        ]);
        G.hud.toast("The key to Eli's room"); G.audio.play('pickup', null, { gain: 0.5 });
      },
    },
    {
      at: { x: -15.6, z: 17.4, yaw: Math.PI / 2 }, hour: 17.25, weather: 'clear',
      *run(m, again) {
        const { G } = m, P = G.player, R = G.room, at = (x, y, z) => R.point(x, y, z).toArray(); m.stand('mags'); m.stand('vin', 'vin', 'phone'); G.cars.hero.locked = true; G.audio.setMood('sad');
        m.goal("Go up to Eli's room, over the garage"); yield* m.use(GARAGE, "Go up to Eli's room", { r: 0.9, range: 1.8 }); m.goal(''); m.hush(); yield* door(m, true, true);
        const to = R.spot([-1.35, -0.95]); shot(m, at(2.35, -2.15, 1.72), at(-1.3, 0.9, 0.95), 52, [-0.05, 0, -0.03]); m.fadeTo = 1; if (!again) { yield* m.wait(0.5); yield* m.walkTo(to.x, to.z, 1.1); yield* m.wait(0.7); yield* m.say('cal', 'Motor oil and cold pizza. It still smells like him.', 0.6); } letGo(m);
        m.goal('Take the car keys from his desk'); m.point(R.spot([-1.95, 0.1]), 0.5); yield* around(m, ['desk']); m.noMark(); m.goal(''); m.hush(); hold(m);
        // his desk: the photo, her bandana, the keys
        const by = R.spot([-1.45, 0.42]); shot(m, at(-1.93, -0.05, 1.27), at(-2.75, -0.14, 0.87), 37, [-0.012, -0.004, 0]); yield* m.walkTo(by.x, by.z, 1.2); yield* m.turnTo(-Math.PI / 2 - 0.4); yield* m.wait(0.5); yield* m.say('cal', 'Eli, the car, and me.', 0.6);
        shot(m, at(-2.12, 0.16, 1.16), at(-2.6, -0.1, 0.79), 34, [-0.008, -0.004, 0.004]); yield* m.wait(0.3); yield* m.say('cal', 'My red one. He kept it.', 0.4); yield* m.say('cal', 'And the keys. Right where I left them.', 0.5);
        G.camera.front(P.actor, -1, 1.35); yield* m.wait(0.5); R.taken = true; G.audio.play('pickup', null, { gain: 0.6 }); G.hud.toast("The car keys, and your old bandana"); yield* m.wait(1.4); letGo(m);
        m.goal('Go down to the car'); m.point(R.spot(ROOM.spots.door), 0.5); yield* around(m, ['door']); m.noMark(); m.hush(); yield* door(m, false);
      },
    },
    {
      at: { x: ROOM.outside[0], z: ROOM.outside[1], yaw: ROOM.outside[2] }, hour: 17.35, weather: 'clear',
      *run(m) {
        const { G } = m, P = G.player, hero = G.cars.hero; m.stand('mags'); m.stand('vin', 'vin', 'phone'); hero.locked = false; heroWatch(m); G.audio.setMood('calm');
        m.goal('Get into the coupe by the garage'); m.follow(hero); yield* m.until(() => P.car === hero); m.noMark();
        m.note('Full tank. Always.', 'E'); m.chat([1.2, ['cal', 'He left the seat where I had it.']]);
        G.hud.toast('W A S D to drive, Space for the handbrake, F to get out');
        const back = 'Get back in the coupe'; m.goal('Take the long way round to the Meridian Hotel: north, into the city');
        yield* m.reach({ x: 0, z: -92 }, { car: hero, r: 7, back }); m.chat([['cal', "Idle's perfect. You always said you couldn't fix things."]]);
        yield* m.reach({ x: 24, z: -141 }, { car: hero, r: 7.5, back }); m.chat([['cal', 'You were eleven. You sat right there and called out the turns.']]);
        yield* m.reach({ x: 57, z: -186 }, { car: hero, r: 7.5, back }); m.chat([['cal', 'They built half of this while I was inside.']]);
        yield* m.reach({ x: 12, z: -227 }, { car: hero, r: 7.5, back }); m.chat([['cal', 'You never did learn your left from your right.']]);
        m.goal('Back south, and stop outside the hotel'); yield* m.reach({ x: -1.6, z: -20.5 }, { car: hero, r: 5, stop: true, back });
      },
    },
    {
      at: { x: -2.6, z: -18.6, yaw: Math.PI }, hour: 17.6, weather: 'clear',
      *run(m) {
        const { G } = m, vin = m.stand('vin', 'vin', 'phone'), hero = G.cars.hero; m.stand('mags'); hero.locked = false; m.goal('Talk to Vin at the hotel door'); yield* m.use(vin, 'Talk to Vin', { r: 1.1 }); m.goal(''); G.audio.setMood('tense');
        yield* m.talk(vin, [
          ['vin', 'There she is. Stand in the light. God, you look like your mother.'], ['cal', 'You never met my mother.'],
          ['vin', "I met enough of her. I'm sorry about the kid, Lucia. I've bought a lot of flowers. Those were the ones I meant.", { front: 1.7 }], ['cal', 'Who did it?', { hold: 0.3 }],
          ['vin', "The crew in the lot, by the warehouse. Eli owed them. Eli couldn't pay."], ['cal', "Eli didn't borrow."], ['vin', "You've been gone six years. People learn new tricks."],
          ['vin', "You did your time and you never said my name. So I'm giving you theirs. But I need to see your hands still work.", { front: 1.6 }],
          ['vin', "There's a wall behind the garage. Bottles, a toolbox, a nine in the toolbox. Go and remember who you are."], ['cal', 'I know who I am.', { front: 1.7 }], ['vin', "Good. Then it'll be quick.", { front: 1.5, hold: 0.6 }],
        ]);
      },
    },
  ],
};

// ================================================================ pieces several chapters use
const TOOLBOX = { x: 8.6, z: 14.42 }, LOCKER = { x: 26.5, z: 15.4 }, STEP = { x: -11.5, z: 3.25 }, CRATE = { x: 10.4, z: 20.6 }, COUNTER = { x: -18.3, z: 17.75 };
const shot = (m, from, to, fov, drift) => m.G.camera.free(V(...from), V(...to), fov, drift ? V(...drift) : undefined);
const town = (m, vin = true) => { m.stand('mags'); if (vin) m.stand('vin', 'vin', 'phone'); else { m.G.npc.cast.vin.remove(); m.G.npc.refresh(); } m.G.cars.hero.locked = false; };
const draw = (m, kind) => { const A = m.G.player.arms; if (A.own[kind].has) A.select(kind); };
const far = (a, b) => Math.hypot(a.pos.x - (b.pos ? b.pos.x : b.x), a.pos.z - (b.pos ? b.pos.z : b.z));
const nearest = (path, x, z) => { let best = 0, bd = 1e9; path.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };      // the point of a path closest to a place
// Bring gunmen in, facing the player. list: [gun, x, z, options]
const band = (m, list, all = {}) => { const { G } = m, P = G.player; return list.map(([gun, x0, z0, o]) => { const [x, z] = all.anywhere ? [x0, z0] : unseen(m, x0, z0); return G.npc.thug(gun, x, z, Math.atan2(P.pos.x - x, P.pos.z - z), { ...all, ...o }); }).filter(Boolean); };
// Nobody appears out of thin air: when the camera or Lucia could see a spot, the nearest one round a corner is used instead.
const unseen = (m, x, z) => {
  const { G } = m, cam = G.camera.cam.position, P = G.player.pos, nav = G.npc.nav, view = (a, b) => { const y = heightAt(a, b); return [0.4, 1.6].some((h) => G.physics.clear(cam.x, cam.y, cam.z, a, y + h, b)) || G.physics.clear(P.x, P.y + 1.6, P.z, a, y + 1.5, b); };
  if (!view(x, z)) return [x, z]; let best = null, bd = 1e9;
  for (let r = 1.5; r <= 21; r += 1.5) { for (let k = 0; k < 16; k++) { const a = x + Math.sin(k * 0.3927) * r, b = z + Math.cos(k * 0.3927) * r; if (!nav.cost[nav.cell(a, b)] || Math.hypot(a - P.x, b - P.z) < 9 || view(a, b)) continue; const d = r + Math.hypot(a - P.x, b - P.z) * 0.05; if (d < bd) { bd = d; best = [a, b]; } } if (best) break; }
  return best || [x, z];
};
// the end of chapter 3: Dez sits against the container, Lucia is on one knee next to him
const SIT = { x: 10.0, z: 23.64, yaw: Math.PI };
const onDez = (d, y = 0.98) => ({ free: [V(SIT.x + 0.13 * d, y, SIT.z - 0.99 * d), V(SIT.x + 0.04, 0.83, SIT.z - 0.04)], fov: 34, drift: V(0, 0, 0.03), key: 1 });
const onCal = (d = 1.5) => ({ free: [V(10.7 - d, 1.02, 23.3), V(10.7, 1.14, 23.0)], fov: 34, drift: V(0.02, 0, 0), key: -1 });
const CALL = { x: -4.72, z: 31.62, yaw: 1.25 }, AMBUSH = { x: -2.2, z: -9.2, yaw: 0 };
const hold = (m, yaw, pose = 'idle') => { const P = m.G.player; m.G.npc.clearOut(P.pos.x, P.pos.z, C.sceneRoom); P.frozen = true; P.vel.set(0, 0, 0); if (yaw !== undefined) P.actor.yaw = yaw; P.actor.play(pose); };
const letGo = (m) => { const { G } = m, P = G.player; G.camera.release(); G.camera.yaw = P.actor.yaw; P.actor.play('idle'); P.actor.lookAt = null; P.frozen = false; G.npc.keep = null; };
// Hours go by in front of you, not behind a black screen: Lucia waits where she is, the light moves and the block carries on around him.
function* lapse(m, { hour, weather, time, view, pose = 'wait', yaw }) {
  const { G } = m, P = G.player, S = G.sky; let gap = (hour - S.hour + 24) % 24; if (gap > 14) gap = 0; m.hush(); P.arms.select(null); P.aimPoint = null; hold(m, yaw, pose); S.running = S.free = false; S.set(weather); shot(m, ...view);
  if (gap > 0.1) { G.pace = C.lapsePace; S.rate = gap / (time * C.lapsePace); S.setHour(hour, false); let quick = false; while (S.wantHour !== null) { if (m.first && !quick && G.camera.shot.t > 4 && (G.input.hit('next') || G.input.mouseEdge[0])) { quick = true; S.rate *= 5; } yield; } }
  G.pace = 1; S.rate = 0;
}
// Somebody climbs out of a parked car, or into one, in plain view.
function* alight(m, name, car, side) {
  const { G } = m, d = car.doorPoint(side, V(0, 0, 0)), s = G.player.seat(car, side, V(0, 0, 0)), c = G.npc.bring(name, d.x, d.z, car.yaw, 'sit'); c.inCar = true; c.exitCar = car; c.actor.prevW = 0; G.audio.play('door', car.pos, { gain: 0.8 }); car.shut = false;
  for (let t = 0; t < 1; t = Math.min(1, t + m.dt / 0.7)) { const k = t * t * (3 - 2 * t); c.pos.set(s.x + (d.x - s.x) * k, s.y + (d.y - s.y) * k, s.z + (d.z - s.z) * k); c.vel.set(0, 0, 0); c.face = c.actor.yaw = car.yaw - side * 1.2 * -k; if (t > 0.35) c.actor.play('idle'); yield; }
  c.inCar = false; c.pos.copy(d); return c;
}
function* climbIn(m, c, car, side) {
  const { G } = m, d = car.doorPoint(side, V(0, 0, 0)); c.path = [{ x: d.x, z: d.z }]; c.pi = 0; c.pace = 2.1; c.actor.play('idle'); c.exitCar = car; c.inCar = true; for (let t = 5; t > 0 && c.path; t -= m.dt) yield;
  c.stop(); c.face = car.yaw; G.audio.play('door', car.pos, { gain: 0.8 }); const s = G.player.seat(car, side, V(0, 0, 0)), p = c.pos.clone(); c.actor.play('sit');
  for (let t = 0; t < 1; t += m.dt / 0.5) { const k = t * t * (3 - 2 * t); c.pos.lerpVectors(p, s, k); c.vel.set(0, 0, 0); yield; } c.inCar = false; c.exitCar = null; c.remove(); G.npc.refresh();
}
// A look at the coupe from whichever side has a clear view of it.
const atCoupe = (m, fov = 36) => { const { G } = m, h = G.cars.hero, to = h.pos.clone().setY(0.75); let from = null; for (const [x, z] of [[2.5, 3.9], [-2.5, 3.9], [2.7, -3.7], [-2.7, -3.7]]) { const p = h.local(x, 0.95, z, V(0, 0, 0)); if (!from || G.physics.clear(p.x, p.y, p.z, to.x, 1.2, to.z)) { from = p; if (G.physics.clear(p.x, p.y, p.z, to.x, 1.2, to.z)) break; } } G.camera.free(from, to, fov, V(0.02, 0.008, 0.02)); };

// ---- cars that drive for the story
// A line through corners [x, z, how wide the corner is], one point per metre.
const lane = (pts) => {
  const out = [{ x: pts[0][0], z: pts[0][1], bend: false }], to = (x, z) => { const a = out[out.length - 1], n = Math.round(Math.hypot(x - a.x, z - a.z)); for (let k = 1; k <= n; k++) out.push({ x: a.x + (x - a.x) * k / n, z: a.z + (z - a.z) * k / n, bend: false }); };
  for (let i = 1; i < pts.length; i++) {
    const [x, z, want] = pts[i], p = pts[i - 1], q = pts[i + 1]; if (!q || !want) { to(x, z); continue; } const la = Math.hypot(x - p[0], z - p[1]), lb = Math.hypot(q[0] - x, q[1] - z), r = Math.min(want, la / 2, lb / 2), ux = (x - p[0]) / la, uz = (z - p[1]) / la, vx = (q[0] - x) / lb, vz = (q[1] - z) / lb, bend = ux * vx + uz * vz < 0.9;
    to(x - ux * r, z - uz * r); for (let k = 1, n = Math.max(3, Math.round(r * (bend ? 1.6 : 2))); k <= n; k++) { const t = k / n, u = 1 - t; out.push({ x: u * u * (x - ux * r) + 2 * u * t * x + t * t * (x + vx * r), z: u * u * (z - uz * r) + 2 * u * t * z + t * t * (z + vz * r), bend }); }
  }
  return out;
};
const drive = (v, path, cruise, corner, more) => { v.driver = 'ai'; v.hand = false; v.ai = { path, i: 0, cruise, corner, wait: 0, hold: -1, chase: true, ...more }; };
// Somebody who has been knocked off his way, or is stuck, finds it again: at once while nobody looks, otherwise after a while.
const guide = (m, v) => { let t = 0; return m.watch((dt) => { const A = v.ai; if (!A) return; const p = A.path[A.i], off = Math.hypot(p.x - v.pos.x, p.z - v.pos.z); t = off > 8 || Math.abs(v.speed) < 1 ? t + dt : Math.max(0, t - dt * 2); if (t < 2.5 || (t < 6 && eyeOn(m, v.pos))) return; t = 0; const k = nearest(A.path, v.pos.x, v.pos.z), a = A.path[k], b = A.path[(k + 1) % A.path.length]; A.i = k; A.back = 0; v.pos.x = a.x; v.pos.z = a.z; v.yaw = Math.atan2(b.x - a.x, b.z - a.z); v.vel.set(Math.sin(v.yaw) * 7, 0, Math.cos(v.yaw) * 7); }); };
// A car taken exactly along a line, eased onto it from wherever it is, slowing from v0 to v1. each is called in every step.
function* rails(m, v, pts, v0, v1, each) {
  const len = [0]; for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z)); const total = len[len.length - 1], turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const spot = (s0) => { const s = Math.max(0, Math.min(total, s0)); let k = 1; while (k < pts.length - 1 && len[k] < s) k++; const u = (s - len[k - 1]) / (len[k] - len[k - 1] || 1); return [pts[k - 1].x + (pts[k].x - pts[k - 1].x) * u, pts[k - 1].z + (pts[k].z - pts[k - 1].z) * u]; }, way = (s) => { const a = spot(s - 0.8), b = spot(s + 0.8); return Math.atan2(b[0] - a[0], b[1] - a[1]); };
  const a0 = way(0.8), from = Math.max(0, Math.min(total / 2, (v.pos.x - pts[0].x) * Math.sin(a0) + (v.pos.z - pts[0].z) * Math.cos(a0))), p0 = spot(from), ox = v.pos.x - p0[0], oz = v.pos.z - p0[1], oy = turn(v.yaw - way(from)); let s = from, t = 0; v.ai = null; v.hand = false;
  while (s < total) { t += m.dt; const u = Math.min(1, t / 1.5), k = 1 - u * u * (3 - 2 * u), p = spot(s), a = way(s), sp = Math.sqrt(Math.max(0.3, v0 * v0 + (v1 * v1 - v0 * v0) * (s / total))); v.pos.x = p[0] + ox * k; v.pos.z = p[1] + oz * k; v.yaw = turn(a + oy * k); v.yawRate = 0; v.vel.set(Math.sin(v.yaw) * sp, v.vel.y, Math.cos(v.yaw) * sp); v.throttle = v1 < v0 ? -0.05 : 0.15; v.turn = Math.max(-1, Math.min(1, turn(way(s + 2.5) - a) * 2.2)); s += sp * m.dt; if (each) each(v); yield; }
  v.turn = v.throttle = 0; v.vel.set(0, 0, 0);
}
// Vin's van: it comes along a line and stops at its end, and the men get out on the side away from you. They join the list once they are out; the number still inside is returned by the function this gives back.
const van = (m, men, guns, line, opts = {}) => {
  const { G } = m, path = lane(line), n = path.length, a = path[n - 2], e = path[n - 1], yaw = Math.atan2(path[1].x - path[0].x, path[1].z - path[0].z), v = G.cars.fetch('gang', { x: path[0].x, z: path[0].z, yaw }, 0); let inside = guns.length, t = 12;
  for (let k = 1; k < 18; k++) path.push({ x: e.x + (e.x - a.x) * k, z: e.z + (e.z - a.z) * k, bend: false }); if (!v) { men.push(...band(m, guns.map(([g, o]) => [g, e.x, e.z, o]), opts)); return () => 0; }
  v.locked = v.god = true; drive(v, path, 15, 7, { careful: true }); v.speed = 11; v.vel.set(Math.sin(yaw) * 11, 0, Math.cos(yaw) * 11);
  const w = m.watch((dt) => {
    t -= dt; const rest = n - 1 - v.ai.i; v.ai.cruise = rest < 18 ? Math.max(1.6, rest * 0.75) : 15; if (rest > 0 && t > 0) return; m.unwatch(w); v.ai = null; v.driver = null; v.vel.set(0, 0, 0); v.parkLights = true; v.god = false; inside = 0;
    const P = G.player.pos, s = Math.sin(v.yaw), c = Math.cos(v.yaw), side = (P.x - v.pos.x) * c - (P.z - v.pos.z) * s > 0 ? -1 : 1, o = V(0, 0, 0); G.audio.play('door', v.pos, { gain: 0.9 }); G.audio.play('door', v.pos, { gain: 0.8, delay: 0.25, rate: 0.9 });
    guns.forEach(([g, more], i) => { v.local(side * (v.dims.wid / 2 + 0.6), 0, 1.5 - i * 1.3, o); const p = G.npc.thug(g, o.x, o.z, v.yaw + side * 1.57, { ...opts, ...more }); if (p) men.push(p); });
  });
  return () => inside;
};
// Something that is simply standing there the next time you look.
const waiting = (m, type, at, look = 0) => { const put = () => { if (!m.fresh && eyeOn(m, at)) return false; const v = m.G.cars.fetch(type, at, look); if (v) v.locked = true; return true; }; if (put()) return; const w = m.watch(() => { if (put()) m.unwatch(w); }); };
// Cars the story is done with go away while nobody looks.
const tidy = (m) => { for (const c of m.G.cars.list) if (c.role === 'story' && !c.away && (m.fresh || !eyeOn(m, c.pos))) m.G.cars.store(c); };

// ================================================================ chapter 2
const ch2 = {
  title: 'Errand Money',
  stages: [
    {
      at: 'range', hour: 18.5, weather: 'cloudy', kit: { smg: null, shotgun: null },
      *run(m, again) {
        const { G } = m, P = G.player, A = P.arms; town(m); m.setBottles(); G.audio.setMood('calm'); if (!again) m.title('Thursday, 18:30');
        if (!A.own.pistol.has) {
          yield* m.wait(0.8); m.goal('Open the toolbox on the crate'); yield* m.use(TOOLBOX, 'Open the toolbox', { r: 0.9, range: 2.1 });
          A.give('pistol'); A.select('pistol'); G.audio.play('pickup', null, { gain: 0.6 }); G.hud.toast('Vesper 9. Press 1 to draw it, H to put it away'); yield* m.wait(0.9);
        } else draw(m, 'pistol');
        const before = G.stats.shots; m.goal('Hold the right mouse button to aim. Left fires, R reloads'); yield* m.until(() => G.stats.shots > before);
        for (;;) {
          let late = false, left = -1; m.countdown(C.rangeTime, () => { late = true; });
          while (!late && m.bottlesLeft) { if (m.bottlesLeft !== left) { left = m.bottlesLeft; m.goal('Break the bottles in the yard: ' + left + ' left'); } yield; }
          m.stopClock(); if (!late) break; m.hush(); m.chat([['vinp', 'Again. And breathe this time.']]); yield* m.wait(1.6); m.setBottles();
        }
        m.goal(''); yield* m.wait(0.8); G.audio.play('buzz', null, { gain: 0.6 }); yield* m.wait(1);
        m.chat([['vinp', "Five for five. There's my driver."], ['cal', "I'm not your driver."], ['vinp', "Then be my errand girl. The pawn shop across the road is holding a bag for me. Say my name, take the bag, bring it here."]]);
      },
    },
    {
      at: { x: -7.4, z: 5.4, yaw: -2.3 }, hour: 18.7, weather: 'cloudy', kit: { pistol: 45 },
      *run(m, again) {
        const { G } = m, P = G.player; town(m); waiting(m, 'gang', AMBUSH); const y = G.physics.floor(STEP.x, STEP.z, 0.3), bag = G.pickups.story('bag', STEP.x, y + 0.01, STEP.z, 1.2);
        if (!again) {
          m.goal('Cross to the pawn shop and knock'); yield* m.use('pawn', 'Knock', { r: 1 }); m.goal(''); m.hush(); P.arms.select(null); hold(m, -Math.PI / 2);
          for (const t of [0.1, 0.32, 0.54]) G.audio.play('hit_wood', { x: -12, y: 1.4, z: 2.4 }, { gain: 0.9, delay: t });
          shot(m, [-7.2, 1.7, -1.2], [-11.8, 1.3, 2.7], 38, [0.03, 0, 0.12]); yield* m.wait(1.7);
          yield* m.say('pawn', "Vin's bag? It's on the step. Take it and get away from my door."); G.camera.front(P.actor, -1, 1.8);
          yield* m.say('pawn', "And Reyne. I'm sorry about your brother. He used to sit with my dog."); yield* m.say('cal', '...Thanks.', 0.7); letGo(m);
        }
        m.goal("Take Vin's bag"); yield* m.use(STEP, 'Take the bag', { r: 0.8, range: 1.9 }); G.pickups.hide(bag); G.audio.play('pickup', null, { gain: 0.6 }); m.goal('');
        const men = band(m, [['pistol', -5.3, -7.2], ['pistol', -13.6, 9.8], ['smg', 8.8, -8.2], ['pistol', 9.2, 10.4]], { hp: 70, damage: 0.8, anywhere: !again }); G.audio.setMood('fight'); m.extras = { thug: men[0] };
        if (!again) { const a = men[0]; hold(m, Math.atan2(a.pos.x - P.pos.x, a.pos.z - P.pos.z)); P.shield = 4; a.modeT = a.weave = 3.2; a.rest = 2.6; G.camera.front(a.actor, 1, 2.2); yield* m.say('thug', 'The lot sends its love!'); letGo(m); } else m.chat([['thug', 'The lot sends its love!']]);
        draw(m, 'pistol'); yield* m.fight(men, { goal: (n) => (n === 1 ? 'One left' : n ? 'Fight them off: ' + n + ' left' : '') }); G.audio.setMood('tense'); yield* m.wait(1.5);
      },
    },
    {
      at: { x: -7.6, z: -3.5, yaw: Math.PI }, hour: 18.95, weather: 'cloudy', kit: { pistol: 45 },
      *run(m) {
        const { G } = m; town(m); const vin = G.npc.cast.vin; m.goal('Bring the bag to Vin at the hotel'); yield* m.use(vin, 'Give Vin the bag', { r: 1.1 }); m.goal(''); G.audio.setMood('tense');
        yield* m.talk(vin, [
          ['vin', "You're bleeding on my pavement."], ['cal', "It isn't mine. Four of them. They knew where I'd be."],
          ['vin', 'The lot. I told you. They put the brother in the ground and now they want the sister.', { front: 1.7 }], ['cal', "What's in the bag?"], ['vin', 'Open it.'],
          ['cal', "...It's newspaper.", { front: 1.6, hold: 0.7 }], ['vin', "I had to know you'd carry it and not look. You always were the best I had.", { front: 1.5 }],
          ['vin', "There's a locker behind the garage, up against the warehouse. What's in it isn't newspaper."], ['vin', 'Tonight. When it rains.', { front: 1.5, hold: 0.7 }],
        ]);
      },
    },
    {
      at: { x: -2.9, z: -19.4, yaw: 0 }, hour: 19.05, weather: 'cloudy', kit: { pistol: 45 },
      *run(m, again) {
        const { G } = m, P = G.player, box = m.marks.payphone, bell = { x: -5.4, y: 1.4, z: 31.6 }; town(m); G.audio.setMood('calm'); let ringing = true, next = 0; m.goal(''); yield* m.wait(again ? 0.5 : 2.2);
        m.watch((dt) => { next -= dt; if (ringing && next <= 0) { next = 3.3; G.audio.play('ring', bell, { gain: 1.3 }); } });
        yield* m.wait(1.6); m.chat([['cal', 'Nobody rings a payphone.']]); m.goal('Answer the payphone past the diner'); m.countdown(C.callTime, () => m.fail('The phone stopped ringing.', 'Nobody there')); yield* m.use(box, 'Answer the phone', { r: 1 });
        m.stopClock(); m.goal(''); m.hush(); P.arms.select(null); hold(m); shot(m, [-1.9, 1.45, 34.4], [-4.9, 1.25, 31.6], 40, [-0.06, 0, -0.04]); yield* m.walkTo(CALL.x, CALL.z); yield* m.turnTo(CALL.yaw); ringing = false; G.audio.setMood('tense'); G.audio.play('pickup', bell, { gain: 0.9 }); P.actor.phoneKind = 'handset'; P.actor.play('phone'); yield* m.wait(1.1); G.camera.front(P.actor, 1, 1.7); yield* m.wait(0.7);
        const line = function* (who, text, h) { if (who === 'cal') G.camera.front(P.actor, 1, 1.55); else shot(m, [23, 9.5, 47.5], [-5, 1.35, 31.6], 11, [-0.12, 0, 0]); P.actor.play('phone'); yield* m.say(who, text, h); };
        yield* line('rourkep', "Lucia Reyne. Don't look round. You won't see me."); yield* line('cal', 'You sound like a cop.');
        yield* line('rourkep', 'Detective Rourke. Your brother rang me at eleven forty the night he died. He said he had something of Vin Sorrel\'s and he wanted out.'); yield* line('cal', "Eli didn't talk to cops.");
        yield* line('rourkep', 'He talked to one. Twenty minutes later he was dead, and his phone was gone.'); yield* line('cal', 'The lot crew...'); yield* line('rourkep', 'Who told you it was the lot crew?', 0.9);
        G.camera.front(P.actor, -1, 1.35); yield* m.wait(1.2); yield* line('rourkep', "Find the phone, Miss Reyne. Before you do something you can't hand back.", 0.6); G.audio.play('hangup', null, { gain: 0.6 }); G.camera.front(P.actor, 1, 1.45); yield* m.wait(1.5); letGo(m); G.camera.yaw = Math.PI; P.actor.phoneKind = 'mobile';
      },
    },
  ],
};

// ================================================================ chapter 3
const NOTE = [
  ["Hey. It's me. So if you're hearing this I was either very brave or very stupid.", (m) => m.G.camera.front(m.G.player.actor, 1, 1.6)],
  ['Vin writes it all down, Lucia. Every job. Every cop. Every name. I drove the book to the hotel and I read it.', (m) => shot(m, [2.6, 1.4, -27.5], [-9, 6.4, -18.5], 40, [-0.06, 0.03, 0.12])],
  ['Page forty. The job you went away for. He made the call himself. He gave you to them.', (m) => m.G.camera.front(m.G.player.actor, -1, 1.15)],
  ['So I took the book. Dez and the guys are sitting on it till I can hand it to this detective.', (m) => shot(m, [6.2, 5.6, 13.6], [10.2, 0.2, 19.6], 46, [0.05, 0.05, 0.1])],
  ["They're good people. They're scared to death. Be nice to them when you get here.", (m) => shot(m, [9.36, 1.42, 19.3], [9.76, 1.1, 22], 34, [0.012, 0, 0.01])],
  ["Then I'm going to go home and wash your car.", (m) => atCoupe(m)],
  ["Full tank. Always. ...Okay. Love you. Don't make it weird.", (m) => m.G.camera.front(m.G.player.actor, 1, 1.25)],
];

const ch3 = {
  title: 'The Men Who Did It', flow: 'on',
  stages: [
    {
      at: { x: 27.6, z: 13.4, yaw: -0.5 }, hour: 22.5, weather: 'rain', kit: { pistol: 45, shotgun: null },
      *run(m, again) {
        const { G } = m, A = G.player.arms; town(m); crew(m); G.audio.setMood('tense'); if (!again) m.title('Thursday, 22:30'); yield* m.wait(0.7);
        m.goal('Open the locker'); yield* m.use(LOCKER, 'Open the locker', { r: 0.9, range: 1.9 }); G.audio.play('locker', LOCKER, { gain: 0.8 }); A.give('smg'); A.select('smg'); G.hud.toast('Kite .45. Press 2 to draw it, hold the left button to keep firing');
        yield* m.wait(1.1); G.audio.play('buzz', null, { gain: 0.6 }); m.chat([0.8, ['vinp', "You've got it? Good. Five men, one lot. Don't make speeches."]]); yield* m.wait(1.4);
      },
    },
    {
      at: { x: 26.4, z: 13.2, yaw: -Math.PI / 2 }, hour: 22.55, weather: 'rain', kit: { pistol: 45, smg: 96, shotgun: null },
      *run(m, again) {
        const { G } = m, P = G.player, lot = m.lot && m.lot.some((t) => !t.gone && !t.dead) ? m.lot : crew(m), [dez, tolly] = lot, men = lot.slice(1); town(m); draw(m, 'smg'); G.audio.setMood('tense'); m.extras = { dez, tolly };
        m.goal('Go to the lot on the far side of the warehouse'); m.point({ x: 9.2, z: 18.4 }, 0); yield* m.until(() => men.some((t) => t.dead || t.state === 'fight') || (far(P, dez) < 15 && G.physics.clear(P.pos.x, P.pos.y + 1.6, P.pos.z, dez.pos.x, 1.6, dez.pos.z)) || (P.pos.x < 13 && P.pos.x > 6.6 && P.pos.z > 9 && P.pos.z < 24)); m.noMark(); m.goal('');
        if (!again && !men.some((t) => t.dead)) {
          hold(m, Math.atan2(dez.pos.x - P.pos.x, dez.pos.z - P.pos.z)); P.shield = 5; for (const t of lot) t.turnTo(P.pos.x, P.pos.z); G.camera.front(dez.actor, 1, 2.3); yield* m.wait(0.35); yield* m.say('dez', 'Lucia? Lucia, wait!', 0.25);
          G.camera.front(tolly.actor, -1, 1.9); yield* m.say('tolly', "She's Vin's now! Look what she's carrying!"); letGo(m);
        } else m.chat([['tolly', "She's Vin's now!"]]);
        G.audio.setMood('fight'); for (const t of men) { t.passive = false; if (!t.dead) t.alert(P.pos); } dez.path = [{ x: SIT.x, z: SIT.z - 0.35 }]; dez.pi = 0; dez.pace = 3; dez.onArrive = () => { dez.onArrive = null; dez.face = SIT.yaw; dez.actor.play('cower'); }; dez.fallT = 4.5; dez.down = false;
        m.watch((dt) => { if (dez.path || dez.gone) return; dez.fallT -= dt; if (dez.fallT > 0) return; if (!dez.down) { dez.down = true; hitDez(m, dez); } const k = Math.min(1, -dez.fallT / 0.5); dez.pos.x += (SIT.x - dez.pos.x) * k; dez.pos.z += (SIT.z - dez.pos.z) * k; });
        yield* m.fight(men, { goal: (n) => (n === 1 ? 'One left' : n ? 'The men who killed Eli: ' + n + ' left' : '') }); G.audio.setMood(null); yield* m.wait(2.4);
      },
    },
    {
      at: { x: 8.4, z: 17.4, yaw: 0.2 }, hour: 22.65, weather: 'rain', kit: { pistol: 45, smg: 96, shotgun: null },
      *run(m) {
        const { G } = m, P = G.player; town(m); let dez = m.lot && m.lot[0]; if (!dez || dez.gone || dez.dead) dez = crew(m, true)[0]; dez.stop(); if (!dez.down) { dez.down = true; dez.put(SIT.x, SIT.z, SIT.yaw); hitDez(m, dez); } const y = G.physics.floor(CRATE.x, CRATE.z, 2), phone = G.pickups.story('phone', CRATE.x, y + 0.01, CRATE.z, 0.5);
        m.goal('Find out what they were guarding'); G.audio.play('buzz', { x: CRATE.x, y: 1.2, z: CRATE.z }, { gain: 1 }); yield* m.use(CRATE, "Pick up Eli's phone", { r: 1, range: 2.1 }); m.goal(''); m.hush(); G.pickups.hide(phone); P.arms.select(null); hold(m, undefined, 'phone');
        G.audio.setMood('sad'); G.camera.front(P.actor, 1, 1.6); yield* m.wait(1.1); G.audio.play('beep', null, { gain: 0.6 }); yield* m.wait(0.7);
        for (const [text, look] of NOTE) { look(m); yield* m.say('eli', text, 0.35); } G.audio.play('beep', null, { gain: 0.5 }); P.actor.play('idle'); yield* m.wait(1.2);
        m.extras = { dez }; letGo(m); m.goal('Go to Dez'); yield* m.use({ x: 10.55, z: 23.05 }, 'Kneel down', { r: 0.8, range: 1.5 }); m.goal(''); hold(m); shot(m, [7.6, 1.5, 20.3], [10.2, 0.85, 23.3], 38, [0.05, -0.02, 0.05]); yield* m.walkTo(10.72, 23.0); yield* m.turnTo(Math.atan2(SIT.x - 10.72, SIT.z - 23.0)); P.actor.play('kneel'); yield* m.wait(1.1);
        yield* m.talk(dez, [
          ['dez', '...He said you\'d come.', onDez(2.0)], ['cal', "Dez. Dez, I didn't...", onCal()], ['dez', "He said, 'When my sister gets out, it's all going to be fine.' Kept saying it.", onDez(1.6)],
          ['cal', 'Four of you came at me by the pawn shop.', onCal()], ['dez', "We never left the lot, man. We're five guys and a thermos.", { ...onDez(1.45), hold: 0.8 }], ['cal', "...Where's the book?", onCal(1.25)],
          ['dez', 'Mags. We gave it to Mags. Tell her the thermos is hers.', { ...onDez(1.25, 0.92), hold: 0.8 }],
          function* () { shot(m, [9.4, 1.36, 19.5], [9.74, 1.02, 22], 27, [0.01, 0, 0.012]); yield* m.wait(0.9); dez.dead = true; dez.actor.lookAt = null; dez.actor.play('slump'); yield* m.wait(2.3); const c = onCal(1.2); G.camera.free(c.free[0], c.free[1], 32, c.drift, c.key); yield* m.wait(2.6); },
        ], { base: 'sit', me: 'kneel', end: 'slump', gap: 0.96, turn: 0.85, headY: 0.86, disarm: true });
        hold(m); shot(m, [6.3, 1.7, 18.9], [10.3, 0.9, 22.8], 40, [0.04, 0.02, 0.02]); yield* m.wait(1.4); yield* m.walkTo(10.67, 21.71, 1.2); yield* m.turnTo(0.61, 3); G.audio.play('buzz', null, { gain: 0.7 }); yield* m.wait(0.9); G.camera.front(P.actor, 1, 1.7); yield* m.wait(0.9); P.actor.play('phone');
        yield* m.say('vinp', 'Quiet down there. Is it done?'); G.camera.front(P.actor, -1, 1.3); yield* m.say('cal', "It's done."); yield* m.say('vinp', 'And the book?'); yield* m.say('cal', 'What book?', 1.4);
        G.camera.front(P.actor, 1, 1.05); yield* m.say('vinp', "...You never could lie, Lucia. It's at the diner, isn't it?", 0.3); G.audio.play('hangup', null, { gain: 0.6 }); yield* m.wait(0.6); letGo(m);
      },
    },
  ],
};

// A stray round finds Dez where he took cover, and he slides down against the container.
function hitDez(m, dez) { const { G } = m; dez.stop(); dez.face = SIT.yaw; dez.actor.play('sit'); if (dez.actor.group.visible) { G.fx.blood(V(dez.pos.x, dez.pos.y + 1, dez.pos.z), V(0, 0.2, -1), 0.7); G.audio.play('body', dez.pos, { gain: 0.6, delay: 0.3 }); } G.fx.mark('blood', V(SIT.x + 0.1, G.physics.floor(SIT.x, SIT.z, 0.5), SIT.z - 0.35), 0, 1, 0, 0.75); }

// Eli's friends in the lot: Dez first, then Tolly and the other three.
function crew(m, late) {
  const { G } = m; for (const t of G.npc.thugs) t.remove(); const o = { calm: true, passive: true, hp: 80 };
  const lot = band(m, [['pistol', 9.5, 22.2, { ...o, name: 'dez', role: 'dez' }], ['smg', 11.2, 21.8, { ...o, role: 'crew', name: 'tolly', base: 'hips' }], ['pistol', 12.1, 15.2, { ...o, role: 'crew', base: 'wait' }], ['shotgun', 8.2, 16.6, { ...o, role: 'crew' }], ['pistol', 7.9, 20.8, { ...o, role: 'crew', base: 'talk' }]].slice(0, late ? 1 : 5), { anywhere: true });
  const face = [2.6, -2.4, 1.6, -1.2, 1.9]; lot.forEach((t, i) => { t.face = t.actor.yaw = face[i]; t.silentDrop = i === 0; }); const dez = lot[0]; dez.actor.setGun(null); dez.immortal = true; dez.onHurt = () => {}; m.lot = lot; return lot;
}

// ================================================================ chapter 4
// Vin's men come three times: some on foot round the corners, the rest in a van along a line. true: that one goes for Mags.
const WAVES = [
  { foot: [['pistol', -9.6, 0.5]], van: [['pistol'], ['smg']], line: [[0.5, -47], [0.5, -17, 6], [-1.9, -8, 4], [-1.9, 3.5]] },
  { foot: [['pistol', -9.2, 28, true], ['shotgun', 4.2, 3.5]], van: [['pistol'], ['smg', true]], line: [[-40.1, 35], [-37.6, 22, 5], [-37.4, 12.5]] },
  { foot: [['smg', 5.6, 17.4], ['pistol', -28.5, 27.5, true]], van: [['smg'], ['shotgun'], ['pistol', true]], line: [[35, 40.1], [6, 40.1, 5], [-6.8, 37.5]] },
];
const BREAKS = [
  [['mags', 'Lucia?'], ['cal', 'Still here.']],
  ['buzz', 1, ['vinp', "It's a book, Lucia. It's paper. Put it on the step and go to bed."], ['cal', 'Come and get it yourself.']],
];

const ch4 = {
  title: 'Static', flow: 'on',
  stages: [
    {
      at: 'stash', hour: 23.2, weather: 'storm', kit: { pistol: 45, smg: 96, shotgun: null },
      *run(m) {
        const { G } = m; town(m, false); G.sky.set('storm'); const mags = m.stand('mags', 'mags', 'wait'); m.title('Thursday, 23:12'); draw(m, 'smg'); G.audio.setMood('chase');
        const men = band(m, [['smg', 0.4, 13], ['pistol', -9, 14.6]], { hp: 80 }); m.countdown(C.raceTime, () => m.fail('Vin got to the diner first.', 'Too late'));
        yield* m.fight(men, { goal: (n) => (n === 2 ? 'Get to the diner before Vin does' : n ? 'One more. Keep moving' : '') }); m.goal('Get to Mags'); yield* m.use(mags, 'Talk to Mags', { r: 1.1 }); m.stopClock(); m.goal('');
      },
    },
    {
      at: { x: -15.5, z: 18.3, yaw: -Math.PI / 2 }, hour: 23.35, weather: 'storm', kit: { pistol: 60, smg: 128, shotgun: null },
      *run(m, again) {
        const { G } = m, P = G.player, A = P.arms; town(m, false); const mags = m.stand('mags', 'mags', 'wait');
        if (!again) {
          G.audio.setMood('tense');
          yield* m.talk(mags, [
            ['mags', "Where's Eli's friends?"], ['cal', '...', { front: 1.5, hold: 0.8 }], ['mags', 'Oh, Lucia.', { front: 1.4, hold: 0.6 }], ['cal', "He's coming here, Mags. For the book."],
            ['mags', "It's in the flour bin. Been making pancakes round it for a week."], ['mags', "My Tunde's shotgun is under the counter. It kicks.", { front: 1.6 }], ['cal', "Get down behind the counter. Don't get up till I say your name.", { front: 1.5 }],
          ], { disarm: true });
        }
        m.goal("Take Tunde's shotgun from under the counter"); yield* m.use(COUNTER, 'Take the shotgun', { r: 0.8, range: 1.7 }); A.give('shotgun', 6, 18); A.select('shotgun'); G.audio.play('pump', null, { gain: 0.8 }); G.hud.toast('Halden 12. Press 3 to draw it'); m.goal(''); yield* m.wait(1);
        G.world.wantPower = 0; G.boost = C.darkBoost; G.audio.play('off', null, { gain: 1 }); G.audio.setMood(null); m.chat([1.5, ['mags', '...Lucia.'], ['cal', 'I know. Get down.']]); yield* m.wait(3.2);
        mags.path = [{ x: -18.9, z: 17.75 }]; mags.pi = 0; mags.pace = 1.5; mags.onArrive = () => { mags.actor.play('cower'); mags.face = Math.PI; mags.low = true; mags.onArrive = null; }; for (let t = 5; t > 0 && !mags.low; t -= m.dt) yield; if (!mags.low) { mags.stop(); mags.put(-18.9, 17.75, Math.PI); mags.onArrive && mags.onArrive(); }
        mags.immortal = false; mags.hp = mags.maxHp = C.magsHp; mags.onDeath = () => m.fail('You told her to stay down. She did.', 'Mags is gone'); mags.onHurt = () => { mags.actor.play('cower'); }; m.bossOf = () => ['Mags', mags.hp / C.magsHp]; G.audio.setMood('fight');
        for (let w = 0; w < WAVES.length; w++) {
          const W = WAVES[w], her = (yes) => (yes ? { target: mags } : {}), men = band(m, W.foot.map(([gun, x, z, yes]) => [gun, x, z, her(yes)]), { hp: 78 }), more = van(m, men, W.van.map(([gun, yes]) => [gun, her(yes)]), W.line, { hp: 78 });
          yield* m.fight(men, { more, goal: (n) => (n ? 'Keep them off Mags: ' + n + (n === 1 ? ' man' : ' men') + ' left' : 'Reload') });
          if (w === WAVES.length - 1) break; mags.hp = Math.min(C.magsHp, mags.hp + C.magsRest); G.pickups.drop('medkit', -20.8, 18.3, { heal: 45 }); G.pickups.drop('ammo', -16.2, 18.2, { gun: 'shotgun', n: 8 }); yield* m.wait(1.2); m.chat(BREAKS[w]); yield* m.wait(C.waveGap);
        }
        m.bossOf = null; G.hud.boss(null); mags.immortal = true; G.audio.setMood(null); m.goal(''); yield* m.wait(2.4); G.world.wantPower = 1; G.boost = 1; G.audio.play('on', null, { gain: 1 }); G.sky.set('rain'); yield* m.wait(1.2);
        m.goal('Say her name'); mags.onHurt = null; yield* m.use(mags, 'Say her name', { r: 1 }); m.goal('');
        yield* m.talk(mags, [['cal', 'Mags.', { front: 1.4, hold: 0.7 }], ['mags', 'Say it again.', { front: 1.5, hold: 0.5 }], ['cal', "Mags. It's me. They're gone."], () => { mags.low = false; }], { base: 'cower', headY: 0.95, still: true });
        mags.low = false; mags.actor.play('idle');
      },
    },
    {
      at: { x: -15.6, z: 17.9, yaw: 0.6 }, hour: 23.7, weather: 'rain', kit: { pistol: 45, smg: 96, shotgun: 12 },
      *run(m) {
        const { G } = m, P = G.player; town(m, false); const mags = m.stand('mags', { x: -17.0, z: 18.2, yaw: 1.4 }), cop = G.npc.bring('rourke', COP.x, COP.z, -1.8); G.audio.setMood('sad'); let book = null; draw(m, 'shotgun');
        // he comes to the front of the diner, and she walks out of the rain towards the gun
        hold(m); shot(m, [-9.7, 1.75, 14.6], [-14.6, 1.35, 17.6], 40, [-0.05, 0, 0.04]); if (!m.fresh) yield* m.walkTo(-15.6, 17.9, 1.7); m.send(cop, { x: -11.2, z: 16.2, yaw: -1.6 }, 1.5); yield* m.turnTo(Math.atan2(cop.pos.x - P.pos.x, cop.pos.z - P.pos.z)); P.aimPoint = V(cop.pos.x, 1.45, cop.pos.z);
        m.watch(() => { if (P.aimPoint) P.aimPoint.set(cop.pos.x, 1.45, cop.pos.z); }); yield* m.wait(1.5);
        yield* m.say('rourke', "Put it down, Miss Reyne. I counted twelve. I've only got the one notebook."); for (let t = 4; t > 0 && cop.path; t -= m.dt) yield; P.aimPoint = null; P.arms.hold = 0; P.arms.select(null); yield* m.wait(0.7); P.frozen = false;
        yield* m.talk(cop, [
          ['cal', 'You took your time.'], ['rourke', 'I took my orders. Then I stopped. I was on the line with him.', { front: 1.7 }], ['cal', 'What?', { front: 1.5 }],
          ['rourke', "Eli. The call didn't drop. I heard it. You want to know the last thing he said?"], ['cal', '...', { front: 1.3, hold: 0.9 }], ['rourke', "He said, 'Not on the car. It's my sister's car.'", { front: 1.5 }],
          function* () { G.camera.front(P.actor, -1, 1.15); yield* m.wait(2.6); book = G.pickups.story('ledger', -16.9, 1.23, 16.95, 0.4); shot(m, [-15.9, 1.72, 17.9], [-16.95, 1.2, 16.95], 30, [0.01, 0, 0.01]); G.audio.play('thud', mags.pos, { gain: 0.35 }); yield* m.wait(0.7); },
          ['mags', "Here. It's got flour on it.", { front: 1.6 }], ['rourke', 'This puts Sorrel away. Slowly. Lawyers. Two years, maybe three.'], ['rourke', "He's leaving at dawn. There's a jet waiting at the airfield. It goes at six."], ['rourke', "The Guard owes me a helicopter. It'll keep a light on him. That's all it can do."],
          ['rourke', "I have to be at a judge's door with this. I can't be in two places. I'm not asking you anything, Miss Reyne.", { front: 1.6 }], ['cal', "I know what you're not asking.", { front: 1.4, hold: 0.9 }],
        ], { cast: { mags, rourke: cop }, gap: 2.2 });
        if (book) G.pickups.hide(book);
      },
    },
  ],
};

// ================================================================ chapter 5
// the night between Thursday and Friday, seen from across the street
const NIGHT = { hour: 5.6, weather: 'cloudy', time: C.nightTime, view: [[-5.6, 1.4, 14.4], [-14.4, 2.3, 17.6], 46, [-0.03, 0.015, 0.01]], yaw: 1.94 };
// where Rourke comes from, and the wall where it ends
const COP = { x: -5, z: 17.6 }, WALL = { x: -17.1, z: 10.5 };
// The chase: out of the block to the north, then round the streets of the city. Beside the jet: where his car stops, where he stands, where she stands and where her car waits.
const LEAD = [[-2.6, -26.4], [0.9, -38, 8], [0.9, -107, 12], [1.5, -121, 10], [1.5, -283]], LOOP = [[1.2, 291, 9], [56.2, 291, 9], [56.6, 142, 9], [0.4, 142, 9]], DOCK = [[-30, -312], [-30, -325.6, 7], [-17.5, -325.6]];
const JET = { car: { x: -17.5, z: -325.6, yaw: Math.PI / 2 }, out: { x: -11.6, z: -327.0 }, stand: { x: -13.2, z: -324.2 }, hero: { x: -29.4, z: -311, yaw: 0 } };
// The way a dying engine goes: on along the streets to the airfield, through the gap at its west end and up towards the jet.
const limp = (path, from) => {
  const out = [], n = path.length; let cut = false;
  for (let c = 0, k = from; c < n; c++, k = (k + 1) % n) { const p = path[k]; out.push({ x: p.x, z: p.z, bend: p.bend }); if (c < 4) continue; if (p.x < 6 && p.z < -262 && p.z > -277) break; if (p.x > 50 && p.z > -241 && p.z < -236) { cut = true; break; } }
  const a = out[out.length - 1]; out.push(...lane([[a.x, a.z], ...(cut ? [[a.x, -226, 6.5], [1.4, -226, 6.5]] : []), [1.4, -288.4, 8], [-30, -288.4, 8], [-30, -312]]).slice(1)); const turn = out.length - 1;
  for (let k = 1; k < 18; k++) out.push({ x: -30, z: -312 - k, bend: false }); return { path: out, turn };
};
const seat = (m, car) => { const { G } = m, P = G.player; P.pos.copy(car.pos); P.entering = null; P.car = car; P.actor.group.visible = false; P.actor.setGun(null); G.cars.board(car, P); };
const eyeOn = (m, p) => { const { G } = m, c = G.camera.cam, q = V(p.x, 0.9, p.z); if (q.distanceTo(c.position) > 130) return false; q.project(c); return q.z < 1 && Math.abs(q.x) < 1.2 && Math.abs(q.y) < 1.3 && G.physics.clear(c.position.x, c.position.y, c.position.z, p.x, 1.2, p.z); };
// Clear the road: a few cars on the outer ring stay, everything else goes, and nothing comes back during the chase. A car that can be seen drives on until it is out of sight.
const thin = (m, most = 3) => {
  const list = m.G.cars.list, sweep = () => { let kept = 0; list.forEach((c, i) => { if (c.role !== 'traffic' || c.pos.x > 250) return; c.keep = true; if (c.driver && c.driver.isPlayer) return; if (c.ai && c.ai.lane === 'outer' && kept < most) { kept++; return; } if (!m.fresh && eyeOn(m, c.pos)) return; c.ai = null; c.driver = null; c.throttle = c.turn = 0; c.hand = false; c.vel.set(0, 0, 0); c.pos.set(300 + 9 * i, 0, 0); }); };
  sweep(); let t = 0; m.watch((dt) => { t -= dt; if (t <= 0) { t = 0.35; sweep(); } });
};
// Steam from under a bonnet.
const steam = (m, v, every = 0.1) => { const { G } = m; let t = 0; m.watch((dt) => { t -= dt; if (t > 0) return; t = every; const r = G.rng, p = v.local(r.spread() * 0.45, 0.92, 1.35 + r.spread() * 0.25, V(0, 0, 0)); G.fx.smoke(p.x, p.y, p.z, v.vel.x * 0.3 + r.spread() * 0.15, 0.7 + r.next() * 0.4, v.vel.z * 0.3 + r.spread() * 0.15, 2.2, 0.28, 1.5, 0.62, 0.22); }); };
// Trying the end again: everything stands beside the jet as it did.
const wreckage = (m) => {
  const { G } = m, P = G.player, cars = G.cars, v = cars.vin, h = cars.hero; if (P.car) { const c = P.car; P.car = null; c.driver = null; P.actor.group.visible = true; } v.ai = null; v.driver = null; v.keep = true; v.god = true; v.isTarget = false; v.burn = 0; v.hp = v.maxHp * 0.3; v.parkLights = true; cars.park(v, JET.car); cars.park(h, JET.hero); h.god = true; G.air.open(false);
  P.teleport({ ...JET.stand, yaw: 2.62 }); G.camera.reset(); G.camera.yaw = 2.62; const vin = m.stand('vin', { ...JET.out, yaw: Math.PI }); vin.actor.lookAt = null; G.air.chase(vin, { at: [-22, 36, 306] }); return vin;
};
// Six o'clock: the jet goes without waiting for anybody.
function* tooLate(m) {
  const { G } = m, P = G.player; m.hush(); m.goal(''); m.bossOf = null; G.hud.boss(null); m.noMark(); P.frozen = true; P.shield = 30; yield* m.fade(0); G.air.leave(); shot(m, [-131, 2.6, -367], [-60, 9, -351], 42); const eye = G.camera.shot.to; m.watch(() => { eye.copy(G.air.jet.position); }); m.fadeTo = 1; yield* m.wait(4.4); m.fail("Six o'clock. The jet went up without looking back.", 'He got away'); for (;;) yield;
}
// Rourke comes for him, with two cars.
function* taken(m, vin) {
  const { G } = m, a = G.cars.fetch('police', { x: -9, z: -288.6, yaw: -Math.PI / 2 }, 0), b = G.cars.fetch('police', { x: -1, z: -288.6, yaw: -Math.PI / 2 }, 0); for (const c of [a, b]) { c.driver = 'ai'; c.locked = c.god = c.siren = c.blue = true; }
  const run = [rails(m, a, lane([[-9, -288.6], [-32.8, -288.6, 7], [-32.8, -322.4, 6], [-22.8, -322.4]]), 15, 0), rails(m, b, lane([[-1, -288.6], [-36, -288.6, 7], [-36, -318.5]]), 15, 0)]; shot(m, [-23.5, 1.5, -331.5], [-33.6, 1.2, -313], 42, [0.05, 0.01, 0]);
  while (run.length) { for (const r of run.slice()) if (r.next().done) run.splice(run.indexOf(r), 1); yield; } for (const c of [a, b]) { c.siren = false; c.driver = null; c.parkLights = true; }
  const cop = yield* alight(m, 'rourke', a, 1), d = b.doorPoint(-1, V(0, 0, 0)), pol = G.npc.bring('police', d.x, d.z, 1.5); m.send(pol, { x: -13.1, z: -328.2, yaw: 1.2 }, 2.6); m.send(cop, { x: -12.9, z: -326.0, yaw: 2.2 }, 1.7); shot(m, [-7.6, 1.5, -323.2], [-15.6, 1.15, -326.2], 42, [-0.05, 0.01, -0.02]);
  for (let t = 7; t > 0 && cop.path; t -= m.dt) yield; yield* m.wait(0.5); G.camera.front(cop.actor, 1, 1.7); yield* m.say('rourke', 'Vincent Sorrel. Watch your head.', 0.7); shot(m, [-9.0, 1.7, -322.4], [-13.4, 1.2, -326.6], 38, [0.05, 0.01, -0.03]); yield* m.wait(2.2);
}

// The way home after it is over. The sun comes up on the way, and Mags walks out to meet her.
function* home(m, warm) {
  const { G } = m, P = G.player, hero = G.cars.hero; let mags = G.npc.cast.mags; if (mags.gone || mags.dead) mags = m.stand('mags'); G.sky.set('clear'); G.sky.setHour(6.9, false); G.sky.rate = 0.9 / C.dawnTime; for (const c of G.cars.list) if (c.role === 'traffic') c.keep = false;
  hero.god = true; hero.locked = false; G.audio.setMood(warm ? 'end' : 'sad'); m.goal('Take the car home'); m.follow(hero); let told = !warm, met = false;
  m.watch(() => {
    if (!told && P.car && P.pos.z > -75) { told = true; m.chat([['cal', 'Right at the hotel.'], 0.5, ['cal', '...I know, kid. Your other right.']]); }
    if (!met && !P.car && far(P, WALL) < 18) { met = true; m.send(mags, { x: -15.6, z: 11.3, yaw: -2.7 }, 1.4); }
  });
  yield* m.until(() => P.car || P.pos.z > -60); m.noMark(); yield* m.reach(WALL, { r: 1.3, onFoot: true }); m.goal('');
}

// The last scene, in front of the mural.
function* coda(m, lines, words, epilogue) {
  const { G } = m, P = G.player, mags = G.npc.cast.mags; hold(m); P.aimPoint = null; P.arms.hold = 0; P.arms.select(null); G.audio.setMood('end'); shot(m, [-13.2, 1.35, 15.4], [-17.2, 1.9, 8.2], 42, [-0.05, 0.015, -0.06]);
  yield* m.walkTo(WALL.x, WALL.z); P.actor.lookAt = V(-17, 2.4, 8); yield* m.turnTo(Math.PI, 3); for (let t = 7; t > 0 && mags.path; t -= m.dt) yield; if (mags.path) { mags.stop(); mags.put(-15.6, 11.3, -2.7); mags.face = -2.7; } yield* m.wait(1.8);
  for (const [who, text, h2] of lines) { if (who === 'eli') { G.camera.free(V(-16.1, 1.5, 11.6), V(-17.05, 2.5, 8), 34, V(-0.01, 0.01, -0.05)); yield* m.say('cal', text, h2 || 0.6); continue; } const a = who === 'cal' ? P.actor : mags.actor, o = who === 'cal' ? mags.actor : P.actor; P.actor.lookAt = mags.pos.clone().setY(1.7); mags.actor.lookAt = P.pos.clone().setY(1.75); G.camera.over(a, o, who === 'cal'); a.play(text.length > 14 ? 'talk' : 'idle'); yield* m.say(who, text, h2); a.play('idle'); }
  P.actor.lookAt = V(-17, 2.4, 8); shot(m, [-14.4, 1.5, 14.2], [-17, 2.2, 8], 38, [0.05, 0.03, 0.12]); yield* m.wait(2.6); yield* m.fade(0); for (const w of words) yield* m.words(w, 2.2 + w.length * 0.035); m.epilogue = epilogue;
  shot(m, [6.5, 2.3, 41], [-3, 5.5, 4], 42, [-0.12, 0.02, -0.18]); m.fadeTo = 1; yield* m.wait(1.6);
}

const ch5 = {
  title: 'Ninth Block',
  stages: [
    {
      at: { x: -13.25, z: 17.0, yaw: 1.94 }, hour: 5.6, weather: 'cloudy', kit: { pistol: 60, smg: 160 },
      setup(m) { m.G.sky.wet = 1; thin(m); },
      *run(m, again) {
        const { G } = m, P = G.player, hero = G.cars.hero, seat5 = { x: -14.9, z: 17.4, yaw: 1.9 };
        if (!m.fresh) {
          const cop = G.npc.cast.rourke; if (!cop.gone) m.send(cop, { x: 4, z: 33 }, 1.6); if (hero.wreck || hero.burn > 0) G.cars.renew(hero, m.marks.car); thin(m); yield; tidy(m); yield* lapse(m, NIGHT); tidy(m); cop.remove(); G.npc.refresh(); letGo(m);
        }
        town(m, false); hero.hp = hero.maxHp; hero.god = true; G.audio.setMood('calm'); const mags = m.stand('mags', seat5);
        if (!again) {
          hold(m); m.title('Friday, 05:36'); P.arms.select(null); shot(m, [-9.7, 1.4, 17.3], [-14.4, 1.85, 14.6], 40, [-0.05, 0.01, 0.03]); for (let t = 4; t > 0 && mags.path; t -= m.dt) yield; yield* m.wait(1.2);
          yield* m.talk(mags, [['mags', "You didn't sleep."], ['cal', 'I slept for six years.', { hold: 0.5 }], ['mags', "Bring it back, Lucia. It's due a wash on Sunday.", { front: 1.6, hold: 0.6 }]]);
        }
        m.goal("Take Eli's car"); m.follow(hero); yield* m.until(() => P.car === hero); m.noMark(); m.goal('');
      },
    },
    {
      at: { x: 0, z: -4, yaw: Math.PI }, hour: 5.65, weather: 'cloudy', kit: { pistol: 60, smg: 160 },
      setup(m) { m.G.sky.wet = 1; m.G.cars.park(m.G.cars.hero, { x: -1.9, z: 0, yaw: Math.PI }); thin(m, 0); },
      *run(m, again) {
        const { G } = m, P = G.player, hero = G.cars.hero, v = G.cars.vin, lead = lane(LEAD), loop = routePath(LOOP); hero.locked = false; hero.god = true; if (P.car !== hero) seat(m, hero); G.audio.setMood('tense'); draw(m, 'smg');
        if (!again) {
          P.frozen = true; atCoupe(m, 38); G.npc.clearOut(-5, -24, 8); yield* m.wait(1.1); yield* m.say('cal', 'Come on, Eli. Call out the turns.', 0.6);
          shot(m, [-6.3, 1.2, -31.5], [-2.9, 0.95, -25], 40, [0.02, 0.02, -0.05]); yield* climbIn(m, G.npc.bring('vin', -5.4, -21.6, 0.3), v, 1); yield* m.wait(0.3);
        } else { G.npc.cast.vin.remove(); G.npc.refresh(); }
        // away he goes, and the helicopter comes over the roofs
        thin(m, 0); v.keep = true; v.isTarget = true; v.bulletScale = C.vinBullets; v.crashScale = C.vinCrash; G.audio.play('start', v.pos, { gain: 1 }); G.air.chase(v, { at: [3, 31, 122], up: 21, back: 14, side: 8 }); drive(v, lead, C.chaseSpeed, C.vinCorner); guide(m, v);
        if (!again) { shot(m, [1.7, 0.95, -19.5], [-1.2, 6.2, -52], 48, [0, 0.02, -0.1]); yield* m.wait(2.7); G.camera.release(); G.camera.yaw = hero.yaw; P.frozen = false; G.npc.keep = null; }
        const guard = { pos: v.pos, vel: v.vel, car: v, team: 'gang', isPlayer: false, name: 'guard' }, gun = V(0, 0, 0), dir = V(0, 0, 0), stop = v.maxHp * C.vinStop; let done = false, late = false, next = 5, left = 0, gap = 0, half = false; G.audio.setMood('chase');
        m.bossOf = () => (done ? null : ["Vin's sedan", Math.max(0, (v.hp - stop) / (v.maxHp - stop))]); m.follow(v); m.countdown(C.chaseTime, () => { late = true; });
        m.chat([0.6, ['rourkec', "The light's with me. Don't shoot at it."], 3, 'buzz', 0.9, ['vinp', "That's the kid's car behind me. He kept it nice."], ['cal', 'Page forty, Vin.'], ['vinp', "You'd have done the same."], ['cal', 'I did six years not doing the same.']]);
        m.watch((dt) => {
          if (done || late) return; const d = far(P, v); if (v.hp <= stop) { done = true; v.god = true; v.burn = 0; v.hp = stop; return; } if (v.ai && v.ai.path === lead && v.ai.i > lead.length - 50) { v.ai.path = loop; v.ai.i = nearest(loop, v.pos.x, v.pos.z); }
          if (v.ai) v.ai.cruise = d > C.vinFar ? C.vinSlow : d < 13 ? C.chaseSpeed * 1.08 : C.chaseSpeed; if (!half && v.hp < v.maxHp * 0.58) { half = true; m.hush(); m.chat([['vinp', 'I paid for the flowers!'], ['cal', 'Flowers are in the book too. Tuesday. He died Wednesday.']]); }
          if (left > 0) { gap -= dt; if (gap <= 0) { gap = C.guardGap; left--; v.local(left % 2 ? 0.98 : -0.98, 1.12, -0.5, gun); dir.set(P.pos.x - gun.x, P.pos.y + 0.7 - gun.y, P.pos.z - gun.z).normalize(); G.shots.fire(guard, 'smg', gun.clone(), dir.clone(), gun.clone(), C.guardSpread, { scale: C.guardDamage }); G.fx.muzzle(gun.clone(), dir.clone(), false); G.audio.play('smg', gun, { gain: 0.75 }); } }
          else { next -= dt; if (next <= 0) { next = G.rng.span(C.guardEvery); if (d < C.guardRange && G.physics.clear(v.pos.x, 1.2, v.pos.z, P.pos.x, 1.2, P.pos.z)) left = C.guardShots; } }
        });
        const chase = 'Stop Vin: ram him or shoot his engine out'; m.goal(chase); let on = true; while (!done && !late) { if (!!P.car !== on) { on = !!P.car; m.goal(on ? chase : 'Get back in a car, or stop him on foot'); } yield; } if (late) yield* tooLate(m);
        // the engine is finished but the car is still rolling: it limps on to the airfield
        m.stopClock(); m.bossOf = null; G.hud.boss(null); m.hush(); G.audio.play('bump', v.pos, { gain: 1.2 }); G.fx.sparks({ x: v.pos.x, y: 0.6, z: v.pos.z }, 0, 1, 0, 16, 7); G.audio.setMood('tense');
        const road = limp(v.ai ? v.ai.path : loop, v.ai ? v.ai.i : 0); drive(v, road.path, C.limpSpeed, C.limpCorner); m.follow(v); steam(m, v, 0.07); G.air.engines = 1; m.goal('His engine is going. Stay with him'); m.chat([0.7, ['vinp', 'No. No, no, no. Come on!'], 2.5, ['rourkec', "He's making for the jet. Stay on him."]]);
        for (let t = C.limpTime; t > 0 && v.ai.i < road.turn; t -= m.dt) { v.ai.cruise = far(P, v) > 40 ? C.limpSpeed * 0.65 : C.limpSpeed; yield; }
        // beside the jet: the pilot sees the light on him, and shuts the door
        P.frozen = true; P.shield = 30; m.noMark(); m.goal(''); m.hush(); if (v.ai.i < road.turn) { G.cars.park(v, { x: -30, z: -307, yaw: Math.PI }); v.vel.set(0, 0, -7); } const pilot = G.npc.bring('pilot', -10.7, -327.5, 0, 'wait'); pilot.actor.lookAt = v.pos;
        shot(m, [-35.2, 1.25, -331], [v.pos.x, 0.95, v.pos.z], 44); const eye = G.camera.shot.to; yield* rails(m, v, lane(DOCK), Math.max(7, Math.min(v.speed, C.limpCorner + 2)), 0, (c) => eye.set(c.pos.x, 0.95, c.pos.z)); v.driver = null; v.parkLights = true; v.pitchV += 1.1; G.audio.play('bump', v.pos, { gain: 0.8 }); yield* m.wait(0.8);
        shot(m, [-14.9, 1.4, -323.4], [-10.6, 1.75, -329.4], 40, [0.02, 0.01, -0.03]); pilot.actor.lookAt = null; G.audio.setMood(null); yield* m.wait(0.5); m.send(pilot, { x: -10.75, z: -328.95 }, 2.6); yield* m.wait(0.85); shot(m, [-13.8, 1.35, -323.2], [-17.3, 1.0, -326.4], 38, [0.02, 0, -0.02]); pilot.remove(); G.npc.refresh(); G.audio.play('room_door', { x: -10.7, y: 2, z: -330 }, { gain: 1.2, rate: 0.7, delay: 0.5 });
        const vin = yield* alight(m, 'vin', v, 1); G.air.open(false); m.send(vin, { ...JET.out, yaw: Math.PI }, 1.9); shot(m, [-14.7, 1.5, -323.9], [-11.0, 1.8, -329.0], 40, [0.03, 0, -0.03]); for (let t = 5; t > 0 && vin.path; t -= m.dt) yield; yield* m.wait(0.3); G.audio.play('thud', vin.pos, { gain: 0.9 }); G.audio.play('thud', vin.pos, { gain: 0.8, delay: 0.3 }); yield* m.say('vin', 'Open the door! I pay you! I pay all of you!', 0.5); G.air.engines = 0;
        letGo(m); m.goal('Go to him'); yield* m.reach(JET.stand, { r: 1.2, onFoot: true }); m.goal('');
      },
    },
    {
      at: { ...JET.stand, yaw: 2.62 }, hour: 5.95, weather: 'cloudy', kit: { pistol: 45 },
      *run(m) {
        const { G } = m, P = G.player, vin = m.fresh ? wreckage(m) : G.npc.cast.vin, light = G.air.heli.follow, hero = G.cars.hero; thin(m, 0); steam(m, G.cars.vin); if (P.car !== hero) G.cars.renew(hero, JET.hero); if (light) Object.assign(light, { who: vin, up: 34, back: 24, side: 12 }); G.audio.setMood('sad'); const gun = P.arms.own.pistol.has ? 'pistol' : P.arms.own.smg.has ? 'smg' : 'shotgun'; hold(m, Math.atan2(vin.pos.x - P.pos.x, vin.pos.z - P.pos.z)); draw(m, gun); P.aimPoint = V(vin.pos.x, 1.4, vin.pos.z);
        shot(m, [-16.6, 1.2, -320.2], [-11.7, 1.4, -327.8], 38, [-0.05, 0.02, -0.03]); yield* m.wait(2.8); vin.face = Math.atan2(P.pos.x - vin.pos.x, P.pos.z - vin.pos.z); yield* m.wait(1.4); P.frozen = false;
        yield* m.talk(vin, [
          ['vin', '...Well. You always could drive.', { front: 1.9 }], ['vin', "Go on, then. I'd want it to be you."], ['cal', 'He was twenty-three.', { front: 1.7, hold: 0.5 }],
          ['vin', 'I told him to give me the book. I counted to three, Lucia. Nobody ever makes me get to three.', { front: 1.7 }], ['vin', 'So count.', { front: 1.35, hold: 0.9 }],
        ], { armed: true, gap: 3.1 });
        P.aimPoint = V(vin.pos.x, 1.4, vin.pos.z); hold(m, Math.atan2(vin.pos.x - P.pos.x, vin.pos.z - P.pos.z)); vin.actor.lookAt = P.pos.clone().setY(1.7); G.camera.over(vin.actor, P.actor, false); const k = yield* m.choose('Count to three', 'Call Rourke');
        if (k === 0) {
          G.audio.setMood(null); G.camera.front(P.actor, 1, 1.35); yield* m.say('cal', 'One.', 0.9); G.camera.front(vin.actor, -1, 1.35); yield* m.say('cal', 'Two.', 1.1); G.fade = 0; m.fadeTo = 0; G.audio.play(gun, null, { gain: 1 }); vin.die(V(vin.pos.x - P.pos.x, 0, vin.pos.z - P.pos.z).normalize(), null); yield* m.wait(3);
          P.aimPoint = null; P.arms.hold = 0; G.camera.front(P.actor, -1, 1.7); m.fadeTo = 1; yield* m.wait(1.8); G.air.depart(); yield* m.wait(1.2); P.arms.select(null); shot(m, [-10.4, 1.1, -320.6], [-14.5, 4.2, -327], 50, [0.02, 0.06, 0.02]); yield* m.wait(3); letGo(m); yield* home(m, false);
          yield* coda(m, [['mags', 'Is it done?'], ['cal', "It's done."], ['mags', 'You hungry?'], ['cal', 'No.', 0.5], ['mags', 'No. Vin used to say that too. After.', 1], ['eli', 'Full tank. Always.', 1.4]], ['Detective Rourke filed the ledger.', 'The man it named never stood trial.', 'Lucia Reyne left before the plates were cold.'], 'The man it named never stood trial. Lucia Reyne left before the plates were cold.'); m.ending = 'A';
        } else {
          P.aimPoint = null; P.arms.hold = 0; P.arms.select(null); yield* m.wait(0.6); P.actor.play('phone'); G.camera.front(P.actor, 1, 1.6); yield* m.wait(0.8); yield* m.say('cal', "He's at the jet. He's not going anywhere."); P.actor.play('phone'); G.camera.front(vin.actor, -1, 1.7); yield* m.say('rourkec', 'You could have.', 0.5);
          G.camera.front(P.actor, -1, 1.3); yield* m.say('cal', 'He washed that car every Sunday.', 0.3); P.actor.play('phone'); yield* m.say('rourkec', "I don't follow.", 0.3); G.camera.front(P.actor, 1, 1.2); yield* m.say('cal', "You don't do that for somebody you think isn't coming back.", 1.2); P.actor.play('idle'); vin.actor.play('kneel'); vin.actor.lookAt = null; yield* taken(m, vin); letGo(m); yield* home(m, true);
          yield* coda(m, [['mags', "I set two plates. You're late."], ['cal', 'One day.', 0.5], ['mags', "One day's nothing. Sit.", 0.9], ['eli', 'Full tank. Always.', 1.4]], ['Vincent Sorrel was convicted on forty-one counts.', 'It took two years and seven months. Lucia was there every day.', 'On Sundays she washed the car.'], 'It took two years and seven months. Lucia was there every day. On Sundays she washed the car.'); m.ending = 'B';
        }
      },
    },
  ],
};

export const CHAPTERS = [ch1, ch2, ch3, ch4, ch5];

// ================================================================ between chapters
const START = [null,
  { at: 'range', goal: 'When you are ready: the yard behind the garage', lapse: { hour: 18.5, weather: 'cloudy', time: 11, view: [[13.7, 1.0, 13.6], [8.6, 2.0, 13.0], 44, [-0.02, 0.012, -0.03]], yaw: Math.PI / 2, first: (m) => m.setBottles() } },
  { at: { x: 26.4, z: 13.6 }, goal: 'When it rains: the locker behind the garage', lapse: { hour: 22.5, weather: 'rain', time: 14, view: [[30.3, 1.2, 14.9], [25.0, 1.75, 13.9], 46, [-0.02, 0.012, -0.02]], yaw: -2.2 } },
  { at: 'stash', goal: 'The lot' }, { at: 'spawn', goal: 'The coupe' }];
const CHATTER = {
  mags: { 1: [[['mags', 'You eaten? You look like a coat with nobody in it.']], [['mags', 'He talked about you like you were coming back Tuesday. Every single week.']], [['mags', 'Vin was in here the night it happened. Paid cash. Never looked at me once.']]],
    2: [[['mags', "There's rain coming. My knee says so, and my knee doesn't lie."], ['cal', 'Everybody else does.']], [['mags', 'That phone rang twice yesterday. Nobody has rung that phone in ten years.']], [['mags', 'He borrowed my big thermos. Eli. If you see it, I want it back.']]],
    5: [[['mags', "Plate's on the counter. Don't you dare wash it."]], [['mags', 'The thermos is on the shelf. With the good cups.']], [['mags', 'Go on. Drive it round the block. He would want to hear it run.']]] },
  vin: { 1: [[['vin', 'Toolbox. Bottles. Go on, before the light goes.']], [['vin', 'If you want to stand about, stand about somewhere cheaper.'], ['cal', 'You used to be funnier.']]], 2: [[['vin', 'When it rains, Lucia. Not before.']], [['vin', 'Sleep in the car if you have to. You always liked that car.']]] },
  mural: [[['cal', 'They got your nose wrong, kid.']], [['cal', "You'd have hated the colours."]], [['cal', 'Full tank. I checked.']]],
};

export const ROAM = {
  *run(m, next) {
    const { G } = m, P = G.player, R = G.room, n = m.nextUp, go = next && START[n], over = n >= CHAPTERS.length; town(m, n < 3); G.audio.setMood(null); if (n > 0) R.taken = true; const turn = {}, spots = [], room = things(m), line = (key, list) => { const k = turn[key] || 0; turn[key] = k + 1; m.chat(list[k % list.length]); };
    if (go) { spots.push({ at: m.at(go.at), text: 'Start "' + next.title + '"', go: true }); m.goal(go.goal); }
    if (CHATTER.mags[n]) spots.push({ at: G.npc.cast.mags, text: 'Talk to Mags', say: () => line('mags', CHATTER.mags[n]) }); if (n < 3 && CHATTER.vin[n]) spots.push({ at: G.npc.cast.vin, text: 'Talk to Vin', say: () => line('vin', CHATTER.vin[n]) });
    spots.push({ at: { x: -17, z: 9.4 }, text: 'Look at the mural', say: () => line('mural', CHATTER.mural) }, { at: GARAGE, r: 1.8, text: "Go up to Eli's room", k: 'door' });
    const due = go ? next.stages[0].hour : null;
    for (;;) {
      if (due !== null && G.sky.running) { const left = (due - G.sky.hour + 24) % 24; if (left < 0.05 || left > 14) G.sky.running = false; }      // the evening waits for you
      if (go && !m.mark && !R.inside) m.point(go.at); let best = null, bd = 2.2; for (const s of R.inside ? room : spots) { const d = far(P, s.at); if (d < bd && d < (s.r || 2.2)) { bd = d; best = s; } } m.useAt = best && !m.talking ? { at: best.at.pos || best.at, text: best.text, r: 2.2 } : null;
      if (m.useAt && m.used()) { if (best.go) { m.useAt = null; m.noMark(); m.goal(''); if (go.lapse) { if (go.lapse.first) go.lapse.first(m); yield* lapse(m, go.lapse); letGo(m); } m.begin(n, P.arms.snapshot(), true); return; }
        if (best.k === 'door') { m.useAt = null; m.noMark(); m.hush(); yield* door(m, !R.inside); } else if (best.k === 'bed') { m.useAt = null; P.frozen = true; yield* m.fade(0); G.sky.setHour(G.sky.night < 0.5 ? 22 : 8, true); yield* m.wait(0.8); m.fadeTo = 1; P.frozen = false; }
        else if (best.k === 'wardrobe' && over) { P.actor.mask(!P.actor.masked); G.audio.play('soft', null, { gain: 0.4 }); } else best.say(); }
      yield;
    }
  },
};

