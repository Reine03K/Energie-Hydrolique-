// Ready-made plants. All values are approximations from public sources
// (see catalog SOURCES); the user can change every parameter afterwards.

const pen = (o) => ({ materialId: 'steel', minorLossK: 1.0, closureTime_s: 10, ...o });

export const PRESETS = [
  {
    id: 'grand-maison', plantType: 'pumpedStorage', country: 'FR', operator: 'EDF', sources: ['edfGrandMaison', 'wikiGrandMaison', 'edfStep'],
    config: {
      frequency: 50, waterTemp: 8, ambientTemp: 15,
      site: { upperLevel: 1695, tailwaterLevel: 770, levelMin: 1600, levelMax: 1698, reservoirArea_km2: 2.19 },
      penstock: pen({ length: 3000, diameter: 4.8, count: 3, closureTime_s: 20, designHead_m: 1250 }),
      groups: [
        { turbineId: 'pelton-grand-maison', count: 4, opening: 0.9, generatorId: 'auto', transformerId: 'auto' },
        { turbineId: 'pt-grand-maison', count: 8, opening: 0.9, generatorId: 'gen-170-10p', transformerId: 'tr-180' },
      ],
      line: { length_km: 20, resistance_ohm_per_km: 0.03 },
    },
    sim: { strategy: 'pumpedStorage', days: 7, inflow: { mean: 3, seasonal: 0.5 }, prices: { peak: 140, offpeak: 40 } },
  },
  {
    id: 'montezic', plantType: 'pumpedStorage', country: 'FR', operator: 'EDF', sources: ['wikiMontezic', 'edfStep'],
    config: {
      frequency: 50, waterTemp: 10, ambientTemp: 15,
      site: { upperLevel: 695, tailwaterLevel: 270, levelMin: 670, levelMax: 698, reservoirArea_km2: 2.4 },
      penstock: pen({ length: 1400, diameter: 5.3, count: 2, closureTime_s: 15, designHead_m: 650 }),
      groups: [{ turbineId: 'pt-montezic', count: 4, opening: 0.9, generatorId: 'gen-250-14p', transformerId: 'tr-260' }],
      line: { length_km: 15, resistance_ohm_per_km: 0.03 },
    },
    sim: { strategy: 'pumpedStorage', days: 7, inflow: { mean: 1 }, prices: { peak: 140, offpeak: 40 } },
  },
  {
    id: 'serre-poncon', plantType: 'reservoir', country: 'FR', operator: 'EDF', sources: ['wikiSerrePoncon', 'energynewsDams'],
    config: {
      frequency: 50, waterTemp: 10, ambientTemp: 18,
      site: { upperLevel: 775, tailwaterLevel: 652, levelMin: 730, levelMax: 780, reservoirArea_km2: 28.2 },
      penstock: pen({ length: 600, diameter: 5.0, count: 4, designHead_m: 200 }),
      groups: [{ turbineId: 'francis-serre-poncon', count: 4, opening: 0.9, generatorId: 'gen-105-28p', transformerId: 'tr-120' }],
      line: { length_km: 30, resistance_ohm_per_km: 0.04 },
    },
    sim: { strategy: 'peak', days: 14, inflow: { mean: 80, seasonal: 0.4, phaseDays: 60 }, prices: { peak: 120, offpeak: 50 } },
  },
  {
    id: 'genissiat', plantType: 'pondage', country: 'FR', operator: 'CNR', sources: ['wikiGenissiat', 'energynewsDams'],
    config: {
      frequency: 50, waterTemp: 12, ambientTemp: 18,
      site: { upperLevel: 330, tailwaterLevel: 266, levelMin: 324, levelMax: 331, reservoirArea_km2: 3.5 },
      penstock: pen({ length: 150, diameter: 6.5, count: 6, materialId: 'concrete', designHead_m: 110 }),
      groups: [{ turbineId: 'francis-genissiat', count: 6, opening: 0.85, generatorId: 'gen-78-40p', transformerId: 'tr-80' }],
      line: { length_km: 10, resistance_ohm_per_km: 0.04 },
    },
    sim: { strategy: 'peak', days: 7, inflow: { mean: 340, seasonal: 0.2, daily: 0.05 }, prices: { peak: 120, offpeak: 50 } },
  },
  {
    id: 'blondel', plantType: 'runOfRiver', country: 'FR', operator: 'CNR', sources: ['wikiBlondel'],
    config: {
      frequency: 50, waterTemp: 14, ambientTemp: 20,
      site: { upperLevel: 56, tailwaterLevel: 33, levelMin: 55, levelMax: 56.5, reservoirArea_km2: 4 },
      penstock: pen({ length: 60, diameter: 9, count: 6, materialId: 'concrete', designHead_m: 45 }),
      groups: [{ turbineId: 'kaplan-blondel', count: 6, opening: 1, generatorId: 'gen-65-56p', transformerId: 'tr-80' }],
      line: { length_km: 5, resistance_ohm_per_km: 0.04 },
    },
    sim: { strategy: 'runOfRiver', days: 7, inflow: { mean: 1500, seasonal: 0.3 }, prices: { peak: 110, offpeak: 55 } },
  },
  {
    id: 'rance', plantType: 'tidal', country: 'FR', operator: 'EDF', sources: ['ijclabStep', 'wikiRance', 'shfBulbes'],
    config: {
      frequency: 50, waterTemp: 13, ambientTemp: 15,
      site: { upperLevel: 6, tailwaterLevel: 0, levelMin: -5, levelMax: 6.5, reservoirArea_km2: 22 },
      penstock: pen({ length: 30, diameter: 5.8, count: 24, materialId: 'concrete', minorLossK: 0.15, designHead_m: 25 }),
      groups: [{ turbineId: 'bulb-rance', count: 24, opening: 1, generatorId: 'gen-rance', transformerId: 'tr-12' }],
      line: { length_km: 5, resistance_ohm_per_km: 0.05 },
    },
    sim: { strategy: 'tidal', days: 3, tide: { mean: 0, amplitude: 4, startHead: 3, stopHead: 1, sluiceCoeff: 9000 }, prices: { peak: 110, offpeak: 55 } },
  },
  {
    id: 'three-gorges', plantType: 'reservoir', country: 'CN', operator: 'CTG', sources: ['wikiThreeGorges'],
    config: {
      frequency: 50, waterTemp: 16, ambientTemp: 25,
      site: { upperLevel: 150, tailwaterLevel: 66, levelMin: 145, levelMax: 175, reservoirArea_km2: 1084 },
      penstock: pen({ length: 150, diameter: 12.4, count: 32, materialId: 'steel', minorLossK: 0.6, designHead_m: 180 }),
      groups: [{ turbineId: 'francis-three-gorges', count: 32, opening: 1, generatorId: 'gen-three-gorges', transformerId: 'tr-840' }],
      line: { length_km: 50, resistance_ohm_per_km: 0.02 },
    },
    sim: { strategy: 'baseload', days: 14, inflow: { mean: 14300, seasonal: 0.5, phaseDays: 0 }, prices: { peak: 60, offpeak: 40 } },
  },
  {
    id: 'itaipu', plantType: 'reservoir', country: 'BR/PY', operator: 'Itaipu Binacional', sources: ['wikiItaipu'],
    config: {
      frequency: 50, waterTemp: 22, ambientTemp: 28,
      site: { upperLevel: 219, tailwaterLevel: 99, levelMin: 197, levelMax: 223, reservoirArea_km2: 1350 },
      penstock: pen({ length: 140, diameter: 10.5, count: 20, designHead_m: 200 }),
      groups: [{ turbineId: 'francis-itaipu', count: 20, opening: 1, generatorId: 'gen-itaipu-50', transformerId: 'tr-840-18' }],
      line: { length_km: 50, resistance_ohm_per_km: 0.02 },
    },
    sim: { strategy: 'baseload', days: 14, inflow: { mean: 11000, seasonal: 0.25 }, prices: { peak: 60, offpeak: 40 } },
  },
  {
    id: 'bieudron', plantType: 'reservoir', country: 'CH', operator: 'Alpiq / Grande Dixence', sources: ['wikiBieudron'],
    config: {
      frequency: 50, waterTemp: 5, ambientTemp: 15,
      site: { upperLevel: 2364, tailwaterLevel: 481, levelMin: 2250, levelMax: 2364, reservoirArea_km2: 4 },
      penstock: pen({ length: 4300, diameter: 3.8, count: 1, closureTime_s: 30, designHead_m: 2500 }),
      groups: [{ turbineId: 'pelton-bieudron', count: 3, opening: 0.9, generatorId: 'gen-470-14p', transformerId: 'tr-500' }],
      line: { length_km: 20, resistance_ohm_per_km: 0.03 },
    },
    sim: { strategy: 'peak', days: 7, inflow: { mean: 12, seasonal: 0.8 }, prices: { peak: 140, offpeak: 50 } },
  },
  {
    id: 'small-hydro', plantType: 'runOfRiver', country: '—', operator: '—', sources: ['esha', 'typical'],
    config: {
      frequency: 50, waterTemp: 10, ambientTemp: 18,
      site: { upperLevel: 380, tailwaterLevel: 300, levelMin: 379, levelMax: 380.5, reservoirArea_km2: 0.02 },
      penstock: pen({ length: 900, diameter: 1.4, count: 1, materialId: 'grp', closureTime_s: 20, designHead_m: 140 }),
      groups: [{ turbineId: 'francis-5', count: 1, opening: 0.9, generatorId: 'auto', transformerId: 'auto' }],
      line: { length_km: 8, resistance_ohm_per_km: 0.3 },
    },
    sim: { strategy: 'runOfRiver', days: 7, inflow: { mean: 6, seasonal: 0.5, daily: 0.1 }, prices: { peak: 110, offpeak: 55 } },
  },
];
