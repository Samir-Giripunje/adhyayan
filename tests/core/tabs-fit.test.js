import test from 'node:test';
import assert from 'node:assert/strict';
import { awayTabs } from '../../app/core/tabs-fit.js';

test('a row with room for every tab hides none', () => {
  assert.deepEqual(awayTabs([100, 100, 50], 250, [0, 2], 80), []);
});
test('the last ones wait first, never the one in front and never the prompt', () => {
  assert.deepEqual(awayTabs([100, 100, 100, 100, 50], 400, [0, 4], 80), [2, 3]);
  assert.deepEqual(awayTabs([100, 100, 100, 100, 50], 400, [3, 4], 80), [1, 2]);
});
test('the key itself needs room: one tab more waits for it', () => {
  assert.deepEqual(awayTabs([100, 100, 100], 299, [0], 0), [2]);
  assert.deepEqual(awayTabs([100, 100, 100], 299, [0], 120), [1, 2]);
});
test('what must stand there stands there, also in a row that is far too short', () => {
  assert.deepEqual(awayTabs([100, 100, 50], 60, [0, 2], 80), [1]);
});
