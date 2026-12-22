// Round 6: a learner is never sent to a step with nothing in it, or asked for what the course cannot ask.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freezeHalfway, exitRows, askable } from '../../app/core/assemble.js';
import { foldEvidence, applyEvent, stockOf, practicedParts } from '../../app/core/evidence.js';
import { dueReviews, halfwayDue } from '../../app/core/planner.js';
import { obligations } from '../../app/core/obligations.js';
import { planModel } from '../../app/core/model.js';
import { atDay, dateOf, nextStudyDay } from '../../app/core/cal.js';
import { seed, synthCourse, synthStock } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const d = MONDAY;
let seq = 0;
const ev = (type, payload, day = d) => { seq++; return { v: 1, id: `r${seq}`, dev: 't', seq, ts: atDay(day) + seq * 1000, day: dateOf(day), type, ...payload }; };
const build = () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', halfway_after: 2, topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] });
  const { items } = synthStock(c.model);
  const lookup = Object.fromEntries(Object.values(items).flat().map((x) => [x.id, x]));
  return { ...c, items, lookup };
};

test('an empty set saved by an earlier version does nothing: not open, not a practice taken, and the check is still to come', () => {
  const { model } = build();
  const manifest = { id: 'half-u1', created: 'x', scope: { mode: 'unit', topics: [{ id: 'a', version: 1, kcs: model.info.a.kcs, c_t: 0 }] }, minutes: 6, seed: 1, items: [], pending_coverage: [], rungs_at_start: {}, status: 'open' };
  const E = foldEvidence([ev('set.frozen', { manifest }), ev('set.submitted', { set: 'half-u1' })], model.info);
  assert.deepEqual(Object.keys(E.sets), []);
  assert.equal(E.topics.a?.setsBeforePracticed || 0, 0);
});

test('mixed practice is never empty, even when every question has been seen', () => {
  const { model, items } = build();
  const E = seed(model, { topics: { a: { practiced: d }, b: { practiced: d } } });
  for (const t of ['a', 'b']) for (const x of items[t]) E.exposure.add(x.id);
  const m = freezeHalfway({ id: 'h', created: 'x', unit: 'u1', topics: ['a', 'b'], model, E, items, seed: 1 });
  assert.ok(m.items.length >= 5, `${m.items.length} questions`);
});

test('a missed quick check can always be taken again: when nothing unseen is left, a question comes back', () => {
  const { model, items, lookup } = build();
  const E = seed(model, { topics: { a: { lesson: d } } });
  E.topics.a.exitSlots = { 1: { correct: false, items: [] }, 2: { correct: true, items: [] }, 3: { correct: true, items: [] } };
  for (const x of items.a) E.exposure.add(x.id);
  const rows = exitRows(model, E, items, lookup, ['a'], { retry: true });
  assert.deepEqual(rows.map((r) => r.slot), [1]);
  assert.ok(lookup[rows[0].item.id]);
  assert.equal(exitRows(model, E, items, lookup, ['a']).length, 0, 'not repeated unasked');
});

test('a set whose questions left the course is not a step', () => {
  const { lookup } = build();
  assert.equal(askable({ manifest: { items: [{ item: 'gone' }] } }, lookup), false);
  assert.equal(askable({ manifest: { items: [{ item: 'a/s0' }] } }, lookup), true);
});

test('a lesson is asked only for what its problem list can ask', () => {
  const ti = { mode: 'code', exitSlots: 0, kcs: ['k1', 'k2'], stock: stockOf([{ use: 'set', class: 'mcq', level: 1, kcs: ['k1'] }]) };
  const tp = { exitAttempted: true, setFirst: [{ correct: true, level: 1, kcs: ['k1'] }], codePracticeDay: null };
  assert.deepEqual([practicedParts(tp, ti).b, practicedParts(tp, ti).c], [true, true], 'one question, no code task, no L2, one idea unasked');
});

test('nothing due that has no question: no recall, no mixed practice, no empty test', () => {
  const { model, topics, course } = build();
  const E = seed(model, { topics: { a: { practiced: d }, b: { practiced: d }, c: { practiced: d } }, cards: { 'a-k1': { due: d } } });
  const bare = planModel({ course, units: { u1: { id: 'u1', title: 'U', halfway_after: 2, topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } }, topics, items: { a: [], b: [], c: [] } });
  assert.equal(dueReviews(model, E, d).length, 1);
  assert.equal(dueReviews(bare, E, d).length, 0);
  const due = nextStudyDay(d, model.budget.study);
  assert.ok(halfwayDue(model, E, due).length);
  assert.equal(halfwayDue(bare, E, due).length, 0);
  const unit = () => obligations(model, E, due).list.find((o) => o.kind === 'unit');
  const ob = unit();
  assert.ok(ob);
  applyEvent(E, ev('paper.none', { obligation: ob.id }, due), model.info);
  assert.equal(unit(), undefined, 'not offered again while it has no questions');
});

test('ideas answered right in the quick check count: everything right is never "still to go"', () => {
  const ti = { mode: 'quiz', exitSlots: 1, kcs: ['k1', 'k2'] };
  const set = ['a', 'b', 'c'].map(() => ({ correct: true, level: 2, kcs: ['k1'] }));
  const tp = { exitSlots: { 1: { correct: true, kcs: ['k2'] } }, setFirst: set, codePracticeDay: null };
  assert.equal(practicedParts(tp, ti).b, true);
});
