import { useEffect } from './lib.js';
import { getState, getContent, getDerived, setSetting, now, todayIndex } from './store.js';
import { unitTestState } from './core/unittest.js';
import { todayPlan, recordPlan, itemDone, itemLookup, servableItems } from './plan.js';
import { papersFor } from './core/obligations.js';
import { nextTopics, setCap } from './core/planner.js';
import { freezeSet, isCodeTask, codeMinutes, codeTasks, exitRows, askable } from './core/assemble.js';
import { isWritten, writtenMinutes } from './core/written.js';
import { dateOf, dayKey } from './core/cal.js';
import { nextStep, stepCopy, testNote, coursePath, lessonName, dueActivities, aheadOf, topicDone, earlierWords } from './core/next.js';
import { dueProject, dueMixed } from './core/project.js';
import { sectionsOf, poolFor, skippedOf, leftToday, handsOnOn, anchorOf } from './core/sections.js';
import { statusOf, KINDS } from './kinds/index.js';
import { practiceReached } from './core/tryit.js';


export function activityStates(content, events, courseId, { E = null, settings = null } = {}) {
  let pool = null;
  const ctx = { events, course: courseId, content, pool: () => (pool ||= poolFor(content, courseId, E)) };
  const on = handsOnOn(settings, courseId);
  return sectionsOf(content, courseId).map((s) => {
    const k = KINDS[s.kind];
    const a = anchorOf(s.after);
    return { id: s.id, kind: s.kind, title: s.title, after: s.after, ...statusOf(s, ctx), skipped: skippedOf(events, courseId, s.id), off: !!k?.switchable && !on,
      ...(k?.reach === 'practice' && a.at === 'topic' && E ? { reached: practiceReached(E, a.id, (content.courses.atlas.items[a.id] || []).some((x) => x.use === 'set')) } : {}) };
  });
}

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
  const lookup = itemLookup(getContent());
  const set = Object.values(E.sets).find((s) => s.status === 'open' && askable(s, lookup) && s.manifest.scope.topics.some((t) => inCourse(t.id)));
  const paper = Object.values(E.papers).find((p) => p.status === 'open' && p.parts.some((x) => x.startedDay != null && x.submittedDay == null) && p.manifest.topics.some((t) => inCourse(t.id)));
  // a result not gone on from: its fix-up enters the plan there, so until then it is the next thing, today too
  const marked = Object.values(E.papers).find((p) => p.status === 'done' && !p.analysisDone && p.manifest.topics.some((t) => inCourse(t.id)));
  return [...(set ? [{ kind: 'open-set', ref: set.manifest.id }] : []), ...(paper ? [{ kind: 'open-paper', ref: paper.attempt }] : []), ...(marked ? [{ kind: 'analysis', ref: marked.attempt }] : [])];
}

export function hrefFor(it, model, E, courseId) {
  switch (it.kind) {
    case 'open-set': return `#/practice/${it.ref}`;
    case 'open-paper': return `#/test/${it.ref}`;
    case 'analysis': { const p = E.papers[it.ref] || papersFor(E, it.ref).find((x) => !x.analysisDone) || papersFor(E, it.ref)[0]; return p ? `#/analysis/${p.attempt}` : `#/c/${courseId}`; }
    case 'review': return '#/review';
    case 'set': return `#/practice/start/${courseId}`;
    case 'halfway': return `#/practice/halfway/${it.ref}`;
    // the code tasks that count are in the lesson's practice
    case 'lab-practice': return `#/practice/topic/${courseId}/${it.topic}`;
    case 'learn': {
      const tp = E.topics[it.topic];
      // a slice of a long beat names no beat: that is a lesson still being read
      const read = !it.partial && (it.beats || []).every((b) => tp?.beats.has(b));
      return it.retryExit || (read && tp?.beats.size) ? `#/check/${courseId}/${it.topic}` : `#/c/${courseId}/t/${it.topic}`;
    }
    case 'revision': return `#/revision/${encodeURIComponent(it.ref)}`;
    case 'paper': {
      const open = it.ob?.attempt || papersFor(E, it.ob?.obligation || it.ref).find((p) => p.status === 'open')?.attempt;
      return open ? `#/test/${open}` : `#/test/start/${encodeURIComponent(it.ref)}`;
    }
    case 'hands-on': return `#/c/${courseId}/u/${it.ref}/lab`;
    case 'repair': return `#/practice/repair/${encodeURIComponent(it.ref)}`;
    case 'activity': return `#/c/${courseId}/a/${it.ref}`;
    case 'project': return `#/c/${courseId}/u/${it.ref}/project`;
    default: return `#/c/${courseId}`;
  }
}

