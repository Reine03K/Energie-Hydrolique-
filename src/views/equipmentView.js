// Equipment page: large 3D model, live gauges, sheet, explained calculations,
// replacement by any item of the library, maintenance calendar.
import { state, recompute, subscribe, liveValues, CATALOG } from '../app/state.js';
import { el, fill, fmt, fmtP, fmtE, splitP, turbineLabel, genLabel, trLabel, plantName, digits } from '../app/format.js';
import { t } from '../i18n/index.js';
import { TYPE_INFO } from '../data/catalog.js';
import { computePlant } from '../engine/plant.js';
import { compareTurbines } from '../engine/compare.js';
import { polesForSpeed } from '../engine/turbine.js';
import { G } from '../engine/physics.js';
import { numField, selectField, kv, calcBlock, stepsFor, flagBlock, sourcesBlock, prosCons, energyChain, drawEfficiency } from '../ui/blocks.js';
import { getStudio } from '../app/scenes.js';
import { go } from '../app/router.js';

const ORDER = ['reservoir', 'dam', 'penstock', 'turbine', 'generator', 'transformer', 'line'];
const PER_GROUP = new Set(['turbine', 'generator', 'transformer']);
let root = null, unsub = null, kind = null, gi = 0, tab = 'sheet', modelKey = null, keyHandler = null;

export function mount(container, k, g) {
  kind = ORDER.includes(k) || k === 'tailrace' ? k : 'turbine';
  gi = PER_GROUP.has(kind) ? Math.min(+(g ?? 0), state.config.groups.length - 1) : 0;
  tab = 'sheet';
  modelKey = null;
  root = el('section', { class: 'v-eq' });
  const stage = el('div', { class: 'eq-stage' });
  root.append(
    el('header', { class: 'eq-top', id: 'eq-top' }),
    el('div', { class: 'eq-grid' }, stage, el('div', { class: 'eq-panel', id: 'eq-panel' })),
    el('footer', { class: 'chain-wrap compact', id: 'eq-chain' }));
  stage.append(el('div', { class: 'eq-canvas', id: 'eq-canvas' }), el('div', { class: 'eq-tools', id: 'eq-tools' }), el('div', { class: 'eq-title', id: 'eq-title' }), el('div', { class: 'gauges', id: 'eq-gauges' }));
  container.append(root);
  const studio = getStudio();
  studio.mount(root.querySelector('#eq-canvas'));
  renderTools();
  render();
  unsub = subscribe(() => render());
  keyHandler = (e) => {
    if (e.target.closest('input,select,textarea')) return;
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape') go('/');
  };
  window.addEventListener('keydown', keyHandler);
  window.scrollTo(0, 0);
}

export function unmount() {
  unsub?.(); unsub = null;
  window.removeEventListener('keydown', keyHandler);
  getStudio().unmount();
  root?.remove(); root = null;
}

function step(d) {
  const i = (ORDER.indexOf(kind) + d + ORDER.length) % ORDER.length;
  const k = ORDER[i];
  go(`/equipment/${k}${PER_GROUP.has(k) ? `/${gi}` : ''}`);
}

function renderTools() {
  const s = getStudio();
  const tog = (label, initial, fn) => {
    const b = el('button', { type: 'button', class: `tog ${initial ? 'on' : ''}` }, el('i'), label);
    b.addEventListener('click', () => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); fn(on); });
    return b;
  };
  s.setCut(false);
  s.setTurntable(true);
  fill(root.querySelector('#eq-tools'), tog(t('ui.rotate'), true, (on) => s.setTurntable(on)), tog(t('ui.cut'), false, (on) => s.setCut(on)));
}

function render() {
  if (!root) return;
  const r = state.result;
  const d = describe(r);
  // header: back, breadcrumb, group switch, prev / next
  const idx = ORDER.indexOf(kind);
  const prev = ORDER[(idx - 1 + ORDER.length) % ORDER.length], next = ORDER[(idx + 1) % ORDER.length];
  const top = root.querySelector('#eq-top');
  fill(top, 
    el('button', { type: 'button', class: 'back', onclick: () => go('/') }, `← ${plantName(state.presetId)}`),
    el('ol', { class: 'crumbs' }, el('li', {}, t(`plantTypes.${state.plantType}.name`)), PER_GROUP.has(kind) ? el('li', {}, `${t('ui.group')} ${gi + 1}`) : null, el('li', { class: 'cur' }, t(`components.${kind}.name`))),
    PER_GROUP.has(kind) && state.config.groups.length > 1 ? el('div', { class: 'seg' }, state.config.groups.map((_, i) => el('button', { type: 'button', class: i === gi ? 'on' : '', onclick: () => go(`/equipment/${kind}/${i}`) }, `G${i + 1}`))) : null,
    el('div', { class: 'stepper' },
      el('button', { type: 'button', onclick: () => step(-1), title: '←' }, `← ${t(`components.${prev}.name`)}`),
      el('button', { type: 'button', onclick: () => step(1), title: '→' }, `${t(`components.${next}.name`)} →`)));
  // title over the model
  fill(root.querySelector('#eq-title'), 
    el('p', { class: 'eyebrow' }, `${String(idx + 1).padStart(2, '0')} · ${t(`components.${kind}.name`)}`),
    el('h1', {}, d.title),
    d.ref ? el('p', { class: 'ref' }, d.ref) : null);
  fill(root.querySelector('#eq-gauges'), ...d.gauges.map(gauge));
  // studio model
  const key = `${kind}:${d.studio.type ?? ''}`;
  const studio = getStudio();
  if (key !== modelKey) { modelKey = key; studio.show(d.studio); }
  else { studio.setSpeed(d.studio.rpm ?? 0, d.studio.running ?? 0); studio.setScale(d.studio.scale ?? 1); }
  // panel with tabs
  const tabs = Object.keys(d.tabs);
  if (!tabs.includes(tab)) tab = 'sheet';
  const panel = root.querySelector('#eq-panel');
  const active = document.activeElement;
  if (tab === 'design' && d.live && active && panel.contains(active) && active.matches('input,select')) {
    const out = panel.querySelector('.live-out');
    if (out) { fill(out, d.live()); fill(root.querySelector('#eq-chain'), energyChain(r, { active: kind, onGo: (route) => go(`/equipment/${route}`) })); return; }
  }
  const scroll = panel.querySelector('.tab-body')?.scrollTop ?? 0;
  const body = el('div', { class: 'tab-body' }, d.tabs[tab]());
  fill(panel, 
    el('nav', { class: 'tabs' }, tabs.map((k) => el('button', { type: 'button', class: k === tab ? 'on' : '', onclick: () => { tab = k; render(); } }, t(`ui.tab_${k}`)))),
    body);
  body.scrollTop = scroll;
  body.querySelectorAll('canvas[data-draw]').forEach((c) => requestAnimationFrame(() => c._draw?.()));
  fill(root.querySelector('#eq-chain'), energyChain(r, { active: kind, onGo: (route) => go(`/equipment/${route}`) }));
}

