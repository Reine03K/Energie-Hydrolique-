// Simulation page: the plant runs hour by hour; the 3D view, the readout and the chart move together.
import { state, recompute, subscribe, setTime, liveValues } from '../app/state.js';
import { el, fill, fmt, fmtP, fmtE, splitP, turbineLabel, plantName } from '../app/format.js';
import { t, LANGUAGES, getLanguage } from '../i18n/index.js';
import { numField, selectField, drawTimeChart, C } from '../ui/blocks.js';
import { getLandscape } from '../app/scenes.js';
import { go } from '../app/router.js';

let root = null, unsub = null, timer = null, speed = 4, hover = null, chartGeo = null;

export function mount(container) {
  if (state.timeIndex == null) state.timeIndex = 0;
  root = el('section', { class: 'v-sim' });
  const stage = el('div', { class: 'sim-stage' });
  root.append(
    el('aside', { class: 'sim-ctrl', id: 'sim-ctrl' }),
    el('div', { class: 'sim-main' },
      el('div', { class: 'sim-top' }, stage, el('div', { class: 'sim-readout', id: 'sim-readout' })),
      el('div', { class: 'transport', id: 'transport' }),
      el('div', { class: 'chart-box' }, el('canvas', { class: 'timechart', id: 'timechart' }), el('div', { class: 'chart-tip', id: 'chart-tip', hidden: true })),
      el('div', { class: 'totals', id: 'totals' }),
      el('div', { class: 'maint-grid', id: 'maint' })));
  container.append(root);
  const L = getLandscape();
  L.mount(stage);
  L.onNavigate = (route) => go(`/equipment/${route}`);
  L.onHover = null;
  L.showPins(false);
  if (L.views) L.setView('overview', true);
  renderControls();
  renderTransport();
  full();
  const cv = root.querySelector('#timechart');
  cv.addEventListener('pointermove', (e) => { const k = idxAt(e); hover = k; drawChart(); tip(e, k); });
  cv.addEventListener('pointerleave', () => { hover = null; drawChart(); root.querySelector('#chart-tip').hidden = true; });
  cv.addEventListener('pointerdown', (e) => { const k = idxAt(e); if (k != null) { stop(); setTime(k); } });
  unsub = subscribe((why) => { if (why === 'time') live(); else { if (why === 'preset') renderControls(); full(); } });
  window.addEventListener('resize', drawChart);
}

export function unmount() {
  stop();
  unsub?.(); unsub = null;
  window.removeEventListener('resize', drawChart);
  const L = getLandscape();
  L.unmount(); L.showPins(state.pinsOn);
  state.timeIndex = null;
  root?.remove(); root = null;
}

function idxAt(e) {
  if (!chartGeo) return null;
  const r = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - r.left;
  const { pad, n, w } = chartGeo;
  const k = Math.round(((x - pad.l) / (w - pad.l - pad.r)) * (n - 1));
  return k >= 0 && k < n ? k : null;
}

function tip(e, k) {
  const box = root.querySelector('#chart-tip');
  if (k == null) { box.hidden = true; return; }
  const sr = state.simResult.series;
  box.hidden = false;
  fill(box, el('b', {}, stamp(k)), el('span', {}, `P ${fmtP(sr.power[k] - sr.pump[k])}`), el('span', {}, `${t('ui.chartLevel')} ${fmt(sr.level[k], 2)} m`), el('span', {}, `${sr.price[k]} €/MWh`));
  const r = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - r.left;
  box.style.left = `${Math.min(r.width - 170, x + 14)}px`;
}

const stamp = (k) => `${t('ui.dayShort')}${Math.floor(k / 24) + 1} · ${String(k % 24).padStart(2, '0')}:00`;

function play() {
  if (timer) return;
  timer = setInterval(() => {
    const n = state.simResult.series.t.length;
    setTime((state.timeIndex + 1) % n);
  }, 1000 / speed);
  renderTransport();
}
function stop() { clearInterval(timer); timer = null; if (root) renderTransport(); }

