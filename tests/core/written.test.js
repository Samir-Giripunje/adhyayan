// A written answer the learner checks for themself: which one a set takes, when it comes back, and that it moves nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writtenTask, writtenMinutes, selfCheck, essentialPoints, goodAnswer } from '../../app/core/written.js';
import { freezeSet, freezeHalfway, forge, practicePool } from '../../app/core/assemble.js';
import { foldEvidence, emptyEvidence, evidenceState, practicedParts } from '../../app/core/evidence.js';
import { planDay } from '../../app/core/planner.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { loadCourse, MONDAY } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';

const c = loadCourse('embeddings-semantic-search');
const m = c.model;
const d = MONDAY;
const T = 'emb-model';
const KCS = m.info[T].kcs;
const points = (weights) => ({ criteria: weights.map((weight, i) => ({ id: `p${i}`, text: `Says point ${i}.`, weight })), quotes_required: true });
const task = (id, level, weights = [2, 2, 1], extra = {}) => ({ ...c.items[T].find((x) => x.class !== 'code'), id: `${T}/${id}`, family: id, kind: 'explain', class: 'judged', use: 'set', level, kcs: [KCS[0]], est_seconds: 240, options: undefined, rubric: points(weights), solution_md: 'Model answer: "Because."', ...extra });
const items = { ...c.items, [T]: [...c.items[T].filter((x) => x.class !== 'judged'), task('write-a', 2), task('write-b', 3)] };
const lookup = Object.fromEntries(items[T].map((x) => [x.id, x]));
const ev = (type, payload, seq, day = d) => ({ v: 1, id: `e${seq}`, dev: 't', seq, ts: atDay(day) + seq, t: atDay(day) + seq, rules: 'adhy-core@1', day: dateOf(day), type, ...payload });
const freeze = (E, { id = 's', S = 60, day = d } = {}) => freezeSet({ id, created: '2026-11-23T09:00:00.000Z', day, scope: [{ id: T, kcs: KCS }], model: m, E, items, seed: 1, S });
const writtenOf = (s) => s.items.map((r, i) => ({ i, x: lookup[r.item] })).filter((r) => r.x?.class === 'judged');
const checked = (x, seq, ticked, { ref = 's', stuck = false, day = d } = {}) => ev('written.checked', { item: x.id, topic: T, ref, ticked, stuck, done: selfCheck(x, ticked, stuck).done }, seq, day);

test('a set holds at most one written task, between reading questions, and counts its minutes; the halfway check and More problems hold none', () => {
  const s = freeze(emptyEvidence());
  assert.deepEqual(validator()('set', s), []);
  const [w, ...rest] = writtenOf(s);
  assert.equal(rest.length, 0);
  assert.equal(w.x.id, `${T}/write-a`);
  assert.ok(w.i > 0 && w.i < s.items.length - 1, `at ${w.i} of ${s.items.length}`);
  const without = freezeSet({ id: 's', created: 'x', day: d, scope: [{ id: T, kcs: KCS }], model: m, E: emptyEvidence(), items: c.items, seed: 1, S: 60 });
  assert.equal(s.minutes, without.minutes + writtenMinutes(w.x));
  assert.equal(writtenOf(freeze(emptyEvidence(), { S: 8 })).length, 1, 'a short day keeps it');
  const half = freezeHalfway({ id: 'h', created: 'x', unit: m.info[T].unit, topics: [T], model: m, E: emptyEvidence(), items, seed: 1 });
  assert.equal(half.items.filter((x) => lookup[x.item]?.class === 'judged').length, 0);
  assert.equal(forge({ topics: [T], level: 'mix', count: 40, model: m, E: emptyEvidence(), items, seed: 1 }).items.filter((x) => lookup[x.item]?.class === 'judged').length, 0);
  assert.equal(practicePool(items, T, { includeCode: true }).filter((x) => x.class === 'judged').length, 0, 'never a plain question');
});

