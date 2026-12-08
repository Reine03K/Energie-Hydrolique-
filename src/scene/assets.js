// Shared 3D assets: Blender models (glTF), procedural fallbacks, lattice pylon, dams.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const MODEL_FOR_TYPE = { francis: 'francis', pumpTurbine: 'francis', deriaz: 'francis', kaplan: 'kaplan', propeller: 'kaplan', pelton: 'pelton', turgo: 'pelton', bulb: 'bulb' };
const MODEL_FILES = ['francis', 'kaplan', 'pelton', 'bulb', 'generator', 'transformer'];

const models = {};
let loading = null;
/** Load the Blender models once; resolves when all are loaded (missing ones are skipped). */
export function loadModels() {
  if (!loading) {
    const loader = new GLTFLoader();
    loading = Promise.allSettled(MODEL_FILES.map((n) => loader.loadAsync(`/models/${n}.glb`).then((g) => { models[n] = g.scene; }))).then(() => models);
  }
  return loading;
}

/** Clone a model with its own materials, scaled to a given footprint width, sitting on y = 0. */
export function fitModel(name, width) {
  const src = models[name];
  if (!src) return null;
  const obj = src.clone(true);
  obj.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.castShadow = true; m.receiveShadow = true; } });
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const k = width / Math.max(size.x, size.z);
  obj.scale.setScalar(k);
  obj.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
  const wrap = new THREE.Group();
  wrap.add(obj);
  wrap.userData.height = size.y * k;
  return wrap;
}

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, ...o });

/** Turbine (and, when it is built in, generator) for any family. Returns the rotating part too. */
export function buildTurbine(type, width = 7) {
  const name = MODEL_FOR_TYPE[type];
  const fitted = name ? fitModel(name, type === 'bulb' ? width * 1.15 : width) : null;
  if (fitted) {
    let rotor = null;
    fitted.traverse((o) => { if (o.name === 'Rotor') rotor = o; });
    return { obj: fitted, rotor: rotor || new THREE.Group(), axis: type === 'bulb' ? 'x' : 'y', height: fitted.userData.height };
  }
  // Procedural fallback for crossflow and Archimedes screw
  const g = new THREE.Group();
  const rotor = new THREE.Group();
  const tMat = M(0xc89b3c, { metalness: 0.75, roughness: 0.3 });
  const sMat = M(0x5d6873, { metalness: 0.6, roughness: 0.4 });
  if (type === 'crossflow') {
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(5, 0.14, 0.6), tMat);
      slat.position.set(0, Math.sin(a) * 1.7, Math.cos(a) * 1.7); slat.rotation.x = a + 0.5; rotor.add(slat);
    }
    for (const x of [-2.5, 0, 2.5]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.16, 40), tMat); d.rotation.z = Math.PI / 2; d.position.x = x; rotor.add(d); }
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 7.5, 16), sMat); sh.rotation.z = Math.PI / 2; rotor.add(sh);
    rotor.position.y = 2.6;
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 5.4, 40, 1, true, 0, Math.PI * 1.3), M(0x3d464f, { side: THREE.DoubleSide }));
    casing.rotation.z = Math.PI / 2; casing.position.y = 2.6;
    g.add(rotor, casing);
  } else {
    const pts = [];
    for (let i = 0; i <= 260; i++) { const a = i * 0.2; pts.push(new THREE.Vector3(-6 + i * 0.046, Math.cos(a) * 1.6, Math.sin(a) * 1.6)); }
    rotor.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.18, 6), tMat));
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 12, 20), tMat); sh.rotation.z = Math.PI / 2; rotor.add(sh);
    const trough = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 12, 32, 1, true, Math.PI / 2, Math.PI), M(0x9a968c, { side: THREE.DoubleSide, metalness: 0 }));
    trough.rotation.z = Math.PI / 2;
    const tilt = new THREE.Group(); tilt.add(rotor, trough); tilt.rotation.z = -0.45; tilt.position.y = 3.5;
    g.add(tilt);
  }
  const box = new THREE.Box3().setFromObject(g);
  const k = width / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  g.scale.setScalar(k);
  g.position.y = -box.min.y * k;
  const wrap = new THREE.Group(); wrap.add(g);
  wrap.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return { obj: wrap, rotor, axis: 'x', height: (box.max.y - box.min.y) * k };
}

export function buildGenerator(width = 5.6) {
  const f = fitModel('generator', width);
  if (f) return f;
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(width / 2, width / 2, width * 0.5, 40), M(0x9b3a31));
  m.position.y = width * 0.25; g.add(m); g.userData.height = width * 0.5;
  return g;
}

export function buildTransformer(width = 4.5) {
  const f = fitModel('transformer', width);
  if (f) return f;
  const g = new THREE.Group();
  const tank = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 3), M(0x56634d));
  tank.position.y = 2; g.add(tank); g.userData.height = 5;
  return g;
}

// ---------- lattice steel structures ----------
const _up = new THREE.Vector3(0, 1, 0);
function beam(a, b, t) {
  const d = new THREE.Vector3().subVectors(b, a);
  const geo = new THREE.BoxGeometry(t, d.length(), t);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, d.clone().normalize());
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

