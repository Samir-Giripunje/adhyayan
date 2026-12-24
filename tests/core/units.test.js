import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitFor, withUnit } from '../../app/core/turn.js';

test('a unit is singular for exactly one', () => {
  const one = { addresses: 'address', questions: 'question', queries: 'query', 'writes per second': 'write per second', 'app servers': 'app server', 'times as many': 'time as many', 'requests a day': 'request a day', caches: 'cache' };
  for (const [many, single] of Object.entries(one)) assert.equal(unitFor(1, many), single, many);
  for (const same of ['ms', 's', '%', 'GB', 'Gbps', 'KB/s', 'per second', 'MB']) assert.equal(unitFor(1, same), same);
  assert.equal(unitFor(2, 'addresses'), 'addresses');
  assert.equal(withUnit({ unit: 'servers', typed: true }, 1), '1 server');
  assert.equal(withUnit({ unit: 'reads', typed: true }, 4000), '4,000 reads');
});
