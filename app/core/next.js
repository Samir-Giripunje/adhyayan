import { evidenceState } from './evidence.js';
import { handedIn, papersFor } from './obligations.js';
import { anchorOf } from './sections.js';
import { projectState } from './project.js';

export const ORDER = { 'open-set': 0, 'open-paper': 0, analysis: 0, review: 1, set: 2, halfway: 2, 'lab-practice': 2, activity: 2.5, project: 2.8, learn: 3, revision: 4, paper: 4, repair: 5, 'hands-on': 6 };
export const DONE_STATES = new Set(['practiced', 'partial', 'proven', 'retained', 'kept']);

// A due unit test comes before a new lesson, so it does not slip behind one (the lead's decision): practice, review
// and a lesson already begun keep their places.
export const isUnitTest = (it) => (it.kind === 'paper' && it.ob?.kind === 'unit') || (it.kind === 'revision' && String(it.ref).startsWith('unit:'));
// a fix-up a test has just promised comes next too, ahead of a new lesson
const rank = (it) => (isUnitTest(it) ? ORDER.learn - 0.05 : it.kind === 'repair' ? ORDER.learn - 0.03 : it.kind === 'learn' && (it.retryExit || it.continued) ? ORDER.learn - 0.1 : ORDER[it.kind]);

export function nextStep(items, { done = () => false, ready = () => true } = {}) {
  const left = items.map((it, i) => ({ it, i })).filter(({ it }) => it.kind in ORDER && !done(it) && ready(it));
  left.sort((a, b) => rank(a.it) - rank(b.it) || a.i - b.i);
  return left[0]?.it || null;
}

// Where "what's next" sends the learner: a screen to open (`to`), or the unwritten lesson to ask for (`prompt`).
// `to` is never the next route itself, and never the screen that just sent the learner here (`from`): either would go
// round in circles, so the course page is shown instead.
export const isNextRoute = (href) => /^#\/next(\/|$)/.test(String(href || ''));
export function nextTarget(n, courseId, from = '') {
  if (!n) return { to: '#/' };
  if (!n.item && n.unwritten && n.upcoming) return { prompt: n.upcoming };
  const to = String(n.href || '');
  // a lesson's address goes on with the screen he is on: `…/t/<lesson>/3`
  const same = to === from || (/\/t\/[^/]+$/.test(to) && from.startsWith(`${to}/`));
  return { to: !to.startsWith('#/') || isNextRoute(to) || same ? `#/c/${courseId}` : to };
}

// The way back for somebody who jumped ahead: the plan's lesson is one they have not done, behind them.
export const earlierWords = (n) => `Earlier and not done yet: ${n.copy.title}`;

export const routeTopics = (model) => model.order.filter((id) => model.route.has(id) && model.info[id]);

// Somebody who jumped ahead: the plan's next lesson (`planned`) lies behind the ones they have just been in (`after`,
// a lesson id or several). Then the lesson that follows theirs, the first one that is written and not done; else null,
// and the plan's own next stands.
export function aheadOf(model, planned, after, done = () => false) {
  const route = routeTopics(model);
  const at = Math.max(-1, ...[after].flat().map((id) => route.indexOf(id)));
  const want = route.indexOf(planned);
  if (at < 0 || want < 0 || want >= at) return null;
  return route.slice(at + 1).find((id) => model.info[id].stocked && !done(id)) || null;
}

// A lesson's place among the course's lessons; null for one outside the route (optional, or not written yet), which
// has no number: borrowing its place in the file would give it the number of another lesson.
export function lessonNumber(model, id) {
  const i = routeTopics(model).indexOf(id);
  return i >= 0 ? i + 1 : null;
}
export const lessonName = (model, id) => { const n = lessonNumber(model, id); return n ? `Lesson ${n}` : 'Lesson'; };

export const PAPER_TITLE = { unit: 'Unit test', retest: 'Retest', 'lab-check': 'Second try', weekly: 'Recall test', recall: 'Recall test', stage: 'Recall test', final: 'Final test', mock: 'Mock interview' };

// Why a due unit test is offered now, in one sentence for the learner.
export function testNote(it, model) {
  if (!isUnitTest(it)) return null;
  const unit = it.ob?.unit || String(it.ref).replace(/^unit:/, '');
  const title = model.units[unit]?.title;
  return `You have been through every lesson${title ? ` of ${title}` : ''}, so its test comes now, before you start a new lesson.`;
}