function gauge(g) {
  const frac = g.frac;
  return el('div', { class: `gauge ${g.level ?? ''}` },
    el('span', { class: 'gauge-k' }, g.k),
    el('b', {}, g.v, g.u ? el('small', {}, ` ${g.u}`) : null),
    frac != null ? el('span', { class: 'gauge-bar' }, el('i', { style: `width:${Math.max(0, Math.min(100, frac * 100)).toFixed(1)}%` }), g.mark != null ? el('em', { style: `left:${(g.mark * 100).toFixed(1)}%` }) : null) : null);
}

const lvl = (x, warn, bad) => (x > bad ? 'bad' : x > warn ? 'warn' : '');

function describe(r) {
  const c = state.config;
  const ch = () => recompute();
  const g = PER_GROUP.has(kind) ? r.groups[gi] : null;
  const desc = el('p', { class: 'lede' }, t(`components.${kind}.desc`));
  const calcList = (list) => el('div', { class: 'calcs' }, list.map(calcBlock));

  if (kind === 'turbine') {
    const tb = g.turbine, info = TYPE_INFO[tb.type];
    const h = r.Hn / tb.ratedHead_m;
    return {
      title: tb.custom ? `${turbineLabel(tb)} · ${t('design.modified')}` : turbineLabel(tb),
      ref: tb.reference ? `${t('ui.reference')} · ${tb.reference}` : t('ui.typical'),
      studio: { kind, type: tb.type, rpm: tb.ratedSpeed_rpm, running: g.running > 0, scale: tb.runnerDiameter_m / baseTurbine().runnerDiameter_m, meters: 6 / (baseTurbine().runnerDiameter_m * 2.2) },
      gauges: [
        { k: t('ui.shaftPower'), v: splitP(g.shaft)[0], u: splitP(g.shaft)[1], frac: g.shaft / tb.ratedPower_MW, level: lvl(g.shaft / tb.ratedPower_MW, 1.0, 1.1) },
        { k: t('ui.turbineEff'), v: fmt(g.etaT * 100, 1), u: '%', frac: g.etaT, mark: tb.peakEfficiency },
        { k: t('ui.opening'), v: fmt(g.opening * 100, 0), u: '%', frac: g.opening / 1.1, mark: 1 / 1.1 },
        { k: t('ui.unitFlow'), v: fmt(g.Qunit, g.Qunit < 10 ? 2 : 1), u: 'm³/s' },
        { k: t('ui.speed'), v: fmt(tb.ratedSpeed_rpm, 0), u: 'rpm' },
        { k: t('ui.runningUnits'), v: `${g.running}/${g.count}` },
      ],
      tabs: {
        sheet: () => [
          el('p', { class: 'lede' }, t(`types.${tb.type}.desc`)),
          prosCons(t(`types.${tb.type}.pros`), t(`types.${tb.type}.cons`)),
          g.flags.length ? el('div', { class: 'flags' }, g.flags.map(flagBlock)) : null,
          el('h3', { class: 'eyebrow' }, t('ui.efficiencyCurve')),
          canvasEl('curve', (cv) => drawEfficiency(cv, tb, h, g.opening)),
          el('h3', { class: 'eyebrow' }, t('ui.characteristics')),
          kv([
            [t('ui.ratedPower'), fmtP(tb.ratedPower_MW)], [t('ui.ratedHead'), `${fmt(tb.ratedHead_m, 1)} m`],
            [t('ui.headRange'), `${tb.headRange_m[0]} – ${tb.headRange_m[1]} m`], [t('ui.ratedFlow'), `${fmt(g.Qr, 2)} m³/s`],
            [t('ui.peakEff'), `${fmt(tb.peakEfficiency * 100, 1)} %`], [t('ui.speed'), `${fmt(tb.ratedSpeed_rpm, 1)} rpm`],
            tb.gearbox ? [t('ui.gearbox'), `× ${tb.gearbox}`] : null, [t('ui.runner'), `${fmt(tb.runnerDiameter_m, 2)} m`],
            tb.jets ? [t('ui.jets'), tb.jets] : null, tb.settingHeight_m != null ? [t('ui.setting'), `${tb.settingHeight_m} m`] : null,
          ]),
          el('h3', { class: 'eyebrow' }, t('ui.application')),
          kv([[t('ui.head'), `${info.head[0]} – ${info.head[1]} m`], [t('ui.power'), `${info.power[0]} – ${info.power[1]} MW`], [t('ui.peakEff'), `${fmt(info.peak[0] * 100, 0)} – ${fmt(info.peak[1] * 100, 0)} %`], info.ns[0] != null ? ['n_s', `${info.ns[0]} – ${info.ns[1]}`] : null]),
          group(),
          sourcesBlock(tb.sources),
        ],
        calc: () => calcList(stepsFor(g.steps, ['unitFlow', 'turbineEfficiency', 'hydraulicPower', 'shaftPower', 'specificSpeed', 'thoma', 'runaway'])),
        replace: () => replaceTable(compareTurbines(c, CATALOG, gi).map((x) => {
          const tbx = CATALOG.turbines.find((y) => y.id === x.id);
          return { id: x.id, name: t(`types.${x.type}.name`), spec: `${fmtP(x.ratedPower)} · ${tbx.headRange_m[0]}-${tbx.headRange_m[1]} m${tbx.reference ? ` · ${tbx.reference}` : ''}`, delivered: x.delivered, eff: x.efficiency, ok: x.ok, why: x.dangers[0] };
        }), tb.id, (id) => { const gg = c.groups[gi]; gg.turbineId = id; gg.generatorId = 'auto'; gg.transformerId = 'auto'; delete gg.design; delete gg.genDesign; ch(); }),
        design: () => turbineDesign(),
        maint: () => maintenance(),
      },
      live: () => turbineResults(),
    };
  }

  if (kind === 'generator') {
    const gen = g.generator;
    const sync = g.steps.find((s) => s.id === 'syncSpeed');
    return {
      title: (gen.auto ? `${t('ui.autoShort')} · ${fmt(gen.ratedMVA, 0)} MVA` : genLabel(gen)) + (gen.custom ? ` · ${t('design.modified')}` : ''),
      ref: gen.reference ? `${t('ui.reference')} · ${gen.reference}` : t('ui.typical'),
      studio: { kind, rpm: sync?.value ?? 0, running: g.running > 0 },
      gauges: [
        { k: t('ui.electricPower'), v: splitP(g.electric)[0], u: splitP(g.electric)[1] },
        { k: t('ui.load'), v: fmt(g.genLoad * 100, 0), u: '%', frac: g.genLoad, mark: 1, level: lvl(g.genLoad, 1, 1.05) },
        { k: t('ui.genEff'), v: fmt(g.etaG * 100, 2), u: '%', frac: g.etaG },
        { k: t('ui.syncSpeed'), v: fmt(sync?.value, 1), u: 'rpm' },
        { k: t('ui.poles'), v: gen.poles },
        { k: t('ui.voltage'), v: gen.voltage_kV, u: 'kV' },
      ],
      tabs: {
        sheet: () => [desc,
          el('div', { class: 'flags' }, g.flags.filter((f) => ['speedMismatch', 'frequencyMismatch', 'generatorOverload', 'voltageMismatch'].includes(f.key)).map(flagBlock)),
          kv([['S', `${fmt(gen.ratedMVA, 1)} MVA`], [t('ui.powerFactor'), fmt(gen.powerFactor, 2)], ['P max', fmtP(gen.ratedMVA * gen.powerFactor)], [t('ui.poles'), gen.poles], [t('ui.frequency'), `${gen.frequency ?? c.frequency} Hz`], [t('ui.voltage'), `${gen.voltage_kV} kV`], [t('ui.peakEff'), `${fmt(gen.efficiency * 100, 1)} %`], gen.cooling ? [t('ui.cooling'), gen.cooling] : null]),
          group(), sourcesBlock(gen.sources)],
        calc: () => calcList(stepsFor(g.steps, ['syncSpeed', 'generatorOutput'])),
        replace: () => replaceTable(trials([{ id: 'auto', name: t('ui.autoShort'), spec: t('ui.auto') }, ...CATALOG.generators.map((x) => ({ id: x.id, name: `${fmt(x.ratedMVA, 0)} MVA`, spec: `${x.poles} p · ${x.voltage_kV} kV · ${x.frequency ?? 50} Hz${x.reference ? ` · ${x.reference}` : ''}` }))], (cfg, id) => { cfg.groups[gi].generatorId = id; }), c.groups[gi].generatorId ?? 'auto', (id) => { c.groups[gi].generatorId = id; delete c.groups[gi].genDesign; ch(); }),
        design: () => generatorDesign(),
        maint: () => maintenance(),
      },
      live: () => generatorResults(),
    };
  }

  if (kind === 'transformer') {
    const tr = g.transformer;
    return {
      title: (tr.auto ? `${t('ui.autoShort')} · ${trLabel(tr)}` : trLabel(tr)) + (tr.custom ? ` · ${t('design.modified')}` : ''),
      ref: t('ui.typical'),
      studio: { kind },
      gauges: [
        { k: t('ui.load'), v: fmt(g.trLoad * 100, 0), u: '%', frac: g.trLoad, mark: 1, level: lvl(g.trLoad, 1, 1.2) },
        { k: t('ui.hotSpotT'), v: fmt(g.hotSpot, 0), u: '°C', frac: g.hotSpot / 140, mark: 98 / 140, level: lvl(g.hotSpot, 98, 120) },
        { k: t('ui.agingV'), v: fmt(g.aging, 2), u: '×', level: lvl(g.aging, 1, 2) },
        { k: t('ui.outputUnit'), v: splitP(g.output)[0], u: splitP(g.output)[1] },
        { k: t('ui.ratio'), v: `${tr.lv_kV}/${tr.hv_kV}`, u: 'kV' },
        { k: t('ui.losses'), v: fmt((g.electric - g.output) * 1000, 0), u: 'kW' },
      ],
      tabs: {
        sheet: () => [desc,
          el('div', { class: 'flags' }, g.flags.filter((f) => ['transformerOverload', 'fastAging', 'voltageMismatch'].includes(f.key)).map(flagBlock)),
          kv([['S', `${fmt(tr.ratedMVA, 1)} MVA`], [t('ui.ratio'), `${tr.lv_kV} / ${tr.hv_kV} kV`], [t('ui.noLoadLoss'), `${fmt(tr.noLoadLoss_pct, 3)} %`], [t('ui.loadLoss'), `${fmt(tr.loadLoss_pct, 2)} %`], tr.cooling ? [t('ui.cooling'), tr.cooling] : null]),
          group(), sourcesBlock(tr.sources ?? ['iec60076', 'typical'])],
        calc: () => calcList(stepsFor(g.steps, ['transformerOutput', 'hotSpot', 'agingRate'])),
        replace: () => replaceTable(trials([{ id: 'auto', name: t('ui.autoShort'), spec: t('ui.auto') }, ...CATALOG.transformers.map((x) => ({ id: x.id, name: `${fmt(x.ratedMVA, 0)} MVA`, spec: `${x.lv_kV}/${x.hv_kV} kV · ${x.cooling}` }))], (cfg, id) => { cfg.groups[gi].transformerId = id; }), c.groups[gi].transformerId ?? 'auto', (id) => { c.groups[gi].transformerId = id; delete c.groups[gi].trDesign; ch(); }),
        design: () => transformerDesign(),
        maint: () => maintenance(),
      },
      live: () => transformerResults(),
    };
  }

  if (kind === 'penstock') {
    const m = CATALOG.materials.find((x) => x.id === c.penstock.materialId);
    const hfPct = r.Hg > 0 ? r.headLoss / r.Hg : 0;
    return {
      title: `${t(`materials.${m.id}`)} · Ø ${fmt(c.penstock.diameter, 2)} m × ${c.penstock.count}`,
      ref: `${fmt(c.penstock.length, 0)} m`,
      studio: { kind, velocity: r.velocity },
      gauges: [
        { k: t('ui.velocity'), v: fmt(r.velocity, 2), u: 'm/s', frac: r.velocity / 10, mark: 0.7, level: lvl(r.velocity, 6, 8) },
        { k: t('ui.headLossShort'), v: fmt(r.headLoss, 2), u: 'm', frac: hfPct / 0.1, level: lvl(hfPct, 0.05, 0.1) },
        { k: t('ui.netHead'), v: fmt(r.Hn, 1), u: 'm' },
        { k: t('ui.maxPressure'), v: fmt(r.maxHead, 0), u: 'm', frac: r.maxHead / (r.designHead || 1) / 1.3, mark: 1 / 1.3, level: lvl(r.maxHead / (r.designHead || 1), 0.9, 1) },
      ],
      tabs: {
        sheet: () => [desc,
          el('div', { class: 'flags' }, r.flags.filter((f) => ['highHeadLoss', 'lowHeadLoss', 'highVelocity', 'waterHammer'].includes(f.key)).map(flagBlock)),
          el('h3', { class: 'eyebrow' }, t('ui.adjust')),
          el('div', { class: 'fields' },
            numField(t('ui.length'), c, 'penstock.length', { unit: 'm', step: 10, min: 1, onChange: ch }),
            numField(t('ui.diameter'), c, 'penstock.diameter', { unit: 'm', step: 0.1, min: 0.1, slider: [0.3, 14, 0.1], onChange: ch }),
            numField(t('ui.penCount'), c, 'penstock.count', { step: 1, min: 1, onChange: ch }),
            numField(t('ui.minorLoss'), c, 'penstock.minorLossK', { step: 0.1, min: 0, onChange: ch }),
            numField(t('ui.closureTime'), c, 'penstock.closureTime_s', { unit: 's', step: 1, min: 0.5, slider: [1, 60, 1], onChange: ch }),
            numField(t('ui.designHead'), c, 'penstock.designHead_m', { unit: 'm', step: 10, min: 1, onChange: ch })),
          el('h3', { class: 'eyebrow' }, t('ui.characteristics')),
          kv([[t('ui.material'), t(`materials.${m.id}`)], ['ε', `${m.roughness_mm} mm`], ['a', `${m.waveSpeed_ms} m/s`]]),
          sourcesBlock(m.sources)],
        calc: () => calcList(stepsFor(r.steps, ['velocity', 'reynolds', 'friction', 'headLoss', 'netHead', 'waterHammer'])),
        replace: () => replaceTable(trials(CATALOG.materials.map((x) => ({ id: x.id, name: t(`materials.${x.id}`), spec: `ε ${x.roughness_mm} mm · a ${x.waveSpeed_ms} m/s` })), (cfg, id) => { cfg.penstock.materialId = id; }), c.penstock.materialId, (id) => { c.penstock.materialId = id; ch(); }),
      },
    };
  }

  if (kind === 'line') {
    const lineStep = r.steps.find((s) => s.id === 'lineLoss');
    return {
      title: `${fmt(c.line?.length_km ?? 0, 0)} km · ${r.groups[0]?.transformer.hv_kV ?? '—'} kV`,
      ref: null,
      studio: { kind },
      gauges: [
        { k: t('ui.delivered'), v: splitP(r.delivered)[0], u: splitP(r.delivered)[1] },
        { k: t('ui.fLine'), v: fmtP(r.lineLoss), frac: r.Ptr > 0 ? r.lineLoss / r.Ptr / 0.05 : 0 },
        { k: t('ui.efficiency'), v: fmt(r.etaGlobal * 100, 1), u: '%', frac: r.etaGlobal },
        { k: t('ui.circuits'), v: lineStep?.vars?.N?.[0] ?? '—' },
      ],
      tabs: {
        sheet: () => [desc,
          el('div', { class: 'fields' },
            numField(t('ui.lineLength'), c, 'line.length_km', { unit: 'km', step: 1, min: 0, slider: [0, 300, 1], onChange: ch }),
            numField(t('ui.frequency'), c, 'frequency', { unit: 'Hz', step: 10, min: 50, max: 60, onChange: ch }))],
        calc: () => calcList(stepsFor(r.steps, ['lineLoss', 'delivered', 'globalEfficiency'])),
      },
    };
  }

  // reservoir, dam, tailrace
  const s = c.site;
  const V = s.reservoirArea_km2 * 1e6 * Math.max(0, s.levelMax - s.levelMin);
  const Hmean = (s.levelMax + s.levelMin) / 2 - s.tailwaterLevel;
  const E = (r.rho * G * V * Hmean * 0.88) / 3.6e9;
  const lv = liveValues();
  const fields = el('div', { class: 'fields' },
    numField(t('ui.upperLevel'), c, 'site.upperLevel', { unit: 'm', step: 0.5, slider: [s.levelMin, s.levelMax, 0.1], onChange: ch }),
    numField(t('ui.tailwaterLevel'), c, 'site.tailwaterLevel', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.levelMin'), c, 'site.levelMin', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.levelMax'), c, 'site.levelMax', { unit: 'm', step: 0.5, onChange: ch }),
    numField(t('ui.reservoirArea'), c, 'site.reservoirArea_km2', { unit: 'km²', step: 0.1, min: 0.001, onChange: ch }));
  const storedCalc = calcBlock({ id: 'stored', value: E, unit: 'MWh', formula: 'E = ρ · g · V · H_moy · η / 3,6·10⁹', vars: { ρ: [r.rho, 'kg/m³'], V: [V, 'm³'], H_moy: [Hmean, 'm'], η: [0.88, ''] } }, 0);
  return {
    title: kind === 'reservoir' ? `${fmt(V / 1e6, 1)} hm³ · ${fmt(s.reservoirArea_km2, 2)} km²` : kind === 'dam' ? `Hg ${fmt(r.Hg, 1)} m` : `${fmt(s.tailwaterLevel, 1)} m`,
    ref: plantName(state.presetId),
    studio: { kind, levelFrac: lv.levelFrac },
    gauges: [
      { k: t('ui.upperLevel'), v: fmt(lv.level, 1), u: 'm', frac: lv.levelFrac },
      { k: t('ui.usableVolume'), v: fmt(V / 1e6, 1), u: 'hm³' },
      { k: t('ui.storedEnergy'), v: fmtE(E) },
      { k: t('ui.autonomy'), v: r.capacity > 0 ? fmt(E / r.capacity, 1) : '—', u: 'h' },
      { k: t('ui.grossHead'), v: fmt(r.Hg, 1), u: 'm' },
    ],
    tabs: {
      sheet: () => [desc, el('p', {}, t(`plantTypes.${state.plantType}.desc`)), prosCons(t(`plantTypes.${state.plantType}.pros`), t(`plantTypes.${state.plantType}.cons`)), el('h3', { class: 'eyebrow' }, t('ui.adjust')), fields],
      calc: () => el('div', { class: 'calcs' }, storedCalc, ...stepsFor(r.steps, ['grossHead', 'totalFlow']).map((x, i) => calcBlock(x, i + 1))),
    },
  };
}