export const exitsFor = (model, E, lookup, topics, opts) => exitRows(model, E, servableItems(getContent()), lookup, topics, opts);

export function freezeFor(courseId, topics, { id, dry = false } = {}) {
  const derived = getDerived();
  const content = getContent();
  const { model, plan, day } = todayPlan(derived, content, courseId);
  const E = derived.E;
  const scope = topics.map((t) => ({ id: t, kcs: metKcs(model, E, t).length ? metKcs(model, E, t) : model.info[t].kcs }));
  const S = setCap(model.setShare, plan.D_day);
  // code tasks and written answers sit on top of the sets' share of the day, so they are not counted against it
  const lookup = itemLookup(content);
  const extra = (x) => (!x ? 0 : isCodeTask(x) ? codeMinutes(x) : isWritten(x) ? writtenMinutes(x) : 0);
  const onTop = (s) => s.manifest.items.reduce((a, r) => a + extra(lookup[r.item]), 0);
  const usedToday = Object.values(E.sets).filter((s) => s.day === day && !s.halfway).reduce((a, s) => a + s.manifest.minutes - onTop(s), 0);
  const reviewLeft = Math.max(0, plan.R_day - (plan.items.find((x) => x.kind === 'review')?.min || 0));
  const sid = id || `set-${dateOf(day)}-${Math.floor(now() / 1000) % 100000}`;
  return freezeSet({ id: sid, created: new Date(now()).toISOString(), day, mode: 'session', scope, model, E, items: servableItems(content), seed: dry ? 'preview' : sid, S: Math.max(5 * scope.length, S - usedToday), reviewLeft });
}

// How many problems a practice on these topics would serve right now. 0 means there is nothing to practice yet.
export function practiceCount(courseId, topics) {
  const ids = [].concat(topics);
  const derived = getDerived();
  if (!ids.length || !derived.models[courseId]) return 0;
  return exitsFor(derived.models[courseId], derived.E, itemLookup(getContent()), ids, { retry: true }).length + freezeFor(courseId, ids, { dry: true }).items.length;
}

export const practiceable = (model, E, content) => model.order.filter((id) => model.info[id].stocked && metKcs(model, E, id).length && ((content.courses.atlas.items[id] || []).length || model.info[id].exit.length));

// `peek` leaves the day's plan unkept; `analysed` names a test whose look-back counts as done.
const handsOnLeft = (model, E, lab, derived, unitId) => !model.units[unitId]
  || (lab?.exercises || []).some((x) => !derived.ex[x.id]?.passT)
  || model.units[unitId].topics.some((id) => model.info[id]?.mode === 'code' && E.topics[id]?.studiedDay != null && E.topics[id].codePracticeDay == null);

