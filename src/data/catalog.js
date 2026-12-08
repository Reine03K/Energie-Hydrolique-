// Equipment library. Values come from public sources (see SOURCES) or are
// "typical" orders of magnitude (flag typical: true). Every item lists its sources
// so the user can check and refine it with manufacturer data sheets.

export const SOURCES = {
  edfGrandMaison: { label: 'EDF : aménagement de Grand\'Maison', url: 'https://www.edf.fr/groupe-edf/agir-en-entreprise-responsable/fondation-et-mecenat-patrimoine-sport/site-edf-grandmaison-hydrelec/amenagement-de-grandmaison' },
  wikiGrandMaison: { label: 'Wikipedia : Grand\'Maison Dam', url: 'https://en.wikipedia.org/wiki/Grand%27Maison_Dam' },
  edfStep: { label: 'EDF : Stations de transfert d\'énergie par pompage', url: 'https://www.edf.fr/groupe-edf/comprendre/production/hydraulique/stations-de-transfert-d-energie-par-pompage' },
  energynewsDams: { label: 'EnergyNews : France\'s greatest dams', url: 'https://energynews.pro/en/frances-greatest-dams-in-2024' },
  ijclabStep: { label: 'IJCLab : Hydraulique et STEP (La Rance 24 × 10 MW)', url: 'https://indico.ijclab.in2p3.fr/event/9336/contributions/30193/attachments/21125/29674/HYDRAULIQUE%20ET%20STEP.pdf' },
  shfBulbes: { label: 'La Houille Blanche 1997 : groupes bulbes', url: 'https://www.shf-lhb.org/articles/lhb/pdf/1997/02/lhb1997011.pdf' },
  wikiThreeGorges: { label: 'Wikipedia : Three Gorges Dam', url: 'https://en.wikipedia.org/wiki/Three_Gorges_Dam' },
  wikiItaipu: { label: 'Wikipedia : Itaipu Dam', url: 'https://en.wikipedia.org/wiki/Itaipu_Dam' },
  wikiBieudron: { label: 'Wikipedia : Bieudron Hydroelectric Power Station', url: 'https://en.wikipedia.org/wiki/Bieudron_Hydroelectric_Power_Station' },
  wikiMontezic: { label: 'Wikipédia : Centrale de Montézic', url: 'https://fr.wikipedia.org/wiki/Centrale_de_Mont%C3%A9zic' },
  wikiSerrePoncon: { label: 'Wikipédia : Barrage de Serre-Ponçon', url: 'https://fr.wikipedia.org/wiki/Barrage_de_Serre-Pon%C3%A7on' },
  wikiGenissiat: { label: 'Wikipédia : Barrage de Génissiat', url: 'https://fr.wikipedia.org/wiki/Barrage_de_G%C3%A9nissiat' },
  wikiBlondel: { label: 'Wikipédia : Centrale André-Blondel (Donzère-Mondragon)', url: 'https://fr.wikipedia.org/wiki/Centrale_hydro%C3%A9lectrique_Andr%C3%A9-Blondel' },
  wikiRance: { label: 'Wikipédia : Usine marémotrice de la Rance', url: 'https://fr.wikipedia.org/wiki/Usine_mar%C3%A9motrice_de_la_Rance' },
  usbrEM20: { label: 'US Bureau of Reclamation, EM 20 : Selecting hydraulic reaction turbines', url: 'https://luk.staff.ugm.ac.id/USBR/EM20-ReactionTurbines.pdf' },
  britannicaNs: { label: 'Britannica : turbine selection on the basis of specific speed', url: 'https://www.britannica.com/technology/turbine/Turbine-selection-on-the-basis-of-specific-speed' },
  esha: { label: 'ESHA : Guide on How to Develop a Small Hydropower Plant (2004), ch. 6 (Thoma, n_s)', url: null },
  iec60076: { label: 'IEC 60076-7 : Loading guide for oil-immersed power transformers (vieillissement, point chaud)', url: 'https://webstore.iec.ch/' },
  typical: { label: 'Ordre de grandeur typique de l\'industrie : à remplacer par la fiche constructeur', url: null },
};

