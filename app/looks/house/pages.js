// What the House brings to the pages (app/looks/pages.js): its worlds, Diya who shows the way, and the words of a house
// whose lamps are lessons.
import { html } from '../../lib.js';
import { homeLead, numberWord } from '../../core/house.js';
import { litWords } from '../rows.js';
import { HomeWorld } from './home.js';
import { wordsOf } from './houses.js';
import { UnitWorld, shortSide } from './room.js';
import { FinishedWorld } from './finished.js';
import { StreetWorld, CourseWorld } from './street.js';
import { Ground, PlanWorld, RoomSign } from './plan.js';
import { Diya } from './common.js';
import { Nook } from './nook.js';
import { Corner } from './you.js';
import { PlotWorld, SpineWorld } from './plot.js';
import { useCourseStory } from '../data.js';

export const worlds = { home: HomeWorld, unit: UnitWorld, finished: FinishedWorld, street: StreetWorld, course: CourseWorld, ground: Ground, plan: PlanWorld, room: RoomSign, sign: RoomSign, corner: Corner, plot: PlotWorld, spine: SpineWorld };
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
  home: () => 'The whole house',
  short: shortSide,
  unitLead: (unit, story, courseId) => (unit.lit || unit.half
    ? `${litWords(unit)}${unit.project ? ` ${wordsOf(courseId)[unit.project.state === 'done' ? 'done' : 'open']}` : ''}`
    : `Unit ${unit.n} of ${story.units.length}. This room is not lit yet: ${numberWord(unit.total)} lessons will light it.`),
  away: (here) => `Your lamp stands in ${here.title}.`,
  awayKey: 'Back to it',
  testNote: 'Opens the door to the next room',
  finished: (say) => ({ title: say.title, after: say.after, which: '' }),
  goIn: 'Go in',
  wholeCourse: 'All its rooms',
  you: {
    courses: 'Your houses, as they are lit now, and the next lamp in each.',
    progress: 'A lit window for every day you practised, and what you still know.',
    notes: 'What you wrote down, and what you asked.',
    problems: 'Coding problems on cards: name the pattern, solve it, meet it again later.',
    settings: 'The switches of the house.',
  },
  explore: 'Every course is a house on this street, and a longer course is a bigger house. Get one, and it is ready to start on this computer.',
  library: 'The houses that are yours: kept on this computer, and kept up to date.',
  back: 'The house',
  planName: 'The house, a room for each unit',
  courseLead: (story, left) => (!story.started ? `${story.units.length} rooms, and a lamp for each of the ${story.total} lessons. None is lit yet.` : story.finished ? `All ${story.total} lamps are lit.` : `${story.lit} of ${story.total} lamps are lit.${left ? ` The lessons still to come take about ${left}.` : ''}`),
};
