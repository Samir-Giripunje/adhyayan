import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringOwner, modOwner, ringParams, ringState, ringVars, ringLayouts } from '../../app/core/ring.js';
import { RING } from '../../app/core/demo-pictures.js';

const S = (id, pos) => ({ id, pos });

test('a key belongs to the first server at or after it, clockwise, wrapping past the top', () => {
  const servers = [S('c', 280), S('a', 40), S('b', 160)];
  assert.deepEqual([0, 40, 41, 160, 200, 280, 281, 359].map((p) => ringOwner(servers, p)), ['a', 'a', 'b', 'b', 'c', 'c', 'a', 'a']);
  assert.equal(ringOwner([], 10), null);
  // hash mod N: the author's server order, position mod the number of servers
  assert.deepEqual([0, 1, 2, 3].map((p) => modOwner(servers, p)), ['c', 'a', 'b', 'c']);
});

test('the demo ring: adding D moves only the keys in the arc it takes over; hash mod N moves most of them', () => {
  const P = ringParams(RING.params);
  assert.deepEqual(ringVars(P, ['a', 'b', 'c']), { servers: 3, moved: 0, moved_pct: 0, mod_moved: 0, max_load: 5, added: 0, removed: 0 });
  const add = ringState(P, ['a', 'b', 'c', 'd']);
  assert.deepEqual(add.moved, ['k5', 'k6', 'k7']);
  assert.deepEqual(add.moved.map((k) => [add.before[k], add.owners[k]]), [['c', 'd'], ['c', 'd'], ['c', 'd']]);
  assert.deepEqual(ringVars(P, ['a', 'b', 'c', 'd']), { servers: 4, moved: 3, moved_pct: 25, mod_moved: 9, max_load: 4, added: 1, removed: 0 });
  // removing B hands its keys to the next server clockwise, C, and nothing else moves
  const rm = ringState(P, ['a', 'c']);
  assert.deepEqual(rm.moved, ['k2', 'k3', 'k4']);
  assert.ok(rm.moved.every((k) => rm.before[k] === 'b' && rm.owners[k] === 'c'));
  assert.deepEqual(ringVars(P, ['a', 'c']), { servers: 2, moved: 3, moved_pct: 25, mod_moved: 8, max_load: 8, added: 0, removed: 1 });
});

test('the layouts the gate searches: every non-empty set of servers', () => {
  const P = ringParams(RING.params);
  const L = ringLayouts(P);
  assert.equal(L.length, 2 ** 4 - 1);
  assert.ok(L.every((on) => on.length >= 1));
  assert.ok(L.some((on) => on.join() === 'a,b,c,d'));
});

test('params the ring cannot draw are refused with the reason', () => {
  const keys = [S('k1', 1), S('k2', 2)];
  const bad = [
    [{ servers: [S('a', 1), S('a', 2)], keys }, /listed twice/],
    [{ servers: [], keys }, /no servers/],
    [{ servers: Array.from({ length: 9 }, (_, i) => S(`s${i}`, i * 10)), keys }, /at most 8/],
    [{ servers: [S('a', 1)], keys: [S('k1', 1)] }, /2 to 24/],
    [{ servers: [S('a', 400)], keys }, /outside 0 to 359/],
    [{ servers: [S('a', 5)], spare: [S('b', 5)], keys }, /share a position/],
    [{ servers: [S('a', 5)], keys: [S('k1', 1), S('k1', 2)] }, /key k1 is listed twice/],
  ];
  for (const [p, re] of bad) assert.throws(() => ringParams(p), re);
});