/** Try each option in a copy of the configuration and measure the delivered power. */
function trials(options, apply) {
  return options.map((o) => {
    const cfg = structuredClone(state.config);
    apply(cfg, o.id);
    const r = computePlant(cfg, CATALOG);
    const g = r.groups[gi] ?? r.groups[0];
    const dangers = [...r.flags, ...g.flags].filter((f) => f.level === 'danger');
    return { ...o, delivered: r.delivered, eff: r.etaGlobal, ok: !dangers.length, why: dangers[0] };
  });
}

function replaceTable(rows, currentId, install) {
  const cur = rows.find((x) => x.id === currentId);
  const base = cur ? cur.delivered : state.result.delivered;
  const max = Math.max(1e-9, ...rows.map((x) => x.delivered));
  rows = [...rows].sort((a, b) => (b.ok - a.ok) || b.delivered - a.delivered);
  return [
    el('p', { class: 'muted' }, t('ui.replaceHint')),
    el('ol', { class: 'replace' }, rows.map((x) => {
      const d = x.delivered - base;
      const isCur = x.id === currentId;
      return el('li', { class: `${isCur ? 'cur' : ''} ${x.ok ? '' : 'ko'}` },
        el('div', { class: 'rp-name' }, el('b', {}, x.name), el('span', {}, x.spec), !x.ok && x.why ? el('em', {}, t(`flags.${x.why.key}`, x.why.vars)) : null),
        el('div', { class: 'rp-val' }, el('span', { class: 'rp-bar' }, el('i', { style: `width:${((x.delivered / max) * 100).toFixed(1)}%` })), el('b', {}, fmtP(x.delivered)),
          el('small', { class: !x.ok ? '' : d > 1e-6 ? 'up' : d < -1e-6 ? 'down' : '' }, isCur ? t('ui.current') : `${d >= 0 ? '+' : '−'}${fmtP(Math.abs(d))}`)),
        isCur ? el('span', { class: 'rp-tag' }, t('ui.installed')) : el('button', { type: 'button', class: 'btn', onclick: () => install(x.id) }, t('ui.install')));
    })),
  ];
}

