// 3D page: the plant in its valley, live readouts, parameters, energy chain.
import { state, recompute, subscribe, liveValues, CATALOG, PRESETS } from '../app/state.js';
import { el, fill, fmt, fmtP, splitP, turbineLabel, genLabel, trLabel } from '../app/format.js';
import { t, LANGUAGES } from '../i18n/index.js';
import { numField, selectField, energyChain, allFlags, flagBlock } from '../ui/blocks.js';
import { getLandscape } from '../app/scenes.js';
import { go } from '../app/router.js';

let unsub = null, root = null, controlsTarget = null;
const open = { site: true, penstock: false, groups: true, grid: false };

export function turbineOptions() {
  const byType = {};
  for (const tb of CATALOG.turbines) (byType[tb.type] ||= []).push(tb);
  return Object.entries(byType).map(([type, list]) => ({
    group: t(`types.${type}.name`),
    items: list.map((tb) => ({ value: tb.id, label: `${turbineLabel(tb)}${tb.reference ? ` · ${tb.reference}` : ''} · ${tb.headRange_m[0]}-${tb.headRange_m[1]} m` })),
  }));
}
export const generatorOptions = () => [{ value: 'auto', label: t('ui.auto') }, ...CATALOG.generators.map((g) => ({ value: g.id, label: `${genLabel(g)}${g.reference ? ` · ${g.reference}` : ''}` }))];
export const transformerOptions = () => [{ value: 'auto', label: t('ui.auto') }, ...CATALOG.transformers.map((x) => ({ value: x.id, label: trLabel(x) }))];

export function mount(container) {
  controlsTarget = null;
  root = el('section', { class: 'v-plant' });
  const stage = el('div', { class: 'stage' });
  root.append(stage,
    el('aside', { class: 'dock dock-left', id: 'dock-left' }),
    el('aside', { class: 'dock dock-right', id: 'dock-right' }),
    el('div', { class: 'viewbar', id: 'viewbar' }),
    el('footer', { class: 'chain-wrap', id: 'chain' }));
  container.append(root);
  const L = getLandscape();
  L.mount(stage);
  L.onNavigate = (route) => go(`/equipment/${route}`);
  L.onHover = (kind) => { L.highlightPin(kind); root.querySelectorAll('.chain-node').forEach((n, i) => n.classList.toggle('hot', ['reservoir', 'penstock', 'turbine', 'generator', 'transformer', 'line'][i] === kind)); };
  renderControls();
  renderViewbar();
  refresh();
  unsub = subscribe((why) => { if (why === 'preset') renderControls(); refresh(); });
}

export function unmount() {
  unsub?.(); unsub = null;
  getLandscape().unmount();
  root?.remove(); root = null;
}

function refresh() {
  if (!root) return;
  const r = state.result;
  const L = getLandscape();
  L.build(state.config, r);
  const lv = liveValues();
  L.setLive({ levelFrac: lv.levelFrac, powerFrac: lv.powerFrac, flowFrac: lv.flowFrac, spill: lv.spillFrac ?? 0, running: lv.running });
  L.showFlows(state.flowsOn); L.showPins(state.pinsOn);
  const g0 = r.groups[0];
  L.setPinTexts({
    reservoir: [t('components.reservoir.name'), `${fmt(lv.level, 1)} m`],
    dam: [t('components.dam.name'), `Hg ${fmt(r.Hg, 0)} m`],
    penstock: [t('components.penstock.name'), `${fmt(r.velocity, 1)} m/s`],
    turbine: [t('components.turbine.name'), g0 ? `${t(`types.${g0.turbine.type}.name`)} · ${fmtP(r.Pshaft)}` : ''],
    generator: [t('components.generator.name'), fmtP(r.Pgen)],
    transformer: [t('components.transformer.name'), g0 ? `${fmt(g0.trLoad * 100, 0)} %` : ''],
    line: [t('components.line.name'), fmtP(r.delivered)],
  });
  renderReadouts();
  fill(root.querySelector('#chain'), energyChain(r, { onGo: (route) => go(`/equipment/${route}`), onHover: (k) => L.highlightPin(k) }));
}

