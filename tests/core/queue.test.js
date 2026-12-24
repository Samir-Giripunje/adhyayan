import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueModel, queueChart, fmtQ, queueParams, queueControls, queueVars, queueReadouts, queueOrigin, queueAt, queueCrew, queueSays, queueWords, fmtFine, sayRate } from '../../app/core/queue.js';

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

// A bounded queue and a capped next step, against sums done by hand.
const vars = (params, at = {}) => { const P = queueParams(params); return queueVars(P, { workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value, ...at }); };

test('a limit: one request every 5 s for ten minutes, two workers at 30 s a job', () => {
  // by hand: 0.2 arrive and 2/30 start each second, so 0.1333 a second join the line: 80 after 600 s. It reaches 40 at
  // 300 s, so the other 300 s turn 40 away. The last one let in has 40 ahead: 40 ÷ (1/15) = 600 s.
  const params = { profile: [{ until: 600, rate: 0.2 }], arrivals: 0, workers: 2, job_s: 30, horizon: 2400, limit: { value: 120, min: 20, max: 120, step: 20 } };
  const at40 = vars(params, { limit: 40 });
  assert.deepEqual([at40.backlog_end, at40.wait_last, at40.refused, at40.limit], [40, 600, 40, 40]);
  const at120 = vars(params);
  assert.deepEqual([at120.backlog_end, at120.wait_last, at120.refused], [80, 1200, 0]);
  const m = queueAt(queueParams(params), { workers: 2, job_s: 30, arrivals: 0, limit: 40 });
  assert.deepEqual(m.full, [{ from: 300, to: 600, by: m.full[0].by }]);
  assert.equal(m.backlogAt(450), 40);
  const reads = Object.fromEntries(queueReadouts(m, { peakWord: 'the ten minutes', horizon: 2400 }).map((r) => [r.id, r]));
  assert.equal(reads.wait.label, 'Wait of the last job let in during the ten minutes');
  assert.deepEqual([reads.refused.value, reads.refused.warn], ['40 jobs', true]);
});

test('a cap: release night, the next step takes 30 a second', () => {
  // by hand: 300 − 30 = 270 a second join for 60 s: 16,200. The last waits 16,200 ÷ 30 = 540 s. Then 30 − 8 = 22 a
  // second leave: 736.36 s. 30 workers at 0.5 s could start 60, so 30 a second are held back and half of them wait.
  const params = { profile: [{ until: 60, rate: 300 }], arrivals: 8, workers: { value: 15, min: 5, max: 40 }, job_s: 0.5, cap: 30 };
  const few = vars(params), many = vars(params, { workers: 30 });
  assert.deepEqual([few.drain, few.backlog_end, few.wait_last, few.held], [30, 16200, 540, 0]);
  assert.deepEqual([many.drain, many.backlog_end, many.wait_last, many.held, many.cap], [30, 16200, 540, 30, 30]);
  assert.ok(Math.abs(many.clears_after - 16200 / 22) < 1e-6);
  assert.deepEqual(queueCrew({ workers: 30, job_s: 0.5, cap: 30 }), { busy: 15, waiting: 15 });
  const P = queueParams(params);
  assert.equal(queueSays({ workers: 30, job_s: 0.5 }, queueAt(P, { workers: 30, job_s: 0.5, arrivals: 8 })), '30 workers could start 60 a second; the next step takes 30');
  const chart = (workers) => queueChart(P, params, { workers, job_s: 0.5, arrivals: 8 });
  assert.equal(chart(30).line, chart(15).line, 'more workers than the cap leave the line as it was');
});

test('both bounds, and arrivals that stay above what is started', () => {
  // by hand: 50 arrive and 10 start, so the line of 1,000 is full after 1,000 ÷ 40 = 25 s. From then 40 a second are
  // refused: 40 × (200 − 25) = 7,000 by 200 s. The one let in last waits 1,000 ÷ 10 = 100 s.
  const params = { profile: [{ until: 100, rate: 50 }], arrivals: 50, workers: 20, job_s: 1, cap: 10, limit: 1000, horizon: 200 };
  const v = vars(params);
  assert.deepEqual([v.drain, v.backlog_end, v.wait_last, v.refused, v.held, v.stays, v.clears_after], [10, 1000, 100, 7000, 10, 1, -1]);
});

test('without a limit or a cap the tool reports what it did before', () => {
  const v = vars({ profile: SALE.profile, arrivals: 20, workers: 20, job_s: 0.5 });
  assert.deepEqual(Object.keys(v).filter((k) => ['limit', 'refused', 'cap', 'held'].includes(k)), []);
  assert.equal(queueWords({ workers: 20 }), '');
  assert.match(queueWords({ limit: 40, cap: { value: 30, min: 10, max: 60 } }), /At most 40 jobs may wait.*30 at the start, from 10 to 60/);
  assert.throws(() => queueParams({ workers: 1, arrivals: 1, cap: 0 }), /cap/);
  assert.throws(() => queueParams({ workers: 1, arrivals: 1, limit: -1 }), /limit/);
});

test('rates are written with the digits they have, and very slow work the other way round', () => {
  assert.deepEqual([8.75, 0.25, 0.2, 40, 16200].map(fmtFine), ['8.75', '0.25', '0.2', '40', '16,200']);
  assert.equal(sayRate(1 / 15, ' jobs a second', ' job'), 'one job every 15 s');
  assert.equal(sayRate(8.75), '8.75 a second');
  assert.equal(sayRate(7 / 3), 'about 2.33 a second');
  const say = (workers, job_s) => queueSays({ workers, job_s }, queueAt(queueParams({ workers, job_s, arrivals: 0 }), { workers, job_s, arrivals: 0 }));
  assert.equal(say(2, 30), '2 workers × 1 job per 30 s = one job every 15 s');
  assert.equal(say(7, 0.8), '7 workers × 1 job per 0.8 s = 8.75 jobs a second');
  assert.equal(say(1, 0.25), '1 worker × 1 job per 0.25 s = 4 jobs a second');
});
