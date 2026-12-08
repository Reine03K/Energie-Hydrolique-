// Hydraulic turbine models: efficiency hill-curve approximation, specific speed,
// cavitation (Thoma), runaway speed. Parameters per turbine family are "typical"
// shapes taken from the literature (see docs/CALCULS.md, section 4).

/**
 * Shape parameters by turbine family.
 * qbep : opening (Q / Q_rated at the current head) where efficiency is best
 * kLow / kHigh : curvature of the efficiency curve below / above the best point
 * kh   : curvature of the head-deviation penalty
 * qmin : minimum stable opening (below it the unit is stopped: vibration, rough running)
 * cav  : which Thoma correlation applies (null = impulse turbine, no draft tube cavitation)
 */
export const TYPE_PARAMS = {
  francis:      { qbep: 0.85, kLow: 1.2, kHigh: 1.5, kh: 0.6, qmin: 0.35, cav: 'francis', runaway: 1.8 },
  pumpTurbine:  { qbep: 0.85, kLow: 1.4, kHigh: 1.6, kh: 0.7, qmin: 0.45, cav: 'francis', runaway: 1.6 },
  kaplan:       { qbep: 0.75, kLow: 0.35, kHigh: 0.8, kh: 0.4, qmin: 0.2, cav: 'kaplan', runaway: 2.8 },
  bulb:         { qbep: 0.8, kLow: 0.4, kHigh: 0.9, kh: 0.35, qmin: 0.25, cav: 'kaplan', runaway: 2.8 },
  propeller:    { qbep: 0.95, kLow: 2.5, kHigh: 2.5, kh: 0.8, qmin: 0.7, cav: 'kaplan', runaway: 2.4 },
  deriaz:       { qbep: 0.8, kLow: 0.5, kHigh: 1.0, kh: 0.4, qmin: 0.25, cav: 'francis', runaway: 2.2 },
  pelton:       { qbep: 0.7, kLow: 0.25, kHigh: 0.6, kh: 0.8, qmin: 0.1, cav: null, runaway: 1.85 },
  turgo:        { qbep: 0.75, kLow: 0.4, kHigh: 0.8, kh: 0.8, qmin: 0.2, cav: null, runaway: 1.9 },
  crossflow:    { qbep: 0.7, kLow: 0.3, kHigh: 0.6, kh: 0.6, qmin: 0.15, cav: null, runaway: 1.8 },
  screw:        { qbep: 0.8, kLow: 0.25, kHigh: 0.5, kh: 0.3, qmin: 0.15, cav: null, runaway: 1.3 },
};

export function typeParams(turbine) {
  return { ...TYPE_PARAMS[turbine.type], ...(turbine.curve || {}) };
}

/** Rated flow (m³/s) derived from rated power, head and peak efficiency: Q = P / (ρ g H η). */
export function ratedFlow(turbine, rho, g) {
  return (turbine.ratedPower_MW * 1e6) / (rho * g * turbine.ratedHead_m * turbine.peakEfficiency);
}

/**
 * Turbine efficiency (0..1).
 * opening = Q / Q_rated(H): 1 means full rated flow at the current head.
 * h = H_net / H_rated.
 * η = η_peak · f(opening) · g(h), each factor a parabola around the best point.
 */
export function turbineEfficiency(turbine, opening, h) {
  const p = typeParams(turbine);
  if (opening < p.qmin) return 0;
  const d = opening - p.qbep;
  const fq = 1 - (d < 0 ? p.kLow : p.kHigh) * d * d;
  const gh = 1 - p.kh * (h - 1) ** 2;
  return Math.max(0, turbine.peakEfficiency * fq * gh);
}

/** Metric specific speed n_s = n·√P / H^1.25 (n rpm, P kW, H m). For Pelton/Turgo, P is per jet. */
export function specificSpeed(turbine) {
  const jets = turbine.jets || 1;
  const pkW = (turbine.ratedPower_MW * 1000) / jets;
  return (turbine.ratedSpeed_rpm * Math.sqrt(pkW)) / turbine.ratedHead_m ** 1.25;
}

/** Critical Thoma number from specific speed (correlations from the ESHA small hydro guide). */
export function criticalSigma(turbine) {
  const p = typeParams(turbine);
  const ns = specificSpeed(turbine);
  if (p.cav === 'francis') return 7.54e-5 * ns ** 1.41;
  if (p.cav === 'kaplan') return 6.4e-5 * ns ** 1.46;
  return null;
}

/** Synchronous speed n = 120 f / poles (rpm). */
export function synchronousSpeed(frequency, poles) {
  return (120 * frequency) / poles;
}

/** Number of poles that gives the synchronous speed closest to the turbine speed. */
export function polesForSpeed(frequency, speed) {
  const pairs = Math.max(1, Math.round((60 * frequency) / speed));
  return pairs * 2;
}

/**
 * A turbine re-dimensioned by the user, derived from a base machine with the affinity laws
 * of geometrically similar runners (IEC 60193): Q ∝ D²·√H, P ∝ D²·H^1.5, n ∝ √H / D.
 * design: { D, H, jets, hs, poles } — any field left out keeps the base value.
 * The speed is rounded to a synchronous speed (n = 120 f / p) unless the machine has a gearbox.
 */
export function designTurbine(base, design, frequency = 50) {
  if (!design) return base;
  const D0 = base.runnerDiameter_m, H0 = base.ratedHead_m;
  const D = design.D ?? D0, H = design.H ?? H0;
  const jets = base.jets ? (design.jets ?? base.jets) : undefined;
  const k = (D / D0) ** 2 * (H / H0) ** 1.5 * (base.jets ? jets / base.jets : 1);
  const nIdeal = base.ratedSpeed_rpm * (D0 / D) * Math.sqrt(H / H0);
  let n = nIdeal, poles;
  if (!base.gearbox) {
    poles = design.poles ?? polesForSpeed(frequency, nIdeal);
    n = synchronousSpeed(frequency, poles);
  }
  return {
    ...base,
    custom: true,
    runnerDiameter_m: D,
    ratedHead_m: H,
    headRange_m: [base.headRange_m[0] * (H / H0), base.headRange_m[1] * (H / H0)],
    ratedPower_MW: base.ratedPower_MW * k,
    ratedSpeed_rpm: n,
    idealSpeed_rpm: nIdeal,
    designPoles: poles,
    jets,
    settingHeight_m: design.hs ?? base.settingHeight_m,
  };
}
