import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestCause, proposeActions, CAUSES } from '../../app/core/analysis.js';
import { synthCourse } from './synth.js';

test('cause precedence: disputed > time > misconception > forgot > silly (on confirm) > concept gap > unknown', () => {
  const item = { est_seconds: 60 };
  assert.equal(suggestCause({ correct: false }, { item, voided: true }), 'disputed');
  assert.equal(suggestCause({ correct: false, blank: true, timeout: true }, { item }), 'time');
  assert.equal(suggestCause({ correct: false, seconds: 130 }, { item, reviewPass: false }), 'time');
  assert.equal(suggestCause({ correct: false, misconception: 'mc-x', seconds: 30 }, { item, reviewPass: false }), 'misconception');
  assert.equal(suggestCause({ correct: false, seconds: 30 }, { item, proven: true, recall: 0.6, reviewPass: true }), 'forgot');
  assert.equal(suggestCause({ correct: false, seconds: 30 }, { item, reviewPass: true }), 'silly');
  assert.equal(suggestCause({ correct: false, seconds: 30 }, { item, reviewPass: false }), 'concept gap');
  assert.equal(suggestCause({ correct: false, seconds: 30 }, { item }), 'unknown');
  assert.deepEqual(CAUSES, ['disputed', 'time', 'misconception', 'forgot', 'silly', 'concept gap', 'unknown']);
});

test('at most 3 actions, ranked by marks lost × tier weight; a failed topic always produces a repair-then-retest action; > 30 min arrives as a diff', () => {
  const { model } = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b', tier: 'optional' }, { id: 'c' }, { id: 'd' }] }] });
  const losses = [
    { topic: 'b', suggested: 'misconception' }, { topic: 'b', suggested: 'misconception' }, { topic: 'c', suggested: 'misconception' },
    { topic: 'd', suggested: 'silly' }, { topic: 'a', suggested: 'concept gap' }, { topic: 'c', suggested: 'time' },
  ];
  const byTopic = [{ topic: 'a', qualification: 'concept', pass: false }, { topic: 'b', qualification: 'concept', pass: true }, { topic: 'c', qualification: 'concept', pass: true }, { topic: 'd', qualification: 'concept', pass: true }];
  const acts = proposeActions({ paper: {}, losses, byTopic, model });
  assert.equal(acts.length, 3);
  assert.deepEqual(acts[0], { kind: 'repair', target: 'a', minutes: 12, reason: acts[0].reason, auto: true, retest: true });
  assert.equal(acts[1].target, 'c', 'must (1.0) outranks two optional losses (0.6)');
  const big = proposeActions({ paper: {}, losses: [{ topic: 'b', suggested: 'concept gap' }, { topic: 'c', suggested: 'concept gap' }], byTopic: byTopic.map((t) => ({ ...t, pass: false })), model });
  assert.ok(big.reduce((s, a) => s + a.minutes, 0) > 30 && big.every((a) => a.retest), 'failed-topic retests stay auto');
});
