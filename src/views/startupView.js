// Start-up page: how a unit is started, step by step, on a large cut-away 3D view.
import { state, subscribe } from '../app/state.js';
import { el, fill, fmt, plantName, turbineLabel } from '../app/format.js';
import { t } from '../i18n/index.js';
import { UnitScene } from '../scene/unitScene.js';
import { go } from '../app/router.js';

const DUR = [8, 5, 3.5, 8, 4, 7, 9]; // seconds per step at ×1
const G_NL = 0.1; // no-load gate opening
const CAMS = [
  [[-6, 5, 14], [-10, -0.5, -4]],
  [[-1, 3.5, 10], [-5, -0.3, -3.5]],
  [[5, 5, 10], [0, 0, -0.5]],
  [[9, 6, 14], [0, 1.5, 0]],
  [[6.5, 10.5, 9.5], [0, 7.4, 0]],
  [[9, 9, 13], [2, 7, 0]],
  [[17, 9, 22], [-1, 2.5, 0]],
];

let root = null, scene = null, unsub = null, raf = null;
let step = -1, p = 0, playing = false, speed = 1, last = 0;

export function mount(container) {
  scene ||= new UnitScene();
  root = el('section', { class: 'v-start' });
  const stage = el('div', { class: 'st-stage' });
  root.append(stage, el('aside', { class: 'st-panel', id: 'st-panel' }), el('ol', { class: 'st-steps', id: 'st-steps' }));
  stage.append(el('div', { class: 'st-canvas', id: 'st-canvas' }), el('div', { class: 'st-title', id: 'st-title' }), el('div', { class: 'st-hud', id: 'st-hud' }));
  container.append(root);
  scene.mount(root.querySelector('#st-canvas'));
  reset();
  // dev hook: freeze the sequence at a given step for screenshots
  if (import.meta.env.DEV) window.__startup = { scene, at(k, q) { step = k; p = q; playing = false; lastKey = ''; apply(); const c = CAMS[Math.min(k, 6)]; scene.camera.position.set(...c[0]); scene.controls.target.set(...c[1]); scene.fly = null; for (let i = 0; i < 40; i++) scene.tick(); } };
  unsub = subscribe(() => apply());
  last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && step >= 0 && step < DUR.length) {
      p += (dt * speed) / DUR[step];
      if (p >= 1) { if (step < DUR.length - 1) { step++; p = 0; camFor(step); } else { p = 1; step = DUR.length; playing = false; } }
    }
    apply();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

export function unmount() {
  cancelAnimationFrame(raf); unsub?.(); unsub = null;
  scene.unmount();
  root?.remove(); root = null;
}

function reset() { step = -1; p = 0; playing = false; scene.flyTo([17, 9, 22], [-1, 2.2, 0]); }
function start() { if (step < 0 || step >= DUR.length) { step = 0; p = 0; camFor(0); } playing = true; }
function jump(k) { step = k; p = 0; camFor(k); playing = true; }
function camFor(k) { const c = CAMS[k]; if (c) scene.flyTo(c[0], c[1]); }

/** Plant values used by the sequence. */
function plant() {
  const r = state.result, g = r.groups[0];
  return {
    r, g, Hg: r.Hg, rpmN: g.turbine.ratedSpeed_rpm, f: state.config.frequency ?? 50,
    U: g.generator.voltage_kV, P: g.electric, gt: Math.max(G_NL + 0.05, g.opening), Q: g.Qunit,
    poles: g.generator.poles,
  };
}

/** Machine state at a given step and progress. */
function machine(k, q, pl) {
  const s = { intake: 0, fill: 0, valve: 0, gate: 0, rpm: 0, excite: 0, breaker: false, phase: null, power: 0, flowFrac: 0 };
  if (k < 0) return s;
  const done = (i) => k > i;
  const at = (i) => (k === i ? q : done(i) ? 1 : 0);
  s.intake = Math.min(1, at(0) * 3);
  s.fill = Math.max(0, Math.min(1, (at(0) - 0.25) / 0.75));
  s.valve = at(1) < 0.4 ? 0 : (at(1) - 0.4) / 0.6;
  const g3 = at(2), g4 = at(3), g6 = at(6);
  s.gate = G_NL * Math.min(1, g3 * 1.6) * (k === 3 ? 1 + 0.5 * Math.exp(-4 * g4) * (1 - g4) : 1);
  if (k >= 6) s.gate = G_NL + (pl.gt - G_NL) * (k === 6 ? smooth(g6) : 1);
  if (k === 2) s.rpm = pl.rpmN * 0.18 * g3 * g3;
  if (k === 3) { const x = g4; s.rpm = pl.rpmN * (0.18 + 0.82 * (1 - Math.exp(-4.2 * x) * Math.cos(5.2 * x))); if (x > 0.85) s.rpm += (pl.rpmN - s.rpm) * ((x - 0.85) / 0.15); }
  if (k >= 4) s.rpm = pl.rpmN;
  s.excite = at(4);
  if (k === 5) { s.rpm = pl.rpmN * (1 + 0.004 * (1 - at(5))); s.phase = TAU * 2.5 * (1 - at(5)) ** 2; }
  s.breaker = k >= 6;
  s.power = k >= 6 ? (k === 6 ? smooth(g6) : 1) : 0;
  s.flowFrac = s.valve > 0 ? Math.max(s.gate / pl.gt, 0) : 0;
  return s;
}
const TAU = Math.PI * 2;
const smooth = (x) => x * x * (3 - 2 * x);

