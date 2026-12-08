// Procedural 3D view of the plant. The geometry adapts to the parameters
// (head, reservoir area, number of units, turbine family) so every change is visible.
// Detailed Blender models (glTF) can later replace the procedural parts one by one.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Detailed models built in Blender (blender/build_models.py). Families without a
// dedicated model keep the procedural shape.
const MODEL_FOR_TYPE = { francis: 'francis', pumpTurbine: 'francis', deriaz: 'francis', kaplan: 'kaplan', propeller: 'kaplan', pelton: 'pelton', turgo: 'pelton', bulb: 'bulb' };
const MODEL_FILES = ['francis', 'kaplan', 'pelton', 'bulb', 'generator', 'transformer'];

const COLORS = {
  water: 0x2f7fb5, rock: 0x8a8577, grass: 0x6f8f5a, concrete: 0xc9c6bd, steel: 0x6d7a86,
  turbine: 0xd9a441, generator: 0xb5423a, transformer: 0x5b6f4f, line: 0x333333, house: 0xe8e3d6,
};
const MAX_UNITS_SHOWN = 6;

export class PlantScene {
  constructor(container, onPick, onModelsLoaded) {
    this.container = container;
    this.models = {};
    const loader = new GLTFLoader();
    Promise.allSettled(MODEL_FILES.map((name) => loader.loadAsync(`/models/${name}.glb`).then((g) => { this.models[name] = g.scene; })))
      .then(() => onModelsLoaded?.());
    this.onPick = onPick;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe9ef);
    this.scene.fog = new THREE.Fog(0xdfe9ef, 250, 600);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 2000);
    this.camera.position.set(40, 70, 150);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels-layer';
    container.appendChild(this.labels.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(20, 10, 0);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x667755, 1.2);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-80, 150, 100);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -200, right: 200, top: 200, bottom: -200, far: 500 });
    this.scene.add(hemi, sun);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.rotors = [];
    this.particles = null;
    this.pickables = [];
    this.selected = null;
    this.clock = new THREE.Clock();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    let down = null;
    this.renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; this.flyTo = null; });
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      this.pick(e);
    });
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
  }

  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    // Prefer equipment over the large surrounding objects (powerhouse, ground...)
    const picks = hits.map((h) => findPick(h.object)).filter(Boolean);
    const info = picks.find((p) => ['turbine', 'generator', 'transformer'].includes(p.kind)) || picks[0] || null;
    this.onPick(info);
  }

  /** Clone a Blender model, give it its own materials (for highlighting) and scale it to a width. */
  fitModel(name, width) {
    const src = this.models[name];
    if (!src) return null;
    const obj = src.clone(true);
    obj.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.castShadow = true; m.receiveShadow = true; } });
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const k = width / Math.max(size.x, size.z);
    obj.scale.setScalar(k);
    const wrap = new THREE.Group();
    obj.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
    wrap.add(obj);
    wrap.userData.height = size.y * k;
    return wrap;
  }

  buildModelUnit(type) {
    const name = MODEL_FOR_TYPE[type];
    if (!name || !this.models[name]) return null;
    const group = new THREE.Group();
    const turbine = this.fitModel(name, type === 'bulb' ? 8 : 7);
    group.add(turbine);
    let rotor = null;
    turbine.traverse((o) => { if (o.name === 'Rotor') rotor = o; });
    let generator;
    if (type === 'bulb') {
      // the generator is inside the bulb capsule: make that capsule its own pickable part
      let caps = null;
      turbine.traverse((o) => { if (o.name.startsWith('GeneratorBulb')) caps = o; });
      generator = new THREE.Group();
      if (caps) { const parentObj = caps.parent; generator.add(caps); parentObj.add(generator); }
    } else {
      generator = this.fitModel('generator', 5.6) || new THREE.Group();
      generator.position.y = turbine.userData.height * 0.82;
      group.add(generator);
    }
    return { group, turbine, generator, rotor: rotor || new THREE.Group(), axis: type === 'bulb' ? 'x' : 'y' };
  }

  /** Smoothly move the camera towards the selected equipment (or back to the whole plant). */
  focus(sel) {
    let target = null;
    if (sel && ['turbine', 'generator', 'transformer'].includes(sel.kind)) {
      const o = this.pickables.find((x) => x.userData.pick.kind === sel.kind && x.userData.pick.group === sel.group);
      if (o) target = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    }
    if (target) this.flyTo = { target, position: target.clone().add(new THREE.Vector3(24, 12, 9)) };
    else if (this.home) this.flyTo = { target: this.home.target.clone(), position: this.home.position.clone() };
  }

  highlight(sel) {
    this.selected = sel;
    for (const o of this.pickables) {
      const p = o.userData.pick;
      const on = sel && p.kind === sel.kind && (p.group ?? null) === (sel.group ?? null);
      o.traverse((m) => {
        if (m.isMesh && m.material.emissive) m.material.emissive.setHex(on ? 0x553300 : 0x000000);
      });
    }
  }

  /** Rebuild the scene from the configuration and the computed operating point. */
  build(config, result, catalog, labelOf) {
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.element) o.element.remove(); });
    }
    this.rotors = [];
    this.pickables = [];
    const site = config.site;
    const Hg = Math.max(1, site.upperLevel - site.tailwaterLevel);
    const H = THREE.MathUtils.clamp(8 + 11 * Math.log10(Hg + 1), 10, 48); // visual head
    this.visualHead = H;
    const lakeSize = THREE.MathUtils.clamp(30 + 14 * Math.log10(site.reservoirArea_km2 * 10 + 1), 25, 90);
    const penLen = THREE.MathUtils.clamp(20 + 10 * Math.log10(config.penstock.length + 1), 25, 70);
    const nGroups = config.groups.length;
    const unitsShown = config.groups.map((g) => Math.min(g.count, MAX_UNITS_SHOWN));
    const totalShown = unitsShown.reduce((a, b) => a + b, 0);
    const spacing = 9;
    const houseW = Math.max(16, totalShown * spacing + 4);
    const houseX = penLen;
    this.layout = { H, lakeSize, penLen, houseX };

    // Ground: high plateau with the lake, slope, low valley with the river
    const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(lakeSize + 60, H, 140), mat(COLORS.grass));
    plateau.position.set(-(lakeSize + 60) / 2, H / 2 - 0.01, 0);
    plateau.receiveShadow = true;
    const valley = new THREE.Mesh(new THREE.BoxGeometry(260, 1, 140), mat(COLORS.grass));
    valley.position.set(130, -0.5, 0);
    valley.receiveShadow = true;
    // slope between plateau and valley
    const slopeGeo = new THREE.BufferGeometry();
    const sw = 70;
    const v = new Float32Array([0, H, -sw, 0, H, sw, penLen - 6, 0, sw, 0, H, -sw, penLen - 6, 0, sw, penLen - 6, 0, -sw]);
    slopeGeo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    slopeGeo.computeVertexNormals();
    const slope = new THREE.Mesh(slopeGeo, mat(COLORS.rock, { side: THREE.DoubleSide }));
    slope.receiveShadow = true;
    this.root.add(plateau, valley, slope);

    // Reservoir water: carved into the plateau; its level follows the simulation
    const lake = new THREE.Mesh(new THREE.BoxGeometry(lakeSize, 1, lakeSize * 0.8), mat(COLORS.water, { transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 }));
    lake.position.set(-lakeSize / 2 - 3, H + 0.3, 0);
    tag(lake, { kind: 'reservoir' });
    this.lake = lake;
    this.root.add(lake);
    this.pickables.push(lake);

    // Dam (gravity profile) at the edge of the plateau
    const damShape = new THREE.Shape();
    const dh = Math.max(6, H * 0.35);
    damShape.moveTo(-dh * 0.7, 0); damShape.lineTo(0, 0); damShape.lineTo(0, dh); damShape.lineTo(-2, dh); damShape.closePath();
    const damGeo = new THREE.ExtrudeGeometry(damShape, { depth: lakeSize * 0.8 + 6, bevelEnabled: false });
    damGeo.translate(0, 0, -(lakeSize * 0.8 + 6) / 2);
    const dam = new THREE.Mesh(damGeo, mat(COLORS.concrete));
    dam.position.set(-1, H - dh * 0.55, 0);
    dam.castShadow = true;
    tag(dam, { kind: 'dam' });
    this.root.add(dam);
    this.pickables.push(dam);

    // Penstocks: tubes from the dam down to the powerhouse
    const nPen = Math.min(config.penstock.count, 6);
    const penR = THREE.MathUtils.clamp(0.5 + config.penstock.diameter * 0.12, 0.5, 2);
    const penGroup = new THREE.Group();
    const curves = [];
    for (let i = 0; i < nPen; i++) {
      const z = (i - (nPen - 1) / 2) * Math.min(5, houseW / Math.max(nPen, 1));
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4, H - 1.5, z), new THREE.Vector3(2, H - 1, z),
        new THREE.Vector3(penLen * 0.5, H * 0.45 + 1, z), new THREE.Vector3(houseX - 8, 2.5, z),
      ]);
      curves.push(curve);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, penR, 12), mat(COLORS.steel, { metalness: 0.6, roughness: 0.4 }));
      tube.castShadow = true;
      penGroup.add(tube);
    }
    tag(penGroup, { kind: 'penstock' });
    this.root.add(penGroup);
    this.pickables.push(penGroup);
    this.penCurves = curves;

    // Water particles flowing in the penstocks
    const nP = 60 * nPen;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nP * 3), 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x9fd8ff, size: 0.9 }));
    this.particleT = Float32Array.from({ length: nP }, () => Math.random());
    this.root.add(this.particles);

    // Powerhouse (open cut-away: floor + back wall + transparent roof)
    const house = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 1, houseW), mat(COLORS.concrete));
    floor.position.set(houseX, 0.5, 0);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 14, houseW), mat(COLORS.house));
    wall.position.set(houseX - 9, 7, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.5, houseW), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.15 }));
    roof.position.set(houseX, 14, 0);
    roof.raycast = () => {};
    house.add(floor, wall, roof);
    [floor, wall].forEach((m) => { m.receiveShadow = true; m.castShadow = true; });
    tag(house, { kind: 'powerhouse' });
    this.root.add(house);
    this.pickables.push(house);

    // Units
    let slot = 0;
    config.groups.forEach((g, gi) => {
      const gr = result.groups[gi];
      for (let u = 0; u < unitsShown[gi]; u++) {
        const z = (slot - (totalShown - 1) / 2) * spacing;
        slot++;
        const running = u < gr.running;
        const unit = this.buildModelUnit(gr.turbine.type) || buildUnit(gr.turbine.type, mat);
        unit.group.position.set(houseX, 1, z);
        tag(unit.turbine, { kind: 'turbine', group: gi });
        tag(unit.generator, { kind: 'generator', group: gi });
        this.root.add(unit.group);
        this.pickables.push(unit.turbine, unit.generator);
        const visualSpeed = running ? Math.min(gr.turbine.ratedSpeed_rpm, 600) / 60 * 2 * Math.PI * 0.15 * Math.max(gr.opening, 0.3) : 0;
        this.rotors.push({ obj: unit.rotor, axis: unit.axis, speed: visualSpeed });
        // Transformer outside, one per unit
        const tr = this.fitModel('transformer', 4.5) || buildTransformer(mat);
        tr.position.set(houseX + 14, 1, z);
        tag(tr, { kind: 'transformer', group: gi });
        this.root.add(tr);
        this.pickables.push(tr);
      }
      if (g.count > unitsShown[gi]) {
        const lbl = makeLabel(`× ${g.count}`, 'label count');
        lbl.position.set(houseX, 16, (slot - 1 - (totalShown - 1) / 2) * spacing);
        this.root.add(lbl);
      }
    });

    // Tailrace (river downstream)
    const river = new THREE.Mesh(new THREE.BoxGeometry(200, 0.3, 14), mat(COLORS.water, { transparent: true, opacity: 0.85, roughness: 0.15 }));
    river.position.set(houseX + 90, 0.2, houseW / 2 + 12);
    tag(river, { kind: 'tailrace' });
    this.root.add(river);
    this.pickables.push(river);

    // Line with pylons
    const lineG = new THREE.Group();
    const pylonMat = mat(COLORS.line, { metalness: 0.5 });
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const x = houseX + 28 + i * 28;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.6, 26, 4), pylonMat);
      pylon.position.set(x, 13, -houseW / 2 - 10);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 10), pylonMat);
      arm.position.set(x, 24, -houseW / 2 - 10);
      lineG.add(pylon, arm);
      pts.push(new THREE.Vector3(x, 24, -houseW / 2 - 14), new THREE.Vector3(x, 24, -houseW / 2 - 6));
    }
    for (const dz of [-4, 4]) {
      const curvePts = [new THREE.Vector3(houseX + 15, 6, 0), ...[0, 1, 2, 3].map((i) => new THREE.Vector3(houseX + 28 + i * 28, 24, -houseW / 2 - 10 + dz))];
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 64, 0.12, 4), pylonMat);
      lineG.add(cable);
    }
    tag(lineG, { kind: 'line' });
    this.root.add(lineG);
    this.pickables.push(lineG);

    // Labels
    const L = (kind, pos) => { const l = makeLabel(labelOf(kind), 'label'); l.position.copy(pos); this.root.add(l); };
    L('reservoir', new THREE.Vector3(-lakeSize / 2 - 3, H + 4, 0));
    L('dam', new THREE.Vector3(-2, H + 3, lakeSize * 0.4 + 2));
    L('penstock', new THREE.Vector3(penLen * 0.5, H * 0.45 + 5, 0));
    L('powerhouse', new THREE.Vector3(houseX, 17, -houseW / 2));
    L('transformer', new THREE.Vector3(houseX + 14, 9, houseW / 2));
    L('line', new THREE.Vector3(houseX + 70, 30, -houseW / 2 - 10));
    L('tailrace', new THREE.Vector3(houseX + 60, 3, houseW / 2 + 12));

    // Frame the camera on the whole plant the first time (or when the layout changes a lot)
    const minX = -lakeSize - 6, maxX = houseX + 100;
    const key = `${Math.round(minX)}:${Math.round(maxX)}`;
    if (key !== this.frameKey) {
      this.frameKey = key;
      const cx = (minX + maxX) / 2, span = maxX - minX;
      this.controls.target.set(cx, H * 0.4, 0);
      this.camera.position.set(cx - span * 0.15, H + span * 0.45, span * 0.95);
      this.home = { target: this.controls.target.clone(), position: this.camera.position.clone() };
    }
    this.setFlow(result);
    this.setLevel(site.upperLevel, site);
    this.highlight(this.selected);
  }

  /** Move the lake surface between the minimum and maximum levels. */
  setLevel(level, site) {
    if (!this.lake) return;
    const span = Math.max(0.01, site.levelMax - site.levelMin);
    const frac = THREE.MathUtils.clamp((level - site.levelMin) / span, 0, 1);
    const H = this.visualHead;
    this.lake.scale.y = 0.3 + frac * Math.max(2, H * 0.3);
    this.lake.position.y = H - 1 + this.lake.scale.y / 2;
  }

  setFlow(result) {
    this.flowSpeed = result ? Math.min(3, result.velocity / 3) * (result.Q > 0 ? 1 : 0) : 0;
  }

  setRunning(fraction) {
    for (const r of this.rotors) r.scale = fraction;
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    for (const r of this.rotors) r.obj.rotation[r.axis] += r.speed * (r.scale ?? 1) * dt;
    if (this.particles && this.penCurves.length) {
      const pos = this.particles.geometry.attributes.position;
      const n = this.particleT.length;
      const per = n / this.penCurves.length;
      const p = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        this.particleT[i] = (this.particleT[i] + dt * 0.15 * this.flowSpeed) % 1;
        this.penCurves[Math.floor(i / per)].getPointAt(this.particleT[i], p);
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      pos.needsUpdate = true;
      this.particles.visible = this.flowSpeed > 0;
    }
    if (this.flyTo) {
      const k = 1 - Math.exp(-dt * 4);
      this.controls.target.lerp(this.flyTo.target, k);
      this.camera.position.lerp(this.flyTo.position, k);
      if (this.camera.position.distanceTo(this.flyTo.position) < 0.2) this.flyTo = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}

function tag(obj, pick) { obj.userData.pick = pick; obj.traverse((o) => { o.userData.pickRoot = obj; }); }
function findPick(o) { const r = o.userData.pickRoot; return r ? r.userData.pick : null; }
function makeLabel(text, cls) {
  const div = document.createElement('div');
  div.className = cls;
  div.textContent = text;
  return new CSS2DObject(div);
}

/** Build one turbine + generator unit. The shape depends on the turbine family. */
function buildUnit(type, mat) {
  const group = new THREE.Group();
  const turbine = new THREE.Group();
  const generator = new THREE.Group();
  const rotor = new THREE.Group();
  const tMat = mat(COLORS.turbine, { metalness: 0.7, roughness: 0.35 });
  const gMat = mat(COLORS.generator, { metalness: 0.3, roughness: 0.5 });
  const sMat = mat(COLORS.steel, { metalness: 0.6, roughness: 0.4 });
  let axis = 'y';

  if (type === 'bulb' || type === 'crossflow' || type === 'screw') {
    axis = 'x';
    if (type === 'bulb') {
      const caps = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 6, 8, 16), gMat);
      caps.rotation.z = Math.PI / 2; caps.position.set(-1, 4, 0);
      generator.add(caps);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.2, 1.4), tMat);
        blade.position.y = 1.8; const piv = new THREE.Group(); piv.add(blade); piv.rotation.x = (i * Math.PI) / 2; rotor.add(piv);
      }
      rotor.position.set(4.2, 4, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.3, 8, 32), sMat);
      ring.rotation.y = Math.PI / 2; ring.position.set(4.2, 4, 0);
      turbine.add(rotor, ring);
    } else if (type === 'crossflow') {
      const drum = new THREE.Group();
      for (let i = 0; i < 16; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 0.6), tMat);
        const a = (i / 16) * Math.PI * 2; slat.position.set(0, Math.sin(a) * 1.6, Math.cos(a) * 1.6); slat.rotation.x = a;
        drum.add(slat);
      }
      for (const x of [-2.5, 2.5]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.2, 24), tMat); d.rotation.z = Math.PI / 2; d.position.x = x; drum.add(d); }
      rotor.add(drum); rotor.position.set(0, 3, 0); turbine.add(rotor);
      const gen = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3, 20), gMat); gen.rotation.z = Math.PI / 2; gen.position.set(0, 3, 4.5);
      generator.add(gen);
    } else {
      const curvePts = [];
      for (let i = 0; i <= 200; i++) { const a = i * 0.25; curvePts.push(new THREE.Vector3(-5 + i * 0.05, Math.cos(a) * 1.5, Math.sin(a) * 1.5)); }
      const helix = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 300, 0.25, 6), tMat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 10, 12), tMat); shaft.rotation.z = Math.PI / 2;
      rotor.add(helix, shaft); rotor.position.set(0, 3, 0); turbine.add(rotor);
      turbine.rotation.z = -0.4;
      const gen = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), gMat); gen.position.set(5, 6, 0);
      generator.add(gen);
    }
  } else if (type === 'pelton' || type === 'turgo') {
    axis = 'y';
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 32), tMat));
    for (let i = 0; i < 20; i++) {
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6, 0, Math.PI), tMat);
      const a = (i / 20) * Math.PI * 2; cup.position.set(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6); cup.rotation.y = -a;
      wheel.add(cup);
    }
    rotor.add(wheel); rotor.position.set(0, 2.5, 0);
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 2.2, 32, 1, true), new THREE.MeshStandardMaterial({ color: COLORS.steel, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    casing.position.y = 2.5;
    turbine.add(rotor, casing);
    for (let j = 0; j < (type === 'pelton' ? 4 : 1); j++) {
      const a = (j / 4) * Math.PI * 2;
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2, 12), sMat);
      nozzle.position.set(Math.cos(a) * 4.5, 2.5, Math.sin(a) * 4.5); nozzle.rotation.z = Math.PI / 2; nozzle.rotation.y = -a + Math.PI / 2;
      turbine.add(nozzle);
    }
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5, 12), sMat); shaft.position.y = 5; rotor.add(shaft); shaft.position.y = 2.5;
    const gen = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 3, 32), gMat); gen.position.y = 7.5;
    generator.add(gen);
  } else {
    // Vertical reaction machines: Francis, pump-turbine, Deriaz, Kaplan, propeller
    const spiral = new THREE.Mesh(new THREE.TorusGeometry(3.2, 1.0, 12, 32, Math.PI * 1.8), sMat);
    spiral.rotation.x = Math.PI / 2; spiral.position.y = 2.5;
    turbine.add(spiral);
    const kaplanLike = type === 'kaplan' || type === 'propeller';
    if (kaplanLike) {
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), tMat));
      for (let i = 0; i < 5; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(2, 0.15, 1.2), tMat);
        blade.position.x = 1.6; blade.rotation.x = 0.4;
        const piv = new THREE.Group(); piv.add(blade); piv.rotation.y = (i * Math.PI * 2) / 5; rotor.add(piv);
      }
    } else {
      rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.2, 1.2, 24), tMat));
      for (let i = 0; i < 13; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.12), tMat);
        blade.position.x = 1.5; blade.rotation.y = 0.6;
        const piv = new THREE.Group(); piv.add(blade); piv.rotation.y = (i * Math.PI * 2) / 13; rotor.add(piv);
      }
    }
    rotor.position.y = 2.5;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 4, 12), sMat); shaft.position.y = 2; rotor.add(shaft);
    const draft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 2, 20, 1, true), new THREE.MeshStandardMaterial({ color: COLORS.concrete, side: THREE.DoubleSide }));
    draft.position.y = 0.8;
    turbine.add(rotor, draft);
    const gen = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 3, 32), gMat); gen.position.y = 6.5;
    generator.add(gen);
  }
  for (const o of [turbine, generator]) o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  group.add(turbine, generator);
  return { group, turbine, generator, rotor, axis };
}

function buildTransformer(mat) {
  const g = new THREE.Group();
  const tank = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 3), mat(COLORS.transformer, { metalness: 0.3 }));
  tank.position.y = 2;
  g.add(tank);
  for (let i = 0; i < 6; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.4, 1.2), mat(COLORS.transformer));
    fin.position.set(-1.8 + i * 0.7, 2, 2); g.add(fin);
  }
  for (let i = 0; i < 3; i++) {
    const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 2.5, 8), mat(0xeeeeee));
    bushing.position.set(-1.2 + i * 1.2, 5.2, 0); g.add(bushing);
  }
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}
