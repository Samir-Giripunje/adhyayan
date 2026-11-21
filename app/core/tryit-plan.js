// Choosing where "Try it" tasks go: deterministic and pure. Input: the course model (app/core/model.js), a fit tag per
// lesson (`practice_fit`: none | code | written | design, with a one-line reason) and the tasks already written.
// Output: the course profile and the anchored tasks (each `after: topic:<id>`), written later by the try-it writer.
//
// The budget (AUTHORING.md §12):
// - about one task per 3 lessons on the path: per unit round(lessons / 3), at least 1 when any lesson fits, at most 3;
// - never on two lessons in a row (across unit boundaries too);
// - each task covers its lesson and up to 2 lessons before it in the unit, back to the previous task, so a unit's ideas
//   are all touched when the spacing allows; formats rotate within a unit where the fits allow;
// - all tasks together take at most 15% of the course's lesson and practice minutes.
import { FITS, FORMATS, minutesFor, TITLE } from './tryit.js';
import { firstSetItems, setMinutes } from './evidence.js';

export const PROFILES = ['none', 'code', 'design', 'mixed'];
export const PER_LESSONS = 3, UNIT_MAX = 3, SHARE = 0.15, WINDOW = 3;
const PREFER = { code: ['code', 'written', 'design'], design: ['design', 'written', 'code'], mixed: ['written', 'code', 'design'], none: FORMATS };

const routeOf = (model) => model.order.filter((id) => model.route.has(id) && model.info[id]);
export const tryitId = (course, topic) => `${course}-tryit-${topic}`;

// A fallback tag when no one has judged a lesson yet, from its mode. Marked `by: "guess"`; judged tags replace it.
export function guessFit(info, { archetype, target } = {}) {
  const g = (fit, why) => ({ fit, why, by: 'guess' });
  if (archetype === 'syllabus' && target === 'exam') return g('none', 'an exam syllabus lesson: exam-style questions fit better');
  if (info.mode === 'code') return g('code', 'the lesson is about code you can write and test');
  if (info.size === 'micro' || (info.n || info.kcs?.length || 0) < 2) return g('none', 'a short lesson with one idea: its practice questions are enough');
  if (info.mode === 'prediction') return g(target === 'interview' || archetype === 'field' ? 'design' : 'written', target === 'interview' || archetype === 'field' ? 'numbers and trade-offs to reason about' : 'a result to predict and explain');
  return g('written', 'ideas worth explaining in your own words');
}

export function fitsFor(model, given = {}) {
  const out = {};
  for (const id of routeOf(model)) {
    const f = given[id];
    out[id] = f && FITS.includes(f.fit) ? { fit: f.fit, why: f.why || '', by: f.by || 'judged' } : guessFit(model.info[id], { archetype: model.archetype, target: model.target });
  }
  return out;
}

// The course profile. An exam syllabus gets `none` unless the learner asked for tasks; otherwise it follows the fits.
export function courseProfile({ archetype, target, fits = {}, route = Object.keys(fits), chosen = null }) {
  if (chosen && PROFILES.includes(chosen.profile)) return { profile: chosen.profile, why: chosen.why || 'You chose this.', by: 'learner' };
  if (archetype === 'syllabus' && target === 'exam') return { profile: 'none', why: 'An exam syllabus: exam-style questions and timed papers are the practice that pays, so no hands-on tasks unless you ask for them.', by: 'auto' };
  const n = Object.fromEntries(FITS.map((f) => [f, route.filter((t) => fits[t]?.fit === f).length]));
  const fitting = n.code + n.written + n.design;
  if (!route.some((t) => fits[t])) return { profile: 'mixed', why: 'Hands-on tasks where a lesson suits one.', by: 'auto' };
  if (!fitting) return { profile: 'none', why: 'No lesson here suits a hands-on task.', by: 'auto' };
  if (n.code >= n.written && n.code >= n.design && 2 * n.code >= fitting) return { profile: 'code', why: 'Mostly code: most tasks are small programs to write and test.', by: 'auto' };
  if (n.design >= n.written && n.design >= n.code) return { profile: 'design', why: 'Mostly design questions with numbers and trade-offs, as in an interview.', by: 'auto' };
  return { profile: 'mixed', why: 'A mix of code, written answers and design questions, as the lessons suit.', by: 'auto' };
}

