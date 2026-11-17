import { emptyAgg, mergeAgg, evaluate, components, TEST_COMPONENTS } from './criteria.mjs';
import { kFor, sFor } from '../app/core/planner.js';
import { closedForm } from '../app/core/closedform.js';
import { roundHalfUp } from '../app/core/util.js';

export const FORECAST_SEEDS = 101;

export const rowShare = sFor;

export function forecastCell(budget, admission) {
  const D = budget.daily_min;
  const R = budget.review_min ?? Math.max(15, roundHalfUp(0.25 * D));
  const s = Math.min(budget.test_share ?? 0.4, rowShare(admission, D, R));
  return { D, R, s, K: kFor(admission, D, R), sittings: 1, days: budget.days };
}

export async function forecast({ srcKey, src, budget, admission, pool, seeds = FORECAST_SEEDS, chunk = 8 }) {
  const cell = forecastCell(budget, admission);
  cell.A = closedForm(src.comps, { D: cell.D, days: cell.days.length, s: cell.s }).weeks;
  const jobs = [];
  for (let a = 1; a <= seeds; a += chunk) jobs.push(pool.run({ src: srcKey, cell, days: cell.days, from: a, to: Math.min(seeds, a + chunk - 1), opts: {} }));
  const agg = (await Promise.all(jobs)).reduce((acc, r) => mergeAgg(acc, r.agg), emptyAgg());
  const ev = evaluate(agg, { A: cell.A, R: cell.R, s: cell.s });
  const comps = components(agg);
  const tests = TEST_COMPONENTS.reduce((a, k) => a + (comps[k] || 0), 0);
  const total = Object.entries(comps).filter(([k]) => k !== 'hands_on').reduce((a, [, v]) => a + v, 0);
  const months = ev.reported.by_month;
  const pace = ev.reported.pace;
  const bindCount = {};
  for (const m of months) if (m.binding !== 'none') bindCount[m.binding] = (bindCount[m.binding] || 0) + m.days;
  const binding = (pace.bindingSustained !== 'none' && pace.bindingSustained) || Object.entries(bindCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'time';
  return {
    source: 'gate', seeds, D: cell.D, days: cell.days.length, s: cell.s, h: Math.ceil(0.1 * cell.D), K: cell.K, R: cell.R,
    components: comps, tests, total, weeks: ev.g1.median_weeks, p90_weeks: ev.g1.p90_weeks, closed_form_weeks: cell.A, binding,
    pace: { month1: pace.month1, sustained: pace.sustained },
    by_month: months.map((m) => ({ month: m.month, topics_per_day: m.topics_per_day, review_min: m.review_min, test_min: m.test_min, hands_on_min: m.hands_on_min, binding: m.binding })),
    retained_coverage: ev.reported.retained_coverage, completed: `${ev.done}/${ev.n}`,
  };
}