export function stepCopy(it, model) {
  const t = (id) => model.info[id]?.title || id;
  const min = it.min ? Math.max(1, Math.round(it.min)) : null;
  const unitTitle = (u) => model.units[u]?.title || '';
  switch (it.kind) {
    case 'open-set': return { group: 'practice', title: 'Finish your practice', min: null };
    case 'open-paper': return { group: 'test', title: 'Finish your test', min: null };
    case 'analysis': return { group: 'test', title: 'See your test result', min: null };
    case 'review': return { group: 'recall', title: `Quick recall · ${it.kcs.length} question${it.kcs.length === 1 ? '' : 's'}`, min };
    case 'set': return { group: 'practice', title: `Practice · ${it.topics.length > 1 ? `${it.topics.length} topics` : t(it.topics[0].id)}`, min };
    case 'halfway': return { group: 'practice', title: `Mixed practice · ${unitTitle(it.ref)}`, min };
    case 'lab-practice': return { group: 'practice', title: `Code practice · ${t(it.topic)}`, min };
    case 'learn': return it.retryExit
      ? { group: 'practice', title: `Quick check · ${t(it.topic)}`, min }
      : { group: 'lesson', title: `${lessonName(model, it.topic)} · ${t(it.topic)}`, min, resume: !!it.continued };
    case 'revision': return { group: 'test', title: 'Quick recap before your test', min };
    case 'paper': {
      const kind = it.ob?.kind;
      const unit = it.ob?.unit || model.info[it.ob?.entries?.[0]?.id]?.unit;
      return { group: 'test', title: kind === 'unit' && unit ? `Unit test · ${unitTitle(unit)}` : PAPER_TITLE[kind] || 'Test', min };
    }
    case 'project': { const own = model.units[it.ref]?.project; return { group: 'project', title: `Project · ${own && own !== 'Your project' ? own : unitTitle(it.ref)}`, min: null }; }
    case 'hands-on': return { group: 'handson', title: `Hands-on · ${unitTitle(it.ref) || 'lab'}`, min };
    case 'repair': return { group: 'fixup', title: `Fix-up · ${t(it.action?.target || it.topic)}`, min };
    case 'activity': return { group: 'activity', title: it.title, min };
    default: return { group: 'other', title: it.kind, min };
  }
}

export function levelsOf(model) {
  const byStage = model.stages.length >= 3;
  const segs = byStage ? model.stages.map((s) => s.units) : model.unitOrder.map((u) => [u]);
  const interview = byStage && model.target === 'interview' && segs.length >= 4 ? segs[segs.length - 1] : null;
  const body = interview ? segs.slice(0, -1) : segs;
  const n = body.length;
  const nb = Math.max(1, Math.round(n * 0.25));
  const na = n >= 3 ? Math.max(1, Math.round(n * 0.3)) : 0;
  const levels = [
    { name: 'Basics', units: body.slice(0, nb).flat() },
    { name: 'Core', units: body.slice(nb, n - na).flat() },
    { name: 'Advanced', units: body.slice(n - na).flat() },
  ];
  if (interview) levels.push({ name: 'Interview', units: interview });
  return levels.filter((l) => l.units.length);
}

export function topicDone(E, id, info) {
  return DONE_STATES.has(evidenceState(E, id, info));
}

export function unitTest(model, E, u) {
  const route = model.units[u]?.route || [];
  const passed = route.length > 0 && route.every((id) => E.topics[id]?.fullProofDay != null || E.topics[id]?.retained?.concept || E.topics[id]?.retained?.code);
  const taken = papersFor(E, `unit:${u}`).some(handedIn);
  return passed ? 'passed' : taken ? 'taken' : 'todo';
}

// The lessons of a unit still to be written.
export const moreIn = (model, u) => (model.waiting || []).filter((id) => model.info[id]?.unit === u).length;

// Where each activity lands on the path. An anchor that is not on the path any more falls back to the nearest place
// that is: a lesson off the path → its unit; a unit with nothing on the path → its stage; then the end. Nothing vanishes.
export function resolveAnchor(model, after, shown) {
  const go = (a) => {
    if (a.at === 'topic') {
      const info = model.info[a.id];
      if (!info) return { at: 'end' };
      return model.route.has(a.id) && shown.has(info.unit) ? { at: 'topic', id: a.id, unit: info.unit } : go({ at: 'unit', id: info.unit });
    }
    if (a.at === 'unit') {
      if (shown.has(a.id)) return { at: 'unit', id: a.id, unit: a.id };
      const st = model.stages.find((s) => s.units.includes(a.id));
      return st ? go({ at: 'stage', id: st.id }) : { at: 'end' };
    }
    if (a.at === 'stage') {
      const st = model.stages.find((s) => s.id === a.id);
      const u = st && [...st.units].reverse().find((x) => shown.has(x));
      return u ? { at: 'stage', id: a.id, unit: u } : { at: 'end' };
    }
    return { at: 'end' };
  };
  return go(anchorOf(after));
}

