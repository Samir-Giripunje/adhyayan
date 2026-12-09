import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { visualStates, checkVisual, GENERIC_KINDS, BESPOKE, plotPointIssues, plotLabelled } from '../../app/core/vstate.js';
import { at, readJson, code } from '../../tools/node.mjs';

const samples = readJson(code('framework', 'visual-samples.json'));

test('G6 in Node: every committed generic sample has tasks false at the start and reachable', () => {
  const blocks = Object.entries(samples.samples).map(([widget, b]) => ({ widget, params: b.params, tasks: [{ id: 't1', ...b.task }] })).filter((b) => GENERIC_KINDS.includes(b.widget));
  assert.equal(new Set(blocks.map((b) => b.widget)).size, GENERIC_KINDS.length);
  for (const b of blocks) assert.deepEqual(checkVisual(b), [], b.widget);
});

test('G6 catches a task true at the start and an unreachable one; unknown widgets fail with the fallback hint', () => {
  const flow = { id: 'v-x', widget: 'flow', params: { steps: [{ label: 'a' }, { label: 'b' }] }, tasks: [
    { id: 't1', when: { all: [{ var: 'step', op: '<', value: 5 }] } },
    { id: 't2', when: { all: [{ var: 'step', op: '==', value: 4 }] } },
    { id: 't3', when: { all: [{ var: 'step', op: '==', value: 1 }] } },
  ] };
  const issues = checkVisual(flow);
  assert.equal(issues.length, 2);
  assert.match(issues[0], /t1: true at the initial params/);
  assert.match(issues[1], /t2: not reachable/);
  assert.match(checkVisual({ widget: 'pipeline', tasks: [] }, { fallback: { pipeline: 'flow' } })[0], /use "flow"/);
  assert.deepEqual(checkVisual({ widget: 'cosine-dial', tasks: [{ id: 't1' }] }), [], 'registered bespoke widgets are checked by the browser smoke test');
});

test('calc reachability searches the inputs within their bounds', () => {
  const calc = { widget: 'calc', params: { inputs: [{ name: 'rps', value: 10, min: 1, max: 1000, step: 1 }], outputs: [{ name: 'per_day', expr: 'rps * 86400' }] }, tasks: [{ id: 't1', when: { all: [{ var: 'per_day', op: '>=', value: 8.64e7 }] } }] };
  assert.deepEqual(checkVisual(calc), []);
  const st = visualStates('calc', calc.params);
  assert.equal(st.initial.per_day, 864000);
  assert.ok(st.reachable.length > 10);
});

test('BESPOKE names exactly the bespoke widgets registered in app/widgets.js', () => {
  const src = readFileSync(code('app', 'widgets.js'), 'utf8');
  const block = src.slice(src.indexOf('export const WIDGETS = {'));
  const keys = [...block.matchAll(/^\s+'?([a-z][a-z-]*)'?: \{ Component/gm)].map((m) => m[1]);
  assert.deepEqual(keys.sort(), [...BESPOKE].sort());
});

test('item 2: a slider plot labels named points with their value at the current sliders', () => {
  const params = { x: { label: 'nprobe', min: 1, max: 64 }, y: { min: 0, max: 1 }, sliders: [{ name: 'k', min: 0.02, max: 0.3, step: 0.02, value: 0.06 }],
    curves: [{ label: 'recall', expr: '1 - exp(-k * x)' }, { label: 'cost', expr: 'x / 64' }],
    points: [{ curve: 'recall', x: 'end', label: 'at 64 probes' }, { curve: 1, x: 32 }, { curve: 'recall', x: 'start' }] };
  assert.deepEqual(plotPointIssues(params), []);
  const at = (k) => plotLabelled(params, { k }, (v) => v.toFixed(2));
  assert.deepEqual(at(0.06).map((p) => p.label), ['at 64 probes: 0.98', '0.50', '0.06']);
  assert.deepEqual(at(0.02).map((p) => p.label), ['at 64 probes: 0.72', '0.50', '0.02'], 'the label follows the slider');
  assert.deepEqual(at(0.06).map((p) => [p.k, p.x]), [[0, 64], [1, 32], [0, 1]]);
  const bad = (points) => plotPointIssues({ ...params, points });
  assert.match(bad([{ curve: 'nope', x: 'end' }])[0], /names curve "nope"/);
  assert.match(bad([{ curve: 0, x: 100 }])[0], /x must be "start", "end" or a number from 1 to 64/);
  assert.match(bad(Array.from({ length: 7 }, () => ({ curve: 0, x: 'end' })))[0], /7 labelled points \(at most 6\)/);
  assert.match(bad([{ curve: 0, x: 'end', label: 'one two three four five six seven' }])[0], /label is over 6 words/);
  assert.deepEqual(plotLabelled({ ...params, points: [{ curve: 'nope', x: 'end' }] }, { k: 0.06 }), [], 'a bad point is never drawn');
  // the gate sees it too
  const block = { id: 'v-x', widget: 'plot', params, tasks: [{ id: 't1', when: { all: [{ var: 'k', op: '>', value: 0.1 }] } }] };
  assert.deepEqual(checkVisual(block), []);
  assert.match(checkVisual({ ...block, params: { ...params, points: [{ curve: 'nope', x: 'end' }] } })[0], /params do not evaluate \(point 1 names curve "nope"/);
});