/** Application range of each turbine family, for the sheets and the selection chart. */
export const TYPE_INFO = {
  francis:     { head: [20, 750], power: [0.1, 1000], peak: [0.92, 0.96], ns: [50, 400] },
  pumpTurbine: { head: [30, 800], power: [10, 500], peak: [0.9, 0.93], ns: [30, 200] },
  kaplan:      { head: [2, 70], power: [0.1, 250], peak: [0.9, 0.95], ns: [300, 1000] },
  bulb:        { head: [1, 30], power: [0.1, 80], peak: [0.9, 0.94], ns: [600, 1300] },
  propeller:   { head: [2, 40], power: [0.05, 100], peak: [0.88, 0.92], ns: [400, 1000] },
  deriaz:      { head: [20, 200], power: [5, 300], peak: [0.9, 0.93], ns: [150, 400] },
  pelton:      { head: [50, 1900], power: [0.01, 450], peak: [0.88, 0.93], ns: [4, 70] },
  turgo:       { head: [30, 300], power: [0.01, 10], peak: [0.82, 0.88], ns: [20, 80] },
  crossflow:   { head: [2, 200], power: [0.005, 3], peak: [0.78, 0.85], ns: [40, 200] },
  screw:       { head: [1, 10], power: [0.001, 0.5], peak: [0.8, 0.88], ns: [null, null] },
};

/** Typical maintenance intervals by family (equivalent operating hours). */
const MAINT = {
  francis:     { inspection_h: 8000, runnerRepair_h: 25000, overhaul_h: 60000, hoursPerStart: 10 },
  pumpTurbine: { inspection_h: 6000, runnerRepair_h: 20000, overhaul_h: 45000, hoursPerStart: 15 },
  kaplan:      { inspection_h: 8000, runnerRepair_h: 30000, overhaul_h: 60000, hoursPerStart: 8 },
  bulb:        { inspection_h: 8000, runnerRepair_h: 30000, overhaul_h: 50000, hoursPerStart: 8 },
  propeller:   { inspection_h: 8000, runnerRepair_h: 35000, overhaul_h: 60000, hoursPerStart: 6 },
  deriaz:      { inspection_h: 8000, runnerRepair_h: 25000, overhaul_h: 55000, hoursPerStart: 10 },
  pelton:      { inspection_h: 4000, runnerRepair_h: 15000, overhaul_h: 50000, hoursPerStart: 3 },
  turgo:       { inspection_h: 4000, runnerRepair_h: 15000, overhaul_h: 40000, hoursPerStart: 3 },
  crossflow:   { inspection_h: 4000, runnerRepair_h: 20000, overhaul_h: 40000, hoursPerStart: 2 },
  screw:       { inspection_h: 4000, runnerRepair_h: 30000, overhaul_h: 50000, hoursPerStart: 1 },
};

const T = (o) => ({ maintenance: MAINT[o.type], ...o });

