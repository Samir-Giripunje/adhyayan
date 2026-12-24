// His next move and the ticks beside the steps (app/core/move.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticks, done, move, litKey, openStep } from '../../app/core/move.js';

const F = { program: true, running: false, how: null, unread: false, stale: false, changed: false, asks: false, guessed: false, tests: {} };
const BREAK = [{ md: 'Change line 2.' }, { md: 'Press Run.', when: 'failed' }];

test('steps that nobody can check at the end: a second, different program shows that he did them', () => {
  const list = [{ md: 'Press **Run**, and read it.' }, { md: 'Change line 2.' }, { md: 'Run again.' }];
  const f = { program: true, wants: 'done', tried: 0 };
  assert.equal(move(list, f), 'run');
  assert.equal(move(list, { ...f, how: 'done', tried: 1 }), 'edit');
  assert.equal(move(list, { ...f, changed: true, stale: true, how: 'done', tried: 1 }), 'run');
  const both = { ...f, changed: true, how: 'done', tried: 2 };
  assert.equal(move(list, both), 'next');
  assert.deepEqual(ticks(list, both), [true, true, true]);
  const first = [{ md: 'Press Run.', when: 'ran' }, { md: 'Add a line.' }, { md: 'Run again.' }];
  assert.deepEqual(ticks(first, { ...f, how: 'done', tried: 1 }), [true, null, null]);
  assert.equal(openStep(first, { ...f, how: 'done', tried: 1 }).md, 'Add a line.');
});

test('the first step says where he begins: a change, a run or an answer', () => {
  const f = { program: true, asks: true };
  assert.equal(move([{ md: 'Answer the question below. Then press **Run**.' }, { md: 'x', when: 'mended' }], f), 'guess');
  assert.equal(move([{ md: 'Write the label.', when: 'label' }], { program: true }), 'edit');
  assert.equal(move([{ md: 'Write the label.', when: 'label' }], { program: true, changed: true }), 'run');
});

test('"Break it": change the program, guess, run; after the error Next is the move, not Run', () => {
  assert.equal(move(BREAK, { ...F, asks: true }), 'edit');
  assert.equal(move(BREAK, { ...F, changed: true, asks: true }), 'guess');
  assert.equal(move(BREAK, { ...F, changed: true, guessed: true }), 'run');
  const f = { ...F, changed: true, guessed: true, how: 'error' };
  assert.equal(move(BREAK, f), 'next');
  assert.deepEqual(ticks(BREAK, f), [true, true]);
  assert.equal(litKey(move(BREAK, f), f), 'next');
});

test('nothing is ticked for a file Python cannot read, and nothing stays ticked when the program is another one', () => {
  const unread = { ...F, changed: true, how: 'error', unread: true };
  assert.deepEqual(ticks(BREAK, unread), [null, false]);
  assert.equal(move(BREAK, unread), 'line');
  assert.deepEqual(ticks(BREAK, { ...F, changed: true, how: 'error', stale: true }), [null, false]);
});

test('no key is lit while Python runs; the loop screen goes Run, Stop, Next', () => {
  const steps = [{ md: 'Run', when: 'ran' }, { md: 'Stop', when: 'stopped' }];
  assert.equal(litKey(move(steps, F), F), 'run');
  const going = { ...F, running: true };
  assert.equal(move(steps, going), 'run');
  assert.equal(litKey(move(steps, going), going), null);
  assert.deepEqual(ticks(steps, going), [true, false]);
  assert.equal(move(steps, { ...F, how: 'stopped' }), 'next');
  assert.equal(done(steps, { ...F, how: 'done' }), false);
  assert.equal(move(steps, { ...going, waiting: true }), 'type');
});

test('after an error the broken line comes first, also when the lesson asked for it; then Next', () => {
  const f = { ...F, changed: true, guessed: true, how: 'error', fresh: true };
  assert.equal(move(BREAK, f), 'line');
  assert.equal(litKey(move(BREAK, f), f), null);
  assert.equal(move(BREAK, { ...f, fresh: false }), 'next');
});

