// Home page: the path of the water, drawn as a clear cross-section, read at a glance.
// One drawing, six numbered stages, one value under each. Settings and the 3D view are one click away.
import { state, subscribe, liveValues } from '../app/state.js';
import { el, fill, fmt, fmtP, splitP, plantName } from '../app/format.js';
import { t } from '../i18n/index.js';
import { go } from '../app/router.js';
import { renderControls } from './plantView.js';

const STAGES = [
  { k: 'reservoir', route: 'reservoir' },
  { k: 'penstock', route: 'penstock' },
  { k: 'turbine', route: 'turbine/0' },
  { k: 'generator', route: 'generator/0' },
  { k: 'transformer', route: 'transformer/0' },
  { k: 'line', route: 'line' },
];

let root = null, unsub = null, drawerOpen = false;

export function mount(container) {
  root = el('section', { class: 'v-path' });
  root.append(
    el('header', { class: 'pv-head', id: 'pv-head' }),
    el('div', { class: 'pv-figure', id: 'pv-figure' }),
    el('ol', { class: 'pv-steps', id: 'pv-steps' }),
    el('aside', { class: 'pv-drawer', id: 'pv-drawer', 'aria-hidden': 'true' },
      el('header', {}, el('h2', {}, t('path.settings')), el('button', { type: 'button', class: 'pv-close', 'aria-label': t('path.close'), onclick: () => toggleDrawer(false) }, '×')),
      el('div', { class: 'pv-drawer-b', id: 'pv-controls' })));
  container.append(root);
  drawerOpen = false;
  render();
  unsub = subscribe((why) => { if (why === 'preset' && drawerOpen) renderControls(root.querySelector('#pv-controls')); render(); });
}

export function unmount() {
  unsub?.(); unsub = null;
  renderControls(null);
  root?.remove(); root = null;
}

function toggleDrawer(on) {
  drawerOpen = on;
  const d = root.querySelector('#pv-drawer');
  d.classList.toggle('open', on);
  d.setAttribute('aria-hidden', on ? 'false' : 'true');
  if (on) renderControls(root.querySelector('#pv-controls'));
}

function render() {
  if (!root) return;
  const r = state.result, lv = liveValues(), g0 = r.groups[0];
  const running = r.groups.reduce((s, g) => s + g.running, 0), units = r.groups.reduce((s, g) => s + g.count, 0);
  const [pv, pu] = splitP(r.delivered);
  fill(root.querySelector('#pv-head'),
    el('div', { class: 'pv-title' },
      el('p', { class: 'pv-kicker' }, t(`plantTypes.${state.plantType}.name`)),
      el('h1', {}, plantName(state.presetId)),
      el('p', { class: 'pv-lede' }, t('path.lede', { H: fmt(r.Hg, 0), Q: fmt(r.Q, r.Q < 10 ? 1 : 0), n: running, P: fmtP(r.delivered) }))),
    el('div', { class: 'pv-kpi' },
      el('div', {}, el('b', {}, pv, el('small', {}, ` ${pu}`)), el('span', {}, t('path.toGrid'))),
      el('div', {}, el('b', {}, fmt(r.etaGlobal * 100, 1), el('small', {}, ' %')), el('span', {}, t('path.efficiency'))),
      el('div', {}, el('b', {}, `${running}`, el('small', {}, ` / ${units}`)), el('span', {}, t('path.units')))),
    el('div', { class: 'pv-actions' },
      el('button', { type: 'button', class: 'pv-btn', onclick: () => toggleDrawer(!drawerOpen) }, t('path.settings')),
      el('button', { type: 'button', class: 'pv-btn', onclick: () => go('/3d') }, t('path.view3d')),
      el('button', { type: 'button', class: 'pv-btn primary', onclick: () => go('/startup') }, `${t('path.startup')} →`)));

  const fig = root.querySelector('#pv-figure');
  fig.innerHTML = profile(r, lv);
  fig.classList.toggle('stopped', r.delivered <= 0.001);
  const flow = Math.min(1, Math.max(0, lv.flowFrac ?? 1));
  fig.style.setProperty('--flow', `${(2.6 - 1.8 * flow).toFixed(2)}s`);
  fig.style.setProperty('--spin', `${(3.2 - 2.2 * flow).toFixed(2)}s`);

  const vals = [
    [`${fmt(lv.level, 1)} m`, t('path.sReservoir', { H: fmt(r.Hg, 0) })],
    [`${fmt(r.velocity, 1)} m/s`, t('path.sPenstock', { h: fmt(r.headLoss, 1) })],
    [fmtP(r.Pshaft), g0 ? `${t(`types.${g0.turbine.type}.name`)} · ${fmt(g0.turbine.ratedSpeed_rpm, 0)} ${t('path.rpm')}` : ''],
    [fmtP(r.Pgen), g0 ? `${g0.generator.voltage_kV} kV` : ''],
    [fmtP(r.Ptr), g0 ? `${g0.transformer.lv_kV} → ${g0.transformer.hv_kV} kV` : ''],
    [fmtP(r.delivered), t('path.sLine', { km: fmt(state.config.line?.length_km ?? 0, 0) })],
  ];
  fill(root.querySelector('#pv-steps'), STAGES.map((s, i) => el('li', { 'data-k': s.k },
    el('button', { type: 'button', onclick: () => go(`/equipment/${s.route}`) },
      el('span', { class: 'pv-n' }, String(i + 1)),
      el('span', { class: 'pv-name' }, t(`components.${s.k}.name`)),
      el('b', {}, vals[i][0]),
      el('small', {}, vals[i][1])))));

  // hover: one stage lit in the drawing and in the strip; click on the drawing opens the stage
  const lit = (k) => root.querySelectorAll('[data-k]').forEach((n) => n.classList.toggle('lit', n.dataset.k === k));
  root.querySelectorAll('[data-k]').forEach((n) => {
    n.addEventListener('mouseenter', () => lit(n.dataset.k));
    n.addEventListener('mouseleave', () => lit(null));
  });
  fig.querySelectorAll('g[data-k]').forEach((g) => g.addEventListener('click', () => go(`/equipment/${STAGES.find((s) => s.k === g.dataset.k).route}`)));
}

