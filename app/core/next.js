import { evidenceState } from './evidence.js';
import { papersFor } from './obligations.js';

export const ORDER = { 'open-set': 0, 'open-paper': 0, analysis: 0, review: 1, set: 2, halfway: 2, 'lab-practice': 2, learn: 3, revision: 4, paper: 4, repair: 5, 'hands-on': 6 };
export const DONE_STATES = new Set(['practiced', 'partial', 'proven', 'retained', 'kept']);

export function nextStep(items, { done = () => false, ready = () => true } = {}) {
  const left = items.map((it, i) => ({ it, i })).filter(({ it }) => it.kind in ORDER && !done(it) && ready(it));
  left.sort((a, b) => ORDER[a.it.kind] - ORDER[b.it.kind] || a.i - b.i);
  return left[0]?.it || null;
}

export const routeTopics = (model) => model.order.filter((id) => model.route.has(id) && model.info[id]);

export function lessonNumber(model, id) {
  const i = routeTopics(model).indexOf(id);
  return i >= 0 ? i + 1 : model.order.indexOf(id) + 1;
}

const PAPER_TITLE = { unit: 'Unit test', retest: 'Retest', 'lab-check': 'Code check', weekly: 'Recall test', recall: 'Recall test', stage: 'Recall test', final: 'Final test', mock: 'Mock interview' };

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
      : { group: 'lesson', title: `Lesson ${lessonNumber(model, it.topic)} · ${t(it.topic)}`, min, resume: !!it.continued };
    case 'revision': return { group: 'test', title: 'Quick recap before your test', min };
    case 'paper': {
      const kind = it.ob?.kind;
      const unit = it.ob?.unit || model.info[it.ob?.entries?.[0]?.id]?.unit;
      return { group: 'test', title: kind === 'unit' && unit ? `Unit test · ${unitTitle(unit)}` : PAPER_TITLE[kind] || 'Test', min };
    }
    case 'hands-on': return { group: 'handson', title: `Hands-on · ${unitTitle(it.ref) || 'lab'}`, min };
    case 'repair': return { group: 'fixup', title: `Fix-up · ${t(it.action?.target || it.topic)}`, min };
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
  const taken = papersFor(E, `unit:${u}`).some((p) => p.status === 'done');
  return passed ? 'passed' : taken ? 'taken' : 'todo';
}

export function coursePath(model, E, current = null) {
  const route = routeTopics(model);
  const done = new Set(route.filter((id) => topicDone(E, id, model.info[id])));
  const cur = current && route.includes(current) ? current : route.find((id) => !done.has(id)) || null;
  const levels = levelsOf(model).map((l) => {
    const units = l.units.filter((u) => model.units[u]?.route.length).map((u) => ({
      id: u,
      title: model.units[u].title,
      topics: model.units[u].route.filter((id) => model.info[id]).map((id) => ({ id, title: model.info[id].title, n: lessonNumber(model, id), state: id === cur ? 'current' : done.has(id) ? 'done' : 'todo', unwritten: !model.info[id].stocked, min: model.info[id].est_min || null })),
      test: unitTest(model, E, u),
    }));
    const topics = units.flatMap((u) => u.topics);
    return { name: l.name, units, total: topics.length, done: topics.filter((x) => x.state === 'done').length, current: topics.some((x) => x.state === 'current') };
  }).filter((l) => l.units.length);
  return { levels, total: route.length, done: done.size, current: cur, position: cur ? route.indexOf(cur) + 1 : route.length };
}
