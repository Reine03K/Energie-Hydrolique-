// Real photographed materials and lighting from Poly Haven (CC0, https://polyhaven.com),
// stored locally in public/textures so nothing is fetched from the Internet at run time.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const BASE = `${import.meta.env.BASE_URL}textures/`;
const loader = new THREE.TextureLoader();
const cache = new Map();

function tex(file, srgb) {
  const key = file;
  if (!cache.has(key)) {
    const t = loader.load(BASE + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, t);
  }
  return cache.get(key);
}

/**
 * A PBR texture set: { map, normalMap, roughnessMap }, each a clone with its own repeat,
 * so one photo can be tiled differently on several materials.
 */
export function pbr(name, res = '1k', repeat = [1, 1], { color = true } = {}) {
  const set = {
    map: color ? tex(`${name}_diff_${res}.jpg`, true).clone() : null,
    normalMap: tex(`${name}_nor_${res}.jpg`, false).clone(),
    roughnessMap: tex(`${name}_rough_${res}.jpg`, false).clone(),
  };
  for (const t of Object.values(set)) if (t) { t.repeat.set(repeat[0], repeat[1]); t.needsUpdate = true; }
  set.setRepeat = (x, y) => { for (const t of [set.map, set.normalMap, set.roughnessMap]) if (t) t.repeat.set(x, y); };
  return set;
}

/** Apply a texture set to a material (keeps the material's own colour as a tint). */
export function applyPBR(mat, set, { normalScale = 1, roughness = 1 } = {}) {
  if (set.map) mat.map = set.map;
  mat.normalMap = set.normalMap;
  mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  mat.roughnessMap = set.roughnessMap;
  mat.roughness = roughness;
  mat.needsUpdate = true;
  return mat;
}

const envCache = new Map();
/** Image-based lighting from an HDR photo, prefiltered for the given renderer. */
export function hdrEnvironment(renderer, file) {
  const key = `${file}`;
  if (!envCache.has(key)) {
    envCache.set(key, new Promise((resolve, reject) => {
      new HDRLoader().load(BASE + file, (hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const pm = new THREE.PMREMGenerator(renderer);
        const env = pm.fromEquirectangular(hdr).texture;
        hdr.dispose(); pm.dispose();
        resolve(env);
      }, undefined, reject);
    }));
  }
  return envCache.get(key);
}

export const HALL_HDR = 'machine_shop_02_1k.hdr';
export const SKY_HDR = 'kloofendal_48d_partly_cloudy_puresky_1k.hdr';
