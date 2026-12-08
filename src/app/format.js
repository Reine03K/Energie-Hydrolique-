// DOM helper, number formats and display names (all follow the chosen language).
import { t, getLanguage } from '../i18n/index.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(c));
  return e;
}

/** Replace the children of a node, skipping null / false. */
export const fill = (node, ...kids) => node.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));

export const fmt = (v, d = 1) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString(getLanguage(), { maximumFractionDigits: d, minimumFractionDigits: d }));
export const fmtP = (mw) => (Math.abs(mw) >= 1000 ? `${fmt(mw / 1000, 2)} GW` : Math.abs(mw) < 1 && mw !== 0 ? `${fmt(mw * 1000, 0)} kW` : `${fmt(mw, 1)} MW`);
export const fmtE = (mwh) => (mwh >= 1e6 ? `${fmt(mwh / 1e6, 2)} TWh` : mwh >= 1000 ? `${fmt(mwh / 1000, 1)} GWh` : `${fmt(mwh, 0)} MWh`);
/** Value and unit separately, for big displays. */
export function splitP(mw) {
  if (Math.abs(mw) >= 1000) return [fmt(mw / 1000, 2), 'GW'];
  if (Math.abs(mw) < 1 && mw !== 0) return [fmt(mw * 1000, 0), 'kW'];
  return [fmt(mw, Math.abs(mw) < 100 ? 1 : 0), 'MW'];
}
export const pw = (mw) => (mw < 1 ? `${fmt(mw * 1000, 0)} kW` : `${fmt(mw, mw < 10 ? 1 : 0)} MW`);
export const turbineLabel = (tb) => `${t(`types.${tb.type}.name`)} ${pw(tb.ratedPower_MW)}${tb.jets ? ` · ${tb.jets} jets` : ''}`;
export const genLabel = (g) => `${fmt(g.ratedMVA, g.ratedMVA < 10 ? 1 : 0)} MVA · ${g.poles} p · ${g.voltage_kV} kV · ${g.frequency ?? 50} Hz`;
export const trLabel = (x) => `${fmt(x.ratedMVA, x.ratedMVA < 10 ? 1 : 0)} MVA · ${x.lv_kV}/${x.hv_kV} kV · ${x.cooling}`;

const NAMES = { 'grand-maison': "Grand'Maison", montezic: 'Montézic', 'serre-poncon': 'Serre-Ponçon', genissiat: 'Génissiat', blondel: 'André-Blondel', rance: 'La Rance', 'three-gorges': 'Three Gorges', itaipu: 'Itaipu', bieudron: 'Bieudron', 'small-hydro': 'Small hydro' };
export const plantName = (id) => (id === 'small-hydro' ? t('ui.smallHydro') : NAMES[id] ?? id);

/** Digits for an engineering value: more for small numbers. */
export const digits = (v) => (Math.abs(v) < 0.1 && v !== 0 ? 4 : Math.abs(v) < 10 ? 3 : Math.abs(v) > 1e4 ? 0 : 2);
