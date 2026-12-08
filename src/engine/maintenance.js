// Maintenance planning from operating conditions.
// Idea: each running hour "costs" more than one hour of wear when the unit runs
// far from its best efficiency point, cavitates, or starts/stops often.
// Equivalent operating hours (EOH) = hours · stress + starts · hours_per_start.

import { typeParams } from './turbine.js';

/** Stress factor of a unit for one hour of operation. */
export function stressFactor(turbine, opening, cavitating, overloaded) {
  const p = typeParams(turbine);
  let s = 1 + 2 * Math.abs(opening - p.qbep);
  if (cavitating) s += 1.5;
  if (overloaded) s += 0.5;
  if (turbine.sediment) s += turbine.sediment; // abrasive water (Himalaya, Alps melt-water)
  return s;
}

/**
 * Projects, per group, how many years until each maintenance task, given the
 * operating pattern observed in the time simulation (scaled to one year).
 */
export function maintenancePlan(simResult, plantResult, config) {
  const yearFactor = 8760 / simResult.totals.hours;
  return simResult.groupStats.map((st, i) => {
    const gr = plantResult.groups[i];
    const t = gr.turbine;
    const m = t.maintenance;
    const hoursYear = st.hours * yearFactor;
    const startsYear = st.starts * yearFactor;
    const cavFraction = st.hours ? st.cavHours / st.hours : 0;
    const stress = stressFactor(t, st.avgOpening || gr.opening, cavFraction > 0.2, gr.genLoad > 1);
    const eohYear = hoursYear * stress + startsYear * (m.hoursPerStart ?? 10);
    const tasks = [
      { key: 'inspection', interval: m.inspection_h, unit: 'h' },
      { key: 'runnerRepair', interval: m.runnerRepair_h, unit: 'h' },
      { key: 'overhaul', interval: m.overhaul_h, unit: 'h' },
    ].filter((x) => x.interval).map((x) => ({ ...x, years: eohYear > 0 ? x.interval / eohYear : Infinity }));
    const g = gr.generator;
    const genLife = g.rewind_years ?? 35;
    // Transformer insulation: normal life 180 000 h at aging rate V = 1 (IEC 60076-7)
    const trLifeYears = 180000 / (8760 * Math.max(gr.aging * (hoursYear / 8760) + 0.25 * (1 - hoursYear / 8760), 0.05));
    return {
      group: i, hoursYear, startsYear, stress, eohYear, tasks,
      generatorRewindYears: genLife, transformerLifeYears: Math.min(trLifeYears, 80),
      cavFraction,
    };
  });
}
