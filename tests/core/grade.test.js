import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grade, initialOrder } from '../../app/core/grade.js';

const mcq = { id: 'q', kind: 'mcq', options: [{ id: 'a', md: 'A', correct: true }, { id: 'b', md: 'B', misconception: 'mc-x' }] };

test('mcq returns the chosen distractor misconception', () => {
  assert.equal(grade(mcq, 'a').correct, true);
  assert.equal(grade(mcq, 'b').misconception, 'mc-x');
  assert.equal(grade(mcq, ''), null);
});

test('multi is correct only when exactly right; numeric uses tolerance and common wrongs', () => {
  const multi = { kind: 'multi', options: [{ id: 'a', correct: true }, { id: 'b', correct: true }, { id: 'c' }] };
  assert.equal(grade(multi, ['a', 'b']).correct, true);
  assert.equal(grade(multi, ['a']).correct, false);
  const num = { kind: 'numeric', answer: { value: 4, tolerance: 0, common_wrong: [{ value: 12, why_md: 'sign' }] } };
  assert.equal(grade(num, '4').correct, true);
  assert.equal(grade(num, '12').commonWrong.why_md, 'sign');
});

test('order items never start already solved', () => {
  const q = { id: 'o', kind: 'order', options: [{ id: 'x' }, { id: 'y' }, { id: 'z' }], answer: { sequence: ['x', 'y', 'z'] } };
  assert.notDeepEqual(initialOrder(q), q.answer.sequence);
  assert.equal(grade(q, ['x', 'y', 'z']).correct, true);
});
