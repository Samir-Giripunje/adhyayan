import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contractItems, itemMinutes, paperMinutes, analysisMinutes, unitPapers } from '../../app/core/contracts.js';

test('contracts: quiz is 2 MCQs per KC, prediction and code are n + 1 predicts', () => {
  assert.deepEqual(contractItems('quiz', 3), { mcq: 6, predict: 0 });
  assert.deepEqual(contractItems('code', 4), { mcq: 0, predict: 5 });
});

test('planned paper minutes = ceil(Σ item minutes ÷ 0.85); analysis rounds half up', () => {
  assert.equal(paperMinutes(22), 26);
  assert.equal(paperMinutes(17), 20);
  assert.equal(analysisMinutes(26), 7);
  assert.equal(analysisMinutes(32), 8);
  assert.equal(itemMinutes({ mcq: 12, predict: 20 }), 37);
});

test('§14.1 U1 and §14.3 U5 papers', () => {
  const u1 = [['quiz', 1], ['quiz', 2], ['code', 4], ['quiz', 3], ['prediction', 2]].map(([mode, kcs]) => ({ mode, kcs }));
  assert.deepEqual(unitPapers(u1, 'concept').map((p) => p.minutes), [26]);
  const u5 = [['prediction', 1], ['code', 2], ['code', 2], ['prediction', 2], ['prediction', 1]].map(([mode, kcs]) => ({ mode, kcs }));
  assert.deepEqual(unitPapers(u5, 'pattern-track').map((p) => p.minutes), [25, 36]);
});
