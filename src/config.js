// Every tuning value in the game lives here. Units: metres, seconds, degrees unless a name says otherwise.
export const SEED = 90210;                       // one seed drives all randomness
export const GAME_TITLE = 'NINTH BLOCK';

export const LOOP = {
  maxDelta: 0.1,                                 // longer frames are clamped, so a stall never teleports anyone
  subStep: 1 / 60,                               // simulation never advances by more than this in one go
  maxSubSteps: 6,
};

export const FLOW = {
  failSpeed: 0.3,                                // how fast the world runs behind the mission failed message
  scaleDelay: 2.5, scaleHold: 8, scaleHoldMax: 90, // seconds before the resolution is adjusted, and before it is raised again
};

export const RENDER = {
  maxPixelRatio: 1.25,
  msaaSamples: 4,
  minScale: 0.6, maxScale: 1.0,                  // dynamic resolution
  scaleStep: 0.1,
  targetMs: 16.7, slowMs: 19.5, fastMs: 14.0,    // average frame time thresholds for changing the scale
  adaptInterval: 1.5,
  fov: 62, near: 0.12, far: 1100,
  shadowSize: 2048, shadowHalf: 44, shadowDepth: 170, shadowBias: -0.00035, shadowNormalBias: 0.045,
  budget: { triangles: 120000, drawCalls: 120, glbMb: 15 },
};

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], walk: ['KeyC', 'ControlLeft'], jump: ['Space'], use: ['KeyE'], car: ['KeyF'],
  reload: ['KeyR'], holster: ['KeyH', 'Digit0'], weapon1: ['Digit1'], weapon2: ['Digit2'], weapon3: ['Digit3'],
  horn: ['KeyG'], radio: ['KeyQ'], next: ['Enter', 'Space', 'KeyE'], pause: ['Escape', 'KeyP'], retry: ['Enter'], stats: ['F3'], map: ['KeyM'], movie: ['KeyV'],
};
export const LOOK = { base: 0.0022, sensitivity: 0.0022, aimFactor: 0.62, invertY: false, wheelDeadzone: 8 };

// ---------------------------------------------------------------- the block
export const BLOCK = {
  half: 60, ringIn: 36, ringOut: 48, midHalf: 4, closedHalf: 6,
  curbHeight: 0.15, lotHeight: 0.16,
  innerCorner: { c: 31, r: 5 }, midCorner: { x: 7, z: 33, r: 3 }, outerCorner: { c: 39, r: 9 },
  playerLimit: 57,                               // anyone past this is put back on the street
  fallLimit: -3,
  extraProps: [                                  // props that are placed here and not in the city file: [prop, x, z, yaw degrees, metres above the ground]
    ['stopsign', 5.2, -34.2, 0], ['stopsign', -5.2, 34.2, 180], ['cart', 6.0, -27.0, -90],
    ['trash', -21.6, -8.6, 10], ['trash', 25.6, -9.0, 80], ['trash', -27.0, 20.3, 40], ['trash', 13.9, 6.4, 25],
    ['shrine', -17, 8.25, 180], ['cardbox', -20.2, 9.4, 40], ['cardbox', 8.0, 16.2, 15],
    ['toolbox', 8.6, 14.42, 100, 0.94], ['locker', 26.5, 15.72, 180], ['thermos', 9.62, 20.52, 30, 0.94], ['counter', -18.0, 16.9, 180],
    ['walllamp', 13, 19.6, -90, 4.1], ['walllamp', 13, 26.6, -90, 4.1], ['walllamp', 18.6, 16, 180, 4.1], ['walllamp', 25.6, 9, 0, 4.0],
    ['walllamp', -21.2, 8, 0, 6.6], ['walllamp', -12.9, 8, 0, 6.6], ['walllamp', -18.2, 19.5, 180, 3.25],
    ['hydrant', -35.3, -33.0, 0],
  ],
  lanes: {
    inner: { at: 40.1, corner: 31, dir: 1 },     // dir 1 is clockwise seen from above
    outer: { at: 43.9, corner: 33, dir: -1 },
    chase: { at: 41.2, corner: 31, dir: 1 },
  },
  crossings: [-7.6, 7.6], crossingHalf: 1.7,
};

// the city that starts where the block's north street ends
export const CITY = {
  gate: -50, gateHalf: 6.2, edge: -62,           // the ground map takes over in the north street here, and everywhere beyond the last houses here
  waterLevel: -7.76, windowGlow: 1.25, fog: 0.55, // fog: how much of the block's haze is left, so the city can be seen
  treeNear: 46, farLeaves: 5, farGrow: 2.05, bushBelow: 2.3, lampView: 130,
  keepProps: 44,                                 // barriers and cones beyond this many metres north are cleared away: the street is open
};

export const WORLD = {
  splitAbove: 2500,                              // static materials with more triangles than this are split into four culled quarters
  mapMinHeight: 3, gravity: 13, bounce: 0.32, bounceSound: 2.2, slide: 2.6, spinDrag: 5,
  casings: 24, casingLife: 9, jetTime: 110, powerRate: 0.9,
  // things a car, a bullet or a foot can knock loose: radius, how far they fly, sound, speed needed, kickable on foot
  loose: {
    bin: { r: 0.34, fly: 0.95, sound: 'tin', need: 2.0, kick: false }, cone: { r: 0.22, fly: 1.1, sound: 'soft', need: 0.5, kick: true },
    cardbox: { r: 0.32, fly: 1.1, sound: 'soft', need: 0.5, kick: true }, hydrant: { r: 0.22, fly: 0.7, sound: 'crash', need: 6.0, kick: false },
    meter: { r: 0.14, fly: 0.9, sound: 'tin', need: 4.0, kick: false }, newsbox: { r: 0.32, fly: 0.85, sound: 'tin', need: 4.0, kick: false },
    mailbox: { r: 0.36, fly: 0.75, sound: 'crash', need: 5.0, kick: false }, stopsign: { r: 0.12, fly: 0.8, sound: 'tin', need: 3.5, kick: false },
  },
};

