// Application: wires the configuration panel, the calculation engine, the 3D scene
// and the explanation panel together.

import { CATALOG, SOURCES, TYPE_INFO } from './data/catalog.js';
import { PRESETS } from './data/presets.js';
import { computePlant } from './engine/plant.js';
import { simulate } from './engine/timesim.js';
import { maintenancePlan } from './engine/maintenance.js';
import { compareTurbines } from './engine/compare.js';
import { turbineEfficiency, typeParams } from './engine/turbine.js';
import { G } from './engine/physics.js';
import { PlantScene } from './scene/plant3d.js';
import { t, setLanguage, getLanguage, LANGUAGES } from './i18n/index.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, attrs = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(c));
  return e;
};
const fmt = (v, d = 1) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString(getLanguage(), { maximumFractionDigits: d, minimumFractionDigits: d }));
const fmtP = (mw) => (Math.abs(mw) >= 1000 ? `${fmt(mw / 1000, 2)} GW` : Math.abs(mw) < 1 && mw !== 0 ? `${fmt(mw * 1000, 0)} kW` : `${fmt(mw, 1)} MW`);
const fmtE = (mwh) => (mwh >= 1e6 ? `${fmt(mwh / 1e6, 2)} TWh` : mwh >= 1000 ? `${fmt(mwh / 1000, 1)} GWh` : `${fmt(mwh, 0)} MWh`);


// Display names built from the data, so they follow the chosen language
const pw = (mw) => (mw < 1 ? `${fmt(mw * 1000, 0)} kW` : `${fmt(mw, mw < 10 ? 1 : 0)} MW`);
const turbineLabel = (tb) => `${t(`types.${tb.type}.name`)} ${pw(tb.ratedPower_MW)}${tb.jets ? ` · ${tb.jets} jets` : ''}`;
const genLabel = (g) => `${fmt(g.ratedMVA, g.ratedMVA < 10 ? 1 : 0)} MVA · ${g.poles} p · ${g.voltage_kV} kV · ${g.frequency} Hz${g.reference ? ` · ${g.reference}` : ''}`;
const trLabel = (x) => `${fmt(x.ratedMVA, x.ratedMVA < 10 ? 1 : 0)} MVA · ${x.lv_kV}/${x.hv_kV} kV · ${x.cooling}`;

const state = {
  presetId: 'serre-poncon', plantType: null, config: null, sim: null,
  tab: 'config', selection: null, result: null, simResult: null, maint: null,
  timeIndex: 0, playing: false, compareGroup: 0,
};

const scene = new PlantScene($('#viewport'), (sel) => { state.selection = sel; scene.highlight(sel); scene.focus(sel); renderInfo(); }, () => { if (state.config) schedule(); });

function loadPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  state.presetId = id;
  state.plantType = p.plantType;
  state.config = structuredClone(p.config);
  state.sim = structuredClone(p.sim);
  state.selection = null;
  state.compareGroup = 0;
  renderAll();
}

// ---------- update cycle ----------
let pending = null;
function schedule(opts = {}) {
  if (pending) { pending.panel ||= opts.panel; return; }
  pending = { ...opts };
  requestAnimationFrame(() => {
    const o = pending; pending = null;
    update(o);
  });
}

function update(opts = {}) {
  state.result = computePlant(state.config, CATALOG);
  state.simResult = simulate(state.config, CATALOG, state.sim);
  state.maint = maintenancePlan(state.simResult, state.result, state.config);
  scene.build(state.config, state.result, CATALOG, (k) => t(`components.${k}.name`));
  renderKPIs();
  renderInfo();
  renderTimeline();
  if (opts.panel) renderTab();
  else if (state.tab !== 'config') renderTab();
}

function renderAll() {
  document.title = t('ui.title');
  $('#app-title').textContent = t('ui.title');
  $('#app-subtitle').textContent = t('ui.subtitle');
  $('#lang-label').textContent = t('ui.language');
  $('#hint').textContent = t('ui.clickHint');
  const ls = $('#lang-select');
  ls.replaceChildren(...Object.entries(LANGUAGES).map(([code, d]) => el('option', { value: code }, d.meta.name)));
  ls.value = getLanguage();
  renderTabs();
  update({ panel: true });
}

// ---------- top bar ----------
function renderKPIs() {
  const r = state.result;
  const k = (label, value, cls = '') => el('div', { class: `kpi ${cls}` }, el('span', { class: 'v' }, value), el('span', { class: 'k' }, label));
  $('#kpis').replaceChildren(
    k(t('ui.delivered'), fmtP(r.delivered), 'main'),
    k(t('ui.capacity'), fmtP(r.capacity)),
    k(t('ui.efficiency'), `${fmt(r.etaGlobal * 100, 1)} %`),
    k(t('ui.flow'), `${fmt(r.Q, r.Q < 10 ? 2 : 0)} m³/s`),
    k(`${t('ui.grossHead')} / ${t('ui.netHead')}`, `${fmt(r.Hg, 1)} / ${fmt(r.Hn, 1)} m`),
  );
}

// ---------- left panel ----------
function renderTabs() {
  const tabs = [['config', t('ui.tabConfig')], ['time', t('ui.tabTime')], ['compare', t('ui.tabCompare')]];
  $('#tabs').replaceChildren(...tabs.map(([id, label]) => el('button', {
    class: state.tab === id ? 'on' : '', type: 'button',
    onclick: () => { state.tab = id; renderTabs(); renderTab(); renderTimeline(); },
  }, label)));
}

function renderTab() {
  const body = $('#tab-body');
  if (state.tab === 'config') body.replaceChildren(...configPanel());
  else if (state.tab === 'time') body.replaceChildren(...timePanel());
  else body.replaceChildren(...comparePanel());
}

const get = (obj, path) => path.split('.').reduce((o, k) => o[k], obj);
const set = (obj, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; };

