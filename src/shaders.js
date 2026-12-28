// GLSL shared by several modules, and the small patches applied to three.js standard materials (rain, puddles, wind).
export const U = {                                  // global shader inputs, written once per frame by sky.js
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uWind: { value: 1 }, uNight: { value: 0 },
};

export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); }
`;

export const WET = /* glsl */`
uniform float uTime,uWet,uRain;
float puddleMask(vec2 p){
  float n=vn(p*.21)*.55+vn(p*.63+7.3)*.32+vn(p*1.9+3.1)*.13;
  return smoothstep(.62-.17*uWet,.67-.10*uWet,n)*smoothstep(.15,.6,uWet);
}
vec2 ripples(vec2 p){                               // expanding rings from raindrops, as a slope
  vec2 g=vec2(0.);
  for(int k=0;k<2;k++){
    float s=2.3+float(k)*1.7; vec2 q=p*s+float(k)*17.3,i=floor(q),f=fract(q)-.5;
    float r=h21(i),ph=fract(uTime*(1.1+r*.5)+r*7.); vec2 o=(vec2(h21(i+3.1),h21(i+9.7))-.5)*.5;
    float d=length(f-o),e=d-ph*.42;
    g+=(f-o)/max(d,.02)*sin(e*46.)*smoothstep(.07,0.,abs(e))*(1.-ph);
  }
  return g*uRain;
}
`;

function share(s) { for (const k of Object.keys(U)) s.uniforms[k] = U[k]; }

// Roads and pavements: darker and glossier with rain, standing water in the low spots, ripples while it falls.
export function wetGround(mat) {
  mat.onBeforeCompile = (s) => {
    share(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;\n' + NOISE + WET)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
      if(uWet>.01){
        float pud=puddleMask(vGround.xz);
        diffuseColor.rgb*=mix(1.,.5,uWet)*mix(1.,.72,pud);
        roughnessFactor=mix(roughnessFactor,max(.2,roughnessFactor*.45),uWet);
        roughnessFactor=mix(roughnessFactor,.05,pud);
        vec2 rp=ripples(vGround.xz)*.22+(vec2(vn(vGround.xz*3.+uTime*.6),vn(vGround.zx*3.-uTime*.5))-.5)*.02;
        normal=normalize(mix(normal,nonPerturbedNormal+mat3(viewMatrix)*vec3(rp.x,0.,rp.y),pud));
      }`);
  };
  mat.customProgramCacheKey = () => 'wetGround';
}

// Walls, props and cars: a little darker and shinier in the rain.
export function wetSurface(mat, key) {
  mat.onBeforeCompile = (s) => {
    share(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ndiffuseColor.rgb*=1.-.24*uWet; roughnessFactor*=1.-.34*uWet;');
  };
  mat.customProgramCacheKey = () => 'wetSurface' + (key || '');
}

// Leaves: sway in the wind, and light both faces the same way so cards do not look like cards.
export function leaves(mat) {
  mat.onBeforeCompile = (s) => {
    share(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime,uWind;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
      { float k=clamp((transformed.y-1.2)*.3,0.,1.)*uWind;
        transformed.x+=(sin(uTime*1.3+position.x*.6+position.z*.4)*.05+sin(uTime*3.7+position.y*3.+position.x*2.)*.018)*k;
        transformed.z+=(cos(uTime*1.1+position.z*.7)*.04+sin(uTime*4.3+position.y*2.5+position.z*2.)*.016)*k; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.0;\nvec3 normal=normalize(vNormal);\nvec3 nonPerturbedNormal=normal;');
  };
  mat.customProgramCacheKey = () => 'leaves';
}
