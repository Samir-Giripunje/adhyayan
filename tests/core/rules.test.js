import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, levelFor, levelXp, dayKey, topicEvidence, proofAvailability } from '../../app/core/rules.js';
import { strataContent, T0 } from './fixtures.js';
import { DAY_MS } from '../../app/core/util.js';

const content = strataContent();

test('levels follow 60·(L−1)^1.8 and never fall', () => {
  assert.equal(levelXp(1), 0);
  assert.equal(levelXp(2), 60);
  assert.equal(levelFor(59).level, 1);
  assert.equal(levelFor(60).level, 2);
});

test('the day starts at 04:00 local time', () => {
  const d = new Date(2026, 10, 19, 3, 30).getTime();
  assert.equal(dayKey(d), '2026-11-18');
  assert.equal(dayKey(d + 3600000), '2026-11-19');
});

test('a first-try correct check pays once', () => {
  const ev = { type: 'answer', t: T0, qid: 'q1', kind: 'mcq', ctx: 'lesson', correct: true, kcs: ['kc-keyword-limits'], topic: content.primary };
  const d = fold([ev, { ...ev, t: T0 + 1000 }], content);
  assert.equal(d.ledger.length, 1);
  assert.equal(d.xp, 4);
  assert.equal(topicEvidence(d, content.primary), 'new');
});

test('proof opens only on a later calendar day than Practiced', () => {
  const d = fold([], content);
  d.practicedAt[content.primary] = T0;
  assert.equal(proofAvailability(d, content.primary, T0).open, false);
  assert.equal(proofAvailability(d, content.primary, T0 + DAY_MS).open, true);
});