// The course's lesson and practice minutes: each lesson on the path plus its first practice set.
export const courseMinutes = (model) => routeOf(model).reduce((a, id) => a + (model.info[id].est_min || 0) + setMinutes(firstSetItems(model.info[id].n || 1)), 0);

// pinned: tasks already written or added by the learner ({ topic, format, minutes, kcs, topics }); they always stay.
// removed: lesson ids whose task the learner removed; never planned again. labs: unit ids with a Lab (code goes last there).
export function planTryits({ model, fits: given = {}, chosen = null, pinned = [], removed = new Set(), labs = new Set() }) {
  const route = routeOf(model);
  const pos = Object.fromEntries(route.map((id, i) => [id, i]));
  const fits = fitsFor(model, given);
  const profile = courseProfile({ archetype: model.archetype, target: model.target, fits, route, chosen });
  const total = courseMinutes(model);
  const cap = Math.floor(SHARE * total);
  const base = { profile, fits, minutes: { course: total, cap, used: 0 } };
  const pins = pinned.filter((p) => pos[p.topic] != null).map((p) => ({ ...p, pinned: true }));
  if (profile.profile === 'none') return { ...base, tasks: pins, units: {} };
  const fitOf = (id) => fits[id]?.fit || 'none';
  const taken = new Map(pins.map((p) => [p.topic, p]));
  const free = (id) => !taken.has(id) && !removed.has(id) && fitOf(id) !== 'none' && taken.get(route[pos[id] - 1]) == null && taken.get(route[pos[id] + 1]) == null;
  const units = {};
  for (const u of model.unitOrder) {
    const R = (model.units[u]?.route || []).filter((id) => pos[id] != null);
    if (!R.length) continue;
    const fitting = R.filter((id) => fitOf(id) !== 'none');
    const quota = fitting.length ? Math.min(UNIT_MAX, fitting.length, Math.max(1, Math.round(R.length / PER_LESSONS))) : 0;
    const have = () => R.filter((id) => taken.has(id));
    // One chunk of the unit per task; a chunk already holding a task is done. Prefer the chunk's last lesson.
    for (let j = 1; j <= quota && have().length < quota; j++) {
      const lo = Math.round(((j - 1) * R.length) / quota), hi = Math.round((j * R.length) / quota) - 1;
      if (R.slice(lo, hi + 1).some((id) => taken.has(id))) continue;
      const pick = R.slice(lo, hi + 1).reverse().find(free);
      if (pick) taken.set(pick, { topic: pick });
    }
    if (fitting.length && !have().length) { const pick = [...R].reverse().find(free); if (pick) taken.set(pick, { topic: pick }); }
    units[u] = { lessons: R.length, fitting: fitting.length, quota, picked: have().length };
  }
  // Windows, formats and minutes, unit by unit in path order. Rebuilt after every drop, so formats rotate over the
  // tasks that remain and each window reaches back to the previous remaining task.
  let shave = 0;
  const build = () => {
    const out = [];
    for (const u of model.unitOrder) {
      const R = (model.units[u]?.route || []).filter((id) => pos[id] != null);
      let prev = -1, last = null;
      R.forEach((id, i) => {
        const t = taken.get(id);
        if (!t) return;
        const span = R.slice(Math.max(prev + 1, i - (WINDOW - 1)), i + 1);
        prev = i;
        if (t.pinned) { out.push({ ...t, unit: u, topics: t.topics || span, kcs: t.kcs || span.flatMap((x) => model.info[x].kcs) }); last = t.format; return; }
        const allowed = [...new Set(span.map(fitOf).filter((f) => f !== 'none'))];
        const order = PREFER[profile.profile].filter((f) => allowed.includes(f));
        const rank = (f) => (f === last ? 2 : 0) + (labs.has(u) && f === 'code' ? 1 : 0);
        const format = [...order].sort((a, b) => rank(a) - rank(b) || order.indexOf(a) - order.indexOf(b))[0] || fitOf(id);
        const kcs = [...new Set(span.flatMap((x) => model.info[x].kcs))];
        const names = span.map((x) => model.info[x].title);
        out.push({ topic: id, unit: u, format, topics: span, kcs, minutes: Math.max(10, minutesFor(format, kcs.length) - shave), why: whyLine(format, names) });
        last = format;
      });
    }
    return out;
  };
  // Keep to the minutes cap: drop extra tasks from the fullest unit first, then shorten, then drop single tasks from the end.
  let tasks = build();
  const used = () => tasks.reduce((a, t) => a + t.minutes, 0);
  const perUnit = (u) => tasks.filter((t) => t.unit === u);
  while (used() > cap) {
    const multi = [...new Set(tasks.map((t) => t.unit))].filter((u) => perUnit(u).filter((t) => !t.pinned).length && perUnit(u).length > 1);
    if (multi.length) {
      const u = multi.reduce((a, b) => (perUnit(b).length >= perUnit(a).length ? b : a));
      const drop = perUnit(u).filter((t) => !t.pinned).reduce((a, b) => (b.kcs.length <= a.kcs.length ? b : a));
      taken.delete(drop.topic);
    } else if (tasks.some((t) => !t.pinned && t.minutes > 10)) shave += 2;
    else {
      const lastFree = [...tasks].reverse().find((t) => !t.pinned);
      if (!lastFree) break;
      taken.delete(lastFree.topic);
    }
    tasks = build();
  }
  for (const u of Object.keys(units)) units[u].picked = perUnit(u).length;
  return { ...base, minutes: { course: total, cap, used: used() }, tasks: tasks.map((t) => ({ ...t, id: tryitId(model.id, t.topic), after: `topic:${t.topic}` })), units };
}

