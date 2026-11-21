// How long a course takes, in one place: the course preview, the course cards and the course catalogue (tools/publish.mjs)
// all show the same number. `src`: { course, forecast, grid, architect, coursePass }, where `grid` is the list of
// forecasts in forecast-grid.json. A seeded gate forecast for the course's own depth, pace and days wins; otherwise
// the closed-form estimate (core/closedform.js).
import { withDepth } from './diffs.js';
import { closedForm, components, courseShape } from './closedform.js';

export function weeksRaw(src, depth, D) {
  const { course, forecast, architect, coursePass } = src;
  const days = course.budget.days.length;
  const gate = depth === course.goal.depth ? [forecast, ...(src.grid || [])].find((x) => x?.source === 'gate' && x.D === D && x.days === days) : null;
  return gate ? gate.weeks : closedForm(components(courseShape(withDepth(course, depth), architect, coursePass)), { D, days, s: course.budget.test_share }).weeks;
}

export function weeksFor(src, depth, D) {
  return Math.max(1, Math.round(weeksRaw(src, depth, D)));
}

// Total hours of study at a depth. It does not depend on the time-per-day choice, so a card and the preview always
// agree (weeks are shown only once a pace is picked).
export const HOURS_DAILY = 60;
export function hoursFor(src, depth) {
  return Math.max(1, Math.round(weeksRaw(src, depth, HOURS_DAILY) * src.course.budget.days.length * (HOURS_DAILY / 60)));
}