/** The cross-section, as an SVG string. Water level follows the reservoir; flows run with the output. */
function profile(r, lv) {
  const wy = Math.round(330 - 115 * Math.max(0, Math.min(1, lv.levelFrac ?? 1))); // lake surface
  const tw = 476; // tailwater
  const badge = (x, y, n) => `<g class="pv-badge"><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 4.5}">${n}</text></g>`;
  const pen = 'M393,345 L505,357 C565,361 625,394 700,436 C735,454 760,460 819,461';
  return `<svg viewBox="0 0 1300 530" role="img" aria-label="${t('path.aria')}">
  <defs>
    <linearGradient id="pv-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="pv-w0"/><stop offset="1" class="pv-w1"/></linearGradient>
    <marker id="pv-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" class="pv-head-mk"/></marker>
  </defs>
  <!-- head dimension: lake level to tailwater -->
  <g class="pv-dim">
    <line x1="392" y1="${wy}" x2="1284" y2="${wy}"/>
    <line x1="1200" y1="${tw}" x2="1284" y2="${tw}"/>
    <line class="pv-dim-arrow" x1="1272" y1="${wy + 4}" x2="1272" y2="${tw - 4}" marker-start="url(#pv-arr)" marker-end="url(#pv-arr)"/>
    <text x="1262" y="${tw - 34}" text-anchor="end">${t('path.head')}</text>
    <text class="pv-dim-v" x="1262" y="${tw - 12}" text-anchor="end">${fmt(r.Hg, 0)} m</text>
  </g>
  <g data-k="reservoir" class="pv-part">
    <rect x="0" y="${wy}" width="392" height="${384 - wy}" fill="url(#pv-lake)"/>
    <line class="pv-surface" x1="0" y1="${wy}" x2="390" y2="${wy}"/>
  </g>
  <path class="pv-ground" d="M0,530 L0,150 C40,160 70,200 100,260 C140,330 200,370 300,376 L500,376 C560,379 620,410 700,450 C730,465 750,470 790,470 L1300,470 L1300,530 Z"/>
  <g class="pv-river-g">
    <path class="pv-river" d="M900,474 L1300,474 L1300,490 L900,490 Z"/>
  </g>
  <g class="pv-part pv-dam" data-k="reservoir">
    <path d="M386,192 L410,192 L474,377 L386,377 Z"/>
    <rect class="pv-intake" x="378" y="336" width="10" height="18"/>
  </g>
  <g data-k="penstock" class="pv-part">
    <path class="pv-pipe" d="${pen}"/>
    <path class="pv-pipe-in" d="${pen}"/>
    <path class="pv-flow water" d="${pen}"/>
  </g>
  <g data-k="turbine" class="pv-part">
    <rect class="pv-house" x="796" y="410" width="104" height="74"/>
    <path class="pv-flow water" d="M835,478 C850,486 875,482 905,480"/>
    <circle class="pv-casing" cx="835" cy="461" r="17"/>
    <g class="pv-turb"><path d="M835,447 L838,461 L835,475 L832,461 Z M821,461 L835,458 L849,461 L835,464 Z"/></g>
  </g>
  <g data-k="generator" class="pv-part">
    <line class="pv-shaft" x1="835" y1="444" x2="835" y2="430"/>
    <rect class="pv-gen" x="820" y="414" width="30" height="18" rx="2"/>
  </g>
  <g data-k="transformer" class="pv-part">
    <path class="pv-flow power" d="M850,423 L928,423 L928,442 L945,442"/>
    <rect class="pv-tr" x="945" y="436" width="42" height="34" rx="2"/>
    <line class="pv-tr-fin" x1="952" y1="444" x2="952" y2="464"/><line class="pv-tr-fin" x1="960" y1="444" x2="960" y2="464"/><line class="pv-tr-fin" x1="972" y1="444" x2="972" y2="464"/><line class="pv-tr-fin" x1="980" y1="444" x2="980" y2="464"/>
  </g>
  <g data-k="line" class="pv-part">
    <path class="pv-tower" d="M1064,470 L1080,334 L1096,470 M1070,420 L1090,420 M1060,348 L1100,348 M1074,384 L1086,384"/>
    <path class="pv-cable" d="M987,446 Q1030,392 1060,349 M1100,349 Q1160,356 1215,346"/>
    <path class="pv-flow power" d="M987,446 Q1030,392 1060,349 M1100,349 Q1160,356 1215,346"/>
    <text class="pv-grid-label" x="1222" y="322" text-anchor="end">${t('path.grid')}</text>
  </g>
  ${badge(200, wy + 44, 1)}${badge(588, 350, 2)}${badge(812, 506, 3)}${badge(835, 392, 4)}${badge(966, 414, 5)}${badge(1128, 318, 6)}
</svg>`;
}