function group() {
  const g = state.result.groups[gi];
  return el('p', { class: 'muted small' }, `${t('ui.group')} ${gi + 1} · ${g.running} ${t('ui.running')} ${t('ui.of')} ${g.count}`);
}

function canvasEl(cls, draw) {
  const cv = el('canvas', { class: cls, 'data-draw': '1' });
  cv._draw = () => draw(cv);
  return cv;
}

function maintenance() {
  const m = state.maint[gi];
  if (!m) return el('p', {}, '—');
  const YEARS = 30;
  const rows = [
    ...m.tasks.map((x) => ({ label: `${t(`maint.${x.key}`)}`, sub: `${fmt(x.interval, 0)} h`, years: x.years })),
    { label: t('ui.generatorRewind'), sub: '', years: m.generatorRewindYears },
    { label: t('ui.transformerLife'), sub: 'IEC 60076-7', years: m.transformerLifeYears },
  ];
  const axis = el('div', { class: 'mt-axis' }, [0, 5, 10, 15, 20, 25, 30].map((y) => el('span', { style: `left:${(y / YEARS) * 100}%` }, `${y}`)));
  return [
    el('p', { class: 'muted' }, t('ui.maintenanceHint')),
    el('div', { class: 'gauges inline' },
      gauge({ k: `${t('ui.hours')} / ${t('ui.perYear')}`, v: fmt(m.hoursYear, 0), u: 'h' }),
      gauge({ k: `${t('ui.starts')} / ${t('ui.perYear')}`, v: fmt(m.startsYear, 0) }),
      gauge({ k: t('ui.stress'), v: `× ${fmt(m.stress, 2)}`, level: lvl(m.stress, 1.2, 1.6) }),
      gauge({ k: t('ui.eoh'), v: fmt(m.eohYear, 0), u: 'h' })),
    el('h3', { class: 'eyebrow' }, t('ui.maintTimeline')),
    el('div', { class: 'mtl' }, rows.map((x) => {
      const ticks = [];
      if (isFinite(x.years) && x.years > 0) for (let y = x.years; y <= YEARS && ticks.length < 60; y += x.years) ticks.push(el('i', { style: `left:${(y / YEARS) * 100}%` }));
      return el('div', { class: 'mt-row' },
        el('div', { class: 'mt-k' }, el('b', {}, x.label), el('span', {}, isFinite(x.years) ? `${t('ui.every')} ${fmt(x.years, 1)} ${t('ui.years')}${x.sub ? ` · ${x.sub}` : ''}` : '—')),
        el('div', { class: 'mt-track' }, ticks));
    }), el('div', { class: 'mt-row' }, el('div', { class: 'mt-k' }), axis)),
  ];
}

