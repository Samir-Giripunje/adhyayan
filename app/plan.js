import { planDay } from './core/planner.js';
import { practicePool, codeTasks, codeWanted } from './core/assemble.js';
import { writtenTask } from './core/written.js';
import { dateOf } from './core/cal.js';
import { papersFor } from './core/obligations.js';
import { emitMany, getDraft, setDraft, todayIndex, getState } from './store.js';
import { quarantined, servable } from './core/jobs.js';

export const servableItems = (content, events = getState().events) => servable(content.courses.atlas.items, quarantined(events));

const sealedCache = {};
export async function fetchSealed(topics) {
  const out = {};
  await Promise.all(topics.map(async (t) => {
    if (!sealedCache[t]) {
      const get = async (f) => { try { const r = await fetch(`atlas/topics/${t}/sealed/${f}.json`, { cache: 'no-cache' }); return r.ok ? r.json() : []; } catch { return []; } };
      const [A, B, transfer] = await Promise.all([get('A'), get('B'), get('transfer')]);
      sealedCache[t] = { A, B, transfer };
    }
    out[t] = sealedCache[t];
  }));
  return out;
}

export function itemLookup(content, sealed = {}) {
  const lookup = {};
  for (const xs of Object.values(content.courses.atlas.items)) for (const it of xs) lookup[it.id] = it;
  for (const s of Object.values(sealed)) for (const it of [...s.A, ...s.B, ...s.transfer]) lookup[it.id] = it;
  return lookup;
}

export const admission = (content) => content.courses.admission || null;

export function stockFn(content, E) {
  const items = servableItems(content);
  return (t) => practicePool(items, t).filter((x) => !E.exposure.has(x.id)).length;
}

export function codeFn(content, E, day) {
  const items = servableItems(content);
  return (t, kcs) => codeTasks(items, t, E, { kcs, max: codeWanted(E.topics[t], kcs), day });
}

export function writtenFn(content, E, day) {
  const items = servableItems(content);
  return (t, kcs) => writtenTask(items, t, E, { kcs, day });
}

function progressToday(E, day, prev) {
  const done = prev ? prev.items.filter((it) => itemDone(it, E, day)) : [];
  const spent = done.reduce((a, x) => a + x.min, 0);
  const admitted = Object.values(E.topics).filter((t) => t.lessonDay === day).map((t) => t.id);
  return { spent, admitted, done, reviewMin: done.filter((x) => x.kind === 'review').reduce((a, x) => a + x.min, 0), longPaper: done.some((x) => x.kind === 'paper' && x.min > 20) ? 1 : 0 };
}

export function planKey(E, day) {
  const d = E.days[day] || {};
  const papers = Object.values(E.papers).filter((p) => p.parts.some((x) => x.submittedDay === day)).length;
  return `${d.budget ?? ''}|${(d.reviewMore || []).length}|${papers}|${Object.keys(E.later || {}).length}|${E.actions.filter((a) => a.status === 'accepted').length}|${Object.keys(E.noPaper || {}).length}`;
}

// `peek` only looks: the day's plan is not kept, so what the learner does next can still shape it.
export function todayPlan(derived, content, courseId, { peek = false } = {}) {
  const model = derived.models[courseId];
  const E = derived.E;
  const day = todayIndex();
  const key = `plan:${courseId}:${dateOf(day)}`;
  const cached = getDraft(key);
  const k = planKey(E, day);
  if (cached && cached.key === k && cached.D === model.budget.D && (cached.v || 0) === 2) return { model, plan: cached.plan, done: cached.done || [], day, fresh: false };
  const prog = cached ? progressToday(E, day, cached.plan) : { spent: 0 };
  const plan = planDay({ model, E, day, admission: admission(content), reviewMore: (E.days[day]?.reviewMore || []).length, today: prog, stock: stockFn(content, E), codeFor: codeFn(content, E, day), writtenFor: writtenFn(content, E, day) });
  const done = [...(cached?.done || []), ...(prog.done || [])];
  const slim = JSON.parse(JSON.stringify(plan, (k2, v) => (v instanceof Set ? [...v] : v)));
  if (!peek) setDraft(key, { key: k, D: model.budget.D, plan: slim, done, v: 2 });
  return { model, plan: slim, done, day, fresh: true };
}

export function recordPlan(plan) {
  const events = [['plan.day', { D_day: plan.D_day, R: plan.R, R_day: plan.R_day, s: plan.s, h: plan.h, K: plan.K, items: plan.items.map((x) => ({ kind: x.kind, ref: String(x.ref), min: x.min, why: x.why })), admitted: plan.admitted, binding: plan.binding, deferred_min: plan.deferredMin }]];
  const E = getState();
  for (const h of plan.held || []) events.push(['hold', { kc: h.kc, topic: h.topic, slot: dateOf(h.slot) }]);
  emitMany(events);
}

export function itemDone(it, E, day) {
  switch (it.kind) {
    case 'review': return (it.kcs || []).every((kc) => E.kcs[kc]?.probed === day);
    case 'paper': {
      const ps = papersFor(E, it.ob?.obligation || it.ref).concat(it.ob?.attempt ? [E.papers[it.ob.attempt]].filter(Boolean) : []);
      return ps.some((p) => p.parts.some((x) => x.submittedDay === day && (it.part || []).every((e) => x.topics.includes(e.id) || p.parts.some((y) => y.topics.includes(e.id)))));
    }
    case 'analysis': { const p = E.papers[it.ref] || papersFor(E, it.ref)[0]; return !!p?.analysisDone; }
    case 'revision': return !!E.days[day]?.revision?.includes?.(it.ref) || !!E.revisionDone?.[`${day}|${it.ref}`];
    case 'halfway': return Object.values(E.sets).some((s) => s.halfway && s.status === 'submitted' && s.submittedDay === day);
    case 'repair': return E.actions.some((a) => `${a.attempt}#${a.index}` === it.ref && a.status === 'done');
    case 'learn': {
      const tp = E.topics[it.topic];
      if (!tp) return false;
      return (it.beats || []).every((b) => tp.beats.has(b)) && (!it.exit || tp.exitAttempted) && (it.beats?.length || it.exit || tp.lessonDay === day);
    }
    case 'set': return (it.topics || []).every((t) => Object.values(E.sets).some((s) => !s.halfway && s.status === 'submitted' && s.submittedDay === day && s.manifest.scope.topics.some((x) => x.id === t.id)));
    case 'lab-practice': return E.topics[it.topic]?.codePracticeDay != null;
    case 'hands-on': return (E.days[day]?.handsOnMin || 0) >= Math.min(it.min, 5);
    case 'debrief': return !!E.days[day]?.closed;
    default: return false;
  }
}
