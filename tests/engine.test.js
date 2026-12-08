import test from 'node:test';
import assert from 'node:assert/strict';
import { waterDensity, vapourHead, atmosphericHead, G } from '../src/engine/physics.js';
import { frictionFactor, computePlant } from '../src/engine/plant.js';
import { turbineEfficiency, specificSpeed, synchronousSpeed, ratedFlow } from '../src/engine/turbine.js';
import { simulate } from '../src/engine/timesim.js';
import { compareTurbines } from '../src/engine/compare.js';
import { CATALOG } from '../src/data/catalog.js';
import { PRESETS } from '../src/data/presets.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≉ ${b} (±${tol})`);
const preset = (id) => structuredClone(PRESETS.find((p) => p.id === id));

test('water and air properties', () => {
  near(waterDensity(4), 1000, 0.1, 'density at 4 °C');
  near(waterDensity(20), 998.2, 0.2, 'density at 20 °C');
  near(vapourHead(20), 0.24, 0.01, 'vapour head at 20 °C');
  near(atmosphericHead(0, 4), 10.33, 0.02, 'atmosphere at sea level');
});

test('Swamee-Jain matches the Moody chart', () => {
  near(frictionFactor(1e5, 0.0001, 1), 0.0185, 0.0005);
  near(frictionFactor(1000, 0, 1), 0.064, 1e-9, 'laminar 64/Re');
});

test('turbine basics', () => {
  const t = CATALOG.turbines.find((x) => x.id === 'francis-genissiat');
  // At the best point and rated head, efficiency equals the peak efficiency
  near(turbineEfficiency(t, 0.85, 1), t.peakEfficiency, 1e-9);
  assert.equal(turbineEfficiency(t, 0.2, 1), 0, 'below minimum opening the unit stops');
  near(synchronousSpeed(50, 40), 150, 1e-9);
  near(specificSpeed(t), 219, 2);
  // Q = P / (ρ g H η)
  near(ratedFlow(t, 1000, G), 70e6 / (1000 * G * 64 * 0.92), 1e-6);
});

test('plant power follows P = ρ g Q H η along the chain', () => {
  const r = computePlant(preset('genissiat').config, CATALOG);
  const gr = r.groups[0];
  near(gr.shaft, (r.rho * G * gr.Qunit * r.Hn * gr.etaT) / 1e6, 1e-6);
  assert.ok(r.delivered < r.Pgen && r.Pgen < r.Pshaft && r.Pshaft < r.Phyd, 'losses at each stage');
  near(r.Hn, r.Hg - r.headLoss, 1e-6, 'net head');
});

test('governor never lets a turbine exceed its rated power', () => {
  const p = preset('three-gorges');
  p.config.site.upperLevel = 175;
  const r = computePlant(p.config, CATALOG);
  assert.ok(r.groups[0].shaft <= 700 + 1e-6);
  assert.ok(r.groups[0].flags.some((f) => f.key === 'powerLimited'));
});

test('incompatible equipment is detected', () => {
  const p = preset('genissiat');
  p.config.groups[0].generatorId = 'gen-250-14p'; // 428.6 rpm on a 150 rpm turbine
  const r = computePlant(p.config, CATALOG);
  const keys = r.groups[0].flags.map((f) => f.key);
  assert.ok(keys.includes('speedMismatch'));
  const p2 = preset('genissiat');
  p2.config.groups[0].generatorId = 'gen-itaipu-60';
  assert.ok(computePlant(p2.config, CATALOG).groups[0].flags.some((f) => f.key === 'frequencyMismatch'));
});

test('a turbine outside its head range is flagged', () => {
  const p = preset('genissiat');
  p.config.groups[0].turbineId = 'pelton-bieudron';
  const r = computePlant(p.config, CATALOG);
  assert.ok(r.groups[0].flags.some((f) => f.key === 'headOutOfRange'));
});

test('reservoir mass balance is conserved over time', () => {
  const p = preset('serre-poncon');
  const s = simulate(p.config, CATALOG, { ...p.sim, days: 3 });
  const A = p.config.site.reservoirArea_km2 * 1e6;
  const vin = s.series.inflow.reduce((a, b) => a + b, 0) * 3600;
  const vout = (s.series.flow.reduce((a, b) => a + b, 0) + s.series.spill.reduce((a, b) => a + b, 0)) * 3600;
  near((s.totals.finalLevel - p.config.site.upperLevel) * A, vin - vout, 1, 'ΔV = Vin − Vout');
});

test('pumped storage consumes more energy than it gives back', () => {
  const p = preset('montezic');
  p.sim.inflow.mean = 0;
  const s = simulate(p.config, CATALOG, { ...p.sim, days: 14 });
  assert.ok(s.totals.pumpEnergy_MWh > 0);
  assert.ok(s.totals.cycleEfficiency > 0.6 && s.totals.cycleEfficiency < 0.9, `cycle ${s.totals.cycleEfficiency}`);
});

test('every preset runs and gives a plausible output', () => {
  for (const p of PRESETS) {
    const r = computePlant(p.config, CATALOG);
    assert.ok(r.delivered > 0 && r.delivered <= r.capacity, p.id);
    assert.ok(r.etaGlobal > 0.6 && r.etaGlobal < 0.95, `${p.id} η=${r.etaGlobal}`);
  }
});

test('compare tries every turbine of the catalog', () => {
  const res = compareTurbines(preset('genissiat').config, CATALOG, 0);
  assert.equal(res.length, CATALOG.turbines.length);
  assert.ok(res[0].ok);
});

test('designTurbine follows the affinity laws and snaps to a synchronous speed', async () => {
  const { designTurbine } = await import('../src/engine/turbine.js');
  const base = CATALOG.turbines.find((x) => x.id === 'francis-serre-poncon');
  assert.equal(designTurbine(base, null), base);
  const big = designTurbine(base, { D: base.runnerDiameter_m * 1.2 }, 50);
  assert.ok(Math.abs(big.ratedPower_MW / base.ratedPower_MW - 1.44) < 1e-9);
  // n = 120 f / p with an even number of poles
  assert.equal(big.designPoles % 2, 0);
  assert.ok(Math.abs(big.ratedSpeed_rpm - 6000 / big.designPoles) < 1e-9);
  assert.ok(big.ratedSpeed_rpm < base.ratedSpeed_rpm);
  const higher = designTurbine(base, { H: base.ratedHead_m * 4 }, 50);
  assert.ok(Math.abs(higher.ratedPower_MW / base.ratedPower_MW - 8) < 1e-9);
});
