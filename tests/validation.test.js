// Validation against real plants: the simulated annual production must be in the same
// range as the published figure. Tolerance is wide (±35 %) because the presets use
// simplified inflows and operating rules, but a wrong formula would miss by far more.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../src/engine/timesim.js';
import { CATALOG } from '../src/data/catalog.js';
import { PRESETS } from '../src/data/presets.js';

const REFERENCES = [
  // id, published annual production (GWh), source
  ['serre-poncon', 700, 'EnergyNews, France\'s greatest dams (700 GWh/an)'],
  ['genissiat', 1700, 'EnergyNews, France\'s greatest dams (1,7 TWh/an)'],
  ['rance', 500, 'IJCLab, Hydraulique et STEP (500 GWh/an)'],
  ['three-gorges', 100000, 'Wikipedia, Three Gorges Dam (≈ 85 à 112 TWh/an selon les années)'],
  ['itaipu', 90000, 'Wikipedia, Itaipu Dam (≈ 75 à 103 TWh/an selon les années)'],
];

for (const [id, gwh, source] of REFERENCES) {
  test(`annual energy of ${id} ≈ ${gwh} GWh (${source})`, () => {
    const p = structuredClone(PRESETS.find((x) => x.id === id));
    const s = simulate(p.config, CATALOG, { ...p.sim, days: 365 });
    const sim = s.totals.energy_MWh / 1000;
    const err = (sim - gwh) / gwh;
    assert.ok(Math.abs(err) <= 0.35, `${id}: simulated ${sim.toFixed(0)} GWh vs ${gwh} GWh (${(err * 100).toFixed(0)} %)`);
  });
}