// ---------- "Structure" tab: re-dimension the equipment and compare with the original ----------

function baseTurbine() { return CATALOG.turbines.find((x) => x.id === state.config.groups[gi].turbineId); }

/** Plant computed without the user's changes to this group (the reference to compare with). */
function original(keys) {
  const cfg = structuredClone(state.config);
  for (const k of keys) delete cfg.groups[gi][k];
  return computePlant(cfg, CATALOG);
}

/** Before / after table. rows: [label, before, after, unit, digits, better ('up' | 'down' | null)] */
function compareRows(rows) {
  return el('table', { class: 'cmp' },
    el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', {}, t('design.before')), el('th', {}, t('design.after')), el('th', {}, 'Δ'))),
    el('tbody', {}, rows.filter(Boolean).map(([k, a, b, u, dg = 1, better = 'up']) => {
      const isNum = typeof a === 'number' && typeof b === 'number';
      const dlt = isNum ? b - a : null;
      const rel = isNum && Math.abs(a) > 1e-9 ? dlt / Math.abs(a) : null;
      const cls = !isNum || Math.abs(dlt) < 1e-9 || !better ? '' : (dlt > 0) === (better === 'up') ? 'up' : 'down';
      const f = (v) => (typeof v === 'number' ? fmt(v, dg) : v ?? '—');
      return el('tr', { class: cls },
        el('th', {}, k),
        el('td', {}, f(a), u ? el('small', {}, ` ${u}`) : null),
        el('td', {}, el('b', {}, f(b)), u ? el('small', {}, ` ${u}`) : null),
        el('td', {}, isNum && Math.abs(dlt) > 1e-9 ? (rel != null && rel > 9 ? `× ${fmt(b / a, b / a > 100 ? 0 : 1)}` : `${dlt > 0 ? '+' : '−'}${rel != null ? fmt(Math.abs(rel) * 100, 1) + ' %' : fmt(Math.abs(dlt), dg)}`) : ''));
    })));
}

