// The lanes widget's data: reading its params, what is wrong with a block, where things stand, what tasks may ask.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lanesParams, viewOf, saysAt, layout, layoutLane, ticks, lanesReach, lanesWords, lengthText, timeText, readClock } from '../../app/core/lanes.js';
import { checkVisual } from '../../app/core/vstate.js';

const measure = (s) => s.length * 7;
const lane = (label, bars = [], moments = []) => ({ label, bars, moments });
const dns = () => ({
  from: '09:41', to: '09:49', clock: true,
  lanes: [lane('Copy', [{ from: '09:42', to: '09:47', label: 'kept' }], [{ at: '09:44', label: 'asks' }])],
  probe: { start: '09:44', from: '09:42', to: '09:49', says: [{ from: '09:42', to: '09:47', md: 'From the copy.' }, { from: '09:47', to: '09:49', md: 'Gone.' }] },
});

test('times of day are read and said, and a length the way a person says it', () => {
  assert.equal(readClock('09:42'), 34920);
  assert.equal(readClock('09:42:30'), 34950);
  assert.equal(readClock('9 o’clock'), null);
  const P = lanesParams(dns());
  assert.equal(timeText(P, 34920), '09:42');
  assert.equal(lengthText(P, 37), '37 s');
  assert.equal(lengthText(P, 660), '11 min');
  assert.equal(lengthText({ unit: 'ms' }, 10000), '10,000 ms');
});

test('a wrong block is told in a sentence what is wrong', () => {
  const bad = (change, re) => assert.throws(() => lanesParams({ ...dns(), ...change }), re);
  bad({ clock: undefined }, /give unit/);
  bad({ lanes: [] }, /1 to 8 lanes/);
  bad({ lanes: [lane('A', [{ from: '09:44', to: '09:43' }])] }, /to must be later/);
  bad({ lanes: [lane('A', [{ from: '10:00', to: '10:01' }])] }, /outside the clock/);
  bad({ lanes: [lane('A', [{ from: '09:42', to: '09:43', tone: 'red' }])] }, /tone is one of/);
  bad({ lanes: [lane('A', [{ from: '09:42', to: '09:43', colour: 'x' }])] }, /not a setting/);
  bad({ probe: undefined, lanes: [lane('A', [{ from: '09:42', to: 'probe' }])] }, /there is no probe/);
  bad({ probe: { start: '09:44', says: [{ from: '09:41', to: '09:45', md: 'x' }] } }, /cover every time/);
  bad({ sets: [{ label: 'one' }] }, /at least two/);
});

test('bars that share a time stand one under the other; bars laid end to end stay in one row', () => {
  const P = lanesParams({ from: 0, to: 100, unit: 's', lanes: [lane('A', [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 100 }]), lane('B', [{ from: 0, to: 50 }, { from: 10, to: 20 }])] });
  const [a, b] = layout(P, viewOf(P), 400, measure).lanes;
  assert.deepEqual(a.bars.map((x) => x.row), [0, 0, 0]);
  assert.ok(a.bars.every((x) => x.w >= 5), 'a sliver keeps a width to be seen');
  assert.deepEqual(b.bars.map((x) => x.row), [0, 1]);
});

test('a name goes inside its bar, after it, or above, and names never lie on each other', () => {
  const P = lanesParams({ from: 0, to: 100, unit: 's', lanes: [lane('A', [{ from: 0, to: 60, label: 'long enough' }, { from: 70, to: 72, label: 'short' }, { from: 98, to: 100, label: 'at the very end' }])] });
  const got = layoutLane(P, viewOf(P).lanes[0], [], 400, measure);
  assert.deepEqual(got.bars.map((b) => b.at_), ['in', 'after', 'above']);
  const above = got.bars[2].label_;
  assert.ok(above.x >= 0 && above.x + above.w <= 400);
});

