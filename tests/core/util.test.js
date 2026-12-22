import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng, shuffle, hashStr, clamp, slug, roundHalfUp, gradeRubric, relTime, plain, DAY_MS } from '../../app/core/util.js';

test('rng is deterministic per seed', () => {
  const a = rng('seed'), b = rng('seed');
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(rng('x')(), rng('y')());
});

test('shuffle permutes without mutating', () => {
  const xs = [1, 2, 3, 4, 5];
  const out = shuffle(xs, rng(1));
  assert.deepEqual(xs, [1, 2, 3, 4, 5]);
  assert.deepEqual([...out].sort(), xs);
});

test('small helpers', () => {
  assert.equal(hashStr('abc'), hashStr('abc'));
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(slug('Why Cosine, not Euclid?'), 'why-cosine-not-euclid');
  assert.equal(roundHalfUp(6.5), 7);
  assert.equal(roundHalfUp(3.75), 4);
  assert.equal(plain('**bold** $x$'), 'bold x');
  assert.equal(relTime(0, 2 * DAY_MS), '2 days ago');
});

test('gradeRubric quotes the sentence that hit each signal', () => {
  const r = gradeRubric('Cosine ignores length. It is scale invariant.', [
    { point: 'length', signals: ['length'], weight: 1 },
    { point: 'dot', signals: ['dot product'], weight: 1 },
  ]);
  assert.equal(r.coverage, 0.5);
  assert.equal(r.results[0].quote, 'Cosine ignores length.');
  assert.equal(r.results[1].covered, false);
});

test('keepNumbered: "4." under an indented note starts its own item; prose and code are left alone', async () => {
  const { keepNumbered } = await import('../../app/core/util.js');
  const src = '3. A teammate:\n\n```python\n1. not a list\nx\n```\n\n   Explain why.\n4. Another teammate.';
  assert.equal(keepNumbered(src), '3. A teammate:\n\n```python\n1. not a list\nx\n```\n\n   Explain why.\n\n4. Another teammate.');
  assert.equal(keepNumbered('The year was\n1995. It was long ago.'), 'The year was\n1995. It was long ago.');
  assert.equal(keepNumbered('1. one\n2. two'), '1. one\n2. two');
});