test('a finished screen stays finished, whatever he tries afterwards', () => {
  const f = { ...F, changed: true, finished: true };
  assert.deepEqual(ticks(BREAK, { ...f, how: 'done' }), [true, true]);
  assert.equal(move(BREAK, { ...f, how: 'done' }), 'next');
  assert.equal(move(BREAK, { ...f, stale: true, how: 'error' }), 'next');
  assert.equal(move(BREAK, { ...f, how: 'error', fresh: true }), 'line');
  assert.equal(move(BREAK, { ...f, running: true }), 'run');
});

test('a run that was fine before anything was changed: the open step says what is missing', () => {
  const f = { ...F, guessed: true, how: 'done' };
  assert.equal(move(BREAK, f), 'edit');
  assert.equal(openStep(BREAK, f), BREAK[0]);
  assert.equal(openStep(BREAK, { ...f, finished: true }), null);
});

test('a task with a check: nothing is lit while the lesson looks, and only a pass makes Next the move', () => {
  const steps = [{ md: 'a', when: 'title' }, { md: 'b', when: 'sum' }, { md: 'Compare', when: 'ran' }];
  const f = { ...F, changed: true, how: 'done', checking: true, passed: null };
  assert.equal(move(steps, f), 'wait');
  const half = { ...f, checking: false, passed: false, tests: { title: true, sum: false } };
  assert.equal(move(steps, half), 'edit');
  assert.deepEqual(ticks(steps, half), [true, false, false]);
  const all = { ...half, passed: true, tests: { title: true, sum: true } };
  assert.equal(move(steps, all), 'next');
  assert.equal(move([], { ...f, checking: false, passed: false }), 'edit', 'a task without steps');
});

test('a question of its own: choose, hand it in, try again, go on', () => {
  const f = { ...F, program: false };
  assert.equal(move([], { ...f, question: 'open' }), 'guess');
  assert.equal(move([], { ...f, question: 'ready' }), 'answer');
  assert.equal(litKey('answer', f), 'answer');
  assert.equal(move([], { ...f, question: 'wrong' }), 'answer');
  assert.equal(move([], { ...f, question: 'done' }), 'next');
  assert.equal(move([], { ...F, question: 'open' }), 'run', 'after a program the question waits for the run');
  assert.equal(move([], { ...F, how: 'done', question: 'open' }), 'guess');
});

test('a picture: step by step, its own question, then what follows', () => {
  const f = { ...F, program: false, question: 'open' };
  assert.equal(move([], { ...f, picture: 'step' }), 'step');
  assert.equal(litKey('step', f), 'step');
  assert.equal(move([], { ...f, picture: 'open' }), 'guess');
  assert.equal(move([], { ...f, picture: null }), 'guess');
  assert.equal(move([], { ...F, picture: 'step', first: 'picture' }), 'step');
  assert.equal(move([], { ...F, picture: 'step' }), 'run');
});

test('the prompt: guess, type, and Next when every line has been typed', () => {
  const f = { ...F, prompt: true, passed: null };
  assert.equal(move([], { ...f, asks: true }), 'guess');
  assert.equal(move([], f), 'type');
  assert.equal(move([], { ...f, passed: true }), 'next');
});

test('a file he mended before he came here is mended', () => {
  const steps = [{ md: 'Go to line 2.' }, { md: 'Change it back.' }, { md: 'Press **Run**. All three lines are back.', when: 'mended' }];
  const f = { ...F, how: 'done', tests: {} };
  assert.deepEqual(ticks(steps, { ...f, passed: true }), [true, true, true]);
  assert.equal(move(steps, { ...f, passed: true }), 'next');
  assert.deepEqual(ticks(steps, { ...f, passed: undefined }), [null, null, false]); // nothing says it is right: he breaks it here first
});

test('a program that is meant to end with an error is done when it has', () => {
  assert.equal(done([], { ...F, wants: 'error', how: 'error' }), true);
  assert.equal(done([], { ...F, wants: 'error', how: 'error', unread: true }), true);
  assert.equal(done([], { ...F, how: 'error' }), false);
  assert.equal(done([], { ...F, wants: 'stopped', how: 'stopped' }), true);
});