function numField(labelKey, path, { step = 'any', min, max, target = state.config, onChange } = {}) {
  const input = el('input', { type: 'number', step, value: get(target, path) });
  if (min != null) input.min = min;
  if (max != null) input.max = max;
  input.addEventListener('input', () => {
    const v = parseFloat(input.value);
    if (!isFinite(v)) return;
    set(target, path, v);
    onChange?.(v);
    schedule();
  });
  return el('div', { class: 'row' }, el('label', {}, t(labelKey)), input);
}

function selectField(labelKey, value, options, onChange, wide = false) {
  const s = el('select', { onchange: () => onChange(s.value) });
  for (const o of options) {
    if (o.group) {
      const og = el('optgroup', { label: o.group });
      for (const x of o.items) og.append(el('option', { value: x.value }, x.label));
      s.append(og);
    } else s.append(el('option', { value: o.value }, o.label));
  }
  s.value = value;
  return el('div', { class: `row ${wide ? 'wide' : ''}` }, el('label', {}, t(labelKey)), s);
}

function turbineOptions() {
  const byType = {};
  for (const tb of CATALOG.turbines) (byType[tb.type] ||= []).push(tb);
  return Object.entries(byType).map(([type, list]) => ({
    group: t(`types.${type}.name`),
    items: list.map((tb) => ({ value: tb.id, label: `${turbineLabel(tb)}${tb.reference ? ` · ${tb.reference}` : ''} · ${tb.headRange_m[0]}-${tb.headRange_m[1]} m` })),
  }));
}
const generatorOptions = () => [{ value: 'auto', label: t('ui.auto') }, ...CATALOG.generators.map((g) => ({ value: g.id, label: genLabel(g) }))];
const transformerOptions = () => [{ value: 'auto', label: t('ui.auto') }, ...CATALOG.transformers.map((x) => ({ value: x.id, label: trLabel(x) }))];

function configPanel() {
  const c = state.config;
  const out = [];
  out.push(el('h2', {}, t('ui.preset')));
  out.push(selectField('ui.preset', state.presetId, PRESETS.map((p) => ({ value: p.id, label: `${presetName(p)}` })), (v) => loadPreset(v), true));
  out.push(selectField('ui.plantType', state.plantType, Object.keys(LANGUAGES.en.plantTypes).map((k) => ({ value: k, label: t(`plantTypes.${k}.name`) })), (v) => {
    state.plantType = v;
    state.sim.strategy = { reservoir: 'peak', runOfRiver: 'runOfRiver', pondage: 'peak', pumpedStorage: 'pumpedStorage', tidal: 'tidal' }[v];
    if (v === 'tidal' && !state.sim.tide) state.sim.tide = { mean: 0, amplitude: 4, startHead: 3, stopHead: 1, sluiceCoeff: 9000 };
    if (!state.sim.inflow) state.sim.inflow = { mean: 50 };
    schedule({ panel: true });
  }, true));
  out.push(el('p', { class: 'desc' }, t(`plantTypes.${state.plantType}.desc`)));

  out.push(el('h2', {}, t('ui.site')));
  out.push(numField('ui.upperLevel', 'site.upperLevel', { step: 0.5 }));
  out.push(numField('ui.tailwaterLevel', 'site.tailwaterLevel', { step: 0.5 }));
  out.push(numField('ui.levelMin', 'site.levelMin', { step: 0.5 }));
  out.push(numField('ui.levelMax', 'site.levelMax', { step: 0.5 }));
  out.push(numField('ui.reservoirArea', 'site.reservoirArea_km2', { step: 0.1, min: 0.001 }));

  out.push(el('h2', {}, t('ui.penstock')));
  out.push(selectField('ui.material', c.penstock.materialId, CATALOG.materials.map((m) => ({ value: m.id, label: t(`materials.${m.id}`) })), (v) => { c.penstock.materialId = v; schedule(); }));
  out.push(numField('ui.length', 'penstock.length', { step: 10, min: 1 }));
  out.push(numField('ui.diameter', 'penstock.diameter', { step: 0.1, min: 0.1 }));
  out.push(numField('ui.penCount', 'penstock.count', { step: 1, min: 1 }));
  out.push(numField('ui.minorLoss', 'penstock.minorLossK', { step: 0.1, min: 0 }));
  out.push(numField('ui.closureTime', 'penstock.closureTime_s', { step: 1, min: 0.5 }));
  out.push(numField('ui.designHead', 'penstock.designHead_m', { step: 10, min: 1 }));

  out.push(el('h2', {}, t('ui.groups')));
  c.groups.forEach((g, i) => {
    const card = el('div', { class: 'group-card' });
    const head = el('header', {}, `${t('ui.group')} ${i + 1}`);
    if (c.groups.length > 1) head.append(el('button', { type: 'button', onclick: () => { c.groups.splice(i, 1); schedule({ panel: true }); } }, t('ui.removeGroup')));
    card.append(head);
    card.append(selectField('ui.turbine', g.turbineId, turbineOptions(), (v) => { g.turbineId = v; g.generatorId = 'auto'; g.transformerId = 'auto'; state.selection = { kind: 'turbine', group: i }; schedule({ panel: true }); }, true));
    card.append(numField('ui.units', `groups.${i}.count`, { step: 1, min: 1 }));
    const out_ = el('output', {}, `${Math.round((g.opening ?? 1) * 100)}`);
    const sl = el('input', { type: 'range', min: 0, max: 110, step: 1, value: Math.round((g.opening ?? 1) * 100) });
    sl.addEventListener('input', () => { g.opening = sl.value / 100; out_.textContent = sl.value; schedule(); });
    card.append(el('div', { class: 'row wide' }, el('label', {}, t('ui.opening')), el('div', { class: 'slider-row' }, sl, out_)));
    card.append(selectField('ui.generator', g.generatorId ?? 'auto', generatorOptions(), (v) => { g.generatorId = v; state.selection = { kind: 'generator', group: i }; schedule(); }, true));
    card.append(selectField('ui.transformer', g.transformerId ?? 'auto', transformerOptions(), (v) => { g.transformerId = v; state.selection = { kind: 'transformer', group: i }; schedule(); }, true));
    out.push(card);
  });
  out.push(el('button', { type: 'button', onclick: () => { const last = c.groups[c.groups.length - 1]; c.groups.push({ turbineId: last.turbineId, count: 1, opening: 0.9, generatorId: 'auto', transformerId: 'auto' }); schedule({ panel: true }); } }, t('ui.addGroup')));

  out.push(el('h2', {}, t('ui.grid')));
  out.push(numField('ui.frequency', 'frequency', { step: 10, min: 50, max: 60 }));
  out.push(numField('ui.lineLength', 'line.length_km', { step: 1, min: 0 }));
  out.push(numField('ui.waterTemp', 'waterTemp', { step: 1 }));
  out.push(numField('ui.ambientTemp', 'ambientTemp', { step: 1 }));
  return out;
}

