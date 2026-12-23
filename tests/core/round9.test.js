import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handedIn } from '../../app/core/obligations.js';
import { topicMinutes } from '../../app/core/blueprint.js';
import { putOff } from '../../app/core/project.js';
import { gradeItem } from '../../app/core/items.js';

test('a test handed in wholly blank was only opened: it is not a sitting', () => {
  assert.equal(handedIn({ status: 'done', parts: [{ answered: 0 }] }), false);
  assert.equal(handedIn({ status: 'done', parts: [{ answered: 0 }, { answered: 2 }] }), true);
  assert.equal(handedIn({ status: 'done', parts: [{ submittedDay: 1 }] }), true, 'older records say nothing about answers');
  assert.equal(handedIn({ status: 'open', parts: [] }), false);
});

test('a second try says the time of its own task, not a flat one', () => {
  const lookup = { t: { class: 'code', est_seconds: 360 } };
  assert.equal(topicMinutes({ topics: [{ id: 'a', qualification: 'code', items: ['t'] }] }, lookup).a, 6);
});

test('a project left for later is still named by its unit', () => {
  const model = { id: 'c', unitOrder: ['u'], units: { u: { route: ['a'], project: true } }, info: { a: { status: 'ready' } } };
  const E = (projects) => ({ topics: { a: { practicedDay: 1, retained: {}, proof: {}, beats: new Set() } }, projects, sets: {} });
  assert.equal(putOff(model, E({ 'c/u': { later: true } }), 'c', 'u'), true);
  assert.equal(putOff(model, E({ 'c/u': { later: true, done: true } }), 'c', 'u'), false);
  assert.equal(putOff(model, E({}), 'c', 'u'), false);
});

test('a typed answer may list other accepted ways of saying it', () => {
  const item = { kind: 'predict_output', answer: { value: 'pip install -e .', tolerance: 0, accept: ['python -m pip install -e .'] } };
  assert.equal(gradeItem(item, 'pip install -e .').correct, true);
  assert.equal(gradeItem(item, 'python -m pip  install -e . ').correct, true);
  assert.equal(gradeItem(item, 'pip install .').correct, false);
});
