import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepBar, shapeOf, tagOf, hrefOf, rowFacts, hoursOf, hoursLabel, unitOfHere } from '../../app/core/steps.js';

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

test('the step bar: the current unit as dots, here marked, Previous and Next skip what cannot open and cross units', () => {
  const m = stepBar(path, 'c', { type: 'lesson', id: 't2' }, formatOf);
  assert.equal(m.unit.id, 'u1');
  assert.deepEqual(m.steps.map((s) => s.shape), ['done', 'skipped', 'current', 'review']);
  assert.equal(m.index, 2);
  assert.equal(m.prev.href, '#/c/c/a/a1');
  assert.equal(m.next.href, '#/c/c/t/t4', 'the unit test and the unwritten lesson are skipped');
  const first = stepBar(path, 'c', { type: 'lesson', id: 't1' }, formatOf);
  assert.equal(first.prev, null);
});

test('the Lab (not a node) sits after its unit: no dot is current, Previous is the unit’s last step, Next the next unit', () => {
  const m = stepBar(path, 'c', { type: 'lab', unit: 'u1' }, formatOf);
  assert.equal(m.index, -1);
  assert.equal(m.prev.href, '#/c/c/t/t2');
  assert.equal(m.next.href, '#/c/c/t/t4');
  assert.equal(unitOfHere(path, { type: 'lesson', id: 'nope' }), null);
  assert.equal(stepBar(path, 'c', { type: 'lesson', id: 'nope' }), null);
});

test('row facts and hours: XP only for code tasks here, hours from lesson minutes', () => {
  assert.deepEqual(rowFacts({ type: 'activity', kind: 'try-it', id: 'a1', min: 15 }, formatOf), { min: 15, xp: 75 });
  assert.deepEqual(rowFacts({ type: 'activity', kind: 'try-it', id: 'w', min: 15 }, formatOf), { min: 15, xp: null });
  assert.equal(hoursOf(path.levels[0].units[0].nodes), 0.5);
  assert.equal(hoursOf([]), null);
  assert.equal(hoursLabel(0.5), '30 min');
  assert.equal(hoursLabel(2.5), '2.5 h');
  assert.equal(hoursLabel(3), '3 h');
});