function apply() {
  if (!root) return;
  const pl = plant();
  const k = Math.min(step, DUR.length - 1);
  const s = machine(step >= DUR.length ? DUR.length - 1 : step, step >= DUR.length ? 1 : p, pl);
  scene.setState({ ...s, rpmN: pl.rpmN });
  render(pl, s, k);
}

let lastKey = '';
function render(pl, s, k) {
  const fHz = pl.f * (s.rpm / pl.rpmN);
  const U = pl.U * s.excite * (s.rpm / pl.rpmN);
  const P = pl.P * s.power;
  const Q = pl.Q * s.flowFrac * (s.valve > 0 ? 1 : 0);
  const head = pl.Hg * s.fill;
  const vars = { H: fmt(pl.Hg, 0), bar: fmt((pl.Hg * 9.81) / 100, 1), n: fmt(pl.rpmN, 1), p: pl.poles, f: pl.f, U: fmt(pl.U, 1), P: fmt(pl.P, 1), gates: 20 };
  const finished = step >= DUR.length;
  const cur = step < 0 ? null : finished ? 'done' : `s${k + 1}`;
  // title over the 3D view
  const key = `${cur}|${state.presetId}|${playing}`;
  if (key !== lastKey) {
    lastKey = key;
    fill(root.querySelector('#st-title'),
      el('p', { class: 'eyebrow' }, cur && cur !== 'done' ? `${t('startup.step')} ${k + 1} / 7` : t('startup.eyebrow')),
      el('h1', {}, cur ? t(`startup.${cur}.t`) : t('startup.title')),
      el('p', { class: 'st-lede' }, cur ? t(`startup.${cur}.d`, vars) : t('startup.lede', { plant: plantName(state.presetId), turbine: turbineLabel(pl.g.turbine) })));
    fill(root.querySelector('#st-steps'), DUR.map((_, i) => el('li', { class: i < step || finished ? 'done' : i === step ? 'on' : '' },
      el('button', { type: 'button', onclick: () => jump(i) }, el('b', {}, String(i + 1).padStart(2, '0')), el('span', {}, t(`startup.s${i + 1}.short`)), el('i', {})))));
    renderPanel(pl);
  }
  // progress bar of the current step
  const bars = root.querySelectorAll('.st-steps li i');
  bars.forEach((b, i) => { b.style.width = `${(i < step || finished ? 1 : i === step ? p : 0) * 100}%`; });
  // live values
  const box = root.querySelector('#st-hud');
  const val = (id, txt, cls) => { const e = box.querySelector(`[data-v="${id}"]`); if (e) { e.firstChild.textContent = txt; e.parentElement.className = `hv ${cls || ''}`; } };
  if (!box.firstChild) {
    const H = (id, label, unit) => el('div', { class: 'hv' }, el('span', {}, label), el('b', { 'data-v': id }, '—', el('small', {}, unit)), el('em', { 'data-bar': id }));
    fill(box,
      H('head', t('startup.vHead'), ' m'), H('valve', t('startup.vValve'), ' %'), H('gate', t('startup.vGate'), ' %'),
      H('rpm', t('startup.vSpeed'), ' rpm'), H('f', t('startup.vFreq'), ' Hz'), H('U', t('startup.vVolt'), ' kV'),
      H('br', t('startup.vBreaker'), ''), H('Q', t('ui.flow'), ' m³/s'), H('P', t('startup.vPower'), ' MW'));
  }
  val('head', fmt(head, 0), s.fill > 0.99 ? 'water' : '');
  val('valve', fmt(s.valve * 100, 0), s.valve > 0.99 ? 'water' : '');
  val('gate', fmt(s.gate * 100, 1), s.gate > 0 ? 'amber' : '');
  val('rpm', fmt(s.rpm, 1), Math.abs(s.rpm - pl.rpmN) < 0.5 ? 'ok' : s.rpm > 0 ? 'amber' : '');
  val('f', fmt(fHz, 2), Math.abs(fHz - pl.f) < 0.05 ? 'ok' : '');
  val('U', fmt(U, 1), s.excite > 0.99 ? 'ok' : s.excite > 0 ? 'amber' : '');
  val('br', s.breaker ? t('startup.closed') : t('startup.open'), s.breaker ? 'ok' : '');
  val('Q', fmt(Q, 1), Q > 0 ? 'water' : '');
  val('P', fmt(P, 1), P > 0 ? 'amber' : '');
  const barOf = (id, x) => { const e = box.querySelector(`[data-bar="${id}"]`); if (e) e.style.width = `${Math.max(0, Math.min(1, x)) * 100}%`; };
  barOf('head', s.fill); barOf('valve', s.valve); barOf('gate', s.gate / 1.1); barOf('rpm', s.rpm / pl.rpmN / 1.1); barOf('f', fHz / pl.f / 1.1); barOf('U', U / pl.U / 1.1); barOf('br', s.breaker ? 1 : 0); barOf('Q', s.flowFrac); barOf('P', s.power);
  drawScope(s, fHz, pl);
}

