// Reusable interface pieces: fields, sheets, explained calculations, charts, energy chain.
import { el, fmt, fmtP, digits, turbineLabel } from '../app/format.js';
import { t } from '../i18n/index.js';
import { SOURCES, TYPE_INFO, CATALOG } from '../data/catalog.js';
import { turbineEfficiency, typeParams } from '../engine/turbine.js';
import { G } from '../engine/physics.js';

export const C = { grid: '#262b30', grid2: '#353b42', text: '#8b9399', ink: '#e8e6e1', amber: '#f5a524', water: '#4fc3e8', bad: '#ff5a4f', ok: '#7bd389' };

const getp = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const setp = (obj, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; };

/** Number field: label, value, unit. Optional slider. */
export function numField(label, target, path, { unit = '', step = 'any', min, max, slider, onChange } = {}) {
  const input = el('input', { type: 'number', step, value: getp(target, path), min, max });
  const row = el('label', { class: 'field' }, el('span', { class: 'field-k' }, label));
  let range = null;
  const apply = (v) => { setp(target, path, v); onChange?.(v); };
  input.addEventListener('input', () => { const v = parseFloat(input.value); if (!isFinite(v)) return; if (range) range.value = v; apply(v); });
  row.append(el('span', { class: 'field-v' }, input, unit ? el('i', {}, unit) : null));
  if (slider) {
    range = el('input', { type: 'range', min: slider[0], max: slider[1], step: slider[2] ?? 'any', value: getp(target, path) });
    range.addEventListener('input', () => { input.value = range.value; apply(parseFloat(range.value)); });
    row.append(range);
    row.classList.add('has-range');
  }
  return row;
}

export function selectField(label, value, options, onChange) {
  const s = el('select', { onchange: () => onChange(s.value) });
  for (const o of options) {
    if (o.group) {
      const og = el('optgroup', { label: o.group });
      for (const x of o.items) og.append(el('option', { value: x.value }, x.label));
      s.append(og);
    } else s.append(el('option', { value: o.value }, o.label));
  }
  s.value = value;
  return el('label', { class: 'field field-select' }, el('span', { class: 'field-k' }, label), s);
}

export function kv(rows) {
  return el('dl', { class: 'kv' }, rows.filter(Boolean).map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
}

export function calcBlock(s, i) {
  const vars = Object.entries(s.vars || {}).map(([k, [v, u]]) => el('span', {}, el('var', {}, k), ` = ${typeof v === 'number' ? fmt(v, Number.isInteger(v) ? 0 : digits(v)) : v} ${u}`));
  return el('article', { class: 'calc' },
    el('header', {},
      el('span', { class: 'calc-n' }, String(i + 1).padStart(2, '0')),
      el('h4', {}, t(`calc.${s.id}.t`)),
      el('output', {}, `${fmt(s.value, digits(s.value))} `, el('small', {}, s.unit))),
    el('code', {}, s.formula),
    vars.length ? el('div', { class: 'calc-vars' }, vars) : null,
    el('p', {}, t(`calc.${s.id}.e`)));
}
export const stepsFor = (list, ids) => ids.map((id) => list.find((s) => s.id === id)).filter(Boolean);

export function flagBlock(f) {
  return el('div', { class: `flag ${f.level}` }, el('b', {}, { danger: '!', warn: '△', info: 'i', pro: '+' }[f.level] ?? '·'), el('span', {}, (f.group != null ? `${t('ui.group')} ${f.group + 1} · ` : '') + t(`flags.${f.key}`, f.vars)));
}

export function sourcesBlock(ids) {
  const items = (ids || []).map((id) => SOURCES[id]).filter(Boolean);
  if (!items.length) return null;
  return el('section', { class: 'sources' }, el('h3', { class: 'eyebrow' }, t('ui.sources')),
    el('ol', {}, items.map((s) => el('li', {}, s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.label) : s.label))));
}

export function prosCons(pros, cons) {
  return el('div', { class: 'proscons' },
    el('div', { class: 'pro' }, el('h4', {}, t('ui.pros')), el('p', {}, pros)),
    el('div', { class: 'con' }, el('h4', {}, t('ui.cons')), el('p', {}, cons)));
}

/** All flags of the plant and its groups, most serious first. */
export function allFlags(r) {
  const order = { danger: 0, warn: 1, info: 2, pro: 3 };
  return [...r.flags, ...r.groups.flatMap((g, i) => g.flags.map((f) => ({ ...f, group: i })))].sort((a, b) => order[a.level] - order[b.level]);
}

// ---------- energy chain ----------
export const CHAIN = ['reservoir', 'penstock', 'turbine', 'generator', 'transformer', 'line'];

