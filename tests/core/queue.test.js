import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueModel, queueChart, fmtQ, queueParams, queueControls, queueVars, queueReadouts, queueOrigin } from '../../app/core/queue.js';

// sd-message-queues v2, screen 6: 300 orders a second for the 60-second sale, then 20 a second; 2 jobs a second per
// worker (0.5 s a job). The design's table of exact states (design/sd-message-queues.v2.md, "Widget").
const SALE = { profile: [{ until: 60, rate: 300 }], after: 20 };
const at = (w) => queueModel({ ...SALE, drain: 2 * w });
const readout = (w) => Object.fromEntries(queueReadouts(at(w), { peakWord: 'the sale' }).map((r) => [r.id, r.value]));

test('the queue model reproduces every row of the design table', () => {
  const TABLE = [
    // workers, drain, backlog at sale end, last sale order waits, no jobs waiting again
    [5, 10, '17,400 jobs', '1,740 s', 'never: grows by 10 a second'],
    [9, 18, '16,920 jobs', '940 s', 'never: grows by 2 a second'],
    [10, 20, '16,800 jobs', '840 s', 'never: stays at 16,800'],
    [11, 22, '16,680 jobs', '758.2 s', '8,340 s'],
    [20, 40, '15,600 jobs', '390 s', '780 s'],
    [74, 148, '9,120 jobs', '61.6 s', '71.3 s'],
    [75, 150, '9,000 jobs', '60 s', '69.2 s'],
    [76, 152, '8,880 jobs', '58.4 s', '67.3 s'],
    [100, 200, '6,000 jobs', '30 s', '33.3 s'],
    [150, 300, '0 jobs', 'no wait', 'never builds up'],
  ];
  for (const [w, drain, backlog, wait, clear] of TABLE) {
    assert.equal(at(w).drain, drain, `${w} workers`);
    assert.deepEqual([readout(w).backlog, readout(w).wait, readout(w).clear], [backlog, wait, clear], `${w} workers`);
  }
  // the largest value on the chart: 25,800 at 5 workers and t = 900
  assert.equal(at(5).backlogAt(900), 25800);
  // a fourth line appears only when the backlog grows for ever (under 10 workers)
  assert.ok(readout(9).grows != null && readout(5).grows != null);
  assert.equal(readout(10).grows, undefined);
  assert.equal(readout(11).grows, undefined);
});

test('when arrivals outpace the workers the backlog grows without bound; the curve and the waits follow it', () => {
  const m = at(9);
  assert.deepEqual(m.clear, { kind: 'grows', by: 2 });
  assert.ok(m.backlogAt(10_000) > m.backlogAt(1_000) && m.backlogAt(1_000) > m.backlogEnd);
  assert.equal(m.backlogAt(1_000), 16920 + 2 * 940);
  assert.ok(m.waitAt(5_000) > m.waitAt(1_000));
  assert.deepEqual(at(10).clear, { kind: 'stays', at: 16800 });
  assert.equal(at(10).backlogAt(5_000), 16800);
  // clears: the curve bends at the end of the sale and touches 0 at 60 + 780 s
  assert.deepEqual(at(20).curve(900), [[0, 0], [60, 15600], [840, 0], [900, 0]]);
  assert.equal(at(20).backlogAt(450), 7800);
  assert.equal(at(20).waitAt(60), 390);
  // a peak the workers keep up with never builds a backlog, even with a steady stream after it
  assert.deepEqual(at(160).clear, { kind: 'never-builds' });
  assert.deepEqual(at(160).curve(900), [[0, 0], [60, 0], [900, 0]]);
  // a queue that runs dry inside a later, quieter phase bends where it empties
  const two = queueModel({ profile: [{ until: 10, rate: 100 }, { until: 30, rate: 10 }], after: 0, drain: 50 });
  assert.deepEqual(two.curve(40), [[0, 0], [10, 500], [22.5, 0], [30, 0], [40, 0]]);
  assert.throws(() => queueModel({ ...SALE, drain: 0 }), /drain/);
  assert.throws(() => queueModel({ profile: [{ until: 60, rate: 1 }, { until: 30, rate: 1 }], drain: 1 }), /increase/);
});

