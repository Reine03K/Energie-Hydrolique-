// Steady-state operating point of a whole hydropower plant:
// reservoir -> penstock -> turbines -> generators -> step-up transformers -> line.
// Every intermediate result is recorded as a "step" so the interface can explain it.

import { G, waterDensity, waterViscosity, vapourHead, atmosphericHead } from './physics.js';
import {
  typeParams, ratedFlow, turbineEfficiency, specificSpeed, criticalSigma,
  synchronousSpeed, polesForSpeed, designTurbine,
} from './turbine.js';

const step = (id, value, unit, formula, vars = {}) => ({ id, value, unit, formula, vars });

/** Swamee-Jain explicit approximation of the Colebrook friction factor. */
export function frictionFactor(Re, roughness_m, D) {
  if (Re < 2300) return Re > 0 ? 64 / Re : 0;
  return 0.25 / Math.log10(roughness_m / (3.7 * D) + 5.74 / Re ** 0.9) ** 2;
}

/** Generator used by a group: a catalog item, or one sized automatically to match the turbine. */
export function resolveGenerator(group, turbine, catalog, frequency) {
  if (group.generatorId && group.generatorId !== 'auto') {
    const g = catalog.generators.find((x) => x.id === group.generatorId);
    if (g) return g;
  }
  const poles = polesForSpeed(frequency, turbine.ratedSpeed_rpm * (turbine.gearbox || 1));
  return {
    id: 'auto', auto: true, type: 'salientPole',
    ratedMVA: Math.round((turbine.ratedPower_MW * 1.05) / 0.9 * 10) / 10,
    powerFactor: 0.9, efficiency: turbine.ratedPower_MW > 50 ? 0.985 : 0.97,
    poles, frequency, voltage_kV: turbine.ratedPower_MW > 100 ? 18 : turbine.ratedPower_MW > 20 ? 11 : 6.6,
  };
}

/** Step-up transformer used by a group: catalog item, or one sized automatically to the generator. */
export function resolveTransformer(group, generator, catalog) {
  if (group.transformerId && group.transformerId !== 'auto') {
    const t = catalog.transformers.find((x) => x.id === group.transformerId);
    if (t) return t;
  }
  const S = generator.ratedMVA;
  return {
    id: 'auto', auto: true, ratedMVA: S,
    lv_kV: generator.voltage_kV, hv_kV: S > 300 ? 400 : S > 80 ? 225 : S > 15 ? 63 : 20,
    noLoadLoss_pct: 0.06, loadLoss_pct: 0.3, cooling: 'ONAF',
  };
}