/** Power at each stage of the chain, from the water to the grid. */
export function chainValues(r) {
  const Pavail = (r.rho * G * r.Q * r.Hg) / 1e6;
  const g0 = r.groups[0];
  return [
    { kind: 'reservoir', route: 'reservoir', p: Pavail, sub: `H ${fmt(r.Hg, 0)} m · Q ${fmt(r.Q, r.Q < 10 ? 2 : 0)} m³/s` },
    { kind: 'penstock', route: 'penstock', p: r.Phyd, loss: Pavail - r.Phyd, sub: `Hn ${fmt(r.Hn, 1)} m · v ${fmt(r.velocity, 1)} m/s` },
    { kind: 'turbine', route: 'turbine/0', p: r.Pshaft, loss: r.Phyd - r.Pshaft, sub: g0 ? `η ${fmt(g0.etaT * 100, 1)} % · ${fmt(g0.turbine.ratedSpeed_rpm, 0)} rpm` : '' },
    { kind: 'generator', route: 'generator/0', p: r.Pgen, loss: r.Pshaft - r.Pgen, sub: g0 ? `${t('ui.load')} ${fmt(g0.genLoad * 100, 0)} %` : '' },
    { kind: 'transformer', route: 'transformer/0', p: r.Ptr, loss: r.Pgen - r.Ptr, sub: g0 ? `${g0.transformer.lv_kV}/${g0.transformer.hv_kV} kV · ${fmt(g0.trLoad * 100, 0)} %` : '' },
    { kind: 'line', route: 'line', p: r.delivered, loss: r.lineLoss, sub: `η ${fmt(r.etaGlobal * 100, 1)} %` },
  ];
}

/** Horizontal energy chain: one node per stage, losses between, animated flow. */
export function energyChain(r, { active, onGo, onHover, live } = {}) {
  const vals = chainValues(r);
  const P0 = vals[0].p || 1;
  const strip = el('nav', { class: 'chain', 'aria-label': t('ui.energyFlow') });
  const speed = live != null ? live : r.capacity > 0 ? r.delivered / r.capacity : 0;
  strip.style.setProperty('--flow-speed', `${(2.4 - 1.9 * Math.min(1, Math.max(0, speed))).toFixed(2)}s`);
  strip.classList.toggle('stopped', speed <= 0.001);
  vals.forEach((v, i) => {
    if (i > 0) {
      strip.append(el('div', { class: `chain-link ${i <= 1 ? 'water' : 'power'}` },
        el('span', { class: 'chain-dash' }),
        el('em', {}, `−${fmtP(Math.max(0, v.loss))}`)));
    }
    const pct = (v.p / P0) * 100;
    const node = el('button', { type: 'button', class: `chain-node ${v.kind === active ? 'on' : ''} ${i === 0 ? 'water' : ''}`, onclick: () => onGo?.(v.route) },
      el('span', { class: 'chain-n' }, String(i === 0 ? 1 : i + 2).padStart(2, '0')),
      el('span', { class: 'chain-t' }, t(`components.${v.kind}.name`)),
      el('strong', {}, fmtP(v.p)),
      el('span', { class: 'chain-bar' }, el('i', { style: `width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%` })),
      el('span', { class: 'chain-s' }, `${fmt(pct, 1)} % · ${v.sub}`));
    node.addEventListener('pointerenter', () => onHover?.(v.kind));
    node.addEventListener('pointerleave', () => onHover?.(null));
    strip.append(node);
  });
  return strip;
}

// ---------- charts ----------
export function setupCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  c.width = Math.max(1, w * dpr); c.height = Math.max(1, h * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.font = '11px "IBM Plex Mono", monospace';
  return { ctx, w, h };
}

