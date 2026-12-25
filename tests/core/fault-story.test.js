import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playSteps, diagramText, storyOf } from '../../app/core/diagram.js';

const BLOCK = { type: 'diagram', kind: 'sequence', title: 'An order', alt: 'A browser, a proxy and a server.', spec: {
  participants: [{ id: 'br', label: 'Browser' }, { id: 'ap', label: 'Server' }],
  messages: [{ from: 'br', to: 'ap', label: 'POST /orders' }, { from: 'ap', kind: 'note', label: 'save order and charge card' }, { from: 'ap', to: 'br', kind: 'reply', label: '201 Created' }, { from: 'br', to: 'ap', label: 'POST /orders again' }, { from: 'ap', kind: 'note', label: 'save again' }],
  faults: { outcomes: ['one charge', 'two charges'], points: [{ id: 'dies', kind: 'crash', at: 'ap', after: 1, label: 'The server dies before saving', outcome: 'one charge', md: 'x', skip: [2, 3] }] },
} };

test('with a fault put in it, the walk is the messages up to it, the fault in words, then only what still happens', () => {
  assert.deepEqual(playSteps(BLOCK).map((f) => f.caption.split(': ').at(-1)), ['POST /orders', 'save order and charge card', '201 Created', 'POST /orders again', 'save again']);
  const told = playSteps(BLOCK, 'dies').map((f) => f.caption);
  assert.deepEqual(told, ['Browser → Server: POST /orders', 'Fault: The server dies before saving.', 'Browser → Server: POST /orders again', 'Server: save again']);
  assert.ok(!told.join(' ').includes('charge card'), 'what never happened is never said');
});

test('"In words" tells the same story, and without a fault lists the places as before', () => {
  const told = diagramText(BLOCK, null, false, 'dies').join('\n');
  assert.ok(told.includes('Fault: The server dies before saving') && !told.includes('charge card') && !told.includes('201 Created') && !told.includes('Outcome'), told);
  const whole = diagramText(BLOCK).join('\n');
  assert.ok(whole.includes('charge card') && whole.includes('Outcome: one charge'), whole);
});

test('no fault, or one the picture does not have, is the whole exchange', () => {
  assert.deepEqual(storyOf(BLOCK, null), [0, 1, 2, 3, 4]);
  assert.deepEqual(storyOf(BLOCK, 'no-such-place'), [0, 1, 2, 3, 4]);
});
