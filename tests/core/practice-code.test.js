// Code tasks (write or repair Python) sit in practice sets: how many, where, how many minutes, and old progress replays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freezeSet, codeTasks, codeMinutes, forge, practicePool } from '../../app/core/assemble.js';
import { foldEvidence, emptyEvidence, applyEvent } from '../../app/core/evidence.js';
import { planDay } from '../../app/core/planner.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { loadCourse, MONDAY } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';

const c = loadCourse('embeddings-semantic-search');
const m = c.model;
const d = MONDAY;
const T = 'emb-model';
const KCS = m.info[T].kcs;
const task = (id, level, kcs = [KCS[0]], est = 300) => ({ ...c.items[T].find((x) => x.class !== 'code'), id: `${T}/${id}`, family: id, kind: 'code', class: 'code', use: 'set', level, kcs, est_seconds: est });
const items = { ...c.items, [T]: [...c.items[T].filter((x) => x.class !== 'code'), task('code-a', 2), task('code-b', 3, [KCS[1]]), task('code-c', 4)] };
const ev = (type, payload, seq, day = d) => ({ v: 1, id: `e${seq}`, dev: 't', seq, ts: atDay(day) + seq, day: dateOf(day), type, ...payload });
const freeze = (E, { id = 's', S = 60, day = d } = {}) => freezeSet({ id, created: '2026-11-23T09:00:00.000Z', day, scope: [{ id: T, kcs: KCS }], model: m, E, items, seed: 1, S });
const lookup = Object.fromEntries(items[T].map((x) => [x.id, x]));
const codeOf = (s) => s.items.map((r, i) => ({ i, x: lookup[r.item] })).filter((r) => r.x?.class === 'code');

test('a first set holds two code tasks: spread between the reading questions, and their minutes are counted', () => {
  const s = freeze(emptyEvidence());
  assert.deepEqual(validator()('set', s), []);
  const code = codeOf(s);
  assert.equal(code.length, 2);
  assert.ok(code[0].i >= 1, `first task at ${code[0].i}`);
  assert.ok(code[1].i - code[0].i >= 2 && code[1].i <= s.items.length - 2, `tasks at ${code[0].i} and ${code[1].i} of ${s.items.length}: reading stands between and after`);
  assert.ok(code[0].x.level <= code[1].x.level, 'easier first');
  const other = s.items.length - 2;
  assert.ok(s.minutes >= code.reduce((a, r) => a + codeMinutes(r.x), 0) + other, `${s.minutes} min`);
});

test('an ordinary budget holds both; a short one keeps one code task, never none; with one unseen task there is one', () => {
  assert.equal(codeOf(freeze(emptyEvidence(), { S: 15 })).length, 2);
  const s = freeze(emptyEvidence(), { S: 8 });
  assert.equal(codeOf(s).length, 1);
  const E = emptyEvidence();
  E.exposure.add(`${T}/code-b`); E.items[`${T}/code-b`] = { everCorrect: true };
  E.exposure.add(`${T}/code-c`); E.items[`${T}/code-c`] = { everCorrect: true };
  assert.equal(codeOf(freeze(E)).length, 1);
});

test('a task left or failed comes back on a later day, after unseen ones; a passed one never does', () => {
  const E = emptyEvidence();
  E.exposure.add(`${T}/code-a`);
  assert.deepEqual(codeTasks(items, T, E, { max: 2, day: d }).map((x) => x.id), [`${T}/code-b`, `${T}/code-c`], 'unseen first');
  E.items[`${T}/code-b`] = { everCorrect: true };
  E.items[`${T}/code-c`] = { everCorrect: false, lastDay: d };
  E.exposure.add(`${T}/code-b`); E.exposure.add(`${T}/code-c`);
  assert.deepEqual(codeTasks(items, T, E, { max: 2, day: d }).map((x) => x.id), [`${T}/code-a`], 'not the one failed today');
  assert.deepEqual(codeTasks(items, T, E, { max: 2, day: d + 1 }).map((x) => x.id), [`${T}/code-a`, `${T}/code-c`]);
});

test('passing a code task in a set counts as the topic\'s code practice; a failed one does not lower the window', () => {
  const s = freeze(emptyEvidence());
  const [a, b] = codeOf(s).map((r) => r.x);
  const graded = (x, seq, correct, extra = {}) => ev('graded', { item: x.id, version: x.version, family: x.family, kind: x.kind, cls: x.class, level: x.level, topic: T, kcs: x.kcs, ctx: 'set', ref: 's', slot: 'current', correct, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: null, misconception: null, ...extra }, seq);
  const E = foldEvidence([ev('set.frozen', { manifest: s }, 1), graded(a, 2, false), graded(b, 3, true)], m.info);
  assert.equal(E.topics[T].codePracticeDay, d);
  assert.deepEqual(E.topics[T].setFirst.map((x) => x.item), [b.id]);
  const seen = foldEvidence([ev('set.frozen', { manifest: s }, 1), graded(a, 2, true, { revealed: true })], m.info);
  assert.equal(seen.topics[T].codePracticeDay, null, 'a pass after reading the answer does not count');
});

test('old progress replays: an open set from before code tasks keeps its items and finishes', () => {
  const rows = practicePool(items, T).slice(0, 3).map((x) => ({ item: x.id, version: x.version, hash: 'h', slot: 'current', reason: 'old' }));
  const manifest = { id: 'old', created: '2026-11-23T09:00:00.000Z', scope: { mode: 'session', topics: [{ id: T, version: 1, kcs: KCS, c_t: 3 }] }, minutes: 5, seed: 'o', items: rows, pending_coverage: [], rungs_at_start: { [T]: 2 }, status: 'open' };
  assert.deepEqual(validator()('set', manifest), []);
  const x = lookup[rows[0].item];
  const log = [ev('set.frozen', { manifest }, 1), ev('graded', { item: x.id, version: 1, family: x.family, kind: x.kind, cls: x.class, level: x.level, topic: T, kcs: x.kcs, ctx: 'set', ref: 'old', slot: 'current', correct: true, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: null, misconception: null }, 2)];
  const E = foldEvidence(log, m.info);
  assert.equal(E.sets.old.status, 'open');
  assert.deepEqual(E.sets.old.manifest.items, rows);
  assert.equal(E.sets.old.answers[x.id].correct, true);
  applyEvent(E, ev('set.submitted', { set: 'old' }, 3), m.info);
  assert.equal(E.sets.old.status, 'submitted');
  // the next set on the topic still offers code tasks
  assert.ok(codeOf(freeze(E, { id: 'n', day: d + 1 })).length >= 1);
});

test('more problems holds at most one code task', () => {
  const f = forge({ topics: [T], level: 'mix', count: 20, model: m, E: emptyEvidence(), items, seed: 3 });
  assert.ok(f.items.filter((x) => lookup[x.item]?.class === 'code').length <= 1);
});

test('the day\'s plan counts the code minutes of a set and does not pass the day\'s budget', () => {
  const E = emptyEvidence();
  const codeFor = (t, kcs) => codeTasks(c.items, t, E, { kcs, max: 2, day: d });
  const plain = planDay({ model: m, E, day: d, extra: [] });
  const withCode = planDay({ model: m, E, day: d, extra: [], codeFor });
  assert.ok(withCode.total <= withCode.D_day + 1e-9);
  const set = withCode.items.find((x) => x.kind === 'set');
  if (set) assert.ok(set.min >= plain.items.find((x) => x.kind === 'set').min);
});
