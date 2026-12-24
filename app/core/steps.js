// What the pages say about the steps of a course: a kind in words, a state, an address, hours. Pure: they read a
// coursePath() result and never decide what the learner should do next. The real "what's next" is nextFor() / #/next.

// What kind of step it is, in plain words.
export const TYPE_TAG = { lesson: 'Lesson', practice: 'Practice', test: 'Unit test', project: 'Project', recall: 'Recall', 'try-it': 'Try it', code: 'Try it · code', written: 'Try it · written', design: 'Try it · design' };
const KIND_TAG = { 'question-bank': 'Practice', 'mock-exam': 'Mock test', projects: 'Project', 'case-study': 'Case study', 'build-task': 'Build' };

// The tag for one path node. `formatOf(id)` gives a try-it's format (code / written / design) when it is known.
export function tagOf(node, formatOf = () => null) {
  if (node.type === 'lesson') return TYPE_TAG.lesson;
  if (node.type === 'test') return TYPE_TAG.test;
  if (node.type === 'project') return TYPE_TAG.project;
  if (node.kind === 'try-it') return TYPE_TAG[formatOf(node.id)] || TYPE_TAG['try-it'];
  return KIND_TAG[node.kind] || 'Activity';
}

export function shapeOf(node, here = null) {
  if (here && isHere(node, here)) return 'current';
  if (node.type === 'test') return node.state === 'passed' ? 'done' : node.state === 'taken' ? 'review' : 'new';
  if (node.type === 'project') return node.state === 'done' ? 'done' : node.state === 'later' ? 'skipped' : 'new';
  if (node.type === 'activity') return node.state === 'done' ? 'done' : node.state === 'skipped' ? 'skipped' : node.state === 'waiting' ? 'waiting' : node.state === 'off' ? 'off' : 'new';
  return node.state === 'done' ? 'done' : node.state === 'current' && !here ? 'current' : 'new';
}

const isHere = (node, here) => (here.type === 'activity' ? node.type === 'activity' && node.id === here.id : here.type === 'lesson' || here.type === 'project' ? node.type === here.type && node.id === here.id : false);

// Where a node opens, or null when there is nothing to open yet (an unwritten lesson, a unit test, a switched-off task).
export function hrefOf(node, courseId) {
  if (node.type === 'lesson') return node.unwritten && node.state !== 'done' ? null : `#/c/${courseId}/t/${node.id}`;
  if (node.type === 'project') return `#/c/${courseId}/u/${node.id}/project`;
  if (node.type === 'activity') return node.state === 'off' ? null : `#/c/${courseId}/a/${node.id}`;
  return null;
}

// Every unit in path order, each with its nodes, flattened from the levels.
export const unitsOf = (path) => path.levels.flatMap((l) => l.units.map((u) => ({ ...u, level: l.name })));

// Hours for a level or unit, from the lessons' minutes (rounded to the half hour, at least half an hour when known).
export function hoursOf(nodes) {
  const m = nodes.reduce((a, n) => a + (n.type === 'lesson' && n.min ? n.min : 0), 0);
  return m ? Math.max(0.5, Math.round(m / 30) / 2) : null;
}
// A whole course's lesson time, in whole hours.
export const courseHoursOf = (minutes) => Math.max(1, Math.round(minutes / 60));
export const hoursLabel = (h) => (h == null ? '' : h < 1 ? `${Math.round(h * 60)} min` : `${h % 1 ? h.toFixed(1) : h} h`);

// The lessons of a course that can be opened today, and their hours: what the course card, the preview and the course
// page all show, so the figure before you start is the figure after. A course with nothing written yet (a catalogue
// sketch) keeps the planned list and gets no hours here.
export function writtenLessons(topics, route) {
  const written = route.filter((id) => topics[id] && topics[id].status !== 'stub');
  return written.length ? { ids: written, hours: courseHoursOf(written.reduce((a, id) => a + (topics[id].est_min || 0), 0)) } : { ids: route, hours: null };
}

// Hands-on tasks a course offers, for catalogue cards: its Try its plus its Lab exercises. A course whose practice
// profile is "none" (an exam syllabus, courses/<c>/practice.json) offers no hands-on tasks: only Try its it really has
// (none unless pinned) count, never Lab exercises.
export function handsOnCount(c) {
  const tryits = (c?.sections || []).filter((x) => x.kind === 'try-it' && x.status !== 'writing').length;
  if (c?.practice?.profile === 'none') return tryits;
  return tryits + Object.values(c?.labs || {}).reduce((a, l) => a + (l?.exercises?.length || 0), 0);
}