// Poly Haven's street furniture: [what, x, north, turned by (0 faces south, 90 east), lifted by, lying down]
export const STREET = {
  far: 95,                                       // not drawn beyond this
  loose: {                                       // like WORLD.loose
    can: { r: 0.42, fly: 0.9, sound: 'tin', need: 2.2 }, rust: { r: 0.42, fly: 0.9, sound: 'tin', need: 2.2 }, barrel: { r: 0.34, fly: 0.7, sound: 'crash', need: 3 }, bag: { r: 0.3, fly: 0.8, sound: 'soft', need: 0.8, kick: true },
    tyre: { r: 0.32, fly: 0.9, sound: 'soft', need: 1 }, jerry: { r: 0.2, fly: 1, sound: 'tin', need: 0.6, kick: true }, basket: { r: 0.24, fly: 1.1, sound: 'soft', need: 0.5, kick: true }, crate: { r: 0.42, fly: 0.9, sound: 'thud', need: 1.5 },
    bench: { r: 0.55, fly: 0.55, sound: 'thud', need: 5 }, seats: { r: 0.8, fly: 0.7, sound: 'tin', need: 3 },
    // street2.pack
    wetsign: { r: 0.2, fly: 1.1, sound: 'soft', need: 0.5, kick: true }, chair: { r: 0.32, fly: 1.0, sound: 'soft', need: 0.6, kick: true }, crate2: { r: 0.26, fly: 1.1, sound: 'soft', need: 0.5, kick: true },
    drum: { r: 0.3, fly: 0.7, sound: 'crash', need: 3 }, propane: { r: 0.17, fly: 0.9, sound: 'tin', need: 2 }, lpg: { r: 0.2, fly: 0.85, sound: 'tin', need: 2.2 }, cement: { r: 0.3, fly: 0.4, sound: 'soft', need: 1.6 },
    tote: { r: 0.3, fly: 1.0, sound: 'soft', need: 0.6, kick: true }, barrel3: { r: 0.32, fly: 0.7, sound: 'crash', need: 3 },
  },
  things: [
    // the garage
    ['cover', 9.3, 4.3, 90], ['tyre', 14.0, 5.35, 0, 0, 1], ['tyre', 14.03, 5.3, 40, 0.166, 1], ['tyre', 13.98, 5.37, 80, 0.332, 1], ['tyre', 13.35, 5.62, 72], ['barrel', 12.8, 5.5, 20], ['barrel', 12.2, 5.55, 130], ['jerry', 12.5, 5.0, 40],
    // the diner, and the bus stop behind it
    ['seats', -7.9, -25.0, 90], ['seats', -8.1, -28.4, 78], ['can', -9.6, -30.3, 90], ['rust', -23.4, -31.0, 0], ['bag', -22.5, -31.0, 20], ['bag', -21.95, -31.15, 130], ['basket', -20.9, -30.8, 8], ['basket', -20.92, -30.8, -6, 0.262], ['bench', -13.6, -31.0, 0], ['bench', -27.5, -25.5, -90],
    // in front of the offices
    ['bench', 8.1, 16.2, -90], ['can', 8.25, 14.4, -90], ['box1', 8.45, 8.3, -90],
    // the fairground
    ['picnic', -29.3, 117.3, 90], ['picnic', -18.2, 117.2, 80], ['can', -26.5, 124.5, 90], ['can', -17.4, 124.5, -90],
    // the fuel station
    ['barrel', -11.2, 156.5, 0], ['barrel', -11.2, 155.8, 60], ['barrel', -11.85, 156.15, 200], ['tyre', -11.3, 154.4, 10, 0, 1], ['tyre', -11.27, 154.42, 70, 0.166, 1], ['tyre', -11.32, 154.38, 33, 0.332, 1], ['jerry', -11.95, 155.3, 80], ['rust', -14.6, 163.9, 0], ['crate', -13.4, 164.0, 10],
    // the cafe on the square
    ['seats', 42.0, 162.5, 20], ['seats', 48.8, 162.6, -30], ['seats', 45.2, 166.2, 75], ['seats', 50.4, 167.3, 10], ['trough', 43.6, 159.95, 180], ['trough', 48.2, 159.95, 180], ['can', 51.0, 160.0, 180], ['planter', 33.4, 173.4, 90], ['planter', 33.4, 166.2, 90],
    // the square south of the buses
    ['bench', 6.2, 222.3, 180], ['bench', 8.4, 222.3, 180], ['can', 7.3, 222.4, 180], ['trough', 4.2, 222.5, 180], ['seats', 8.0, 214.0, 15], ['seats', 12.8, 213.2, -40], ['seats', 10.2, 210.0, 60], ['planter', 16.9, 222.5, 180], ['box2', 17.4, 216.5, -90],
    ['bench', 6.0, 231.5, 0], ['bench', 8.4, 231.5, 0], ['can', 7.2, 231.6, 0], ['bench', 27.6, 231.2, 0], ['can', 29.0, 231.3, 0], ['bag', 29.75, 231.35, 40],
    // the airfield
    ['barrel', -12.3, 322.1, 0], ['barrel', -11.65, 322.2, 70], ['jerry', -12.0, 322.75, 30],
    // street2.pack: the garage, the diner door and its back, the fuel station, the airfield
    ['cement', 14.9, 5.5, 10], ['cement', 14.92, 5.5, 4, 0.178],
    ['wetsign', -9.7, -26.6, 30], ['chair', -18.5, -30.6, 170], ['crate2', -17.5, -31.0, 5], ['crate2', -17.52, -31.0, -8, 0.254], ['tote', -15.4, -31.0, 12],
    ['lpg', -12.0, 157.3, 0], ['lpg', -12.45, 157.15, 40], ['propane', -12.9, 156.6, 0], ['drum', -12.7, 164.0, 15], ['longcrate', -15.9, 164.0, 90], ['barrel3', -11.85, 164.1, 0],
    ['generator', -10.9, 324.3, 90], ['drum', -11.0, 322.25, 30], ['longcrate', -12.1, 323.7, 0], ['cement', -10.6, 323.4, 70],
    ['milcrate', -9.3, 325.4, 90], ['milcrate', -9.32, 325.4, 92, 0.465], ['case', -9.1, 323.0, 20],
  ],
};

