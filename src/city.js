// The city north of the block: buildings, streets, river, trees and lamps, and the ground people and cars move on there.
// Everything comes from assets/city2.pack (tools/city.py) and the stacked surface pictures (tools/textures.py).
import * as THREE from 'three';
import { loadPack, points, turned } from './pack.js';
import { meshesOf } from './assets.js';
import { U, NOISE, WET, leaves, wetSurface } from './shaders.js';
import { setCity, heightAt } from './physics.js';
import { STREET, CITY as C, LAMPS } from './config.js';

const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// what a bullet or a shoe meets, by surface number
const FEEL = ['asphalt', 'concrete', 'soft', 'soft', 'brick', 'concrete', 'brick', 'metal', 'wood', 'concrete', 'glass', 'concrete', 'asphalt', 'metal', 'metal', 'concrete'];

// Cut the tall picture into the layers of one array texture.
export function layersOf(image, size, color, anisotropy) {
  const n = Math.round(image.height / size), c = document.createElement('canvas'); c.width = size; c.height = image.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
  const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, size, size * n).data.buffer), size, size, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}

const VERT_HEAD = /* glsl */`#include <common>
attribute float surf; varying vec3 vAt; varying vec3 vUpward; flat varying float vKind; varying vec4 vTint;`;
// painted lines are pulled a touch towards the eye, so they do not flicker against the road far away
const VERT_END = /* glsl */`#include <project_vertex>\nif(surf>10.5&&surf<11.5&&normal.y>.9) gl_Position.z-=4e-5*gl_Position.w;`;
const VERT_BODY = /* glsl */`#include <begin_vertex>
vAt=position; vUpward=normal; vKind=surf; vTint=vec4(pow(color.rgb,vec3(2.2)),color.a);`;