const listWords = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] || '');
const DOES = { code: 'write a small program and run its tests', written: 'predict, then explain in your own words', design: 'estimate the numbers and weigh the trade-offs' };
export const whyLine = (format, names) => `Uses ${listWords(names)}: ${DOES[format]}.`.slice(0, 200);

// The planned instance for one task (status `writing` until it is authored).
export const plannedSection = (course, t, created) => ({
  schema: 'adhy.section/1', id: tryitId(course.id, t.topic), course: course.id, kind: 'try-it', title: TITLE[t.format], blurb: t.why, after: `topic:${t.topic}`,
  origin: 'default', created, status: 'writing', brief: { format: t.format, topics: t.topics, kcs: t.kcs, minutes: t.minutes, why: t.why },
});

// Plain checks of a plan against its own rules (the tests and `adhy tryit plan` print these). [] when it keeps them all.
export function planProblems(model, plan) {
  const route = routeOf(model);
  const pos = Object.fromEntries(route.map((id, i) => [id, i]));
  const p = [];
  const at = plan.tasks.map((t) => pos[t.topic]).sort((a, b) => a - b);
  for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] < 2) p.push(`tasks on two lessons in a row: ${route[at[i - 1]]}, ${route[at[i]]}`);
  if (plan.minutes.used > plan.minutes.cap && plan.tasks.some((t) => !t.pinned)) p.push(`${plan.minutes.used} min of tasks is over the cap of ${plan.minutes.cap}`);
  for (const [u, s] of Object.entries(plan.units)) if (s.picked > UNIT_MAX) p.push(`${u} has ${s.picked} tasks`);
  for (const t of plan.tasks) if (!(t.minutes >= 10 && t.minutes <= 25)) p.push(`${t.topic}: ${t.minutes} min`);
  if (plan.profile.profile === 'none' && plan.tasks.some((t) => !t.pinned)) p.push('a course with no hands-on tasks got some');
  return p;
}
