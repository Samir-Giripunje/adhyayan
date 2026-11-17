import { review, emptyCard, Rating } from './fsrs.js';
import { dayIndex, weekStart } from './cal.js';

export const TARGET_MIN = { Easy: 15, Medium: 25, Hard: 40 };
export const OUTCOMES = ['solved-clean', 'solved-hint-1', 'solved-hint-2', 'solved-hint-3', 'looked-up', 'gave-up'];
export const WEEKLY_REVISIONS = 3;

export function ratingFor(outcome, minutes, difficulty) {
  if (outcome === 'gave-up' || outcome === 'looked-up') return Rating.Again;
  if (outcome.startsWith('solved-hint')) return Rating.Hard;
  return minutes <= (TARGET_MIN[difficulty] ?? 25) ? Rating.Easy : Rating.Good;
}

export function attemptEvent(record, { minutes, pattern, complexity, outcome, namingSeconds, seenBefore }) {
  const recognised = record.patterns.includes(pattern);
  return { key: record.key, minutes, predicted: { pattern, complexity }, outcome, recognised_at_glance: recognised && namingSeconds <= 60, pattern_learned: record.patterns[0] || pattern, seen_before: !!seenBefore, evidence: 'self-reported' };
}

export function foldTracker(events, records) {
  const byKey = Object.fromEntries(records.map((r) => [r.key, r]));
  const out = {};
  for (const ev of events) {
    if (ev.type !== 'bank.attempt') continue;
    const r = byKey[ev.key];
    const day = dayIndex(ev.ts);
    const t = (out[ev.key] ||= { key: ev.key, attempts: [], card: null, cardDays: [], cleanDays: [], mastered: null, seenBefore: false });
    const recognised = r ? r.patterns.includes(ev.predicted.pattern) : null;
    t.attempts.push({ day, minutes: ev.minutes, outcome: ev.outcome, predicted: ev.predicted, recognised, atGlance: ev.recognised_at_glance, seenBefore: ev.seen_before, revisit: t.attempts.length > 0 });
    t.seenBefore ||= ev.seen_before;
    if (!t.cardDays.includes(day)) { t.card = review(t.card || emptyCard(), ev.ts, ratingFor(ev.outcome, ev.minutes, r?.difficulty_label)); t.cardDays.push(day); }
    if (ev.outcome === 'solved-clean') {
      if (t.mastered == null && t.cleanDays.some((d0) => day - d0 >= 7)) t.mastered = day;
      t.cleanDays.push(day);
    }
  }
  return out;
}

export function status(t) {
  if (!t) return 'new';
  if (t.mastered != null) return 'mastered';
  return t.attempts.some((a) => a.outcome.startsWith('solved')) ? 'solved' : 'attempted';
}

export const nextRevisit = (t) => (t?.card?.due ? dayIndex(t.card.due) : null);

export function revisitsDue(tracker, day) {
  const ws = weekStart(day);
  const doneThisWeek = Object.values(tracker).filter((t) => t.attempts.some((a) => a.revisit && a.day >= ws && a.day <= day)).length;
  const due = Object.values(tracker).filter((t) => t.mastered == null && nextRevisit(t) != null && nextRevisit(t) <= day && !t.attempts.some((a) => a.day === day)).sort((a, b) => nextRevisit(a) - nextRevisit(b) || (a.key < b.key ? -1 : 1));
  return due.slice(0, Math.max(0, WEEKLY_REVISIONS - doneThisWeek));
}

export function recognitionStats(tracker, records) {
  const byKey = Object.fromEntries(records.map((r) => [r.key, r]));
  const stats = {};
  let named = 0, right = 0, glance = 0;
  for (const t of Object.values(tracker)) for (const a of t.attempts) {
    const tags = byKey[t.key]?.patterns || [];
    for (const p of tags.length ? tags.slice(0, 1) : [a.predicted.pattern]) {
      const s = (stats[p] ||= { pattern: p, attempts: 0, recognised: 0, atGlance: 0 });
      s.attempts++; if (a.recognised) s.recognised++; if (a.atGlance) s.atGlance++;
    }
    named++; if (a.recognised) right++; if (a.atGlance) glance++;
  }
  return { byPattern: Object.values(stats).sort((a, b) => b.attempts - a.attempts || (a.pattern < b.pattern ? -1 : 1)), named, accuracy: named ? right / named : null, atGlance: named ? glance / named : null };
}

export function listProgress(records, tracker) {
  const lists = {};
  for (const r of records) for (const m of r.lists) {
    const l = (lists[m.id] ||= { id: m.id, total: 0, attempted: 0, solved: 0, mastered: 0 });
    const s = status(tracker[r.key]);
    l.total++;
    if (s !== 'new') l.attempted++;
    if (s === 'solved' || s === 'mastered') l.solved++;
    if (s === 'mastered') l.mastered++;
  }
  return lists;
}

export function labelVisible(item, { ctx, slot, paperKind, firstLearning = false }) {
  if (!item.labels?.pattern) return false;
  if (!item.labels.hide_in_mixed) return true;
  if (paperKind && ['weekly', 'recall', 'stage', 'final', 'mock'].includes(paperKind)) return false;
  if (ctx === 'revisit' || slot === 'interleave' || slot === 'stretch' || ctx === 'mixed') return false;
  return firstLearning || ['exit', 'check'].includes(ctx) || slot === 'current';
}
