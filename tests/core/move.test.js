// His next move and the ticks beside the steps (app/core/move.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticks, done, move, litKey } from '../../app/core/move.js';

const F = { program: true, running: false, how: null, unread: false, stale: false, changed: false, asks: false, guessed: false, tests: {} };
const BREAK = [{ md: 'Change line 2.' }, { md: 'Press Run.', when: 'failed' }];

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
