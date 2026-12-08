// Compare page: selection chart and every turbine of the library tried on this site.
import { state, recompute, subscribe, CATALOG } from '../app/state.js';
import { el, fill, fmt, fmtP, plantName } from '../app/format.js';
import { t } from '../i18n/index.js';
import { drawSelectionChart, FAMILY_COLORS } from '../ui/blocks.js';
import { compareTurbines } from '../engine/compare.js';
import { go } from '../app/router.js';

let root = null, unsub = null, gi = 0, filter = 'ok';

export function mount(container) {
  gi = Math.min(gi, state.config.groups.length - 1);
  root = el('section', { class: 'v-cmp' });
  container.append(root);
  render();
  unsub = subscribe(() => render());
  window.addEventListener('resize', draw);
}
export function unmount() { unsub?.(); unsub = null; window.removeEventListener('resize', draw); root?.remove(); root = null; }

function draw() {
  const cv = root?.querySelector('canvas.selchart');
  const g = state.result.groups[gi];
  if (cv) drawSelectionChart(cv, g ? { q: g.Qunit, h: state.result.Hn } : null);
}

function render() {
  if (!root) return;
  const res = compareTurbines(state.config, CATALOG, gi);
  const max = Math.max(1e-9, ...res.map((r) => r.delivered));
  const cur = state.config.groups[gi].turbineId;
  const okCount = res.filter((r) => r.ok).length;
  const list = res.filter((r) => filter === 'all' || r.ok || r.id === cur);
  const r0 = state.result;
  fill(root, 
    el('div', { class: 'cmp-chart' },
      el('p', { class: 'eyebrow' }, t('ui.selectionChart')),
      el('h2', {}, `${plantName(state.presetId)} · Hn ${fmt(r0.Hn, 1)} m · Q ${fmt(r0.groups[gi]?.Qunit, 1)} m³/s`),
      el('p', { class: 'muted' }, t('ui.selectionHint')),
      el('canvas', { class: 'selchart' }),
      el('div', { class: 'families' }, Object.keys(FAMILY_COLORS).map((k) => el('span', { style: `--c:${FAMILY_COLORS[k]}` }, t(`types.${k}.name`))))),
    el('div', { class: 'cmp-list' },
      el('p', { class: 'eyebrow' }, t('ui.compare')),
      el('h2', {}, t('ui.compatibleCount', { n: okCount, total: res.length })),
      el('p', { class: 'muted' }, t('ui.compareHint')),
      el('div', { class: 'cmp-tools' },
        state.config.groups.length > 1 ? el('div', { class: 'seg' }, state.config.groups.map((_, i) => el('button', { type: 'button', class: i === gi ? 'on' : '', onclick: () => { gi = i; render(); } }, `G${i + 1}`))) : null,
        el('div', { class: 'seg' }, [['ok', t('ui.onlyCompatible')], ['all', t('ui.showAll')]].map(([k, l]) => el('button', { type: 'button', class: k === filter ? 'on' : '', onclick: () => { filter = k; render(); } }, l)))),
      el('ol', { class: 'replace' }, list.map((x, i) => {
        const tb = CATALOG.turbines.find((y) => y.id === x.id);
        const isCur = x.id === cur;
        return el('li', { class: `${isCur ? 'cur' : ''} ${x.ok ? '' : 'ko'}` },
          el('div', { class: 'rp-name' }, el('b', { style: `--c:${FAMILY_COLORS[x.type]}`, class: 'fam' }, `${String(i + 1).padStart(2, '0')} ${t(`types.${x.type}.name`)}`), el('span', {}, `${fmtP(x.ratedPower)} · ${tb.headRange_m[0]}-${tb.headRange_m[1]} m${tb.reference ? ` · ${tb.reference}` : ''}`), !x.ok && x.dangers[0] ? el('em', {}, t(`flags.${x.dangers[0].key}`, x.dangers[0].vars)) : null),
          el('div', { class: 'rp-val' }, el('span', { class: 'rp-bar' }, el('i', { style: `width:${((x.delivered / max) * 100).toFixed(1)}%` })), el('b', {}, fmtP(x.delivered)), el('small', {}, x.efficiency > 0 ? `η ${fmt(x.efficiency * 100, 1)} %` : '—')),
          isCur ? el('button', { type: 'button', class: 'btn ghost', onclick: () => go(`/equipment/turbine/${gi}`) }, `${t('ui.openSheet')} →`)
            : el('button', { type: 'button', class: 'btn', onclick: () => { const g = state.config.groups[gi]; g.turbineId = x.id; g.generatorId = 'auto'; g.transformerId = 'auto'; recompute(); } }, t('ui.install')));
      }))));
  requestAnimationFrame(draw);
}
