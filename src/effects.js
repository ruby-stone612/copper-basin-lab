// Everything short-lived: sprites (smoke, sparks, fire, glows), decals, tyre marks, rain and one flash light.
// All sprites share one instanced draw, all decals another.
import * as THREE from 'three';
import { FX, GUNS, WEATHER } from './config.js';
import { NOISE } from './shaders.js';
import { heightAt } from './physics.js';

const GLOW = 0, PUFF = 1, STREAK = 2, FLAT = 3, RING = 4, CHIP = 5, FIRE = 6;
const DECALS = { hole: 0, metal: 1, glass: 2, blood: 3, scorch: 4, skid: 5 };
const MAX_GLOWS = 420, STRIDE = 16;

const SPRITE_V = /* glsl */`
attribute vec4 aA,aB,aC,aD; varying vec2 vUv; varying vec4 vCol; varying vec4 vD; uniform float uFog;
void main(){
  vec2 q=position.xy; float kind=aD.x; vec3 w,c=aA.xyz;
  vec3 rx=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),uy=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  if(kind>1.5&&kind<2.5){ vec3 d=aC.xyz,s=cross(d,cameraPosition-c); s/=max(length(s),1e-4); w=c+d*aC.w*q.y+s*aA.w*q.x; }
  else if(kind>2.5&&kind<4.5) w=c+vec3(q.x,0.,q.y)*aA.w;
  else { float a=cos(aD.y),b=sin(aD.y); vec2 r=vec2(a*q.x-b*q.y,b*q.x+a*q.y); w=c+(rx*r.x+uy*r.y)*aA.w; if(kind<.5) w+=normalize(cameraPosition-c)*min(aA.w*.22,.35); }
  vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv;
  float z=-mv.z; vUv=q*2.; vCol=aB; vD=aD; vCol.rgb*=exp(-uFog*uFog*z*z); if(kind>.5&&kind<1.5) vCol.a*=smoothstep(.25,1.3,z);
}`;
const SPRITE_F = /* glsl */`
varying vec2 vUv; varying vec4 vCol; varying vec4 vD; uniform vec3 uLight;
${NOISE}
void main(){
  float k=vD.x,r=length(vUv); vec3 c=vCol.rgb; float a=vCol.a;
  if(k<.5||(k>2.5&&k<3.5)){ float g=max(0.,1.-r); g*=g; gl_FragColor=vec4(c*g*(k<.5?(.35+1.6*g*g):1.)*a,0.); return; }
  if(k<1.5){ float n=vn(vUv*1.6+vD.w*37.)*.65+vn(vUv*3.9+vD.w*91.)*.35,m=smoothstep(1.,.15,r+(n-.5)*.9); a*=m*(.55+.45*n); c*=uLight*(.75+.5*n); gl_FragColor=vec4(c*a,a); return; }
  if(k<2.5){ float g=max(0.,1.-abs(vUv.x))*smoothstep(-1.,.5,vUv.y)*smoothstep(1.,.75,vUv.y); gl_FragColor=vec4(c*g*a,a*g*(1.-vD.z)); return; }
  if(k<4.5){ float g=smoothstep(.16,0.,abs(r-.8)); gl_FragColor=vec4(c*uLight*g*a,g*a*.4); return; }
  if(k<5.5){ float g=smoothstep(1.,.7,max(abs(vUv.x),abs(vUv.y)*1.6)); if(g<.02) discard; gl_FragColor=vec4(c*uLight*g*a,g*a); return; }
  float n=vn(vUv*2.1+vD.w*53.)*.6+vn(vUv*5.+vD.w*17.)*.4,m=smoothstep(1.,.1,r+(n-.5)*1.1); gl_FragColor=vec4(c*m*m*a*(.6+.8*n),m*a*vD.z);
}`;