const FRAG_HEAD = /* glsl */`#include <common>
uniform sampler2DArray tSurfC,tSurfN; uniform float uTile[14]; uniform vec3 uMean[14]; uniform sampler2D tOpen; uniform vec4 uOpen; uniform float uNight,uGlow;
varying vec3 vAt; varying vec3 vUpward; flat varying float vKind; varying vec4 vTint;
${NOISE}${WET}
vec3 cityN; float cityR,cityAO; vec3 cityE;
// A lit or dark room behind the glass: walk from the pane to the wall, floor or ceiling the eye would meet.
vec3 roomBehind(vec2 at,vec3 d,vec2 size,float shop,out float lit){
  vec2 id=floor(at/size),f=at-id*size; float r=h21(id+7.1),r2=h21(id+31.7),deep=2.6+r2*2.;
  vec3 k=vec3((d.x>0.?size.x-f.x:-f.x)/(abs(d.x)<1e-4?1e-4:d.x),(d.y>0.?size.y-f.y:-f.y)/(abs(d.y)<1e-4?1e-4:d.y),deep/max(d.z,1e-3));
  float t=min(k.x,min(k.y,k.z)); vec3 q=vec3(f,0.)+d*t; vec3 wall=mix(vec3(.62,.5,.38),vec3(.42,.5,.55),r2)*(.7+.3*r);
  vec3 c=wall; if(t==k.y) c=d.y>0.?vec3(.75):vec3(.22,.17,.13); else if(t==k.z){ float p=step(.35,fract(q.x*.9+r*3.))*step(q.y,1.3+r); c=mix(wall,wall*.35,p); }
  lit=step(1.-mix(.42,.8,shop),r); vec2 lamp=vec2(q.x-size.x*.5,q.z-deep*.5); float near=1./(1.+dot(lamp,lamp)*.35+max(0.,size.y-q.y)*.35);
  c*=.35+1.5*near; if(t==k.y&&d.y>0.) c+=vec3(1.4)*smoothstep(.5,.2,length(lamp));
  float blind=step(.62,h21(id+3.3))*(1.-shop); c=mix(c,vec3(.75,.68,.55)*(.55+.25*step(.3,fract(at.y*7.))),blind*step(size.y*(.25+.6*r2),f.y)*step(.4,r2));
  return c*mix(vec3(1.,.78,.5),vec3(.86,.94,1.),step(.72,r2));
}
void citySurface(inout vec3 albedo){
  vec3 n=normalize(vUpward),a=abs(n); vec2 uv; vec3 T,B; float up=0.;
  if(a.y>.7){ uv=vec2(vAt.x,-vAt.z); T=vec3(1.,0.,0.); B=vec3(0.,0.,-1.); up=1.; }
  else if(a.x>a.z){ float s=sign(n.x); uv=vec2(-vAt.z*s,vAt.y); T=vec3(0.,0.,-s); B=vec3(0.,1.,0.); }
  else { float s=sign(n.z); uv=vec2(vAt.x*s,vAt.y); T=vec3(s,0.,0.); B=vec3(0.,1.,0.); }
  int kind=int(vKind+.5),L=kind==14?11:kind==15?5:kind; vec2 w=uv/uTile[L]; vec4 c=texture(tSurfC,vec3(w,float(L))),m=texture(tSurfN,vec3(w,float(L)));
  float big=vn(vAt.xz*.045+3.)*.6+vn(uv*.31+9.)*.4;
  if(L==0||L==2||L==3||L==9||L==12){ vec2 w2=w*.39+vec2(.37,.71); float k=smoothstep(.38,.62,vn(vAt.xz*.17+1.7)); c=mix(c,texture(tSurfC,vec3(w2,float(L))),k); m=mix(m,texture(tSurfN,vec3(w2,float(L))),k); }
  albedo=vTint.rgb*mix(vec3(1.),c.rgb/uMean[L],kind==14?0.:kind==7?.35:.92); cityR=clamp(m.b,.18,1.); cityE=vec3(0.); cityAO=vTint.a;
  vec2 bump=m.rg*2.-1.; float metal=0.; if(kind==10||kind==14) bump=vec2(0.);
  if(up>.5){ albedo*=.74+.52*big; if(vAt.y<2.4) cityAO*=texture2D(tOpen,(vec2(vAt.x,-vAt.z)-uOpen.xy)*uOpen.zw).r; if(kind==2) albedo=mix(albedo,albedo*vec3(1.25,1.05,.62),smoothstep(.45,.7,vn(vAt.xz*.09+20.))*.6); if(kind==0||kind==12){ float patch_=smoothstep(.60,.63,vn(vAt.xz*vec2(.21,.13)+4.)); albedo*=1.-.22*patch_; } }
  else if(kind!=10&&kind!=14&&kind!=2){ float run=vn(vec2(uv.x*1.9,uv.y*.13))*vn(vec2(uv.x*.47+5.,uv.y*.31)); albedo*=(.80+.36*big)*(1.-.42*smoothstep(.22,.6,run)*smoothstep(0.,6.,uv.y+2.))*mix(.62,1.,smoothstep(-.1,1.5,vAt.y+.4*big)); }
  vec3 eye=normalize(cameraPosition-vAt),V3=vec3(-dot(eye,T),-dot(eye,B),max(.05,dot(eye,n)));
  if(kind==10){
    float lit,shop=1.-step(4.2,vAt.y); vec3 room=roomBehind(uv+vec2(.4,.1),V3,vec2(mix(2.7,4.6,shop),3.3),shop,lit); float far=smoothstep(140.,50.,length(cameraPosition-vAt));
    room=mix(vec3(.34,.29,.22),room,far); albedo=room*.10+vTint.rgb*.035; cityR=.07; cityE=room*(lit*uNight*uGlow*(.45+.25*shop)+.05*(1.-uNight)+shop*.10*(1.-uNight));
  } else if(kind==15&&up<.5){
    vec2 g=vec2(uv.x/2.9,uv.y/3.3),id=floor(g),f=fract(g); float e=.02+length(fwidth(g)); float pane=smoothstep(.16-e,.16+e,f.x)*smoothstep(.84+e,.84-e,f.x)*smoothstep(.22-e,.22+e,f.y)*smoothstep(.80+e,.80-e,f.y); pane*=1.-.8*smoothstep(.03+e*.5,.012,abs(f.x-.5))*step(length(fwidth(g)),.08);
    float r=h21(id+vec2(floor(n.x*2.),floor(n.z*2.))*17.),lit=step(.6,r); albedo=mix(albedo,vec3(.045,.055,.065),pane); cityR=mix(cityR,.12,pane); bump*=1.-pane; cityE=pane*lit*mix(vec3(1.,.72,.42),vec3(.8,.92,1.),step(.86,r))*(.35+.65*fract(r*91.))*uNight*uGlow*.7;
  } else if(kind==14){ cityE=vTint.rgb*uNight*5.; cityR=.35; }
  cityN=normalize(T*bump.x+B*bump.y+n*max(.35,sqrt(max(0.,1.-dot(bump,bump)))));
}`;

