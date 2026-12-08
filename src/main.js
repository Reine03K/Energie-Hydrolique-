// Entry point: top bar, router and pages.
import '@fontsource/ibm-plex-sans-condensed/400.css';
import '@fontsource/ibm-plex-sans-condensed/500.css';
import '@fontsource/ibm-plex-sans-condensed/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-sans/400.css';
import './style.css';
import { state, loadPreset, subscribe, PRESETS } from './app/state.js';
import { el, fill, fmt, fmtP, splitP, plantName } from './app/format.js';
import { t, setLanguage, getLanguage, LANGUAGES } from './i18n/index.js';
import { defineRoute, startRouter, render as rerender, go, currentPath } from './app/router.js';
import * as plantView from './views/plantView.js';
import * as equipmentView from './views/equipmentView.js';
import * as simulationView from './views/simulationView.js';
import * as compareView from './views/compareView.js';
import * as startupView from './views/startupView.js';

defineRoute('/', plantView);
defineRoute('/equipment/(\\w+)(?:/(\\d+))?', equipmentView);
defineRoute('/simulation', simulationView);
defineRoute('/compare', compareView);
defineRoute('/startup', startupView);

const bar = document.getElementById('bar');

function renderBar() {
  const r = state.result;
  const path = currentPath();
  const link = (p, key, match) => el('a', { href: `#${p}`, class: match ? 'on' : '' }, t(key));
  const plant = el('select', { class: 'plant-select', 'aria-label': t('ui.preset'), onchange: (e) => loadPreset(e.target.value) },
    PRESETS.map((p) => el('option', { value: p.id }, `${plantName(p.id)} — ${t(`plantTypes.${p.plantType}.name`)}`)));
  plant.value = state.presetId;
  const lang = el('select', { class: 'lang', 'aria-label': t('ui.language'), onchange: (e) => { setLanguage(e.target.value); document.title = t('ui.title'); rerender(); renderBar(); } },
    Object.entries(LANGUAGES).map(([code, d]) => el('option', { value: code }, code.toUpperCase())));
  lang.value = getLanguage();
  const [v, u] = splitP(r.delivered);
  fill(bar, 
    el('a', { href: '#/', class: 'brand' },
      el('span', { class: 'mark', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 5h18M3 5v14h18" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 15c2-3 4-3 6 0s4 3 6 0" fill="none" stroke="#4fc3e8" stroke-width="1.8"/><path d="M12 5v6" stroke="#f5a524" stroke-width="1.8"/></svg>' }),
      el('span', { class: 'brand-t' }, el('b', {}, 'HYDRO'), el('span', {}, 'SIM'))),
    el('div', { class: 'plant-pick' }, el('span', { class: 'eyebrow' }, t('ui.preset')), plant),
    el('nav', { class: 'mainnav' },
      link('/', 'ui.navPlant', path === '/' || path.startsWith('/equipment')),
      link('/startup', 'ui.navStartup', path === '/startup'),
      link('/simulation', 'ui.navSim', path === '/simulation'),
      link('/compare', 'ui.navCompare', path === '/compare')),
    el('div', { class: 'bar-live', title: t('ui.delivered') },
      el('span', { class: 'dot ' + (r.delivered > 0 ? 'on' : '') }),
      el('span', { class: 'eyebrow' }, t('ui.gridNow')),
      el('b', {}, v, el('small', {}, ` ${u}`)),
      el('span', { class: 'sep' }), el('span', { class: 'eyebrow' }, 'η'), el('b', {}, fmt(r.etaGlobal * 100, 1), el('small', {}, ' %'))),
    lang);
}

const params = new URLSearchParams(location.search);
setLanguage(params.get('lang') || getLanguage());
document.title = t('ui.title');
loadPreset(PRESETS.some((p) => p.id === params.get('plant')) ? params.get('plant') : state.presetId);
subscribe(() => renderBar());
renderBar();
startRouter(document.getElementById('page'), () => renderBar());
window.__go = go;
