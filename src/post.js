// Draws the scene into an HDR target, then: wet-street reflections, bloom, filmic tone mapping, grading, vignette and grain.
import * as THREE from 'three';
import { POST, RENDER } from './config.js';
import { U, NOISE, WET } from './shaders.js';

const VERT = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';

const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThreshold,uKnee;
vec3 s(vec2 o){ vec3 c=texture2D(tMap,vUv+o*uTexel).rgb; return any(isnan(c))?vec3(0.):clamp(c,0.,60.); }   // one bad pixel must not bloom over the whole picture
void main(){
  vec3 a=s(vec2(-1.,-1.)),b=s(vec2(1.,-1.)),c=s(vec2(-1.,1.)),d=s(vec2(1.,1.)),e=s(vec2(0.));
  vec3 col=(a+b+c+d)*.2+e*.2;
  if(uThreshold>0.){
    float l=max(col.r,max(col.g,col.b)),k=clamp(l-uThreshold+uKnee,0.,2.*uKnee); k=k*k/(4.*uKnee+1e-4);
    col*=max(k,l-uThreshold)/max(l,1e-4);
  }
  gl_FragColor=vec4(col,1.);
}`;

const UPS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap,tAdd; uniform vec2 uTexel;
void main(){
  vec4 o=uTexel.xyxy*vec4(1.,1.,-1.,0.); vec3 c=texture2D(tMap,vUv).rgb*4.;
  c+=(texture2D(tMap,vUv+o.xw).rgb+texture2D(tMap,vUv+o.zw).rgb+texture2D(tMap,vUv+o.wy).rgb+texture2D(tMap,vUv-o.wy).rgb)*2.;
  c+=texture2D(tMap,vUv+o.xy).rgb+texture2D(tMap,vUv-o.xy).rgb+texture2D(tMap,vUv+o.zy).rgb+texture2D(tMap,vUv-o.zy).rgb;
  gl_FragColor=vec4(c/16.+texture2D(tAdd,vUv).rgb,1.);
}`;

const REFLECT = /* glsl */`
varying vec2 vUv; uniform sampler2D tDepth,tMap; uniform mat4 uInv,uVP; uniform vec3 uCam; uniform vec2 uNearFar;
${NOISE}${WET}
float lin(float d){ return uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x)); }
void main(){
  gl_FragColor=vec4(0.);
  float d=texture2D(tDepth,vUv).r; if(d>=1.) return;
  vec4 wp=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 w=wp.xyz/wp.w;
  if(w.y>.21||w.y<-.05) return;
  float dist=length(w-uCam); if(dist>60.) return;
  vec3 v=(w-uCam)/dist; float pud=puddleMask(w.xz);
  vec2 rp=ripples(w.xz)*.07+(vec2(vn(w.xz*3.+uTime*.6),vn(w.zx*3.-uTime*.5))-.5)*mix(.09,.02,pud);
  float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  rp.y+=(ign-.5)*.10*(1.-pud);
  vec3 n=normalize(vec3(rp.x,1.,rp.y)),r=reflect(v,n); r.y=max(r.y,.015); r=normalize(r);
  float f=.05+.95*pow(1.-clamp(dot(-v,n),0.,1.),5.),gloss=mix(.42*uWet,1.,pud);
  float t=.22*(1.+ign*.3),pt=0.; vec2 hit=vec2(-1.);
  for(int i=0;i<26;i++){
    vec4 c=uVP*vec4(w+r*t,1.); if(c.w<=0.) break;
    vec2 q=c.xy/c.w*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) break;
    float z=lin(texture2D(tDepth,q).r),e=c.w-z;
    if(e>.02&&e<.5+t*.35){
      float lo=pt,hi=t;
      for(int j=0;j<5;j++){ float m=(lo+hi)*.5; vec4 k=uVP*vec4(w+r*m,1.); vec2 kq=k.xy/k.w*.5+.5; if(k.w-lin(texture2D(tDepth,kq).r)>.02) hi=m; else lo=m; }
      vec4 k=uVP*vec4(w+r*hi,1.); hit=k.xy/k.w*.5+.5; break;
    }
    pt=t; t*=1.27;
  }
  if(hit.x<0.) return;
  vec2 blur=vec2(0.,.006)*(1.-pud);
  vec3 col=(min(texture2D(tMap,hit).rgb,vec3(9.))*2.+min(texture2D(tMap,hit+blur).rgb,vec3(9.))+min(texture2D(tMap,hit-blur).rgb,vec3(9.)))*.25;
  vec2 ed=smoothstep(vec2(0.),vec2(.09),hit)*smoothstep(vec2(0.),vec2(.09),1.-hit);
  float k=clamp(f*gloss*ed.x*ed.y*smoothstep(60.,35.,dist),0.,1.);
  gl_FragColor=vec4(col*k,k);
}`;

