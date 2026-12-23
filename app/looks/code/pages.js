// What Code brings to the pages (app/looks/pages.js). Being drawn: until then its worlds are empty and its words plain.
import { homeLead } from '../../core/house.js';
const None = () => null;
export const worlds = { home: None, unit: None, finished: None, street: None, course: None };
export const Guide = null;
export const voice = {
  lead: homeLead,
  kicker: (k) => k,
  intoUnit: () => 'Open the unit',
  files: 'Your programs',
  fileSays: (n, l) => `${l} lines`,
  home: () => 'Home',
  short: () => false,
  unitLead: (u) => u.title,
  away: (h) => h.title,
  awayKey: 'Back',
  testNote: '',
  finished: (say) => ({ title: say.title, after: say.after, which: '' }),
  drawn: () => false,
  goIn: 'Go in',
};