function presetName(p) {
  const names = { 'grand-maison': 'Grand\'Maison', montezic: 'Montézic', 'serre-poncon': 'Serre-Ponçon', genissiat: 'Génissiat', blondel: 'André-Blondel (Donzère-Mondragon)', rance: 'La Rance', 'three-gorges': 'Three Gorges', itaipu: 'Itaipu', bieudron: 'Bieudron (Cleuson-Dixence)', 'small-hydro': 'Petite centrale / Small hydro' };
  return `${names[p.id] ?? p.id} · ${t(`plantTypes.${p.plantType}.name`)}`;
}

function timePanel() {
  const s = state.sim;
  const out = [];
  out.push(el('h2', {}, t('ui.timeSim')));
  out.push(selectField('ui.strategy', s.strategy, Object.keys(LANGUAGES.en.strategies).map((k) => ({ value: k, label: t(`strategies.${k}`) })), (v) => {
    s.strategy = v;
    if (v === 'tidal' && !s.tide) s.tide = { mean: 0, amplitude: 4, startHead: 3, stopHead: 1, sluiceCoeff: 9000 };
    schedule({ panel: true });
  }, true));
  out.push(numField('ui.days', 'days', { step: 1, min: 1, max: 365, target: s }));
  if (s.strategy !== 'tidal') out.push(numField('ui.inflowMean', 'inflow.mean', { step: 1, min: 0, target: s }));
  out.push(numField('ui.pricePeak', 'prices.peak', { step: 5, target: s }));
  out.push(numField('ui.priceOff', 'prices.offpeak', { step: 5, target: s }));

  const T = state.simResult.totals;
  const tot = (label, value) => el('div', {}, el('span', {}, label), el('b', {}, value));
  const yf = 8760 / T.hours;
  const totals = el('div', { class: 'totals' },
    tot(t('ui.energy'), fmtE(T.energy_MWh)),
    tot(t('ui.capacityFactor'), `${fmt(T.capacityFactor * 100, 0)} %`),
    tot(t('ui.revenue'), `${fmt(T.margin / 1000, 0)} k€`),
    tot(t('ui.spilled'), `${fmt(T.spilled_hm3, 1)} hm³`),
    tot(t('ui.finalLevel'), `${fmt(T.finalLevel, 1)} m`),
    tot(`${t('ui.energy')} · ${t('ui.yearly')}`, fmtE(T.energy_MWh * yf)),
  );
  if (T.pumpEnergy_MWh > 0) {
    totals.append(tot(t('ui.pumpEnergy'), fmtE(T.pumpEnergy_MWh)), tot(t('ui.cycleEff'), `${fmt(T.cycleEfficiency * 100, 0)} %`));
  }
  out.push(totals);
  const c1 = el('canvas', { class: 'chart' });
  out.push(el('p', { class: 'muted' }, `${t('ui.chartPower')} · ${t('ui.chartLevel')}`), c1);
  requestAnimationFrame(() => drawTimeChart(c1));

  out.push(el('div', { class: 'btns' },
    el('button', { type: 'button', onclick: exportSimulation }, t('ui.exportCsv')),
    el('button', { type: 'button', onclick: exportCalculations }, t('ui.exportPoint'))));
  out.push(el('h2', {}, t('ui.maintenance')));
  out.push(el('p', { class: 'desc' }, t('ui.maintenanceHint')));
  state.maint.forEach((m, i) => {
    const gr = state.result.groups[i];
    const rows = [
      [`${t('ui.hours')} / ${t('ui.perYear')}`, `${fmt(m.hoursYear, 0)} h`],
      [`${t('ui.starts')} / ${t('ui.perYear')}`, fmt(m.startsYear, 0)],
      [t('ui.stress'), `× ${fmt(m.stress, 2)}`],
      [t('ui.eoh'), `${fmt(m.eohYear, 0)} h`],
      ...m.tasks.map((x) => [`${t(`maint.${x.key}`)} (${fmt(x.interval, 0)} h)`, isFinite(x.years) ? `${t('ui.inYears')} ${fmt(x.years, 1)} ${t('ui.years')}` : '—']),
      [t('ui.generatorRewind'), `~ ${m.generatorRewindYears} ${t('ui.years')}`],
      [t('ui.transformerLife'), `~ ${fmt(m.transformerLifeYears, 0)} ${t('ui.years')}`],
    ];
    out.push(el('div', { class: 'group-card' }, el('header', {}, `${t('ui.group')} ${i + 1} · ${turbineLabel(gr.turbine)}`), kvTable(rows)));
  });
  return out;
}

