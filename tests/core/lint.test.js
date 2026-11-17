import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { SCHEMA_NAMES, lint, blocking, LINTS } from '../../app/core/lint.js';
import { validator, loadCourseBundle, schemaChecks, readJson, at } from '../../tools/node.mjs';

const v = validator();
const fixtures = readdirSync(at('tests', 'schemas'));

test('every schema has a valid and an invalid fixture', () => {
  for (const n of SCHEMA_NAMES.filter((x) => x !== 'defs')) {
    assert.ok(fixtures.includes(`${n}.valid.json`), `${n}.valid.json`);
    assert.ok(fixtures.includes(`${n}.invalid.json`), `${n}.invalid.json`);
  }
});

for (const n of SCHEMA_NAMES.filter((x) => x !== 'defs')) {
  test(`schema ${n}: valid fixture passes, invalid fixture fails`, () => {
    assert.deepEqual(v(n, readJson(at('tests', 'schemas', `${n}.valid.json`))), []);
    assert.ok(v(n, readJson(at('tests', 'schemas', `${n}.invalid.json`))).length > 0);
  });
}

test('status variants: a drafted unit must carry its drafted fields', () => {
  const stub = readJson(at('tests', 'schemas', 'unit.valid.json'));
  assert.deepEqual(v('unit', stub), []);
  assert.ok(v('unit', { ...stub, status: 'drafted' }).length > 0);
  const topic = readJson(at('tests', 'schemas', 'topic.valid.json'));
  assert.ok(v('topic', { ...topic, status: 'stocked' }).length > 0);
});

test('the 23 lints are registered with the phases of Appendix F.6', () => {
  assert.equal(Object.keys(LINTS).length, 23);
  const byPhase = (p) => Object.entries(LINTS).filter(([, x]) => x[0] === p).map(([id]) => id);
  assert.deepEqual(byPhase('U'), ['L4', 'L16', 'L22']);
  assert.deepEqual(byPhase('T'), ['L7', 'L8', 'L18', 'L23']);
  assert.deepEqual(Object.entries(LINTS).filter(([, x]) => x[1] === 'warn').map(([id]) => id), ['L19', 'L20', 'L22']);
});

test('embeddings validates: every file matches its schema and no lint blocks for its phase', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  assert.deepEqual(schemaChecks(b).filter((s) => s.errors.length), []);
  const r = lint(b);
  assert.deepEqual(blocking(r), []);
  const byId = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(byId.L4.detail, '100% × 3');
  assert.equal(byId.L10.detail, 'max 36 min');
  assert.equal(byId.L11.detail, '5/6/6 topics, 12/14/14 KCs');
  assert.equal(byId.L13.detail, 'o1 ← 1.2, 1.3; o2 ← 1.4, 1.5, 2.2, 2.3, 2.5, 2.6; o3 ← 1.1 (via 3.5), 2.4, 3.1, 3.3, 3.5; o4 ← 3.6');
  assert.equal(byId.L14.detail, 'none generated-only');
  assert.equal(byId.L16.result, 'pending');
  assert.equal(byId.L22.detail, '26, 32, 28');
  for (const id of ['L7', 'L8', 'L18', 'L23']) assert.equal(byId[id].result, 'pending');
});

test('a stocked topic switches on the phase-T lints', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  const t = b.topics['emb-cosine'];
  b.topics['emb-cosine'] = { ...t, status: 'stocked' };
  const r = Object.fromEntries(lint(b, { phases: ['T'] }).map((x) => [x.id, x]));
  assert.equal(r.L7.result, 'fail');
  assert.equal(r.L8.result, 'fail');
  assert.equal(r.L18.result, 'pass');
  assert.equal(r.L23.result, 'pass');
});
