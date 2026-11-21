// The one study-time estimate (app/core/estimate.js): the course preview, the course cards and the catalogue
// (tools/publish.mjs) all show the same hours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoursFor, weeksFor, HOURS_DAILY } from '../../app/core/estimate.js';
import { readJson } from './fixtures.js';

const src = (id) => {
  const course = readJson(`courses/${id}/course.json`);
  return {
    course,
    coursePass: readJson(`courses/${id}/course-pass.json`),
    architect: course.stages.map((s) => readJson(`courses/${id}/architect/${s.id}.json`)),
    forecast: null,
    grid: [],
  };
};

test('hours: a whole number, at least 1, the same at any pace; weeks shrink as the daily time grows', () => {
  const s = src('python-decorators');
  const h = hoursFor(s, s.course.goal.depth);
  assert.ok(Number.isInteger(h) && h >= 1, String(h));
  assert.equal(hoursFor(s, s.course.goal.depth), h, 'deterministic');
  assert.ok(weeksFor(s, s.course.goal.depth, 30) >= weeksFor(s, s.course.goal.depth, 120));
  assert.equal(HOURS_DAILY, 60);
});

test('a seeded gate forecast for the course depth, pace and days wins over the closed form', () => {
  const s = src('python-decorators');
  const days = s.course.budget.days.length;
  const gated = { ...s, forecast: { source: 'gate', D: 60, days, weeks: 10 } };
  assert.equal(weeksFor(gated, s.course.goal.depth, 60), 10);
  assert.equal(hoursFor(gated, s.course.goal.depth), 10 * days);
});