export const NAV = { cell: 1, inflate: 0.42, roadCost: 5, crossingCost: 1.6, walkCost: 1, maxExpand: 9000 };

// ---------------------------------------------------------------- time of day and weather
export const DAY = {
  startHour: 17.1, minutesPerHour: 1.0,          // one game hour takes this many real minutes
  sunTilt: 0.42,                                 // how far the sun path leans south
  sunrise: 5.5, sunset: 19.4, minElevation: 0.13, // the light never drops lower than this, so shadows stay on the map
  driftRate: 0.45,                               // hours per second when a mission nudges the clock forward
  hemi: 0.42, ambient: 0.98,
  envInterval: 2.5, envLapse: 0.5, envHourStep: 0.10,           // how often the reflection map is refreshed
  // hour: sun colour, sun strength, zenith, horizon, ground bounce, fog density, exposure, night factor, sky light
  keys: [
    { h: 0.0, sun: 0x9db4e0, s: 0.80, zen: 0x0c1224, hor: 0x2d3554, gnd: 0x1d1c22, fog: 0.0060, exp: 1.52, night: 1.0, sky: 2.00 },
    { h: 4.6, sun: 0x9db4e0, s: 0.70, zen: 0x0e1428, hor: 0x333a58, gnd: 0x1e1e24, fog: 0.0066, exp: 1.50, night: 1.0, sky: 1.95 },
    { h: 5.7, sun: 0xff9c66, s: 0.40, zen: 0x2a395a, hor: 0xb0745f, gnd: 0x332b28, fog: 0.0072, exp: 1.36, night: 0.75, sky: 1.70 },
    { h: 6.8, sun: 0xffb27a, s: 2.0, zen: 0x3f638f, hor: 0xe7b48a, gnd: 0x5a4c42, fog: 0.0062, exp: 1.22, night: 0.12, sky: 1.70 },
    { h: 9.0, sun: 0xffe2bd, s: 3.3, zen: 0x3a70b4, hor: 0xb9cfe2, gnd: 0x6d665c, fog: 0.0040, exp: 1.16, night: 0.0, sky: 1.75 },
    { h: 13.0, sun: 0xfff3df, s: 3.8, zen: 0x2f69b8, hor: 0xb4cce4, gnd: 0x74705f, fog: 0.0036, exp: 1.10, night: 0.0, sky: 1.75 },
    { h: 16.5, sun: 0xffdca6, s: 3.3, zen: 0x3a6cac, hor: 0xd6cdb8, gnd: 0x75664f, fog: 0.0042, exp: 1.18, night: 0.0, sky: 1.80 },
    { h: 18.2, sun: 0xffa35c, s: 2.6, zen: 0x3c5888, hor: 0xf0a56a, gnd: 0x66503c, fog: 0.0055, exp: 1.22, night: 0.14, sky: 1.80 },
    { h: 19.2, sun: 0xff9468, s: 0.60, zen: 0x2d3a60, hor: 0xb0705e, gnd: 0x3c3236, fog: 0.0062, exp: 1.36, night: 0.72, sky: 1.95 },
    { h: 20.2, sun: 0x9db4e0, s: 0.60, zen: 0x111a34, hor: 0x3c3f60, gnd: 0x1f1e26, fog: 0.0060, exp: 1.50, night: 1.0, sky: 1.95 },
    { h: 24.0, sun: 0x9db4e0, s: 0.80, zen: 0x0c1224, hor: 0x2d3554, gnd: 0x1d1c22, fog: 0.0060, exp: 1.52, night: 1.0, sky: 2.00 },
  ],
};
export const WEATHER = {
  // cloud cover, sun multiplier, extra fog, rain amount, lightning flashes per minute
  states: {
    clear: { cloud: 0.32, sun: 1.0, fog: 0.0, rain: 0.0, bolts: 0 },
    cloudy: { cloud: 0.78, sun: 0.42, fog: 0.0015, rain: 0.0, bolts: 0 },
    rain: { cloud: 0.94, sun: 0.16, fog: 0.0050, rain: 0.75, bolts: 0 },
    storm: { cloud: 1.0, sun: 0.10, fog: 0.0065, rain: 1.0, bolts: 8 },
  },
  blendTime: 9, wetUp: 0.10, wetDown: 0.018,     // wetness gained and lost per second
  free: ['clear', 'clear', 'cloudy', 'rain', 'clear', 'cloudy', 'storm'], freeMin: 110, freeMax: 200,
  drops: 1500, dropBox: [26, 15, 26], dropSpeed: 15, dropLength: 0.42,
  splashRate: 90, splashRadius: 11,
  boltFlash: 7, thunderSpeed: 340, boltMin: 250, boltMax: 1500,
};
export const LAMPS = {
  pool: 6, intensity: 34, color: 0xffc27a, distance: 17, decay: 1.8, height: 6.2, fade: 0.35, refresh: 0.25,
  keyPower: 1.35, keyColor: 0xffe8d6, keyDist: 4.2, keyAhead: 0.95, keySide: 0.8, keyUp: 0.42,   // soft light on a face in night close-ups
  cutDist: 7, haloSize: 1.5, haloStrength: 0.75, groundSize: 11, groundStrength: 0.20, wallPower: 0.62, wallHalo: 0.55, wallGround: 0.75,
  backup: [-16.9, 2.75, 19.25, 0xff9a4a, 0.3],   // battery lamp on the diner wall, on while the power is out
  // light that spills out of shop windows: x, y, z, colour, strength compared with a street lamp
  shops: [[-22.6, 2.2, 18.7, 0xff9a58, 0.5], [-13.6, 2.2, 18.7, 0xff9a58, 0.5], [-10.2, 2.2, 24.4, 0xff9a58, 0.55], [-10.6, 2.7, -1.6, 0xffd08a, 0.5], [-10.6, 2.7, 3.4, 0xffd08a, 0.45], [-4.3, 3.0, -17.8, 0xffb27a, 0.6], [7.2, 3.0, -15.5, 0xcfe0ff, 0.45], [7.2, 3.0, -25.5, 0xcfe0ff, 0.45], [14.2, 3.0, 1.6, 0xffdf9e, 0.5], [25.3, 3.0, 14.7, 0xffc27a, 0.42]],
};
export const EMISSIVE = { window: 1.35, office: 1.0, shopDay: 0.28, shopNight: 1.35, signsDay: 0.35, signsNight: 2.1, paletteDay: 0.6, paletteNight: 2.0 };
export const POST = {
  bloomThreshold: 1.05, bloomKnee: 0.6, bloomStrength: 0.36, bloomLevels: 5,
  vignette: 0.30, grain: 0.022, movieGrain: 0.075, saturation: 1.06, contrast: 1.045, aberration: 0.0011,      // movieGrain: movie mode (V) turns the grain up
  nightTint: [0.93, 0.98, 1.10], dayTint: [1.02, 1.0, 0.975], lowHealth: 38,
};