function comparePanel() {
  const out = [el('h2', {}, t('ui.compare')), el('p', { class: 'desc' }, t('ui.compareHint'))];
  if (state.config.groups.length > 1) {
    out.push(selectField('ui.group', String(state.compareGroup), state.config.groups.map((g, i) => ({ value: String(i), label: `${t('ui.group')} ${i + 1}` })), (v) => { state.compareGroup = +v; renderTab(); }));
  }
  const sc = el('canvas', { class: 'selchart' });
  out.push(el('h2', {}, t('ui.selectionChart')), el('p', { class: 'desc' }, t('ui.selectionHint')), sc);
  requestAnimationFrame(() => drawSelectionChart(sc, state.compareGroup));
  const res = compareTurbines(state.config, CATALOG, state.compareGroup);
  const table = el('table', { class: 'cmp' }, el('tr', {}, el('th', {}, t('ui.turbine')), el('th', {}, t('ui.delivered')), el('th', {}, 'η'), el('th', {}, '')));
  for (const r of res) {
    const status = r.ok ? el('span', { class: 'ok' }, '✓') : el('span', { class: 'ko', title: r.dangers.map((f) => t(`flags.${f.key}`, f.vars)).join('\n') }, '✕');
    table.append(el('tr', { class: r.ok ? '' : 'bad' },
      el('td', {}, status, ' ', el('b', {}, t(`types.${r.type}.name`)), r.dangers[0] ? el('div', { class: 'why' }, t(`flags.${r.dangers[0].key}`, r.dangers[0].vars)) : null, el('br'), el('span', { class: 'muted' }, `${pw(r.ratedPower)}${CATALOG.turbines.find((x) => x.id === r.id).reference ? ` · ${CATALOG.turbines.find((x) => x.id === r.id).reference}` : ''}`)),
      el('td', { class: 'n' }, fmtP(r.delivered)),
      el('td', { class: 'n' }, r.efficiency > 0 ? `${fmt(r.efficiency * 100, 1)}%` : '—'),
      el('td', {}, el('button', { type: 'button', onclick: () => {
        const g = state.config.groups[state.compareGroup];
        g.turbineId = r.id; g.generatorId = 'auto'; g.transformerId = 'auto';
        state.selection = { kind: 'turbine', group: state.compareGroup };
        schedule({ panel: true });
      } }, t('ui.use')))));
  }
  out.push(el('h2', {}, t('ui.compare')), table);
  return out;
}

// ---------- right panel: sheets and explained calculations ----------
function kvTable(rows) {
  return el('table', { class: 'kv' }, rows.filter(Boolean).map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, v))));
}
function calcBlock(s) {
  const vars = Object.entries(s.vars || {}).map(([k, [v, u]]) => `${k} = ${typeof v === 'number' ? fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 0.1 && v !== 0 ? 4 : Math.abs(v) < 10 ? 3 : 1) : v} ${u}`).join(' · ');
  const digits = Math.abs(s.value) < 0.1 && s.value !== 0 ? 4 : Math.abs(s.value) < 10 ? 3 : Math.abs(s.value) > 1e4 ? 0 : 2;
  return el('div', { class: 'calc' },
    el('div', { class: 't' }, el('span', {}, t(`calc.${s.id}.t`)), el('span', {}, `${fmt(s.value, digits)} ${s.unit}`)),
    el('div', { class: 'f' }, s.formula),
    vars ? el('div', { class: 'vars' }, vars) : null,
    el('div', { class: 'e' }, t(`calc.${s.id}.e`)));
}
function flagBlock(f) {
  return el('div', { class: `flag ${f.level}` }, (f.group != null ? `${t('ui.group')} ${f.group + 1} · ` : '') + t(`flags.${f.key}`, f.vars));
}
function sourcesBlock(ids) {
  return el('div', { class: 'sources' }, el('h2', {}, t('ui.sources')), el('ul', {}, ids.map((id) => {
    const s = SOURCES[id];
    if (!s) return null;
    return el('li', {}, s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.label) : s.label);
  })));
}
function stepsFor(list, ids) { return ids.map((id) => list.find((s) => s.id === id)).filter(Boolean).map(calcBlock); }
function swapSelect(kind, group) {
  const g = state.config.groups[group];
  if (kind === 'turbine') return selectField('ui.turbine', g.turbineId, turbineOptions(), (v) => { g.turbineId = v; g.generatorId = 'auto'; g.transformerId = 'auto'; schedule({ panel: true }); }, true);
  if (kind === 'generator') return selectField('ui.generator', g.generatorId ?? 'auto', generatorOptions(), (v) => { g.generatorId = v; schedule({ panel: true }); }, true);
  return selectField('ui.transformer', g.transformerId ?? 'auto', transformerOptions(), (v) => { g.transformerId = v; schedule({ panel: true }); }, true);
}