function verdict(r, g) {
  const list = [...g.flags, ...r.flags].filter((f) => f.level === 'danger' || f.level === 'warn');
  return list.length ? el('div', { class: 'flags' }, list.slice(0, 4).map(flagBlock)) : el('p', { class: 'flag pro' }, el('b', {}, '✓'), el('span', {}, t('design.allGood')));
}

function designShell(intro, fields, live, reset, changed) {
  return [
    el('p', { class: 'lede' }, intro),
    el('div', { class: 'design-head' }, el('h3', { class: 'eyebrow' }, t('design.params')), changed ? el('button', { type: 'button', class: 'btn ghost', onclick: reset }, t('design.reset')) : el('span', { class: 'muted small' }, t('design.unchanged'))),
    el('div', { class: 'fields' }, fields),
    el('h3', { class: 'eyebrow' }, t('design.effect')),
    el('div', { class: 'live-out' }, live),
  ];
}

function turbineDesign() {
  const gg = state.config.groups[gi];
  const base = baseTurbine();
  const tb = state.result.groups[gi].turbine;
  const f = state.config.frequency ?? 50;
  const dd = { D: tb.runnerDiameter_m, H: tb.ratedHead_m, jets: tb.jets, hs: tb.settingHeight_m };
  const set = () => { gg.design = { ...(gg.design || {}), D: dd.D, H: dd.H, ...(base.jets ? { jets: dd.jets } : {}), ...(base.settingHeight_m != null ? { hs: dd.hs } : {}) }; delete gg.design.poles; gg.generatorId = gg.generatorId === 'auto' || !gg.generatorId ? 'auto' : gg.generatorId; recompute(); };
  const r2 = (x) => Math.round(x * 100) / 100;
  const fields = [
    numField(t('design.runnerD'), dd, 'D', { unit: 'm', step: 0.05, min: 0.1, slider: [r2(base.runnerDiameter_m * 0.5), r2(base.runnerDiameter_m * 1.8), 0.01], onChange: set }),
    numField(t('design.designHead'), dd, 'H', { unit: 'm', step: 1, min: 1, slider: [Math.round(base.headRange_m[0] * 0.5), Math.round(base.headRange_m[1] * 1.4), 1], onChange: set }),
    base.jets ? numField(t('ui.jets'), dd, 'jets', { step: 1, min: 1, max: 6, slider: [1, 6, 1], onChange: set }) : null,
    base.settingHeight_m != null ? numField(t('design.setting'), dd, 'hs', { unit: 'm', step: 0.5, slider: [Math.min(-80, base.settingHeight_m * 2), 10, 0.5], onChange: set }) : null,
  ];
  if (!base.gearbox) {
    const pIdeal = polesForSpeed(f, tb.idealSpeed_rpm ?? tb.ratedSpeed_rpm);
    const opts = [];
    for (let p = Math.max(2, pIdeal - 8); p <= pIdeal + 8; p += 2) opts.push({ value: String(p), label: `${p} p · ${fmt(120 * f / p, 1)} rpm${p === pIdeal ? ` (${t('design.recommended')})` : ''}` });
    fields.push(selectField(t('design.speed'), String(tb.designPoles ?? polesForSpeed(f, tb.ratedSpeed_rpm)), opts, (v) => { set(); gg.design.poles = +v; recompute(); }));
  }
  return designShell(t('design.turbineIntro'), fields, turbineResults(), () => { delete gg.design; recompute(); }, !!gg.design);
}

