// A course that uses what only 0.7.0 reads asks for 0.7.0, so an older app says it needs a newer one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { needs070App, NEEDS_APP } from '../../bridge/pack.mjs';
import { CONTENT, repoPath } from '../content.mjs';

const screen = (...blocks) => ({ screens: [{ id: 's-a', blocks }] });
const chart = (spec) => ({ type: 'diagram', kind: 'chart', spec: { type: 'bar', series: [{ label: 'a', values: [1] }], ...spec } });
const NEW = {
  'a sheet of paper': screen({ type: 'paper', form: 'card', lines: [] }),
  'lines lit on a later screen': { screens: [{ id: 's-b', beside: 's-a', lit: ['f1'] }] },
  rows: screen({ type: 'visual', widget: 'rows', params: {} }),
  lanes: screen({ type: 'visual', widget: 'lanes', params: {} }),
  'places numbered from 1': screen({ type: 'visual', widget: 'rows', params: { lie: true, first: 1 } }),
  'a block that waits': screen({ type: 'compare', opens: 'answered' }),
  'a signature that waits': screen({ type: 'x', sign_opens: 'answered' }),
  'a control that waits': screen({ type: 'visual', widget: 'near-cells', params: { controls: [{ id: 'split', opens: 'answered' }] } }),
  'a rule that waits': screen({ type: 'visual', widget: 'shard-boxes', params: { rules: [{ id: 'hash', opens: 'answered' }] } }),
  'a marked bar that waits': screen(chart({ annotations: [{ opens: 'answered' }] })),
  'a whole step along a plot': screen({ type: 'visual', widget: 'plot', params: { x: { min: 1, max: 9, step: 1 } } }),
  ...Object.fromEntries(['markers', 'stacked', 'total', 'rest', 'scale', 'lying'].map((k) => [`a chart with ${k}`, screen(chart({ [k]: k === 'markers' ? [{ y: 1, label: 'x' }] : true }))])),
  'a bar as it was before': screen(chart({ series: [{ label: 'a', values: [1], before: true }] })),
  'a line of more than 24 points': screen(chart({ series: [{ label: 'a', values: Array.from({ length: 25 }, (_, i) => i) }] })),
};

test('each new field asks for 0.7.0', () => {
  assert.equal(NEEDS_APP.tools, '0.7.0');
  for (const [what, topic] of Object.entries(NEW)) assert.equal(needs070App('topic', topic), true, what);
  assert.equal(needs070App('items', [{ id: 'a', diagram: chart({ lying: true }) }]), true, 'in a question too');
});

test('a lesson without them does not: what 0.5.0 and 0.6.0 read stays theirs', () => {
  const python = { screens: [{ id: 's-a', beside: 's-b', blocks: [{ type: 'code_cell', code: 'x = 1', check: { errors: [] } }, { type: 'compare' }, { type: 'visual', widget: 'plot', params: { x: { min: 0, max: 9 }, markers: [{ x: 1, label: 'here' }] } }, chart({ annotations: [{ series: 'a', x: 'end' }] })] }] };
  assert.equal(needs070App('topic', python), false);
  assert.equal(needs070App('unit', { capstone: { prompt_md: 'rows and lanes, opens' } }), false);
});

test('no lesson of the test content asks for 0.7.0', () => {
  const dir = repoPath('atlas/topics');
  for (const t of readdirSync(dir)) {
    const f = `${dir}/${t}/topic.json`;
    if (existsSync(f)) assert.equal(needs070App('topic', JSON.parse(readFileSync(f, 'utf8'))), false, t);
  }
  assert.ok(CONTENT);
});