export const TURBINES = [
  // --- Reference machines from real plants (values approximate, see sources) ---
  T({ id: 'francis-three-gorges', type: 'francis', name: 'Francis 700 MW', reference: 'Three Gorges (Chine)', ratedPower_MW: 700, ratedHead_m: 80.6, headRange_m: [61, 113], peakEfficiency: 0.955, ratedSpeed_rpm: 75, runnerDiameter_m: 9.8, settingHeight_m: -10, sources: ['wikiThreeGorges'] }),
  T({ id: 'francis-itaipu', type: 'francis', name: 'Francis 700 MW (50 Hz)', reference: 'Itaipu (Brésil/Paraguay)', ratedPower_MW: 700, ratedHead_m: 118.4, headRange_m: [84, 128], peakEfficiency: 0.94, ratedSpeed_rpm: 90.9, runnerDiameter_m: 8.6, settingHeight_m: -8, sources: ['wikiItaipu'] }),
  T({ id: 'francis-serre-poncon', type: 'francis', name: 'Francis 95 MW', reference: 'Serre-Ponçon (EDF)', ratedPower_MW: 95, ratedHead_m: 120, headRange_m: [75, 130], peakEfficiency: 0.93, ratedSpeed_rpm: 214.3, runnerDiameter_m: 3.6, settingHeight_m: -4, sources: ['wikiSerrePoncon', 'energynewsDams'] }),
  T({ id: 'francis-genissiat', type: 'francis', name: 'Francis 70 MW', reference: 'Génissiat (CNR, Rhône)', ratedPower_MW: 70, ratedHead_m: 64, headRange_m: [45, 70], peakEfficiency: 0.92, ratedSpeed_rpm: 150, runnerDiameter_m: 4.4, settingHeight_m: -2, sources: ['wikiGenissiat', 'energynewsDams'] }),
  T({ id: 'pelton-bieudron', type: 'pelton', name: 'Pelton 423 MW, 5 jets', reference: 'Bieudron, Cleuson-Dixence (Suisse)', ratedPower_MW: 423, ratedHead_m: 1883, headRange_m: [1700, 1900], peakEfficiency: 0.92, ratedSpeed_rpm: 428.6, runnerDiameter_m: 3.99, jets: 5, sources: ['wikiBieudron'] }),
  T({ id: 'pelton-grand-maison', type: 'pelton', name: 'Pelton 150 MW', reference: 'Grand\'Maison (EDF)', ratedPower_MW: 150, ratedHead_m: 920, headRange_m: [840, 960], peakEfficiency: 0.91, ratedSpeed_rpm: 428.6, runnerDiameter_m: 3.3, jets: 5, sources: ['edfGrandMaison', 'wikiGrandMaison'] }),
  T({ id: 'pt-grand-maison', type: 'pumpTurbine', name: 'Pompe-turbine Francis 150 MW', reference: 'Grand\'Maison (EDF)', ratedPower_MW: 150, pumpPower_MW: 160, ratedHead_m: 920, headRange_m: [840, 960], peakEfficiency: 0.92, ratedSpeed_rpm: 600, runnerDiameter_m: 3.6, settingHeight_m: -60, sources: ['edfGrandMaison', 'wikiGrandMaison', 'edfStep'] }),
  T({ id: 'pt-montezic', type: 'pumpTurbine', name: 'Pompe-turbine Francis 225 MW', reference: 'Montézic (EDF)', ratedPower_MW: 225, pumpPower_MW: 230, ratedHead_m: 423, headRange_m: [380, 440], peakEfficiency: 0.92, ratedSpeed_rpm: 428.6, runnerDiameter_m: 4.2, settingHeight_m: -30, sources: ['wikiMontezic', 'edfStep'] }),
  T({ id: 'kaplan-blondel', type: 'kaplan', name: 'Kaplan 58 MW', reference: 'André-Blondel, Donzère-Mondragon (Rhône)', ratedPower_MW: 58, ratedHead_m: 23, headRange_m: [14, 26], peakEfficiency: 0.92, ratedSpeed_rpm: 107.1, runnerDiameter_m: 6.1, settingHeight_m: -5, sources: ['wikiBlondel'] }),
  T({ id: 'bulb-rance', type: 'bulb', name: 'Bulbe 10 MW', reference: 'La Rance (EDF, marémotrice)', ratedPower_MW: 10, ratedHead_m: 5.65, headRange_m: [1, 11], peakEfficiency: 0.9, ratedSpeed_rpm: 93.75, runnerDiameter_m: 5.35, settingHeight_m: -8, sources: ['ijclabStep', 'shfBulbes', 'wikiRance'] }),
  // --- Typical machines (parametric, orders of magnitude) ---
  T({ id: 'francis-300', type: 'francis', name: 'Francis 300 MW (haute chute)', reference: null, typical: true, ratedPower_MW: 300, ratedHead_m: 300, headRange_m: [200, 360], peakEfficiency: 0.95, ratedSpeed_rpm: 333.3, runnerDiameter_m: 4.5, settingHeight_m: -12, sources: ['usbrEM20', 'typical'] }),
  T({ id: 'francis-5', type: 'francis', name: 'Francis 5 MW (petite hydro)', reference: null, typical: true, ratedPower_MW: 5, ratedHead_m: 80, headRange_m: [55, 95], peakEfficiency: 0.92, ratedSpeed_rpm: 750, runnerDiameter_m: 1.1, settingHeight_m: -2, sources: ['esha', 'typical'] }),
  T({ id: 'kaplan-150', type: 'kaplan', name: 'Kaplan 150 MW', reference: null, typical: true, ratedPower_MW: 150, ratedHead_m: 40, headRange_m: [20, 50], peakEfficiency: 0.94, ratedSpeed_rpm: 125, runnerDiameter_m: 7.5, settingHeight_m: -8, sources: ['usbrEM20', 'typical'] }),
  T({ id: 'kaplan-2', type: 'kaplan', name: 'Kaplan 2 MW (petite hydro)', reference: null, typical: true, ratedPower_MW: 2, ratedHead_m: 8, headRange_m: [4, 12], peakEfficiency: 0.91, ratedSpeed_rpm: 214.3, runnerDiameter_m: 2.2, settingHeight_m: -2, sources: ['esha', 'typical'] }),
  T({ id: 'bulb-30', type: 'bulb', name: 'Bulbe 30 MW (fil de l\'eau)', reference: null, typical: true, ratedPower_MW: 30, ratedHead_m: 12, headRange_m: [5, 16], peakEfficiency: 0.935, ratedSpeed_rpm: 107.1, runnerDiameter_m: 6.0, settingHeight_m: -8, sources: ['shfBulbes', 'typical'] }),
  T({ id: 'propeller-5', type: 'propeller', name: 'Hélice à pales fixes 5 MW', reference: null, typical: true, ratedPower_MW: 5, ratedHead_m: 15, headRange_m: [11, 18], peakEfficiency: 0.9, ratedSpeed_rpm: 300, runnerDiameter_m: 2.0, settingHeight_m: -3, sources: ['usbrEM20', 'typical'] }),
  T({ id: 'deriaz-100', type: 'deriaz', name: 'Dériaz (diagonale) 100 MW', reference: null, typical: true, ratedPower_MW: 100, ratedHead_m: 100, headRange_m: [60, 130], peakEfficiency: 0.92, ratedSpeed_rpm: 250, runnerDiameter_m: 4.0, settingHeight_m: -8, sources: ['typical'] }),
  T({ id: 'pelton-1', type: 'pelton', name: 'Pelton 1 MW, 2 jets', reference: null, typical: true, ratedPower_MW: 1, ratedHead_m: 300, headRange_m: [250, 330], peakEfficiency: 0.89, ratedSpeed_rpm: 1000, runnerDiameter_m: 0.7, jets: 2, sources: ['esha', 'typical'] }),
  T({ id: 'turgo-2', type: 'turgo', name: 'Turgo 2 MW', reference: null, typical: true, ratedPower_MW: 2, ratedHead_m: 150, headRange_m: [110, 180], peakEfficiency: 0.87, ratedSpeed_rpm: 750, runnerDiameter_m: 0.8, jets: 1, sources: ['esha', 'typical'] }),
  T({ id: 'crossflow-05', type: 'crossflow', name: 'Crossflow (Banki) 0,5 MW', reference: null, typical: true, ratedPower_MW: 0.5, ratedHead_m: 40, headRange_m: [20, 60], peakEfficiency: 0.82, ratedSpeed_rpm: 300, gearbox: 5, runnerDiameter_m: 0.5, sources: ['esha', 'typical'] }),
  T({ id: 'screw-03', type: 'screw', name: 'Vis d\'Archimède 0,3 MW', reference: null, typical: true, ratedPower_MW: 0.3, ratedHead_m: 5, headRange_m: [1, 8], peakEfficiency: 0.85, ratedSpeed_rpm: 30, gearbox: 50, runnerDiameter_m: 3.5, sources: ['typical'] }),
];

