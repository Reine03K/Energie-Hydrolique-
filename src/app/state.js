// Application state and the calculation cycle. Views subscribe to changes.
import { CATALOG } from '../data/catalog.js';
import { PRESETS } from '../data/presets.js';
import { computePlant } from '../engine/plant.js';
import { simulate } from '../engine/timesim.js';
import { maintenancePlan } from '../engine/maintenance.js';

export const state = {
  presetId: 'serre-poncon', plantType: null, config: null, sim: null,
  result: null, simResult: null, maint: null,
  timeIndex: null, // null = steady operating point; otherwise an hour of the simulation
  flowsOn: true, pinsOn: true,
};

const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };

let queued = false;
/** Recompute everything on the next frame (several edits in a row cost one calculation). */
export function recompute() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    state.result = computePlant(state.config, CATALOG);
    state.simResult = simulate(state.config, CATALOG, state.sim);
    state.maint = maintenancePlan(state.simResult, state.result, state.config);
    if (state.timeIndex != null) state.timeIndex = Math.min(state.timeIndex, state.simResult.series.t.length - 1);
    for (const f of subs) f('result');
  });
}

export function computeNow() {
  state.result = computePlant(state.config, CATALOG);
  state.simResult = simulate(state.config, CATALOG, state.sim);
  state.maint = maintenancePlan(state.simResult, state.result, state.config);
}

export function loadPreset(id) {
  const p = PRESETS.find((x) => x.id === id) || PRESETS[0];
  state.presetId = p.id;
  state.plantType = p.plantType;
  state.config = structuredClone(p.config);
  state.sim = structuredClone(p.sim);
  state.timeIndex = null;
  computeNow();
  for (const f of subs) f('preset');
}

/** Notify a time change (simulation cursor) without recomputing. */
export function setTime(k) {
  state.timeIndex = k;
  for (const f of subs) f('time');
}

/** Live operating values: steady point, or the simulated hour under the cursor. */
export function liveValues() {
  const r = state.result, s = state.config.site;
  const span = Math.max(0.01, s.levelMax - s.levelMin);
  if (state.timeIndex == null) {
    return {
      level: s.upperLevel, power: r.delivered, flow: r.Q, spill: 0, pump: 0,
      levelFrac: (s.upperLevel - s.levelMin) / span,
      powerFrac: r.capacity > 0 ? r.delivered / r.capacity : 0,
      flowFrac: Math.min(1, r.velocity / 6), running: r.delivered > 0 ? 1 : 0,
    };
  }
  const sr = state.simResult.series, k = state.timeIndex;
  const cap = r.capacity || 1;
  const qMax = Math.max(1, ...sr.flow);
  return {
    level: sr.level[k], power: sr.power[k], flow: sr.flow[k], spill: sr.spill[k], pump: sr.pump[k],
    levelFrac: (sr.level[k] - s.levelMin) / span,
    powerFrac: (sr.power[k] - sr.pump[k]) / cap,
    flowFrac: sr.flow[k] / qMax,
    running: sr.power[k] > 0.001 || sr.pump[k] > 0 ? 1 : 0,
    spillFrac: Math.min(1, sr.spill[k] / Math.max(1, qMax * 0.3)),
  };
}

export { CATALOG, PRESETS };
