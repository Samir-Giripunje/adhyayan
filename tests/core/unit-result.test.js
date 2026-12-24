// What a learner is told after a unit test, from what was answered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonGroups, verdictWords, answersOf, checksOf, lookAt } from '../../app/core/unit-result.js';

const q = (id, topic) => ({ id, topic, class: 'objective', kind: 'single', options: [{ id: 'a', correct: true, why_md: 'Because a. And more.' }, { id: 'b' }], solution_md: '' });
const model = { info: { t1: { title: 'One', kinds: [] }, t2: { title: 'Two', kinds: [] } } };
const paper = (graded, results) => ({ meta: { part0: { answers: { i1: 'a' }, checks: {} }, part1: { answers: { i2: 'b' }, checks: { i2: 1 } } }, graded, results, reviewPass: {},
  manifest: { topics: [{ id: 't1', qualification: 'concept', items: ['i1'] }, { id: 't2', qualification: 'concept', items: ['i2'] }] } });
const lookup = { i1: q('i1', 't1'), i2: q('i2', 't2') };
const E = { topics: { t1: { proof: {} }, t2: { proof: {} } } };

test('each lesson goes into its group, and a wrong answer says what to look at', () => {
  const p = paper({ i1: { correct: true }, i2: { correct: false } }, { t1: { reading: { pass: true } }, t2: { reading: { pass: false } } });
  const g = lessonGroups(p, model, E, lookup);
  assert.deepEqual(g.map((x) => [x.id, x.group]), [['t1', 'know'], ['t2', 'back']]);
  assert.equal(g[1].look, 'Because a.');
  assert.match(verdictWords(g, true).head, /yours/);
  assert.equal(verdictWords([g[1]]).head, 'Here is where to go next.');
  assert.equal(verdictWords([g[0]]).head, 'You have it.');
  assert.equal(verdictWords([g[0], g[1], g[1], g[1]]).head, 'One of 4 lessons held.', 'when most of it did not hold, it does not say that much of it did');
});

test('the answers and checks of all parts come together', () => {
  const p = paper({}, {});
  assert.deepEqual(answersOf(p), { i1: 'a', i2: 'b' });
  assert.deepEqual(checksOf(p), { i2: 1 });
});

test('a task that failed is told by its error, or by the first check that did not pass', () => {
  const task = { class: 'code' };
  assert.match(lookAt(task, { stop: { type: 'NameError', message: 'x', line: 3 } }), /stopped on line 3: NameError/);
  assert.equal(lookAt(task, { checks: [{ passed: true }, { passed: false, name: 'n', why: 'It adds twice. Look again.' }] }), 'It adds twice.');
  assert.equal(lookAt({ kind: 'numeric', solution_md: '1. The loop ends at `3`.\n2. It prints that.' }), 'The loop ends at `3`.', 'a list: its first point, not its number');
});