// ---------------------------------------------------------------- people
export const BODY = {
  phoneAt: [-0.101, 1.592, 0.024], phoneDown: [0.13, -0.80, 0.52],   // a phone at the ear, and which way its lower end points
  radius: 0.30, height: 1.78, headY: 1.66, headR: 0.135, chestY: 1.28, torsoR: 0.27, legsR: 0.24, stepUp: 0.36,
  blendRate: 9, turnRate: 11, animFar: 34, animFarEvery: 3, eyeHeight: 1.62,
  walkFrom: 0.12, walkFull: 0.9, runFrom: 1.9, runFull: 3.3,
  detailFar: 11,                                 // beyond this many metres the lighter body from Blender is drawn
  hipTurn: 1.2,                                  // how far the hips turn away from the chest when walking sideways
  strideGain: 0.11, strideMax: 0.30,             // sprinting lengthens the stride instead of only speeding the legs up
  shadowDist: 30, corpseTime: 34, jawOpen: 7.5, jawPlayer: 0.6, jawRate: 13, lookMax: 62,
};
export const PLAYER = {
  hp: 100, armor: 0,
  infiniteHealth: true,                          // hits still flash and shake, but health never goes down. Set to false for the normal game below.
  cannotDie: true, minHp: 20,                    // Lucia can be hurt but never killed: health stops at minHp. Set cannotDie to false to play with the risk.
  walk: 1.55, run: 3.9, sprint: 6.5, aimMove: 1.9, accel: 26, airAccel: 6, friction: 13,
  jumpSpeed: 5.0, gravity: 15.5, coyote: 0.10, jumpBuffer: 0.12, hardLanding: 9.5, fallDamage: 11,
  stamina: 100, sprintCost: 15, jumpCost: 7, staminaRegen: 17, staminaDelay: 0.8, sprintMin: 14,
  regenDelay: 6.5, regenRate: 7, regenTo: 55, useRange: 2.3, carRange: 3.4, pickupRange: 1.25,
  spawnShield: 1.6, stepWalk: 0.72, stepRun: 1.28,
};
export const CAMERA = {
  dist: 3.55, height: 1.52, side: 0.46, aimDist: 1.75, aimSide: 0.52, aimHeight: 1.56, aimFov: 46, sprintFov: 67,
  thin: 0.32,                                    // the camera passes posts thinner than this instead of jumping forward
  minPitch: -58, maxPitch: 62, follow: 16, zoomRate: 9, radius: 0.24, minDist: 0.55, hideBelow: 0.75,
  carDist: 6.9, carHeight: 1.75, carPitch: 9, carFov: 64, carFovFast: 78, carRecentre: 2.1, carRecentreDelay: 1.3, carSwing: 3.0,
  shakeDecay: 1.7, shakeAngle: 3.6, shakeMove: 0.10, recoilSpring: 150, recoilDamp: 19,
  recoilKick: 16, recoilKeep: 0.30,              // spring impulse per degree of recoil, and the part of it that stays
  blendTime: 0.8, driftMax: 30, creepMax: 9, talkFov: 34, talkBack: 0.72, talkDist: 1.75, talkSide: 0.42, letterbox: 0.105,
};

