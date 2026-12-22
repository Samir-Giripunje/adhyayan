import { dayIndex, weekStart } from './cal.js';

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
