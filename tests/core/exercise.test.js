// An exercise of a unit as a task of the desk, and what is written down when it is answered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseItem, exerciseEvents, exerciseTitle, EXERCISE_FILE } from '../../app/core/exercise.js';

const EX = {
  id: 'ex-count', title: 'Faded: count the calls', stage: 'faded', brief_md: 'Count them.', starter: 'n = 0\n', solution: 'n = 1\n', solution_walkthrough_md: 'One call, one more.', hints: ['Look at `n`.'], kcs: ['k-1'], est_minutes: 8, difficulty: 2,
  tests: [{ id: 'a', name: 'it counts', code: 'assert n' }, { id: 'b', name: 'twice too', code: 'assert n', hidden: true, misconception: 'M1' }],
};

test('an exercise is a code task: its words, file, cases (the hidden ones held back) and hints; the kind of exercise is not in its title', () => {
  const t = exerciseItem(EX, 'pd-one');
  assert.equal(t.title, 'Count the calls');
  assert.equal(exerciseTitle({ title: 'Build it: a log' }), 'Build it: a log');
  assert.deepEqual([t.kind, t.class, t.topic, t.file, t.code, t.level], ['code', 'code', 'pd-one', EXERCISE_FILE, EX.starter, 2]);
  assert.deepEqual([t.tests.visible.map((x) => x.id), t.tests.held.map((x) => x.id)], [['a'], ['b']]);
  assert.match(t.solution_md, /```python\nn = 1\n```\n\nOne call, one more\./);
  assert.equal(exerciseItem({ ...EX, stage: 'debug' }, 'x').kind, 'debug');
});

test('what he had written on the page there was before comes along, and an untouched start does not', () => {
  assert.equal(exerciseItem(EX, 'x', 'n = 7').kept, 'n = 7');
  assert.ok(!('kept' in exerciseItem(EX, 'x', 'n = 0')));
  assert.ok(!('kept' in exerciseItem(EX, 'x')));
});

test('the events are the ones an exercise always had', () => {
  const [[type, e], ...more] = exerciseEvents(EX, 'x', { correct: true, code: 'n = 1' });
  assert.equal(more.length, 0);
  assert.equal(type, 'exercise_submit');
  assert.deepEqual([e.ex, e.passed, e.clean, e.est, e.code, e.results.length], ['ex-count', true, true, 8, 'n = 1', 2]);
  const helped = exerciseEvents(EX, 'x', { correct: false }, { hints: 1, revealed: true });
  assert.deepEqual(helped.map((x) => x[0]), ['exercise_hint', 'exercise_reveal', 'exercise_submit']);
  assert.deepEqual([helped[2][1].passed, helped[2][1].clean, helped[2][1].results.length], [false, false, 0]);
  const later = exerciseEvents(EX, 'x', { correct: true }, { hints: 1, revealed: true }, { hints: 1, revealed: true });
  assert.deepEqual(later.map((x) => x[0]), ['exercise_submit'], 'what was written down before is not written again');
  assert.equal(later[0][1].clean, false, 'he had seen the solution before he solved it');
});
