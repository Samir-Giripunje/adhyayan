import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSheets } from '../../app/core/sheets.js';
import { foldTracker, attemptEvent, status, nextRevisit, revisitsDue, recognitionStats, labelVisible, ratingFor } from '../../app/core/tracker.js';
import { foldEvidence } from '../../app/core/evidence.js';
import { freezeSet } from '../../app/core/assemble.js';
import { Rating } from '../../app/core/fsrs.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { validator } from '../../tools/node.mjs';
import { synthCourse, seed } from './synth.js';
import { readJson, MONDAY } from './course-fixtures.js';

const blind = readJson('sheets/blind-75.json'), neet = readJson('sheets/neetcode-150.json');
const records = mergeSheets([blind, neet]);
const rec = (k) => records.find((r) => r.key === k);
let n = 0;
const at = (day, payload) => { n++; const ts = atDay(day) + n * 1000; return { v: 1, id: `b${n}`, dev: 't', seq: n, ts, day: dateOf(day), type: 'bank.attempt', ...payload }; };
const attempt = (day, key, o) => at(day, attemptEvent(rec(key), { minutes: 12, pattern: rec(key).patterns[0], complexity: 'O(n)', outcome: 'solved-clean', namingSeconds: 20, ...o }));

test('the pattern and complexity are named before coding: bank.attempt carries them, scored against our tags per pattern', () => {
  const v = validator();
  const right = attempt(MONDAY, 'lc:3sum', {});
  const wrong = attempt(MONDAY, 'lc:daily-temperatures', { pattern: 'stack', namingSeconds: 90 });
  assert.deepEqual(v('event', right), []);
  assert.deepEqual(right.predicted, { pattern: 'two-pointers', complexity: 'O(n)' });
  assert.equal(right.recognised_at_glance, true);
  assert.equal(wrong.recognised_at_glance, false);
  assert.equal(right.evidence, 'self-reported');
  const t = foldTracker([right, wrong], records);
  const stats = recognitionStats(t, records);
  assert.deepEqual(stats.byPattern.map((p) => [p.pattern, p.attempts, p.recognised]), [['monotonic-stack', 1, 0], ['two-pointers', 1, 1]]);
  assert.equal(stats.accuracy, 0.5);
  assert.equal(stats.atGlance, 0.5);
});

test('revisits: one FSRS card per problem rated from the outcome; the next date is shown; mastered = 2 clean ≥ 7 days apart; ≤ 3 a week', () => {
  assert.equal(ratingFor('gave-up', 10, 'Easy'), Rating.Again);
  assert.equal(ratingFor('looked-up', 10, 'Easy'), Rating.Again);
  assert.equal(ratingFor('solved-hint-2', 10, 'Easy'), Rating.Hard);
  assert.equal(ratingFor('solved-clean', 30, 'Medium'), Rating.Good);
  assert.equal(ratingFor('solved-clean', 25, 'Medium'), Rating.Easy);
  const gave = foldTracker([attempt(MONDAY, 'lc:coin-change', { outcome: 'gave-up', minutes: 40 })], records)['lc:coin-change'];
  const clean = foldTracker([attempt(MONDAY, 'lc:coin-change', { outcome: 'solved-clean', minutes: 20 })], records)['lc:coin-change'];
  assert.ok(nextRevisit(gave) <= MONDAY + 1, 'gave up → again tomorrow');
  assert.ok(nextRevisit(clean) > nextRevisit(gave) + 2, 'clean within target → a longer interval');
  const ev = [attempt(MONDAY, 'lc:two-sum', {}), attempt(MONDAY + 5, 'lc:two-sum', {})];
  assert.equal(status(foldTracker(ev, records)['lc:two-sum']), 'solved');
  ev.push(attempt(MONDAY + 12, 'lc:two-sum', {}));
  assert.equal(status(foldTracker(ev, records)['lc:two-sum']), 'mastered');
  const many = ['lc:3sum', 'lc:coin-change', 'lc:house-robber', 'lc:merge-intervals', 'lc:rotate-image'].map((k) => attempt(MONDAY, k, { outcome: 'gave-up', minutes: 30 }));
  const t = foldTracker(many, records);
  assert.equal(revisitsDue(t, MONDAY + 3).length, 3, 'at most 3 revisits a week');
  assert.equal(revisitsDue(t, MONDAY).length, 0, 'nothing is revisited on the day it was tried');
});

