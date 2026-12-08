// Simulation over time (hour by hour): reservoir mass balance, operating strategy,
// pumping for pumped-storage plants, tides for tidal plants, energy and revenue.

import { G } from './physics.js';
import { computePlant } from './plant.js';
import { typeParams } from './turbine.js';

const PEAK_HOURS = new Set([7, 8, 9, 10, 17, 18, 19, 20]);
const PUMP_HOURS = new Set([0, 1, 2, 3, 4, 5]);

/** Inflow (m³/s) at hour t: mean with a seasonal and a daily variation (melt-water, rain...). */
export function inflowAt(t, inflow) {
  const day = t / 24;
  const seasonal = 1 + (inflow.seasonal ?? 0) * Math.sin((2 * Math.PI * (day + (inflow.phaseDays ?? 0))) / 365);
  const daily = 1 + (inflow.daily ?? 0) * Math.sin((2 * Math.PI * (t % 24 - 9)) / 24);
  return Math.max(0, inflow.mean * seasonal * daily);
}

/** Sea level for tidal plants (semi-diurnal tide, period 12.42 h). */
export function seaLevelAt(t, tide) {
  return tide.mean + tide.amplitude * Math.cos((2 * Math.PI * t) / 12.42);
}

export function simulate(config, catalog, opts) {
  const days = opts.days ?? 7;
  const dt = 3600; // one hour, in seconds
  const site = config.site;
  const A = site.reservoirArea_km2 * 1e6; // m²
  const strategy = opts.strategy ?? 'baseload';
  const prices = opts.prices ?? { peak: 120, offpeak: 50 };
  let level = opts.startLevel ?? site.upperLevel;
  const out = { t: [], level: [], power: [], flow: [], inflow: [], spill: [], price: [], pump: [], sea: [] };
  let vTurb = 0, vPump = 0;
  let energy = 0, pumpEnergy = 0, spilled = 0, revenue = 0, cost = 0, effSum = 0, effN = 0;
  const groupStats = config.groups.map(() => ({ hours: 0, starts: 0, wasRunning: false, openingSum: 0, cavHours: 0 }));
  const flagsSeen = new Map();

  for (let k = 0; k < days * 24; k++) {
    const hour = k % 24;
    const isPeak = PEAK_HOURS.has(hour);
    const price = isPeak ? prices.peak : prices.offpeak;
    const Qin = strategy === 'tidal' ? 0 : inflowAt(k, opts.inflow ?? { mean: 0 });
    let tail = site.tailwaterLevel;
    let sea = null;
    if (strategy === 'tidal') { sea = seaLevelAt(k, opts.tide); tail = sea; }

    // Decide openings for this hour
    const groups = config.groups.map((g) => ({ ...g }));
    let availableFlow = null;
    let pumping = false;
    const turbineGroups = groups.filter((g) => g.mode !== 'pump');
    if (strategy === 'baseload') {
      // keep configured openings
    } else if (strategy === 'peak') {
      // Peak hours: full configured opening. Off-peak: store just enough water to be full
      // again at the next peak, and turbine the rest of the inflow instead of spilling it.
      if (!isPeak) {
        const nextPeak = hour < 7 ? 7 - hour : hour < 17 ? 17 - hour : 24 - hour + 7;
        const refill = ((site.levelMax - level) * A) / (nextPeak * dt);
        availableFlow = Math.max(0, Qin - refill);
      }
    } else if (strategy === 'runOfRiver') {
      availableFlow = Qin;
    } else if (strategy === 'pumpedStorage') {
      if (PUMP_HOURS.has(hour) && level < site.levelMax - 0.05) {
        pumping = true;
        for (const g of groups) g.opening = 0;
      } else if (!isPeak) {
        for (const g of groups) g.opening = 0;
      }
    } else if (strategy === 'tidal') {
      const head = level - sea;
      const prev = out.power.length ? out.power[out.power.length - 1] > 0 : false;
      const generate = head >= (opts.tide.startHead ?? 3) || (prev && head >= (opts.tide.stopHead ?? 1));
      if (!generate) for (const g of groups) g.opening = 0;
    }
    if (level <= site.levelMin + 0.01 && strategy !== 'tidal') for (const g of groups) g.opening = 0;

    const cfg = { ...config, groups, site: { ...site, upperLevel: level, tailwaterLevel: tail, availableFlow } };
    const r = computePlant(cfg, catalog);
    let Qturb = r.Q;
    let P = r.delivered;

    // Pumping: reversible units absorb power to lift water back up
    let Qpump = 0, Ppump = 0;
    if (pumping) {
      const Hg = Math.max(1, level - tail);
      for (const gr of r.groups) {
        if (gr.turbine.type !== 'pumpTurbine') continue;
        const pumpEff = gr.turbine.peakEfficiency - 0.015;
        const Pin = gr.turbine.pumpPower_MW ?? gr.turbine.ratedPower_MW * 1.05;
        const Hpump = Hg * 1.03; // pumping must also overcome head losses
        Qpump += (gr.count * Pin * 1e6 * pumpEff) / (r.rho * G * Hpump);
        Ppump += gr.count * Pin;
      }
    }

    // Tidal: sluices fill the basin when the sea is higher
    let Qsluice = 0;
    if (strategy === 'tidal' && sea > level) {
      Qsluice = (opts.tide.sluiceCoeff ?? 6000) * Math.sqrt(sea - level);
      const maxFill = ((sea - level) * A) / dt;
      Qsluice = Math.min(Qsluice, maxFill);
    }

    // Mass balance of the reservoir: dV = (Q_in + Q_pump + Q_sluice − Q_turb) · dt
    let dV = (Qin + Qpump + Qsluice - Qturb) * dt;
    let newLevel = level + dV / A;
    let Qspill = 0;
    if (newLevel > site.levelMax) {
      Qspill = ((newLevel - site.levelMax) * A) / dt;
      newLevel = site.levelMax;
    }
    if (newLevel < site.levelMin) {
      // not enough water: reduce turbine flow for this hour
      const deficit = ((site.levelMin - newLevel) * A) / dt;
      const ratio = Qturb > 0 ? Math.max(0, (Qturb - deficit) / Qturb) : 0;
      Qturb *= ratio; P *= ratio;
      newLevel = site.levelMin;
    }

    // Statistics
    r.groups.forEach((gr, i) => {
      const st = groupStats[i];
      const running = gr.running > 0 && P > 0;
      if (running) {
        st.hours += 1; st.openingSum += gr.opening;
        if (gr.cavMargin != null && gr.cavMargin < 0) st.cavHours += 1;
        if (!st.wasRunning) st.starts += 1;
      }
      if (pumping && gr.turbine.type === 'pumpTurbine') {
        if (!st.wasRunning) st.starts += 1;
        st.hours += 1;
        st.openingSum += typeParams(gr.turbine).qbep; // pumping runs at the design point
        st.wasRunning = true;
      } else st.wasRunning = running;
      for (const fl of gr.flags) if (running) flagsSeen.set(fl.key + i, { ...fl, group: i });
    });
    for (const fl of r.flags) if (P > 0) flagsSeen.set(fl.key, fl);
    if (P > 0) { effSum += r.etaGlobal; effN += 1; }

    vTurb += Qturb * dt; vPump += Qpump * dt;
    energy += P; pumpEnergy += Ppump; spilled += Qspill * dt;
    revenue += P * price; cost += Ppump * price;
    out.t.push(k); out.level.push(level); out.power.push(P - Ppump); out.flow.push(Qturb);
    out.inflow.push(Qin); out.spill.push(Qspill); out.price.push(price); out.pump.push(Ppump);
    out.sea.push(sea);
    level = newLevel;
  }

  const hours = days * 24;
  const capacity = config.groups.reduce((s, g) => s + catalog.turbines.find((t) => t.id === g.turbineId).ratedPower_MW * g.count, 0);
  return {
    series: out,
    totals: {
      hours, energy_MWh: energy, pumpEnergy_MWh: pumpEnergy, net_MWh: energy - pumpEnergy,
      spilled_hm3: spilled / 1e6, capacityFactor: capacity > 0 ? energy / (capacity * hours) : 0,
      revenue, cost, margin: revenue - cost, avgEfficiency: effN ? effSum / effN : 0,
      // round-trip efficiency = energy produced per m³ / energy used to pump one m³
      cycleEfficiency: pumpEnergy > 0 && vTurb > 0 ? (energy / vTurb) / (pumpEnergy / vPump) : null,
      finalLevel: level, capacity,
    },
    groupStats: groupStats.map((s) => ({ ...s, avgOpening: s.hours ? s.openingSum / s.hours : 0 })),
    flags: [...flagsSeen.values()],
  };
}
