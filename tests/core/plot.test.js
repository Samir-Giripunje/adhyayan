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
  assert.match(m.points[0].label, /^ten: \d/);
  assert.deepEqual([552.4, 2249, 0.42, NaN].map(amount), ['552', '2,249', '0.42', '–']);
});

test('the name of a point stands where no curve runs through it', () => {
  const p = { ...params, sliders: [{ name: 'k', min: 1, max: 10, step: 1, value: 5 }], points: [{ curve: 'A', x: 1, label: 'one minute' }, { curve: 'A', x: 10, label: 'ten minutes' }] };
  for (const k of [1, 2, 3, 4, 5, 6, 8, 10]) for (const h of [220, 300, 420]) {
    const m = plotModel(p, { k }, { w: 600, h });
    for (const q of m.points) {
      const wide = q.label.length * 7.5, x0 = q.anchor === 'end' ? q.tx - wide : q.tx;
      for (const c of m.curves) for (let x = x0; x <= x0 + wide; x += 5) {
        const v = p.x.min + ((x - m.l) / (m.r - m.l)) * (p.x.max - p.x.min);
        if (v < p.x.min || v > p.x.max || !Number.isFinite(c.f(v))) continue;
        const y = m.yOf(c.f(v));
        assert.ok(y < q.ty - 11 || y > q.ty + 3, `k ${k}, height ${h}: ${c.label} runs through "${q.label}"`);
      }
    }
  }
});

test('a tool stands on the desk, and is the next move until it has been tried', () => {
  assert.deepEqual(deskOf({ blocks: [{ type: 'visual', id: 'v', widget: 'plot' }] }).map((x) => [x.id, x.kind]), [['v', 'tool']]);
  assert.equal(move([], { tries: true, question: 'open' }), 'try');
  assert.equal(move([], { tries: false, question: 'open' }), 'guess');
  assert.equal(move([], { tries: false }), 'next');
});
