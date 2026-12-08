// The plant in its valley: terrain, lake with reflections, dam, penstock, glass powerhouse,
// transformers, switchyard and transmission line. Geometry follows the configuration
// (head, reservoir area, penstock length, units) and the live state (level, flows, spill).

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, ridged, waterNormals, foamTexture, flowMaterial, detailTextures } from './textures.js';
import { pbr, applyPBR } from './realTextures.js';
import { loadModels, buildTurbine, buildGenerator, buildTransformer, pylonGeometry, gantryGeometry, breakerGeometry, archDamGeometry } from './assets.js';

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const MAX_UNITS = 6;
const WATER = 0x4fc3e8, POWER = 0xf5a524;

/** Visual layout derived from the configuration (not to scale, but monotonic with the real values). */
function makeLayout(config) {
  const s = config.site;
  const Hg = Math.max(1, s.upperLevel - s.tailwaterLevel);
  const H = clamp(10 + 17 * Math.log10(Hg + 1), 18, 68);
  const Dh = clamp(H * 0.62, 12, 46);
  const nShown = config.groups.reduce((a, g) => a + Math.min(g.count, MAX_UNITS), 0);
  const n = Math.min(nShown, 8);
  const bay = 11;
  const L = {
    Hg, H, Dh, bedUp: H - Dh, damX: -8,
    penLen: clamp(45 + 55 * Math.log10(config.penstock.length / 50 + 1), 55, 170),
    lakeW: clamp(60 + 30 * Math.log10(s.reservoirArea_km2 * 4 + 1), 60, 150),
    gorgeW: clamp(Dh * 0.8 + 14, 24, 52), downW: 58,
    arch: Hg > 100 && s.reservoirArea_km2 < 80,
    n, bay, Lb: n * bay + 10, W: 22,
  };
  L.axis = (x) => (x < -40 ? 22 * Math.sin((x + 40) / 150) * sstep(-40, -140, x) : x > 40 ? 16 * Math.sin((x - 40) / 130) * sstep(40, 140, x) : 0);
  L.floorY = (x) => (x < L.damX + 2 ? L.bedUp - 5 : lerp(L.bedUp - 1, 0, sstep(L.damX + 14, L.penLen * 1.08, x)) - Math.max(0, x - L.penLen * 1.15) * 0.012);
  L.bank = (x) => (x < L.damX ? L.Dh + 12 : lerp(L.Dh + 12, 9, sstep(L.damX + 20, L.damX + 95, x)));
  L.hw = (x) => (x < L.damX ? lerp(L.gorgeW, L.lakeW, sstep(L.damX, L.damX - 110, x)) : lerp(L.gorgeW, L.downW, sstep(L.damX + 10, L.damX + 70, x)) + Math.max(0, x - L.penLen) * 0.08);
  L.riverY = (x) => L.floorY(x) - 0.8;
  // powerhouse, transformers, switchyard
  L.xPH0 = L.penLen;
  L.xPHc = L.xPH0 + L.Lb / 2;
  L.zPH = L.axis(L.xPHc) - 26;
  L.hp = L.floorY(L.xPHc) + 1.5;
  L.xT0 = L.xPH0 + L.Lb + 9;
  L.xs = L.xT0 + 44; L.zs = L.zPH - 6;
  L.hs = L.floorY(L.xs) + 1.2;
  L.pads = [
    { x: L.xPHc + 8, z: L.zPH, rx: L.Lb / 2 + 16, rz: L.W / 2 + 4, h: L.hp },
    { x: L.xs, z: L.zs, rx: 26, rz: 20, h: L.hs },
  ];
  L.tailrace = { x0: L.xPH0 + 3, x1: L.xPH0 + L.Lb - 3, z0: L.zPH + L.W / 2 - 1, z1: L.axis(L.xPHc) - 4, y: L.riverY(L.xPHc) };
  return L;
}

function terrainHeight(L, x, z) {
  const a = L.axis(x), d = Math.abs(z - a), w = L.hw(x);
  const inner = Math.min(d / w, 1);
  let h = L.floorY(x) + Math.pow(inner, 2.2) * L.bank(x);
  if (d > w) {
    const e = d - w;
    const steep = lerp(1.0, 0.5, sstep(0, 220, Math.abs(x - L.damX)));
    const ee = 160 * (1 - Math.exp(-e / 160));
    const side = lerp(1, 0.5, sstep(-20, 60, z - a)); // the right bank (+z) is lower: open view from that side
    h += side * (ee * steep * (0.75 + 0.5 * fbm(x * 0.008 + 7, z * 0.008)) + ridged(x * 0.0055 + 11, z * 0.0055 + 3) * 150 * sstep(10, 160, e));
  }
  h += (fbm(x * 0.04, z * 0.04, 4) - 0.5) * 3 * (0.4 + inner);
  for (const p of L.pads) {
    const o = Math.max(Math.abs(x - p.x) - p.rx, Math.abs(z - p.z) - p.rz);
    h = lerp(h, p.h, 1 - sstep(0, 12, o));
  }
  if (x > L.damX + 4) {
    const rw = 9;
    if (d < rw) h -= (1 - (d / rw) ** 2) * 2.2;
    const t = L.tailrace;
    const o = Math.max(Math.max(t.x0 - x, x - t.x1), Math.max(t.z0 - z, z - t.z1));
    if (o < 3) h = lerp(h, Math.min(h, t.y - 1.6), 1 - sstep(0, 3, o));
  }
  return h;
}

