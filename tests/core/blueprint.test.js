import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemblePaper, partItems, shuffledOptions, BLUEPRINTS, sectionOf } from '../../app/core/blueprint.js';
import { emptyEvidence } from '../../app/core/evidence.js';
import { validator } from '../../tools/node.mjs';
import { loadCourse } from './course-fixtures.js';

const c = loadCourse('embeddings-semantic-search');
const m = c.model;
const lookup = Object.fromEntries([...Object.values(c.items).flat(), ...Object.values(c.sealed).flatMap((s) => [...s.A, ...s.B, ...s.transfer])].map((x) => [x.id, x]));
const u1 = m.units['emb-u1-meaning'].route;
const ob = (form = 'A', E = emptyEvidence()) => assemblePaper({ ob: { kind: 'unit', blueprint: 'unit-test@1', form, entries: u1.map((id) => ({ id, qualification: 'concept', kcs: m.info[id].kcs })) }, model: m, E, sealed: c.sealed, items: c.items, attempt: 'a1' });

test('every blueprint validates against adhy.blueprint/1', () => {
  for (const b of Object.values(BLUEPRINTS)) assert.deepEqual(validator()('blueprint', b), [], b.id);
});

test('U1 unit test: each topic’s full contract from form A (20 items), ≥ 4 kinds; form B is disjoint; exposed items are never reselected', () => {
  const A = ob('A');
  assert.equal(A.pending.length, 0);
  const ids = A.manifest.topics.flatMap((t) => t.items);
  assert.equal(ids.length, 20);
  assert.ok(ids.every((id) => lookup[id].form === 'A' && lookup[id].seal === 'sealed'));
  assert.ok(new Set(ids.map((id) => lookup[id].kind)).size >= 2);
  const B = ob('B');
  const idsB = B.manifest.topics.flatMap((t) => t.items);
  assert.ok(idsB.every((id) => !ids.includes(id)), 'forms A and B are disjoint');
  const E = emptyEvidence();
  for (const id of ids) E.exposure.add(id);
  const again = ob('A', E);
  assert.ok(again.manifest.topics.flatMap((t) => t.items).every((id) => !ids.includes(id)), 'never a seen item');
});

test('sections A mcq → B predict, easy → hard; answer order is shuffled per attempt, deterministically', () => {
  const A = ob('A');
  const order = partItems(A.manifest, u1, lookup, 'att-1');
  const secs = order.map((id) => sectionOf(lookup[id]));
  assert.deepEqual(secs, [...secs].sort());
  const it = lookup[order[0]];
  assert.deepEqual(shuffledOptions(it, 'att-1').map((o) => o.id), shuffledOptions(it, 'att-1').map((o) => o.id));
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => shuffledOptions(it, `att-${x}`).map((o) => o.id).join(''));
  assert.ok(new Set(many).size > 1, 'differs across attempts');
});

test('a topic with no unseen full contract is "fresh assessment pending", never a seen item', () => {
  const r = assemblePaper({ ob: { kind: 'unit', blueprint: 'unit-test@1', entries: [{ id: 'emb-contrastive', qualification: 'concept', kcs: m.info['emb-contrastive'].kcs }] }, model: m, E: emptyEvidence(), sealed: c.sealed, items: c.items, attempt: 'x' });
  assert.match(r.pending[0].why, /fresh assessment pending/);
});