test('a run of slivers has one list of names, in order', () => {
  const P = lanesParams({ from: 0, to: 660, unit: 's', lanes: [lane('A', [{ from: 0, to: 30, label: 'a' }, { from: 30, to: 35, label: 'b' }, { from: 35, to: 45, label: 'c' }])] });
  const got = layoutLane(P, viewOf(P).lanes[0], [], 460, measure);
  assert.equal(got.clusters.length, 1);
  assert.equal(got.clusters[0].label, 'a · b · c');
});

test('the movable time moves what follows it, and its sentence follows the stretch', () => {
  const P = lanesParams({ from: 95, to: 150, unit: 's', lanes: [lane('I', [{ from: 95, to: 'probe' }])], spans: [{ from: 'probe', to: 144, label: 'dead for {length}' }], probe: { start: 107, from: 100, to: 110, every: 1, says: [{ from: 100, to: 105, md: 'early' }, { from: 105, to: 110, md: 'late' }] } });
  const v = viewOf(P, 0, 103);
  assert.equal(v.lanes[0].bars[0].to, 103);
  assert.equal(layout(P, v, 500, measure).foot.spans[0].say, 'dead for 41 s');
  assert.equal(saysAt(P, 103), 'early');
  assert.equal(saysAt(P, 105), 'late');
  assert.equal(lanesReach(P).filter((x) => x.step === 0).length, 11);
});

test('the clock’s marks are round numbers', () => {
  assert.deepEqual(ticks(lanesParams(dns()), 500).map((t) => t.say).slice(0, 3), ['09:42', '09:44', '09:46']);
  assert.deepEqual(ticks(lanesParams({ from: 0, to: 366, unit: 'ms', lanes: [lane('A', [{ from: 0, to: 366 }])] }), 400).map((t) => t.v), [0, 100, 200, 300]);
});

test('in words says every bar, moment, line and set, from the same data', () => {
  const words = lanesWords(dns());
  assert.match(words, /Copy: kept, from 09:42 to 09:47 \(5 min\); at 09:44: asks\./);
  assert.match(words, /From the copy\./);
  assert.equal(lanesWords({}), '');
});

test('the gate: a picture needs no task, and a task must be reachable and not met at the start', () => {
  const block = (tasks) => ({ type: 'visual', id: 'v-x', widget: 'lanes', goal_md: '', alt: 'a'.repeat(30), params: dns(), tasks });
  assert.deepEqual(checkVisual(block([])), []);
  const t = (var_, op, value) => [{ id: 't1', prompt: 'p', aha_md: 'a', when: { all: [{ var: var_, op, value }] } }];
  assert.deepEqual(checkVisual(block(t('at', '>=', readClock('09:47')))), []);
  assert.match(checkVisual(block(t('at', '==', readClock('09:44'))))[0], /must start false/);
  assert.match(checkVisual(block(t('at', '>', readClock('09:50'))))[0], /not reachable/);
  assert.match(checkVisual({ ...block([]), params: { from: 1 } })[0], /params do not evaluate/);
});

test('versions may have lanes of their own, and the clock may count something that is not a time', () => {
  const P = lanesParams({ from: 0, to: 80, unit: 'ms', sets: [{ label: 'six', lanes: [lane('1', [{ from: 0, to: 40 }]), lane('2')] }, { label: 'one', lanes: [lane('One', [{ from: 0, to: 40 }])] }] });
  assert.deepEqual(viewOf(P, 0).lanes.map((l) => l.label), ['1', '2']);
  assert.deepEqual(viewOf(P, 1).lanes.map((l) => l.label), ['One']);
  const T = lanesParams({ from: 1, to: 4, unit: 'term', lanes: [lane('Leader', [{ from: 1, to: 2 }])] });
  assert.deepEqual(ticks(T, 500).map((t) => [t.say, t.v, t.line]), [['term 1', 1.5, 1], ['term 2', 2.5, 2], ['term 3', 3.5, 3]]);
  assert.equal(timeText(T, 2), 'term 2');
  assert.equal(lengthText(T, 2), '2 terms');
});