// ---------------------------------------------------------------- guns
// recoil: up/side degrees of camera kick, back metres of gun travel, flip degrees of muzzle rise, shake 0..1
export const GUNS = {
  scale: 1.10, flashTime: 0.045, flashLight: 26, flashDist: 11, range: 130, tracerEvery: 3, tracerSpeed: 240,
  aimHold: 1.1, dryDelay: 0.22, swapTime: 0.42, casingLife: 9, casings: 48, bulletHoles: 140,
  carSpread: 1.3, carBloom: 0.7,           // out of a car window: degrees on top of the gun's own spread, share of the bloom
  headshot: 2.6, limb: 0.7, knock: 2.2, hitMarker: 0.18, spreadRecover: 5.5, noiseRadius: 42,
  spring: { k: 340, d: 26 },
  pistol: { name: 'Vesper 9', slot: 1, auto: false, rate: 0.135, damage: 34, pellets: 1, mag: 15, reload: 1.45, spread: 0.55, hipSpread: 1.7, bloom: 0.55, bloomMax: 2.8,
    up: 1.25, side: 0.45, back: 0.050, flip: 11, shake: 0.20, zoom: 1.0, spare: 60, maxSpare: 120, casing: true, carUse: true },
  smg: { name: 'Kite .45', slot: 2, auto: true, rate: 0.077, damage: 19, pellets: 1, mag: 32, reload: 1.95, spread: 0.75, hipSpread: 2.4, bloom: 0.36, bloomMax: 3.6,
    up: 0.62, side: 0.42, back: 0.026, flip: 3.6, shake: 0.13, zoom: 1.0, spare: 128, maxSpare: 256, casing: true, carUse: true },
  shotgun: { name: 'Halden 12', slot: 3, auto: false, rate: 0.82, damage: 13, pellets: 9, mag: 6, reload: 0.52, shells: true, spread: 2.5, hipSpread: 3.5, bloom: 0.6, bloomMax: 1.5,
    up: 4.6, side: 1.0, back: 0.105, flip: 15, shake: 0.55, zoom: 0.96, spare: 30, maxSpare: 48, casing: false, pump: 0.42, falloff: 18, carUse: false },
};
// where the gun sits relative to the body while aiming, held ready, and running: [x, y, z, pitch, yaw, roll]
export const HOLD = {
  pistol: { aim: [-0.045, 1.435, 0.50, 0, 0, 0], ready: [-0.10, 1.12, 0.30, 48, 26, 8], run: [-0.15, 1.17, 0.24, -30, 24, 0],
    grip: [-0.014, -0.022, -0.070, 0.0, -0.30, 1.0], fore: [0.030, -0.040, -0.052, -0.42, 0.20, 1.0], foreThumb: [0.35, 1, 0.1], mag: [0.02, -0.16, 0.0] },
  smg: { aim: [-0.125, 1.375, 0.300, 0, 2, 0], ready: [-0.13, 1.15, 0.24, 36, 30, 6], run: [-0.13, 1.19, 0.22, -26, 34, 4],
    grip: [-0.014, -0.022, -0.070, 0.0, -0.30, 1.0], fore: [0.034, -0.052, -0.052, -0.38, 0.30, 1.0], foreThumb: [0.75, 1, 0.1], mag: [0.02, -0.19, 0.03] },
  shotgun: { aim: [-0.130, 1.372, 0.255, 0, 2, 0], ready: [-0.13, 1.14, 0.20, 34, 32, 6], run: [-0.13, 1.18, 0.18, -26, 36, 4],
    grip: [-0.014, -0.022, -0.070, 0.0, -0.34, 1.0], fore: [0.038, -0.050, -0.060, -0.36, 0.30, 1.0], foreThumb: [0.75, 1, 0.1], mag: [0.02, -0.10, 0.12] },
};

export const FX = { particles: 900, jet: [150, 150, 26], decals: 140, skids: 420, gravity: 9.8, dust: 1.0, bloodScale: 0.8, sparkCount: 9, smokeWisps: 3,
  contacts: 72, contactCar: 0.82, contactBody: 0.52 };      // soft dark patches where cars and people touch the ground

// ---------------------------------------------------------------- cars
export const CARS = {
  traffic: 9, parked: 8, vinHp: 520, trafficSpeed: [6.6, 9.2], cornerSpeed: 5.2, chaseSpeed: 15.2, parkedHp: 100,
  colors: [0x8b1a14, 0x1c2d4a, 0xb9b4a6, 0x2a2c30, 0x5d6b70, 0x6f6a5a, 0x3b4a3a, 0xc9c6be, 0x74330f, 0x31506e],
  heroColor: 0x0d3b3a, taxiColor: 0xd99a12,
  types: {
    coupe: { mass: 1.0, accel: 10.5, brake: 19, top: 33, reverse: 8, grip: 7.2, slideGrip: 1.7, steer: 33, hp: 260, engine: 1.0 },
    sedan: { mass: 1.0, accel: 8.0, brake: 17, top: 27, reverse: 7, grip: 7.6, slideGrip: 2.0, steer: 33, hp: 190, engine: 0.85 },
    suv: { mass: 1.35, accel: 7.4, brake: 16, top: 25, reverse: 7, grip: 7.2, slideGrip: 2.0, steer: 31, hp: 240, engine: 0.74 },
    van: { mass: 1.6, accel: 6.2, brake: 14, top: 22, reverse: 6, grip: 6.6, slideGrip: 2.0, steer: 30, hp: 240, engine: 0.66 },
  },
  drag: 0.012, roll: 0.35, engineBrake: 1.6, handbrake: 9, steerRate: 5.2, steerFast: 0.24, steerFastAt: 26, counterSteer: 0.5,
  offRoad: 0.985, offRoadHard: 0.996, bounce: 0.22, ease: 0.05, scrape: 0.96, crashSpeed: 4.0, crashDamage: 5.2, pedSpeed: 2.6, pedDamage: 16,
  bodyRoll: 0.0062, bodyPitch: 0.0075, springK: 95, springD: 11, skidSlip: 2.6,
  smokeAt: 0.42, fireAt: 0.16, burnTime: 5, blastRadius: 6.5, blastDamage: 120,
  wheelFar: 20, headlight: 65, headlightDist: 30, headlightAngle: 30, brakeGlow: 1.0,
  exitSpeed: 7, bulletDamage: 0.32, enterPace: 3.0, enterMin: 0.22, seatTime: 0.42, seat: [0.36, 0.26, 0.35], doorHeight: 1.0, respawnFar: 30, stuckTime: 7, hornTime: 3.0,
};