function renderPanel(pl) {
  const panel = root.querySelector('#st-panel');
  const finished = step >= DUR.length;
  fill(panel,
    el('p', { class: 'eyebrow' }, t('startup.control')),
    el('h2', {}, plantName(state.presetId)),
    el('p', { class: 'muted small' }, `${t('ui.group')} 1 · ${turbineLabel(pl.g.turbine)}`),
    pl.g.turbine.type !== 'francis' && pl.g.turbine.type !== 'pumpTurbine' ? el('p', { class: 'flag info' }, el('b', {}, 'i'), el('span', {}, t('startup.francisNote'))) : null,
    el('div', { class: 'st-ctrl' },
      el('button', { type: 'button', class: 'btn big', onclick: () => { if (playing) playing = false; else start(); lastKey = ''; } }, playing ? `❚❚  ${t('ui.pause')}` : step >= 0 && !finished ? `▶  ${t('startup.resume')}` : `▶  ${t('startup.start')}`),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => { reset(); lastKey = ''; } }, t('startup.reset'))),
    el('div', { class: 'seg' }, [0.5, 1, 2, 4].map((v) => el('button', { type: 'button', class: v === speed ? 'on' : '', onclick: () => { speed = v; lastKey = ''; } }, `×${v}`))),
    el('p', { class: 'eyebrow', style: 'margin-top:18px' }, t('startup.scope')),
    el('canvas', { class: 'scope', id: 'scope' }),
    el('p', { class: 'muted small' }, t('startup.scopeHint')),
    el('p', { class: 'eyebrow', style: 'margin-top:18px' }, t('startup.legend')),
    el('ul', { class: 'st-legend' },
      el('li', { class: 'water' }, t('startup.lgWater')), el('li', { class: 'gate' }, t('startup.lgGate')), el('li', { class: 'runner' }, t('startup.lgRunner')), el('li', { class: 'power' }, t('startup.lgPower'))),
    el('button', { type: 'button', class: 'btn ghost', style: 'margin-top:14px', onclick: () => go('/equipment/turbine/0') }, `${t('startup.toSheet')} →`));
}

function drawScope(s, fHz, pl) {
  const c = root.querySelector('#scope');
  if (!c) return;
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 10;
  ctx.strokeStyle = '#353b42'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; const r0 = i % 6 === 0 ? R - 10 : R - 5; ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); ctx.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.stroke(); }
  ctx.fillStyle = '#7bd389'; ctx.beginPath(); ctx.moveTo(cx - 6, cy - R - 2); ctx.lineTo(cx + 6, cy - R - 2); ctx.lineTo(cx, cy - R + 8); ctx.fill();
  ctx.font = '11px "IBM Plex Mono", monospace'; ctx.fillStyle = '#8b9399';
  ctx.fillText(t('startup.slow'), 8, h - 8); ctx.fillText(t('startup.fast'), w - 52, h - 8);
  let a = null;
  if (s.phase != null) a = s.phase;
  else if (s.breaker) a = 0;
  if (a != null) {
    ctx.strokeStyle = s.breaker ? '#7bd389' : '#f5a524'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * (R - 14), cy - Math.cos(a) * (R - 14)); ctx.stroke();
  }
  ctx.fillStyle = '#e8e6e1'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
  ctx.fillStyle = s.breaker ? '#7bd389' : '#8b9399'; ctx.font = '500 12px "IBM Plex Mono", monospace';
  const txt = s.rpm > 0 ? `Δf ${fmt(fHz - pl.f, 2)} Hz` : t('startup.stopped');
  ctx.fillText(txt, cx - ctx.measureText(txt).width / 2, cy + R * 0.5);
}