function renderInfo() {
  const r = state.result;
  const sel = state.selection;
  const box = $('#info');
  const out = [];
  const allFlags = [...r.flags, ...r.groups.flatMap((g, i) => g.flags.map((f) => ({ ...f, group: i })))];
  const order = { danger: 0, warn: 1, info: 2, pro: 3 };
  allFlags.sort((a, b) => order[a.level] - order[b.level]);

  if (!sel) {
    out.push(el('span', { class: 'pill' }, t(`plantTypes.${state.plantType}.name`)));
    out.push(el('h3', {}, presetName(PRESETS.find((p) => p.id === state.presetId)).split(' · ')[0]));
    out.push(el('p', { class: 'desc' }, t(`plantTypes.${state.plantType}.desc`)));
    out.push(el('div', { class: 'proscons' }, el('div', { class: 'p' }, t(`plantTypes.${state.plantType}.pros`)), el('div', { class: 'c' }, t(`plantTypes.${state.plantType}.cons`))));
    out.push(el('h2', {}, t('ui.alerts')));
    out.push(...(allFlags.length ? allFlags.map(flagBlock) : [el('div', { class: 'flag pro' }, t('ui.none'))]));
    out.push(energyFlow(r));
    out.push(el('h2', {}, t('ui.calculations')));
    out.push(...stepsFor(r.steps, ['grossHead', 'totalFlow', 'headLoss', 'netHead']));
    r.groups.forEach((g) => out.push(...stepsFor(g.steps, ['hydraulicPower', 'shaftPower', 'generatorOutput', 'transformerOutput'])));
    out.push(...stepsFor(r.steps, ['lineLoss', 'delivered', 'globalEfficiency']));
    out.push(sourcesBlock(PRESETS.find((p) => p.id === state.presetId).sources));
    box.replaceChildren(...out);
    return;
  }

  const kind = sel.kind;
  out.push(el('span', { class: 'pill' }, t('ui.sheet')));
  out.push(el('h3', {}, t(`components.${kind}.name`)));
  out.push(el('p', { class: 'desc' }, t(`components.${kind}.desc`)));
  const site = state.config.site;

  if (kind === 'reservoir' || kind === 'dam' || kind === 'tailrace') {
    const V = site.reservoirArea_km2 * 1e6 * Math.max(0, site.levelMax - site.levelMin);
    const Hmean = (site.levelMax + site.levelMin) / 2 - site.tailwaterLevel;
    const Ewh = (r.rho * G * V * Hmean * 0.88) / 3.6e9; // MWh, with ~88 % chain efficiency
    out.push(kvTable([
      [t('ui.upperLevel'), `${fmt(site.upperLevel, 1)} m`],
      [t('ui.tailwaterLevel'), `${fmt(site.tailwaterLevel, 1)} m`],
      [t('ui.reservoirArea'), `${fmt(site.reservoirArea_km2, 2)} km²`],
      ['V utile / usable', `${fmt(V / 1e6, 1)} hm³`],
      ['E stockée / stored (η ≈ 88 %)', fmtE(Ewh)],
      ['Autonomie / autonomy @ Pmax', r.capacity > 0 ? `${fmt(Ewh / r.capacity, 1)} h` : '—'],
    ]));
    out.push(el('div', { class: 'calc' },
      el('div', { class: 't' }, el('span', {}, 'E = ρ · g · V · H · η'), el('span', {}, fmtE(Ewh))),
      el('div', { class: 'e' }, t('components.reservoir.desc'))));
    out.push(...stepsFor(r.steps, ['grossHead']));
    out.push(sourcesBlock(PRESETS.find((p) => p.id === state.presetId).sources));
  } else if (kind === 'penstock') {
    const m = CATALOG.materials.find((x) => x.id === state.config.penstock.materialId);
    out.push(kvTable([
      [t('ui.material'), t(`materials.${m.id}`)],
      ['ε', `${m.roughness_mm} mm`], ['a', `${m.waveSpeed_ms} m/s`],
      [t('ui.length'), `${fmt(state.config.penstock.length, 0)} m`],
      [t('ui.diameter'), `${fmt(state.config.penstock.diameter, 2)} m`],
      [t('ui.penCount'), state.config.penstock.count],
    ]));
    out.push(...r.flags.filter((f) => ['highHeadLoss', 'lowHeadLoss', 'highVelocity', 'waterHammer'].includes(f.key)).map(flagBlock));
    out.push(el('h2', {}, t('ui.calculations')));
    out.push(...stepsFor(r.steps, ['velocity', 'reynolds', 'friction', 'headLoss', 'netHead', 'waterHammer']));
    out.push(sourcesBlock(m.sources));
  } else if (kind === 'powerhouse') {
    out.push(kvTable(r.groups.map((g, i) => [`${t('ui.group')} ${i + 1} · ${t(`types.${g.turbine.type}.name`)}`, `${g.running}/${g.count} · ${fmtP(g.output * g.running)}`])));
    out.push(el('h2', {}, t('ui.alerts')));
    out.push(...(allFlags.length ? allFlags.map(flagBlock) : [el('div', { class: 'flag pro' }, t('ui.none'))]));
  } else if (kind === 'line') {
    out.push(...stepsFor(r.steps, ['lineLoss', 'delivered', 'globalEfficiency']));
  } else {
    const gi = sel.group;
    const g = r.groups[gi];
    out.push(el('p', { class: 'muted' }, `${t('ui.group')} ${gi + 1} · ${g.running} ${t('ui.running')} ${t('ui.of')} ${g.count}`));
    out.push(swapSelect(kind, gi));
    if (kind === 'turbine') {
      const tb = g.turbine;
      const info = TYPE_INFO[tb.type];
      out.push(el('h3', {}, turbineLabel(tb)));
      out.push(tb.reference ? el('span', { class: 'pill' }, `${t('ui.reference')} : ${tb.reference}`) : el('span', { class: 'pill typ' }, t('ui.typical')));
      out.push(el('p', { class: 'desc' }, t(`types.${tb.type}.desc`)));
      out.push(el('div', { class: 'proscons' }, el('div', { class: 'p' }, t(`types.${tb.type}.pros`)), el('div', { class: 'c' }, t(`types.${tb.type}.cons`))));
      out.push(...g.flags.map(flagBlock));
      out.push(el('h2', {}, t('ui.characteristics')));
      out.push(kvTable([
        [t('ui.ratedPower'), fmtP(tb.ratedPower_MW)],
        [t('ui.ratedHead'), `${fmt(tb.ratedHead_m, 1)} m`],
        [t('ui.headRange'), `${tb.headRange_m[0]} – ${tb.headRange_m[1]} m`],
        [t('ui.ratedFlow'), `${fmt(g.Qr, 2)} m³/s`],
        [t('ui.peakEff'), `${fmt(tb.peakEfficiency * 100, 1)} %`],
        [t('ui.speed'), `${fmt(tb.ratedSpeed_rpm, 1)} tr/min`],
        tb.gearbox ? [t('ui.gearbox'), `× ${tb.gearbox}`] : null,
        [t('ui.runner'), `${fmt(tb.runnerDiameter_m, 2)} m`],
        tb.jets ? [t('ui.jets'), tb.jets] : null,
        tb.settingHeight_m != null ? [t('ui.setting'), `${tb.settingHeight_m} m`] : null,
        [`${t('maint.inspection')}`, `${fmt(tb.maintenance.inspection_h, 0)} h`],
        [`${t('maint.overhaul')}`, `${fmt(tb.maintenance.overhaul_h, 0)} h`],
      ]));
      out.push(el('h2', {}, t('ui.application')));
      out.push(kvTable([
        [t('ui.head'), `${info.head[0]} – ${info.head[1]} m`],
        [t('ui.power'), `${info.power[0]} – ${info.power[1]} MW`],
        [t('ui.peakEff'), `${fmt(info.peak[0] * 100, 0)} – ${fmt(info.peak[1] * 100, 0)} %`],
        info.ns[0] != null ? ['n_s', `${info.ns[0]} – ${info.ns[1]}`] : null,
      ]));
      out.push(el('h2', {}, t('ui.efficiencyCurve')));
      const cv = el('canvas', { class: 'curve' });
      out.push(cv);
      requestAnimationFrame(() => drawEfficiency(cv, tb, r.Hn / tb.ratedHead_m, g.opening));
      out.push(el('h2', {}, t('ui.calculations')));
      out.push(...stepsFor(g.steps, ['unitFlow', 'turbineEfficiency', 'hydraulicPower', 'shaftPower', 'specificSpeed', 'thoma', 'runaway']));
      out.push(sourcesBlock(tb.sources));
    } else if (kind === 'generator') {
      const gen = g.generator;
      out.push(el('h3', {}, gen.auto ? `${t('ui.auto')} · ${genLabel({ ...gen, reference: null })}` : genLabel(gen)));
      out.push(gen.reference ? el('span', { class: 'pill' }, `${t('ui.reference')} : ${gen.reference}`) : el('span', { class: 'pill typ' }, t('ui.typical')));
      out.push(...g.flags.filter((f) => ['speedMismatch', 'frequencyMismatch', 'generatorOverload', 'voltageMismatch'].includes(f.key)).map(flagBlock));
      out.push(kvTable([
        ['S', `${fmt(gen.ratedMVA, 1)} MVA`],
        [t('ui.powerFactor'), fmt(gen.powerFactor, 2)],
        ['P max', fmtP(gen.ratedMVA * gen.powerFactor)],
        [t('ui.poles'), gen.poles],
        [t('ui.frequency'), `${gen.frequency ?? state.config.frequency} Hz`],
        [t('ui.voltage'), `${gen.voltage_kV} kV`],
        [t('ui.peakEff'), `${fmt(gen.efficiency * 100, 1)} %`],
        gen.cooling ? [t('ui.cooling'), gen.cooling] : null,
        [t('ui.load'), `${fmt(g.genLoad * 100, 0)} %`],
      ]));
      out.push(el('h2', {}, t('ui.calculations')));
      out.push(...stepsFor(g.steps, ['syncSpeed', 'generatorOutput']));
      if (gen.sources) out.push(sourcesBlock(gen.sources));
    } else if (kind === 'transformer') {
      const tr = g.transformer;
      out.push(el('h3', {}, tr.auto ? `${t('ui.auto')} · ${trLabel(tr)}` : trLabel(tr)));
      out.push(el('span', { class: 'pill typ' }, t('ui.typical')));
      out.push(...g.flags.filter((f) => ['transformerOverload', 'fastAging', 'voltageMismatch'].includes(f.key)).map(flagBlock));
      out.push(kvTable([
        ['S', `${fmt(tr.ratedMVA, 1)} MVA`],
        [t('ui.ratio'), `${tr.lv_kV} / ${tr.hv_kV} kV`],
        [t('ui.noLoadLoss'), `${fmt(tr.noLoadLoss_pct, 3)} %`],
        [t('ui.loadLoss'), `${fmt(tr.loadLoss_pct, 2)} %`],
        tr.cooling ? [t('ui.cooling'), tr.cooling] : null,
        [t('ui.load'), `${fmt(g.trLoad * 100, 0)} %`],
      ]));
      out.push(el('h2', {}, t('ui.calculations')));
      out.push(...stepsFor(g.steps, ['transformerOutput', 'hotSpot', 'agingRate']));
      out.push(sourcesBlock(tr.sources ?? ['iec60076', 'typical']));
    }
  }
  box.replaceChildren(...out);
}

