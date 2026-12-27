// Time of day, weather, sun and moon, sky dome, fog and the reflection map that lights every surface.
import * as THREE from 'three';
import { CITY, DAY, WEATHER, RENDER, ROOM } from './config.js';
import { U, NOISE } from './shaders.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const FIELDS = ['cloud', 'sun', 'fog', 'rain', 'bolts'];

const VERT = /* glsl */`
varying vec3 vDir;
void main(){ vDir=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww; }`;

const FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 uSunDir,uMoonDir,uZen,uHor,uGnd,uSunCol,uFog;
uniform float uSunI,uCloud,uNight,uSkyTime,uFlash,uDisc;
${NOISE}
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(11.7,3.1); a*=.5; } return s; }
void main(){
  vec3 d=normalize(vDir); float h=max(d.y,0.);
  vec3 c=mix(uHor,uZen,pow(h,.45));
  float sd=max(dot(d,uSunDir),0.),clear=1.-.8*uCloud;
  c+=uSunCol*uSunI*(.055*pow(sd,5.)*(1.-h)+.22*pow(sd,48.)+.5*pow(sd,420.))*clear;
  c+=uSunCol*uSunI*26.*smoothstep(.99988,.99994,sd)*uDisc*clear;
  if(uNight>.01){
    vec2 sp=d.xz/(1.+d.y)*170.; vec2 cell=floor(sp); float s=h21(cell),r=length(fract(sp)-.5-(vec2(h21(cell+4.),h21(cell+8.))-.5)*.6);
    c+=vec3(.75,.85,1.)*smoothstep(.985,1.,s)*smoothstep(.16,.0,r)*(.55+.45*sin(uSkyTime*3.+s*900.))*uNight*uDisc*(1.-uCloud)*smoothstep(.05,.35,h)*1.3;
    float md=dot(d,uMoonDir);
    vec3 mu=normalize(cross(uMoonDir,vec3(0.,1.,0.))),mv=cross(mu,uMoonDir); vec2 mp=vec2(dot(d,mu),dot(d,mv))*75.;
    float moon=smoothstep(1.,.93,length(mp))*step(0.,md);
    c+=vec3(.9,.94,1.)*(moon*(1.5-.8*vn(mp*2.3+4.)*vn(mp*5.1))*uDisc+.05*pow(max(md,0.),90.))*uNight*clear;
  }
  if(d.y>.0){
    vec2 p=d.xz/(d.y+.11)*.62+uSkyTime*vec2(.0065,.0028);
    float n=fbm(p),cov=mix(.72,.18,uCloud),a=smoothstep(cov,cov+mix(.22,.42,uCloud),n);
    float lit=clamp((n-fbm(p+uSunDir.xz*.16/(abs(uSunDir.y)+.35)))*2.6+.55,0.,1.);
    vec3 dark=mix(uHor*.62+uZen*.25,uHor*.36,uCloud),bright=uHor*.75+uSunCol*uSunI*mix(.26,.05,uCloud);
    vec3 cl=mix(dark,bright,lit*(1.-.55*uCloud))*(1.-.30*uCloud*n);
    cl+=uSunCol*uSunI*.30*pow(sd,10.)*(1.-a)*clear;
    c=mix(c,cl,a*smoothstep(.0,.16,d.y)*mix(.85,.98,uCloud));
  }
  c+=vec3(.55,.65,1.)*uFlash*(.35+.65*vn(d.xz*2.+uSkyTime*20.))*(.3+h);
  c=mix(uFog,c,smoothstep(-.01,.13,d.y));
  c=mix(c,uGnd,smoothstep(.0,-.22,d.y));
  gl_FragColor=vec4(c,1.);
}`;

export class Sky {
  constructor(G) {
    this.G = G;
    const { scene } = G;
    this.u = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
      uGnd: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uSunI: { value: 1 }, uCloud: { value: 0 }, uNight: { value: 0 },
      uSkyTime: { value: 0 }, uFlash: { value: 0 }, uDisc: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG });
    const geo = new THREE.SphereGeometry(1, 32, 24);
    const dome = new THREE.Mesh(geo, mat);
    dome.frustumCulled = false; dome.renderOrder = 6; dome.name = 'sky';
    scene.add(dome);
    this.envScene = new THREE.Scene();
    const inner = new THREE.Mesh(geo, mat); inner.frustumCulled = false; this.envScene.add(inner);
    this.pmrem = new THREE.PMREMGenerator(G.renderer);

    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    const s = this.sun.shadow, h = RENDER.shadowHalf;
    s.mapSize.set(RENDER.shadowSize, RENDER.shadowSize); s.bias = RENDER.shadowBias; s.normalBias = RENDER.shadowNormalBias;
    Object.assign(s.camera, { left: -h, right: h, top: h, bottom: -h, near: 1, far: RENDER.shadowDepth });
    s.camera.updateProjectionMatrix();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.3);
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, 0.004);
    this.light = new THREE.Color(1, 1, 1);             // rough brightness used by unlit effects such as smoke
    this.cur = {}; this.c0 = new THREE.Color(); this.c1 = new THREE.Color();
    this.dir = new THREE.Vector3(); this.right = new THREE.Vector3(); this.up = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.hour = DAY.startHour; this.running = true; this.free = true; this.day = 1;
    this.flash = 0; this.bolt = 0; this.thunder = []; this.wet = 0; this.wantHour = null; this.rate = 0; this.timer = WEATHER.freeMin; this.envTimer = 0; this.envHour = -99;
    this.set('clear', true);
  }

  // Change the weather. instant skips the blend, used on fades between missions.
  set(name, instant) {
    this.weather = name;
    if (!instant) return;
    Object.assign(this.cur, WEATHER.states[name]);
    this.wet = this.cur.rain > 0 ? 1 : 0; this.envTimer = 0; this.envHour = -99;
  }

  // Jump or drift to an hour. Missions use this to stage the time of day.
  setHour(h, instant) { if (instant) { this.hour = h; this.wantHour = null; this.envHour = -99; } else this.wantHour = h; }

  clock() { const h = Math.floor(this.hour) % 24, m = Math.floor((this.hour % 1) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }

  update(dt, focus) {
    const { G, u } = this;
    if (this.running) this.hour += dt / 60 / DAY.minutesPerHour;
    if (this.wantHour !== null) {                       // drift forward, never backwards
      const gap = ((this.wantHour - this.hour) % 24 + 24) % 24;
      if (gap < 0.02 || gap > 23.5) this.wantHour = null; else this.hour += Math.min(gap, dt * (this.rate || DAY.driftRate));
    }
    if (this.hour >= 24) { this.hour -= 24; this.day++; }
    if (this.free) { this.timer -= dt; if (this.timer <= 0) { this.timer = G.rng.range(WEATHER.freeMin, WEATHER.freeMax); this.set(G.rng.pick(WEATHER.free)); } }

    const w = this.cur, goal = WEATHER.states[this.weather], f = 1 - Math.exp(-dt * 3 / WEATHER.blendTime);
    for (const k of FIELDS) w[k] = lerp(w[k], goal[k], f);
    if (w.rain < 0.01 && !goal.rain) w.rain = 0;
    this.wet = Math.max(0, Math.min(1, this.wet + (w.rain > 0.2 ? WEATHER.wetUp : -WEATHER.wetDown) * dt));

    // the keyframes on either side of the current hour
    const K = DAY.keys; let i = 0;
    while (i < K.length - 2 && K[i + 1].h <= this.hour) i++;
    const a = K[i], b = K[i + 1], t = (this.hour - a.h) / (b.h - a.h);
    const col = (k, out) => out.set(a[k]).lerp(this.c1.set(b[k]), t);
    const num = (k) => lerp(a[k], b[k], t);
    const night = num('night'), cloud = w.cloud;
    this.night = Math.min(1, night + cloud * cloud * w.rain * 0.45 * (1 - night)); this.exposure = num('exp') * lerp(1, 1.12, w.rain);
    col('sun', u.uSunCol.value);
    col('zen', u.uZen.value); col('hor', u.uHor.value); col('gnd', u.uGnd.value);
    for (const c of [u.uZen.value, u.uHor.value]) {     // overcast skies lose their colour
      const g = c.r * 0.25 + c.g * 0.6 + c.b * 0.15;
      this.c0.setRGB(g * 0.82, g * 0.88, g * 0.98);
      c.lerp(this.c0, cloud * cloud * 0.8);
    }
    u.uZen.value.lerp(u.uHor.value, cloud * cloud * 0.5);

    const D = DAY, sunA = (this.hour - D.sunrise) / (D.sunset - D.sunrise) * Math.PI;
    const nightLen = 24 - (D.sunset - D.sunrise), moonA = (((this.hour - D.sunset) % 24 + 24) % 24) / nightLen * Math.PI;
    const place = (out, ang) => out.set(Math.cos(ang), Math.sin(ang) * Math.cos(D.sunTilt), Math.sin(ang) * Math.sin(D.sunTilt)).normalize();
    place(u.uSunDir.value, sunA); place(u.uMoonDir.value, moonA);
    const day = Math.sin(sunA) > 0 && this.hour > D.sunrise && this.hour < D.sunset;
    const dir = this.dir.copy(day ? u.uSunDir.value : u.uMoonDir.value);
    const rise = smooth(0, 0.10, dir.y);
    dir.y = Math.max(dir.y, D.minElevation); dir.normalize();

    // lightning
    if (w.bolts > 0.5) {
      this.bolt -= dt;
      if (this.bolt <= 0) {
        this.bolt = G.rng.range(0.5, 1.6) * 60 / w.bolts;
        this.flash = 1; this.strike = G.rng.range(0.6, 1);
        const d = G.rng.range(WEATHER.boltMin, WEATHER.boltMax);
        this.thunder.push({ t: d / WEATHER.thunderSpeed, gain: 1 - 0.6 * (d - WEATHER.boltMin) / (WEATHER.boltMax - WEATHER.boltMin) });
      }
    }
    this.flash = Math.max(0, this.flash - dt * 2.4);
    const flash = this.flash > 0 ? this.strike * this.flash * (Math.sin(this.flash * 40) > -0.3 ? 1 : 0.25) : 0;
    for (const th of this.thunder) { th.t -= dt; if (th.t <= 0) G.audio.play('thunder', null, { gain: th.gain }); }
    this.thunder = this.thunder.filter((th) => th.t > 0);

    const power = num('s') * rise * w.sun;
    this.sun.color.copy(u.uSunCol.value); this.sun.intensity = power + flash * WEATHER.boltFlash;
    if (flash > 0.02) this.sun.color.lerp(this.c1.setRGB(0.72, 0.8, 1), Math.min(1, flash * 2));
    u.uSunI.value = num('s') * (day ? rise : 0) * lerp(1, w.sun, 0.7); u.uCloud.value = cloud; u.uNight.value = night; u.uFlash.value = flash; u.uSkyTime.value = G.time;

    // the shadow camera follows the player in whole texels, so shadow edges do not swim
    this.right.set(dir.z, 0, -dir.x).normalize(); this.up.crossVectors(dir, this.right);
    const texel = 2 * (this.half || RENDER.shadowHalf) / RENDER.shadowSize, tx = Math.round(focus.dot(this.right) / texel) * texel, ty = Math.round(focus.dot(this.up) / texel) * texel, tz = focus.dot(dir);
    this.sun.target.position.copy(this.right).multiplyScalar(tx).addScaledVector(this.up, ty).addScaledVector(dir, tz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, RENDER.shadowDepth * 0.55);

    const fog = u.uFog.value.copy(u.uHor.value).lerp(u.uZen.value, 0.25).multiplyScalar(lerp(0.92, 0.8, cloud));
    if (flash > 0) fog.lerp(this.c1.setRGB(0.5, 0.58, 0.8), flash * 0.3);
    G.scene.fog.color.copy(fog); G.scene.fog.density = (num('fog') + w.fog) * CITY.fog;
    this.hemi.color.copy(u.uHor.value).lerp(u.uZen.value, 0.5); this.hemi.groundColor.copy(u.uGnd.value); this.hemi.intensity = DAY.hemi * num('sky');
    this.light.copy(u.uHor.value).multiplyScalar(0.55).add(this.c1.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.16)).add(this.c1.setRGB(0.05, 0.043, 0.035).multiplyScalar(night));
    G.scene.environmentIntensity = DAY.ambient * num('sky') * lerp(1, 1.15, cloud);
    const home = G.room && G.room.inside; if (home) { this.hemi.intensity = 0; G.scene.environmentIntensity = ROOM.env; }      // under a roof only the room itself shines on people

    U.uTime.value = G.time; U.uWet.value = this.wet; U.uRain.value = w.rain; U.uWind.value = 1 + w.rain * 1.8;

    this.envTimer -= dt;
    if (this.envTimer <= 0 && (Math.abs(this.hour - this.envHour) > DAY.envHourStep || Math.abs(cloud - this.envCloud) > 0.04)) this.refreshEnv(); if (home && this.envTimer <= 0) this.envHour = -99;
  }

  refreshEnv() {
    const { G } = this;
    this.envTimer = G.pace > 1 ? DAY.envLapse : DAY.envInterval; this.envHour = this.hour; this.envCloud = this.cur.cloud;
    this.u.uDisc.value = 0;
    const flash = this.u.uFlash.value, R = G.renderer; this.u.uFlash.value = 0; if (this.target) { const was = R.getRenderTarget(); R.setRenderTarget(this.target); R.clearDepth(); R.setRenderTarget(was); }      // the room leaves its depth behind, and the sky would lie behind it
    const rt = this.pmrem.fromScene(G.room && G.room.inside ? G.room.env : this.envScene, 0, 0.05, 12);
    if (!this.target) {                                  // keep rendering into the same target: no new textures, no new shader variants
      this.target = rt;
      this.pmrem._allocateTargets = () => rt;
      G.scene.environment = rt.texture;
    }
    this.u.uDisc.value = 1; this.u.uFlash.value = flash;
  }
}
