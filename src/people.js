// Loads everybody: Lucia from her own file, the rest from one shared file, and the movements they all use.
import * as THREE from 'three';
import { loadPack, geometryOf } from './pack.js';
import { Rig } from './character.js';
import { BODY } from './config.js';

const PLAYER = 'lucia';

export async function loadPeople(base, anisotropy, progress) {
  const part = [0, 0, 0, 0], report = (i, k) => { part[i] = k; progress(part[0] * 0.05 + part[1] * 0.25 + part[2] * 0.3 + part[3] * 0.4); };
  const [clips, own, all] = await Promise.all(['clips', PLAYER, 'people'].map((f, i) => loadPack(base + f + '.pack', (k) => report(i, k))));
  const rig = new Rig(clips), loader = new THREE.TextureLoader(), jobs = [], figures = {}, rough = {};
  let done = 0;
  const picture = (url, color) => { const t = new THREE.Texture(); t.anisotropy = anisotropy; if (color) t.colorSpace = THREE.SRGBColorSpace; jobs.push(loader.loadAsync(url).then((x) => { t.image = x.image; t.needsUpdate = true; report(3, ++done / jobs.length); })); return t; };
  const add = (name, pack, info, url, r, normal) => {
    const map = picture(url + '.webp', true), geo = (k) => (info[k] ? geometryOf(pack, name + '.' + k, info[k]) : null);
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughnessMap: r, metalnessMap: r, metalness: 1, roughness: 1, normalMap: normal ? picture(url + '_n.webp') : null }); mat.name = 'person';
    // hair and lashes are flat strips with see-through pictures
    const hairMat = mat.clone(); hairMat.normalMap = null; hairMat.alphaTest = 0.42; hairMat.alphaToCoverage = true; hairMat.side = hairMat.shadowSide = THREE.DoubleSide;
    figures[name] = { name, rig: rig.person(info), near: geo('near'), far: geo('far'), hair: geo('hair'), farHair: geo('farhair'), band: geo('band'), mat, hairMat, jaw: name === PLAYER ? BODY.jawPlayer : 1, detail: name === PLAYER ? BODY.detailFar * 1.7 : info.close ? BODY.detailFar * 1.4 : BODY.detailFar };
  };
  for (const k of ['close', 'plain']) rough[k] = picture(base + 'people/' + k + '_r.png');
  add(PLAYER, own, own.meta, base + PLAYER, picture(base + PLAYER + '_r.png'), false);
  for (const n of Object.keys(all.meta)) add(n, all, all.meta[n], base + 'people/' + n, rough[all.meta[n].close ? 'close' : 'plain'], all.meta[n].close);
  await Promise.all(jobs);
  return { rig, figures };
}
