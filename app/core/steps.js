// View-model helpers for the Lamplight chrome: the bottom step bar (the current unit's steps as dots, Previous, Next)
// and the typed course outline (a type tag and minutes per row). Pure: they read a coursePath() result and never
// decide what the learner should do next. The real "what's next" is still nextFor() / #/next.

// Type tags shown on outline rows and in the step bar. Plain words, mono caps in the UI.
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

// The state shape a node shows: done (check), current (filled dot), review (half ring: taken, not passed yet),
// skipped (dashed ring), new (hollow ring). Never colour alone: each has a shape and a label.
export const SHAPE_LABEL = { done: 'Done', current: 'You are here', review: 'Taken · comes back later', skipped: 'Skipped', new: 'Not started', waiting: 'Not ready yet', off: 'Turned off' };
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

// The unit the learner is in: the unit holding `here` (a lesson or an activity), or `here.unit` (the Lab).
export function unitOfHere(path, here) {
  const units = unitsOf(path);
  if (here?.unit) return units.find((u) => u.id === here.unit) || null;
  return units.find((u) => u.nodes.some((n) => isHere(n, here))) || null;
}

// The step bar's model: the current unit's steps (dots), which one is here, and the nearest openable step before and
// after it anywhere on the path (so Previous and Next cross unit borders).
export function stepBar(path, courseId, here, formatOf) {
  const unit = unitOfHere(path, here);
  if (!unit) return null;
  const steps = unit.nodes.map((n) => ({ key: `${n.type}:${n.id}`, type: n.type, id: n.id, title: n.title || (n.type === 'project' ? 'Your project' : TYPE_TAG.test), tag: tagOf(n, formatOf), shape: shapeOf(n, here), href: hrefOf(n, courseId), min: n.min || null }));
  const index = steps.findIndex((s) => s.shape === 'current');
  const flat = unitsOf(path).flatMap((u) => u.nodes.map((n) => ({ node: n, unit: u })));
  const at = flat.findIndex((x) => isHere(x.node, here));
  // The Lab is not a node: it sits after its unit, so Previous starts at the unit's last step and Next just after it.
  const last = flat.map((x) => x.unit.id).lastIndexOf(unit.id);
  const near = (dir) => {
    const from = at >= 0 ? at + dir : dir < 0 ? last : last + 1;
    for (let i = from; i >= 0 && i < flat.length; i += dir) {
      const h = hrefOf(flat[i].node, courseId);
      const x = flat[i].node;
      const lesson = x.type === 'activity' && x.at?.at === 'topic' ? flat.find((y) => y.node.type === 'lesson' && y.node.id === x.at.id)?.node.title || null : null;
      if (h) return { title: x.title || (x.type === 'project' ? 'Your project' : TYPE_TAG.test), tag: tagOf(x, formatOf), href: h, type: x.type, lesson };
    }
    return null;
  };
  const n = unitsOf(path).findIndex((u) => u.id === unit.id) + 1;
  return { unit: { id: unit.id, title: unit.title, n, total: unitsOf(path).length }, steps, index, prev: near(-1), next: near(1) };
}

// Minutes and XP for an outline row. XP only where verified work can earn it (a lesson's checks and practice, a code
// try-it's tests); written and design answers and unit tests earn none here. Mirrors the Lab's 5 XP a minute.
export function rowFacts(node, formatOf = () => null) {
  const min = node.min ? Math.max(1, Math.round(node.min)) : null;
  const codeTask = node.type === 'activity' && node.kind === 'try-it' && formatOf(node.id) === 'code';
  return { min, xp: codeTask && min ? min * 5 : null };
}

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

// What the step bar's Next button says. It names where it goes: the next step's title, or, when that title would not
// say anything new (a generic "Try it: write the code", or the same title as this screen), its type and its lesson.
const GENERIC = /^(try it|hands-on|activity)\b/i;
export function nextLabel(next, currentTitle = '') {
  if (!next) return null;
  const same = currentTitle && next.title.trim().toLowerCase() === String(currentTitle).trim().toLowerCase();
  if (next.type === 'activity' && (GENERIC.test(next.title) || same)) return `Next: ${next.tag}${next.lesson ? ` · ${next.lesson}` : ''}`;
  return `Next: ${next.title}`;
}

// Hands-on tasks a course offers, for catalogue cards: its Try its plus its Lab exercises. A course whose practice
// profile is "none" (an exam syllabus, courses/<c>/practice.json) offers no hands-on tasks: only Try its it really has
// (none unless pinned) count, never Lab exercises.
export function handsOnCount(c) {
  const tryits = (c?.sections || []).filter((x) => x.kind === 'try-it' && x.status !== 'writing').length;
  if (c?.practice?.profile === 'none') return tryits;
  return tryits + Object.values(c?.labs || {}).reduce((a, l) => a + (l?.exercises?.length || 0), 0);
}
