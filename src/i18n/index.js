// Tiny translation system. To add a language: copy en.js to xx.js, translate the
// texts, and add it to LANGUAGES below. Missing keys fall back to English.
import en from './en.js';
import fr from './fr.js';

export const LANGUAGES = { en, fr };
let current = localStorage.getItem('lang') || 'en';

export function setLanguage(code) {
  current = LANGUAGES[code] ? code : 'en';
  localStorage.setItem('lang', current);
  document.documentElement.lang = current;
}
export const getLanguage = () => current;

function lookup(dict, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), dict);
}

/** t('ui.title') or t('flags.cavitation', { s: 0.1 }) */
export function t(path, vars) {
  let s = lookup(LANGUAGES[current], path);
  if (s == null) s = lookup(en, path);
  if (s == null) return path;
  if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  return s;
}
