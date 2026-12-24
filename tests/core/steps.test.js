import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeOf, tagOf, hrefOf, hoursOf, hoursLabel } from '../../app/core/steps.js';

// A coursePath()-shaped value: two units, the first with two lessons, a try-it and its unit test.
const path = {
  levels: [{ name: 'Basics', units: [
    { id: 'u1', title: 'Meaning as vectors', topics: [], nodes: [
      { type: 'lesson', id: 't1', title: 'Keyword search', state: 'done', min: 8 },
      { type: 'activity', id: 'a1', kind: 'try-it', title: 'Cosine by hand', state: 'skipped', min: 15 },
      { type: 'lesson', id: 't2', title: 'Dot product', state: 'current', min: 36 },
      { type: 'test', id: 'test-u1', state: 'taken' },
    ] },
  ] }, { name: 'Core', units: [
    { id: 'u2', title: 'Retrieval', topics: [], nodes: [
      { type: 'lesson', id: 't3', title: 'Not written', state: 'todo', unwritten: true, min: 20 },
      { type: 'lesson', id: 't4', title: 'Ranking', state: 'todo', min: 25 },
    ] },
  ] }],
};
const formatOf = (id) => (id === 'a1' ? 'code' : null);

test('state shapes: done, current, review (taken unit test), skipped, new; never colour alone', () => {
  const [l1, a1, l2, t] = path.levels[0].units[0].nodes;
  assert.equal(shapeOf(l1), 'done');
  assert.equal(shapeOf(a1), 'skipped');
  assert.equal(shapeOf(l2), 'current');
  assert.equal(shapeOf(t), 'review');
  assert.equal(shapeOf(l2, { type: 'activity', id: 'a1' }), 'new', 'with a "here", only that step is current');
  assert.equal(shapeOf(a1, { type: 'activity', id: 'a1' }), 'current');
});

test('type tags in plain words, with the try-it format', () => {
  assert.equal(tagOf({ type: 'lesson' }), 'Lesson');
  assert.equal(tagOf({ type: 'test' }), 'Unit test');
  assert.equal(tagOf({ type: 'activity', kind: 'try-it', id: 'a1' }, formatOf), 'Try it · code');
  assert.equal(tagOf({ type: 'activity', kind: 'try-it', id: 'zz' }, formatOf), 'Try it');
});

test('hrefs: unwritten lessons and unit tests open nothing', () => {
  assert.equal(hrefOf({ type: 'lesson', id: 't3', unwritten: true, state: 'todo' }, 'c'), null);
  assert.equal(hrefOf({ type: 'lesson', id: 't1', state: 'done' }, 'c'), '#/c/c/t/t1');
  assert.equal(hrefOf({ type: 'test', id: 'x' }, 'c'), null);
  assert.equal(hrefOf({ type: 'activity', id: 'a1', state: 'off' }, 'c'), null);
});

test('hours, from the minutes of the lessons', () => {
  assert.equal(hoursOf(path.levels[0].units[0].nodes), 0.5);
  assert.equal(hoursOf([]), null);
  assert.equal(hoursLabel(0.5), '30 min');
  assert.equal(hoursLabel(2.5), '2.5 h');
  assert.equal(hoursLabel(3), '3 h');
});