// acts: [{ id, kind, title, after, ready, done, minutes, skipped?, off?, reached? }] from the kind registry (statusOf; `min` also
// accepted). `skipped`: the learner chose "Skip for now" (shown as skipped, not offered in Next, still opens). `off`: hands-on
// tasks are switched off for this course (shown collapsed, never in Next). `reached` overrides when its place counts as
// reached (a try-it: once its lesson's practice is done). Activities never change which topics are done, the position or the totals.
export const actState = (a) => (a.done ? 'done' : a.off ? 'off' : a.skipped ? 'skipped' : a.ready ? 'todo' : 'waiting');
export function coursePath(model, E, current = null, acts = []) {
  const route = routeTopics(model);
  const done = new Set(route.filter((id) => topicDone(E, id, model.info[id])));
  const cur = current && route.includes(current) ? current : route.find((id) => !done.has(id)) || null;
  const shown = new Set(model.unitOrder.filter((u) => model.units[u]?.route.some((id) => model.info[id])));
  const allDone = (ids) => ids.every((id) => done.has(id));
  const unitRoute = (u) => (model.units[u]?.route || []).filter((id) => model.info[id]);
  // A task that isn't written yet is not a step either: it is left off the path until it can be opened.
  // (an empty question bank stays: it is where the learner adds their own papers). One that practises a lesson still
  // being written waits with that lesson, so it never comes before it.
  const early = (a) => { const at = anchorOf(a.after); return at.at === 'topic' && (model.waiting || []).includes(at.id); };
  const placed = acts.filter((a) => a.done || ((a.ready || a.kind === 'question-bank') && !early(a))).map((a) => {
    const at = resolveAnchor(model, a.after, shown);
    const reached = (at.at === 'topic' && a.reached != null) ? !!a.reached || done.has(at.id) : at.at === 'topic' ? done.has(at.id) : at.at === 'unit' ? allDone(unitRoute(at.id)) : at.at === 'stage' ? allDone(model.stages.find((s) => s.id === at.id).units.flatMap(unitRoute)) : allDone(route);
    return { type: 'activity', id: a.id, kind: a.kind, title: a.title, min: a.min ?? a.minutes ?? null, state: actState(a), reached, at };
  });
  const here = (at, id, unit) => placed.filter((p) => p.at.at === at && (id == null || p.at.id === id) && (unit == null || p.at.unit === unit));
  const levels = levelsOf(model).map((l) => {
    const units = l.units.filter((u) => model.units[u]?.route.length).map((u) => {
      const topics = model.units[u].route.filter((id) => model.info[id]).map((id) => ({ id, title: model.info[id].title, n: lessonNumber(model, id), state: id === cur ? 'current' : done.has(id) ? 'done' : 'todo', unwritten: !model.info[id].stocked, min: model.info[id].est_min || null, ...(model.info[id].short ? { short: true } : {}) }));
      // 'none': the unit has no test, and the path has no step for one
      const test = model.units[u].test === false ? 'none' : unitTest(model, E, u);
      const project = model.units[u].project ? [{ type: 'project', id: u, title: model.units[u].project, state: projectState(E, model.id, u) }] : [];
      const nodes = [...topics.flatMap((t) => [{ type: 'lesson', ...t }, ...here('topic', t.id)]), ...project, ...(test === 'none' ? [] : [{ type: 'test', id: `test-${u}`, state: test }]), ...here('unit', u), ...here('stage', null, u)];
      return { id: u, title: model.units[u].title, topics, test, nodes, more: moreIn(model, u) };
    });
    const topics = units.flatMap((u) => u.topics);
    return { name: l.name, units, total: topics.length, done: topics.filter((x) => x.state === 'done').length, current: topics.some((x) => x.state === 'current') };
  }).filter((l) => l.units.length);
  return { levels, end: here('end'), waiting: (model.waiting || []).length, activities: placed, total: route.length, done: done.size, current: cur, position: cur ? route.indexOf(cur) + 1 : route.length };
}

// Activities that are ready, not done, and whose place on the path the learner has reached, in path order.
export function dueActivities(path) {
  const order = [...path.levels.flatMap((l) => l.units.flatMap((u) => u.nodes.filter((n) => n.type === 'activity'))), ...path.end];
  return order.filter((n) => n.reached && n.state === 'todo');
}
