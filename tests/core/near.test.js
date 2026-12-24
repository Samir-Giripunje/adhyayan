// The map of near-cells: which squares are asked, what is found and missed, the split, the params the gate refuses and
// the tasks it finds reachable. The scan by hand below is what nearState must agree with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearParams, nearState, nearVars, nearReach, nearWords, cellOf, leafAt, clampDot, distText, sideText } from '../../app/core/near.js';
import { checkVisual, visualStates, GENERIC_KINDS } from '../../app/core/vstate.js';
import { visualChecks } from '../../app/core/stock.js';
import { readFileSync } from 'node:fs';

const SCENE = JSON.parse(readFileSync(new URL('../fixtures/near-cells/scene.json', import.meta.url), 'utf8'));

const PARAMS = { places: SCENE.places, start: [3, 3.8], controls: ['around', 'size', 'split'] };
const P = nearParams(PARAMS);
const at = (dot, more = {}) => ({ at: dot, around: false, split: false, size: 1, ...more });
const read = (s) => nearVars(P, s);

// By hand: square sizes are whole fractions of the map, a line belongs to the square above or to the right of it.
function scan(dot, around, size) {
  const col = (v) => Math.min(Math.floor(v / size), 8 / size - 1);
  const k = around ? Math.ceil(1 / size) : 0;
  const asked = (p) => Math.abs(col(p[0]) - col(dot[0])) <= k && Math.abs(col(p[1]) - col(dot[1])) <= k;
  const near = P.places.filter((p) => Math.hypot(p[0] - dot[0], p[1] - dot[1]) <= 1);
  return { cells_asked: (2 * k + 1) ** 2, looked: P.places.filter(asked).length, near: near.length, found: near.filter(asked).length };
}

test('what is asked, looked at and found agrees with a scan by hand, at every size, on and off the edges', () => {
  for (const dot of [[3, 3.8], [2, 4.55], [0.02, 0.02], [7.98, 7.98], [4, 4], [6.5, 6.8]]) {
    for (const size of P.sizes) for (const around of [false, true]) {
      const got = read(at(dot, { size, around }));
      const want = scan(dot, around, size);
      for (const k of Object.keys(want)) assert.equal(got[k], want[k], `${k} at ${dot}, size ${size}, around ${around}`);
      assert.equal(got.missed, got.near - got.found);
      if (around) assert.equal(got.missed, 0, 'the squares around reach as far as the circle');
    }
  }
});

test('the lesson’s case: the nearest place is just over the line, and the squares around find it', () => {
  const own = nearState(P, at([3, 3.8]));
  assert.equal(distText(own.nearest.d), '32 m');
  assert.equal(own.nearest.asked, false);
  assert.equal(distText(own.given.d), '420 m');
  assert.equal(read(at([3, 3.8])).nearest_lost, 1);
  assert.equal(read(at([3, 3.8], { around: true })).nearest_lost, 0);
  assert.deepEqual(cellOf(P, 1, [3, 3.8]), [3, 3], 'on a line: the square to the right');
  assert.equal(own.states.filter((s) => s === 'given').length, own.found);
  assert.equal(own.states.filter((s) => s === 'missed').length, own.near - own.found);
  assert.equal(own.rects.length, 1);
});

test('the squares around: the count is the whole block, the shading only what is on the map', () => {
  const corner = nearState(P, at([0.02, 0.02], { around: true }));
  assert.equal(corner.cells, 9);
  assert.equal(corner.rects.length, 4);
  assert.equal(nearState(P, at([3, 3.8], { around: true, size: 0.25 })).cells, 81);
  assert.equal(nearState(P, at([3, 3.8], { around: true, size: 4 })).cells, 9);
});