function turbineResults() {
  const r = state.result, g = r.groups[gi], tb = g.turbine;
  const o = original(['design']), og = o.groups[gi], ob = og.turbine;
  const u = (x) => (Math.PI * x.runnerDiameter_m * x.ratedSpeed_rpm) / 60;
  return [
    compareRows([
      [t('ui.ratedPower'), ob.ratedPower_MW, tb.ratedPower_MW, 'MW', 1],
      [t('ui.ratedFlow'), og.Qr, g.Qr, 'm³/s', 1, null],
      [t('ui.speed'), ob.ratedSpeed_rpm, tb.ratedSpeed_rpm, 'rpm', 1, null],
      [t('design.peripheral'), u(ob), u(tb), 'm/s', 1, 'down'],
      ['n_s', og.ns, g.ns, '', 0, null],
      [t('design.cavMargin'), og.cavMargin, g.cavMargin, 'σ', 3, 'up'],
      [t('design.runaway'), og.runaway, g.runaway, 'rpm', 0, 'down'],
      [t('ui.turbineEff'), og.etaT * 100, g.etaT * 100, '%', 1],
      [t('ui.delivered'), o.delivered, r.delivered, 'MW', 1],
    ]),
    verdict(r, g),
    el('p', { class: 'muted small' }, t('design.turbineNote')),
  ];
}