/** Waterfall of the power from the water to the grid: each bar is a loss. */
function energyFlow(r) {
  const Pavail = (r.rho * G * r.Q * r.Hg) / 1e6;
  if (Pavail <= 0) return el('div');
  const items = [
    ['fAvailable', Pavail, 'total'],
    ['fHeadLoss', Pavail - r.Phyd, 'loss'],
    ['fTurbine', r.Phyd - r.Pshaft, 'loss'],
    ['fGenerator', r.Pshaft - r.Pgen, 'loss'],
    ['fTransformer', r.Pgen - r.Ptr, 'loss'],
    ['fLine', r.lineLoss, 'loss'],
    ['fDelivered', r.delivered, 'out'],
  ];
  let left = 0;
  const rows = items.map(([key, v, kind]) => {
    const pct = (v / Pavail) * 100;
    // losses are drawn from the right end, so delivered + losses fill exactly 100 %
    const start = kind === 'loss' ? 100 - left - pct : 0;
    if (kind === 'loss') left += pct;
    const bar = el('div', { class: `wf-bar ${kind}`, style: `left:${kind === 'loss' ? start : 0}%;width:${Math.max(pct, 0.4)}%` });
    return el('div', { class: 'wf-row' },
      el('span', { class: 'wf-k' }, t(`ui.${key}`)),
      el('div', { class: 'wf-track' }, bar),
      el('span', { class: 'wf-v' }, `${fmtP(v)} · ${fmt(pct, 1)} %`));
  });
  return el('div', {}, el('h2', {}, t('ui.energyFlow')), el('p', { class: 'desc' }, t('ui.energyFlowHint')), ...rows);
}

/** Download rows as a CSV file that Excel opens directly (semicolon separator, UTF-8 BOM). */
function downloadCsv(name, header, rows) {
  const dec = (v) => (typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4).replace('.', getLanguage() === 'fr' ? ',' : '.') : `"${String(v ?? '').replace(/"/g, '""')}"`);
  const text = '\ufeff' + [header, ...rows].map((r) => r.map(dec).join(';')).join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
  document.body.append(a); a.click(); a.remove();
}

function exportSimulation() {
  const sr = state.simResult.series;
  const header = ['hour', 'day', 'hour_of_day', 'power_MW', 'pump_MW', 'level_m', 'turbine_flow_m3s', 'inflow_m3s', 'spill_m3s', 'price_EUR_MWh'];
  const rows = sr.t.map((k, i) => [k, Math.floor(k / 24) + 1, k % 24, sr.power[i], sr.pump[i], sr.level[i], sr.flow[i], sr.inflow[i], sr.spill[i], sr.price[i]]);
  downloadCsv(`simulation-${state.presetId}.csv`, header, rows);
}

