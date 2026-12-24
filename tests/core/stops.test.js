// The stops of a lesson, and where a learner is with a question (app/core/stops.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stopsOf, openAt, phaseOf, deskOf, promptShown, asksToRun, isReading, stopWith } from '../../app/core/stops.js';

const step = (n) => ({ n, i: n - 1, title: `Screen ${n}` });
const L = (recall = []) => ({ recall, steps: [1, 2, 3].map(step), sittings: [{ n: 1, from: 0, to: 1 }, { n: 2, from: 2, to: 2, title: 'Two' }] });
const pick = { type: 'turn', form: 'pick', spec: { options: [{ id: 'a', correct: true }, { id: 'b' }] } };

test('a stop for each screen, one at the end of a part, and one to keep things', () => {
  assert.deepEqual(stopsOf(L()).map((s) => s.at), ['1', '2', 'part-1', '3', 'end']);
  assert.deepEqual(stopsOf(L([{}])).map((s) => s.at)[0], 'start');
  assert.equal(stopsOf(L())[2].next.title, 'Two');
});

test('a lesson opens where the address says, else where he was, else at its beginning', () => {
  const stops = stopsOf(L());
  assert.equal(stops[openAt(stops, { at: 1, recallDone: true }, '3')].at, '3');
  assert.equal(stops[openAt(stops, { at: 3, stop: '2', recallDone: true })].at, '2');
  assert.equal(stops[openAt(stops, { at: 3, recallDone: true })].at, '3', 'a place the old page kept');
  assert.equal(stops[openAt(stops, { at: 4, recallDone: true }, 'nowhere')].at, 'end');
  assert.equal(stopsOf(L([{}]))[openAt(stopsOf(L([{}])), { at: 1, recallDone: false })].at, 'start');
});

test('a guess can be handed in and is then done; a question can be wrong', () => {
  assert.equal(phaseOf(null), null);
  assert.equal(phaseOf(pick, true, null), 'open');
  assert.equal(phaseOf(pick, true, { v: 'b', s: 'idle' }), 'ready');
  assert.equal(phaseOf(pick, true, { v: 'b', s: 'locked' }), 'done');
  assert.equal(phaseOf(pick, false, { v: 'b', s: 'wrong' }), 'wrong');
  assert.equal(phaseOf(pick, false, { v: 'a', s: 'right' }), 'done');
  const open = { type: 'turn', form: 'open', spec: {} };
  assert.equal(phaseOf(open, false, { v: { text: ' ' }, s: 'idle' }), 'open');
  assert.equal(phaseOf(open, false, { v: { text: 'Because' }, s: 'idle' }), 'ready');
  assert.equal(phaseOf(open, false, { v: { text: 'Because', again: '' }, s: 'pushback' }), 'open');
});

test('the desk holds the program, the prompt and the pictures, in the order of the lesson', () => {
  const s = { blocks: [{ type: 'prose' }, { type: 'diagram', id: 'd-1' }, { type: 'code_cell' }] };
  assert.deepEqual(deskOf(s).map((x) => `${x.kind} ${x.id}`), ['picture d-1', 'file file']);
  assert.deepEqual(deskOf({ blocks: [{ type: 'code_cell', prompt: true }] }).map((x) => x.id), ['prompt']);
  const first = { screens: [{}, { introduces: ['python prompt'] }, {}] };
  assert.deepEqual([0, 1, 2].map((i) => promptShown(first, i)), [false, true, true]);
  assert.equal(promptShown({ screens: [{}] }, 0), true);
});

test('words that ask for a run, and words that only speak of one', () => {
  for (const md of ['Run it and compare.', 'Press **Run**: it prints two lines.', 'Then run the cell.', 'Before you press Run, say what comes.', 'Change the day, run it again.', 'Now run it.']) assert.equal(asksToRun(md), true, md);
  for (const md of ['Press **Run** if you want to see it once more.', 'You can open it next week and run it again.', 'You can now write a script and run it.', "Day 4's `print` does not run.", 'What Run does']) assert.equal(asksToRun(md), false, md);
});

test('a screen is only read when nothing on it asks: no step, question, check, or word', () => {
  const prose = (md) => ({ block: { type: 'prose', md } });
  const cell = { type: 'code_cell', code: 'print(1)' };
  assert.equal(isReading({ blocks: [prose('Click the folder name.')] }, cell), true);
  assert.equal(isReading({ blocks: [prose('Click the folder name.')] }, null), false);
  assert.equal(isReading({ blocks: [prose('Run it.')] }, cell), false);
  assert.equal(isReading({ blocks: [prose('x'), { block: { type: 'steps', items: [] } }] }, cell), false);
  assert.equal(isReading({ blocks: [prose('x')], turn: {} }, cell), false);
  assert.equal(isReading({ blocks: [prose('x')] }, { ...cell, endless: true }), false);
});

test('stopWith: the screen a block stands on; what is on none is at the end', () => {
  const steps = [{ n: 1, text: { id: 'a' }, blocks: [{ id: 'b' }] }, { n: 2, text: null, blocks: [], turn: { id: 't' }, after: { id: 'c' }, then: null }];
  assert.deepEqual(['a', 'b', 'c', 't', 'gone'].map((id) => stopWith({ steps }, id)), ['1', '1', '2', '2', 'end']);
});