function renderTransport() {
  const n = state.simResult.series.t.length;
  const box = root.querySelector('#transport');
  const sl = el('input', { type: 'range', min: 0, max: n - 1, value: state.timeIndex, id: 'time-slider' });
  sl.addEventListener('input', () => { stop(); setTime(+sl.value); });
  fill(box, 
    el('button', { type: 'button', class: 'play', onclick: () => (timer ? stop() : play()), 'aria-label': timer ? t('ui.pause') : t('ui.play') }, timer ? '❚❚' : '▶'),
    el('div', { class: 'seg' }, [1, 4, 12, 48].map((s) => el('button', { type: 'button', class: s === speed ? 'on' : '', onclick: () => { speed = s; if (timer) { stop(); play(); } else renderTransport(); } }, `×${s}`))),
    sl,
    el('output', { id: 'stamp' }, stamp(state.timeIndex)));
}

function full() {
  if (!root) return;
  const L = getLandscape();
  L.build(state.config, state.result);
  renderTotals();
  renderMaint();
  live();
}

function live() {
  if (!root) return;
  const lv = liveValues();
  const L = getLandscape();
  L.setLive({ levelFrac: lv.levelFrac, powerFrac: lv.powerFrac, flowFrac: lv.flowFrac, spill: lv.spillFrac ?? 0, running: lv.running });
  const sr = state.simResult.series, k = state.timeIndex;
  const net = sr.power[k] - sr.pump[k];
  const [v, u] = splitP(net);
  const mode = sr.pump[k] > 0 ? t('ui.pumping') : sr.power[k] > 0.001 ? t('ui.generating') : t('ui.stopped');
  const m = (label, val, unit, cls = '') => el('div', { class: `metric ${cls}` }, el('span', {}, label), el('b', {}, val, el('small', {}, unit)));
  fill(root.querySelector('#sim-readout'), 
    el('p', { class: 'eyebrow' }, stamp(k)),
    el('div', { class: `big ${net < 0 ? 'neg' : ''}` }, el('strong', {}, v), el('span', {}, u)),
    el('p', { class: `mode ${sr.pump[k] > 0 ? 'pump' : sr.power[k] > 0.001 ? 'gen' : 'off'}` }, el('i'), mode),
    el('div', { class: 'metrics' },
      m(t('ui.chartLevel'), fmt(sr.level[k], 2), ' m', 'water'),
      m(t('ui.flow'), fmt(sr.flow[k], 0), ' m³/s', 'water'),
      m(t('ui.inflow'), fmt(sr.inflow[k], 0), ' m³/s'),
      m(t('ui.spill'), fmt(sr.spill[k], 0), ' m³/s', sr.spill[k] > 0 ? 'bad' : ''),
      m(t('ui.price'), fmt(sr.price[k], 0), ' €/MWh')));
  const sl = root.querySelector('#time-slider'); if (sl) sl.value = k;
  const st = root.querySelector('#stamp'); if (st) st.textContent = stamp(k);
  drawChart();
}

function drawChart() {
  const cv = root?.querySelector('#timechart');
  if (!cv) return;
  chartGeo = drawTimeChart(cv, state.simResult.series, state.config.site, state.timeIndex, hover);
}

function renderTotals() {
  const T = state.simResult.totals;
  const yf = 8760 / T.hours;
  const tile = (k, v, cls = '') => el('div', { class: `total ${cls}` }, el('span', {}, k), el('b', {}, v));
  const items = [
    tile(t('ui.energy'), fmtE(T.energy_MWh), 'amber'),
    tile(`${t('ui.energy')} · ${t('ui.yearly')}`, fmtE(T.energy_MWh * yf)),
    tile(t('ui.capacityFactor'), `${fmt(T.capacityFactor * 100, 0)} %`),
    tile(t('ui.revenue'), `${fmt(T.margin / 1000, 0)} k€`),
    tile(t('ui.spilled'), `${fmt(T.spilled_hm3, 1)} hm³`, T.spilled_hm3 > 0.05 ? 'bad' : ''),
    tile(t('ui.finalLevel'), `${fmt(T.finalLevel, 1)} m`, 'water'),
  ];
  if (T.pumpEnergy_MWh > 0) items.push(tile(t('ui.pumpEnergy'), fmtE(T.pumpEnergy_MWh), 'water'), tile(t('ui.cycleEff'), `${fmt(T.cycleEfficiency * 100, 0)} %`));
  fill(root.querySelector('#totals'), ...items);
}

