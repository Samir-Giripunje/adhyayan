import { dayIndex, weekStart, dateOf } from './cal.js';

export const STUDY_EVENTS = new Set(['graded', 'written.checked', 'answer', 'lesson.beat', 'study.encounter', 'set.submitted', 'paper.submitted', 'review.pass', 'repair.done', 'revision.done', 'handson.done', 'visual_task', 'exercise_submit', 'checkpoint', 'dpp_submit', 'bank.attempt']);

export function activeDays(events) {
  const out = new Set();
  for (const e of events) if (STUDY_EVENTS.has(e.type)) out.add(dayIndex(e.ts ?? e.t));
  return out;
}

export function dailyStreak(active, today) {
  let d = active.has(today) ? today : today - 1;
  let days = 0;
  let earliest = null;
  const frozen = [];
  const used = new Set();
  for (;;) {
    if (active.has(d)) { days++; earliest = d; d--; continue; }
    const w = weekStart(d);
    if (days > 0 || d === today - 1) {
      if (!used.has(w)) { used.add(w); frozen.push(d); d--; continue; }
    }
    break;
  }
  return { days, frozen: frozen.filter((x) => earliest != null && x > earliest), today: active.has(today) };
}

// The last weeks as a calendar: a column for each week, Monday first; each day says how much he did ("much" is ten checked
// things or more), and whether it is today or still to come. months: the column where each month begins.
export function practiceWeeks(events, today, weeks = 26) {
  const count = new Map();
  for (const e of events) if (STUDY_EVENTS.has(e.type)) { const d = dayIndex(e.ts ?? e.t); count.set(d, (count.get(d) || 0) + 1); }
  const first = weekStart(today) - 7 * (weeks - 1);
  const columns = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const day = first + 7 * w + d, n = count.get(day) || 0;
    return { day, n, is: day > today ? 'ahead' : n >= 10 ? 'much' : n ? 'some' : 'todo', today: day === today };
  }));
  const months = [];
  columns.forEach((c, w) => { const m = dateOf(c[0].day).slice(0, 7); if (!months.length || months.at(-1).month !== m) months.push({ month: m, at: w }); });
  return { columns, months, practised: columns.flat().filter((d) => d.n).length };
}
