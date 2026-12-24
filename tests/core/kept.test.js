// What a learner did comes back only onto the content it belongs to, in a shape the page can show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnSig, cleanTurn, cleanGuess, cleanOpen, cleanPics, pauseDone, restoreScreens, thenKey, picSig } from '../../app/core/kept.js';
import { lessonLayout } from '../../app/core/lesson.js';

const pick = { type: 'turn', id: 'q1', form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'A' }, { id: 'b', md: 'B', correct: true }] } };
const open = { type: 'turn', id: 'o1', form: 'open', prompt_md: 'Say it.', spec: { rubric: [{ id: 'r1', md: 'one' }], model_md: 'So.', pushback: { md: 'And then?' } } };

test('an answer: right stays right only while it is, and a value that no longer fits is dropped', () => {
  assert.deepEqual(cleanTurn(pick, { v: 'b', s: 'right', n: 1 }), { v: 'b', s: 'right', n: 1 });
  assert.equal(cleanTurn(pick, { v: 'a', s: 'right' }), null);
  assert.equal(cleanTurn(pick, { v: 'gone', s: 'idle' }), null);
  assert.deepEqual(cleanTurn(pick, { v: null, s: 'shown', n: 2 }), { v: 'b', s: 'shown', n: 2 });
  assert.equal(cleanGuess(pick, { v: 'a', s: 'locked' }).s, 'locked');
  assert.equal(cleanGuess(pick, { v: 'a', s: 'right' }), null);
});

test('his own sentences: a second answer still owed is asked for again', () => {
  assert.equal(cleanOpen(open, { v: { text: 'mine' }, s: 'review' }, true).s, 'pushback');
  assert.equal(cleanOpen(open, { v: { text: '  ' }, s: 'review' }, true).s, 'idle');
  assert.deepEqual(cleanOpen(open, { v: { text: 'mine', again: 'more', ticks: { r1: true, old: true } }, s: 'review' }, true).v.ticks, { r1: true });
});

test('a picture in steps opens at its start, and its question comes back only onto the same question', () => {
  const block = { type: 'diagram', kind: 'flow', id: 'p', title: 'P', alt: 'p', start: 1, spec: { nodes: ['a', 'b', 'c'].map((id) => ({ id, label: id })), edges: [{ id: 'e1', from: 'a', to: 'b', label: 'x' }, { id: 'e2', from: 'b', to: 'c', label: 'y' }] }, pauses: [{ before: 2, turn: pick }] };
  assert.equal(cleanPics(block, null).at, 0);
  assert.equal(cleanPics(block, { at: 99 }).at >= 1, true);
  assert.ok(cleanPics(block, { at: 0, pauses: { 2: { v: 'b', s: 'right', sig: turnSig(pick) } } }).pauses[2]);
  assert.equal(cleanPics(block, { at: 0, pauses: { 2: { v: 'b', s: 'right', sig: 'old' } } }).pauses[2], undefined);
  assert.equal(pauseDone({ note_md: 'n' }, { seen: true }), true);
  assert.equal(typeof picSig(block), 'string');
});

test('a lesson: each screen keeps its two questions, and the place is where he stopped', () => {
  const t = { id: 'x', title: 'X', size: 'micro', est_min: 8, kcs: [], format: 'predict-step', screens: [
    { id: 's-one', title: 'One', md: 'a', turn: pick, then: { turn: { ...pick, id: 'q2' } } }, { id: 's-two', title: 'Two', md: 'b' }] };
  const L = lessonLayout(t);
  const s = L.steps[0];
  const raw = { place: 's-two', turns: { 's-one': { v: 'b', s: 'right', n: 0, sig: turnSig(pick) }, [thenKey(s)]: { v: 'a', s: 'wrong', n: 1, sig: turnSig(pick) } } };
  const st = restoreScreens(raw, L, false);
  assert.equal(st.at, 2);
  assert.equal(st.turns['s-one'].s, 'right');
  assert.equal(st.turns['s-one:then'].s, 'wrong');
  assert.equal(restoreScreens({ turns: 'broken' }, L, false).at, 1);
  assert.equal(restoreScreens(null, L, true).at, 3);
});

test('a fault he put into a sequence, and an answer he tapped in a traceback, are there again when the lesson is opened', () => {
  const seq = { type: 'diagram', kind: 'sequence', id: 'q', title: 'S', alt: 's', spec: { participants: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], messages: [{ from: 'a', to: 'b', label: 'x' }],
    faults: { outcomes: ['none', 'one'], predict: true, points: [{ id: 'f', kind: 'cut', label: 'F', outcome: 'none', md: 'm', between: ['a', 'b'], after: 0 }] } } };
  const L = lessonLayout({ id: 'x', title: 'X', size: 'micro', est_min: 8, kcs: [], format: 'predict-step', screens: [{ id: 's-one', title: 'One', md: 'a', blocks: [seq] }] });
  const back = restoreScreens({ pics: { q: { fault: 'f', picks: { f: 'one' }, sig: picSig(seq) } } }, L, false);
  assert.equal(back.pics.q.fault, 'f');
  assert.deepEqual(back.pics.q.picks, { f: 'one' });
});
