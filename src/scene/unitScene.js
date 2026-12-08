// A vertical Francis generating unit in cut-away, built for animation:
// penstock and inlet valve, spiral case, stay vanes, wicket gates (each one pivots),
// runner, shaft, generator (stator, rotor poles), draft tube, water particles.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { flowMaterial } from './textures.js';
import { pbr, applyPBR, hdrEnvironment, HALL_HDR } from './realTextures.js';

const TAU = Math.PI * 2;
const N_GATES = 20, N_STAY = 12, N_BLADES = 13, N_POLES = 28;

// ---- geometry helpers ----
/** Spiral case: a tube whose radius shrinks along the spiral. */
function spiralGeometry(turn, rc0, r0, r1, seg = 140, ring = 28) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const th = -Math.PI / 2 + u * turn;
    const r = r0 + (r1 - r0) * Math.pow(u, 0.8);
    const rc = rc0 + r - r0 * 0.15;
    const cx = Math.cos(th) * rc, cz = Math.sin(th) * rc;
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * TAU;
      const radial = Math.cos(a) * r, y = Math.sin(a) * r;
      pos.push(cx + Math.cos(th) * radial, y, cz + Math.sin(th) * radial);
      uv.push(u * 6, j / ring);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) {
    const a = i * (ring + 1) + j, b = a + ring + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Point on the spiral centre line, u in [0, 1]. */
function spiralPoint(u, turn, rc0, r0, r1, out = new THREE.Vector3()) {
  const th = -Math.PI / 2 + u * turn;
  const r = r0 + (r1 - r0) * Math.pow(u, 0.8);
  const rc = rc0 + r - r0 * 0.15;
  return out.set(Math.cos(th) * rc, 0, Math.sin(th) * rc);
}
function ringGeo(rIn, rOut, y0, y1, seg = 96) {
  return new THREE.LatheGeometry([new THREE.Vector2(rIn, y0), new THREE.Vector2(rOut, y0), new THREE.Vector2(rOut, y1), new THREE.Vector2(rIn, y1), new THREE.Vector2(rIn, y0)], seg);
}
/** Curved runner blade: a twisted strip between crown and band. */
function bladeGeometry() {
  const pos = [], idx = [];
  const NU = 10, NV = 6;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU; // from inlet (outer, top) to outlet (inner, bottom)
    const r = 1.55 - 0.75 * u;
    const y = 0.45 - 1.15 * Math.pow(u, 1.3);
    const wrap = -0.9 * u * u - 0.25 * u;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV - 0.5;
      const a = wrap + v * (0.22 - 0.1 * u);
      const yy = y + v * 0.55 * (1 - u * 0.6);
      pos.push(Math.cos(a) * r, yy, Math.sin(a) * r);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + NV + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class UnitScene {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    // real machine-hall lighting (HDR photo) once it is loaded
    hdrEnvironment(this.renderer, HALL_HDR).then((env) => { this.scene.environment = env; this.scene.environmentIntensity = 0.75; }).catch(() => {});
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.62;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 60;
    this.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.02);
    this.clock = new THREE.Clock();
    this.t = 0;
    this.state = { intake: 0, fill: 0, valve: 0, gate: 0, rpm: 0, rpmN: 214, excite: 0, breaker: false, flowFrac: 0, power: 0 };
    this.build();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.camera.position.set(15, 8, 19);
    this.controls.target.set(-1, 2.5, 0);
  }

  mount(c) { this.container = c; c.append(this.renderer.domElement); this.resizeObs.observe(c); this.resize(); this.renderer.setAnimationLoop(() => this.tick()); }
  unmount() { this.renderer.setAnimationLoop(null); this.resizeObs.disconnect(); this.renderer.domElement.remove(); }
  resize() {
    const w = this.container?.clientWidth, h = this.container?.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    // shift the picture right so the title block on the left stays clear
    this.camera.setViewOffset(w, h, -w * 0.13, h * 0.02, w, h);
    this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
  }

  build() {
    const S = this.scene;
    const clipped = [this.clip];
    const M = {
      casing: new THREE.MeshStandardMaterial({ color: 0x2f5168, roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide, clippingPlanes: clipped, clipShadows: true }),
      casingIn: new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.8, metalness: 0.2, side: THREE.BackSide, clippingPlanes: clipped }),
      steel: new THREE.MeshStandardMaterial({ color: 0x7c8790, roughness: 0.35, metalness: 0.9 }),
      steelClip: new THREE.MeshStandardMaterial({ color: 0x5d6871, roughness: 0.4, metalness: 0.85, side: THREE.DoubleSide, clippingPlanes: clipped }),
      runner: new THREE.MeshStandardMaterial({ color: 0xc9ccc9, roughness: 0.18, metalness: 1, side: THREE.DoubleSide }),
      gate: new THREE.MeshStandardMaterial({ color: 0xd2a43a, roughness: 0.35, metalness: 0.8 }),
      stay: new THREE.MeshStandardMaterial({ color: 0x46667c, roughness: 0.45, metalness: 0.6 }),
      stator: new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.55, metalness: 0.7, side: THREE.DoubleSide, clippingPlanes: clipped }),
      copper: new THREE.MeshStandardMaterial({ color: 0xb4643a, roughness: 0.35, metalness: 0.9, emissive: 0x000000 }),
      rotor: new THREE.MeshStandardMaterial({ color: 0x5b636a, roughness: 0.4, metalness: 0.85 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xb7c0c6, roughness: 1, side: THREE.DoubleSide, clippingPlanes: clipped }),
      floor: new THREE.MeshStandardMaterial({ color: 0x55595d, roughness: 0.8, metalness: 0.1, clippingPlanes: clipped }),
      amber: new THREE.MeshStandardMaterial({ color: 0xf5a524, roughness: 0.5, metalness: 0.3 }),
      water: new THREE.MeshPhysicalMaterial({ color: 0x2a8fb8, roughness: 0.1, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clipped }),
    };
    applyPBR(M.concrete, pbr('concrete_wall_008', '1k', [4, 1.5]), { normalScale: 1.2 });
    applyPBR(M.floor, pbr('concrete_wall_008', '1k', [6, 6]), { normalScale: 0.8 });
    M.floor.color.set(0x8a8a86);
    applyPBR(M.casing, pbr('metal_plate', '1k', [6, 2], { color: false }), { normalScale: 0.6, roughness: 0.9 });
    applyPBR(M.stator, pbr('metal_plate', '1k', [4, 1], { color: false }), { normalScale: 0.5, roughness: 1 });
    applyPBR(M.steelClip, pbr('metal_plate', '1k', [3, 1], { color: false }), { normalScale: 0.4, roughness: 0.8 });
    this.M = M;
    const add = (geo, mat, x = 0, y = 0, z = 0, parent = S) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };

    // lights
    const key = new THREE.DirectionalLight(0xfff0dc, 2.6); key.position.set(10, 18, 14); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); key.shadow.bias = -0.0004;
    const rim = new THREE.DirectionalLight(0xf5a524, 0.9); rim.position.set(-12, 6, -10);
    const fill = new THREE.DirectionalLight(0x9fc8ff, 0.5); fill.position.set(-8, 4, 12);
    S.add(key, rim, fill, new THREE.HemisphereLight(0xd8e4ee, 0x2b2620, 0.35));

    // spiral case (cut), its inner coating, and the water inside
    const turn = TAU * 0.93, rc0 = 2.75, r0 = 1.35, r1 = 0.38;
    this.spiral = { turn, rc0, r0, r1 };
    add(spiralGeometry(turn, rc0, r0, r1), M.casing);
    add(spiralGeometry(turn, rc0, r0 - 0.06, r1 - 0.04), M.casingIn);
    this.waterSpiral = add(spiralGeometry(turn, rc0, r0 - 0.1, r1 - 0.06), M.water);
    // inlet pipe, spherical inlet valve and penstock end (coming from -x, behind the cut)
    const inZ = -(rc0 + r0 * 0.85);
    // the penstock and valve are cut along their own axis so the water inside shows
    this.penClip = new THREE.Plane(new THREE.Vector3(0, 0, -1), inZ + 0.02);
    const pc = [this.penClip];
    const P = { casing: M.casing.clone(), steel: M.steelClip.clone(), water: M.water };
    P.casing.clippingPlanes = pc; P.steel.clippingPlanes = pc;
    this.fillClip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -21);
    P.waterPen = M.water.clone(); P.waterPen.clippingPlanes = [this.penClip, this.fillClip];
    this.P = P;
    const pipe = new THREE.CylinderGeometry(r0, r0, 9, 40, 1, true); pipe.rotateZ(Math.PI / 2);
    add(pipe, P.casing, -4.5, 0, inZ);
    this.waterPipe = add(pipe.clone().scale(1, 0.95, 0.95), P.waterPen, -4.5, 0, inZ);
    const valveBody = new THREE.SphereGeometry(r0 * 1.45, 40, 24);
    add(valveBody, P.steel, -6.2, 0, inZ);
    this.valveDisc = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r0 * 1.02, r0 * 1.02, 0.25, 40), M.steel);
    disc.rotation.z = Math.PI / 2; disc.castShadow = true;
    this.valveDisc.add(disc);
    this.valveDisc.position.set(-6.2, 0, inZ);
    S.add(this.valveDisc);
    const trunnion = new THREE.CylinderGeometry(0.22, 0.22, r0 * 3.6, 16);
    add(trunnion, M.steel, -6.2, 0, inZ);
    // servomotor lever of the valve
    this.valveLever = add(new THREE.BoxGeometry(0.3, 0.3, 2.2), M.amber, -6.2, r0 * 1.9, inZ);
    const pen = new THREE.CylinderGeometry(r0 * 1.05, r0 * 1.05, 14, 40, 1, true); pen.rotateZ(Math.PI / 2);
    add(pen, P.steel, -14.3, 0, inZ);
    this.waterPen = add(pen.clone().scale(1, 0.96, 0.96), P.waterPen, -14.3, 0, inZ);
    for (let x = -20; x <= -8; x += 2) add(new THREE.TorusGeometry(r0 * 1.07, 0.06, 6, 40).rotateY(Math.PI / 2), M.steel, x, 0, inZ);

    // stay ring with fixed stay vanes
    add(ringGeo(2.25, 2.95, 0.5, 0.62), M.stay); add(ringGeo(2.25, 2.95, -0.62, -0.5), M.stay);
    for (let i = 0; i < N_STAY; i++) {
      const a = (i / N_STAY) * TAU;
      const v = add(new THREE.BoxGeometry(0.62, 1.0, 0.1), M.stay, Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6);
      v.rotation.y = -a - Math.PI / 2 + 0.55;
    }
    // wicket gates: each one pivots on its own stem
    this.gates = [];
    const gateGeo = new THREE.BoxGeometry(0.62, 0.96, 0.07);
    gateGeo.translate(0.05, 0, 0);
    for (let i = 0; i < N_GATES; i++) {
      const a = (i / N_GATES) * TAU;
      const g = new THREE.Group();
      g.position.set(Math.cos(a) * 1.95, 0, Math.sin(a) * 1.95);
      const blade = new THREE.Mesh(gateGeo, M.gate); blade.castShadow = true;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 8), M.steel); stem.position.y = 0.35;
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.08), M.steel); lever.position.set(0.15, 1.15, 0);
      g.add(blade, stem, lever);
      g.userData.base = -a - Math.PI / 2;
      g.rotation.y = g.userData.base;
      S.add(g);
      this.gates.push(g);
    }
    // regulating ring on top of the gates
    this.regRing = add(ringGeo(1.95, 2.15, 1.2, 1.32), M.amber);
    // head cover and bottom ring
    add(ringGeo(0.5, 2.0, 0.55, 0.75), M.steelClip);
    add(ringGeo(1.55, 2.25, -0.75, -0.55), M.steelClip);

    // runner (rotating) and shaft
    this.rotor = new THREE.Group();
    S.add(this.rotor);
    const crown = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.3, 0.6), new THREE.Vector2(1.58, 0.5), new THREE.Vector2(1.6, 0.42), new THREE.Vector2(0.75, 0.3), new THREE.Vector2(0.3, -0.25)], 64), M.runner);
    const band = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(1.62, -0.05), new THREE.Vector2(1.35, -0.6), new THREE.Vector2(1.15, -0.85)], 64), M.runner);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 32), M.runner); cone.rotation.x = Math.PI; cone.position.y = -0.7;
    this.rotor.add(crown, band, cone);
    const bg = bladeGeometry();
    for (let i = 0; i < N_BLADES; i++) { const b = new THREE.Mesh(bg, M.runner); b.rotation.y = (i / N_BLADES) * TAU; b.castShadow = true; this.rotor.add(b); }
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 7.2, 32), M.steel); shaft.position.y = 4.2; shaft.castShadow = true;
    const coupling = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 32), M.steel); coupling.position.y = 3.1;
    this.rotor.add(shaft, coupling);
    // marker stripe on the shaft so rotation is readable
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), M.amber); stripe.position.set(0.34, 2.2, 0); this.rotor.add(stripe);

    // generator: stator (cut), rotor rim with salient poles, spider, bearings
    const gy = 7.6;
    add(ringGeo(2.9, 3.6, gy - 1.0, gy + 1.0), M.stator);
    const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 2.1, 0.32), M.copper, 120);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < 120; i++) { const a = (i / 120) * TAU; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); mm.compose(new THREE.Vector3(Math.cos(a) * 2.95, gy, Math.sin(a) * 2.95), q, new THREE.Vector3(1, 1, 1)); slots.setMatrixAt(i, mm); }
    slots.material = M.copper.clone(); slots.material.clippingPlanes = clipped;
    S.add(slots);
    this.statorSlots = slots;
    const rotorRim = new THREE.Mesh(ringGeo(2.15, 2.45, gy - 0.9, gy + 0.9), M.rotor); this.rotor.add(rotorRim);
    this.poles = [];
    for (let i = 0; i < N_POLES; i++) {
      const a = (i / N_POLES) * TAU;
      const p = new THREE.Group(); p.rotation.y = -a;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.7, 0.36), M.rotor); core.position.set(2.62, gy, 0);
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.5, 0.48), M.copper); coil.position.set(2.55, gy, 0);
      p.add(core, coil); this.rotor.add(p);
    }
    for (let i = 0; i < 6; i++) { const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.25, 0.18), M.rotor); arm.position.set(1.15, gy + 0.6, 0); const piv = new THREE.Group(); piv.rotation.y = (i / 6) * TAU; piv.add(arm); this.rotor.add(piv); }
    add(ringGeo(0.45, 3.7, gy + 1.5, gy + 1.75), M.steelClip); // upper bracket
    add(new THREE.CylinderGeometry(0.8, 0.9, 0.9, 32), M.steel, 0, gy + 2.2, 0); // exciter / thrust bearing
    // housing barrel and floors (concrete, cut)
    add(ringGeo(3.8, 4.4, gy - 1.6, gy + 1.5), M.concrete);
    add(ringGeo(4.4, 10, gy - 1.7, gy - 1.3), M.floor);
    add(ringGeo(3.4, 9, 1.5, 1.9), M.floor);
    add(ringGeo(4.2, 9, -2.0, 1.5), M.concrete);

    // draft tube (cut) and its water
    const dt = new THREE.LatheGeometry([new THREE.Vector2(1.15, -0.85), new THREE.Vector2(1.5, -2.2), new THREE.Vector2(2.1, -3.8)], 64);
    add(dt, M.casing);
    this.waterDraft = add(new THREE.LatheGeometry([new THREE.Vector2(1.1, -0.85), new THREE.Vector2(1.45, -2.2), new THREE.Vector2(2.05, -3.8)], 64), M.water);
    const elbow = new THREE.BoxGeometry(7, 2.4, 4.4); add(elbow, M.concrete, 4.4, -5.0, 0);
    // busbar to the transformer: glowing when the breaker is closed
    const bus = new THREE.CatmullRomCurve3([new THREE.Vector3(3.6, gy + 0.6, -1.2), new THREE.Vector3(6, gy + 0.6, -1.2), new THREE.Vector3(9, gy + 2.5, -1.2), new THREE.Vector3(14, gy + 2.5, -1.2)]);
    add(new THREE.TubeGeometry(bus, 40, 0.12, 8), M.steel);
    this.busFlow = flowMaterial(0xf5a524, 6);
    S.add(new THREE.Mesh(new THREE.TubeGeometry(bus, 40, 0.2, 8), this.busFlow));

    // water particles along the whole path
    this.buildParticles();
    // floor shadow catcher far below
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.ShadowMaterial({ opacity: 0.35 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -6.3; ground.receiveShadow = true; S.add(ground);
    const grid = new THREE.PolarGridHelper(22, 16, 8, 64, 0x353b42, 0x24292e); grid.position.y = -6.28; S.add(grid);
  }

  /** Path of a water particle: u 0 → 0.3 penstock and valve, 0.3 → 0.65 spiral, 0.65 → 0.8 gates and runner, 0.8 → 1 draft tube. */
  pathPoint(u, seed, out) {
    const { turn, rc0, r0, r1 } = this.spiral;
    const inZ = -(rc0 + r0 * 0.85);
    const s1 = (seed * 7.31) % 1, s2 = (seed * 3.17) % 1;
    if (u < 0.3) {
      const k = u / 0.3;
      const a = s1 * TAU, rr = Math.sqrt(s2) * r0 * 0.85;
      return out.set(-21 + k * 21, Math.sin(a) * rr, inZ + Math.cos(a) * rr);
    }
    if (u < 0.65) {
      const k = (u - 0.3) / 0.35;
      spiralPoint(k, turn, rc0, r0, r1, out);
      const r = r0 + (r1 - r0) * Math.pow(k, 0.8);
      const a = s1 * TAU, rr = Math.sqrt(s2) * r * 0.8;
      const th = -Math.PI / 2 + k * turn;
      return out.set(out.x + Math.cos(th) * Math.cos(a) * rr, Math.sin(a) * rr, out.z + Math.sin(th) * Math.cos(a) * rr);
    }
    if (u < 0.8) {
      const k = (u - 0.65) / 0.15;
      const th = -Math.PI / 2 + s1 * TAU + k * 2.2;
      const r = 2.3 - 1.4 * k;
      return out.set(Math.cos(th) * r, (s2 - 0.5) * 0.7 * (1 - k) - k * 0.9, Math.sin(th) * r);
    }
    const k = (u - 0.8) / 0.2;
    const th = s1 * TAU + k * 3;
    const r = (0.3 + 0.7 * s2) * (1.1 + 0.9 * k);
    return out.set(Math.cos(th) * r, -0.9 - k * 3.0, Math.sin(th) * r);
  }
  buildParticles() {
    const N = 2600;
    this.pu = new Float32Array(N); this.ps = new Float32Array(N);
    for (let i = 0; i < N; i++) { this.pu[i] = Math.random(); this.ps[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.particles = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x8fdcff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, clippingPlanes: [this.clip] }));
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  setState(s) { Object.assign(this.state, s); }
  flyTo(pos, target) { this.fly = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) }; }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.t += dt;
    const s = this.state;
    // runner: real speed shown slowed down so the blades stay readable (×0.12)
    this.rotor.rotation.y -= (s.rpm / 60) * TAU * 0.12 * dt;
    // wicket gates and regulating ring
    for (const g of this.gates) g.rotation.y = g.userData.base + 0.12 + s.gate * 0.62;
    this.regRing.rotation.y = -s.gate * 0.25;
    // inlet valve rotor: closed = disc across the pipe
    this.valveDisc.rotation.y = (1 - s.valve) * (Math.PI / 2);
    this.valveLever.rotation.y = s.valve * 0.9;
    // water volumes
    const wf = Math.min(1, s.fill);
    this.M.water.opacity = 0.22 * (s.valve > 0.02 ? 1 : 0);
    this.P.waterPen.opacity = 0.3 * wf;
    this.waterSpiral.visible = this.waterDraft.visible = s.valve > 0.02;
    // the penstock fills from upstream (-x): scale the water column along the pipe
    this.waterPen.visible = this.waterPipe.visible = wf > 0.01;
    this.fillClip.constant = s.valve > 0.02 ? -6.2 + 6.4 * Math.min(1, s.valve * 1.5) : -21.3 + 15.1 * wf;
    // excitation: poles glow
    this.M.copper.emissive.setRGB(0.35 * s.excite, 0.14 * s.excite, 0);
    this.busFlow.uniforms.uTime.value = this.t;
    this.busFlow.uniforms.uOn.value = s.breaker ? 1 : 0;
    this.busFlow.uniforms.uSpeed.value = 0.4 + 1.4 * (s.power || 0);
    // particles: before the valve they fill the penstock; after it they follow the flow
    const pos = this.particles.geometry.attributes.position;
    const v = new THREE.Vector3();
    const speed = 0.02 + 0.22 * s.flowFrac;
    const front = s.valve > 0.02 ? 1.0 : 0.3 * s.fill;
    for (let i = 0; i < this.pu.length; i++) {
      let u = this.pu[i];
      const moving = s.valve > 0.02 ? s.flowFrac > 0.001 : u < front;
      if (moving) { u += dt * (s.valve > 0.02 ? speed : 0.06); if (u > (s.valve > 0.02 ? 1 : front)) u = s.valve > 0.02 ? u - 1 : Math.random() * front * 0.2; }
      this.pu[i] = u;
      if (u > front || (s.valve <= 0.02 && s.fill <= 0)) { pos.setXYZ(i, 0, -999, 0); continue; }
      this.pathPoint(u, this.ps[i], v);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    this.particles.material.opacity = s.valve > 0.02 ? 0.35 + 0.6 * Math.min(1, s.flowFrac * 3) : 0.6;
    if (this.fly) {
      const k = 1 - Math.exp(-dt * 1.6);
      this.camera.position.lerp(this.fly.pos, k);
      this.controls.target.lerp(this.fly.target, k);
      if (this.camera.position.distanceTo(this.fly.pos) < 0.05) this.fly = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