test('an answer he gave is ticked, also where no check was written for it', () => {
  const steps = [{ md: 'Answer the question below. Then press **Run**.' }, { md: 'Read the last line of the message.' }, { md: 'Add the bracket, and run again.', when: 'mended' }];
  assert.deepEqual(ticks(steps, { guessed: true }), [null, null, false]);
  assert.deepEqual(ticks(steps, { guessed: true, how: 'error', unread: true }), [true, null, false]);
});

test('a screen that is only read: Next from the start, also after he ran the program or changed it', () => {
  const f = { ...F, reading: true };
  assert.equal(move([], f), 'next');
  assert.equal(litKey(move([], f), f), 'next');
  assert.equal(move([], { ...f, changed: true, how: 'done' }), 'next');
  assert.equal(move([], { ...f, running: true }), 'run');
  assert.equal(move([], { ...f, how: 'error', fresh: true }), 'line');
  assert.equal(move([], { ...f, how: 'error' }), 'next');
});

test('a step that asks for a change is not ticked backwards by a run of the program as it was given', () => {
  const steps = [{ md: 'Delete the space on line 3.' }, { md: 'Press **Run**.', when: 'ran' }];
  const ran = { program: true, how: 'done', changed: false };
  assert.deepEqual(ticks(steps, ran), [null, true]);
  assert.deepEqual(ticks(steps, { ...ran, changed: true }), [true, true]);
  assert.deepEqual(ticks([{ md: 'Read the first line.' }, steps[1]], ran), [true, true]);
});

test('a slip on his own file: it stopped once, and now it passes', () => {
  const steps = [{ md: 'Delete the colon, and press **Run**.', when: 'failed', once: true }, { md: 'Put it back, and press **Run**.', when: 'mended' }];
  const untouched = { program: true, how: 'done', passed: true, changed: false };
  assert.equal(done(steps, untouched), false); // a right file does not finish the screen before the slip is made
  assert.deepEqual(ticks(steps, { program: true, how: 'error', changed: true }), [true, false]);
  const mended = { program: true, how: 'done', passed: true, failedBefore: true, held: ['failed'] };
  assert.deepEqual(ticks(steps, mended), [true, true]);
  assert.equal(done(steps, mended), true);
  // the same without `once`
  const plain = [{ md: steps[0].md, when: 'failed' }, steps[1]];
  assert.equal(done(plain, untouched), false);
  assert.equal(done(plain, { ...mended, held: [] }), true);
});

test('a step no run could show is never waited for, and a finished screen keeps its ticks', () => {
  const read = [{ md: 'Press **Run**, and press Enter.', when: 'ran' }, { md: 'Read the last two lines it prints.' }];
  const ran = { program: true, how: 'done', tried: 1 };
  assert.equal(done(read, ran), true);
  assert.equal(openStep(read, ran), null);
  assert.deepEqual(ticks(read, ran), [true, null]);
  // the error the lesson asks for as its last step takes nothing back
  const stop = [{ md: 'Move the two lines left.', when: 'all-days' }, { md: 'Press **Run**.', when: 'ran' }, { md: 'Run with `stop` at Day 2, and read the last line.' }];
  const after = { program: true, finished: true, how: 'error', changed: true, tests: {} };
  assert.deepEqual(ticks(stop, after), [true, true, null]);
  assert.equal(move(stop, after), 'next');
  assert.equal(openStep(stop, after), null);
});

test('where a later step asks for another change, a second program still shows it', () => {
  const steps = [{ md: 'Press Run.', when: 'ran' }, { md: 'In `fetch.py`, change the end of `URL`.' }, { md: 'Run it.' }];
  assert.equal(done(steps, { program: true, how: 'done', tried: 1 }), false);
  assert.equal(openStep(steps, { program: true, how: 'done', tried: 1 }), steps[1]);
  assert.deepEqual(ticks(steps, { program: true, how: 'done', changed: true, tried: 2 }), [true, true, true]);
});
