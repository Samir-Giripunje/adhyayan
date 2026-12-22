import { roundHalfUp } from './util.js';
import { contractItems, itemMinutes, addCounts, unitPapers, analysisMinutes, PAPER_FACTOR, ANALYSIS_SHARE } from './contracts.js';

const LAB_CHECK = 18 + roundHalfUp(ANALYSIS_SHARE * 18);
const FIRST_SET_MINUTES = { 1: 5, 2: 8, 3: 9, 4: 11 };
const RECALL_K = [10, 15, 20, 30];
const MOCK_MINUTES = { interview: 60 };

export function courseShape(course, architect, coursePass) {
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const foundation = new Set((coursePass?.stages || []).filter((s) => s.foundation).map((s) => s.id));
  const route = new Set(course.committed_route.topics);
  const order = Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const units = course.stages.flatMap((s) => s.units.map((u) => ({
    id: u, stage: s.id,
    route: order.filter((id) => course.placements[id].unit === u && route.has(id)).map((id) => ({ id, mode: stubs[id].mode_hint, kcs: stubs[id].kcs.length, est_min: stubs[id].est_min })),
  })));
  return { course, stubs, foundation, units, route: order.filter((id) => route.has(id)).map((id) => ({ id, mode: stubs[id].mode_hint, kcs: stubs[id].kcs.length, est_min: stubs[id].est_min })) };
}

export function recallProjection(shape) {
  const { course, units } = shape;
  if (course.cadence.small_course) return [];
  const stageOf = Object.fromEntries(course.stages.map((s) => [s.id, s]));
  const last = course.stages[course.stages.length - 1];
  const out = [];
  let c = 0, i = 0;
  units.forEach((u, idx) => {
    c += u.route.length;
    const k = RECALL_K[Math.min(i, RECALL_K.length - 1)];
    if (c < k) return;
    const unstarted = units.slice(idx + 1).filter((x) => x.stage === u.stage).length;
    const stage = stageOf[u.stage];
    const merges = unstarted <= 1 && (stage.exam !== null || stage.id === last.id);
    out.push({ after_unit: u.id, c, ...(merges ? { merged_into: stage.id } : {}) });
    c = 0; i++;
  });
  if (c > 0) out.push({ after_unit: units[units.length - 1].id, c, merged_into: last.id });
  return out;
}

export function components(shape) {
  const { course, units, route, foundation } = shape;
  const last = course.stages[course.stages.length - 1];
  const tested = units.filter((u) => u.route.length);
  const unitTests = tested.reduce((a, u) => {
    const [paper] = unitPapers(u.route, course.archetype, { recognition: !foundation.has(u.stage) });
    return a + paper.minutes + analysisMinutes(paper.minutes);
  }, 0);
  const code = route.filter((t) => t.mode === 'code');
  const nonCode = addCounts(...route.filter((t) => t.mode !== 'code').map((t) => contractItems(t.mode, t.kcs)));
  const stageExam = new Set(course.stages.filter((s) => s.exam).map((s) => s.id));
  const stageTopics = units.filter((u) => stageExam.has(u.stage)).reduce((a, u) => a + u.route.length, 0);
  const projection = recallProjection(shape);
  const recall = projection.some((e) => e.merged_into !== last.id);
  const nonFoundation = course.stages.filter((s) => !foundation.has(s.id)).length;
  const mocks = { none: 0, end: 1, 'end+every-2-stages': Math.ceil(nonFoundation / 2) }[course.cadence.mocks];
  const rounds = course.stages.reduce((a, s) => a + (s.interview_round?.minutes || 0), 0);
  const standalone = projection.filter((e) => !e.merged_into).length;
  const kcs = route.reduce((a, t) => a + t.kcs, 0);
  return {
    unit_tests: unitTests,
    retests: roundHalfUp(0.2 * unitTests),
    lab_checks: roundHalfUp(code.length * LAB_CHECK * 1.2),
    retained_concept: roundHalfUp((itemMinutes(nonCode) / PAPER_FACTOR) * (1 + ANALYSIS_SHARE) * 1.2),
    retained_code: code.length * LAB_CHECK,
    samples: roundHalfUp(((1.2 * stageTopics + (recall ? 1.3 * route.length : 0) + 1.0 * route.length) * 1.1 / PAPER_FACTOR) * (1 + ANALYSIS_SHARE)),
    mocks: roundHalfUp((mocks * (MOCK_MINUTES[course.goal.target] || 90) + rounds) * (1 + ANALYSIS_SHARE)),
    lessons: route.reduce((a, t) => a + t.est_min, 0),
    first_sets: route.reduce((a, t) => a + FIRST_SET_MINUTES[Math.min(4, Math.max(1, t.kcs))], 0),
    halfway: 8 * units.filter((u) => u.route.length >= 3).length,
    revision: 6 * (tested.length + standalone + stageExam.size + 1),
    repairs: 3 * route.length,
    reviews: roundHalfUp(2.0 * kcs * 1.15),
  };
}

export const TEST_KEYS = ['unit_tests', 'retests', 'lab_checks', 'retained_concept', 'retained_code', 'samples', 'mocks'];

export function closedForm(comps, { D, days, s }) {
  const tests = TEST_KEYS.reduce((a, k) => a + comps[k], 0);
  const total = Object.values(comps).reduce((a, x) => a + x, 0);
  const h = Math.ceil(0.10 * D);
  const testsTerm = tests / (s * D * days);
  const timeTerm = total / ((D - 3 - h) * days);
  return { D, days, s, h, tests, total, weeks: Math.round((Math.max(testsTerm, timeTerm) + 1) * 100) / 100, binding: testsTerm > timeTerm ? 'tests' : 'time' };
}

export const GATE_CELLS = [60, 120, 180].flatMap((D) => [0.40, 0.35, 0.30].map((s) => ({ D, days: 4, s })));
