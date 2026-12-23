// Which look the app wears, and the views of it. A look is a sheet of tokens (app/css/look-*.css) and, for the screens
// that are real drawings (home, a room, the street, the finished moment), its own folder of views. A look with no view
// of its own for a screen falls back to the plain one, so a new look is a sheet and, when wanted, one folder.
import * as house from './house/index.js';
import * as plain from './plain/index.js';

export const LOOKS = { house };
export const lookName = (settings) => (LOOKS[settings?.look] ? settings.look : settings?.look === 'code' ? 'code' : 'house');
export const viewOf = (name, settings) => LOOKS[lookName(settings)]?.[name] || plain[name];

// The one attribute every sheet of a look hangs on. index.html sets it before the first paint as well.
export function applyLook(settings) {
  document.documentElement.setAttribute('data-look', lookName(settings));
}
