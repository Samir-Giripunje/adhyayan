import { topicInfo, exitOpenSlots, stockOf } from './evidence.js';
import { projectText } from './project.js';
import { weekdaySet, WEEKDAYS } from './cal.js';
import { roundHalfUp, unitNumbers } from './util.js';

export const SET_SHARE = { concept: 0.25, field: 0.25, 'pattern-track': 0.5, tool: 0.4, syllabus: 0.35 };
export const RECALL_K = [10, 15, 20, 30];

export const reviewAllowance = (D) => Math.max(15, roundHalfUp(0.25 * D));

export function budgetOf(course, override = {}) {
  const b = { ...course.budget, ...override };
  const D = b.daily_min;
  return {
    D, days: b.days, study: weekdaySet(b.days), R: b.review_min ?? reviewAllowance(D), s: b.test_share ?? 0.4,
    slot: WEEKDAYS.indexOf(b.weekly_slot || b.days[b.days.length - 1]),
  };
}

// practice: the course's hands-on profile (app/core/tryit-plan.js); 'none' means no unit Lab is offered. null: not known.
// items: { topicId: [item] } (optional). With it, an exit-ticket item that is not auto-graded (class "judged": an open
// answer the learner compares with the model answer) is listed in info.exitOpen and left out of the pass (app batch 5, item 10).
export function planModel({ course, units = {}, topics, budget = {}, sealed = {}, practice = null, items = null, writtenOnly = false }) {
  const route = new Set(course.committed_route.topics);
  // writtenOnly (the app): a lesson that isn't written is not a step yet, so it leaves the route: it is never next, never
  // on the path, never in a test or an hour count, and it blocks nothing. It waits in `waiting`, in path order.
  const waiting = [];
  // (a course with nothing written yet, such as one just built, keeps its outline: an empty path would say nothing)
  const hide = writtenOnly && course.committed_route.topics.some((id) => topics[id] && topics[id].status !== 'stub');
  const placed = Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order);
  const order = placed.map(([id]) => id);
  const info = {};
  for (const [id, p] of placed) {
    const t = topics[id];
    if (!t) continue;
    if (hide && t.status === 'stub' && route.has(id)) { route.delete(id); waiting.push(id); }
    info[id] = { ...topicInfo(t, items ? { exitOpen: exitOpenSlots(t, items[id] || []), stock: stockOf(items[id] || []) } : {}), unit: p.unit, tier: p.tier, route: route.has(id), order: p.order, stocked: t.status !== 'stub', status: t.status, short: t.edition === 'short', forms: sealed[id] || null };
  }
  const unitOrder = course.stages.flatMap((s) => s.units);
  const unitNo = unitNumbers(course);
  for (const id of order) if (info[id]) info[id].label = `${unitNo[info[id].unit] ?? 0}.${order.filter((x) => course.placements[x].unit === info[id].unit).indexOf(id) + 1}`;
  const U = {};
  unitOrder.forEach((uid, index) => {
    const stage = course.stages.find((s) => s.units.includes(uid));
    const ids = order.filter((id) => course.placements[id].unit === uid);
    const r = ids.filter((id) => route.has(id));
    const u = units[uid];
    const half = u?.halfway_after ?? (r.length >= 3 ? Math.ceil(r.length / 2) : null);
    U[uid] = { id: uid, title: u?.title || uid, stage: stage.id, index, topics: ids, route: r, halfwayAfter: r.length >= 3 ? half : null, lab: u?.lab || null, test: u?.test !== false, interview: u?.interview || [], cases: u?.cases || [], project: u?.capstone?.prompt_md ? projectText(u.capstone).title : null };
  });
  const stages = course.stages.map((s, i) => ({ id: s.id, title: s.title, units: s.units, exam: s.exam, last: i === course.stages.length - 1, interview: s.interview_round || null }));
  return {
    id: course.id, title: course.title, archetype: course.archetype, setShare: SET_SHARE[course.archetype] || 0.25, small: !!course.cadence.small_course,
    target: course.goal.target, cadence: course.cadence, order, route, waiting, info, units: U, unitOrder, stages, budget: budgetOf(course, budget),
    recallK: course.cadence.recall_thresholds || RECALL_K, recallRepeat: course.cadence.recall_repeat || 30, practice,
  };
}

export const routeOrder = (m) => m.order.filter((id) => m.route.has(id));
export const unitOf = (m, id) => m.units[m.info[id]?.unit];