// One material draws every building and street: the picture is chosen per face and laid over it from the world position.
function cityMaterial(tex, info, open, grid) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }); m.name = 'city';
  m.onBeforeCompile = (s) => {
    for (const k of Object.keys(U)) s.uniforms[k] = U[k];
    Object.assign(s.uniforms, { tSurfC: { value: tex.color }, tSurfN: { value: tex.bump }, uTile: { value: info.layers.map((l) => l.m) }, uMean: { value: info.layers.map((l) => new THREE.Vector3(...l.mean)) }, tOpen: { value: open }, uOpen: { value: new THREE.Vector4(grid[0], grid[1], 1 / (grid[2] * grid[4]), 1 / (grid[3] * grid[4])) }, uGlow: { value: C.windowGlow } });
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT_BODY).replace('#include <project_vertex>', VERT_END);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_HEAD)
      .replace('#include <color_fragment>', 'citySurface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=cityR;')
      .replace('#include <normal_fragment_maps>', /* glsl */`normal=normalize(mat3(viewMatrix)*cityN);
      if(uWet>.01){
        float flatGround=step(.8,vUpward.y)*step(vAt.y,1.6),hard=(vKind<1.5||vKind>11.5)?1.:.25,pud=puddleMask(vAt.xz)*flatGround*hard;
        diffuseColor.rgb*=mix(1.,mix(.76,.5,flatGround),uWet)*mix(1.,.72,pud);
        roughnessFactor=mix(roughnessFactor,max(.2,roughnessFactor*mix(.7,.45,flatGround)),uWet); roughnessFactor=mix(roughnessFactor,.05,pud);
        if(pud>.01){ vec2 rp=ripples(vAt.xz)*.22+(vec2(vn(vAt.xz*3.+uTime*.6),vn(vAt.zx*3.-uTime*.5))-.5)*.02; normal=normalize(mix(normal,nonPerturbedNormal+mat3(viewMatrix)*vec3(rp.x,0.,rp.y),pud)); }
      }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=cityE;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=cityAO; reflectedLight.indirectSpecular*=mix(1.,cityAO,.8); reflectedLight.directDiffuse*=mix(1.,cityAO,.25);');
  };
  m.customProgramCacheKey = () => 'city'; return m;
}

function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0d2a30, roughness: 0.09, metalness: 0 }); m.name = 'water';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime; s.uniforms.uRain = U.uRain;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime,uRain; varying vec3 vAt;\n${NOISE}
      float swell(vec2 p){ return vn(p*.11+uTime*vec2(.11,.05))*1.5+vn(p*.31-uTime*vec2(.13,.21))*.55+vn(p*.93+uTime*vec2(.4,-.33))*.2+vn(p*2.7+uTime*vec2(-.7,.6))*.07; }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`{ vec2 p=vAt.xz; float d=length(cameraPosition-vAt),e=.12+d*.004,h=swell(p),k=(1.-smoothstep(40.,420.,d)*.8)*(1.+uRain);
        normal=normalize(mat3(viewMatrix)*normalize(vec3((h-swell(p+vec2(e,0.)))/e*.42*k,1.,(h-swell(p+vec2(0.,e)))/e*.42*k))); diffuseColor.rgb*=.7+.5*h*.4; roughnessFactor=mix(.07,.24,smoothstep(30.,500.,d)); }`);
  };
  m.customProgramCacheKey = () => 'water'; return m;
}

// Fetch everything the city needs.
export async function loadCity(base, anisotropy, progress) {
  const part = [0, 0, 0], report = (i, k) => { part[i] = k; progress(part[0] * 0.6 + part[1] * 0.2 + part[2] * 0.2); }, image = (n, i) => new THREE.ImageLoader().loadAsync(base + n).then((x) => { report(i, 1); return x; });
  const [pack, color, bump, map, info] = await Promise.all([loadPack(base + 'city2.pack', (k) => report(0, k)), image('surface_c.webp', 1), image('surface_n.webp', 2), image('citymap.png', 2), fetch(base + 'surface.json').then((r) => r.json())]);
  return { pack, map, info, tex: { color: layersOf(color, info.size, true, anisotropy), bump: layersOf(bump, info.size, false, anisotropy) } };
}

export class City {
  constructor(G) { this.G = G; this.group = new THREE.Group(); this.group.name = 'city'; G.scene.add(this.group); this.lights = []; this.timer = 0; }

  build(pack, tex, info) {
    const { G } = this, meta = this.meta = pack.meta, grid = meta.grid, [x0, y0, W, H, r] = grid;
    const open = new THREE.DataTexture(pack.get('sky'), W, H, THREE.RedFormat); open.minFilter = open.magFilter = THREE.LinearFilter; open.needsUpdate = true;
    this.mat = cityMaterial(tex, info, open, grid);
    this.chunks = meta.chunks.map((c, i) => {
      const g = new THREE.BufferGeometry(), add = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm));
      add('position', points(pack.get('c' + i + '.p'), c), 3); add('normal', turned(pack.get('c' + i + '.n')), 3, true); add('color', pack.get('c' + i + '.c'), 4, true); add('surf', pack.get('c' + i + '.s'), 1);
      g.setIndex(new THREE.BufferAttribute(pack.get('c' + i + '.i'), 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mat); m.name = 'city_' + i; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = !c.far; m.renderOrder = c.far ? 3 : 1; this.group.add(m); return m;
    });
    const water = this.water = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), waterMaterial()); water.position.set(0, C.waterLevel, -1363); water.name = 'water'; water.receiveShadow = true; water.matrixAutoUpdate = false; water.updateMatrix(); water.renderOrder = 4; this.group.add(water);

    // where people and cars can go
    setCity({ x0, y0, w: W, h: H, r, ground: pack.get('ground'), kind: pack.get('kind'), feel: FEEL });
    const boxes = pack.get('boxes'), tall = meta.heights;
    for (let k = 0; k < boxes.length; k += 5) {
      const a = x0 + boxes[k] * r, b = -(y0 + boxes[k + 1] * r), c = boxes[k + 4];
      G.physics.add(a, -3, b - boxes[k + 3] * r, a + boxes[k + 2] * r, tall[c], b, c === 1 ? 'none' : 'concrete');
    }
    const green = [];                                   // something growing in the flower boxes
    for (const [kind, x, n, turn = 0] of STREET.things) { const at = { planter: [-0.24, 0.24], trough: [-0.38, 0, 0.38] }[kind]; if (at) for (const d of at) { const a = turn * Math.PI / 180, g = heightAt(x, -n) + 0.3; green.push(x + Math.cos(a) * d, n + Math.sin(a) * d, g, g + 0.52, 0.26); } }
    this.plant([...pack.get('trees'), ...green.map((v) => v * 50)]); this.light(meta);
    return this;
  }

  // --- trees: the block's own two kinds, light versions far away
  plant(list) {
    const { G } = this, { nodes, mats } = G.assets, n = list.length / 5, r = G.rng, kinds = ['tree', 'tree2'], src = kinds.map((k) => { const m = meshesOf(nodes['P_' + k]); return { leaf: m.find((o) => o.material.name === 'leaves').geometry, wood: m.find((o) => o.material.name !== 'leaves').geometry }; });
    const thin = (g, keep, grow) => {                    // every few leaf cards, made larger, stand in for all of them
      const a = g.attributes, ix = g.index.array, out = new THREE.BufferGeometry(), quads = []; for (let i = 0; i + 5 < ix.length; i += 6) quads.push([...ix.slice(i, i + 6)]);
      const use = quads.filter((q, i) => i % keep === 0), ids = [...new Set(use.flat())], at = new Map(ids.map((v, i) => [v, i])), names = Object.keys(a);
      for (const k of names) { const s = a[k], T = s.array.constructor, d = new T(ids.length * s.itemSize); ids.forEach((v, i) => { for (let c = 0; c < s.itemSize; c++) d[i * s.itemSize + c] = s.array[v * (s.isInterleavedBufferAttribute ? s.data.stride : s.itemSize) + (s.offset || 0) + c]; }); out.setAttribute(k, new THREE.BufferAttribute(d, s.itemSize, s.normalized)); }
      const p = out.attributes.position; for (const q of use) { const v = [...new Set(q)].map((i) => at.get(i)), m = [0, 1, 2].map((c) => v.reduce((s, i) => s + p.array[i * 3 + c], 0) / v.length); for (const i of v) for (let c = 0; c < 3; c++) p.array[i * 3 + c] = m[c] + (p.array[i * 3 + c] - m[c]) * grow; }
      out.setIndex(use.flat().map((i) => at.get(i))); return out;
    };
    const plain = (g) => { const o = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) { const s = g.attributes[k]; if (!s.isInterleavedBufferAttribute) { o.setAttribute(k, s); continue; } const T = s.array.constructor, d = new T(s.count * s.itemSize); for (let i = 0; i < s.count; i++) for (let c = 0; c < s.itemSize; c++) d[i * s.itemSize + c] = s.array[i * s.data.stride + s.offset + c]; o.setAttribute(k, new THREE.BufferAttribute(d, s.itemSize, s.normalized)); } o.setIndex(g.index); return o; };
    const leafG = src.map((s) => plain(s.leaf)), woodG = src.map((s) => plain(s.wood)), farG = src.map((s) => thin(s.leaf, C.farLeaves, C.farGrow)), names = Object.keys(leafG[0].attributes);
    const count = (l) => [l.reduce((a, g) => a + g.attributes.position.count, 0), l.reduce((a, g) => a + g.index.count, 0)];
    const leafMat = mats.leaves.clone(); leaves(leafMat); leafMat.customProgramCacheKey = () => 'leavesCity';
    const woodMat = mats.palette.clone(); wetSurface(woodMat, 'wood');
    const L = this.leaf = new THREE.BatchedMesh(n, ...count([...leafG, ...farG]), leafMat), T = this.wood = new THREE.BatchedMesh(n, ...count(woodG), woodMat);
    const near = leafG.map((g) => L.addGeometry(g)), far = farG.map((g) => L.addGeometry(g)), wood = woodG.map((g) => T.addGeometry(g));
    this.trees = [];
    for (let i = 0; i < n; i++) {
      const x = list[i * 5] / 50, y = list[i * 5 + 1] / 50, g = list[i * 5 + 2] / 50, hi = list[i * 5 + 3] / 50, rad = list[i * 5 + 4] / 50, tall = hi - g, k = r.next() < 0.5 ? 0 : 1, bush = tall < C.bushBelow;
      const own = k ? 8.01 : 7.07, wide = k ? 2.1 : 2.6, s = bush ? 0 : Math.max(0.42, (tall * r.range(1.1, 1.35)) / own), sx = bush ? Math.max(0.24, rad * 1.15 / wide) : s * r.range(0.85, 1.1), sy = bush ? tall / (k ? 4.6 : 4.2) : s;
      const id = L.addInstance(near[k]); M.compose(V.set(x, bush ? g - (k ? 3.1 : 2.6) * sy : g, -y), Q.setFromAxisAngle(UP, r.range(0, 6.28)), S.set(sx, sy, sx)); L.setMatrixAt(id, M);
      if (!bush) { const w = T.addInstance(wood[k]); T.setMatrixAt(w, M); }
      const near2 = heightAt(x, -y) > -2; if (near2 && !bush) G.physics.add(x - 0.2 * sx, g - 1, -y - 0.2 * sx, x + 0.2 * sx, g + 3 * s, -y + 0.2 * sx, 'wood');
      this.trees.push({ id, x, z: -y, geo: [near[k], far[k]], lod: 0 });
    }
    for (const b of [L, T]) { b.castShadow = b.receiveShadow = true; b.sortObjects = false; b.name = 'trees'; this.group.add(b); }
    this.group.updateMatrixWorld(true);
  }

  // --- street lamps like the ones on the block, and the round ones of the fairground
  light(meta) {
    const { G } = this, { nodes, mats } = G.assets, node = nodes.P_lamp, l = JSON.parse(node.userData.light), geo = meshesOf(node)[0].geometry, mat = mats.palette.clone(); wetSurface(mat, 'lamps');
    const b = this.posts = new THREE.InstancedMesh(geo, mat, meta.lamps.length); b.castShadow = b.receiveShadow = true; b.name = 'lamps'; b.frustumCulled = false; this.postMat = mat;
    const warm = new THREE.Color(LAMPS.color), top = Math.max(warm.r, warm.g, warm.b), add = (x, y, z, power, halo, ground) => this.lights.push({ x, y, z, flicker: 0, on: 1, color: LAMPS.color, power, halo, ground, city: true, r: warm.r / top, g: warm.g / top, b: warm.b / top });
    meta.lamps.forEach(([x, y, g, k], i) => {
      M.compose(V.set(x, g, -y), Q.setFromAxisAngle(UP, k * Math.PI / 2), S.set(1, 1, 1)); b.setMatrixAt(i, M); V.set(...l).applyMatrix4(M); add(V.x, V.y, V.z, 1.15, 1, 1);
      G.physics.add(x - 0.12, g - 1, -y - 0.12, x + 0.12, g + 6.3, -y + 0.12, 'metal');
    });
    for (const [x, y, z] of meta.globes) add(x, z, -y, 0.5, 0.75, 0.5);
    this.group.add(b); G.world.lamps.push(...this.lights);
  }

  update(dt, cam, night) {
    U.uNight.value = night; const e = this.G.assets.mats.palette; for (const m of [this.postMat, this.wood.material]) m.emissiveIntensity = e.emissiveIntensity;
    this.timer -= dt; if (this.timer > 0) return; this.timer = 0.4;
    for (const t of this.trees) { const d = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2, lod = d > (t.lod ? C.treeNear : C.treeNear + 6) ** 2 ? 1 : 0; if (lod !== t.lod) { t.lod = lod; this.leaf.setGeometryIdAt(t.id, t.geo[lod]); } }
  }
}
