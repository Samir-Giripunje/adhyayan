// The chart of a run (app/core/run-chart.js): what is taken and what is refused, the thinning, the run before; what
// stock-check says of a cell's chart; and that the author's lines do nothing in a terminal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readChart, thin, drawn, remember, lastChart, drawsCharts, RUN_LIMITS } from '../../app/core/run-chart.js';
import { layoutChart } from '../../app/core/diagram-layout.js';
import { lessonCellJobs, judge, runPython } from '../../tools/stock-check.mjs';
import { tmp } from '../tmp.js';

const CHART = { type: 'line', title: 'Free seats', alt: 'Free seats fall to none.', x: { label: 'after 10:00', unit: 'min' }, y: { label: 'still free', unit: 'seats' }, series: [{ label: 'free', points: [[0, 100], [1, 40], [2, 0]] }] };
const read = (c) => readChart(JSON.stringify(c));
// the lines AUTHORING.md gives an author, as they stand there
const HOOK = 'import sys\n\ndef chart(spec):   # the run\'s chart, inside Adhyayan; in a terminal this does nothing\n    show = getattr(sys, "adhy_chart", None)\n    if show:\n        show(spec)\n';

test('a good chart is read; a bad one gives one plain sentence', () => {
  assert.deepEqual(read(CHART).chart, CHART);
  const problem = (patch) => read({ ...CHART, ...patch }).problem;
  assert.match(problem({ alt: '' }), /^alt is one or two sentences/);
  assert.match(problem({ type: 'pie' }), /type is/);
  assert.match(problem({ y: { label: 'still free' } }), /no unit/);
  assert.match(problem({ colour: 'red' }), /unknown key "colour"/);
  assert.match(problem({ series: [{ label: 'free', points: Array.from({ length: RUN_LIMITS.points + 1 }, (_, i) => [i, i]) }] }), /series 1 has 2,001 points \(at most 2,000\)/);
  assert.match(problem({ series: [{ label: 'free', values: [1, null] }] }), /not a number/);
  assert.match(problem({ series: [] }), /1 to 4/);
  assert.match(problem({ annotations: [{ x: 9 }] }), /annotation 1 has no data point/);
  assert.match(readChart('!Out of range float values are not JSON compliant').problem, /could not be read: Out of range/);
  assert.match(readChart(' '.repeat(RUN_LIMITS.chars + 1)).problem, /characters/);
  assert.match(readChart('{').problem, /could not be read/);
  assert.equal(readChart('[1]').problem, 'the chart is a dict');
});

test('a long line is thinned, and a drop of one point stays where it was', () => {
  const points = Array.from({ length: 2000 }, (_, i) => [i, i === 1234 ? 0 : 300]);
  const out = thin(points);
  assert.ok(out.length <= RUN_LIMITS.drawn * 4 && out.length < 500, String(out.length));
  assert.deepEqual(out.filter((p) => p[1] === 0), [[1234, 0]]);
  assert.deepEqual([out[0], out.at(-1)], [[0, 300], [1999, 300]]);
  const marked = drawn({ ...CHART, series: [{ label: 'free', points }], annotations: [{ x: 1500, label: 'here' }] });
  assert.deepEqual(marked.annotations, [{ x: 1500, y: 300, label: 'here: 300 seats' }]);
});

test('the run before is kept while the axes are the same, and both are read on one scale', () => {
  const [a, b, c] = [{}, {}, {}];
  const more = { ...CHART, series: [{ label: 'free', points: [[0, 100], [5, 500]] }] };
  assert.equal(remember('k', a, CHART).before, null);
  assert.equal(remember('k', a, CHART).before, null, 'the same run read again');
  assert.equal(remember('k', b, more).before, CHART);
  const other = { ...CHART, y: { label: 'sold', unit: 'seats' } };
  assert.equal(remember('k', c, other).before, null);
  assert.equal(lastChart('k'), other);
  const L = layoutChart(CHART, { width: 600, height: 188, ghost: more.series });
  assert.equal(L.height, 188);
  assert.equal(L.ghosts.length, 1);
  assert.equal(L.yTicks.at(-1).label, '600', 'the scale holds the run before too');
  assert.equal(drawsCharts({ given: [{ name: 'sale.py', code: HOOK }] }), true);
  assert.equal(drawsCharts({ given: [{ name: 'sale.py', code: 'x = 1' }] }), false);
});

test('stock-check takes a good chart and says what is wrong with a bad one', () => {
  const cell = (body) => ({ type: 'code_cell', id: 'cc-draw', lang: 'python', code: 'import sale\nsale.run()\nprint("ok")\n', readonly: true, given: [{ name: 'sale.py', code: `${HOOK}\ndef run():\n${body}\n`, note_md: 'The sale.' }] });
  const failures = (body) => {
    const jobs = lessonCellJobs({ flow: [{ id: 's-0', kind: 'try', block: cell(body) }] });
    const results = runPython(jobs);
    return jobs.map((j) => judge(j, results[j.id], results)).filter(Boolean);
  };
  const py = (c) => `    chart(${JSON.stringify(c)})`;
  assert.deepEqual(failures(py(CHART)), []);
  assert.deepEqual(failures(py({ ...CHART, alt: '' })), ['cell-run:cc-draw: the chart the program hands over: alt is one or two sentences that say what the chart shows (at most 400 characters)']);
  assert.match(failures('    chart({"type": "line", "y": float("nan")})')[0], /could not be read: Out of range float/);
});

test('in a terminal of the learner’s own the same file prints what it prints and nothing else', () => {
  const dir = tmp('adhy-chart-');
  writeFileSync(join(dir, 'sale.py'), `${HOOK}\ndef run():\n    print("sold")\n    chart(${JSON.stringify(CHART)})\n`);
  const r = spawnSync('python3', ['-B', '-c', 'import sale; sale.run()'], { cwd: dir, encoding: 'utf8' });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, 'sold\n', '']);
});