test('the split: leaves cover the map, hold at most twelve unless they are 250 m, and the circle picks them', () => {
  const area = P.leaves.reduce((a, l) => a + (l.x1 - l.x0) * (l.y1 - l.y0), 0);
  assert.equal(area, 64);
  assert.equal(P.leaves.reduce((a, l) => a + l.n, 0), P.places.length);
  for (const l of P.leaves) {
    assert.ok(l.x1 - l.x0 >= 0.25);
    assert.ok(l.n <= 12 || l.x1 - l.x0 === 0.25, `${l.n} places in a ${l.x1 - l.x0} km leaf`);
  }
  for (const dot of [[3, 3.8], [6.5, 6.8], [8, 8]]) {
    const st = nearState(P, at(dot, { split: true }));
    assert.equal(st.cells, 1);
    assert.equal(st.own, leafAt(P, dot).x1 - leafAt(P, dot).x0);
    const all = nearState(P, at(dot, { split: true, around: true }));
    assert.equal(all.found, all.near, 'every leaf the circle touches');
  }
});

test('the dot stays on the map', () => {
  assert.deepEqual(clampDot(P, [-3, 12]), [0.02, 7.98]);
  assert.deepEqual(clampDot(P, [2.1000000001, 4.6]), [2.1, 4.6]);
  assert.equal(sideText(0.25), '250 m');
  assert.equal(distText(1.234), '1.23 km');
});

const task = (...c) => ({ id: 't', prompt: 'p', when: { all: c.map(([v, op, value]) => ({ var: v, op, value })) } });
const block = (params, ...tasks) => ({ type: 'visual', id: 'v', widget: 'near-cells', params: { ...PARAMS, ...params }, tasks });

test('the gate: the four tasks of the lesson are false at the start and can be done', () => {
  assert.ok(GENERIC_KINDS.includes('near-cells'));
  for (const b of [
    block({ start: [2.45, 4.55], controls: [] }, task(['nearest_lost', '==', 1])),
    block({ controls: ['around'] }, task(['around', '==', 1], ['missed', '==', 0])),
    block({ controls: ['size'], around: true }, task(['sizes_tried', '>=', 5])),
    block({ controls: ['around', 'split'], around: true }, task(['split', '==', 1], ['own_side', '>=', 2])),
  ]) assert.deepEqual(checkVisual(b), [], b.tasks[0].when.all[0].var);
});

test('the gate refuses in plain words', () => {
  const says = (params, ...tasks) => checkVisual(block(params, ...tasks)).join(' · ');
  const t = task(['around', '==', 1]);
  assert.match(says({ places: [[1, 9]] }, t), /place 1 \(\[1,9\]\) is not on the 8 × 8 km map/);
  assert.match(says({ places: Array.from({ length: 601 }, () => [1, 1]) }, t), /601 places \(at most 600\)/);
  assert.match(says({ size: 3 }, t), /size 3 is not one of sizes/);
  assert.match(says({ controls: ['zoom'] }, t), /"zoom" is not a control of this map/);
  assert.match(says({ start: [9, 1] }, t), /start \[9,1\] is not on the/);
  assert.match(says({}), /no tasks/);
  assert.match(says({}, task(['moved', '==', 0])), /true at the initial params/);
  assert.match(says({ controls: [] }, t), /not reachable by any input/);
  assert.match(says({ controls: ['around'] }, task(['sizes_tried', '>=', 2])), /not reachable/);
  assert.match(says({ around: 'yes' }, t), /around must be true or false/);
});

test('validate sees a map wherever a lesson shows it', () => {
  const rows = visualChecks({ screens: [{ id: 's', title: 'T', blocks: [block({ size: 3 }, task(['around', '==', 1]))] }] });
  const tool = rows.find((r) => r.id === 'tool' || r.name === 'tool');
  assert.ok(tool, JSON.stringify(rows));
  assert.match(JSON.stringify(tool), /size 3 is not one of sizes/);
});

test('reachable states include the untouched one, and the words say what the learner sees', () => {
  assert.equal(visualStates('near-cells', PARAMS).initial.moved, 0);
  assert.ok(nearReach(P).some((v) => v.moved === 0));
  assert.match(nearWords(PARAMS), /400 places.*nearest of all is 32 m away and missed/);
  assert.equal(nearWords({}), '');
});