function exportCalculations() {
  const r = state.result;
  const rows = [];
  const add = (scope, s) => rows.push([scope, t(`calc.${s.id}.t`), s.formula, s.value, s.unit, Object.entries(s.vars || {}).map(([k, [v, u]]) => `${k}=${typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v}${u}`).join(' ')]);
  r.steps.forEach((s) => add(t('ui.plantType'), s));
  r.groups.forEach((g, i) => g.steps.forEach((s) => add(`${t('ui.group')} ${i + 1} (${turbineLabel(g.turbine)})`, s)));
  downloadCsv(`calculs-${state.presetId}.csv`, ['scope', 'quantity', 'formula', 'value', 'unit', 'inputs'], rows);
}

/** Classic turbine selection chart: head vs flow per unit, log-log, one zone per family. */
const FAMILY_COLORS = { pelton: '#c0392b', turgo: '#e67e22', crossflow: '#8e6c3a', francis: '#2f7fb5', pumpTurbine: '#6c5ce7', deriaz: '#16a085', kaplan: '#27ae60', bulb: '#2c3e50', propeller: '#7f8c8d', screw: '#b7950b' };
function drawSelectionChart(c, gi) {
  const { ctx, w, h } = setupCanvas(c);
  const pad = { l: 40, r: 8, t: 8, b: 30 };
  const qMin = 0.05, qMax = 2000, hMin = 1, hMax = 2500;
  const X = (q) => pad.l + (Math.log10(q / qMin) / Math.log10(qMax / qMin)) * (w - pad.l - pad.r);
  const Y = (H) => h - pad.b - (Math.log10(H / hMin) / Math.log10(hMax / hMin)) * (h - pad.t - pad.b);
  const Qof = (P, H) => (P * 1e6) / (1000 * G * H * 0.9);
  ctx.font = '10px Segoe UI';
  ctx.strokeStyle = '#efece5'; ctx.fillStyle = '#7d8a94';
  for (const q of [0.1, 1, 10, 100, 1000]) { ctx.beginPath(); ctx.moveTo(X(q), pad.t); ctx.lineTo(X(q), h - pad.b); ctx.stroke(); ctx.fillText(String(q), X(q) - 6, h - pad.b + 12); }
  for (const H of [1, 10, 100, 1000]) { ctx.beginPath(); ctx.moveTo(pad.l, Y(H)); ctx.lineTo(w - pad.r, Y(H)); ctx.stroke(); ctx.fillText(`${H} m`, 2, Y(H) + 3); }
  ctx.fillText(t('ui.flowPerUnit'), w / 2 - 50, h - 4);
  // iso-power lines
  ctx.setLineDash([3, 3]); ctx.strokeStyle = '#cfc9bd';
  for (const P of [0.1, 1, 10, 100, 1000]) {
    ctx.beginPath(); ctx.moveTo(X(Qof(P, hMax)), Y(hMax)); ctx.lineTo(X(Math.min(Qof(P, hMin), qMax * 10)), Y(hMin)); ctx.stroke();
    const Hl = Math.min(hMax / 2, Math.max(2, (P * 1e6) / (1000 * G * qMax * 0.9) * 4));
    ctx.fillStyle = '#a9a294'; ctx.fillText(`${P} MW`, X(Qof(P, Hl * 3)) + 2, Y(Hl * 3));
  }
  ctx.setLineDash([]);
  // family zones: head range × power range → polygon in (Q, H)
  for (const [type, info] of Object.entries(TYPE_INFO)) {
    const [h0, h1] = info.head, [p0, p1] = info.power;
    const pts = [[Qof(p0, h0), h0], [Qof(p1, h0), h0], [Qof(p1, h1), h1], [Qof(p0, h1), h1]];
    ctx.fillStyle = FAMILY_COLORS[type] + '22'; ctx.strokeStyle = FAMILY_COLORS[type] + 'aa';
    ctx.beginPath(); pts.forEach(([q, H], i) => (i ? ctx.lineTo(X(q), Y(H)) : ctx.moveTo(X(q), Y(H)))); ctx.closePath(); ctx.fill(); ctx.stroke();
    const qc = Math.sqrt(Qof(p0, Math.sqrt(h0 * h1)) * Qof(p1, Math.sqrt(h0 * h1)));
    ctx.fillStyle = FAMILY_COLORS[type]; ctx.font = '600 10px Segoe UI';
    ctx.fillText(t(`types.${type}.name`).split(' ')[0], X(qc) - 14, Y(Math.sqrt(h0 * h1)));
    ctx.font = '10px Segoe UI';
  }
  // catalog machines
  for (const tb of CATALOG.turbines) {
    const q = Qof(tb.ratedPower_MW, tb.ratedHead_m);
    ctx.fillStyle = FAMILY_COLORS[tb.type]; ctx.beginPath(); ctx.arc(X(q), Y(tb.ratedHead_m), 2.5, 0, Math.PI * 2); ctx.fill();
  }
  // current unit
  const g = state.result.groups[gi];
  if (g && g.Qunit > 0 && state.result.Hn > 0) {
    ctx.fillStyle = '#b23a2e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(X(g.Qunit), Y(state.result.Hn), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
  }
}

// ---------- charts ----------
function setupCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  c.width = w * dpr; c.height = h * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}