// `leaving`: the unit whose hands-on page is on screen, so Next never leads back to it.
export function nextFor(courseId, { peek = false, analysed = null, leaving = null } = {}) {
  const derived = getDerived();
  const content = getContent();
  const { model, plan, day, fresh } = todayPlan(derived, content, courseId, { peek });
  const E = derived.E;
  const acts = activityStates(content, getState().events, courseId, { E, settings: getState().settings });
  const due = dueActivities(coursePath(model, E, null, acts)).map((a) => ({ kind: 'activity', ref: a.id, title: a.title, min: a.min }));
  const project = dueProject(model, E);
  const mixed = dueMixed(model, E);
  const items = [...openWork(model, E), ...plan.items, ...due, ...(mixed && !plan.items.some((x) => x.kind === 'halfway' && x.ref === mixed) ? [{ kind: 'halfway', ref: mixed }] : []), ...(project ? [{ kind: 'project', ref: project }] : [])];
  const paperOf = (ref) => E.papers[ref] || papersFor(E, ref).find((p) => !p.analysisDone) || null;
  const read = (x) => { const tp = E.topics[x.topic]; return !!tp?.beats.size && (x.beats || []).every((b) => tp.beats.has(b)); };
  const ready = (it) => {
    if (it.kind === 'set') return it.topics.every((t) => t.open || metKcs(model, E, t.id).length) && practiceCount(courseId, it.topics.map((t) => t.id)) > 0;
    if (it.kind === 'lab-practice') return codeTasks(servableItems(content), it.topic, E, { day }).length > 0;
    if (it.kind === 'analysis') { const p = paperOf(it.ref); return !!p && p.status === 'done' && !p.analysisDone; }
    // Spare minutes are not a next step when the unit's hands-on page has nothing new on it.
    if (it.kind === 'hands-on') return it.ref !== leaving && !leftToday(getState().events, courseId, it.ref, dayKey(now())) && handsOnLeft(model, E, content.courses.courses[courseId]?.labs?.[it.ref], derived, it.ref);
    return true;
  };
  const done = (x) => !x.kind.startsWith('open-') && ((x.kind === 'analysis' && !!analysed && paperOf(x.ref)?.attempt === analysed) || itemDone(x, E, day) || (x.kind === 'learn' && !model.info[x.topic]?.exitSlots && read(x)));
  const it = nextStep(items, { done, ready });
  const topic = it?.topic || it?.topics?.[0]?.id || it?.action?.target || null;
  const path = coursePath(model, E, it?.kind === 'learn' || it?.kind === 'set' ? topic : null, acts);
  // the next lesson to study; when everything written is done, the first one still to be written
  const upcoming = nextTopics(model, E)[0] || model.waiting.find((id) => !E.topics[id]?.lessonDay);
  const unwritten = !it && !!upcoming && !model.info[upcoming].stocked;
  const practice = unwritten && practiceCount(courseId, practiceable(model, E, content).slice(-3)) ? `#/practice/done/${courseId}` : null;
  const later = !it && !unwritten && upcoming ? { title: `${lessonName(model, upcoming)} · ${model.info[upcoming].title}`, href: `#/c/${courseId}/t/${upcoming}` } : null;
  return { model, plan, fresh, item: it, copy: it ? { ...stepCopy(it, model), note: testNote(it, model) } : null, href: it ? hrefFor(it, model, E, courseId) : practice || later?.href || `#/c/${courseId}`, path, later, unwritten, upcoming: unwritten ? upcoming : null, practice, finished: !path.current };
}

// What follows the lessons the learner has just been in (`after`) when they are ahead of the plan: `ahead` is the
// next lesson after theirs ({ id, label, href }), beside which the plan stays one press away. Only a new lesson of the
// plan is stepped over, never a review, a practice set or a test.
export function onwardFrom(courseId, after, opts) {
  const n = nextFor(courseId, opts);
  if (!after || n.item?.kind !== 'learn' || n.item.retryExit || n.item.continued) return { n, ahead: null };
  const E = getDerived().E;
  const id = aheadOf(n.model, n.item.topic, after, (x) => topicDone(E, x, n.model.info[x]) || E.topics[x]?.lessonDay != null);
  return { n, ahead: id ? { id, label: `Next: ${lessonName(n.model, id)} · ${n.model.info[id].title}`, href: `#/c/${courseId}/t/${id}` } : null };
}

export function useRecordPlan(courseId, n) {
  useEffect(() => { if (n.fresh) recordPlan(n.plan); }, [courseId, n.fresh, n.plan.total, n.plan.D_day]);
}

// What "what's next" for the course is called and where it goes (the same words as the result screens' Next link).
// `after`: the lessons just left; when those are ahead of the plan, `plan` is the way back to it.
export function courseNext(courseId, after = null, opts) {
  const { n, ahead } = onwardFrom(courseId, after, opts);
  if (ahead) return { label: ahead.label, href: ahead.href, n, plan: { label: earlierWords(n), href: `#/next/${courseId}` } };
  const label = n.item ? `Next: ${n.copy.title}` : n.unwritten ? 'Next lesson' : n.later ? `Next time: ${n.later.title}` : 'Back to your course';
  return { label, href: `#/next/${courseId}`, n };
}

// The unit test's start link: when the plan has it, or when every lesson is done and the learner is ahead of the plan.
export function testHrefFor(n, E, courseId, unitId) {
  const model = n.model;
  const it = [n.item, ...(n.plan?.items || [])].find((x) => x?.kind === 'paper' && x.ob?.kind === 'unit' && (x.ob.unit || model.info[x.ob.entries?.[0]?.id]?.unit) === unitId);
  if (it) return hrefFor(it, model, E, courseId);
  const s = unitTestState(model, E, unitId, todayIndex());
  if (s.status === 'started') return `#/test/${s.attempt}`;
  return s.status === 'due' || s.status === 'early' ? `#/test/start/${encodeURIComponent(`unit:${unitId}`)}` : null;
}
