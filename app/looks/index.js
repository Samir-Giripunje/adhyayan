// Which look the app wears. Home, a unit, the street and the finished lesson are pages written once for every look
// (app/views/pages), each drawing the look's own world (app/looks/pages.js). What else a look draws itself (the room beside
// a lesson's last screen, its guide) is in its folder; a look that has none draws nothing there.
import { lookName } from './name.js';
import { HomeView } from '../views/pages/home.js';
import { UnitView } from '../views/pages/unit.js';
import { StreetView } from '../views/pages/street.js';
import { FinishedView } from '../views/pages/finished.js';
export { lookName };

const PAGES = { HomeView, RoomView: UnitView, StreetView, FinishedView };
export const viewOf = (name) => PAGES[name];

// The one attribute every sheet of a look hangs on. index.html sets it before the first paint as well.
export function applyLook(settings) {
  document.documentElement.setAttribute('data-look', lookName(settings));
}
