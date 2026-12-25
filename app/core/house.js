// What the pictures of a course show, worked out from the course and the learner's progress and nothing else. No look,
// no colour, no DOM: home, the room, the street and the finished moment of every look draw what this returns, so a
// second look shows the same things as the first (app/looks). Every value here comes from real progress: a lamp is lit
// only for a lesson that is done (app/core/next.js decides "done"), half lit for one that is begun.
import { routeTopics, topicDone, lessonNumber } from './next.js';

export const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const numberWord = (n) => WORDS[n] ?? String(n);
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Words of time follow the clock; the look follows the switch (never the other way round).
export const part = (hour) => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening');
export const greeting = (hour, name = '') => `Good ${part(hour)}${name ? `, ${name}` : ''}.`;
export const tonight = (hour) => (part(hour) === 'evening' ? 'tonight' : 'today');

// 0 not begun, .5 begun, 1 done.
export function lamp(model, E, id) {
  if (topicDone(E, id, model.info[id])) return 1;
  const tp = E.topics[id];
  return tp && (tp.lessonDay != null || tp.beats.size || tp.setDays?.length) ? 0.5 : 0;
}

// The lessons of a unit: those on the path, then those still being written (dark, and said so).
function lessonsOf(model, E, u) {
  const unit = model.units[u];
  const written = (unit?.route || []).filter((id) => model.info[id]).map((id) => ({ id, title: model.info[id].title, n: lessonNumber(model, id), lamp: lamp(model, E, id), min: model.info[id].est_min || null, unwritten: !model.info[id].stocked }));
  const waiting = (model.waiting || []).filter((id) => model.info[id]?.unit === u && !written.some((l) => l.id === id)).map((id) => ({ id, title: model.info[id].title, n: null, lamp: 0, min: null, unwritten: true }));
  return [...written, ...waiting];
}

// The lessons beside the way: one may read or leave them. They carry no number and no lamp of the room, and nothing
// counts them. `after`: the lesson of the way they stand behind in the unit's order (null: before the first).
function extrasOf(model, E, u, lessons) {
  const onWay = new Set(lessons.map((l) => l.id));
  const out = [];
  let after = null;
  for (const id of model.units[u]?.topics || []) {
    if (onWay.has(id)) after = id;
    else if (model.info[id]?.stocked && !model.route.has(id)) out.push({ id, title: model.info[id].title, lamp: lamp(model, E, id), after });
  }
  return out;
}

// The unit of a thing "what's next" points at, and which place in that unit it is.
export function placeOf(item, model) {
  if (!item) return null;
  const unitOf = (id) => model.info[id]?.unit || null;
  const at = (unit, spot, id = null) => (unit ? { unit, spot, id } : null);
  switch (item.kind) {
    case 'learn': return at(unitOf(item.topic), 'lesson', item.topic);
    case 'set': return at(unitOf(item.topics?.[0]?.id || item.topic), 'practice');
    case 'lab-practice': return at(unitOf(item.topic), 'practice');
    case 'halfway': return at(item.ref, 'practice');
    case 'project': return at(item.ref, 'project');
    case 'activity': return null;
    case 'revision': return String(item.ref).startsWith('unit:') ? at(String(item.ref).slice(5), 'test') : null;
    case 'paper': return item.ob?.kind === 'unit' ? at(item.ob.unit || unitOf(item.ob.entries?.[0]?.id), 'test') : null;
    case 'repair': return at(unitOf(item.action?.target || item.topic), 'practice');
    default: return null;
  }
}

// model, E: the course's own plan and the learner's evidence. path: coursePath(model, E, …, activities).
// next: what "what's next" offers ({ item, href, copy }), or null. review: the recall questions due today, or null.
export function courseStory({ model, E, path, next = null, review = null, title = '', project = () => 'todo', test = () => 'todo', names = {} }) {
  const at = placeOf(next?.item, model);
  const route = new Set(routeTopics(model));
  const onPath = new Map((path?.levels || []).flatMap((l) => l.units.map((u) => [u.id, u])));
  const units = model.unitOrder.map((u, i) => {
    const lessons = lessonsOf(model, E, u);
    const onRoute = lessons.filter((l) => route.has(l.id));
    const has = onRoute.length > 0;
    const projectName = model.units[u].project;
    const lit = lessons.filter((l) => l.lamp === 1).length;
    const half = lessons.filter((l) => l.lamp === 0.5).length;
    const hasProject = !!projectName;
    const pstate = hasProject ? project(u) : null;
    const tstate = model.units[u].test === false ? 'none' : has ? test(u) : 'todo';
    return {
      id: u,
      n: i + 1,
      title: model.units[u].title,
      lessons,
      extras: extrasOf(model, E, u, lessons),
      lit,
      half,
      total: lessons.length,
      project: hasProject ? { title: projectName === 'Your project' ? 'Your project' : projectName, state: pstate } : null,
      test: tstate,
      canPractise: lessons.some((l) => l.lamp > 0),
      activities: (onPath.get(u)?.nodes || []).filter((x) => x.type === 'activity' && x.state !== 'off').map((x) => ({ id: x.id, title: x.title, state: x.state, kind: x.kind, after: x.at?.at === 'topic' ? x.at.id : null })),
      done: has && onRoute.every((l) => l.lamp === 1),
    };
  });
  const byId = Object.fromEntries(units.map((u) => [u.id, u]));
  const stages = model.stages.map((s, i) => ({ id: s.id, n: i + 1, title: names[s.id] || s.title || '', units: s.units.map((u) => byId[u]).filter(Boolean) }))
    .map((s) => ({ ...s, passed: s.units.length > 0 && s.units.every((u) => u.test === 'passed' || (u.test === 'none' && u.done)) }));
  const current = at && byId[at.unit] ? at : null;
  const here = current ? byId[current.unit] : units.find((u) => !u.done && u.lessons.length) || units[units.length - 1] || null;
  // Where the lamp stands among the rooms: at what is next, or else at the first lesson of this unit still to be lit.
  const toLight = here?.lessons.find((l) => l.lamp < 1 && !l.unwritten);
  const stands = current || (toLight ? { unit: here.id, spot: 'lesson', id: toLight.id } : null);
  const litAll = units.reduce((a, u) => a + u.lit, 0);
  const total = units.reduce((a, u) => a + u.total, 0);
  return { title, units, stages, byId, current, stands, here, lit: litAll, total, finished: total > 0 && litAll === total, review, started: units.some((u) => u.lit || u.half) };
}

