// "What if?" tools: try every turbine of the catalog in a group and rank the results.

import { computePlant } from './plant.js';

export function compareTurbines(config, catalog, groupIndex = 0) {
  return catalog.turbines.map((t) => {
    const groups = config.groups.map((g, i) => (i === groupIndex
      ? { ...g, turbineId: t.id, generatorId: 'auto', transformerId: 'auto', mode: undefined }
      : g));
    const r = computePlant({ ...config, groups }, catalog);
    const gr = r.groups[groupIndex];
    const dangers = gr.flags.filter((f) => f.level === 'danger').map((f) => f.key);
    return {
      id: t.id, type: t.type, name: t.name, ratedPower: t.ratedPower_MW,
      groupOutput: gr.output * gr.running, efficiency: gr.etaT, delivered: r.delivered,
      dangers, ok: dangers.length === 0 && gr.running > 0,
    };
  }).sort((a, b) => (b.ok - a.ok) || (b.delivered - a.delivered));
}
