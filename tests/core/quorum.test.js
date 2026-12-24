// The quorum boxes (app/core/quorum.js): what a read hears, what is counted as tried, and what the gate and
// `adhy validate` refuse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quorumParams, quorumHears, quorumTry, quorumBoard, quorumVars, quorumReach, quorumWords, choose } from '../../app/core/quorum.js';
import { checkVisual, visualStates } from '../../app/core/vstate.js';
import { visualChecks } from '../../app/core/stock.js';
import { needsScreensApp } from '../../bridge/pack.mjs';

const PARAMS = { copies: ['A', 'B', 'C'], old: '40', new: '72', saved: ['A', 'B'], asked: ['A'], hears_label: 'The tablet hears' };
const P = quorumParams(PARAMS);
const when = (...c) => ({ all: c.map(([v, op, value]) => ({ var: v, op, value })) });
const subsets = (list, k) => (k === 0 ? [[]] : list.length < k ? [] : [...subsets(list.slice(1), k - 1).map((x) => [list[0], ...x]), ...subsets(list.slice(1), k)]);

test('a read hears what the asked copies hold', () => {
  assert.deepEqual(quorumHears(['A', 'B'], ['A']), { new: true, old: false });
  assert.deepEqual(quorumHears(['A', 'B'], ['C']), { new: false, old: true });
  assert.deepEqual(quorumHears(['A', 'B'], ['A', 'C']), { new: true, old: true });
  assert.deepEqual(quorumHears(['A', 'B'], []), { new: false, old: false });
});

const everyChoice = (s, a) => subsets(P.copies, s).flatMap((S) => subsets(P.copies, a).map((A) => [S, A]));
const tryAll = (s, a, log = {}) => everyChoice(s, a).reduce((l, [S, A]) => quorumTry(l, S, A), log);

test('the board counts different choices for each pair of sizes, and remembers one that heard only the old value', () => {
  let log = quorumTry({}, ['A', 'B'], ['C']);
  log = quorumTry(log, ['A', 'B'], ['C']); // the same choice again is not another one
  assert.deepEqual(quorumVars(['A', 'B'], ['C'], log), { saved: 2, asked: 1, hears_new: 0, hears_old: 1, tried: 1, missed: 1 });
  assert.deepEqual(quorumVars(['A', 'B'], ['A'], log), { saved: 2, asked: 1, hears_new: 1, hears_old: 0, tried: 1, missed: 1 }, 'missed stays for this pair of sizes');
  assert.equal(quorumTry(log, ['A'], []), log, 'a read that asks nobody is not a try');
  const all = tryAll(2, 2, tryAll(2, 1, tryAll(1, 1)));
  const board = quorumBoard(P, all).map((l) => [l.saved, l.asked, l.tried, l.total, l.onlyOld]);
  assert.deepEqual(board, [[1, 1, 9, 9, 6], [2, 1, 9, 9, 3], [2, 2, 9, 9, 0]], 'the design’s figures: 6 of 9, 3 of 9, none of 9');
});

test('the gate meets exactly the values the learner can reach', () => {
  for (const copies of [['A', 'B', 'C'], ['A', 'B', 'C', 'D']]) {
    const Q = quorumParams({ copies, old: '1', new: '2' });
    // walk every state: from each pair of sizes, any one choice made last after any others
    const reach = new Set(quorumReach(Q).map((v) => JSON.stringify(v)));
    for (let s = 0; s <= copies.length; s++) for (let a = 0; a <= copies.length; a++) {
      const all = subsets(copies, s).flatMap((S) => subsets(copies, a).map((A) => [S, A]));
      let log = {};
      for (const [S, A] of all) { log = quorumTry(log, S, A); assert.ok(reach.has(JSON.stringify(quorumVars(S, A, log))), `${S}|${A} after ${JSON.stringify(log)}`); }
      // and backwards, so misses come late
      log = {};
      for (const [S, A] of [...all].reverse()) { log = quorumTry(log, S, A); assert.ok(reach.has(JSON.stringify(quorumVars(S, A, log))), `${S}|${A} backwards`); }
    }
  }
  assert.equal(choose(5, 2), 10);
});

test('wrong params are refused in plain words', () => {
  const bad = [
    [{ copies: ['A', 'B'] }, /3 to 5 names/], [{ copies: ['A', 'B', 'C', 'D', 'E', 'F'] }, /3 to 5 names/], [{ copies: ['A', 'A', 'B'] }, /copy A is listed twice/],
    [{ old: '72' }, /old and new are both 72/], [{ new: '' }, /new must be the value/], [{ saved: ['D'] }, /saved names D, which is not one of the copies A, B, C/],
    [{ asked: ['A', 'A'] }, /asked lists A twice/], [{ saved: 'A' }, /saved must be a list/], [{ save: ['A'] }, /“save” is not a setting of quorum-boxes/], [{ ask_label: '' }, /ask_label must be/],
  ];
  for (const [over, says] of bad) assert.throws(() => quorumParams({ ...PARAMS, ...over }), says, JSON.stringify(over));
  assert.match(checkVisual({ id: 'v', widget: 'quorum-boxes', params: { ...PARAMS, saved: ['Z'] }, tasks: [] })[0], /params do not evaluate \(saved names Z/);
});

test('tasks start false and can be done; one that cannot is named', () => {
  const block = (cond) => ({ type: 'visual', id: 'v', widget: 'quorum-boxes', params: PARAMS, tasks: [{ id: 't', when: cond }] });
  assert.deepEqual(checkVisual(block(when(['asked', '==', 2], ['hears_old', '==', 1], ['hears_new', '==', 0]))), []);
  assert.deepEqual(checkVisual(block(when(['saved', '==', 2], ['asked', '==', 2], ['tried', '>=', 9]))), []);
  assert.match(checkVisual(block(when(['saved', '==', 2], ['asked', '==', 2], ['missed', '==', 1])))[0], /not reachable/);
  assert.match(checkVisual(block(when(['hears_new', '==', 1])))[0], /must start false/);
  assert.deepEqual(visualStates('quorum-boxes', PARAMS).initial, { saved: 2, asked: 1, hears_new: 1, hears_old: 0, tried: 1, missed: 0 });
});

test('adhy validate’s lesson rows check the tool wherever it stands, and a lesson with none gets no row', () => {
  const lesson = (params) => ({ screens: [{ id: 's-a', blocks: [{ type: 'visual', id: 'v', widget: 'quorum-boxes', params, tasks: [{ id: 't', when: when(['asked', '==', 2]) }] }] }] });
  const row = (t) => visualChecks(t).find((c) => c.id === 'tool');
  assert.equal(row(lesson(PARAMS)).ok, true);
  assert.equal(row(lesson({ ...PARAMS, copies: ['A'] })).ok, false);
  assert.match(row(lesson({ ...PARAMS, copies: ['A'] })).detail, /3 to 5 names/);
  assert.equal(row({ screens: [] }), undefined);
});

test('a reader without the tool gets it in words, and a course with it says it needs screen lessons', () => {
  assert.match(quorumWords(PARAMS), /Copies A, B, C; a copy that got the save holds 72, the others hold 40\. At the start: the save got to A, B; the read asks A\./);
  assert.equal(quorumWords({}), '');
  assert.equal(needsScreensApp({ blocks: [{ type: 'visual', widget: 'quorum-boxes' }] }), true);
});