// ---------------------------------------------------------------- vans, trucks, buses in the city
// Places are [x, metres north of the block's centre], headings in degrees from north, clockwise.
export const FLEET = {
  drive: {
    van: { mass: 1.7, accel: 6.8, brake: 15, top: 25, reverse: 6, grip: 6.8, slideGrip: 2.0, steer: 33, hp: 260, engine: 0.68 },
    fast: { mass: 1.7, accel: 8.6, brake: 17, top: 30, reverse: 7, grip: 7.4, slideGrip: 2.0, steer: 33, hp: 320, engine: 0.82 },
    truck: { mass: 2.6, accel: 5.0, brake: 13, top: 21, reverse: 5, grip: 6.6, slideGrip: 2.2, steer: 42, lock: 0.75, hp: 340, engine: 0.55 },
    bus: { mass: 5.0, accel: 3.9, brake: 11, top: 20, reverse: 4, grip: 7.6, slideGrip: 3.0, steer: 52, lock: 0.9, hp: 620, engine: 0.44 },
  },
  kind: { ambulance: 'fast', police: 'fast', agent: 'fast', riot: 'fast', policebus: 'fast', gang: 'fast', turbine: 'truck', tow: 'truck', flatbed: 'truck', flatbed2: 'truck', box: 'truck', boxlong: 'truck', fridge: 'truck', cage: 'truck', crewpick: 'truck', chassis: 'truck', coach: 'bus', coachlong: 'bus', bendy: 'bus', citybus: 'bus', minicity: 'bus' },
  siren: ['ambulance', 'police', 'agent', 'riot', 'policebus'],
  tints: [0xffffff, 0xffffff, 0xc9d3da, 0x9fb4c4, 0xd8c9a4, 0xa94438, 0x4a7a5c, 0x39557e, 0xe0a93a],
  cruise: [8.2, 11.5], busCruise: [6.8, 8.6], wheelFar: 30, hideFar: 330,
  // closed drives through the streets, kept to the right: corner points and how wide the corner is
  routes: {
    a: [[1.5, 225.2, 4.4], [55.4, 225.2, 4.4], [55.4, 144.2, 4.4], [1.5, 144.2, 4.4]],
    b: [[1.5, 291.4, 5], [55.4, 291.4, 5], [55.4, 144.2, 4.4], [1.5, 144.2, 4.4]],
    c: [[21.8, 225.2, 4.4], [55.4, 225.2, 4.4], [55.4, 144.2, 4.4], [21.8, 144.2, 4.4]],
    d: [[0.9, 43.9, 4.4], [0.9, 107, 30], [1.5, 117, 30], [1.5, 144.3, 6], [-177.6, 144.3, 6], [-177.6, 125.5, 4.8], [-167.2, 125.5, 4.8], [-167.2, 139.7, 4.8], [-1.8, 139.7, 4.4], [-1.8, 43.9, 4.4], [-43.9, 43.9, 10.9], [-43.9, -43.9, 10.9], [43.9, -43.9, 10.9], [43.9, 43.9, 10.9]],
    e: [[0.9, 43.9, 4.4], [0.9, 107, 30], [1.5, 117, 30], [1.5, 225.2, 4.4], [19.2, 225.2, 4.4], [19.2, 144.2, 4.4], [-1.8, 144.2, 5.2], [-1.8, 43.9, 4.4], [-43.9, 43.9, 10.9], [-43.9, -43.9, 10.9], [43.9, -43.9, 10.9], [43.9, 43.9, 10.9]],
    g: [[-1.9, 139.7, 5.5], [58.6, 139.7, 6.5], [58.6, 228, 6], [-1.9, 228, 6]],
  },
  // crossings [west, south, east, north]: one vehicle at a time, and only when there is room behind them
  junctions: [[-6, 135.5, 5.5, 148.5], [15.5, 135.5, 25.5, 148.5], [51.5, 135.5, 62.5, 148.5], [-6, 221.5, 5.5, 231.5], [15.5, 221.5, 25.5, 231.5], [51.5, 221.5, 62.5, 231.5], [-6, 284, 5.5, 293.5], [51.5, 284, 62.5, 293.5], [-7.5, 41.8, 7, 50.5], [-182, 134, -161, 147]],
  // moving ones: body, route, where on it (0..1), look (tint number or livery)
  traffic: [
    ['panel', 'a', 0.05, 5], ['pickup', 'a', 0.62, 4], ['box', 'b', 0.55, 0], ['citybus', 'b', 0.12, 0], ['panelhigh', 'c', 0.7, 6], ['shuttle', 'c', 0.2, 3], ['citybus', 'd', 0.10, 1], ['fridge', 'd', 0.42, 0], ['bank', 'd', 0.70, 0],
    ['minicity', 'e', 0.03, 0], ['crew', 'e', 0.40, 8], ['minibus', 'g', 0.25, 2], ['panel', 'g', 0.75, 7],
  ],
  // standing ones: body, x, north, heading, look
  parked: [
    // by the railway station
    ['panelhigh', 15.2, 119.4, 0, 3], ['bank', 18.9, 119.2, 0, 0], ['workvan', 22.7, 119.4, 180, 0], ['crewpick', 26.4, 120.0, 0, 0], ['panel', 34.4, 119.4, 0, 8], ['cage', 38.2, 120.0, 0, 0], ['minibus', 42.0, 119.8, 180, 0], ['pickup', 45.8, 119.7, 0, 5],
    // the fuel station
    ['boxlong', -20.5, 153.3, 90, 0], ['tow', -17.0, 160.8, 270, 0], ['chassis', -28.4, 155.0, 0, 0],
    // the bus station between the two streets
    ['coach', 10.6, 235.2, 90, 1], ['coachlong', 10.6, 239.6, 90, 1], ['citybus', 10.6, 244.0, 270, 2], ['coachlong', 10.6, 250.0, 90, 0], ['bendy', 10.7, 254.4, 270, 1], ['minicity', 10.6, 258.8, 90, 1], ['coachlong', 10.6, 264.8, 270, 2], ['bendy', 10.7, 269.2, 90, 2], ['minicity', 10.6, 273.6, 270, 2],
    // outside the airport
    ['coach', 8.0, 283.4, 333, 0], ['shuttle', 13.0, 283.4, 333, 0], ['citybus', 34.0, 283.6, 333, 1], ['minibus', 39.4, 283.4, 153, 7], ['coach', 48.6, 283.4, 333, 2],
    // on the airfield
    ['turbine', 45.0, 329.6, 270, 0], ['flatbed', 22.5, 329.6, 90, 0], ['trailer', -19.3, 318.0, 0, 0], ['ambulance', -20.0, 309.5, 0, 0],
    // around town
    ['rig', -7.0, 104.5, 90, 0], ['flatbed2', -20.0, 189.5, 90, 0], ['box', -12.5, 236.5, 90, 0], ['riot', 43.5, 213.6, 270, 0], ['policebus', 36.5, 213.6, 270, 0], ['police', 30.4, 206.0, 180, 0], ['fridge', 42.0, 253.0, 90, 0],
  ],
  // waiting out of sight until the story needs them
  extras: ['gang', 'gang', 'agent', 'police', 'police', 'ambulance'],
  platforms: [[10.7, 239.6], [10.7, 254.4], [10.7, 269.2]],                       // the raised strips of the bus station
};

