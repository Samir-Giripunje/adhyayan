// What the House brings to the pages (app/looks/pages.js): its worlds, Diya who shows the way, and the words of a house
// whose lamps are lessons.
import { html } from '../../lib.js';
import { homeLead, numberWord } from '../../core/house.js';
import { litWords } from '../rows.js';
import { HomeWorld, drawable } from './home.js';
import { UnitWorld, shortSide } from './room.js';
import { FinishedWorld } from './finished.js';
import { StreetWorld, CourseWorld } from './street.js';
import { Diya } from './common.js';
import { Nook } from './nook.js';
import { useCourseStory } from '../data.js';

export const worlds = { home: HomeWorld, unit: UnitWorld, finished: FinishedWorld, street: StreetWorld, course: CourseWorld };
export const Guide = Diya;
export const Mark = null;

// The unit's room with every lamp lit.
export function Passed({ courseId, unitId }) {
  const { story } = useCourseStory(courseId);
  return html`<${Nook} courseId=${courseId} topicId=${story.byId[unitId]?.lessons[0]?.id} burn="all" cover />`;
}

const KICKER = { resume: 'Go on where you stopped', next: 'Next', start: 'Start here', where: 'Where you are', done: 'The house is yours' };

export const voice = {
  lead: homeLead,
  kicker: (kind) => KICKER[kind],
  intoUnit: () => 'Look into the room',
  files: 'Your files',
  fileSays: (name, lines) => `${lines} ${lines === 1 ? 'line' : 'lines'}`,
  home: (view) => (drawable(view.courseId, view.story) ? 'The whole house' : 'Home'),
  short: shortSide,
  unitLead: (unit, story) => (unit.lit || unit.half
    ? `${litWords(unit)}${unit.project ? (unit.project.state === 'done' ? ' The stove is burning too.' : ' The stove waits for your project.') : ''}`
    : `Unit ${unit.n} of ${story.units.length}. This room is not lit yet: ${numberWord(unit.total)} lessons will light it.`),
  away: (here) => `You are looking ahead. Your lamp stands in ${here.title}.`,
  awayKey: 'Back to your lamp',
  testNote: 'Opens the door to the next room',
  finished: (say) => ({ title: say.title, after: say.after, which: '' }),
  drawn: drawable,
  goIn: 'Go in',
};
