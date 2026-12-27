// Vans, trucks, buses, planes and the helicopter: shapes from assets/fleet.pack and two pictures (all made by tools/fleet.py).
import * as THREE from 'three';
import { loadPack } from './pack.js';
import { U } from './shaders.js';

export async function loadFleet(base, anisotropy, progress) {
  const image = async (n) => { const t = await new THREE.TextureLoader().loadAsync(base + n); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [pack, bus, air] = await Promise.all([loadPack(base + 'fleet.pack', progress), image('bus.webp'), image('air.webp')]);
  const geo = {}, { types, liveries } = pack.meta;
  for (const k of Object.keys(pack.meta.geo)) {
    const i = pack.meta.geo[k], q = pack.get(k + '.p'), p = new Float32Array(q.length), g = new THREE.BufferGeometry(); for (let n = 0; n < q.length; n++) p[n] = q[n] * i.s + i.o[n % 3];
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(pack.get(k + '.n'), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(pack.get(k + '.u'), 2, true)); g.setAttribute('color', new THREE.BufferAttribute(pack.get(k + '.c'), 4, true));
    g.setIndex(new THREE.BufferAttribute(pack.get(k + '.i'), 1)); g.computeBoundingSphere(); g.userData.group = i.g; geo[k] = g;
  }
  for (const k of Object.keys(types)) { const t = types[k], a = t.axles; if (a) Object.assign(t, { wf: a[0][0], wr: a.length > 1 ? a.slice(1).reduce((s, v) => s + v[0], 0) / (a.length - 1) : a[0][0] - 1.6, track: a[0][1] }); }
  return { geo, types, liveries, mats: { bus: enamel(bus, 'bus'), air: enamel(air, 'air') } };
}

// One paint for all of them. The picture carries colour and roughness, every corner its own colour and roughness on top.
// In the batch the instance colour means: vans, the colour of the white parts; buses, which livery. Plus 2: lights on inside. Plus 4: burnt out.
function enamel(map, key) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 1 }); m.name = 'fleet_' + key; m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = U.uWet; s.uniforms.uNight = U.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vEnamel; varying vec2 vState; varying vec3 vShape;')
      .replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
      vEnamel=vec4(pow(color.rgb,vec3(2.2)),color.a); vState=vec2(0.); vShape=position;
      #ifdef USE_BATCHING_COLOR
        vec3 look=getBatchingColor(getIndirectIndex(gl_DrawID)); vState.y=step(3.5,look.r); look.r-=4.*vState.y; vState.x=step(1.5,look.r); look.r-=2.*vState.x;
        if(color.a>.99) vMapUv+=look.gb; else vEnamel.rgb*=mix(vec3(1.),look,step(.3,color.a)*step(color.a,.5)*smoothstep(.45,.7,min(color.r,min(color.g,color.b))));
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vEnamel; varying vec2 vState; varying vec3 vShape; uniform float uWet,uNight; float enamelR;')
      .replace('#include <map_fragment>', /* glsl */`vec4 tx=texture2D(map,vMapUv); if(vEnamel.a>.99&&tx.a<.12) discard;
      diffuseColor.rgb=tx.rgb*vEnamel.rgb*mix(.84,.05,vState.y); enamelR=mix(clamp((tx.a-.25)*1.3333,0.,1.)*vEnamel.a,.9,vState.y);`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(enamelR,.06,1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ndiffuseColor.rgb*=1.-.24*uWet*step(.1,enamelR); roughnessFactor*=1.-.34*uWet;')
      .replace('#include <emissivemap_fragment>', /* glsl */`{ float pane=vState.x*smoothstep(.16,.09,enamelR)*step(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),.12); totalEmissiveRadiance+=pane*uNight*vec3(1.,.80,.52)*(.42+.38*smoothstep(1.2,2.4,vShape.y))*(.75+.25*sin(vShape.z*3.1)); }`);
  };
  m.customProgramCacheKey = () => 'fleet' + key; return m;
}

// A closed route from corner points [x, north, corner radius]: points one metre apart, corners marked as bends with the speed they can be taken at.
export function routePath(corners) {
  const n = corners.length, fine = [], add = (x, y, bend, slow) => fine.push([x, y, bend, slow]);
  for (let i = 0; i < n; i++) {
    const [px, py] = corners[(i + n - 1) % n], [x, y, r] = corners[i], [qx, qy] = corners[(i + 1) % n], la = Math.hypot(x - px, y - py), lb = Math.hypot(qx - x, qy - y), ax = (x - px) / la, ay = (y - py) / la, bx = (qx - x) / lb, by = (qy - y) / lb;
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by), t = r * Math.tan(Math.abs(turn) / 2), sx = x - ax * t, sy = y - ay * t, m = Math.max(2, Math.ceil(Math.abs(turn) * r / 0.2)), side = Math.sign(turn), ox = sx - ay * r * side, oy = sy + ax * r * side;
    if (fine.length) line(fine[fine.length - 1], [sx, sy]);
    for (let k = 0; k <= m; k++) { const a = turn * k / m, c = Math.cos(a), s = Math.sin(a), vx = sx - ox, vy = sy - oy; add(ox + vx * c - vy * s, oy + vx * s + vy * c, true, Math.sqrt(4 * r)); }
  }
  function line(a, b) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.floor(l / 0.2); for (let k = 1; k < m; k++) add(a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, false); }
  line(fine[fine.length - 1], fine[0]);
  const pts = []; let run = 0, last = null;
  for (const p of fine) { if (last) run += Math.hypot(p[0] - last[0], p[1] - last[1]); if (!last || run >= 1) { pts.push({ x: p[0], z: -p[1], bend: p[2], slow: p[3] }); run = 0; } last = p; }
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; p.yaw = Math.atan2(q.x - p.x, q.z - p.z); });
  return pts;
}
