// Studio viewer for the equipment pages: one large model, turntable, live rotation,
// and a section (cut-away) mode using a clipping plane.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModels, buildTurbine, buildGenerator, buildTransformer, pylonGeometry, archDamGeometry } from './assets.js';
import { waterNormals, flowMaterial } from './textures.js';
import { pbr, applyPBR, hdrEnvironment, HALL_HDR } from './realTextures.js';

/** Simple standing figure, 1.75 m tall in metres, with a safety helmet. */
function personModel() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3d4a57, roughness: 0.85 });
  const vest = new THREE.MeshStandardMaterial({ color: 0xe8792b, roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc89a7a, roughness: 0.8 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.45 });
  const part = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
  for (const s of [-1, 1]) {
    part(new THREE.CapsuleGeometry(0.075, 0.72, 4, 10), cloth, s * 0.1, 0.45, 0);
    part(new THREE.CapsuleGeometry(0.055, 0.56, 4, 10), cloth, s * 0.27, 1.12, 0, s * 0.12);
    part(new THREE.SphereGeometry(0.05, 10, 8), skin, s * 0.31, 0.8, 0);
  }
  part(new THREE.CapsuleGeometry(0.17, 0.42, 4, 12), vest, 0, 1.16, 0).scale.set(1, 1, 0.65);
  part(new THREE.SphereGeometry(0.1, 16, 12), skin, 0, 1.6, 0);
  const hat = part(new THREE.SphereGeometry(0.118, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), helmet, 0, 1.63, 0);
  hat.scale.set(1, 0.85, 1.08);
  part(new THREE.CylinderGeometry(0.135, 0.135, 0.012, 20), helmet, 0, 1.635, 0.01);
  return g;
}

