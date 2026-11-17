import { DAY_MS } from './util.js';

export const DAY_START_H = 4;
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function dayIndex(t) {
  const d = new Date(t - DAY_START_H * 3600000);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

export function dayKey(t) {
  const d = new Date(t - DAY_START_H * 3600000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const dateOf = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
export const dayOfDate = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
export const weekday = (day) => (new Date(day * DAY_MS).getUTCDay() + 6) % 7;
export const weekStart = (day) => day - weekday(day);

export function atDay(day, hour = 12, minute = 0) {
  const d = new Date(day * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute).getTime();
}

export const weekdaySet = (days) => new Set(days.map((x) => (typeof x === 'number' ? x : WEEKDAYS.indexOf(x))));

export function isStudyDay(day, study) {
  return study.has(weekday(day));
}

export function nextStudyDay(day, study, { strict = true } = {}) {
  for (let d = strict ? day + 1 : day; d < day + 15; d++) if (study.has(weekday(d))) return d;
  return null;
}

export function studyDaysIn(from, n, study) {
  const out = [];
  for (let d = from; d < from + n; d++) if (study.has(weekday(d))) out.push(d);
  return out;
}

export function slotOnOrAfter(day, slotWeekday) {
  return day + ((slotWeekday - weekday(day) + 7) % 7);
}

export function lastStudyWeekday(study) {
  return Math.max(...study);
}

export function shortDate(day) {
  const d = new Date(day * DAY_MS);
  return `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][weekday(day)]} ${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`;
}
