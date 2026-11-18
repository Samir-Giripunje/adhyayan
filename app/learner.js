import { useEffect } from './lib.js';
import { getState, getContent, getDerived, setSetting } from './store.js';
import { todayPlan, recordPlan, itemDone } from './plan.js';
import { papersFor } from './core/obligations.js';
import { nextTopics } from './core/planner.js';
import { nextStep, stepCopy, coursePath, lessonNumber } from './core/next.js';

export function metKcs(model, E, id) {
  const tp = E.topics[id];
  const info = model.info[id];
  if (!tp || !info) return [];
  if (tp.studiedDay != null) return info.kcs;
  return [...new Set(info.beats.filter((b) => tp.beats.has(b.id)).flatMap((b) => b.kcs))];
}

export function courseOfTopic(content, topicId) {
  return (content.courses?.ids || []).find((id) => content.courses.courses[id].course.placements[topicId]) || null;
}

function lastActivity(events, content) {
  const at = {};
  for (const e of events) {
    const c = e.course && content.courses.courses[e.course] ? e.course : e.topic ? courseOfTopic(content, e.topic) : null;
    if (c) at[c] = Math.max(at[c] || 0, e.ts ?? e.t ?? 0);
  }
  return at;
}

export function startedCourses() {
  const { events } = getState();
  const content = getContent();
  const E = getDerived().E;
  const at = lastActivity(events, content);
  const started = (id) => events.some((e) => e.type === 'adopt' && e.course === id) || Object.keys(content.courses.courses[id].course.placements).some((t) => { const tp = E.topics[t]; return tp && (tp.lessonDay != null || tp.beats.size || tp.setDays.length || tp.claim); });
  return (content.courses?.ids || []).filter(started).sort((a, b) => (at[b] || 0) - (at[a] || 0));
}

export function go(courseId, href) {
  if (courseId && getState().settings.course !== courseId) setSetting('course', courseId);
  location.hash = href;
}

function openWork(model, E) {
  const inCourse = (t) => !!model.info[t];
  const set = Object.values(E.sets).find((s) => s.status === 'open' && s.manifest.scope.topics.some((t) => inCourse(t.id)));
  const paper = Object.values(E.papers).find((p) => p.status === 'open' && p.parts.some((x) => x.startedDay != null && x.submittedDay == null) && p.manifest.topics.some((t) => inCourse(t.id)));
  return [...(set ? [{ kind: 'open-set', ref: set.manifest.id }] : []), ...(paper ? [{ kind: 'open-paper', ref: paper.attempt }] : [])];
}

export function hrefFor(it, model, E, courseId) {
  switch (it.kind) {
    case 'open-set': return `#/practice/${it.ref}`;
    case 'open-paper': return `#/test/${it.ref}`;
    case 'analysis': { const p = E.papers[it.ref] || papersFor(E, it.ref).find((x) => !x.analysisDone) || papersFor(E, it.ref)[0]; return p ? `#/analysis/${p.attempt}` : `#/c/${courseId}`; }
    case 'review': return '#/review';
    case 'set': return `#/practice/start/${courseId}`;
    case 'halfway': return `#/practice/halfway/${it.ref}`;
    case 'lab-practice': return `#/c/${courseId}/u/${model.info[it.topic].unit}/lab`;
    case 'learn': {
      const tp = E.topics[it.topic];
      const read = (it.beats || []).every((b) => tp?.beats.has(b));
      return it.retryExit || (read && tp?.beats.size) ? `#/check/${courseId}/${it.topic}` : `#/c/${courseId}/t/${it.topic}`;
    }
    case 'revision': return `#/revision/${encodeURIComponent(it.ref)}`;
    case 'paper': {
      const open = it.ob?.attempt || papersFor(E, it.ob?.obligation || it.ref).find((p) => p.status === 'open')?.attempt;
      return open ? `#/test/${open}` : `#/test/start/${encodeURIComponent(it.ref)}`;
    }
    case 'hands-on': return `#/c/${courseId}/u/${it.ref}/lab`;
    case 'repair': return `#/practice/repair/${encodeURIComponent(it.ref)}`;
    default: return `#/c/${courseId}`;
  }
}

export const practiceable = (model, E, content) => model.order.filter((id) => model.info[id].stocked && metKcs(model, E, id).length && ((content.courses.atlas.items[id] || []).length || model.info[id].exit.length));

export function nextFor(courseId) {
  const derived = getDerived();
  const content = getContent();
  const { model, plan, day, fresh } = todayPlan(derived, content, courseId);
  const E = derived.E;
  const items = [...openWork(model, E), ...plan.items];
  const paperOf = (ref) => E.papers[ref] || papersFor(E, ref).find((p) => !p.analysisDone) || null;
  const ready = (it) => {
    if (it.kind === 'set') return it.topics.every((t) => t.open || metKcs(model, E, t.id).length);
    if (it.kind === 'analysis') { const p = paperOf(it.ref); return !!p && p.status === 'done' && !p.analysisDone; }
    return true;
  };
  const it = nextStep(items, { done: (x) => (x.kind.startsWith('open-') ? false : itemDone(x, E, day)), ready });
  const topic = it?.topic || it?.topics?.[0]?.id || it?.action?.target || null;
  const path = coursePath(model, E, it?.kind === 'learn' || it?.kind === 'set' ? topic : null);
  const upcoming = nextTopics(model, E)[0];
  const unwritten = !it && !!upcoming && !model.info[upcoming].stocked;
  const practice = unwritten && practiceable(model, E, content).length ? `#/practice/done/${courseId}` : null;
  const later = !it && !unwritten && path.current ? { title: `Lesson ${lessonNumber(model, path.current)} · ${model.info[path.current].title}`, href: `#/c/${courseId}/t/${path.current}` } : null;
  return { model, plan, fresh, item: it, copy: it ? stepCopy(it, model) : null, href: it ? hrefFor(it, model, E, courseId) : practice || later?.href || `#/c/${courseId}`, path, later, unwritten, upcoming: unwritten ? upcoming : null, practice, finished: !path.current };
}

export function useRecordPlan(courseId, n) {
  useEffect(() => { if (n.fresh) recordPlan(n.plan); }, [courseId, n.fresh, n.plan.total, n.plan.D_day]);
}