// ---------------------------------------------------------------- planes and the helicopter
// Places are [x, metres north, heading]. Lines are points [x, height, metres north] flown at a steady speed.
export const AIR = {
  liner: [80, 351, 270], jet: [-7, 331.5, 270], pad: [-30.4, 337.6, 180],
  door: [1.02, 3.75, 2.42, 0],                    // the jet's door: out from the middle, along the body, height, tilt
  linerBoxes: [[-2.1, 2.1, 2, 6.2, -14, 17.5], [-11, 11, 2.2, 3.6, -3.5, 1.5], [-0.5, 0.5, 0, 2.2, 13, 14.4], [-2.6, 2.6, 0, 2.2, -2, -0.4]],
  jetBoxes: [[-1, 1, 0.9, 3.6, -5, 7.2], [-8, 8, 1.1, 1.6, -3.4, -0.4], [-0.3, 0.3, 0, 1.4, 5, 5.9], [-1.7, 1.7, 0, 1.4, -0.7, 0.4], [-3.3, 3.3, 5, 5.7, -7.8, -5.6], [0.98, 2.3, 0, 1.4, 3.37, 4.13]],
  linerLights: { left: [11.6, 3.4, -4.6], right: [-11.6, 3.4, -4.6], tail: [0, 7, -17], top: [0, 5.6, 0], land: [[1.7, 2.5, 3], [-1.7, 2.5, 3]] },
  jetLights: { left: [8.2, 1.6, -2.6], right: [-8.2, 1.6, -2.6], tail: [0, 5.6, -7.6], top: [0, 3.7, 1], land: [[1.2, 1.4, 1.4], [-1.2, 1.4, 1.4]] },
  lines: {
    home: { speed: 74, at: [[-150, 190, -820], [-60, 128, -330], [-6, 88, -40], [40, 74, 210], [70, 66, 520], [60, 90, 1100]] },          // low over the block, on its way to the airport
    north: { speed: 82, at: [[260, 210, -800], [120, 160, -300], [40, 128, 40], [-30, 112, 330], [-160, 130, 1000]] },
    west: { speed: 88, at: [[900, 170, 330], [300, 140, 230], [20, 126, 170], [-330, 150, 130], [-1000, 210, 190]] },
    leave: { speed: 66, at: [[-60, 9, 351], [-150, 26, 352], [-330, 74, 372], [-900, 230, 470]] },
  },
  usual: ['north', 'west', 'north', 'home'], first: 25, every: [75, 150], view: 420,
  area: [-196, 71, -366, 54], block: 54, edge: 63,   // where the helicopter can go
  heli: { speed: 33, back: 11, fast: 44, turn: 1.15, climb: 9, sink: 8, ceiling: 130, radius: 2.3, spoolUp: 3.4, spoolDown: 6, water: -6.2, blades: 0.16 },
};

// ---------------------------------------------------------------- Eli's room over the garage
// Its own axes: x east, y north, z up, from the middle of the floor. It hangs high above the garage and is only there while somebody is in it.
export const ROOM = {
  at: [17.2, 60, 4], wall: 0.4, enter: [-1.3, -1.05], outside: [11.9, 6.1, -1.5708],     // where you stand after coming in, and after going out (in the game's axes)
  door: [12.3, 6.1], sun: 0.9, lamp: 0.95, lift: [3.2, 0.9], bulb: 0.05, tube: 0.016, glow: 0.5, env: 1.35,      // how bright the painted light and the light on people are
  shadowHalf: 4.6, camera: 2.35, screen: [0.50, 0.385, -0.06, 0.02, 0.015, 0.07],                // the picture on the television: width, height, moved by, turned
  spots: { door: [-1.45, -2.05], desk: [-2.3, -0.12], guitar: [-2.35, 1.95], console: [-0.62, 0.9], posters: [2.5, -0.5], wardrobe: [1.05, 1.95], bed: [2.2, -1.1], dart: [1.72, -2.1] },
};

// ---------------------------------------------------------------- pedestrians and enemies
export const PEDS = {
  count: 13, town: 64, survey: 640, recentre: 22, lead: 30, north: 293,       // in the city: half the size of the map around the player, cells measured per step, and how far north people stroll
  leash: 60, closest: 17, popFrom: 70, farAway: 96, moveEvery: 0.22,
  speed: [1.05, 1.55], panicSpeed: 4.6, hp: 45, idleChance: 0.34, idleTime: [5, 14], calmTime: 13,
  cowerChance: 0.35, respawnDist: 34, respawnDelay: 5, personal: 0.75, heights: [0.92, 1.05], greetDist: 2.4, yards: [[5.5, 31.5, 9, 32]],
  tops: [0x8a9099, 0x3e5166, 0x7b3f35, 0x51604a, 0xc2b8a3, 0x2f3238, 0x8c6f9a, 0xb08a48, 0x466a72, 0xb9626a],
  legs: [0x3a4252, 0x57524a, 0x2b2c31, 0x6d6656, 0x46566e], skins: [0xdba58c, 0xc38a6a, 0x8f6047, 0x6a4431, 0xe3b9a3, 0x4e3326],
  hairs: [0x2a1f19, 0x14110f, 0x6b4a2f, 0x8a6a45, 0x4a4746, 0x5a2f1d], shoes: [0xc9c6c0, 0x3a2b21, 0x1d1c1c],
};
export const ENEMY = {
  pool: 10,                                      // most gunmen alive at once
  dezTints: { top: 0x4a545e },
  hp: 85, speed: 3.5, walk: 1.5, sight: 48, hear: 40, reaction: [0.35, 0.85], burst: [3, 6], burstGap: [0.55, 1.35],
  spread: 2.7, spreadFar: 0.055, settle: 0.8, damageScale: 0.42, keepMin: 7, keepMax: 19, coverRange: 13, coverTime: [1.2, 2.8], peekTime: [1.8, 3.6],
  strafe: 1.3, repath: 0.9, lowAim: 0.55, lowScale: 0.56, flinch: 0.36, dropAmmo: { pistol: 15, smg: 32, shotgun: 6 }, medkitChance: 0.35, medkitHp: 40, aimRate: 7,
};

