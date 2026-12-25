import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { settler, ROUNDS } from '../../app/core/settle.js';

// a clock that moves a millisecond each look
const clock = () => { let t = 0; return { now: () => t++, pass: (ms) => { t += ms; } }; };
// a measure that never agrees with itself: what stands says the other thing
const round = (offer, start, other, times, question = 'q') => { let at = start, changes = 0; for (let i = 0; i < times; i++) { const got = offer(at, other(at), question); if (got !== at) changes++; at = got; } return { at, changes }; };

test('a measure that takes turns stops after a few rounds, at the best it had', () => {
  for (const best of [true, false]) {
    const offer = settler({ best: () => best, now: clock().now });
    const r = round(offer, false, (v) => !v, 1000);
    assert.equal(r.at, best, `it keeps ${best}`);
    assert.ok(r.changes <= ROUNDS + 1, `it changed ${r.changes} times`);
  }
});

test('one that shrinks or grows for ever is stopped too', () => {
  const offer = settler({ best: (a, b) => Math.min(a, b), now: clock().now });
  const r = round(offer, 100, (v) => v + 1, 500);
  assert.ok(r.changes <= ROUNDS + 1 && r.at <= 100 + ROUNDS, JSON.stringify(r));
});

test('answers that agree are taken, and a new question or a quiet while starts again', () => {
  const c = clock();
  const offer = settler({ best: (a) => a, now: c.now });
  assert.equal(offer(1, 2, 'q'), 2);
  assert.equal(offer(2, 2, 'q'), 2);
  let at = round(offer, 2, (v) => (v === 2 ? 3 : 2), 50).at;
  assert.equal(offer(at, 9, 'q'), at, 'held');
  assert.equal(offer(at, 9, 'another window'), 9, 'another question');
  at = round(offer, 9, (v) => (v === 9 ? 3 : 9), 50, 'r').at;
  assert.equal(offer(at, 7, 'r'), at, 'held again');
  c.pass(1000);
  assert.equal(offer(at, 7, 'r'), 7, 'after a quiet while');
});

test('what is the same, by its own rule, is no change', () => {
  const offer = settler({ same: (a, b) => Math.abs(a - b) < 2, now: clock().now });
  assert.equal(offer(100, 101, 'q'), 100);
});

// A new observer of sizes must say how it comes to rest. Each file here has been looked at: its state goes through
// useMeasured or a settler, or it changes nothing that it measures.
const SETTLED = {
  'views/desk/picture.js': 'useMeasured (goes on, fit); the list only scrolls', 'views/desk/screen.js': 'useMeasured (crowded); besideTable is said once',
  'views/desk/small.js': 'useMeasured (room)', 'views/desk/run-chart.js': 'useMeasured (room)', 'views/desk/earlier.js': 'useMeasured (place); it only moves on, and a new room starts over',
  'views/desk/board.js': 'settler (spare)', 'views/desk/stage.js': 'settler (spare); the guide lies over the page', 'lib.js': 'useMeasured (scrolls sideways)',
  'views/desk/task.js': 'only the ground under the key', 'views/desk/tools.js': 'it watches the panel, whose size its own drawing does not change', 'views/desk/result.js': 'only scrolls', 'views/desk/editor.js': 'the editor measures itself',
  'views/desk/bar.js': 'the same answer from the same bar', 'views/desk/tabs.js': 'the row is as wide as its panel', 'views/terminal.js': 'the terminal fits its box',
  'looks/house/pictures.js': 'a canvas that fills its box',
  'views/desk/paper-block.js': 'only scrolls a sheet to its lit line, until he takes hold',
  'lanes.js': 'useMeasured (the room of the lanes)',
};
test('every file that watches sizes is one that comes to rest', () => {
  const app = new URL('../../app/', import.meta.url);
  const found = readdirSync(app, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('vendor') && readFileSync(new URL(f, app), 'utf8').includes('new ResizeObserver')).map((f) => f.replaceAll('\\', '/'));
  assert.deepEqual(found.filter((f) => !SETTLED[f]), [], 'set what you measure with useMeasured (app/lib.js) or a settler (app/core/settle.js), then add the file here');
});
