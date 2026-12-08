// Hash router: #/  ·  #/equipment/<kind>/<group>  ·  #/simulation  ·  #/compare
const routes = [];
let current = null;
let outlet = null;
let onChange = null;

export function defineRoute(pattern, view) { routes.push({ re: new RegExp(`^${pattern}$`), view }); }
export function go(path) { if (location.hash !== `#${path}`) location.hash = path; }
export const currentPath = () => location.hash.replace(/^#/, '') || '/';

export function startRouter(container, changed) {
  outlet = container;
  onChange = changed;
  window.addEventListener('hashchange', render);
  render();
}

export function render() {
  const path = currentPath();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    current?.view.unmount();
    outlet.replaceChildren();
    current = { view: r.view, params: m.slice(1) };
    r.view.mount(outlet, ...m.slice(1));
    onChange?.(path);
    return;
  }
  go('/');
}