export const PICKUPS = {
  slots: { ammo: 9, medkit: 5, phone: 1, bag: 1, ledger: 1 }, life: 75, glowSize: 1.3, glow: [0.55, 0.42, 0.14], healGlow: [0.16, 0.5, 0.22],
};

export const MISSION = {
  markerRadius: 1.35, driveRadius: 5.5, markerColor: 0xffc64a, stopSpeed: 2.2, typeRate: 46, lineHold: 0.4, fadeTime: 0.9, cardTime: 2.6,
  rangeTime: 50, callTime: 45, raceTime: 60, chaseTime: 150, magsHp: 160, magsRest: 40, vinStop: 0.22, choiceDelay: 0.8,
  chaseSpeed: 19, limpSpeed: 13.5, limpCorner: 8.5, limpTime: 70, dawnTime: 42, nightTime: 14, lapsePace: 4, talkSlack: 0.45, hourDrift: 0.02, standWalk: 7, sceneRoom: 5,
  vinBullets: 0.34, vinCrash: 2.0, heroBullets: 0.18, vinCorner: 10.5, vinSlow: 12.5, vinFar: 46, guardEvery: [2.6, 4.6], guardShots: 5, guardGap: 0.11, guardRange: 34, guardSpread: 4.2, guardDamage: 0.85,
  darkBoost: 2.05, waveGap: 4.5, mercyDelay: 3, mercyAgain: 12,
  readRate: 18, lineMin: 1.25, voiceTail: 0.38, wordGap: 0.8, noteTime: 5, talkGap: 1.7, ringHeight: 1.0, deathDelay: 1.5,
  bottles: 5, bottleMid: 0.13, bottleRadius: 0.12,
  deathLines: ['Mags already buried one of you this week.', 'He would have hated that.', 'Six years, for this?', 'Get up, Lucia.'],
};

export const AUDIO = {
  master: 0.85, sfx: 1.0, music: 0.40, ambience: 0.55, radio: 1.5, talkDuck: 0.55, speech: 1.35, speechRoom: 0.10, speechFar: 0.35,
  speechDuck: { sfx: 0.30, music: 0.40, ambience: 0.45 },   // how much everything else steps back while somebody speaks
  refDistance: 5, rolloff: 1.15, maxDistance: 80, reverbTime: 1.9, reverbMix: 0.24, voices: 40, engines: 4,
  distant: [14, 38],                              // seconds between things heard from other streets
  levels: { pistol: 0.9, smg: 0.72, shotgun: 1.0, boom: 1.0, thunder: 0.95, casing: 0.5, scream: 0.45, ring: 0.7, siren: 0.6, train: 0.7, dog: 0.8, crash: 0.95 },
  loud: { pistol: 2.0, smg: 1.8, shotgun: 2.4, boom: 3, ring: 1.6, siren: 2.5, train: 2.5, dog: 1.6, scream: 1.3, horn: 1.4, crash: 1.4 },   // carries further than ordinary sounds
  wet: { pistol: 0.42, smg: 0.32, shotgun: 0.55, boom: 0.5, scream: 0.3, horn: 0.3, siren: 0.6, train: 0.7, dog: 0.5, crash: 0.25, tick: 0, tick_kill: 0, pass: 0.35, fail: 0.3, beep: 0, buzz: 0, eartone: 0, step_stone: 0.05, step_road: 0.04, step_wet: 0.04 },
  stations: [{ name: 'Radio off', mood: null }, { name: 'Low Tide 88.3', mood: 'funk' }, { name: 'Undertow FM', mood: 'synth' }],
};

export const HUD = { mapRadii: [46, 85, 170], mapSize: 200, mapPixels: 6, mapRate: 0.033, senseRange: 26, wayFrom: 6, wayBox: [-0.93, 0.93, -0.46, 0.80], toastTime: 3.2, damageTime: 0.9 };
// who can speak: the name on screen, its colour, and whether the line is heard over a phone
export const SPEAKERS = {
  cal: { name: 'Lucia', color: '#f3f0ea' }, mags: { name: 'Mags', color: '#ffb87a' }, vin: { name: 'Vin', color: '#ff7f6b' }, rourke: { name: 'Rourke', color: '#8fc7ff' }, dez: { name: 'Dez', color: '#c6e08a' }, tolly: { name: 'Tolly', color: '#c6e08a' },
  thug: { name: 'Gunman', color: '#e0a08a' }, pawn: { name: 'Pawnbroker', color: '#d8c79a' }, vinp: { name: 'Vin, on the phone', color: '#ff7f6b', style: 'phone' }, rourkep: { name: 'Voice on the payphone', color: '#8fc7ff', style: 'phone' }, rourkec: { name: 'Rourke, on the phone', color: '#8fc7ff', style: 'phone' }, eli: { name: 'Eli, voice note', color: '#9fe8d2', style: 'phone' },
};
export const DEBUG = { teleports: false };