test('fmtQ: thousands separated, at most one decimal, ".0" dropped', () => {
  assert.deepEqual([0, 60, 758.18, 8340, 25800, 71.25, 1234567.04, -3.5].map(fmtQ), ['0', '60', '758.2', '8,340', '25,800', '71.3', '1,234,567', '−3.5']);
});

test('params: controls are those with a range; vars are what tasks read; "never" is −1 and "never builds" 0', () => {
  const P = queueParams({ ...SALE, arrivals: 20, workers: { value: 20, min: 5, max: 160 }, job_s: 0.5 });
  assert.deepEqual(queueControls(P).map(([k]) => k), ['workers']);
  const v = (workers, extra = {}) => queueVars(P, { workers, job_s: 0.5, arrivals: 20, ...extra });
  assert.deepEqual(v(20), { workers: 20, job_s: 0.5, arrivals: 20, drain: 40, backlog_end: 15600, wait_last: 390, clears_after: 780, grows: 0, stays: 0, answered: 0 });
  assert.equal(v(9).clears_after, -1);
  assert.equal(v(9).grows, 1);
  assert.equal(v(10).stays, 1);
  assert.equal(v(150).clears_after, 0);
  assert.equal(v(75, { answered: 75 }).answered, 75);
  assert.throws(() => queueParams({ ...SALE, workers: { min: 1, max: 4 }, job_s: 1 }), /workers/);
});

test('item 11: one time origin: "peak_end", "start" or a number; none leaves the old clocks; anything else is refused', () => {
  const base = { ...SALE, arrivals: 20, workers: 20, job_s: 0.5 };
  assert.equal(queueParams(base).origin, null);
  assert.equal(queueOrigin(null, 60), null);
  assert.equal(queueOrigin('start', 60), 0);
  assert.equal(queueOrigin('peak_end', 60), 60);
  assert.equal(queueOrigin(25, 60), 25);
  assert.throws(() => queueParams({ ...base, origin: 'sale' }), /origin/);
  assert.throws(() => queueParams({ ...base, origin: '60' }), /origin/);
});

test('item 11: the "no jobs waiting" readout says what the chart marker says, from whichever origin the author chose', () => {
  const m = at(20); // the last sale order waits 390 s; no jobs wait again 780 s after the sale ends, at t = 840 s
  const clear = (origin) => queueReadouts(m, { peakWord: 'the sale', origin }).find((r) => r.id === 'clear');
  assert.deepEqual([clear(null).label, clear(null).value], ['No jobs waiting again (after the sale)', '780 s']);
  assert.equal(clear(60).value, '780 s');
  assert.equal(m.peakEnd + m.waitLast - 60, 390, 'the last job starts 390 s after the sale ends, the same as its wait');
  assert.deepEqual([clear(0).label, clear(0).value], ['No jobs waiting again (time on the chart)', '840 s']);
  assert.equal(clear(25).value, '815 s');
  const never = queueReadouts(at(9), { peakWord: 'the sale', origin: 0 }).find((r) => r.id === 'clear');
  assert.equal(never.value, 'never: grows by 2 a second');
});

test('the chart: its scale stays while he moves a handle, and each mark says its time', () => {
  const params = { profile: [{ until: 60, rate: 300 }], arrivals: 20, workers: { value: 20, min: 5, max: 160 }, job_s: 0.5, horizon: 900, y_max: 30000, peak_word: 'the sale', last_label: 'last sale order starts' };
  const P = queueParams(params);
  const at = (workers, box) => queueChart(P, params, { workers, job_s: 0.5, arrivals: 20 }, box);
  const a = at(20), b = at(75);
  assert.deepEqual(a.yTicks, b.yTicks);
  assert.equal(a.moved, false);
  assert.equal(b.moved, true);
  assert.deepEqual(a.marks.map((m) => m.text), ['the sale ends', 'last sale order starts · t = 450 s', 'no jobs waiting · t = 840 s']);
  assert.equal(a.reads.find((r) => r.id === 'backlog').value, '15,600 jobs');
  assert.match(at(9).marks.at(-1).text, /^never empties: keeps growing/);
  assert.match(at(12).marks.at(-1).text, /→$/, 'a time past the right edge points there');
  assert.ok(at(20, { w: 500, h: 200 }).yTicks.every((t) => t.y >= 0 && t.y <= 200));
});
