import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obligations, sizePart, partMinutes, unitReady, stuckDay, eligibleRetained, holdOf } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';
import { synthCourse, seed } from './synth.js';
import { loadCourse, MONDAY } from './course-fixtures.js';

test('a unit test falls due the study day after every route topic is Practiced, stuck or claimed; a stuck topic releases it and is asked too', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: { a: { practiced: d }, b: { practiced: d } } });
  assert.equal(unitReady(c.model, E, 'u1'), null);
  E.topics.c = { ...E.topics.a, id: 'c', practicedDay: null, setsBeforePracticed: 2, setDays: [d - 1, d], studiedDay: d - 1, lessonDay: d - 1, proof: { concept: null, code: null }, failed: [], claim: null };
  assert.equal(stuckDay(E.topics.c), d);
  const due = nextStudyDay(d, c.model.budget.study);
  assert.equal(obligations(c.model, E, d).list.filter((o) => o.kind === 'unit').length, 0, 'not on the day itself');
  const ut = obligations(c.model, E, due).list.find((o) => o.kind === 'unit');
  assert.deepEqual(ut.entries.map((e) => e.id), ['a', 'b', 'c'], 'the test is about the whole unit: the stuck topic is asked with the others');
  assert.equal(ut.cls, 'proof');
});

test('U1’s paper is 12 MCQs + 8 predicts = 26 minutes; parts are cut at whole topic contracts', () => {
  const { model } = loadCourse('embeddings-semantic-search');
  const entries = model.units['emb-u1-meaning'].route.map((id) => ({ id, qualification: 'concept', kcs: model.info[id].kcs }));
  assert.equal(partMinutes(entries, model.info), 26);
  assert.deepEqual(sizePart(entries, model.info, 16).map((e) => e.id), ['emb-keyword-gap', 'emb-features', 'emb-cosine']);
  assert.deepEqual(sizePart(entries, model.info, 13).map((e) => e.id), ['emb-keyword-gap', 'emb-features']);
});

test('Retained eligibility is anchored to the proof date (+7), per qualification, and the hold starts ≤ 7 days before the slot', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'k', mode: 'code', n: 3, min: 26 }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: { a: { practiced: d - 1, proof: d } } });
  assert.equal(eligibleRetained(E.topics.a, c.model.info.a, d + 6), null);
  assert.deepEqual(eligibleRetained(E.topics.a, c.model.info.a, d + 7), { q: 'concept', p: d });
  const slot = c.model.budget.slot;
  const h = holdOf(E.topics.a, c.model.info.a, d + 7, slot);
  assert.ok(h && h.slot >= d + 7 && h.slot - (d + 7) <= 7);
});
