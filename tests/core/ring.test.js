import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringOwner, modOwner, ringParams, ringState, ringVars, ringLayouts, ringShares, ringCopies, ringWords } from '../../app/core/ring.js';
import { RING } from '../../app/core/demo-pictures.js';
import { checkVisual } from '../../app/core/vstate.js';
import { fold } from '../../app/core/rules.js';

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
  assert.deepEqual(ringVars(P, ['a', 'b', 'c']), { servers: 3, moved: 0, moved_pct: 0, mod_moved: 0, max_load: 5, added: 0, removed: 0, busiest: 33, chosen_key: '' });
  const add = ringState(P, ['a', 'b', 'c', 'd']);
  assert.deepEqual(add.moved, ['k5', 'k6', 'k7']);
  assert.deepEqual(add.moved.map((k) => [add.before[k], add.owners[k]]), [['c', 'd'], ['c', 'd'], ['c', 'd']]);
  assert.deepEqual(ringVars(P, ['a', 'b', 'c', 'd']), { servers: 4, moved: 3, moved_pct: 25, mod_moved: 9, max_load: 4, added: 1, removed: 0, busiest: 33, chosen_key: '' });
  // removing B hands its keys to the next server clockwise, C, and nothing else moves
  const rm = ringState(P, ['a', 'c']);
  assert.deepEqual(rm.moved, ['k2', 'k3', 'k4']);
  assert.ok(rm.moved.every((k) => rm.before[k] === 'b' && rm.owners[k] === 'c'));
  assert.deepEqual(ringVars(P, ['a', 'c']), { servers: 2, moved: 3, moved_pct: 25, mod_moved: 8, max_load: 8, added: 0, removed: 1, busiest: 67, chosen_key: '' });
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

// Four machines with one point each, then eight: the shares the design of sd-consistent-hashing states.
const EIGHT = { a: [32, 146, 168, 178, 244, 250, 326, 332], b: [6, 13, 40, 59, 65, 239, 259, 282], c: [1, 51, 70, 114, 189, 225, 299, 315], d: [18, 46, 83, 107, 128, 198, 214, 291] };
const KEYS = [S('k1', 20), S('k2', 100), S('k3', 200)];
const ONE = { servers: [S('a', 61), S('b', 111), S('c', 241), S('d', 0)], keys: KEYS };
const MANY = { servers: Object.entries(EIGHT).map(([id, points]) => ({ id, points })), keys: KEYS, copies: 3 };
// my own count: who owns each of the 360 places, one by one
const count = (servers) => {
  const n = {};
  for (let at = 0; at < 360; at++) {
    const dist = (p) => (p - at + 360) % 360;
    // the place just before a point belongs to it: the piece (previous, point] is counted by the places previous … point−1
    let best = null;
    for (const s of servers) for (const p of s.points || [s.pos]) if (best === null || dist(p - 1) < best.d) best = { id: s.id, d: dist(p - 1) };
    n[best.id] = (n[best.id] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Math.round((v / 360) * 100)]));
};
const pct = (servers) => Object.fromEntries(Object.entries(ringShares(servers, 360)).map(([k, v]) => [k, Math.round(v * 100)]));

test('shares are by length of the ring, with one point each and with eight, and with a machine taken off', () => {
  for (const [params, all, without] of [[ONE, { a: 17, b: 14, c: 36, d: 33 }, { a: 17, b: 14, d: 69 }], [MANY, { a: 26, b: 22, c: 26, d: 27 }, { a: 32, b: 35, d: 33 }]]) {
    const off = params.servers.filter((s) => s.id !== 'c');
    assert.deepEqual(pct(params.servers), all);
    assert.deepEqual(pct(off), without);
    assert.deepEqual(count(params.servers), all);
    assert.deepEqual(count(off), without);
    const P = ringParams(params);
    assert.equal(ringVars(P, ['a', 'b', 'c', 'd']).busiest, Math.max(...Object.values(all)));
    assert.equal(ringVars(P, ['a', 'b', 'd']).busiest, Math.max(...Object.values(without)));
  }
});

