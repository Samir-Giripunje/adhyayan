import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowsParams, rowsState, rowsVars, rowsReach, rowsSaid, rowsWords, canDo, markAt, rowsLines, rowsTags } from '../../app/core/rows.js';
import { checkVisual, GENERIC_KINDS } from '../../app/core/vstate.js';
import { needsScreensApp } from '../../bridge/pack.mjs';

const blocks = JSON.parse(readFileSync(new URL('../fixtures/rows/blocks.json', import.meta.url), 'utf8'));
const P = (id) => rowsParams(blocks[id].params);
const at = (id, ...log) => rowsState(P(id), log);
const act = (p, id) => p.acts.find((a) => a.id === id);

test('every trial block passes the gate, with no task', () => {
  assert.ok(GENERIC_KINDS.includes('rows'));
  for (const [id, b] of Object.entries(blocks)) assert.deepEqual(checkVisual(b), [], id);
  assert.equal(needsScreensApp({ screens: [{ blocks: [blocks.rest] }] }), true);
});

test('offset counts places, a cursor names a row: twice and not seen', () => {
  const s = at('rest', 'add', 'off');
  assert.equal(s.says.head, '20 events returned: places 21 to 40.');
  assert.deepEqual([...s.twice], ['e18', 'e19', 'e20']);
  assert.deepEqual([...s.missed], ['n1', 'n2', 'n3']);
  assert.equal(rowsVars(P('rest'), s).twice, 3);
  const c = at('rest', 'add', 'off', 'cur'); // the same page asked again, by cursor: nothing twice
  assert.equal(c.twice.size, 0);
  assert.equal(at('rest').says.head, '20 events returned: places 1 to 20.');
});

test('a walk keeps the newest few, and stops before the record that is not shown', () => {
  const p = P('data-model');
  const s = at('data-model', ...Array(20).fill('next'));
  assert.equal(s.says.head, '11 records looked at, of 12.');
  assert.deepEqual(s.kept.ids, ['6hNv7e', 'Hs4Vb8', 'Bd7Lm1']);
  assert.equal(canDo(p, s, act(p, 'next')), false);
});

test('a jump in an index reads the block and one more; a column it is not sorted by reads it all', () => {
  assert.equal(at('database-indexes', 'anu').says.head, '3 lines looked at, of 8. 2 match.');
  assert.equal(at('database-indexes', 'bo10').says.head, '2 lines looked at, of 8. 1 matches.');
  assert.equal(at('database-indexes', 'day').says.head, '8 lines looked at, of 8. 1 matches.');
});

test('places filled and asked; one by one; one of a pick; needs', () => {
  assert.equal(at('bloom-filter', 'add1', 'add2', 'ask1').says.head, '3 places looked at: 2 marked, 1 empty.');
  const p = P('bloom-filter');
  assert.equal(canDo(p, rowsState(p, []), act(p, 'ask1')), false);
  assert.deepEqual(at('event-streaming', 'pub', 'pub', 'pub').lists.map((l) => l.rows.length), [0, 2, 1, 0]);
  const e = P('eviction-lru');
  const gone = rowsState(e, ['out-heron']);
  assert.equal(canDo(e, gone, act(e, 'out-tides')), false);
  assert.equal(canDo(e, gone, act(e, 'in')), true);
  assert.deepEqual(at('eviction-lru', 'out-heron', 'in').lists[1].rows.map((r) => r.id), ['tides', 'saffron', 'cobalt']);
  assert.deepEqual(at('pub-sub', 'copy').lists.map((l) => l.rows.reduce((n, r) => n + (r.count ?? 1), 0)), [9, 9, 9]);
  assert.ok(rowsReach(P('event-streaming')).some((v) => v.rows === 6));
});

test('a mark moves on and says where it now stands; the size is chosen from the fullest state', () => {
  const s = at('event-places', 'r48', 'r49');
  assert.equal(markAt(s, s.marks[1]), 'l49');
  assert.equal(s.marks[1].label, 'Suggestions next: 50');
  const p = P('event-places');
  assert.equal(canDo(p, rowsState(p, []), act(p, 'r49')), false);
  assert.equal(rowsLines(P('event-streaming')), 4);
  assert.equal(rowsTags(P('rest')), 2);
});

test('a record that waits stands as ?, still counts, and is not read', () => {
  const params = structuredClone(blocks['data-model'].params);
  params.lists[0].rows[11] = { id: 'r12', cells: ['Qw1Ce9', 'public', '10:30:07'], opens: 'answered' };
  const p = rowsParams(params);
  const hidden = new Set(['r12']);
  const s = rowsState(p, Array(20).fill('next'), hidden);
  assert.equal(s.says.head, '11 records looked at, of 12.');
  assert.ok(!rowsSaid(p, s).join(' ').includes('Qw1Ce9'));
  assert.equal(rowsState(p, Array(12).fill('next')).says.head, '12 records looked at, of 12.');
  assert.ok(!rowsWords(params).includes('Qw1Ce9'));
});

test('a block that is wrong says why in a sentence', () => {
  const bad = (change, re) => { const params = structuredClone(blocks.rest.params); change(params); assert.throws(() => rowsParams(params), re); };
  bad((p) => { p.lists[0].rows[0].cells = []; }, /cells must be a list/);
  bad((p) => { p.marks[0].holds = 'x'; }, /holds is "place"/);
  bad((p) => { p.acts[1].do = 'jump'; }, /do is one of/);
  bad((p) => { p.acts[2].take = undefined; }, /give take/);
  bad((p) => { p.colour = 1; }, /is not a setting/);
});

test('places side by side are numbered from 0, or from 1 where the lesson says so', () => {
  const lists = [{ rows: [{ id: 'a', cells: [''] }, { id: 'b', cells: [''] }] }];
  const said = (params) => { const P = rowsParams(params); return rowsSaid(P, rowsState(P, [])).join(' '); };
  assert.match(said({ lie: true, lists }), /place 0: .*place 1: /);
  assert.match(said({ lie: true, first: 1, lists }), /place 1: .*place 2: /);
  assert.throws(() => rowsParams({ first: 1, lists }), /goes with lie/);
});