const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap,tBloom,tReflect,tDepth; uniform mat4 uInv;
uniform float uExposure,uBloom,uVignette,uGrain,uSat,uContrast,uAberration,uClock,uHurt,uFade,uGrey,uWetOn,uAspect; uniform vec3 uTint;
vec3 aces(vec3 c){
  c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;
  vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081;
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);
}
float h(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
void main(){
  vec2 q=vUv-.5; float r2=dot(q,q); vec2 ab=q*r2*uAberration*4.;
  vec3 c=vec3(texture2D(tMap,vUv-ab).r,texture2D(tMap,vUv).g,texture2D(tMap,vUv+ab).b);
  if(uWetOn>.5){
    float d=texture2D(tDepth,vUv).r; vec4 wp=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); float y=wp.y/wp.w;
    if(d<1.&&y<.21&&y>-.05){ vec4 rf=texture2D(tReflect,vUv); c=c*(1.-rf.a)+rf.rgb; }
  }
  c+=texture2D(tBloom,vUv).rgb*uBloom;
  c*=uExposure*uTint/.6;
  c*=1.-uVignette*smoothstep(.12,.75,r2*1.9);
  c=aces(c);
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat*(1.-uGrey*.85)); 
  c=mix(vec3(.18),c,uContrast); c=max(c,0.);
  c=mix(c,vec3(.42,.02,.015)*(.25+l),clamp(uHurt*smoothstep(.05,.42,r2*(uAspect>1.?1.:1.4)),0.,.85));
  c=mix(12.92*c,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(h(vUv*vec2(1920.,1080.)*.5+uClock)-.5)*uGrain;
  gl_FragColor=vec4(c*uFade,1.);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.Camera(); this.scene = new THREE.Scene();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const pass = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    const v = (value) => ({ value });
    this.down = pass(DOWN, { tMap: v(null), uTexel: v(new THREE.Vector2()), uThreshold: v(0), uKnee: v(POST.bloomKnee) });
    this.ups = pass(UPS, { tMap: v(null), tAdd: v(null), uTexel: v(new THREE.Vector2()) });
    this.reflect = pass(REFLECT, { tDepth: v(null), tMap: v(null), uInv: v(new THREE.Matrix4()), uVP: v(new THREE.Matrix4()), uCam: v(new THREE.Vector3()), uNearFar: v(new THREE.Vector2()), uTime: U.uTime, uWet: U.uWet, uRain: U.uRain });
    this.final = pass(FINAL, { tMap: v(null), tBloom: v(null), tReflect: v(null), tDepth: v(null), uInv: this.reflect.uniforms.uInv, uExposure: v(1), uBloom: v(POST.bloomStrength), uVignette: v(POST.vignette), uGrain: v(POST.grain), uSat: v(POST.saturation),
      uContrast: v(POST.contrast), uAberration: v(POST.aberration), uClock: v(0), uHurt: v(0), uFade: v(1), uGrey: v(0), uWetOn: v(0), uAspect: v(1), uTint: v(new THREE.Vector3(1, 1, 1)) });
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: true, samples: Math.min(RENDER.msaaSamples, renderer.capabilities.maxSamples), depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.half = new THREE.WebGLRenderTarget(4, 4, opt); this.mirror = new THREE.WebGLRenderTarget(4, 4, opt);
    this.levels = []; this.back = [];
    for (let i = 0; i < POST.bloomLevels; i++) { this.levels.push(new THREE.WebGLRenderTarget(4, 4, opt)); this.back.push(new THREE.WebGLRenderTarget(4, 4, opt)); }
    this.reflections = true; this.vp = new THREE.Matrix4();
  }

  setSize(w, h) {
    this.w = Math.max(8, Math.round(w)); this.h = Math.max(8, Math.round(h));
    this.hdr.setSize(this.w, this.h);
    let a = Math.max(2, this.w >> 1), b = Math.max(2, this.h >> 1);
    this.half.setSize(a, b); this.mirror.setSize(a, b);
    for (let i = 0; i < this.levels.length; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.levels[i].setSize(a, b); this.back[i].setSize(a, b); }
  }

  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }

  shrink(src, dst, threshold, knee = 0) {
    const u = this.down.uniforms;
    u.tMap.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); u.uThreshold.value = threshold; u.uKnee.value = knee;
    this.pass(this.down, dst);
  }

  render(scene, camera, look) {
    const { r, hdr, half, levels, back } = this;
    r.setRenderTarget(hdr); r.render(scene, camera); this.cost = { calls: r.info.render.calls, tris: r.info.render.triangles };
    r.shadowMap.autoUpdate = false;
    this.shrink(hdr, half, 0);
    const f = this.final.uniforms, wet = this.reflections && U.uWet.value > 0.05;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (wet) {
      const u = this.reflect.uniforms;
      u.tDepth.value = hdr.depthTexture; u.tMap.value = half.texture; u.uVP.value.copy(this.vp); u.uInv.value.copy(this.vp).invert(); u.uCam.value.copy(camera.position); u.uNearFar.value.set(camera.near, camera.far);
      this.pass(this.reflect, this.mirror);
    }
    this.shrink(half, levels[0], POST.bloomThreshold / look.exposure, POST.bloomKnee / look.exposure);
    for (let i = 1; i < levels.length; i++) this.shrink(levels[i - 1], levels[i], 0);
    let last = levels[levels.length - 1];
    for (let i = levels.length - 2; i >= 0; i--) {
      const u = this.ups.uniforms;
      u.tMap.value = last.texture; u.tAdd.value = levels[i].texture; u.uTexel.value.set(1 / last.width, 1 / last.height);
      this.pass(this.ups, back[i]); last = back[i];
    }
    f.tMap.value = hdr.texture; f.tBloom.value = last.texture; f.tReflect.value = this.mirror.texture; f.tDepth.value = hdr.depthTexture; f.uWetOn.value = wet ? 1 : 0;
    f.uExposure.value = look.exposure; f.uClock.value = look.clock % 7.13; f.uHurt.value = look.hurt; f.uGrey.value = look.grey; f.uFade.value = look.fade; f.uGrain.value = look.grain === undefined ? POST.grain : look.grain; f.uAspect.value = this.w / this.h;
    const n = look.night, D = POST.dayTint, N = POST.nightTint;
    f.uTint.value.set(D[0] + (N[0] - D[0]) * n, D[1] + (N[1] - D[1]) * n, D[2] + (N[2] - D[2]) * n);
    this.pass(this.final, null);
    r.shadowMap.autoUpdate = true;
  }
}