export function computePlant(config, catalog) {
  const rho = waterDensity(config.waterTemp ?? 12);
  const nu = waterViscosity(config.waterTemp ?? 12);
  const f = config.frequency ?? 50;
  const site = config.site;
  const pen = config.penstock;
  const material = catalog.materials.find((m) => m.id === pen.materialId) || catalog.materials[0];
  const steps = [];
  const flags = [];

  // 1. Gross head
  const Hg = Math.max(0, site.upperLevel - site.tailwaterLevel);
  steps.push(step('grossHead', Hg, 'm', 'Hg = Z_upper − Z_tail', { 'Z_upper': [site.upperLevel, 'm'], 'Z_tail': [site.tailwaterLevel, 'm'] }));

  // Resolve equipment of each group
  const groups = config.groups.map((grp) => {
    const turbine = designTurbine(catalog.turbines.find((t) => t.id === grp.turbineId), grp.design, f);
    let generator = resolveGenerator(grp, turbine, catalog, f);
    if (grp.genDesign) generator = { ...generator, ...grp.genDesign, custom: true };
    let transformer = resolveTransformer(grp, generator, catalog);
    if (grp.trDesign) transformer = { ...transformer, ...grp.trDesign, custom: true };
    const Qr = ratedFlow(turbine, rho, G);
    return { cfg: grp, turbine, generator, transformer, Qr, params: typeParams(turbine) };
  });

  // 2. Iterate between flow and net head (flow depends on head, head loss depends on flow)
  const area = (Math.PI * pen.diameter ** 2) / 4;
  const eps = material.roughness_mm / 1000;
  const K = pen.minorLossK ?? 1.0;
  let Hn = Hg;
  let Qtot = 0, v = 0, Re = 0, fr = 0, hf = 0, scale = 1;
  for (let it = 0; it < 40; it++) {
    Qtot = 0;
    for (const gr of groups) {
      const h = Hn / gr.turbine.ratedHead_m;
      let opening = gr.cfg.mode === 'pump' ? 0 : Math.min(gr.cfg.opening ?? 1, 1.1);
      // Governor power limiter: never exceed the rated turbine power (like a real unit controller)
      gr.limited = false;
      if (gr.cfg.limitToRated !== false && opening > 0 && Hn > 0) {
        const pAt = (a) => rho * G * a * gr.Qr * Math.sqrt(h) * Hn * turbineEfficiency(gr.turbine, a, h) / 1e6;
        if (pAt(opening) > gr.turbine.ratedPower_MW) {
          let lo = 0, hi = opening;
          for (let b = 0; b < 30; b++) { const mid = (lo + hi) / 2; if (pAt(mid) > gr.turbine.ratedPower_MW) hi = mid; else lo = mid; }
          opening = lo; gr.limited = true;
        }
      }
      gr.opening = opening;
      gr.running = opening >= gr.params.qmin && Hn > 0 ? (gr.cfg.running ?? gr.cfg.count) : 0;
      gr.Qunit = gr.running ? opening * gr.Qr * Math.sqrt(Math.max(h, 0)) : 0;
      Qtot += gr.Qunit * gr.running;
    }
    // River or inflow limit (run-of-river): scale the openings down
    if (site.availableFlow != null && Qtot > site.availableFlow) {
      scale = site.availableFlow / Qtot;
      Qtot = 0;
      for (const gr of groups) {
        gr.opening *= scale;
        if (gr.opening < gr.params.qmin) { gr.running = 0; gr.Qunit = 0; }
        else gr.Qunit *= scale;
        Qtot += gr.Qunit * gr.running;
      }
    }
    const Qp = Qtot / pen.count;
    v = Qp / area;
    Re = (v * pen.diameter) / nu;
    fr = frictionFactor(Re, eps, pen.diameter);
    hf = (fr * pen.length / pen.diameter + K) * v * v / (2 * G);
    const HnNew = Math.max(0, Hg - hf);
    if (Math.abs(HnNew - Hn) < 1e-6) { Hn = HnNew; break; }
    Hn = 0.5 * Hn + 0.5 * HnNew;
  }
  if (scale < 1) flags.push({ level: 'info', key: 'flowLimitedByRiver', vars: { pct: Math.round(scale * 100) } });

  steps.push(step('totalFlow', Qtot, 'm³/s', 'Q = Σ nᵢ · Qᵢ', {}));
  steps.push(step('velocity', v, 'm/s', 'v = (Q / N_pen) / (π D² / 4)', { 'N_pen': [pen.count, ''], 'D': [pen.diameter, 'm'] }));
  steps.push(step('reynolds', Re, '', 'Re = v · D / ν', { 'ν': [nu, 'm²/s'] }));
  steps.push(step('friction', fr, '', 'λ = 0.25 / [log₁₀(ε/3.7D + 5.74/Re⁰·⁹)]²', { 'ε': [material.roughness_mm, 'mm'] }));
  steps.push(step('headLoss', hf, 'm', 'Δh = (λ L / D + ΣK) · v² / 2g', { 'L': [pen.length, 'm'], 'ΣK': [K, ''] }));
  steps.push(step('netHead', Hn, 'm', 'Hn = Hg − Δh', {}));
  const lossPct = Hg > 0 ? (hf / Hg) * 100 : 0;
  if (lossPct > 8) flags.push({ level: 'warn', key: 'highHeadLoss', vars: { pct: lossPct.toFixed(1) } });
  else if (Hg > 0 && Qtot > 0 && lossPct < 3) flags.push({ level: 'pro', key: 'lowHeadLoss', vars: { pct: lossPct.toFixed(1) } });
  if (v > 8) flags.push({ level: 'warn', key: 'highVelocity', vars: { v: v.toFixed(1) } });

  // 3. Each group: turbine -> generator -> transformer
  let Phyd = 0, Pshaft = 0, Pgen = 0, Ptr = 0;
  const groupResults = groups.map((gr, idx) => {
    const { turbine, generator, transformer, params } = gr;
    const gs = [];
    const gflags = [];
    const h = Hn / turbine.ratedHead_m;
    const [hmin, hmax] = turbine.headRange_m;
    if (Hn < hmin || Hn > hmax) gflags.push({ level: 'danger', key: 'headOutOfRange', vars: { H: Hn.toFixed(1), min: hmin, max: hmax } });
    if (gr.cfg.mode !== 'pump' && (gr.cfg.opening ?? 1) > 0 && gr.opening < params.qmin) gflags.push({ level: 'warn', key: 'belowMinFlow', vars: { min: Math.round(params.qmin * 100) } });
    if (gr.opening > 1.0001) gflags.push({ level: 'warn', key: 'overOpening', vars: {} });

    // Speed compatibility turbine <-> generator
    const nSync = synchronousSpeed(f, generator.poles);
    const genFreq = generator.frequency ?? f;
    if (genFreq !== f) gflags.push({ level: 'danger', key: 'frequencyMismatch', vars: { gen: genFreq, grid: f } });
    const nGenSide = turbine.ratedSpeed_rpm * (turbine.gearbox || 1);
    const nRatio = nSync / nGenSide;
    let speedFactor = 1;
    if (Math.abs(nRatio - 1) > 0.01) {
      speedFactor = Math.max(0, 1 - 1.5 * (nRatio - 1) ** 2);
      gflags.push({ level: 'danger', key: 'speedMismatch', vars: { nt: nGenSide.toFixed(1), ng: nSync.toFixed(1) } });
    }

    const gearEff = turbine.gearbox ? 0.97 : 1;
    const etaT = turbineEfficiency(turbine, gr.opening, h) * speedFactor * gearEff;
    if (gr.limited) gflags.push({ level: 'info', key: 'powerLimited', vars: { a: Math.round(gr.opening * 100) } });
    gs.push(step('unitFlow', gr.Qunit, 'm³/s', 'Qᵢ = a · Q_r · √(Hn / H_r)', { 'a': [gr.opening, ''], 'Q_r': [gr.Qr, 'm³/s'], 'H_r': [turbine.ratedHead_m, 'm'] }));
    gs.push(step('turbineEfficiency', etaT * 100, '%', 'η_t = η_max · f(a) · g(Hn/H_r)', { 'η_max': [turbine.peakEfficiency * 100, '%'], 'a_opt': [params.qbep, ''] }));
    const phydU = (rho * G * gr.Qunit * Hn) / 1e6;
    const pshaftU = phydU * etaT;
    gs.push(step('hydraulicPower', phydU, 'MW', 'P_hyd = ρ · g · Qᵢ · Hn', { 'ρ': [rho, 'kg/m³'], 'g': [G, 'm/s²'] }));
    gs.push(step('shaftPower', pshaftU, 'MW', 'P_shaft = η_t · P_hyd', {}));
    if (pshaftU > turbine.ratedPower_MW * 1.1) gflags.push({ level: 'warn', key: 'turbineOverload', vars: { p: pshaftU.toFixed(1), r: turbine.ratedPower_MW } });

    // Generator: fixed losses (iron, friction, excitation) + variable copper losses ∝ load²
    const pGenRated = generator.ratedMVA * generator.powerFactor;
    const lossRated = pGenRated * (1 / generator.efficiency - 1);
    let pElU = pshaftU;
    let genLoad = 0;
    if (pshaftU > 0) {
      const x = pshaftU / pGenRated;
      const losses = 0.35 * lossRated + 0.65 * lossRated * x * x;
      pElU = Math.max(0, pshaftU - losses);
      genLoad = pElU / pGenRated;
    }
    if (pElU > pGenRated) {
      gflags.push({ level: 'danger', key: 'generatorOverload', vars: { p: pElU.toFixed(1), r: pGenRated.toFixed(1) } });
      pElU = pGenRated; genLoad = 1;
    }
    const etaG = pshaftU > 0 ? pElU / pshaftU : 0;
    gs.push(step('syncSpeed', nSync, 'tr/min', 'n = 120 · f / p', { 'f': [f, 'Hz'], 'p': [generator.poles, ''] }));
    gs.push(step('generatorOutput', pElU, 'MW', 'P_el = P_shaft − (P_fix + P_var · x²)', { 'x': [genLoad, ''], 'η_g': [etaG * 100, '%'] }));

    // Transformer: no-load losses P0 + load losses Pk · K²
    if (Math.abs(transformer.lv_kV - generator.voltage_kV) / generator.voltage_kV > 0.05) {
      gflags.push({ level: 'danger', key: 'voltageMismatch', vars: { g: generator.voltage_kV, t: transformer.lv_kV } });
    }
    const Sload = pElU / generator.powerFactor;
    const Kload = Sload / transformer.ratedMVA;
    const p0 = (transformer.noLoadLoss_pct / 100) * transformer.ratedMVA;
    const pk = (transformer.loadLoss_pct / 100) * transformer.ratedMVA;
    const trLoss = gr.running ? p0 + pk * Kload * Kload : 0;
    const pTrU = Math.max(0, pElU - trLoss);
    if (Kload > 1.0) gflags.push({ level: Kload > 1.2 ? 'danger' : 'warn', key: 'transformerOverload', vars: { k: Math.round(Kload * 100) } });
    const theta = (config.ambientTemp ?? 20) + 52 * ((1 + 6 * Kload * Kload) / 7) ** 0.8 + 26 * Kload ** 1.3;
    const aging = 2 ** ((theta - 98) / 6);
    gs.push(step('transformerOutput', pTrU, 'MW', 'P_out = P_el − (P₀ + P_k · K²)', { 'K': [Kload, ''], 'P₀': [p0, 'MW'], 'P_k': [pk, 'MW'] }));
    gs.push(step('hotSpot', theta, '°C', 'θ_h = θ_a + Δθ_o·[(1+R K²)/(1+R)]^x + H·g_r·K^y', { 'θ_a': [config.ambientTemp ?? 20, '°C'] }));
    gs.push(step('agingRate', aging, '', 'V = 2^((θ_h − 98) / 6)', {}));
    if (aging > 2) gflags.push({ level: 'warn', key: 'fastAging', vars: { v: aging.toFixed(1) } });

    // Specific speed, cavitation, runaway
    const ns = specificSpeed(turbine);
    gs.push(step('specificSpeed', ns, '', 'n_s = n · √P / H^1.25', { 'n': [turbine.ratedSpeed_rpm, 'tr/min'] }));
    const sigC = criticalSigma(turbine);
    let cavMargin = null;
    if (sigC != null && Hn > 0) {
      const Hs = turbine.settingHeight_m ?? 0;
      const sigP = (atmosphericHead(site.tailwaterLevel, config.waterTemp ?? 12) - vapourHead(config.waterTemp ?? 12) - Hs) / Hn;
      cavMargin = sigP - sigC;
      gs.push(step('thoma', sigP, '', 'σ = (H_atm − H_v − H_s) / Hn', { 'H_s': [Hs, 'm'], 'σ_c': [sigC, ''] }));
      if (gr.running && sigP < sigC) gflags.push({ level: 'danger', key: 'cavitation', vars: { s: sigP.toFixed(3), c: sigC.toFixed(3) } });
    }
    const nRun = turbine.ratedSpeed_rpm * (params.runaway) * Math.sqrt(Math.max(h, 0));
    gs.push(step('runaway', nRun, 'tr/min', 'n_r ≈ k_r · n · √(Hn / H_r)', { 'k_r': [params.runaway, ''] }));

    const n = gr.running;
    Phyd += phydU * n; Pshaft += pshaftU * n; Pgen += pElU * n; Ptr += pTrU * n;
    return {
      index: idx, turbine, generator, transformer, count: gr.cfg.count, running: n,
      opening: gr.opening, Qr: gr.Qr, Qunit: gr.Qunit, etaT, etaG,
      shaft: pshaftU, electric: pElU, output: pTrU, genLoad, trLoad: Kload,
      hotSpot: theta, aging, ns, cavMargin, runaway: nRun, steps: gs, flags: gflags,
    };
  });

  // 4. Line losses: I = P / (√3 · U · cosφ), P_loss = 3 · R · I²
  const line = config.line || { length_km: 0, resistance_ohm_per_km: 0.03 };
  const U = (groupResults[0]?.transformer.hv_kV ?? 225) * 1e3;
  // Number of parallel circuits: given, or enough so that each circuit carries a typical load for its voltage
  const circuitMW = U >= 380e3 ? 1500 : U >= 200e3 ? 400 : U >= 60e3 ? 80 : 12;
  const capTotal = groups.reduce((s, g) => s + g.turbine.ratedPower_MW * g.cfg.count, 0);
  const circuits = line.circuits ?? Math.max(1, Math.ceil(capTotal / circuitMW));
  const I = (Ptr * 1e6) / (Math.sqrt(3) * U * 0.9) / circuits;
  const lineLoss = (circuits * 3 * line.resistance_ohm_per_km * line.length_km * I * I) / 1e6;
  const Pdel = Math.max(0, Ptr - lineLoss);
  steps.push(step('lineLoss', lineLoss, 'MW', 'P_loss = N · 3 · R · L · I²,  I = P / (√3 · U · cosφ · N)', { 'U': [U / 1e3, 'kV'], 'L': [line.length_km, 'km'], 'N': [circuits, ''], 'I': [I, 'A'] }));
  steps.push(step('delivered', Pdel, 'MW', 'P_grid = Σ P_out − P_loss', {}));
  const Pavail = (rho * G * Qtot * Hg) / 1e6;
  const etaGlobal = Pavail > 0 ? Pdel / Pavail : 0;
  steps.push(step('globalEfficiency', etaGlobal * 100, '%', 'η = P_grid / (ρ · g · Q · Hg)', {}));

  // 5. Water hammer when the guide vanes / valves close
  const a = material.waveSpeed_ms;
  const Tc = pen.closureTime_s ?? 10;
  const Tcrit = (2 * pen.length) / a;
  const dH = Tc <= Tcrit ? (a * v) / G : (2 * pen.length * v) / (G * Tc);
  const maxHead = Hg + dH;
  const designHead = pen.designHead_m ?? Hg * 1.5;
  steps.push(step('waterHammer', dH, 'm', Tc <= Tcrit ? 'ΔH = a · v / g  (Joukowsky)' : 'ΔH = 2 L v / (g · T_c)  (Michaud)', { 'a': [a, 'm/s'], 'T_c': [Tc, 's'], 'T_crit=2L/a': [Tcrit, 's'] }));
  if (maxHead > designHead) flags.push({ level: 'danger', key: 'waterHammer', vars: { h: maxHead.toFixed(0), d: designHead.toFixed(0) } });

  const capacity = groupResults.reduce((s, g) => s + g.turbine.ratedPower_MW * g.count, 0);
  return {
    rho, Hg, Hn, headLoss: hf, Q: Qtot, velocity: v, Phyd, Pshaft, Pgen, Ptr, lineLoss,
    delivered: Pdel, etaGlobal, capacity, waterHammer: dH, maxHead, designHead,
    groups: groupResults, steps, flags,
  };
}