test('all of a machine\u2019s points come off together, and its keys fall on several others', () => {
  const P = ringParams(MANY);
  const keys = Array.from({ length: 360 }, (_, i) => S(`x${i}`, i));
  const all = ringParams({ ...MANY, keys: keys.slice(0, 24) });
  const before = keys.map((k) => ringOwner(all.servers, k.pos));
  const after = keys.map((k) => ringOwner(all.servers.filter((s) => s.id !== 'c'), k.pos));
  assert.ok(before.every((o, i) => o === 'c' || o === after[i]), 'only the keys of the machine taken off move');
  assert.deepEqual([...new Set(after.filter((_, i) => before[i] === 'c'))].sort(), ['a', 'b', 'd']);
  assert.equal(ringVars(P, ['a', 'b', 'd']).removed, 1);
  assert.equal(ringVars(P, ['a', 'b', 'd']).servers, 3);
});

test('copies go to the next three different machines; further points of one already chosen are passed over', () => {
  const servers = [{ id: 'a', points: [10, 20, 90] }, { id: 'b', points: [30, 40] }, { id: 'c', points: [50] }];
  const got = ringCopies(servers, 5, 3);
  assert.deepEqual(got.chosen.map((p) => [p.id, p.pos]), [['a', 10], ['b', 30], ['c', 50]]);
  assert.deepEqual(got.skipped.map((p) => [p.id, p.pos]), [['a', 20], ['b', 40]]);
  // round the top
  assert.deepEqual(ringCopies(servers, 60, 3).chosen.map((p) => p.pos), [90, 30, 50]);
  // fewer machines than copies: as many as there are
  assert.deepEqual(ringCopies([servers[0]], 0, 3).chosen.map((p) => p.id), ['a']);
});

test('a task may ask for the key chosen; params with points are checked', () => {
  const task = (when) => ({ type: 'visual', id: 'v', widget: 'hash-ring', params: MANY, tasks: [{ id: 't', when }] });
  assert.deepEqual(checkVisual(task({ all: [{ var: 'chosen_key', op: '==', value: 'k2' }] })), []);
  assert.match(checkVisual(task({ all: [{ var: 'chosen_key', op: '==', value: 'k9' }] })).join(), /not reachable/);
  assert.deepEqual(checkVisual(task({ all: [{ var: 'removed', op: '==', value: 1 }, { var: 'busiest', op: '==', value: 35 }] })), []);
  const bad = [
    [{ servers: [{ id: 'a', pos: 1, points: [2] }], keys: KEYS }, /both pos and points/],
    [{ servers: [{ id: 'a', points: [] }], keys: KEYS }, /list of positions/],
    [{ servers: [{ id: 'a', points: [360] }], keys: KEYS }, /outside 0 to 359/],
    [{ servers: [{ id: 'a', points: [1, 1] }], keys: KEYS }, /share a position/],
    [{ servers: [{ id: 'a', points: [5] }, S('b', 5)], keys: KEYS }, /share a position/],
    [{ servers: [{ id: 'a', points: Array.from({ length: 25 }, (_, i) => i) }], keys: KEYS }, /at most 24/],
    [{ ...MANY, copies: 5 }, /copies is 5/],
  ];
  for (const [p, re] of bad) assert.throws(() => ringParams(p), re);
});

test('the ring in words: nothing for a plain ring, shares and copies for the rest', () => {
  assert.equal(ringWords(RING.params), '');
  assert.match(ringWords(MANY), /a 26%, b 22%, c 26%, d 27%.*a 8, b 8, c 8, d 8.*next 3 different servers.*k1 on /);
});

test('progress saved before this change replays: the task is still done', () => {
  const d = fold([{ t: 1, type: 'visual_task', visual: 'v-hash-ring', task: 't1', topic: 'sd-consistent-hashing', layer: null, seq: 1, device: 'x' }], { topics: {}, courses: {} });
  assert.ok(d.vt.has('v-hash-ring:t1'));
});
