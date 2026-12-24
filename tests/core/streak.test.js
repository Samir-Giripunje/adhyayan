import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeDays, dailyStreak, practiceWeeks } from '../../app/core/streak.js';
import { MONDAY } from './course-fixtures.js';
import { atDay } from '../../app/core/cal.js';

const days = (...xs) => new Set(xs.map((x) => MONDAY + x));

test('a streak counts consecutive study days up to today, or up to yesterday before today’s study', () => {
  assert.equal(dailyStreak(days(0, 1, 2), MONDAY + 2).days, 3);
  assert.equal(dailyStreak(days(0, 1, 2), MONDAY + 3).days, 3, 'today not studied yet: the streak still stands');
  assert.equal(dailyStreak(days(0, 1, 2), MONDAY + 3).today, false);
  assert.equal(dailyStreak(new Set(), MONDAY).days, 0);
});

test('one missed day a week is frozen automatically; a second miss in the same week ends the streak', () => {
  const one = dailyStreak(days(0, 1, 3, 4), MONDAY + 4);
  assert.equal(one.days, 4);
  assert.deepEqual(one.frozen, [MONDAY + 2]);
  assert.equal(dailyStreak(days(0, 2, 4), MONDAY + 4).days, 2, 'two misses in one week: only the last run counts');
  const across = dailyStreak(days(-2, -1, 1, 2, 3), MONDAY + 3);
  assert.equal(across.days, 5, 'a miss in each of two weeks is two freezes');
  assert.deepEqual(across.frozen, [MONDAY]);
  assert.equal(dailyStreak(days(0, 1), MONDAY + 3).days, 2, 'yesterday missed, today not over: frozen, still standing');
  assert.equal(dailyStreak(days(0, 1), MONDAY + 4).days, 0, 'two missed days in a row in one week end it');
});

test('only study events count as active days', () => {
  const ev = (type, d) => ({ type, ts: atDay(MONDAY + d) });
  const a = activeDays([ev('graded', 0), ev('plan.day', 1), ev('lesson.beat', 2), ev('adopt', 3)]);
  assert.deepEqual([...a].map((d) => d - MONDAY).sort(), [0, 2]);
});

test('the calendar of practice: whole weeks from Monday, how much was done on each day, today and the days to come', () => {
  const at = (d, n = 1) => Array.from({ length: n }, () => ({ type: 'answer', ts: atDay(MONDAY + d) }));
  const { columns, months, practised } = practiceWeeks([...at(-6), ...at(0, 12), ...at(1, 2), { type: 'route.open', ts: atDay(MONDAY + 2) }], MONDAY + 2, 3);
  assert.deepEqual(columns.map((c) => c.length), [7, 7, 7]);
  assert.equal(columns[2][0].day, MONDAY);
  assert.deepEqual(columns[2].map((d) => d.is), ['much', 'some', 'todo', 'ahead', 'ahead', 'ahead', 'ahead'], 'opening a page is no practice');
  assert.equal(columns[1][1].is, 'some');
  assert.deepEqual(columns.flat().filter((d) => d.today).map((d) => d.day), [MONDAY + 2]);
  assert.equal(practised, 3);
  assert.ok(months.length >= 1 && months[0].at === 0);
});
