// His working beside an estimate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padValues, padSay } from '../../app/core/pad.js';

test('a pad: sums as they are written by hand, names, and notes that come to nothing', () => {
  assert.deepEqual(padValues('2,100 × 0.0002\nday = 24 * 3600\n6 million / day\n20k x 3\n10% * 50\nfive nodes, I think\n42\n1 / 0\n'), [0.42, 86400, 69.4444444444, 60000, 5, null, null, null, null]);
  assert.deepEqual(padValues('peak rate = 600 * 3\npeak rate / 2'), [1800, 900]);
  assert.deepEqual([0.42, 86400, 69.4444].map(padSay), ['0.42', '86,400', '69.444']);
});
