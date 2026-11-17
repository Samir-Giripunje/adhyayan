import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evalPredicate } from '../../app/core/predicate.js';

test('all/any predicates over widget state', () => {
  assert.equal(evalPredicate({ all: [{ var: 'angle', op: 'between', value: [85, 95] }] }, { angle: 90 }), true);
  assert.equal(evalPredicate({ any: [{ var: 'k', op: '==', value: 60 }, { var: 'k', op: '>', value: 100 }] }, { k: 10 }), false);
  assert.equal(evalPredicate({ all: [{ var: 'missing', op: '>', value: 0 }] }, {}), false);
  assert.equal(evalPredicate(null, { a: 1 }), false);
});