export const GENERATORS = [
  { id: 'gen-three-gorges', name: 'Alternateur 778 MVA, 80 pôles', reference: 'Three Gorges', ratedMVA: 778, powerFactor: 0.9, efficiency: 0.985, poles: 80, frequency: 50, voltage_kV: 20, cooling: 'eau (stator)', rewind_years: 35, sources: ['wikiThreeGorges'] },
  { id: 'gen-itaipu-50', name: 'Alternateur 824 MVA, 66 pôles (50 Hz)', reference: 'Itaipu', ratedMVA: 823.6, powerFactor: 0.85, efficiency: 0.985, poles: 66, frequency: 50, voltage_kV: 18, cooling: 'eau (stator)', rewind_years: 35, sources: ['wikiItaipu'] },
  { id: 'gen-itaipu-60', name: 'Alternateur 737 MVA, 78 pôles (60 Hz)', reference: 'Itaipu', ratedMVA: 737, powerFactor: 0.95, efficiency: 0.985, poles: 78, frequency: 60, voltage_kV: 18, cooling: 'eau (stator)', rewind_years: 35, sources: ['wikiItaipu'] },
  { id: 'gen-470-14p', name: 'Alternateur 470 MVA, 14 pôles', reference: null, typical: true, ratedMVA: 470, powerFactor: 0.9, efficiency: 0.985, poles: 14, frequency: 50, voltage_kV: 21, cooling: 'air/eau', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-250-14p', name: 'Alternateur 250 MVA, 14 pôles', reference: null, typical: true, ratedMVA: 250, powerFactor: 0.9, efficiency: 0.984, poles: 14, frequency: 50, voltage_kV: 18, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-170-10p', name: 'Alternateur-moteur 170 MVA, 10 pôles', reference: null, typical: true, ratedMVA: 170, powerFactor: 0.9, efficiency: 0.983, poles: 10, frequency: 50, voltage_kV: 18, cooling: 'air', rewind_years: 30, sources: ['typical'] },
  { id: 'gen-170-14p', name: 'Alternateur 170 MVA, 14 pôles', reference: null, typical: true, ratedMVA: 170, powerFactor: 0.9, efficiency: 0.983, poles: 14, frequency: 50, voltage_kV: 15.75, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-340-18p', name: 'Alternateur 340 MVA, 18 pôles', reference: null, typical: true, ratedMVA: 340, powerFactor: 0.9, efficiency: 0.985, poles: 18, frequency: 50, voltage_kV: 18, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-105-28p', name: 'Alternateur 105 MVA, 28 pôles', reference: null, typical: true, ratedMVA: 105, powerFactor: 0.9, efficiency: 0.982, poles: 28, frequency: 50, voltage_kV: 13.8, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-78-40p', name: 'Alternateur 78 MVA, 40 pôles', reference: null, typical: true, ratedMVA: 78, powerFactor: 0.9, efficiency: 0.98, poles: 40, frequency: 50, voltage_kV: 11, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-65-56p', name: 'Alternateur 65 MVA, 56 pôles', reference: null, typical: true, ratedMVA: 65, powerFactor: 0.9, efficiency: 0.98, poles: 56, frequency: 50, voltage_kV: 11, cooling: 'air', rewind_years: 35, sources: ['typical'] },
  { id: 'gen-rance', name: 'Alternateur bulbe 10,5 MVA, 64 pôles', reference: 'La Rance', ratedMVA: 10.5, powerFactor: 0.95, efficiency: 0.97, poles: 64, frequency: 50, voltage_kV: 3.5, cooling: 'air pressurisé', rewind_years: 30, sources: ['ijclabStep', 'typical'] },
  { id: 'gen-35-56p', name: 'Alternateur bulbe 35 MVA, 56 pôles', reference: null, typical: true, ratedMVA: 35, powerFactor: 0.9, efficiency: 0.978, poles: 56, frequency: 50, voltage_kV: 6.6, cooling: 'air pressurisé', rewind_years: 30, sources: ['typical'] },
  { id: 'gen-6-8p', name: 'Alternateur 6 MVA, 8 pôles', reference: null, typical: true, ratedMVA: 6, powerFactor: 0.9, efficiency: 0.97, poles: 8, frequency: 50, voltage_kV: 6.6, cooling: 'air', rewind_years: 30, sources: ['typical'] },
  { id: 'gen-2.5-4p', name: 'Alternateur 2,5 MVA, 4 pôles (avec multiplicateur)', reference: null, typical: true, ratedMVA: 2.5, powerFactor: 0.9, efficiency: 0.965, poles: 4, frequency: 50, voltage_kV: 6.6, cooling: 'air', rewind_years: 25, sources: ['typical'] },
  { id: 'gen-1.2-6p', name: 'Alternateur 1,2 MVA, 6 pôles', reference: null, typical: true, ratedMVA: 1.2, powerFactor: 0.9, efficiency: 0.96, poles: 6, frequency: 50, voltage_kV: 0.69, cooling: 'air', rewind_years: 25, sources: ['typical'] },
  { id: 'gen-0.6-4p', name: 'Alternateur 0,6 MVA, 4 pôles (avec multiplicateur)', reference: null, typical: true, ratedMVA: 0.6, powerFactor: 0.9, efficiency: 0.955, poles: 4, frequency: 50, voltage_kV: 0.69, cooling: 'air', rewind_years: 25, sources: ['typical'] },
];