function drawEfficiency(c, tb, h, opening) {
  const { ctx, w, h: H } = setupCanvas(c);
  const pad = { l: 34, r: 8, t: 8, b: 22 };
  const X = (a) => pad.l + (a / 1.1) * (w - pad.l - pad.r);
  const Y = (e) => H - pad.b - e * (H - pad.t - pad.b);
  ctx.strokeStyle = '#dcd8cf'; ctx.fillStyle = '#7d8a94'; ctx.font = '10px Segoe UI'; ctx.lineWidth = 1;
  for (const e of [0, 0.25, 0.5, 0.75, 1]) { ctx.beginPath(); ctx.moveTo(pad.l, Y(e)); ctx.lineTo(w - pad.r, Y(e)); ctx.stroke(); ctx.fillText(`${e * 100}%`, 2, Y(e) + 3); }
  for (const a of [0, 0.25, 0.5, 0.75, 1]) ctx.fillText(`${a * 100}%`, X(a) - 8, H - 6);
  const curve = (hh, color, dash = []) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash(dash); ctx.beginPath();
    let started = false;
    for (let a = 0; a <= 1.1; a += 0.005) {
      const e = turbineEfficiency(tb, a, hh);
      if (e <= 0) { started = false; continue; }
      if (!started) { ctx.moveTo(X(a), Y(e)); started = true; } else ctx.lineTo(X(a), Y(e));
    }
    ctx.stroke(); ctx.setLineDash([]);
  };
  curve(1, '#9fb7c9', [4, 3]);
  curve(h, '#2f7fb5');
  const e = turbineEfficiency(tb, opening, h);
  ctx.fillStyle = '#b23a2e'; ctx.beginPath(); ctx.arc(X(opening), Y(e), 4, 0, Math.PI * 2); ctx.fill();
  const p = typeParams(tb);
  ctx.fillStyle = '#7d8a94'; ctx.fillText(`a_min ${Math.round(p.qmin * 100)}%`, X(p.qmin) + 2, Y(0.08));
}

function drawTimeChart(c) {
  const sr = state.simResult.series;
  const { ctx, w, h } = setupCanvas(c);
  const pad = { l: 40, r: 40, t: 8, b: 18 };
  const n = sr.t.length;
  const X = (i) => pad.l + (i / Math.max(1, n - 1)) * (w - pad.l - pad.r);
  const pMax = Math.max(1, ...sr.power), pMin = Math.min(0, ...sr.power);
  const lMax = Math.max(...sr.level, state.config.site.levelMax), lMin = Math.min(...sr.level, state.config.site.levelMin);
  const YP = (p) => h - pad.b - ((p - pMin) / (pMax - pMin)) * (h - pad.t - pad.b);
  const YL = (l) => h - pad.b - ((l - lMin) / Math.max(0.01, lMax - lMin)) * (h - pad.t - pad.b);
  ctx.font = '10px Segoe UI'; ctx.fillStyle = '#7d8a94'; ctx.strokeStyle = '#efece5';
  for (let d = 0; d <= n; d += 24) { ctx.beginPath(); ctx.moveTo(X(d), pad.t); ctx.lineTo(X(d), h - pad.b); ctx.stroke(); }
  ctx.fillText(fmt(pMax, 0), 2, YP(pMax) + 8); ctx.fillText(fmt(pMin, 0), 2, YP(pMin));
  ctx.fillText(fmt(lMax, 1), w - pad.r + 2, YL(lMax) + 8); ctx.fillText(fmt(lMin, 1), w - pad.r + 2, YL(lMin));
  if (pMin < 0) { ctx.strokeStyle = '#cfc9bd'; ctx.beginPath(); ctx.moveTo(pad.l, YP(0)); ctx.lineTo(w - pad.r, YP(0)); ctx.stroke(); }
  ctx.fillStyle = 'rgba(201,138,27,0.35)';
  sr.power.forEach((p, i) => { const x = X(i); ctx.fillRect(x, Math.min(YP(p), YP(0)), Math.max(1, (w - pad.l - pad.r) / n), Math.abs(YP(p) - YP(0))); });
  ctx.strokeStyle = '#2f7fb5'; ctx.lineWidth = 2; ctx.beginPath();
  sr.level.forEach((l, i) => (i ? ctx.lineTo(X(i), YL(l)) : ctx.moveTo(X(i), YL(l))));
  ctx.stroke();
  const k = state.timeIndex;
  ctx.strokeStyle = '#b23a2e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(k), pad.t); ctx.lineTo(X(k), h - pad.b); ctx.stroke();
}

// ---------- timeline playback ----------
let playTimer = null;
function renderTimeline() {
  const show = state.tab === 'time';
  $('#timeline').hidden = !show;
  if (!show) { stopPlay(); scene.setLevel(state.config.site.upperLevel, state.config.site); return; }
  const n = state.simResult.series.t.length;
  const sl = $('#time-slider');
  sl.max = n - 1;
  state.timeIndex = Math.min(state.timeIndex, n - 1);
  sl.value = state.timeIndex;
  showHour(state.timeIndex);
}
function showHour(k) {
  const sr = state.simResult.series;
  state.timeIndex = k;
  const day = Math.floor(k / 24) + 1, hr = k % 24;
  $('#time-readout').textContent = `${t('ui.dayShort')}${day} ${String(hr).padStart(2, '0')}h · ${fmtP(sr.power[k])} · ${fmt(sr.level[k], 2)} m · ${fmt(sr.flow[k], 0)} m³/s`;
  scene.setLevel(sr.level[k], state.config.site);
  const cap = state.result.capacity || 1;
  scene.setRunning(Math.max(0, sr.power[k]) / cap > 0.001 || sr.pump[k] > 0 ? 1 : 0);
  const c = document.querySelector('#tab-body canvas.chart');
  if (c) drawTimeChart(c);
}
function stopPlay() { clearInterval(playTimer); playTimer = null; $('#play').textContent = '▶'; scene.setRunning(1); }
$('#time-slider').addEventListener('input', (e) => showHour(+e.target.value));
$('#play').addEventListener('click', () => {
  if (playTimer) return stopPlay();
  $('#play').textContent = '❚❚';
  playTimer = setInterval(() => {
    const n = state.simResult.series.t.length;
    const k = (state.timeIndex + 1) % n;
    $('#time-slider').value = k;
    showHour(k);
  }, 120);
});

$('#lang-select').addEventListener('change', (e) => { setLanguage(e.target.value); renderAll(); });

setLanguage(getLanguage());
const params = new URLSearchParams(location.search);
if (params.get('lang')) setLanguage(params.get('lang'));
loadPreset(PRESETS.some((p) => p.id === params.get('plant')) ? params.get('plant') : state.presetId);
if (params.get('select')) {
  const [kind, group] = params.get('select').split(':');
  state.selection = { kind, group: group != null ? +group : undefined };
  setTimeout(() => { scene.highlight(state.selection); scene.focus(state.selection); renderInfo(); }, 1500);
}