test('it comes back when stuck, when a marked point was missed or nothing was ticked; after the unseen ones, on a later day', () => {
  const a = lookup[`${T}/write-a`];
  assert.deepEqual(essentialPoints(a).map((p) => p.id), ['p0', 'p1']);
  assert.equal(selfCheck(a, ['p0', 'p1']).done, true, 'only an unmarked point was missed');
  assert.deepEqual(selfCheck(a, ['p0', 'p1']).missed.map((p) => p.id), ['p2']);
  assert.equal(selfCheck(a, ['p0', 'p2']).done, false);
  assert.equal(selfCheck(a, ['p0', 'p1'], true).done, false, 'stuck');
  const flat = task('flat', 2, [1, 1, 1]);
  assert.equal(selfCheck(flat, ['p0', 'p1']).done, true, 'no point is marked above the rest, and most were said');
  assert.equal(selfCheck(flat, ['p0']).done, false, 'more than half missed: they all count as essential');
  assert.equal(selfCheck(flat, []).done, false);

  const s = freeze(emptyEvidence());
  const after = (ticked, opts) => foldEvidence([ev('set.frozen', { manifest: s }, 1), checked(a, 2, ticked, opts), ev('set.submitted', { set: 's' }, 3)], m.info);
  const missed = after(['p2']);
  assert.equal(writtenTask(items, T, missed, { day: d }).id, `${T}/write-b`, 'the unseen one first');
  missed.written[`${T}/write-b`] = { done: true, day: d };
  assert.equal(writtenTask(items, T, missed, { day: d }), null, 'not again the same day');
  assert.equal(writtenTask(items, T, missed, { day: d + 1 }).id, a.id, 'it comes back');
  const stuck = after([], { stuck: true });
  stuck.written[`${T}/write-b`] = { done: true, day: d };
  assert.equal(writtenTask(items, T, stuck, { day: d + 1 }).id, a.id);
  const done = after(['p0', 'p1', 'p2']);
  done.written[`${T}/write-b`] = { done: true, day: d };
  assert.equal(writtenTask(items, T, done, { day: d + 1 }), null, 'done stays done');
});

test('the self-check moves no score: no rating, no ladder, no window, no XP, not Practiced', () => {
  const s = freeze(emptyEvidence());
  const before = foldEvidence([ev('set.frozen', { manifest: s }, 1)], m.info);
  for (const [ticked, stuck] of [[['p0', 'p1', 'p2'], false], [[], false], [[], true]]) {
    const E = foldEvidence([ev('set.frozen', { manifest: s }, 1), checked(lookup[`${T}/write-a`], 2, ticked, { stuck })], m.info);
    assert.deepEqual(E.kcs, before.kcs);
    assert.deepEqual(E.topics[T], before.topics[T]);
    assert.equal(E.xp, before.xp);
    assert.deepEqual(practicedParts(E.topics[T] || { setDays: [], beats: new Set(), exitSlots: {} }, m.info[T]), practicedParts(before.topics[T] || { setDays: [], beats: new Set(), exitSlots: {} }, m.info[T]));
    assert.equal(evidenceState(E, T, m.info[T]), evidenceState(before, T, m.info[T]));
    assert.equal(E.sets.s.answers[`${T}/write-a`].correct, null);
  }
});

test('old progress replays: a set from before written tasks finishes, and a written answer once graded is still read', () => {
  const rows = practicePool(items, T).slice(0, 2).map((x) => ({ item: x.id, version: x.version, hash: 'h', slot: 'current', reason: 'old' }));
  const manifest = { id: 'old', created: '2026-11-23T09:00:00.000Z', scope: { mode: 'session', topics: [{ id: T, version: 1, kcs: KCS, c_t: 2 }] }, minutes: 3, seed: 'o', items: rows, pending_coverage: [], rungs_at_start: { [T]: 2 }, status: 'open' };
  const x = lookup[rows[0].item];
  const oldOpen = { item: `${T}/write-a`, version: 1, family: 'write-a', kind: 'explain', cls: 'judged', level: 2, topic: T, kcs: [KCS[0]], ctx: 'exit', ref: T, slot: 1, correct: false, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 9, misconception: null };
  const E = foldEvidence([ev('graded', oldOpen, 1), ev('set.frozen', { manifest }, 2), ev('graded', { ...oldOpen, item: x.id, family: x.family, kind: x.kind, cls: x.class, kcs: x.kcs, ctx: 'set', ref: 'old', slot: 'current', correct: true }, 3), ev('set.submitted', { set: 'old' }, 4)], m.info);
  assert.equal(E.sets.old.status, 'submitted');
  assert.deepEqual(E.written, {});
});

test('the day\'s plan counts one written answer in the set\'s minutes, and the event is schema-valid', () => {
  const E = emptyEvidence();
  const writtenFor = () => lookup[`${T}/write-a`];
  const plain = planDay({ model: m, E, day: d, extra: [] });
  const withIt = planDay({ model: m, E, day: d, extra: [], writtenFor });
  assert.ok(withIt.total <= withIt.D_day + 1e-9);
  const set = withIt.items.find((x) => x.kind === 'set');
  if (set) { assert.equal(set.min, plain.items.find((x) => x.kind === 'set').min + 4); assert.match(set.why, /4 min writing an answer/); }
  assert.deepEqual(validator()('event', checked(lookup[`${T}/write-a`], 2, ['p0'])), []);
});

test('the good answer is shown without its "Model answer" label', () => {
  assert.equal(goodAnswer({ solution_md: 'Model answer: "It is slow."' }), 'It is slow.');
  assert.equal(goodAnswer({ solution_md: "A model answer: 'Not close.'" }), 'Not close.');
  assert.equal(goodAnswer({ solution_md: '"You may be right." Then ask.' }), '"You may be right." Then ask.');
});