export function drawEfficiency(c, tb, h, opening) {
  const { ctx, w, h: H } = setupCanvas(c);
  const pad = { l: 40, r: 10, t: 12, b: 26 };
  const X = (a) => pad.l + (a / 1.1) * (w - pad.l - pad.r);
  const Y = (e) => H - pad.b - e * (H - pad.t - pad.b);
  ctx.strokeStyle = C.grid; ctx.fillStyle = C.text; ctx.lineWidth = 1;
  for (const e of [0, 0.25, 0.5, 0.75, 1]) { ctx.beginPath(); ctx.moveTo(pad.l, Y(e)); ctx.lineTo(w - pad.r, Y(e)); ctx.stroke(); ctx.fillText(`${e * 100}%`, 2, Y(e) + 4); }
  for (const a of [0, 0.25, 0.5, 0.75, 1]) ctx.fillText(`${a * 100}%`, X(a) - 10, H - 8);
  const p = typeParams(tb);
  ctx.fillStyle = 'rgba(255,90,79,0.08)'; ctx.fillRect(pad.l, pad.t, X(p.qmin) - pad.l, H - pad.t - pad.b);
  ctx.fillStyle = C.bad; ctx.fillText(`a_min ${Math.round(p.qmin * 100)}%`, pad.l + 4, pad.t + 12);
  const curve = (hh, color, dash = [], width = 2) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
    let started = false;
    for (let a = 0; a <= 1.1; a += 0.004) {
      const e = turbineEfficiency(tb, a, hh);
      if (e <= 0) { started = false; continue; }
      if (!started) { ctx.moveTo(X(a), Y(e)); started = true; } else ctx.lineTo(X(a), Y(e));
    }
    ctx.stroke(); ctx.setLineDash([]);
  };
  curve(1, C.grid2, [4, 4], 1.5);
  curve(h, C.amber, [], 2.5);
  const e = turbineEfficiency(tb, opening, h);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(X(opening), Y(0)); ctx.lineTo(X(opening), Y(e)); ctx.lineTo(pad.l, Y(e)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(X(opening), Y(e), 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillText(`η ${fmt(e * 100, 1)} %`, X(opening) + 8, Y(e) - 8);
}

/** Power (bars) and level (line) over the simulation, with a time cursor. */
export function drawTimeChart(c, sr, site, cursor, hover) {
  const { ctx, w, h } = setupCanvas(c);
  const pad = { l: 54, r: 54, t: 16, b: 26 };
  const n = sr.t.length;
  const X = (i) => pad.l + (i / Math.max(1, n - 1)) * (w - pad.l - pad.r);
  const net = sr.power.map((p, i) => p - sr.pump[i]);
  const pMax = Math.max(1, ...net), pMin = Math.min(0, ...net);
  const lMax = Math.max(...sr.level, site.levelMax), lMin = Math.min(...sr.level, site.levelMin);
  const YP = (p) => h - pad.b - ((p - pMin) / (pMax - pMin)) * (h - pad.t - pad.b);
  const YL = (l) => h - pad.b - ((l - lMin) / Math.max(0.01, lMax - lMin)) * (h - pad.t - pad.b);
  // peak-price hours shaded
  ctx.fillStyle = 'rgba(245,165,36,0.05)';
  const pk = Math.max(...sr.price);
  sr.price.forEach((p, i) => { if (p >= pk - 1e-9) ctx.fillRect(X(i), pad.t, Math.max(1, (w - pad.l - pad.r) / n), h - pad.t - pad.b); });
  ctx.strokeStyle = C.grid; ctx.fillStyle = C.text; ctx.lineWidth = 1;
  const days = Math.ceil(n / 24);
  const stepD = days > 60 ? 30 : days > 14 ? 7 : 1;
  for (let d = 0; d <= days; d += stepD) { const x = X(d * 24); ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, h - pad.b); ctx.stroke(); ctx.fillText(`${t('ui.dayShort')}${d + 1}`, x + 3, h - 8); }
  for (let k = 0; k <= 4; k++) {
    const p = pMin + ((pMax - pMin) * k) / 4, y = YP(p);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillStyle = C.amber; ctx.fillText(fmt(p, 0), 4, y + 4);
    ctx.fillStyle = C.water; ctx.fillText(fmt(lMin + ((lMax - lMin) * k) / 4, 1), w - pad.r + 6, YL(lMin + ((lMax - lMin) * k) / 4) + 4);
  }
  ctx.fillStyle = C.amber; ctx.fillText('MW', 4, pad.t - 4);
  ctx.fillStyle = C.water; ctx.fillText('m', w - pad.r + 6, pad.t - 4);
  const bw = Math.max(1, (w - pad.l - pad.r) / n);
  net.forEach((p, i) => { ctx.fillStyle = p >= 0 ? 'rgba(245,165,36,0.75)' : 'rgba(79,195,232,0.55)'; ctx.fillRect(X(i), Math.min(YP(p), YP(0)), bw, Math.max(1, Math.abs(YP(p) - YP(0)))); });
  if (pMin < 0) { ctx.strokeStyle = C.grid2; ctx.beginPath(); ctx.moveTo(pad.l, YP(0)); ctx.lineTo(w - pad.r, YP(0)); ctx.stroke(); }
  ctx.strokeStyle = C.water; ctx.lineWidth = 2; ctx.beginPath();
  sr.level.forEach((l, i) => (i ? ctx.lineTo(X(i), YL(l)) : ctx.moveTo(X(i), YL(l))));
  ctx.stroke();
  // limits
  ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(79,195,232,0.4)'; ctx.lineWidth = 1;
  for (const l of [site.levelMin, site.levelMax]) { ctx.beginPath(); ctx.moveTo(pad.l, YL(l)); ctx.lineTo(w - pad.r, YL(l)); ctx.stroke(); }
  ctx.setLineDash([]);
  const mark = (k, color) => { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(k) + bw / 2, pad.t); ctx.lineTo(X(k) + bw / 2, h - pad.b); ctx.stroke(); };
  if (hover != null) mark(hover, 'rgba(232,230,225,0.35)');
  if (cursor != null) mark(cursor, C.ink);
  return { X, pad, n, w };
}

