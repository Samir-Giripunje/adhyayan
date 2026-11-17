import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayIndex, dayKey, atDay, dateOf, dayOfDate, weekday, weekStart, slotOnOrAfter, nextStudyDay, studyDaysIn, weekdaySet, shortDate } from '../../app/core/cal.js';

test('atDay lands inside its local study day (the day starts at 04:00) and round-trips through dayIndex and dateOf', () => {
  const d = dayOfDate('2026-11-23');
  assert.equal(dayIndex(atDay(d)), d);
  assert.equal(dayIndex(atDay(d, 5)), d);
  assert.equal(dayIndex(atDay(d, 3)), d - 1, '03:00 still belongs to the previous day');
  assert.equal(dateOf(d), '2026-11-23');
  assert.equal(dayKey(atDay(d)), '2026-11-23');
});

test('weekdays, ISO weeks, weekly slots and study days', () => {
  const mon = dayOfDate('2026-11-23');
  assert.equal(weekday(mon), 0);
  assert.equal(weekday(mon + 6), 6);
  assert.equal(weekStart(mon + 4), mon);
  assert.equal(slotOnOrAfter(mon, 5), mon + 5);
  assert.equal(slotOnOrAfter(mon + 5, 5), mon + 5);
  const study = weekdaySet(['mon', 'tue', 'thu', 'sat']);
  assert.equal(nextStudyDay(mon + 1, study), mon + 3);
  assert.equal(nextStudyDay(mon, study, { strict: false }), mon);
  assert.deepEqual(studyDaysIn(mon, 14, study).length, 8);
  assert.equal(shortDate(mon), 'Mon 23 Nov');
});
