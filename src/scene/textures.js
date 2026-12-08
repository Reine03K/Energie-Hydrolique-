// Procedural noise and textures (no external image files needed).
import * as THREE from 'three';

function hash(ix, iy) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 5) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}
export function ridged(x, y, oct = 5) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(vnoise(x * f, y * f) * 2 - 1); s += a * n * n; f *= 2.1; a *= 0.5; }
  return s;
}

/** Tileable value noise on a period p (used for repeating textures). */
function tnoise(x, y, p) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = (k) => ((k % p) + p) % p;
  const a = hash(m(ix), m(iy)), b = hash(m(ix + 1), m(iy)), c = hash(m(ix), m(iy + 1)), d = hash(m(ix + 1), m(iy + 1));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

let _waterNormals = null;
/** Tileable normal map for water surfaces, built from layered noise. */
export function waterNormals() {
  if (_waterNormals) return _waterNormals;
  const N = 256;
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 1, p = 8;
    for (let o = 0; o < 5; o++) { s += a * tnoise((x / N) * p, (y / N) * p, p); a *= 0.5; p *= 2; }
    hgt[y * N + x] = s;
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(N, N);
  const at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 3.2, dy = (at(x, y + 1) - at(x, y - 1)) * 3.2;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * N + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  _waterNormals = tex;
  return tex;
}

/** Concrete: light grey with lift joints (horizontal pours) and stains. */
export function concreteTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = tnoise(x / 32, y / 32, 16) * 0.5 + tnoise(x / 8, y / 8, 64) * 0.3 + tnoise(x / 2, y / 2, 256) * 0.2;
    const streak = tnoise(x / 6, y / 90, 85) * 0.25;
    let v = 168 + (n - 0.5) * 40 - streak * 30;
    if (y % 64 < 2) v -= 28; // lift joint
    if (x % 128 < 1) v -= 14; // block joint
    const i = (y * W + x) * 4;
    img.data[i] = v; img.data[i + 1] = v - 2; img.data[i + 2] = v - 6; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Foam for the spillway chute. */
export function foamTexture() {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = tnoise(x / 6, y / 24, 21) * 0.6 + tnoise(x / 2, y / 8, 64) * 0.4;
    const a = Math.max(0, n - 0.35) * 2.2;
    const i = (y * W + x) * 4;
    img.data[i] = 245; img.data[i + 1] = 250; img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, a * 255);
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Shader material drawing moving dashes along a tube (uv.x runs along the path). */
export function flowMaterial(color, repeat) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSpeed: { value: 1 }, uOn: { value: 1 }, uRepeat: { value: repeat }, uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uSpeed, uOn, uRepeat; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float d = fract(vUv.x * uRepeat - uTime * uSpeed);
        float a = smoothstep(0.0, 0.12, d) * smoothstep(0.7, 0.4, d);
        gl_FragColor = vec4(uColor * 1.4, (0.15 + 0.85 * a) * uOn); }`,
  });
}

let _detail = null;
/** Tileable ground detail: a grey modulation map and the matching normal map. */
export function detailTextures() {
  if (_detail) return _detail;
  const N = 256;
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 1, p = 4;
    for (let o = 0; o < 6; o++) { s += a * tnoise((x / N) * p, (y / N) * p, p); a *= 0.55; p *= 2; }
    hgt[y * N + x] = s / 2.1;
  }
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const cm = mk(), cn = mk();
  const im = cm.getContext('2d').createImageData(N, N), inn = cn.getContext('2d').createImageData(N, N);
  const at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, v = at(x, y);
    const g = 175 + v * 80;
    im.data[i] = g; im.data[i + 1] = g; im.data[i + 2] = g; im.data[i + 3] = 255;
    const dx = (at(x + 1, y) - at(x - 1, y)) * 6, dy = (at(x, y + 1) - at(x, y - 1)) * 6, l = Math.hypot(dx, dy, 1);
    inn.data[i] = (-dx / l * 0.5 + 0.5) * 255; inn.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; inn.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; inn.data[i + 3] = 255;
  }
  cm.getContext('2d').putImageData(im, 0, 0); cn.getContext('2d').putImageData(inn, 0, 0);
  const map = new THREE.CanvasTexture(cm), normal = new THREE.CanvasTexture(cn);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  _detail = { map, normal };
  return _detail;
}