/** Classic selection chart: head vs flow per unit (log-log), one zone per family. */
export const FAMILY_COLORS = { pelton: '#ff7a59', turgo: '#ffb05c', crossflow: '#c9a26b', francis: '#4fc3e8', pumpTurbine: '#9d8cff', deriaz: '#3fd1b5', kaplan: '#8bd96a', bulb: '#d5dde2', propeller: '#8b9399', screw: '#e8d26a' };
export function drawSelectionChart(c, point) {
  const { ctx, w, h } = setupCanvas(c);
  const pad = { l: 56, r: 14, t: 14, b: 38 };
  const qMin = 0.05, qMax = 2000, hMin = 1, hMax = 2500;
  const X = (q) => pad.l + (Math.log10(q / qMin) / Math.log10(qMax / qMin)) * (w - pad.l - pad.r);
  const Y = (H) => h - pad.b - (Math.log10(H / hMin) / Math.log10(hMax / hMin)) * (h - pad.t - pad.b);
  const Qof = (P, H) => (P * 1e6) / (1000 * G * H * 0.9);
  ctx.save(); ctx.beginPath(); ctx.rect(pad.l, pad.t, w - pad.l - pad.r, h - pad.t - pad.b); ctx.clip();
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  for (const q of [0.1, 1, 10, 100, 1000]) { ctx.beginPath(); ctx.moveTo(X(q), pad.t); ctx.lineTo(X(q), h - pad.b); ctx.stroke(); }
  for (const H of [1, 10, 100, 1000]) { ctx.beginPath(); ctx.moveTo(pad.l, Y(H)); ctx.lineTo(w - pad.r, Y(H)); ctx.stroke(); }
  ctx.setLineDash([2, 5]); ctx.strokeStyle = C.grid2;
  for (const P of [0.01, 0.1, 1, 10, 100, 1000]) {
    ctx.beginPath(); ctx.moveTo(X(Qof(P, hMax)), Y(hMax)); ctx.lineTo(X(Qof(P, hMin)), Y(hMin)); ctx.stroke();
    const Hl = Math.min(1800, Math.max(1.5, Qof(P, 1) / 40));
    ctx.fillStyle = C.text; ctx.fillText(`${P} MW`, X(Qof(P, Hl)) + 4, Y(Hl));
  }
  ctx.setLineDash([]);
  for (const [type, info] of Object.entries(TYPE_INFO)) {
    const [h0, h1] = info.head, [p0, p1] = info.power;
    const pts = [[Qof(p0, h0), h0], [Qof(p1, h0), h0], [Qof(p1, h1), h1], [Qof(p0, h1), h1]];
    ctx.fillStyle = FAMILY_COLORS[type] + '14'; ctx.strokeStyle = FAMILY_COLORS[type] + '99';
    ctx.beginPath(); pts.forEach(([q, H], i) => (i ? ctx.lineTo(X(q), Y(H)) : ctx.moveTo(X(q), Y(H)))); ctx.closePath(); ctx.fill(); ctx.stroke();
    const hm = Math.sqrt(h0 * h1);
    const qc = Math.sqrt(Qof(p0, hm) * Qof(p1, hm));
    ctx.fillStyle = FAMILY_COLORS[type]; ctx.font = '600 11px "IBM Plex Sans Condensed", sans-serif';
    ctx.fillText(t(`types.${type}.name`).split(' ')[0].toUpperCase(), X(qc) - 18, Y(hm));
    ctx.font = '11px "IBM Plex Mono", monospace';
  }
  for (const tb of CATALOG.turbines) {
    const q = Qof(tb.ratedPower_MW, tb.ratedHead_m);
    ctx.fillStyle = FAMILY_COLORS[tb.type]; ctx.beginPath(); ctx.arc(X(q), Y(tb.ratedHead_m), 2.5, 0, Math.PI * 2); ctx.fill();
  }
  if (point && point.q > 0 && point.h > 0) {
    const x = X(point.q), y = Y(point.h);
    ctx.strokeStyle = C.amber; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, h - pad.b); ctx.lineTo(x, y); ctx.lineTo(pad.l, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#101214'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = C.text;
  for (const q of [0.1, 1, 10, 100, 1000]) ctx.fillText(String(q), X(q) - 8, h - pad.b + 16);
  for (const H of [1, 10, 100, 1000]) ctx.fillText(`${H} m`, 6, Y(H) + 4);
  ctx.fillText(t('ui.flowPerUnit'), w / 2 - 60, h - 6);
}

export { turbineLabel };
