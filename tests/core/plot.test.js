// The graph with sliders, and what a screen with something to try puts on the right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plotModel, amount } from '../../app/core/plot.js';
import { deskOf } from '../../app/core/stops.js';
import { move } from '../../app/core/move.js';

const params = { x: { label: 'Minutes', min: 1, max: 10 }, y: { min: 0, max: 100 }, sliders: [{ name: 'k', min: 1, max: 4, step: 1, value: 2 }],
  curves: [{ label: 'A', expr: 'k * x' }, { label: 'B', expr: '50' }, { label: 'broken', expr: 'nope(' }], points: [{ curve: 'A', x: 10, label: 'ten' }] };

test('a graph: worth at a point, which curves a slider moved, a broken curve is left out', () => {
  const m = plotModel(params, { k: 4 }, { w: 600, h: 300 });
  assert.equal(m.curves[0].f(5), 20);
  assert.deepEqual(m.curves.map((c) => c.moved), [true, false, false]);
  assert.equal(m.curves[2].d, '');
  assert.equal(m.yOf(NaN), null);
  assert.equal(m.xAt(m.xOf(5)), 5);
  assert.equal(m.xAt(-999), 1);
  assert.equal(m.points[0].label, 'ten');
  assert.deepEqual([552.4, 2249, 0.42, NaN].map(amount), ['552', '2,249', '0.42', '–']);
});

test('a tool stands on the desk, and is the next move until it has been tried', () => {
  assert.deepEqual(deskOf({ blocks: [{ type: 'visual', id: 'v', widget: 'plot' }] }).map((x) => [x.id, x.kind]), [['v', 'tool']]);
  assert.equal(move([], { tries: true, question: 'open' }), 'try');
  assert.equal(move([], { tries: false, question: 'open' }), 'guess');
  assert.equal(move([], { tries: false }), 'next');
});