// How a drawn room is lit: one value per lamp in the drawing. A room with a lamp for each lesson, one for the project
// and one for the door takes them as they are, where the unit has a project; any other room lights its lamps in turn
// as the unit goes on: every lesson finished adds light, whatever the number of lamps, and the last makes it full.
// (A lamp that is only part way is never fainter than can be seen.)
export function roomLamps(unit, count) {
  if (!unit || count <= 0) return [];
  const n = unit.lessons.length;
  // a unit with no project has no lamp that only a project could light: its room fills as the unit goes on
  if (count === n + 2 && unit.project) return [...unit.lessons.map((l) => l.lamp), unit.project.state === 'done' ? 1 : 0, unit.test === 'passed' || (unit.test === 'none' && unit.done) ? 1 : 0];
  const share = n ? (unit.lit + unit.half / 2) / n : 0;
  return Array.from({ length: count }, (_, i) => {
    const got = share * count - i;
    return got >= 1 - 1e-9 ? 1 : got > 1e-9 ? Math.round((0.3 + 0.6 * got) * 100) / 100 : 0;
  });
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
export const POINTS_SHOWN = 3;

// What the finished moment says about one lesson. `points`: what the learner can now do, in the course's own words (the
// lesson's short recap where it has one). Only as much is claimed as the record shows.
export function finishedSay(unit, lessonId, points = []) {
  const i = unit.lessons.findIndex((l) => l.id === lessonId), lesson = unit.lessons[i];
  const lit = lesson.lamp === 1, half = lesson.lamp === 0.5;
  const lamp = ORDINAL[i] ? `The ${ORDINAL[i]}` : `Lamp ${i + 1}`;
  const state = lit ? 'is lit' : half ? 'is half way' : 'is still dark';
  const name = unit.title.split(':')[0];
  const rest = unit.lit * 2 === unit.total ? `You are half way through ${name}.` : unit.lit === unit.total ? `That was the last lamp of ${name}.` : `${cap(numberWord(unit.lit))} of the ${numberWord(unit.total)} lamps in ${name} are lit.`;
  return {
    i, lit, half,
    title: ORDINAL[i] ? [lamp, `lamp ${state}.`] : [`${lamp} ${state}.`],
    name: lesson.title,
    before: lit ? 'You finished ' : '',
    after: lit ? `. ${unit.lit === 1 && unit.total > 1 ? `The first lamp in ${name} is lit.` : rest}${points.length ? ' What you can do now:' : ''}` : half ? '. Its practice lights the rest of it.' : '. Read the lesson to light it.',
    points: lit ? points.slice(0, POINTS_SHOWN) : [],
    more: lit ? points.slice(POINTS_SHOWN) : [],
  };
}

// The same for a lesson beside the course's way: it has no lamp in the house, so none is said to be lit.
export function finishedExtra(title, read, points = []) {
  return {
    i: -1, lit: read, half: false, extra: true, title: read ? ['You read', 'an extra lesson.'] : ['An extra lesson,', 'still to read.'], name: title, before: read ? 'You finished ' : '',
    after: read ? `. It stands beside the course: nothing after it waits for it.${points.length ? ' What you can do now:' : ''}` : '. It stands beside the course: read it when you like.',
    points: read ? points.slice(0, POINTS_SHOWN) : [], more: read ? points.slice(POINTS_SHOWN) : [],
  };
}

// The line under the greeting.
export function homeLead(story) {
  if (!story.started) return 'Every lesson lights one lamp. The first one is waiting in your first room.';
  if (story.finished) return `All ${story.total} lamps are lit. The house is yours.`;
  const u = story.here;
  const first = u.n === 1;
  const where = first ? 'in your first room' : `in ${u.title}`;
  if (!u.lit && !u.half) return `${cap(numberWord(story.lit))} ${story.lit === 1 ? 'lamp is' : 'lamps are'} lit so far. The next room is dark still.`;
  const lit = u.lit ? `${cap(numberWord(u.lit))} ${u.lit === 1 ? 'lamp is' : 'lamps are'} lit ${where}` : `A lamp is half way there ${where}`;
  const half = u.lit && u.half ? `, and ${u.half === 1 ? 'another is' : `${numberWord(u.half)} more are`} half way there` : '';
  return `${lit}${half}. Every lesson lights one more.`;
}

// The card's small line for the step Diya points at: which unit, which lesson, how far.
export function whereLine(story, current) {
  const u = story.byId[current?.unit];
  if (!u) return '';
  if (current.spot === 'lesson') {
    const i = u.lessons.findIndex((l) => l.id === current.id);
    return `${u.title}, lesson ${i + 1} of ${u.lessons.length}${u.lessons[i]?.lamp === 0.5 ? ', half done' : ''}`;
  }
  return u.title;
}