function renderMaint() {
  const box = root.querySelector('#maint');
  fill(box, el('h3', { class: 'eyebrow' }, t('ui.maintenance')), ...state.maint.map((m, i) => {
    const gr = state.result.groups[i];
    const next = m.tasks.filter((x) => isFinite(x.years)).sort((a, b) => a.years - b.years);
    return el('button', { type: 'button', class: 'mcard', onclick: () => go(`/equipment/turbine/${i}`) },
      el('header', {}, el('b', {}, `${t('ui.group')} ${i + 1}`), el('span', {}, turbineLabel(gr.turbine))),
      el('dl', { class: 'kv' },
        el('dt', {}, `${t('ui.hours')} / ${t('ui.perYear')}`), el('dd', {}, `${fmt(m.hoursYear, 0)} h`),
        el('dt', {}, `${t('ui.starts')} / ${t('ui.perYear')}`), el('dd', {}, fmt(m.startsYear, 0)),
        el('dt', {}, t('ui.stress')), el('dd', {}, `× ${fmt(m.stress, 2)}`),
        ...next.flatMap((x) => [el('dt', {}, t(`maint.${x.key}`)), el('dd', {}, `${t('ui.every')} ${fmt(x.years, 1)} ${t('ui.years')}`)])));
  }));
}

function renderControls() {
  const s = state.sim;
  const ch = () => { stop(); recompute(); };
  const box = root.querySelector('#sim-ctrl');
  fill(box, 
    el('p', { class: 'eyebrow' }, t('ui.timeSim')),
    el('h2', {}, plantName(state.presetId)),
    selectField(t('ui.strategy'), s.strategy, Object.keys(LANGUAGES.en.strategies).map((k) => ({ value: k, label: t(`strategies.${k}`) })), (v) => {
      s.strategy = v;
      if (v === 'tidal' && !s.tide) s.tide = { mean: 0, amplitude: 4, startHead: 3, stopHead: 1, sluiceCoeff: 9000 };
      renderControls(); ch();
    }),
    numField(t('ui.days'), s, 'days', { step: 1, min: 1, max: 365, slider: [1, 60, 1], onChange: ch }),
    s.strategy !== 'tidal' ? numField(t('ui.inflowMean'), s, 'inflow.mean', { unit: 'm³/s', step: 1, min: 0, onChange: ch }) : null,
    numField(t('ui.pricePeak'), s, 'prices.peak', { unit: '€', step: 5, onChange: ch }),
    numField(t('ui.priceOff'), s, 'prices.offpeak', { unit: '€', step: 5, onChange: ch }),
    el('div', { class: 'legend' },
      el('span', { class: 'lg amber' }, t('ui.chartPower')), el('span', { class: 'lg water' }, t('ui.chartLevel')), el('span', { class: 'lg band' }, t('ui.peakHours'))),
    el('div', { class: 'btns' },
      el('button', { type: 'button', class: 'btn ghost', onclick: exportSimulation }, t('ui.exportCsv')),
      el('button', { type: 'button', class: 'btn ghost', onclick: exportCalculations }, t('ui.exportPoint'))));
}

function downloadCsv(name, header, rows) {
  const dec = (v) => (typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4).replace('.', getLanguage() === 'fr' ? ',' : '.') : `"${String(v ?? '').replace(/"/g, '""')}"`);
  const text = '﻿' + [header, ...rows].map((r) => r.map(dec).join(';')).join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
  document.body.append(a); a.click(); a.remove();
}
export function exportSimulation() {
  const sr = state.simResult.series;
  const header = ['hour', 'day', 'hour_of_day', 'power_MW', 'pump_MW', 'level_m', 'turbine_flow_m3s', 'inflow_m3s', 'spill_m3s', 'price_EUR_MWh'];
  downloadCsv(`simulation-${state.presetId}.csv`, header, sr.t.map((k, i) => [k, Math.floor(k / 24) + 1, k % 24, sr.power[i], sr.pump[i], sr.level[i], sr.flow[i], sr.inflow[i], sr.spill[i], sr.price[i]]));
}
export function exportCalculations() {
  const r = state.result;
  const rows = [];
  const add = (scope, s) => rows.push([scope, t(`calc.${s.id}.t`), s.formula, s.value, s.unit, Object.entries(s.vars || {}).map(([k, [v, u]]) => `${k}=${typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v}${u}`).join(' ')]);
  r.steps.forEach((s) => add(t('ui.plantType'), s));
  r.groups.forEach((g, i) => g.steps.forEach((s) => add(`${t('ui.group')} ${i + 1} (${turbineLabel(g.turbine)})`, s)));
  downloadCsv(`calculs-${state.presetId}.csv`, ['scope', 'quantity', 'formula', 'value', 'unit', 'inputs'], rows);
}

export { C };