test('a blind-pattern item shows its label in first learning and hides it later: in mixed sets, revisits and recall papers (§10.4)', () => {
  const item = { id: 'a/pid-1', kind: 'pattern_id', labels: { pattern: 'sliding-window', hide_in_mixed: true } };
  assert.equal(labelVisible(item, { ctx: 'exit', firstLearning: true }), true);
  assert.equal(labelVisible(item, { ctx: 'set', slot: 'current' }), true);
  assert.equal(labelVisible(item, { ctx: 'set', slot: 'interleave' }), false);
  assert.equal(labelVisible(item, { ctx: 'revisit' }), false);
  for (const k of ['weekly', 'recall', 'stage', 'final', 'mock']) assert.equal(labelVisible(item, { paperKind: k }), false, k);
  assert.equal(labelVisible({ ...item, labels: { pattern: 'x', hide_in_mixed: false } }, { slot: 'interleave' }), true);
  const c = synthCourse({ archetype: 'pattern-track', units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] });
  const d = MONDAY + 7;
  const E = seed(c.model, { topics: { a: { practiced: d - 3 }, b: { studied: d - 1 } } });
  const mk = (topic, id, kind, level, extra = {}) => ({ id: `${topic}/${id}`, version: 1, family: `${topic}-${id}`, kind, class: 'mcq', scaffold: 'independent', level, topic, kcs: [`${topic}-k1`], use: 'set', origin: 'static', seal: 'public', est_seconds: 45, prompt_md: id, options: [{ id: 'a', md: 'a', correct: true, why_md: '' }], hints: ['', ''], solution_md: '', provenance: { origin: 'static' }, ...extra });
  const items = { a: [mk('a', 'pid-1', 'pattern_id', 2, { labels: { pattern: 'sliding-window', hide_in_mixed: true } })], b: [1, 2, 3, 4, 5, 6].flatMap((i) => [mk('b', `s${i}`, 'single', 2), { ...mk('b', `t${i}`, 'single', 2), kcs: ['b-k2'] }]) };
  const m = freezeSet({ id: 's', created: 'x', day: d, scope: [{ id: 'b', kcs: c.model.info.b.kcs }], model: c.model, E, items, seed: 'x' });
  const row = m.items.find((x) => x.item === 'a/pid-1');
  assert.ok(row, 'the set interleaves a blind-pattern item from an earlier topic');
  assert.equal(row.slot, 'interleave');
  assert.equal(labelVisible(items.a[0], { ctx: 'set', slot: row.slot }), false, 'its label is hidden there');
});

test('self-reports never change evidence: bank.attempt and an external study.claim leave proof, Practiced, cards and XP untouched', () => {
  const c = synthCourse({ units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] });
  const base = [];
  const extra = [attempt(MONDAY, 'lc:two-sum', {}), attempt(MONDAY + 1, 'lc:3sum', { outcome: 'gave-up' }), { v: 1, id: 'c1', dev: 't', seq: 99, ts: atDay(MONDAY + 1), day: dateOf(MONDAY + 1), type: 'study.claim', topics: ['a', 'b'], text: 'watched a pattern video', source: 'external' }];
  const E0 = foldEvidence(base, c.model.info), E1 = foldEvidence(extra, c.model.info);
  assert.equal(E1.xp, E0.xp);
  assert.deepEqual(E1.ledger, E0.ledger);
  assert.deepEqual(E1.kcs, E0.kcs);
  for (const id of ['a', 'b', 'c']) {
    const tp = E1.topics[id];
    assert.ok(!tp || (tp.practicedDay == null && tp.proof.concept == null && tp.fullProofDay == null && tp.retained.concept == null));
  }
});