const DECAL_V = /* glsl */`
attribute vec4 aPos,aRot,aInfo; varying vec2 vUv; varying vec4 vI; varying float vZ;
vec3 turn(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vec3 w=aPos.xyz+turn(aRot,vec3(position.x*aPos.w,position.y*aInfo.y,0.)); vec4 m=viewMatrix*vec4(w,1.); vZ=-m.z; vUv=position.xy*2.; vI=aInfo; gl_Position=projectionMatrix*m; }`;
const DECAL_F = /* glsl */`
varying vec2 vUv; varying vec4 vI; varying float vZ; uniform vec3 uLight; uniform float uFog;
${NOISE}
void main(){
  float k=vI.x,r=length(vUv),s=vI.w*61.,an=atan(vUv.y,vUv.x); vec3 c=vec3(.02); float a=0.;
  float jag=vn(vec2(an*2.2+s,s))*.5+vn(vec2(an*5.+s,s+3.))*.25;
  if(k<.5){ float hole=smoothstep(.24,.16,r),chip=smoothstep(.55+jag*.5,.35+jag*.3,r); c=mix(vec3(.34,.33,.31),vec3(.012),hole); a=max(hole,chip*.75); }
  else if(k<1.5){ float hole=smoothstep(.26,.2,r),rim=smoothstep(.12,.03,abs(r-.32)); c=mix(vec3(.55),vec3(.01),hole); a=max(hole,rim*.7+smoothstep(.75,.3,r)*.25); }
  else if(k<2.5){ float ray=smoothstep(.10,.0,abs(fract(an*1.75+jag*.8+s)-.5)*r*1.3),ring=smoothstep(.05,.0,abs(r-.45-jag*.2)),hole=smoothstep(.14,.09,r); c=mix(vec3(.72,.78,.8),vec3(.02),hole); a=max(hole,(ray*.8+ring*.5)*smoothstep(1.,.35,r)); }
  else if(k<3.5){ float n=vn(vUv*3.+s)*.55+vn(vUv*8.+s)*.45; a=smoothstep(.95,.35,r+(n-.42)*1.15+jag*.2); c=vec3(.115,.004,.004)*(.6+n*.7); a*=.93; }
  else if(k<4.5){ float n=vn(vUv*2.5+s); a=smoothstep(1.,.15,r+(n-.5)*.7)*.86; c=vec3(.012,.011,.010); }
  else { a=smoothstep(1.,.55,abs(vUv.x))*(.55+.45*vn(vec2(vUv.x*4.+s,vUv.y*9.+s))); c=vec3(.012); }
  a*=vI.z*exp(-uFog*uFog*vZ*vZ); if(a<.01) discard; gl_FragColor=vec4(c*uLight*a,a);
}`;

// The soft dark patch where something touches the ground, so cars and people do not seem to float in the shade.
const CONTACT_V = /* glsl */`
attribute vec4 aPos,aBox; varying vec2 vUv; varying vec4 vI; uniform float uFog;
void main(){
  vec2 q=position.xy*2.*aBox.xy; float s=sin(aPos.w),c=cos(aPos.w); vec4 m=viewMatrix*vec4(aPos.x+q.x*c+q.y*s,aPos.y,aPos.z-q.x*s+q.y*c,1.);
  float z=-m.z; vUv=position.xy*2.; vI=vec4(aBox.zw,exp(-uFog*uFog*z*z)*smoothstep(90.,50.,z),aBox.x/aBox.y); gl_Position=projectionMatrix*m;
}`;
const CONTACT_F = /* glsl */`
varying vec2 vUv; varying vec4 vI;
void main(){
  float a; if(vI.y>.5) a=smoothstep(1.,.42,abs(vUv.x))*smoothstep(1.,1.-.58*vI.w,abs(vUv.y)); else { a=max(0.,1.-dot(vUv,vUv)); a*=a; }
  gl_FragColor=vec4(0.,0.,0.,a*vI.x*vI.z);
}`;

const RAIN_V = /* glsl */`
attribute vec4 aSeed; uniform vec3 uBox,uCam2,uWindV; uniform float uClock,uSpeed,uLen,uAmount; varying float vA;
void main(){
  vec3 v=vec3(uWindV.x,-uSpeed*(.85+.3*aSeed.w),uWindV.z),p=aSeed.xyz*uBox+v*uClock;
  p=mod(p-uCam2+uBox*.5,uBox)-uBox*.5+uCam2;
  vec3 d=normalize(v),s=cross(d,cameraPosition-p); s/=max(length(s),1e-3);
  float z=length(p-cameraPosition); vA=step(aSeed.w,uAmount)*smoothstep(.4,2.,z)*smoothstep(uBox.x*.5,uBox.x*.28,z);
  gl_Position=projectionMatrix*viewMatrix*vec4(p+d*position.y*uLen+s*position.x*.007*(1.+z*.10),1.);
}`;
const RAIN_F = 'varying float vA; uniform vec3 uLight; void main(){ if(vA<.01) discard; gl_FragColor=vec4((uLight*.9+.05)*vA*.20,vA*.09); }';

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), FWD = new THREE.Vector3(0, 0, 1);