function generatorDesign() {
  const gg = state.config.groups[gi];
  const gen = state.result.groups[gi].generator;
  const f = state.config.frequency ?? 50;
  const dd = { ratedMVA: gen.ratedMVA, powerFactor: gen.powerFactor, voltage_kV: gen.voltage_kV };
  const set = () => { gg.genDesign = { ...(gg.genDesign || {}), ...dd }; recompute(); };
  const opts = [];
  for (let p = 2; p <= 96; p += 2) opts.push({ value: String(p), label: `${p} · ${fmt(120 * f / p, 1)} rpm` });
  return designShell(t('design.generatorIntro'), [
    selectField(t('ui.poles'), String(gen.poles), opts, (v) => { gg.genDesign = { ...(gg.genDesign || {}), ...dd, poles: +v }; recompute(); }),
    numField(t('design.mva'), dd, 'ratedMVA', { unit: 'MVA', step: 1, min: 0.1, slider: [Math.max(1, Math.round(gen.ratedMVA * 0.4)), Math.round(gen.ratedMVA * 2), 1], onChange: set }),
    numField(t('ui.powerFactor'), dd, 'powerFactor', { step: 0.01, min: 0.6, max: 1, slider: [0.75, 1, 0.01], onChange: set }),
    selectField(t('ui.voltage'), String(gen.voltage_kV), [3.3, 6.6, 10.5, 11, 13.8, 15.75, 18, 20, 24].map((v) => ({ value: String(v), label: `${v} kV` })), (v) => { dd.voltage_kV = +v; set(); }),
  ], generatorResults(), () => { delete gg.genDesign; recompute(); }, !!gg.genDesign);
}

function generatorResults() {
  const r = state.result, g = r.groups[gi], gen = g.generator;
  const o = original(['genDesign']), og = o.groups[gi], ogen = og.generator;
  const f = state.config.frequency ?? 50;
  return [
    compareRows([
      [t('ui.poles'), ogen.poles, gen.poles, '', 0, null],
      [t('ui.syncSpeed'), 120 * (ogen.frequency ?? f) / ogen.poles, 120 * (gen.frequency ?? f) / gen.poles, 'rpm', 1, null],
      ['P max', ogen.ratedMVA * ogen.powerFactor, gen.ratedMVA * gen.powerFactor, 'MW', 1],
      [t('ui.load'), og.genLoad * 100, g.genLoad * 100, '%', 0, 'down'],
      [t('ui.voltage'), ogen.voltage_kV, gen.voltage_kV, 'kV', 1, null],
      [t('ui.electricPower'), og.electric, g.electric, 'MW', 1],
      [t('ui.delivered'), o.delivered, r.delivered, 'MW', 1],
    ]),
    verdict(r, g),
    el('p', { class: 'muted small' }, t('design.generatorNote', { n: fmt(g.turbine.ratedSpeed_rpm, 1) })),
  ];
}

function transformerDesign() {
  const gg = state.config.groups[gi];
  const tr = state.result.groups[gi].transformer;
  const dd = { ratedMVA: tr.ratedMVA, lv_kV: tr.lv_kV, hv_kV: tr.hv_kV, loadLoss_pct: tr.loadLoss_pct };
  const set = () => { gg.trDesign = { ...(gg.trDesign || {}), ...dd }; recompute(); };
  return designShell(t('design.transformerIntro'), [
    numField(t('design.mva'), dd, 'ratedMVA', { unit: 'MVA', step: 1, min: 0.1, slider: [Math.max(1, Math.round(tr.ratedMVA * 0.4)), Math.round(tr.ratedMVA * 2), 1], onChange: set }),
    selectField(t('design.lv'), String(tr.lv_kV), [3.3, 6.6, 10.5, 11, 13.8, 15.75, 18, 20, 24].map((v) => ({ value: String(v), label: `${v} kV` })), (v) => { dd.lv_kV = +v; set(); }),
    selectField(t('design.hv'), String(tr.hv_kV), [20, 63, 90, 150, 225, 400].map((v) => ({ value: String(v), label: `${v} kV` })), (v) => { dd.hv_kV = +v; set(); }),
    numField(t('ui.loadLoss'), dd, 'loadLoss_pct', { unit: '%', step: 0.01, min: 0.05, slider: [0.1, 0.8, 0.01], onChange: set }),
  ], transformerResults(), () => { delete gg.trDesign; recompute(); }, !!gg.trDesign);
}

function transformerResults() {
  const r = state.result, g = r.groups[gi];
  const o = original(['trDesign']), og = o.groups[gi];
  return [
    compareRows([
      [t('ui.load'), og.trLoad * 100, g.trLoad * 100, '%', 0, 'down'],
      [t('ui.hotSpotT'), og.hotSpot, g.hotSpot, '°C', 0, 'down'],
      [t('ui.agingV'), og.aging, g.aging, '×', 2, 'down'],
      [t('ui.losses'), (og.electric - og.output) * 1000, (g.electric - g.output) * 1000, 'kW', 0, 'down'],
      [t('ui.delivered'), o.delivered, r.delivered, 'MW', 1],
    ]),
    verdict(r, g),
  ];
}