export class Studio {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    hdrEnvironment(this.renderer, HALL_HDR).then((env) => { this.scene.environment = env; this.scene.environmentIntensity = 0.7; }).catch(() => {});
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.9;
    this.controls.maxPolarAngle = 1.55;
    const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
    key.position.set(6, 12, 8); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
    key.shadow.bias = -0.0005;
    const rim = new THREE.DirectionalLight(0xf5a524, 1.2); rim.position.set(-8, 5, -9);
    const fill = new THREE.DirectionalLight(0x9fc8ff, 0.5); fill.position.set(-8, 3, 8);
    this.scene.add(key, rim, fill);
    // floor: shadow catcher + polar grid
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.scene.add(floor);
    const grid = new THREE.PolarGridHelper(9, 12, 6, 64, 0x3a4148, 0x262b30);
    grid.position.y = 0.005;
    this.scene.add(grid);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.rotor = null;
    this.speed = 0;
    this.flows = [];
    this.resizeObs = new ResizeObserver(() => this.resize());
  }

  mount(container) {
    this.container = container;
    container.append(this.renderer.domElement);
    this.resizeObs.disconnect();
    this.resizeObs.observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }
  unmount() {
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    this.renderer.domElement.remove();
  }
  resize() {
    const w = this.container?.clientWidth, h = this.container?.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    // shift the model to the right of the title and above the gauges
    this.camera.setViewOffset(w, h, -w * 0.09, h * 0.07, w, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /** Show the model of an equipment. spec: { kind, type, rpm, running, diameter } */
  async show(spec) {
    const token = (this.token = Symbol());
    await loadModels();
    if (token !== this.token) return;
    for (const c of [...this.holder.children]) this.holder.remove(c);
    if (this.person) { this.scene.remove(this.person); this.person = null; }
    this.holder.scale.setScalar(1);
    this.rotor = null; this.flows = [];
    const g = new THREE.Group();
    let axis = 'y';
    if (spec.kind === 'turbine') {
      const t = buildTurbine(spec.type, 6);
      g.add(t.obj); this.rotor = t.rotor; axis = t.axis;
    } else if (spec.kind === 'generator') {
      g.add(buildGenerator(6));
    } else if (spec.kind === 'transformer') {
      g.add(buildTransformer(6));
    } else if (spec.kind === 'penstock') {
      g.add(this.penstockModel(spec));
    } else if (spec.kind === 'line') {
      const p = new THREE.Mesh(pylonGeometry(), new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: 0.85, roughness: 0.4 }));
      p.castShadow = true; p.scale.setScalar(0.3); g.add(p);
    } else {
      g.add(this.damModel(spec));
    }
    this.axis = axis;
    this.holder.add(g);
    // materials: clipping ready, double sided for the cut
    g.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mt) => { if (!mt.isShaderMaterial) { mt.clippingPlanes = this.cutOn ? [this.clip] : []; mt.side = THREE.DoubleSide; mt.clipShadows = true; } });
    });
    // frame
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.controls.target.set(0, c.y, 0);
    this.camera.position.set(r * 1.55, c.y + r * 0.7, r * 1.95);
    this.camera.near = r / 100; this.camera.far = r * 30; this.camera.updateProjectionMatrix();
    this.setSpeed(spec.rpm ?? 0, spec.running ?? 0);
    // a 1.75 m person next to the machine gives the real scale; the machine grows or shrinks around it
    if (spec.meters) {
      this.person = personModel();
      this.person.scale.setScalar(spec.meters);
      this.person.position.set(-r * 0.78, 0, r * 0.3);
      this.person.rotation.y = 0.6;
      this.scene.add(this.person);
    }
    this.setScale(spec.scale ?? 1);
  }

  /** Scale the machine without moving the camera, so a change of size is visible. */
  setScale(k) { this.holder.scale.setScalar(Math.max(0.2, Math.min(3, k))); }

  setSpeed(rpm, running) { this.speed = running ? (Math.min(rpm, 500) / 60) * 2 * Math.PI * 0.25 : 0; }
  setCut(on) {
    this.cutOn = on;
    this.holder.traverse((m) => { if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => { if (!mt.isShaderMaterial) { mt.clippingPlanes = on ? [this.clip] : []; mt.needsUpdate = true; } }); });
  }
  setTurntable(on) { this.controls.autoRotate = on; }

  penstockModel(spec) {
    const g = new THREE.Group();
    const R = 1.5, L = 9;
    const steel = new THREE.MeshStandardMaterial({ color: 0x4b555e, metalness: 0.85, roughness: 0.35 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 48, 1, true), steel);
    pipe.rotation.z = Math.PI / 2; pipe.position.y = R + 1.2; g.add(pipe);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.12, R - 0.12, L, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.6, side: THREE.BackSide }));
    inner.rotation.z = Math.PI / 2; inner.position.y = R + 1.2; g.add(inner);
    for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.5) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.05, 0.09, 8, 48), new THREE.MeshStandardMaterial({ color: 0x23282d, metalness: 0.6, roughness: 0.5 }));
      ring.rotation.y = Math.PI / 2; ring.position.set(x, R + 1.2, 0); g.add(ring);
    }
    const conc = applyPBR(new THREE.MeshStandardMaterial({ color: 0xb7c0c6 }), pbr('concrete_wall_008', '1k', [1, 1]));
    for (const x of [-3, 3]) { const s = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 3.6), conc); s.position.set(x, 0.7, 0); g.add(s); }
    // water inside, with flowing dashes
    const water = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.2, R - 0.2, L - 0.1, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f6f8b, roughness: 0.1, transparent: true, opacity: 0.55, normalMap: waterNormals() }));
    water.rotation.z = Math.PI / 2; water.position.y = R + 1.2; g.add(water);
    const path = new THREE.LineCurve3(new THREE.Vector3(-L / 2, R + 1.2, 0), new THREE.Vector3(L / 2, R + 1.2, 0));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const off = new THREE.Vector3(0, Math.cos(a) * (R - 0.6), Math.sin(a) * (R - 0.6));
      const p = new THREE.LineCurve3(path.v1.clone().add(off), path.v2.clone().add(off));
      const fm = flowMaterial(0x4fc3e8, 3);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(p, 8, 0.07, 6), fm));
      this.flows.push(fm);
    }
    this.flowSpeed = spec.velocity ?? 1;
    return g;
  }

  damModel(spec) {
    const g = new THREE.Group();
    const conc = applyPBR(new THREE.MeshStandardMaterial({ color: 0xb7c0c6 }), pbr('concrete_wall_008', '1k', [6, 2]));
    const R = 9, a = 0.75;
    const dam = new THREE.Mesh(archDamGeometry(R, a, 0, 5, 1.6, 0.6), conc);
    dam.position.x = R - 4; g.add(dam);
    const rock = applyPBR(new THREE.MeshStandardMaterial({ color: 0xb0aaa0 }), pbr('aerial_rocks_02', '2k', [2, 2]), { normalScale: 1.5 });
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 1), rock);
      m.scale.set(1.5, 1.1, 1); m.position.set(1.6, 2, s * 7.6); g.add(m);
    }
    const waterH = spec.kind === 'reservoir' ? 4.4 * (spec.levelFrac ?? 1) + 0.2 : 4.4;
    const w = new THREE.Mesh(new THREE.BoxGeometry(8, waterH, 12), new THREE.MeshPhysicalMaterial({ color: 0x1b6a86, roughness: 0.05, transmission: 0.3, transparent: true, opacity: 0.8, normalMap: waterNormals() }));
    w.position.set(-8.2, waterH / 2, 0); g.add(w);
    if (spec.kind === 'tailrace') w.position.x = 6;
    return g;
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    if (this.rotor) this.rotor.rotation[this.axis] += this.speed * dt;
    if (this.cutOn) {
      const d = this.camera.position.clone().sub(this.controls.target); d.y = 0; d.normalize();
      this.clip.normal.copy(d).negate(); this.clip.constant = 0;
    }
    for (const f of this.flows) { f.uniforms.uTime.value = this.time; f.uniforms.uSpeed.value = 0.3 + (this.flowSpeed || 1) * 0.25; }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