export const TRANSFORMERS = [
  { id: 'tr-0.7', name: 'Transformateur 0,7 MVA 0,69/20 kV', ratedMVA: 0.7, lv_kV: 0.69, hv_kV: 20, noLoadLoss_pct: 0.15, loadLoss_pct: 1.0, cooling: 'ONAN', life_years: 40, sources: ['typical'] },
  { id: 'tr-1.5', name: 'Transformateur 1,5 MVA 0,69/20 kV', ratedMVA: 1.5, lv_kV: 0.69, hv_kV: 20, noLoadLoss_pct: 0.12, loadLoss_pct: 0.9, cooling: 'ONAN', life_years: 40, sources: ['typical'] },
  { id: 'tr-3', name: 'Transformateur 3 MVA 6,6/20 kV', ratedMVA: 3, lv_kV: 6.6, hv_kV: 20, noLoadLoss_pct: 0.1, loadLoss_pct: 0.8, cooling: 'ONAN', life_years: 40, sources: ['typical'] },
  { id: 'tr-7', name: 'Transformateur 7 MVA 6,6/63 kV', ratedMVA: 7, lv_kV: 6.6, hv_kV: 63, noLoadLoss_pct: 0.1, loadLoss_pct: 0.7, cooling: 'ONAN', life_years: 40, sources: ['typical'] },
  { id: 'tr-12', name: 'Transformateur 12 MVA 3,5/63 kV', ratedMVA: 12, lv_kV: 3.5, hv_kV: 63, noLoadLoss_pct: 0.09, loadLoss_pct: 0.6, cooling: 'ONAN', life_years: 40, sources: ['typical'] },
  { id: 'tr-40', name: 'Transformateur 40 MVA 6,6/63 kV', ratedMVA: 40, lv_kV: 6.6, hv_kV: 63, noLoadLoss_pct: 0.08, loadLoss_pct: 0.5, cooling: 'ONAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-80', name: 'Transformateur 80 MVA 11/225 kV', ratedMVA: 80, lv_kV: 11, hv_kV: 225, noLoadLoss_pct: 0.07, loadLoss_pct: 0.4, cooling: 'ONAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-120', name: 'Transformateur 120 MVA 13,8/225 kV', ratedMVA: 120, lv_kV: 13.8, hv_kV: 225, noLoadLoss_pct: 0.06, loadLoss_pct: 0.35, cooling: 'ONAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-180', name: 'Transformateur 180 MVA 18/400 kV', ratedMVA: 180, lv_kV: 18, hv_kV: 400, noLoadLoss_pct: 0.05, loadLoss_pct: 0.3, cooling: 'OFAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-180-15', name: 'Transformateur 180 MVA 15,75/225 kV', ratedMVA: 180, lv_kV: 15.75, hv_kV: 225, noLoadLoss_pct: 0.05, loadLoss_pct: 0.3, cooling: 'OFAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-260', name: 'Transformateur 260 MVA 18/400 kV', ratedMVA: 260, lv_kV: 18, hv_kV: 400, noLoadLoss_pct: 0.05, loadLoss_pct: 0.28, cooling: 'OFAF', life_years: 40, sources: ['typical'] },
  { id: 'tr-360', name: 'Transformateur 360 MVA 18/400 kV', ratedMVA: 360, lv_kV: 18, hv_kV: 400, noLoadLoss_pct: 0.045, loadLoss_pct: 0.27, cooling: 'OFWF', life_years: 40, sources: ['typical'] },
  { id: 'tr-500', name: 'Transformateur 500 MVA 21/400 kV', ratedMVA: 500, lv_kV: 21, hv_kV: 400, noLoadLoss_pct: 0.04, loadLoss_pct: 0.25, cooling: 'ODWF', life_years: 40, sources: ['typical'] },
  { id: 'tr-840', name: 'Transformateur 840 MVA 20/500 kV', ratedMVA: 840, lv_kV: 20, hv_kV: 500, noLoadLoss_pct: 0.035, loadLoss_pct: 0.22, cooling: 'ODWF', life_years: 40, sources: ['typical'] },
  { id: 'tr-840-18', name: 'Transformateur 840 MVA 18/500 kV', ratedMVA: 840, lv_kV: 18, hv_kV: 500, noLoadLoss_pct: 0.035, loadLoss_pct: 0.22, cooling: 'ODWF', life_years: 40, sources: ['typical'] },
];

export const MATERIALS = [
  { id: 'steel', roughness_mm: 0.045, waveSpeed_ms: 1100, sources: ['esha'] },
  { id: 'concrete', roughness_mm: 0.6, waveSpeed_ms: 1200, sources: ['esha'] },
  { id: 'ductile', roughness_mm: 0.1, waveSpeed_ms: 1150, sources: ['esha'] },
  { id: 'grp', roughness_mm: 0.01, waveSpeed_ms: 450, sources: ['esha'] },
  { id: 'hdpe', roughness_mm: 0.007, waveSpeed_ms: 300, sources: ['esha'] },
  { id: 'tunnel', roughness_mm: 30, waveSpeed_ms: 1300, sources: ['typical'] },
];

export const CATALOG = { turbines: TURBINES, generators: GENERATORS, transformers: TRANSFORMERS, materials: MATERIALS };