export class Effects {
  constructor(G) {
    this.G = G;
    const quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], ix = [0, 1, 2, 0, 2, 3];
    const base = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3)); g.setIndex(ix); return g; };
    const blend = { transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
    this.light3 = { value: new THREE.Vector3(1, 1, 1) }; this.fog = { value: 0 };

    this.cap = FX.particles + MAX_GLOWS;
    this.data = new Float32Array(this.cap * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = base(); ['aA', 'aB', 'aC', 'aD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.sprites = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SPRITE_V, fragmentShader: SPRITE_F, uniforms: { uLight: this.light3, uFog: this.fog }, ...blend }));
    this.sprites.frustumCulled = false; this.sprites.renderOrder = 20; this.sprites.name = 'sprites';

    this.nd = FX.decals + FX.skids;
    const dg = base(); this.dPos = new THREE.InstancedBufferAttribute(new Float32Array(this.nd * 4), 4); this.dRot = new THREE.InstancedBufferAttribute(new Float32Array(this.nd * 4), 4); this.dInfo = new THREE.InstancedBufferAttribute(new Float32Array(this.nd * 4), 4);
    dg.setAttribute('aPos', this.dPos); dg.setAttribute('aRot', this.dRot); dg.setAttribute('aInfo', this.dInfo);
    this.decals = new THREE.Mesh(dg, new THREE.ShaderMaterial({ vertexShader: DECAL_V, fragmentShader: DECAL_F, uniforms: { uLight: this.light3, uFog: this.fog }, ...blend, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.decals.frustumCulled = false; this.decals.renderOrder = 10; this.decals.name = 'decals';

    const cg = base(), cn = FX.contacts; this.cPos = new THREE.InstancedBufferAttribute(new Float32Array(cn * 4), 4); this.cBox = new THREE.InstancedBufferAttribute(new Float32Array(cn * 4), 4);
    this.cPos.setUsage(THREE.DynamicDrawUsage); this.cBox.setUsage(THREE.DynamicDrawUsage); cg.setAttribute('aPos', this.cPos); cg.setAttribute('aBox', this.cBox); cg.instanceCount = 0;
    this.contacts = new THREE.Mesh(cg, new THREE.ShaderMaterial({ vertexShader: CONTACT_V, fragmentShader: CONTACT_F, uniforms: { uFog: this.fog }, ...blend, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.contacts.frustumCulled = false; this.contacts.renderOrder = 9; this.contacts.name = 'contacts';

    const rg = base(), seed = new Float32Array(WEATHER.drops * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = G.rng.next();
    rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); rg.instanceCount = WEATHER.drops;
    this.rainU = { uBox: { value: new THREE.Vector3(...WEATHER.dropBox) }, uCam2: { value: new THREE.Vector3() }, uWindV: { value: new THREE.Vector3(1.6, 0, 0.7) }, uClock: { value: 0 }, uSpeed: { value: WEATHER.dropSpeed }, uLen: { value: WEATHER.dropLength }, uAmount: { value: 0 }, uLight: this.light3 };
    this.rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({ vertexShader: RAIN_V, fragmentShader: RAIN_F, uniforms: this.rainU, ...blend }));
    this.rain.frustumCulled = false; this.rain.renderOrder = 21; this.rain.visible = false; this.rain.name = 'rain';

    this.light = new THREE.PointLight(0xffc68a, 0, GUNS.flashDist, 1.8); this.lightT = 0; this.lightMax = 1; this.lightI = 0;
    G.scene.add(this.contacts, this.sprites, this.decals, this.rain, this.light);
    this.p = []; for (let i = 0; i < FX.particles; i++) this.p.push({ life: 0 });
    this.next = 0; this.glows = 0; this.splash = 0;
    this.reset();
  }

  reset() {
    for (const p of this.p) p.life = 0;
    for (const a of [this.dPos, this.dRot, this.dInfo]) a.clearUpdateRanges();
    this.dInfo.array.fill(0); this.dPos.array.fill(0); this.dPos.needsUpdate = this.dRot.needsUpdate = this.dInfo.needsUpdate = true;
    this.di = 0; this.si = 0; this.lightT = 0; this.light.intensity = 0; this.dUsed = 0;
  }

  // ---------------------------------------------------------------- per-frame glows, rebuilt every frame by whoever wants one
  put(kind, x, y, z, size, r, g, b, a) {
    if (this.glows >= MAX_GLOWS) return;
    const d = this.data, o = this.glows++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a; d[o + 8] = d[o + 9] = d[o + 10] = d[o + 11] = 0; d[o + 12] = kind; d[o + 13] = d[o + 14] = d[o + 15] = 0;
  }

  glow(x, y, z, size, r, g, b) { this.put(GLOW, x, y, z, size, r, g, b, 1); }
  flat(x, y, z, size, r, g, b) { this.put(FLAT, x, y, z, size, r, g, b, 1); }

  // ---------------------------------------------------------------- particles
  emit(kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, o) {
    const p = this.p[this.next]; this.next = (this.next + 1) % this.p.length;
    p.k = kind; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.r = r; p.g = g; p.b = b; p.a = a;
    p.drag = 0; p.grav = 0; p.rot = this.G.rng.range(0, 6.28); p.rv = 0; p.seed = this.G.rng.next(); p.solid = 0; p.floor = false; p.len = 0; p.fadeIn = 0;
    if (o) Object.assign(p, o);
    return p;
  }

  smoke(x, y, z, vx, vy, vz, life, s0, s1, shade, a, o) { this.emit(PUFF, x, y, z, vx, vy, vz, life, s0, s1, shade, shade, shade, a, { drag: 1.4, rv: this.G.rng.range(-0.7, 0.7), fadeIn: 0.12, ...o }); }

  sparks(p, nx, ny, nz, n, speed) {
    const r = this.G.rng;
    for (let i = 0; i < n; i++) {
      const s = speed * r.range(0.35, 1);
      this.emit(STREAK, p.x, p.y, p.z, (nx + r.spread() * 0.9) * s, (ny + r.spread() * 0.9) * s + 1, (nz + r.spread() * 0.9) * s, r.range(0.12, 0.42), 0.02, 0.008, 9, 4.6, 1.6, 1, { grav: FX.gravity, floor: true, len: 0.035, drag: 0.6 });
    }
  }

  dust(p, nx, ny, nz, n, shade, speed, size) {
    const r = this.G.rng;
    for (let i = 0; i < n; i++) {
      const s = speed * r.range(0.3, 1);
      this.emit(PUFF, p.x + nx * 0.03, p.y + ny * 0.03, p.z + nz * 0.03, nx * s + r.spread() * 0.5, ny * s + r.range(0, 0.5), nz * s + r.spread() * 0.5, r.range(0.45, 1.1), 0.08, size * r.range(0.7, 1.3), shade[0], shade[1], shade[2], 0.42, { drag: 3.2, rv: r.spread(), fadeIn: 0.05 });
    }
  }

  chips(p, nx, ny, nz, n, shade, speed) {
    const r = this.G.rng;
    for (let i = 0; i < n; i++) {
      const s = speed * r.range(0.3, 1);
      this.emit(CHIP, p.x, p.y, p.z, (nx + r.spread() * 0.7) * s, (ny + r.spread() * 0.7) * s + 1.2, (nz + r.spread() * 0.7) * s, r.range(0.4, 0.95), r.range(0.015, 0.045), 0.012, shade[0], shade[1], shade[2], 1, { grav: FX.gravity, floor: true, rv: r.range(-16, 16) });
    }
  }

  // A bullet hitting the world. n is the surface normal, d the travel direction.
  impact(p, nx, ny, nz, surf, d) {
    const r = this.G.rng, kick = 0.35, rx = nx + d.x * -kick, ry = ny + d.y * -kick, rz = nz + d.z * -kick;
    if (surf === 'metal') { this.sparks(p, rx, ry, rz, FX.sparkCount, 7.5); this.emit(GLOW, p.x + nx * 0.03, p.y + ny * 0.03, p.z + nz * 0.03, 0, 0, 0, 0.07, 0.5, 0.2, 5, 3.4, 1.8, 1); this.dust(p, rx, ry, rz, 1, [0.5, 0.5, 0.5], 1.2, 0.35); this.mark('metal', p, nx, ny, nz, r.range(0.07, 0.1)); }
    else if (surf === 'glass') { this.chips(p, rx, ry, rz, 12, [0.8, 0.9, 0.95], 3.4); this.sparks(p, rx, ry, rz, 3, 4); this.mark('glass', p, nx, ny, nz, r.range(0.34, 0.6)); }
    else if (surf === 'wood') { this.chips(p, rx, ry, rz, 8, [0.42, 0.27, 0.14], 3.4); this.dust(p, rx, ry, rz, 3, [0.55, 0.44, 0.32], 1.5, 0.5); this.mark('hole', p, nx, ny, nz, r.range(0.08, 0.12)); }
    else if (surf === 'soft') { this.dust(p, rx, ry, rz, 3, [0.4, 0.38, 0.34], 1.2, 0.4); this.mark('hole', p, nx, ny, nz, 0.07); }
    else {
      const tone = surf === 'brick' ? [0.52, 0.32, 0.24] : surf === 'asphalt' ? [0.33, 0.33, 0.34] : [0.62, 0.6, 0.56];
      this.dust(p, rx, ry, rz, 4, tone, 2.1, 0.62); this.chips(p, rx, ry, rz, 7, tone, 3.6); if (r.chance(0.55)) this.sparks(p, rx, ry, rz, 3, 5);
      this.mark('hole', p, nx, ny, nz, r.range(0.11, 0.17));
    }
  }

  shatter(p, d) {                                     // a bottle
    const r = this.G.rng; for (let i = 0; i < 26; i++) { const s = r.range(1, 5); this.emit(CHIP, p.x, p.y + r.spread() * 0.1, p.z, d.x * s + r.spread() * 2.2, r.range(0.4, 3.4), d.z * s + r.spread() * 2.2, r.range(0.5, 1.1), r.range(0.02, 0.055), 0.012, 0.34, 0.62, 0.38, 1, { grav: FX.gravity, floor: true, rv: r.range(-14, 14) }); }
    for (let i = 0; i < 4; i++) this.emit(PUFF, p.x, p.y, p.z, d.x + r.spread(), r.range(0.2, 1), d.z + r.spread(), r.range(0.3, 0.6), 0.08, 0.5, 0.8, 0.9, 0.85, 0.22, { drag: 3 }); this.sparks(p, d.x, 0.4, d.z, 4, 4);
  }

  blood(p, d, amount) {
    const r = this.G.rng, n = Math.round(9 * amount), k = FX.bloodScale;
    for (let i = 0; i < 3 * amount; i++) this.emit(PUFF, p.x, p.y, p.z, d.x * r.range(0.4, 2) + r.spread() * 0.4, d.y + r.range(-0.1, 0.6), d.z * r.range(0.4, 2) + r.spread() * 0.4, r.range(0.22, 0.42), 0.06, 0.34 * k, 0.30, 0.02, 0.018, 0.55, { drag: 3 });
    for (let i = 0; i < n; i++) this.emit(CHIP, p.x, p.y, p.z, d.x * r.range(0.5, 4) + r.spread() * 1.2, r.range(-0.3, 1.8), d.z * r.range(0.5, 4) + r.spread() * 1.2, r.range(0.35, 0.7), r.range(0.015, 0.04), 0.012, 0.22, 0.01, 0.01, 1, { grav: FX.gravity, floor: true });
    const h = this.G.physics.ray(v1.set(p.x, p.y, p.z), v2.copy(d), 2.6, { bullets: true, ground: false });
    if (h.hit) this.mark('blood', v3.copy(v1).addScaledVector(v2, h.t), h.nx, h.ny, h.nz, r.range(0.25, 0.55) * k);
    else { const gx = p.x + d.x * r.range(0.3, 1), gz = p.z + d.z * r.range(0.3, 1); this.mark('blood', v3.set(gx, heightAt(gx, gz), gz), 0, 1, 0, r.range(0.25, 0.6) * k); }
  }

  tracer(a, b, len) {
    v1.subVectors(b, a); const d = v1.length(); if (d < 3) return;
    v1.divideScalar(d); const s = GUNS.tracerSpeed, l = Math.min(len || 5, d * 0.5);
    this.emit(STREAK, a.x + v1.x * 1.5, a.y + v1.y * 1.5, a.z + v1.z * 1.5, v1.x * s, v1.y * s, v1.z * s, (d - 1.5) / s, 0.026, 0.02, 6, 4.1, 2.1, 0.85, { len: l / s });
  }

  casingSmoke(p, d) { const r = this.G.rng; this.smoke(p.x, p.y, p.z, d.x * 0.9 + r.spread() * 0.2, 0.35, d.z * 0.9 + r.spread() * 0.2, r.range(0.5, 0.9), 0.05, 0.36, 0.72, 0.15); }

  muzzle(p, d, big) {
    const r = this.G.rng, n = FX.smokeWisps + (big ? 4 : 0);
    for (let i = 0; i < n; i++) { const s = r.range(0.6, big ? 5 : 2.6); this.smoke(p.x, p.y, p.z, d.x * s + r.spread() * 0.25, d.y * s + r.range(0.05, 0.3), d.z * s + r.spread() * 0.25, r.range(0.3, 0.75), 0.05, big ? 0.7 : 0.36, 0.75, big ? 0.2 : 0.13, { drag: 4.5 }); }
    if (big) for (let i = 0; i < 6; i++) { const s = r.range(8, 20); this.emit(STREAK, p.x, p.y, p.z, d.x * s + r.spread() * 2.4, d.y * s + r.spread() * 2.4, d.z * s + r.spread() * 2.4, r.range(0.05, 0.13), 0.018, 0.01, 8, 4.4, 1.4, 1, { len: 0.03, drag: 3 }); }
    this.flash(p.x + d.x * 0.35, p.y + d.y * 0.35 + 0.05, p.z + d.z * 0.35, GUNS.flashLight * (big ? 2 : 1), GUNS.flashTime);
  }

  flash(x, y, z, power, time) { if (this.lightT > 0 && this.lightI > power) return; this.light.position.set(x, y, z); this.lightI = power; this.lightT = this.lightMax = time; }

  explosion(x, y, z) {
    const r = this.G.rng;
    for (let i = 0; i < 22; i++) this.emit(FIRE, x + r.spread(), y + r.range(0, 0.8), z + r.spread(), r.spread() * 5, r.range(1.5, 6), r.spread() * 5, r.range(0.35, 0.95), 0.9, r.range(2, 3.6), 7, 2.6, 0.6, 1, { drag: 2.4, rv: r.spread() * 2, solid: 0.35 });
    for (let i = 0; i < 26; i++) this.smoke(x + r.spread() * 1.4, y + r.range(0.3, 1.6), z + r.spread() * 1.4, r.spread() * 3, r.range(1.5, 4.6), r.spread() * 3, r.range(1.6, 4.4), 1, r.range(3, 5.4), 0.09, 0.62, { drag: 0.9 });
    this.sparks({ x, y: y + 0.6, z }, 0, 0.8, 0, 46, 15); this.chips({ x, y: y + 0.6, z }, 0, 0.9, 0, 34, [0.05, 0.05, 0.05], 11);
    this.flash(x, y + 1.6, z, 420, 0.45); this.mark('scorch', v3.set(x, heightAt(x, z), z), 0, 1, 0, 6.4);
  }

  fire(x, y, z, k, dt) {
    const r = this.G.rng;
    if (r.chance(dt * 26 * k)) this.emit(FIRE, x + r.spread() * 0.5, y, z + r.spread() * 0.4, r.spread() * 0.4, r.range(1, 2.2), r.spread() * 0.4, r.range(0.3, 0.6), 0.5, 0.18, 5, 1.8, 0.4, 0.9, { drag: 0.6, solid: 0.15 });
    if (r.chance(dt * 9 * k)) this.smoke(x, y + 0.6, z, r.spread() * 0.6, r.range(1.6, 2.8), r.spread() * 0.6, r.range(1.4, 2.6), 0.5, 2.3, 0.07, 0.42);
  }

  jet(x, y, z, k, dt) {                               // a broken hydrant
    const r = this.G.rng, many = (rate) => { const n = rate * k * dt; return Math.floor(n) + (r.chance(n % 1) ? 1 : 0); };
    for (let i = many(FX.jet[0]); i > 0; i--) this.emit(STREAK, x + r.spread() * 0.08, y + 0.15, z + r.spread() * 0.08, r.spread() * 1.0, r.range(6.4, 9.2) * k, r.spread() * 1.0, r.range(1.15, 1.6), 0.03, 0.05, 0.4, 0.45, 0.52, 0.6, { grav: FX.gravity, drag: 0.1, floor: true, len: 0.075 });   // the hard column and the drops falling back
    for (let i = many(FX.jet[1]); i > 0; i--) this.emit(PUFF, x + r.spread() * 0.08, y + 0.2, z + r.spread() * 0.08, r.spread() * 0.8, r.range(5.6, 8.4) * k, r.spread() * 0.8, r.range(0.9, 1.35), 0.12, r.range(0.45, 0.85), 1.0, 1.08, 1.18, 0.5, { grav: FX.gravity, drag: 0.15, floor: true });
    for (let i = many(FX.jet[2]); i > 0; i--) { const a = r.range(0, 6.28), v = r.range(0.8, 2.2); this.emit(PUFF, x + Math.sin(a) * 0.3, y + 0.15, z + Math.cos(a) * 0.3, Math.sin(a) * v, r.range(0.4, 1.3), Math.cos(a) * v, r.range(0.8, 1.4), 0.3, r.range(1.1, 1.8), 0.74, 0.8, 0.88, 0.26, { grav: 1.5, drag: 1.2, floor: true, fadeIn: 0.1 }); }   // spray round the foot
  }

  // ---------------------------------------------------------------- decals
  write(i, kind, p, q, w, h, alpha) {
    this.dPos.setXYZW(i, p.x, p.y, p.z, w); this.dRot.setXYZW(i, q.x, q.y, q.z, q.w); this.dInfo.setXYZW(i, DECALS[kind], h, alpha, this.G.rng.next());
    for (const a of [this.dPos, this.dRot, this.dInfo]) { a.addUpdateRange(i * 4, 4); a.needsUpdate = true; }
  }

  mark(kind, p, nx, ny, nz, size) {
    q1.setFromUnitVectors(FWD, v1.set(nx, ny, nz));
    const spin = new THREE.Quaternion().setFromAxisAngle(FWD, this.G.rng.range(0, 6.28));
    q1.multiply(spin);
    this.write(this.di, kind, v2.set(p.x + nx * 0.006, p.y + ny * 0.012, p.z + nz * 0.006), q1, size, size, 1);
    this.di = (this.di + 1) % FX.decals;
  }

  skid(x0, z0, x1, z1, width, alpha) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.05) return;
    m1.makeBasis(v1.set(dz / l, 0, -dx / l), v2.set(dx / l, 0, dz / l), v3.set(0, 1, 0)); q1.setFromRotationMatrix(m1);
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    this.write(FX.decals + this.si, 'skid', { x, y: heightAt(x, z) + 0.012, z }, q1, width, l * 1.12, alpha);
    this.si = (this.si + 1) % FX.skids;
  }

  // ---------------------------------------------------------------- frame
  update(dt, cam) {
    const { G } = this, d = this.data, L = G.sky.light, rain = U_RAIN(G);
    this.light3.value.set(L.r, L.g, L.b); this.fog.value = G.scene.fog.density;
    this.lightT = Math.max(0, this.lightT - dt); this.light.intensity = this.lightT > 0 ? this.lightI * (this.lightT / this.lightMax) : 0;
    if (rain > 0.05 && !G.room.inside) this.rainSplash(dt, rain);
    let o = this.glows * STRIDE;
    for (const p of this.p) {
      if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) continue;
      const f = Math.max(0, 1 - p.drag * dt);
      p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.rv * dt;
      if (p.floor && p.vy < 0) { const g = heightAt(p.x, p.z) + 0.01; if (p.y < g) { p.y = g; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; p.rv = 0; } }
      const t = 1 - p.life / p.max; let a = p.a;
      if (p.k === PUFF || p.k === FIRE) { a *= 1 - t * t; if (p.fadeIn) a *= Math.min(1, t / p.fadeIn); if (p.k === FIRE) a *= Math.min(1, t * 9); } else if (p.k === CHIP) a *= Math.min(1, p.life * 6); else if (p.k === GLOW || p.k === RING) a *= 1 - t; else a *= Math.min(1, p.life / p.max * 2.5 + 0.2);
      if (o >= d.length) break;
      d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = p.s0 + (p.s1 - p.s0) * (p.k === PUFF ? Math.sqrt(t) : t);
      d[o + 4] = p.r; d[o + 5] = p.g; d[o + 6] = p.b; d[o + 7] = a;
      if (p.k === STREAK) { const s = Math.hypot(p.vx, p.vy, p.vz) || 1; d[o + 8] = p.vx / s; d[o + 9] = p.vy / s; d[o + 10] = p.vz / s; d[o + 11] = Math.max(0.03, s * p.len); }
      d[o + 12] = p.k; d[o + 13] = p.rot; d[o + 14] = p.k === STREAK ? 1 : p.solid; d[o + 15] = p.seed;
      o += STRIDE;
    }
    const n = o / STRIDE;
    this.sprites.geometry.instanceCount = n; this.sprites.visible = n > 0;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, o); this.buf.needsUpdate = true;
    this.used = n; this.glows = 0;
    this.decals.geometry.instanceCount = this.nd; this.contact();
    this.rain.visible = rain > 0.03 && !G.room.inside; this.rainU.uAmount.value = rain; this.rainU.uClock.value = G.time % 600; this.rainU.uCam2.value.copy(cam.position);
  }

  // one patch under every car and under everybody's feet
  contact() {
    const { G } = this, P = this.cPos.array, B = this.cBox.array; let n = 0;
    const add = (x, y, z, yaw, w, l, k, box) => { if (n >= FX.contacts || k < 0.02) return; const o = n++ * 4; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = yaw; B[o] = w; B[o + 1] = l; B[o + 2] = k; B[o + 3] = box; };
    for (const c of G.cars.list) { if (c.pos.x > 250) continue; const g = heightAt(c.pos.x, c.pos.z); add(c.pos.x, g + 0.022, c.pos.z, c.yaw, c.dims.wid / 2 + 0.3, c.dims.len / 2 + 0.26, FX.contactCar * Math.max(0, 1 - Math.max(0, c.pos.y - g) * 1.4), 1); }
    for (const b of G.people) {
      if (b.gone || b.car || !b.actor.group.visible) continue; let x = b.pos.x, z = b.pos.z, r = 0.44, k = FX.contactBody; const g = b.pos.y > 30 && G.room.inside ? b.pos.y : heightAt(x, z); k *= Math.max(0, 1 - Math.max(0, b.pos.y - g) * 1.6);
      if (b.dead) { b.actor.bone('chest', v2); x = v2.x; z = v2.z; r = 0.85; k = FX.contactBody * 0.8; }
      add(x, g + 0.024, z, 0, r, r, k, 0);
    }
    this.contacts.geometry.instanceCount = n; this.contacts.visible = n > 0;
    for (const a of [this.cPos, this.cBox]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }

  rainSplash(dt, amount) {
    const { G } = this, r = G.rng, c = G.focus;
    let n = WEATHER.splashRate * amount * dt; n = Math.floor(n) + (r.chance(n % 1) ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, 6.283), d = WEATHER.splashRadius * Math.sqrt(r.next()), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, y = heightAt(x, z) + 0.02;
      this.emit(RING, x, y, z, 0, 0, 0, 0.26, 0.03, r.range(0.12, 0.24), 1.1, 1.2, 1.35, 0.55);
      if (r.chance(0.5)) this.emit(CHIP, x, y, z, r.spread() * 0.6, r.range(0.7, 1.5), r.spread() * 0.6, 0.2, 0.012, 0.008, 1.2, 1.3, 1.4, 0.6, { grav: FX.gravity });
    }
  }
}

const U_RAIN = (G) => G.sky.cur.rain;