export class Landscape {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.46;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'pins-layer';
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xb7c3cb, 380, 1600);
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 6000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = 1.42;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 1100;
    this.clock = new THREE.Clock();
    this.time = 0;
    this.flows = [];
    this.rotors = [];
    this.hoverables = [];
    this.onNavigate = null;
    this.live = { levelFrac: 1, powerFrac: 1, flowFrac: 1, spill: 0, running: 1 };

    // Sky, sun and environment lighting
    const sky = new Sky();
    sky.scale.setScalar(10000);
    const u = sky.material.uniforms;
    u.turbidity.value = 5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 19), -0.75);
    u.sunPosition.value.copy(this.sunDir);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene(); envScene.add(sky);
    this.scene.environment = pmrem.fromScene(envScene).texture;
    this.scene.environmentIntensity = 0.9;
    this.scene.add(sky);
    this.sun = new THREE.DirectionalLight(0xffe4c4, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 1400 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xc4d8e8, 0x4b4636, 0.8));

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.concrete = pbr('concrete_wall_008', '1k', [8, 2]);
    this.matConcrete = applyPBR(new THREE.MeshStandardMaterial({ color: 0xc4cacd, metalness: 0, side: THREE.DoubleSide }), this.concrete, { normalScale: 1.3 });
    this.matSteel = new THREE.MeshStandardMaterial({ color: 0x47515a, roughness: 0.38, metalness: 0.8 });
    this.matDark = new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.6, metalness: 0.5 });
    this.matLattice = new THREE.MeshStandardMaterial({ color: 0x8d969c, roughness: 0.45, metalness: 0.85 });
    this.matAmber = new THREE.MeshStandardMaterial({ color: POWER, roughness: 0.45, metalness: 0.3 });
    const wn = waterNormals();
    this.riverNormals = wn.clone(); this.riverNormals.needsUpdate = true;
    this.riverNormals.repeat.set(1, 1);
    this.matRiver = new THREE.MeshStandardMaterial({ color: 0x163c47, roughness: 0.08, metalness: 0.1, normalMap: this.riverNormals, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.3 });
    this.foam = foamTexture();

    // Picking and hover on the equipment
    this.raycaster = new THREE.Raycaster();
    const dom = this.renderer.domElement;
    let down = null;
    dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; this.fly = null; });
    dom.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const hit = this.pickAt(e);
      if (hit && this.onNavigate) this.onNavigate(hit.userData.route);
    });
    dom.addEventListener('pointermove', (e) => {
      const hit = this.pickAt(e);
      if (hit !== this.hovered) {
        this.setGlow(this.hovered, false);
        this.hovered = hit;
        this.setGlow(hit, true);
        dom.style.cursor = hit ? 'pointer' : '';
        this.onHover?.(hit ? hit.userData.route : null);
      }
    });
    this.resizeObs = new ResizeObserver(() => this.resize());
    loadModels().then(() => { this.modelsReady = true; if (this.config) this.build(this.config, this.result, true); });
  }

  /** Put the canvas (and its pins layer) inside a container of the page. */
  mount(container) {
    if (this.container === container) return;
    this.resizeObs.disconnect();
    this.container = container;
    container.append(this.renderer.domElement, this.labels.domElement);
    this.resizeObs.observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }
  unmount() {
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
    this.container = null;
  }
  resize() {
    if (!this.container) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
  }

  pickAt(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const hits = this.raycaster.intersectObjects(this.hoverables, true);
    for (const h of hits) { let o = h.object; while (o && !o.userData.route) o = o.parent; if (o) return o; }
    return null;
  }
  setGlow(obj, on) {
    if (!obj) return;
    obj.traverse((m) => { if (m.isMesh && m.material.emissive) { if (on) { m.userData.e0 ??= m.material.emissive.getHex(); m.material.emissive.setHex(0x5a3a00); } else if (m.userData.e0 != null) m.material.emissive.setHex(m.userData.e0); } });
  }

  // ---------- build ----------
  build(config, result, force = false) {
    this.config = config; this.result = result;
    const L = makeLayout(config);
    const key = [L.H, L.Dh, L.penLen, L.lakeW, L.arch, L.n, config.penstock.count, config.penstock.diameter, this.modelsReady].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join('|');
    const unitKey = config.groups.map((g, i) => `${g.count}:${result.groups[i].turbine.type}`).join(',');
    if (!force && key === this.key) {
      if (unitKey !== this.unitKey) { this.unitKey = unitKey; this.buildUnits(L); }
      this.updateDynamic();
      return;
    }
    this.key = key; this.unitKey = unitKey; this.L = L;
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.element) o.element.remove(); });
    }
    this.flows = []; this.rotors = []; this.hoverables = []; this.pins = {};
    this.buildTerrain(L);
    this.buildLake(L);
    this.buildDam(L);
    this.buildRiver(L);
    this.buildPenstock(L);
    this.buildPowerhouse(L);
    this.unitsGroup = new THREE.Group(); this.root.add(this.unitsGroup);
    this.buildUnits(L);
    this.buildSwitchyard(L);
    this.buildTrees(L);
    this.buildPins(L);
    // sun follows the plant
    const c = new THREE.Vector3(L.penLen * 0.6, 0, -10);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.sunDir, 700);
    this.views = this.makeViews(L);
    if (!this.framed) { this.framed = true; this.setView('overview', true); }
    this.updateDynamic();
  }

  buildTerrain(L) {
    const W = 1700, D = 1300, SX = 340, SZ = 260, cx = 100;
    const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx, z = pos.getZ(i);
      pos.setXYZ(i, x, terrainHeight(L, x, z), z);
    }
    geo.computeVertexNormals();
    const uvs = geo.attributes.uv;
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, pos.getX(i) / 14, pos.getZ(i) / 14);
    const nrm = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color(), tmp = new THREE.Color();
    const grassA = new THREE.Color(0x5a6a38), grassB = new THREE.Color(0x34432a), rock = new THREE.Color(0x6e685f), rock2 = new THREE.Color(0x4a4640);
    const snow = new THREE.Color(0xe9edf1), drawdown = new THREE.Color(0xa1957f), gravel = new THREE.Color(0x8e897f), pad = new THREE.Color(0x77756f);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
      const n = fbm(x * 0.02, z * 0.02, 3);
      c.copy(grassA).lerp(grassB, clamp(n * 1.6 - 0.3, 0, 1));
      c.lerp(tmp.copy(rock).lerp(rock2, fbm(x * 0.05 + 3, z * 0.05, 2)), sstep(0.86, 0.62, ny));
      if (y > L.H + 105 + n * 40) c.lerp(snow, sstep(0.55, 0.8, ny) * sstep(L.H + 105, L.H + 140, y - n * 30));
      const d = Math.abs(z - L.axis(x));
      if (x < L.damX + 2 && y < L.H + 0.6) c.lerp(drawdown, 0.85);
      if (x > L.damX + 4 && d < 10.5) c.lerp(gravel, 0.8 * (1 - sstep(8, 10.5, d)));
      for (const p of L.pads) {
        const o = Math.max(Math.abs(x - p.x) - p.rx, Math.abs(z - p.z) - p.rz);
        if (o < 0) c.lerp(pad, 0.9);
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const det = detailTextures();
    // photographed rock relief (Poly Haven) for the normal and roughness, procedural grey modulation for the colour
    const rocks = pbr('aerial_rocks_02', '2k', [0.22, 0.22], { color: false });
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, map: det.map, normalMap: rocks.normalMap, roughness: 0.95, normalScale: new THREE.Vector2(0.7, 0.7) }));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.root.add(mesh);
    this.terrain = mesh;
  }

  /** Upstream face of the dam, as a polyline of (x, z) from the right bank to the left bank. */
  damFace(L) {
    const span = L.gorgeW + 9;
    if (!L.arch) return [[L.damX + 0.6, span + 400], [L.damX + 0.6, -span - 400]];
    const R = span * 1.5, a = Math.asin(span / R), cx = L.damX + R;
    const pts = [];
    for (let i = 0; i <= 48; i++) { const th = a - (2 * a * i) / 48; pts.push([cx - R * Math.cos(th) + 0.6, R * Math.sin(th)]); }
    const xe = pts[0][0];
    return [[xe, 600], ...pts, [xe, -600]];
  }

  buildLake(L) {
    const shape = new THREE.Shape();
    shape.moveTo(-900, -600); // shape y = -world z
    shape.lineTo(-900, 600);
    const face = this.damFace(L);
    for (const [x, z] of [...face].reverse()) shape.lineTo(x, -z);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 24);
    const water = new Water(geo, {
      textureWidth: 1024, textureHeight: 1024, waterNormals: waterNormals(),
      sunDirection: this.sunDir.clone(), sunColor: 0xfff1dc, waterColor: 0x1d4c5a, distortionScale: 1.4, fog: true,
    });
    water.rotation.x = -Math.PI / 2;
    water.material.uniforms.size.value = 9;
    water.userData.route = 'reservoir';
    this.lake = water;
    this.root.add(water);
    this.hoverables.push(water);
  }

  buildDam(L) {
    const g = new THREE.Group();
    const span = L.gorgeW + 9;
    const yBase = L.bedUp - 6, yCrest = L.H + 1.5;
    const tb = clamp(L.Dh * 0.22, 4, 12), tc = 3;
    this.concrete.setRepeat(8, 2);
    let chute;
    if (L.arch) {
      const R = span * 1.5, a = Math.asin(span / R);
      const dam = new THREE.Mesh(archDamGeometry(R, a, yBase, yCrest, tb, tc), this.matConcrete);
      dam.position.x = L.damX + R;
      dam.castShadow = dam.receiveShadow = true;
      g.add(dam);
      // parapets
      for (const [r0, r1] of [[R - 0.5, R], [R - tc, R - tc + 0.45]]) {
        const pp = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(r0, yCrest), new THREE.Vector2(r1, yCrest), new THREE.Vector2(r1, yCrest + 1.1), new THREE.Vector2(r0, yCrest + 1.1), new THREE.Vector2(r0, yCrest)], 64, (3 * Math.PI) / 2 - a, 2 * a), this.matConcrete);
        pp.position.x = dam.position.x; pp.castShadow = true; g.add(pp);
      }
      // spillway chute on the downstream face (centre), visible when spilling
      const off = 0.25;
      const prof = [new THREE.Vector2(R - tc - off, yCrest), new THREE.Vector2(R - tc - (tb - tc) * 0.15 - off, yCrest - (yCrest - yBase) * 0.3), new THREE.Vector2(R - tb - off, yBase + 4)];
      chute = new THREE.Mesh(new THREE.LatheGeometry(prof, 12, (3 * Math.PI) / 2 - 0.1, 0.2), null);
      chute.position.x = dam.position.x;
      // gates on the crest
      for (let i = -2; i <= 2; i++) {
        const th = i * 0.045;
        const gate = new THREE.Mesh(new THREE.BoxGeometry(tc + 0.8, 2.6, 1.2), this.matDark);
        gate.position.set(dam.position.x - (R - tc / 2) * Math.cos(th), yCrest + 1.3, (R - tc / 2) * Math.sin(th));
        gate.rotation.y = -th; gate.castShadow = true; g.add(gate);
      }
    } else {
      const crest = 7, slope = 0.78, Hd = yCrest - yBase;
      const shp = new THREE.Shape();
      shp.moveTo(0, 0); shp.lineTo(crest + slope * Hd, 0); shp.lineTo(crest, Hd); shp.lineTo(0, Hd); shp.closePath();
      const geo = new THREE.ExtrudeGeometry(shp, { depth: 2 * span + 30, bevelEnabled: false });
      geo.translate(0, 0, -(span + 15));
      const dam = new THREE.Mesh(geo, this.matConcrete);
      dam.position.set(L.damX, yBase, 0);
      dam.castShadow = dam.receiveShadow = true;
      g.add(dam);
      for (let i = -3; i <= 3; i++) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(crest, 4, 1.4), this.matConcrete);
        pier.position.set(L.damX + crest / 2, yCrest + 2, i * 6); pier.castShadow = true; g.add(pier);
      }
      const road = new THREE.Mesh(new THREE.BoxGeometry(crest, 0.8, 44), this.matDark);
      road.position.set(L.damX + crest / 2, yCrest + 4.4, 0); g.add(road);
      const len = Math.hypot(slope * Hd, Hd);
      chute = new THREE.Mesh(new THREE.PlaneGeometry(30, len), null);
      chute.position.set(L.damX + crest + (slope * Hd) / 2 + 0.2, yBase + Hd / 2 + 0.2, 0);
      chute.rotateZ(Math.atan(slope));
      chute.rotateY(Math.PI / 2);
    }
    const foam = this.foam.clone(); foam.needsUpdate = true; foam.repeat.set(2, 3);
    chute.material = new THREE.MeshBasicMaterial({ map: foam, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
    this.chute = chute; this.chuteTex = foam;
    g.add(chute);
    // intake tower in the lake, near the left bank
    const tz = -(L.gorgeW - 7), tx = L.damX - 34;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, yCrest + 4 - yBase, 24), this.matConcrete);
    tower.position.set(tx, (yCrest + 4 + yBase) / 2, tz); tower.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 8), this.matConcrete);
    head.position.set(tx, yCrest + 5.5, tz); head.castShadow = true;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 26), this.matConcrete);
    bridge.position.set(tx, yCrest + 3.6, tz - 14); bridge.castShadow = true;
    g.add(tower, head, bridge);
    this.intake = new THREE.Vector3(tx, L.bedUp + L.Dh * 0.3, tz);
    g.userData.route = 'dam';
    this.root.add(g);
    this.hoverables.push(g);
    this.dam = g;
  }

  buildRiver(L) {
    const pts = [], idx = [], uv = [];
    const x0 = L.damX + (L.arch ? 6 : 7 + 0.78 * (L.H - L.bedUp + 7)), x1 = 950;
    let v = 0, prev = null;
    for (let x = x0, i = 0; x <= x1; x += 4, i++) {
      const a = L.axis(x), y = L.riverY(x), hw = 7.6 + Math.max(0, x - L.penLen) * 0.01;
      pts.push(x, y, a - hw, x, y, a + hw);
      if (prev) v += Math.hypot(x - prev[0], y - prev[1]) / 24;
      prev = [x, y];
      uv.push(0, v, 1, v);
      if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const river = new THREE.Mesh(geo, this.matRiver);
    river.receiveShadow = true;
    const t = L.tailrace;
    const tr = new THREE.Mesh(new THREE.PlaneGeometry(t.x1 - t.x0, t.z1 - t.z0 + 2), this.matRiver);
    tr.rotation.x = -Math.PI / 2;
    tr.position.set((t.x0 + t.x1) / 2, t.y + 0.05, (t.z0 + t.z1) / 2 + 0.5);
    tr.receiveShadow = true;
    const g = new THREE.Group(); g.add(river, tr);
    g.userData.route = 'tailrace';
    this.root.add(g);
  }

  buildPenstock(L) {
    const cfg = this.config.penstock;
    const r = clamp(0.6 + cfg.diameter * 0.18, 0.7, 2.0);
    const nPen = Math.min(cfg.count, 3);
    const x0 = L.arch ? L.damX + 30 : L.damX + 12 + 0.78 * (L.H - L.bedUp + 7);
    const z0 = L.axis(x0) - L.hw(x0) - 5;
    const xe = L.xPH0 + 5, ze = L.zPH - L.W / 2 - 2;
    const N = 48, raw = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = lerp(x0, xe, t), z = lerp(z0, ze, t) - Math.sin(t * Math.PI) * 6;
      raw.push([x, terrainHeight(L, x, z), z]);
    }
    // the pipe never climbs and stays just above the ground
    let ymin = Infinity;
    const ys = raw.map(([, y]) => (ymin = Math.min(ymin, y)));
    const sm = ys.map((y, i) => (ys[Math.max(0, i - 2)] + ys[Math.max(0, i - 1)] + y + ys[Math.min(N, i + 1)] + ys[Math.min(N, i + 2)]) / 5);
    sm[N] = L.hp + 3 - r - 0.8;
    const g = new THREE.Group();
    this.penCurves = [];
    for (let k = 0; k < nPen; k++) {
      const dz = (k - (nPen - 1) / 2) * (2 * r + 1.4);
      const pts = raw.map(([x, , z], i) => new THREE.Vector3(x, Math.max(sm[i], terrainHeight(L, x, z + dz)) + r + 0.8, z + dz));
      const curve = new THREE.CatmullRomCurve3(pts);
      this.penCurves.push(curve);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, r, 20), this.matSteel);
      tube.castShadow = tube.receiveShadow = true;
      g.add(tube);
      // ring stiffeners
      const ringGeo = new THREE.TorusGeometry(r + 0.06, 0.1, 6, 20);
      const rings = new THREE.InstancedMesh(ringGeo, this.matSteel, 34);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      for (let i = 0; i < 34; i++) {
        const t = (i + 0.5) / 34, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
        m.compose(p, q, new THREE.Vector3(1, 1, 1)); rings.setMatrixAt(i, m);
      }
      g.add(rings);
      // flow overlay on top of the pipe
      const top = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().add(new THREE.Vector3(0, r + 0.2, 0))));
      const len = curve.getLength();
      const fm = flowMaterial(WATER, len / 5);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(top, 160, 0.16, 6), fm));
      this.flows.push({ mat: fm, kind: 'water' });
    }
    // anchor blocks and saddles
    const c0 = this.penCurves[0];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, p = c0.getPointAt(t), tan = c0.getTangentAt(t);
      const anchor = i % 4 === 0;
      const size = anchor ? [2 * r + 3, 3, (2 * r + 1.4) * nPen + 2] : [1.2, 1.6, (2 * r + 1.4) * nPen];
      const gy = terrainHeight(L, p.x, p.z);
      const h = Math.max(0.5, p.y - gy + (anchor ? r * 0.6 : -r * 0.7));
      const blk = new THREE.Mesh(new THREE.BoxGeometry(size[0], h, size[2]), this.matConcrete);
      blk.position.set(p.x, gy + h / 2 - 0.3, p.z + (nPen > 1 ? 0 : 0));
      blk.rotation.y = -Math.atan2(tan.z, tan.x);
      blk.castShadow = blk.receiveShadow = true;
      g.add(blk);
    }
    // tunnel portal
    const p0 = c0.getPointAt(0);
    const portal = new THREE.Mesh(new THREE.BoxGeometry(6, 2 * r + 5, (2 * r + 1.4) * nPen + 5), this.matConcrete);
    portal.position.set(p0.x - 2, p0.y, p0.z); portal.castShadow = true;
    g.add(portal);
    // x-ray tunnel from the intake through the mountain, drawn through the terrain
    const tunnel = new THREE.CatmullRomCurve3([this.intake.clone(), new THREE.Vector3((this.intake.x + p0.x) / 2, (this.intake.y + p0.y) / 2, Math.min(this.intake.z, p0.z) - 12), p0.clone()]);
    const tm = flowMaterial(WATER, tunnel.getLength() / 5);
    tm.depthTest = false; tm.uniforms.uOn.value = 0.6;
    const tunnelMesh = new THREE.Mesh(new THREE.TubeGeometry(tunnel, 60, 0.35, 6), tm);
    tunnelMesh.renderOrder = 5;
    g.add(tunnelMesh);
    this.flows.push({ mat: tm, kind: 'water', base: 0.6 });
    g.userData.route = 'penstock';
    this.root.add(g);
    this.hoverables.push(g);
    this.penstock = g;
  }

  buildPowerhouse(L) {
    const g = new THREE.Group();
    const { xPH0, Lb, W, zPH, hp } = L;
    const Hh = 17;
    const cx = xPH0 + Lb / 2;
    const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(Lb + 2, 8, W + 2), this.matConcrete, cx, hp - 4, zPH);
    add(new THREE.BoxGeometry(Lb, 0.4, W), new THREE.MeshStandardMaterial({ color: 0x5e6266, roughness: 0.7 }), cx, hp + 0.2, zPH);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.85 });
    add(new THREE.BoxGeometry(Lb, Hh, 0.7), wallMat, cx, hp + Hh / 2, zPH - W / 2);
    add(new THREE.BoxGeometry(0.7, Hh, W), wallMat, xPH0, hp + Hh / 2, zPH);
    add(new THREE.BoxGeometry(0.7, Hh, W), wallMat, xPH0 + Lb, hp + Hh / 2, zPH);
    // vertical ribs on the back wall
    for (let x = xPH0 + 2; x < xPH0 + Lb; x += 2.75) add(new THREE.BoxGeometry(0.35, Hh, 0.4), wallMat, x, hp + Hh / 2, zPH - W / 2 - 0.5);
    // roof with a skylight band
    add(new THREE.BoxGeometry(Lb + 3, 0.9, W + 3), new THREE.MeshStandardMaterial({ color: 0x30363c, roughness: 0.55, metalness: 0.6 }), cx, hp + Hh + 0.45, zPH);
    // glass facade facing the river
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xa8c8d8, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 });
    add(new THREE.BoxGeometry(Lb, Hh, 0.12), glass, cx, hp + Hh / 2, zPH + W / 2, false);
    for (let x = xPH0; x <= xPH0 + Lb + 0.01; x += L.bay / 2) add(new THREE.BoxGeometry(0.35, Hh, 0.45), this.matDark, x, hp + Hh / 2, zPH + W / 2);
    for (const y of [0.4, 5.5, 11, Hh - 0.4]) add(new THREE.BoxGeometry(Lb, 0.22, 0.4), this.matDark, cx, hp + y, zPH + W / 2);
    // lights under the roof
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 2.2 });
    this.lampMat = lampMat;
    for (const dz of [-W / 4, W / 4]) add(new THREE.BoxGeometry(Lb - 4, 0.2, 0.5), lampMat, cx, hp + Hh - 0.4, zPH + dz, false);
    // overhead crane: rails and an amber bridge girder
    for (const dz of [-W / 2 + 1.2, W / 2 - 1.2]) add(new THREE.BoxGeometry(Lb - 1, 0.6, 0.6), this.matDark, cx, hp + Hh - 3, zPH + dz);
    const crane = add(new THREE.BoxGeometry(2.2, 1.3, W - 1.6), this.matAmber, xPH0 + 6, hp + Hh - 2.4, zPH);
    add(new THREE.BoxGeometry(1.6, 1.4, 2.4), this.matDark, xPH0 + 6, hp + Hh - 3.6, zPH + 2);
    this.crane = crane;
    g.userData.route = 'turbine/0';
    this.root.add(g);
  }

  buildUnits(L) {
    for (const c of [...this.unitsGroup.children]) { this.unitsGroup.remove(c); }
    this.rotors = [];
    this.hoverables = this.hoverables.filter((o) => !o.userData.unit);
    const { xPH0, zPH, hp, bay } = L;
    let slot = 0;
    const res = this.result;
    this.unitPos = [];
    this.config.groups.forEach((gcfg, gi) => {
      const gr = res.groups[gi];
      const shown = Math.min(gcfg.count, MAX_UNITS);
      for (let u = 0; u < shown && slot < L.n; u++, slot++) {
        const x = xPH0 + 5 + bay * (slot + 0.5);
        const tb = buildTurbine(gr.turbine.type, 6.6);
        tb.obj.position.set(x, hp + 0.4, zPH + 1);
        tb.obj.userData.route = `turbine/${gi}`; tb.obj.userData.unit = true;
        this.unitsGroup.add(tb.obj);
        this.hoverables.push(tb.obj);
        if (gr.turbine.type !== 'bulb') {
          const gen = buildGenerator(5.4);
          gen.position.set(x, hp + 0.4 + tb.height * 0.82, zPH + 1);
          gen.userData.route = `generator/${gi}`; gen.userData.unit = true;
          this.unitsGroup.add(gen);
          this.hoverables.push(gen);
        }
        this.rotors.push({ obj: tb.rotor, axis: tb.axis, group: gi, unit: u });
        this.unitPos.push({ x, gi, y: hp + tb.height });
      }
    });
    // step-up transformers, one per unit shown, with fire walls
    const n = Math.max(1, slot);
    for (let i = 0; i < n; i++) {
      const col = Math.floor(i / 3), row = i % 3;
      const x = L.xT0 + col * 11, z = zPH - 8 + row * 9;
      const gi = this.unitPos[i]?.gi ?? 0;
      const tr = buildTransformer(5);
      tr.position.set(x, hp, z);
      tr.userData.route = `transformer/${gi}`; tr.userData.unit = true;
      this.unitsGroup.add(tr);
      this.hoverables.push(tr);
      const fw = new THREE.Mesh(new THREE.BoxGeometry(7, 7, 0.6), this.matConcrete);
      fw.position.set(x, hp + 3.5, z + 4.5); fw.castShadow = true;
      this.unitsGroup.add(fw);
    }
    this.trCount = n;
  }

  buildSwitchyard(L) {
    const g = new THREE.Group();
    const { xs, zs, hs } = L;
    const gantry = gantryGeometry(26, 13); gantry.userData.shared = true;
    for (const dx of [-12, 12]) {
      const m = new THREE.Mesh(gantry, this.matLattice);
      m.position.set(xs + dx, hs, zs); m.rotation.y = Math.PI / 2; m.castShadow = true; g.add(m);
    }
    const br = new THREE.InstancedMesh(breakerGeometry(), new THREE.MeshStandardMaterial({ color: 0xa7adb1, roughness: 0.5, metalness: 0.4 }), 18);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { m.makeTranslation(xs - 6 + i * 6, hs, zs - 10 + j * 4); br.setMatrixAt(k++, m); }
    br.castShadow = true;
    g.add(br);
    // fence
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x5b6166, roughness: 0.6, metalness: 0.6, transparent: true, opacity: 0.7 });
    for (const [w, d, x, z] of [[50, 0.1, xs, zs - 18], [50, 0.1, xs, zs + 18], [0.1, 36, xs - 25, zs], [0.1, 36, xs + 25, zs]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), fenceMat); f.position.set(x, hs + 1.2, z); g.add(f);
    }
    // busbars powerhouse -> transformers -> gantry (power flow overlay)
    const busPts = [];
    for (let i = 0; i < this.trCount; i++) {
      const col = Math.floor(i / 3), row = i % 3;
      const x = L.xT0 + col * 11, z = L.zPH - 8 + row * 9;
      busPts.push(new THREE.CatmullRomCurve3([new THREE.Vector3(L.xPH0 + L.Lb, L.hp + 9, L.zPH - 8 + row * 6), new THREE.Vector3(x - 2, L.hp + 9, z), new THREE.Vector3(x, L.hp + 6.5, z)]));
      busPts.push(new THREE.CatmullRomCurve3([new THREE.Vector3(x + 1, L.hp + 6.5, z), new THREE.Vector3(x + 6, L.hp + 12, z), new THREE.Vector3(xs - 12, hs + 13, zs - 8 + row * 8)]));
    }
    for (const c of busPts) {
      const fm = flowMaterial(POWER, c.getLength() / 4);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.16, 6), fm));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.06, 4), this.matDark));
      this.flows.push({ mat: fm, kind: 'power' });
    }
    // transmission line climbing the left mountain
    const pylon = pylonGeometry(); pylon.userData.shared = true;
    const towers = [];
    let px = xs + 12, pz = zs;
    for (let i = 1; i <= 7; i++) {
      const x = xs + 12 + 52 * i, z = zs - 16 - 34 * i;
      const y = terrainHeight(L, x, z);
      const t = new THREE.Mesh(pylon, this.matLattice);
      t.position.set(x, y - 0.5, z);
      t.rotation.y = Math.atan2(x - px, z - pz);
      t.castShadow = true;
      g.add(t);
      t.updateMatrixWorld();
      towers.push(t);
      px = x; pz = z;
    }
    this.towers = towers;
    const attach = pylon.userData.attach;
    const wp = (t, a) => a.clone().applyMatrix4(t.matrixWorld);
    const cond = [];
    const flowPath = [];
    const startPts = [0, 2, 4].map((j) => new THREE.Vector3(xs + 12, hs + 12.6, zs - 8 + (j / 2) * 8));
    for (let s = 0; s < towers.length; s++) {
      for (let j = 0; j < 6; j++) {
        const b = wp(towers[s], attach[j]);
        const a = s === 0 ? startPts[Math.floor(j / 2)] : wp(towers[s - 1], attach[j]);
        const span = a.distanceTo(b), sag = span * 0.035;
        const pts = [];
        for (let k = 0; k <= 16; k++) { const t = k / 16; const p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
        cond.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.07, 4, false).toNonIndexed());
        if (j === 2) flowPath.push(...(s === 0 ? pts : pts.slice(1)));
      }
    }
    const condGeo = mergeGeometries(cond);
    g.add(new THREE.Mesh(condGeo, this.matDark));
    const fc = new THREE.CatmullRomCurve3(flowPath);
    const fm = flowMaterial(POWER, fc.getLength() / 8);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(fc, 400, 0.22, 5), fm));
    this.flows.push({ mat: fm, kind: 'power' });
    g.userData.route = 'line';
    this.root.add(g);
    this.hoverables.push(g);
  }

  buildTrees(L) {
    const N = 2600;
    const cone = new THREE.ConeGeometry(1.7, 7, 7); cone.translate(0, 5.5, 0);
    const trunk = new THREE.CylinderGeometry(0.25, 0.3, 2.2, 5); trunk.translate(0, 1.1, 0);
    const geo = mergeGeometries([cone.toNonIndexed(), trunk.toNonIndexed()]);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    let k = 0, tries = 0;
    let seed = 7;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    while (k < N && tries < N * 30) {
      tries++;
      const x = -560 + rnd() * 1400, z = -520 + rnd() * 1040;
      if (fbm(x * 0.012 + 5, z * 0.012, 3) < 0.47) continue;
      const y = terrainHeight(L, x, z);
      const dx = terrainHeight(L, x + 2, z) - y, dz = terrainHeight(L, x, z + 2) - y;
      if (Math.hypot(dx, dz) / 2 > 0.75) continue;
      if (y > L.H + 115) continue;
      const d = Math.abs(z - L.axis(x));
      if (x < L.damX + 4 ? y < L.H + 2 : d < 13) continue;
      if (L.pads.some((pd) => Math.abs(x - pd.x) < pd.rx + 8 && Math.abs(z - pd.z) < pd.rz + 8)) continue;
      if (x > L.damX && x < L.xPH0 + 10 && Math.abs(z - (L.axis(x) - L.hw(x) - 5)) < 12) continue; // penstock corridor
      const sc = 0.7 + rnd() * 0.9;
      p.set(x, y - 0.3, z); s.set(sc, sc * (0.85 + rnd() * 0.4), sc);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(p, q, s);
      mesh.setMatrixAt(k, m);
      c.setHSL(0.25 + rnd() * 0.08, 0.22 + rnd() * 0.18, 0.07 + rnd() * 0.06);
      mesh.setColorAt(k, c);
      k++;
    }
    mesh.count = k;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  buildPins(L) {
    const mid = this.penCurves[0].getPointAt(0.45);
    const u0 = this.unitPos[0] || { x: L.xPHc, y: L.hp + 8 };
    const u1 = this.unitPos[this.unitPos.length - 1] || u0;
    const t0 = this.towers[1].position;
    const defs = [
      ['reservoir', 1, new THREE.Vector3(L.damX - 130, L.H + 10, L.axis(-130))],
      ['dam', 2, new THREE.Vector3(L.damX + 2, L.H + 12, 6)],
      ['penstock', 3, mid.clone().add(new THREE.Vector3(0, 7, 0))],
      ['turbine', 4, new THREE.Vector3(u0.x, L.hp + 3, L.zPH + L.W / 2 + 2)],
      ['generator', 5, new THREE.Vector3(u1.x, L.hp + 27, L.zPH - 4)],
      ['transformer', 6, new THREE.Vector3(L.xT0, L.hp + 9, L.zPH + 10)],
      ['line', 7, t0.clone().add(new THREE.Vector3(0, 38, 0))],
    ];
    this.pins = {};
    for (const [kind, n, pos] of defs) {
      const div = document.createElement('button');
      div.type = 'button';
      div.className = 'pin';
      div.innerHTML = `<b>${String(n).padStart(2, '0')}</b><span class="pin-t"></span><span class="pin-v"></span>`;
      div.addEventListener('click', () => this.onNavigate?.(kind === 'turbine' || kind === 'generator' || kind === 'transformer' ? `${kind}/0` : kind));
      div.addEventListener('pointerenter', () => this.onHover?.(kind));
      div.addEventListener('pointerleave', () => this.onHover?.(null));
      const o = new CSS2DObject(div);
      o.position.copy(pos);
      this.root.add(o);
      this.pins[kind] = div;
    }
    if (this.pinTexts) this.setPinTexts(this.pinTexts);
  }

  /** Update the pin texts (title + live value). */
  setPinTexts(map) {
    this.pinTexts = map;
    for (const [k, [title, value]] of Object.entries(map)) {
      const p = this.pins?.[k];
      if (!p) continue;
      p.querySelector('.pin-t').textContent = title;
      p.querySelector('.pin-v').textContent = value;
    }
  }
  highlightPin(kind) {
    for (const [k, p] of Object.entries(this.pins || {})) p.classList.toggle('on', k === kind);
  }
  showPins(on) { this.labels.domElement.style.display = on ? '' : 'none'; }
  showFlows(on) { this.flowsOn = on; }

  makeViews(L) {
    const mid = this.penCurves[0].getPointAt(0.5);
    return {
      overview: (() => {
        const span = L.xs - L.damX + 150;
        const target = new THREE.Vector3(L.damX + (L.xs - L.damX) * 0.36, L.H * 0.2, -28);
        return { target, pos: target.clone().add(new THREE.Vector3(0.56 * span, 0.66 * span, 0.68 * span)) };
      })(),
      dam: { target: new THREE.Vector3(L.damX, L.H * 0.7, 0), pos: new THREE.Vector3(L.damX + 85, L.H + 34, 78) },
      penstock: { target: mid.clone(), pos: mid.clone().add(new THREE.Vector3(55, 38, 70)) },
      powerhouse: { target: new THREE.Vector3(L.xPHc, L.hp + 7, L.zPH), pos: new THREE.Vector3(L.xPHc + 16, L.hp + 19, L.zPH + 52) },
      grid: { target: new THREE.Vector3(L.xs + 60, L.hs + 20, L.zs - 40), pos: new THREE.Vector3(L.xs - 20, L.hs + 55, L.zs + 120) },
    };
  }
  setView(name, instant = false) {
    const v = this.views?.[name];
    if (!v) return;
    if (instant) { this.controls.target.copy(v.target); this.camera.position.copy(v.pos); this.fly = null; }
    else this.fly = { target: v.target.clone(), pos: v.pos.clone() };
  }

  /** Live operating state: lake level fraction, power and flow fractions, spill (0-1), running fraction. */
  setLive(live) { Object.assign(this.live, live); this.updateDynamic(); }

  updateDynamic() {
    const L = this.L; if (!L) return;
    const lv = this.live;
    this.lake.position.y = lerp(L.bedUp + 0.3 * L.Dh, L.H, clamp(lv.levelFrac, 0, 1));
    this.chute.material.opacity = clamp(lv.spill, 0, 1) * 0.95;
    const res = this.result;
    for (const r of this.rotors) {
      const gr = res.groups[r.group];
      const on = r.unit < gr.running ? 1 : 0;
      r.speed = on * lv.running * (Math.min(gr.turbine.ratedSpeed_rpm, 420) / 60) * 2 * Math.PI * 0.14;
    }
    if (this.lampMat) this.lampMat.emissiveIntensity = lv.running > 0 ? 2.2 : 0.4;
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const lv = this.live;
    for (const r of this.rotors) r.obj.rotation[r.axis] += (r.speed || 0) * dt;
    for (const f of this.flows) {
      const frac = f.kind === 'water' ? lv.flowFrac : lv.powerFrac;
      f.mat.uniforms.uTime.value = this.time;
      f.mat.uniforms.uSpeed.value = 0.35 + 1.6 * Math.abs(frac);
      f.mat.uniforms.uOn.value = this.flowsOn === false ? 0 : (frac > 0.002 ? (f.base ?? 1) : 0.08);
    }
    if (this.lake) this.lake.material.uniforms.time.value = this.time * 0.6;
    this.riverNormals.offset.y -= dt * (0.04 + 0.25 * lv.flowFrac);
    if (this.chuteTex) this.chuteTex.offset.y += dt * 1.8;
    if (this.fly) {
      const k = 1 - Math.exp(-dt * 3);
      this.controls.target.lerp(this.fly.target, k);
      this.camera.position.lerp(this.fly.pos, k);
      if (this.camera.position.distanceTo(this.fly.pos) < 0.3) this.fly = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
