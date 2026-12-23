// Where Diya stands on a lesson page and which key is lit (app/core/where.js, LOOK.md 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { where, litKey } from '../../app/core/where.js';

test('the first rule that fits wins, in the order of LOOK.md', () => {
  const all = { running: true, picture: { at: 0, steps: 3 }, prompt: { asked: true }, done: true, error: true, wrong: true, guess: true, ready: true };
  const order = [['run', {}], ['step', { running: false }], ['ask', { running: false, picture: null }], ['next', { running: false, picture: null, prompt: null }], ['line', { running: false, picture: null, prompt: null, done: false }], ['edit', { running: false, picture: null, prompt: null, done: false, error: false }], ['ask', { running: false, picture: null, prompt: null, done: false, error: false, wrong: false }], ['run', { running: false, picture: null, prompt: null, done: false, error: false, wrong: false, guess: false }]];
  for (const [want, off] of order) assert.equal(where({ ...all, ...off }), want, JSON.stringify(off));
  assert.equal(where({}), 'edit');
});

test('a stepping picture ends on Next, and the >>> tab goes ask, type, next', () => {
  assert.equal(where({ picture: { at: 2, steps: 3 } }), 'next');
  assert.equal(where({ prompt: { asked: false } }), 'type');
  assert.equal(where({ prompt: { asked: true } }), 'ask');
  assert.equal(where({ prompt: { done: true } }), 'next');
});

test('only Run, Step and Next are ever lit, and none while Python runs', () => {
  assert.equal(litKey({ ready: true }), 'run');
  assert.equal(litKey({ done: true }), 'next');
  assert.equal(litKey({ picture: { at: 0, steps: 2 } }), 'step');
  for (const s of [{ running: true }, { error: true }, { wrong: true }, { guess: true }, {}]) assert.equal(litKey(s), null);
});