function renderViewbar() {
  const L = getLandscape();
  const views = [['overview', 'ui.vOverview'], ['dam', 'ui.vDam'], ['penstock', 'ui.vPenstock'], ['powerhouse', 'ui.vPowerhouse'], ['grid', 'ui.vGrid']];
  const bar = root.querySelector('#viewbar');
  const btns = views.map(([v, k]) => el('button', { type: 'button', class: v === 'overview' ? 'on' : '', onclick: (e) => { L.setView(v); bar.querySelectorAll('.cam').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, t(k)));
  btns.forEach((b) => b.classList.add('cam'));
  const tog = (key, label) => el('button', { type: 'button', class: `tog ${state[key] ? 'on' : ''}`, onclick: (e) => { state[key] = !state[key]; e.currentTarget.classList.toggle('on', state[key]); L.showFlows(state.flowsOn); L.showPins(state.pinsOn); } }, el('i'), t(label));
  const panels = el('button', { type: 'button', class: 'tog on', onclick: (e) => { const on = root.classList.toggle('no-docks'); e.currentTarget.classList.toggle('on', !on); } }, el('i'), t('ui.panels'));
  fill(bar, el('div', { class: 'seg' }, btns), el('div', { class: 'seg' }, tog('flowsOn', 'ui.flows'), tog('pinsOn', 'ui.pins'), panels), el('span', { class: 'hint' }, t('ui.dragHint')));
}

function renderReadouts() {
  const r = state.result;
  const box = root.querySelector('#dock-right');
  const [v, u] = splitP(r.delivered);
  const load = r.capacity > 0 ? r.delivered / r.capacity : 0;
  const flags = allFlags(r).filter((f) => f.level !== 'pro');
  const good = allFlags(r).filter((f) => f.level === 'pro');
  const m = (k, val, unit) => el('div', { class: 'metric' }, el('span', {}, k), el('b', {}, val, el('small', {}, unit)));
  fill(box, [
    el('p', { class: 'eyebrow' }, t('ui.production')),
    el('div', { class: 'big' }, el('strong', {}, v), el('span', {}, u)),
    el('div', { class: 'loadbar', title: `${fmt(load * 100, 0)} %` }, el('i', { style: `width:${Math.min(100, load * 100).toFixed(1)}%` }), el('span', {}, `${fmt(load * 100, 0)} % ${t('ui.of')} ${fmtP(r.capacity)}`)),
    el('div', { class: 'metrics' },
      m(t('ui.efficiency'), fmt(r.etaGlobal * 100, 1), ' %'),
      m(t('ui.flow'), fmt(r.Q, r.Q < 10 ? 2 : 0), ' m³/s'),
      m(t('ui.grossHead'), fmt(r.Hg, 1), ' m'),
      m(t('ui.netHead'), fmt(r.Hn, 1), ' m'),
      m(t('ui.annual'), fmt(state.simResult.totals.energy_MWh * 8760 / state.simResult.totals.hours / 1000, 0), ' GWh'),
      m(t('ui.units'), r.groups.reduce((a, g) => a + g.running, 0), ` / ${r.groups.reduce((a, g) => a + g.count, 0)}`)),
    el('p', { class: 'eyebrow' }, `${t('ui.alerts')} · ${flags.length}`),
    el('div', { class: 'flags' }, flags.length ? flags.slice(0, 4).map(flagBlock) : good.slice(0, 1).map(flagBlock).concat(flags.length ? [] : [el('div', { class: 'flag pro' }, el('b', {}, '+'), el('span', {}, t('ui.none')))])),
    flags.length > 4 ? el('p', { class: 'muted small' }, t('ui.moreAlerts', { n: flags.length - 4 })) : null,
  ].filter(Boolean));
}

function section(key, title, body) {
  const d = el('details', { class: 'sec', open: open[key] || null });
  d.addEventListener('toggle', () => { open[key] = d.open; });
  d.append(el('summary', {}, title), el('div', { class: 'sec-b' }, body));
  return d;
}

/** Parameter panel. target: element to render into (the settings drawer of the home page), else the left dock. */
export function renderControls(target) {
  if (target !== undefined) controlsTarget = target;
  const box = controlsTarget || root?.querySelector('#dock-left');
  if (!box) return;
  const c = state.config;
  const ch = () => recompute();
  const site = [
    numField(t('ui.upperLevel'), c, 'site.upperLevel', { unit: 'm', step: 0.5, slider: [c.site.levelMin, c.site.levelMax, 0.1], onChange: ch }),
    numField(t('ui.tailwaterLevel'), c, 'site.tailwaterLevel', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.levelMin'), c, 'site.levelMin', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.levelMax'), c, 'site.levelMax', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.reservoirArea'), c, 'site.reservoirArea_km2', { unit: 'km²', step: 0.1, min: 0.001, onChange: ch }),
  ];
  const pen = [
    selectField(t('ui.material'), c.penstock.materialId, CATALOG.materials.map((m) => ({ value: m.id, label: t(`materials.${m.id}`) })), (v) => { c.penstock.materialId = v; ch(); }),
    numField(t('ui.length'), c, 'penstock.length', { unit: 'm', step: 10, min: 1, onChange: ch }),
    numField(t('ui.diameter'), c, 'penstock.diameter', { unit: 'm', step: 0.1, min: 0.1, slider: [0.3, 14, 0.1], onChange: ch }),
    numField(t('ui.penCount'), c, 'penstock.count', { step: 1, min: 1, onChange: ch }),
    numField(t('ui.closureTime'), c, 'penstock.closureTime_s', { unit: 's', step: 1, min: 0.5, onChange: ch }),
  ];
  const groups = c.groups.map((g, i) => {
    const card = el('div', { class: 'gcard' });
    card.append(el('header', {}, el('b', {}, `${t('ui.group')} ${String(i + 1).padStart(2, '0')}`),
      el('button', { type: 'button', class: 'link', onclick: () => go(`/equipment/turbine/${i}`) }, `${t('ui.openSheet')} →`),
      c.groups.length > 1 ? el('button', { type: 'button', class: 'link danger', onclick: () => { c.groups.splice(i, 1); renderControls(); ch(); } }, '×') : null));
    card.append(selectField(t('ui.turbine'), g.turbineId, turbineOptions(), (v) => { g.turbineId = v; g.generatorId = 'auto'; g.transformerId = 'auto'; renderControls(); ch(); }));
    card.append(numField(t('ui.units'), g, 'count', { step: 1, min: 1, onChange: ch }));
    g.opening ??= 1;
    const op = { v: Math.round(g.opening * 100) };
    card.append(numField(t('ui.opening'), op, 'v', { unit: '%', step: 1, min: 0, max: 110, slider: [0, 110, 1], onChange: (v) => { g.opening = v / 100; ch(); } }));
    card.append(selectField(t('ui.generator'), g.generatorId ?? 'auto', generatorOptions(), (v) => { g.generatorId = v; ch(); }));
    card.append(selectField(t('ui.transformer'), g.transformerId ?? 'auto', transformerOptions(), (v) => { g.transformerId = v; ch(); }));
    return card;
  });
  groups.push(el('button', { type: 'button', class: 'btn ghost', onclick: () => { const last = c.groups[c.groups.length - 1]; c.groups.push({ turbineId: last.turbineId, count: 1, opening: 0.9, generatorId: 'auto', transformerId: 'auto' }); renderControls(); ch(); } }, t('ui.addGroup')));
  const grid = [
    numField(t('ui.frequency'), c, 'frequency', { unit: 'Hz', step: 10, min: 50, max: 60, onChange: ch }),
    numField(t('ui.lineLength'), c, 'line.length_km', { unit: 'km', step: 1, min: 0, onChange: ch }),
    numField(t('ui.waterTemp'), c, 'waterTemp', { unit: '°C', step: 1, onChange: ch }),
    numField(t('ui.ambientTemp'), c, 'ambientTemp', { unit: '°C', step: 1, onChange: ch }),
  ];
  fill(box, 
    el('p', { class: 'eyebrow' }, t('ui.params')),
    selectField(t('ui.plantType'), state.plantType, Object.keys(LANGUAGES.en.plantTypes).map((k) => ({ value: k, label: t(`plantTypes.${k}.name`) })), (v) => {
      state.plantType = v;
      state.sim.strategy = { reservoir: 'peak', runOfRiver: 'runOfRiver', pondage: 'peak', pumpedStorage: 'pumpedStorage', tidal: 'tidal' }[v];
      if (v === 'tidal' && !state.sim.tide) state.sim.tide = { mean: 0, amplitude: 4, startHead: 3, stopHead: 1, sluiceCoeff: 9000 };
      if (!state.sim.inflow) state.sim.inflow = { mean: 50 };
      ch();
    }),
    section('site', t('ui.site'), site),
    section('penstock', t('ui.penstock'), pen),
    section('groups', t('ui.groups'), groups),
    section('grid', t('ui.grid'), grid),
  );
}

export { PRESETS };