let _pylonGeo = null;
/** Lattice transmission tower (double circuit, three crossarms), ~32 m high. Attachment points in userData. */
export function pylonGeometry() {
  if (_pylonGeo) return _pylonGeo;
  const parts = [];
  const H = 32, base = 4.2, top = 1.1;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const half = (y) => base + (top - base) * Math.min(1, y / (H * 0.78));
  const levels = [0, 4, 8, 12, 16, 20, 23, 25, 27, 29, 31, H];
  const corner = (y, sx, sz) => V(sx * half(y), y, sz * half(y));
  const C = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < levels.length - 1; i++) {
    const y0 = levels[i], y1 = levels[i + 1];
    for (let c = 0; c < 4; c++) {
      const [sx, sz] = C[c], [nx, nz] = C[(c + 1) % 4];
      parts.push(beam(corner(y0, sx, sz), corner(y1, sx, sz), 0.28));
      parts.push(beam(corner(y1, sx, sz), corner(y1, nx, nz), 0.12));
      parts.push(beam(corner(y0, sx, sz), corner(y1, nx, nz), 0.08));
      parts.push(beam(corner(y0, nx, nz), corner(y1, sx, sz), 0.08));
    }
  }
  const arms = [[21, 7.5], [25.5, 9], [30, 6.5]];
  const attach = [];
  for (const [y, L] of arms) {
    for (const s of [-1, 1]) {
      const w = half(y);
      parts.push(beam(V(s * w, y, w), V(s * L, y, 0.15), 0.14));
      parts.push(beam(V(s * w, y, -w), V(s * L, y, -0.15), 0.14));
      parts.push(beam(V(s * w, y + 1.6, w * 0.8), V(s * L, y, 0), 0.08));
      parts.push(beam(V(s * w, y + 1.6, -w * 0.8), V(s * L, y, 0), 0.08));
      // insulator string
      const ins = new THREE.CylinderGeometry(0.16, 0.16, 2.2, 6);
      ins.translate(s * (L - 0.3), y - 1.1, 0);
      parts.push(ins);
      attach.push(V(s * (L - 0.3), y - 2.2, 0));
    }
  }
  parts.push(beam(V(0, H, 0), V(0, H + 2.2, 0), 0.12));
  _pylonGeo = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  _pylonGeo.computeVertexNormals();
  _pylonGeo.userData.attach = attach;
  return _pylonGeo;
}

/** Substation gantry (portal frame) for the switchyard. */
export function gantryGeometry(span = 14, h = 12) {
  const parts = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    const x = (s * span) / 2;
    for (const dz of [-0.6, 0.6]) {
      parts.push(beam(V(x - 0.6, 0, dz), V(x - 0.3, h, dz * 0.5), 0.14));
      parts.push(beam(V(x + 0.6, 0, dz), V(x + 0.3, h, dz * 0.5), 0.14));
    }
    for (let y = 1.5; y < h; y += 2.2) parts.push(beam(V(x - 0.55, y, 0), V(x + 0.5, y + 2.2, 0), 0.06));
  }
  for (const dy of [0, 1.1]) parts.push(beam(V(-span / 2, h - dy, 0.4), V(span / 2, h - dy, 0.4), 0.12), beam(V(-span / 2, h - dy, -0.4), V(span / 2, h - dy, -0.4), 0.12));
  for (let x = -span / 2; x < span / 2; x += 1.4) parts.push(beam(V(x, h - 1.1, 0.4), V(x + 1.4, h, 0.4), 0.05), beam(V(x, h - 1.1, -0.4), V(x + 1.4, h, -0.4), 0.05));
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

/** Breaker / disconnector: post insulators on a steel stand. */
export function breakerGeometry() {
  const parts = [];
  const stand = new THREE.BoxGeometry(0.5, 3, 0.5); stand.translate(0, 1.5, 0); parts.push(stand);
  for (let i = 0; i < 5; i++) { const d = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 12); d.translate(0, 3.3 + i * 0.38, 0); parts.push(d); }
  const core = new THREE.CylinderGeometry(0.2, 0.2, 2, 8); core.translate(0, 4.1, 0); parts.push(core);
  const head = new THREE.CylinderGeometry(0.35, 0.35, 0.6, 12); head.translate(0, 5.3, 0); parts.push(head);
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

/**
 * Arch dam as a lathe segment: upstream face radius R, thickness from tb (base) to tc (crest).
 * Built around a vertical axis at the origin; the arch bulges towards -x.
 */
export function archDamGeometry(R, halfAngle, yBase, yCrest, tb, tc) {
  const pts = [
    new THREE.Vector2(R - tb, yBase), new THREE.Vector2(R, yBase), new THREE.Vector2(R, yCrest),
    new THREE.Vector2(R - tc, yCrest), new THREE.Vector2(R - tc - (tb - tc) * 0.15, yCrest - (yCrest - yBase) * 0.3), new THREE.Vector2(R - tb, yBase),
  ];
  const geo = new THREE.LatheGeometry(pts, 72, (3 * Math.PI) / 2 - halfAngle, 2 * halfAngle);
  geo.computeVertexNormals();
  return geo;
}
