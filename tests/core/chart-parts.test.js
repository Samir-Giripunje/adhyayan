// What a chart has beside lines and bars (app/core/chart-parts.js): a number on every bar, limits, stacked parts, a log
// scale, bars lying down, before and after, a bar that waits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutChart, chartIssues, chartWords, chartZoom, waiting, spread } from '../../app/core/chart-parts.js';
import { diagramIssues } from '../../app/core/diagram.js';

const bar = (series, more = {}) => ({ type: 'bar', x: { label: 'k', categories: ['a', 'b'] }, y: { label: 'n', unit: 'req' }, series, ...more });
const block = (spec, more = {}) => ({ type: 'diagram', id: 'dg-t', kind: 'chart', title: 'A chart', alt: 'A chart of two values, said here.', spec, ...more });
const texts = (L) => L.values.map((v) => v.text);
const apart = (L) => L.values.forEach((a, i) => L.values.slice(i + 1).forEach((b) => {
  const p = a.box, q = b.box;
  assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h), `${a.text} on ${b.text}`);
}));

test('every bar carries its value; a limit is a dashed line with its name, and the axis holds it', () => {
  const L = layoutChart(bar([{ label: 's', values: [90, 100.3] }], { y: { label: 'share', unit: '%' }, markers: [{ y: 200, label: 'a limit' }] }), { width: 640 });
  assert.deepEqual(texts(L), ['90%', '100.3%']);
  assert.equal(L.marks.length, 1);
  assert.equal(L.marks[0].label.lines.join(' '), 'a limit');
  assert.ok(L.marks[0].line.y1 >= L.plot.y && L.marks[0].line.y1 < L.series[0].bars[0].y);
  apart(L);
});

test('before is pale and beside its partner: today\'s number on today\'s bar, "was" on the pale one', () => {
  const spec = bar([{ label: 'Before', values: [0.6, 2.4], before: true }, { label: 'After', values: [0.6, 0.05] }]);
  const L = layoutChart(spec, { width: 640 });
  const [was, now] = L.series.map((s) => s.bars);
  assert.ok(was[1].x + was[1].w <= now[1].x, 'side by side, never one over the other');
  const over = (t) => L.values.find((v) => v.text === t).x;
  assert.ok(Math.abs(over('was 2.4') - (was[1].x + was[1].w / 2)) < 16);
  assert.ok(Math.abs(over('0.05') - (now[1].x + now[1].w / 2)) < 16);
  assert.ok(!texts(L).includes('was 0.6'), 'nothing changed, nothing said');
  apart(L);
});

test('stacked parts add up to the bar, what is left of the total stays open, thin parts keep their numbers apart', () => {
  const spec = bar([{ label: 'x', values: [4, 1] }, { label: 'y', values: [2, 1] }, { label: 'z', values: [43, 30] }], { stacked: true, total: 100, rest: 'left' });
  const L = layoutChart(spec, { width: 640 });
  assert.equal(L.rests.length, 2);
  assert.ok(texts(L).includes('of 100') && texts(L).includes('51') && texts(L).includes('2'));
  apart(L);
  apart(layoutChart({ ...spec, lying: true }, { width: 640 }));
});

test('a log scale says each time in the unit that suits it; bars may lie down', () => {
  const spec = { type: 'bar', lying: true, scale: 'log', x: { label: 'what', categories: ['mem', 'trip', 'disk'] }, y: { label: 'time', unit: 'ns', min: 10, max: 1e9 }, series: [{ label: 't', values: [100, 500000, 150000000] }] };
  const L = layoutChart(spec, { width: 640 });
  assert.deepEqual(texts(L), ['100 ns', '0.5 ms', '150 ms']);
  const w = L.series[0].bars.map((b) => b.w);
  assert.ok(w[0] < w[1] && w[1] < w[2] && w[2] < w[0] * 20);
  assert.equal(L.yTitle, 'what');
});

test('a waiting bar is a short empty place with "?" until answered, and is not told in words', () => {
  const spec = bar([{ label: 's', values: [82, 75] }], { annotations: [{ series: 0, x: 1, opens: 'answered' }] });
  const shut = layoutChart(spec, { width: 640, awake: false });
  assert.equal(shut.series[0].bars[1].asleep, true);
  assert.deepEqual(shut.annotations[0].label.lines, ['?']);
  assert.ok(!texts(shut).includes('75'));
  assert.deepEqual(layoutChart(spec, { width: 640 }).annotations[0].label.lines, ['75']);
  assert.deepEqual(waiting(spec), [{ series: 0, x: 1 }]);
  assert.match(chartWords(spec, true).join(' '), /after your answer/);
  assert.doesNotMatch(chartWords(spec, true).join(' '), /75/);
});

test('a note written at the top of a bar stands for its number', () => {
  const L = layoutChart(bar([{ label: 's', values: [90, 99] }], { annotations: [{ x: 0, y: 90, label: 'the bad one: 90' }] }), { width: 640 });
  assert.deepEqual(texts(L), ['99']);
  assert.equal(L.annotations[0].bar, true);
});

test('validate says in a sentence what is wrong', () => {
  const says = (spec, re) => assert.match(chartIssues(spec).join(' | '), re);
  const one = [{ label: 's', values: [1, 2] }];
  says(bar(one, { markers: [{ label: 'm' }] }), /one of y \(a level\) or x/);
  says(bar(one, { markers: [{ x: 1, label: 'm' }] }), /x is only for a line chart/);
  says(bar(one, { total: 5 }), /set stacked: true/);
  says(bar(one, { stacked: true, total: 0.5 }), /less than the parts/);
  says(bar([{ label: 's', values: [0, 2] }], { scale: 'log' }), /above 0/);
  says(bar([{ label: 's', values: [1, 2], before: true }]), /every series is before/);
  says({ ...bar(one), type: 'line', lying: true }, /only for a bar chart/);
  const many = { type: 'bar', x: { label: 'k', categories: Array.from({ length: 12 }, (_, i) => `c${i}`) }, y: { label: 'n', unit: 'q' }, series: [0, 1, 2, 3].map((k) => ({ label: `s${k}`, values: Array(12).fill(123456) })) };
  assert.match(diagramIssues(block(many)).join(' | '), /set lying: true, or show fewer bars/);
});

test('few bars are drawn larger; names at the side are spread apart', () => {
  assert.equal(chartZoom(bar([{ label: 's', values: [1, 2] }])), 1.3);
  assert.equal(chartZoom({ type: 'line' }), 1);
  assert.deepEqual(spread([{ y: 50, h: 16 }, { y: 52, h: 32 }], 0, 200), [39, 63]);
});
