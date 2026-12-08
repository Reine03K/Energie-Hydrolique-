// One WebGL scene of each kind for the whole app, moved between pages.
import { Landscape } from '../scene/landscape.js';
import { Studio } from '../scene/studio.js';

let landscape = null, studio = null;
export const getLandscape = () => (landscape ||= new Landscape());
export const getStudio = () => (studio ||= new Studio());
if (import.meta.env?.DEV) window.__scenes = { getLandscape, getStudio };
