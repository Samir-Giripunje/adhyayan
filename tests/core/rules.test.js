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

test('doubt history: a live answer, its follow-ups, provider, model and summed tokens; old mocked doubts stay mocked', () => {
  const base = { t: T0, topic: content.primary };
  const d = fold([
    { ...base, type: 'doubt', id: 'd-old', text: 'old', ctx: {}, answer: 'mock', matched: null },
    { ...base, type: 'doubt', id: 'd1', text: 'Why?', ctx: { beat: 'b' }, answer: null, mocked: false, provider: 'claude', model: null },
    { ...base, type: 'doubt_reply', doubt: 'd1', turn: 0, answer: 'Because.', mocked: false, provider: 'claude', model: 'claude-opus-5-5', usage: { input: 10, cache_read: 100, output: 20 }, latency_ms: 4000, thread: 'claude:s-1', disagrees: true },
    { ...base, type: 'doubt_ask', doubt: 'd1', text: 'And then?' },
    { ...base, type: 'doubt_reply', doubt: 'd1', turn: 1, answer: 'Then this.', mocked: false, provider: 'claude', model: 'claude-opus-5-5', usage: { input: 5, cache_read: 200, output: 10 }, thread: 'claude:s-1' },
    { ...base, type: 'doubt_ask', doubt: 'd1', text: 'Quota?' },
    { ...base, type: 'doubt_reply', doubt: 'd1', turn: 2, answer: 'mocked fallback', mocked: true, provider: 'claude', reason: 'usage limit reached' },
  ], content);
  assert.equal(d.doubts[0].mocked, true);
  const x = d.doubts[1];
  assert.equal(x.answer, 'Because.');
  assert.equal(x.mocked, false);
  assert.equal(x.model, 'claude-opus-5-5');
  assert.equal(x.thread, 'claude:s-1');
  assert.equal(x.disagrees, true);
  assert.deepEqual(x.usage, { input: 15, cache_read: 300, output: 30 });
  assert.deepEqual(x.turns.map((y) => [y.q, y.a, y.mocked]), [['And then?', 'Then this.', false], ['Quota?', 'mocked fallback', true]]);
  assert.equal(x.turns[1].reason, 'usage limit reached');
});
