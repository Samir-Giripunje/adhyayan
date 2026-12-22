import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planDay, sittings, keepGoing, rDay, handsOnFloor, bookedOf, owedOf, guardCheck, topicE, paceLine, kFor, dueReviews } from '../../app/core/planner.js';
import { obligations } from '../../app/core/obligations.js';
import { applyEvent, emptyEvidence } from '../../app/core/evidence.js';
import { planModel } from '../../app/core/model.js';
import { atDay, dateOf, nextStudyDay } from '../../app/core/cal.js';
import { synthCourse, seed, dueCards } from './synth.js';
import { loadCourse, MONDAY, readJson } from './course-fixtures.js';

const sum = (items) => Math.round(items.reduce((a, x) => a + x.min, 0) * 10) / 10;
const kind = (p, k) => p.items.filter((x) => x.kind === k);
const one = (p, k) => kind(p, k)[0];
const keptUnit = (n, size = 'standard', kcs = 2) => ({ id: 'u0', topics: Array.from({ length: n }, (_, i) => ({ id: `k${i + 1}`, size, n: kcs, min: kcs === 1 ? 8 : 19 })) });
const keptKcs = (n, kcs = 2) => Array.from({ length: n }, (_, i) => Array.from({ length: kcs }, (_, j) => `k${i + 1}-k${j + 1}`)).flat();
const keptSpec = (n, d) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i + 1}`, { kept: d - 30 }]));
const plan = (c, E, day, extra = {}) => planDay({ model: c.model, E, day, ...extra });

test('F1: D_day 30, 10 min of reviews, a 19-minute next topic → first-topic rule; beats up to 15 less a set; rest tomorrow; total ≤ 30', () => {
  const c = synthCourse({ D: 30, units: [keptUnit(5), { id: 'u1', topics: [{ id: 'a', n: 2, min: 19 }, { id: 'b' }, { id: 'c' }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: keptSpec(5, d), cards: dueCards(keptKcs(5), d) });
  const p = plan(c, E, d);
  assert.equal(one(p, 'review').min, 10);
  assert.equal(p.h, 3);
  const learn = one(p, 'learn');
  assert.equal(learn.topic, 'a');
  assert.ok(learn.firstTopic, 'admitted by the first-topic rule');
  const set = one(p, 'set');
  assert.ok(learn.min + set.min <= 30 - 2 - 10 - 3, `taught ${learn.min} + set ${set.min} ≤ 15`);
  assert.deepEqual(set.topics.map((t) => t.kcs), [['a-k1']], 'the set is on the KCs met');
  assert.ok(learn.min < 19, 'the rest continues tomorrow');
  assert.equal(p.binding, 'first-topic');
  assert.ok(p.total <= 30);
});

test('F2: ML U7 at D 90, K 6, 9 min of reviews, guard passing → 7.1 + 7.2 (4 KCs; 38 + 14 ≤ 69); 7.3 fails the ceiling (7 > 6) and would fail time at K 8', () => {
  const course = readJson('tests/golden/ml/course.json');
  const stubs = Object.fromEntries(course.stages.flatMap((s) => readJson(`tests/golden/ml/architect/${s.id}.json`).topics).map((t) => [t.id, t]));
  const topics = Object.fromEntries(Object.entries(stubs).map(([id, t]) => {
    const exit = { micro: 2, standard: 3, big: 4 }[t.size];
    const per = t.kcs.map((_, i) => Math.floor((t.est_min - exit) / t.kcs.length) + (i < (t.est_min - exit) % t.kcs.length ? 1 : 0));
    return [id, { ...t, mode: t.mode_hint, status: 'drafted', exit_ticket: Array.from({ length: exit }, (_, i) => `${id}/x${i}`), parts: [{ id: `${id}-p1`, beats: t.kcs.map((k, i) => ({ id: `${id}-b${i}`, kcs: [k.id], est_minutes: per[i], blocks: [] })) }] }];
  }));
  const model = planModel({ course, topics });
  const u7 = model.units['ml-u7-evaluation'].topics;
  const d = MONDAY;
  const before = model.order.slice(0, model.order.indexOf(u7[0]));
  const E = seed(model, { topics: Object.fromEntries(before.map((id) => [id, { kept: d - 40 }])) });
  const quizKcs = before.filter((id) => model.info[id].mode === 'quiz').flatMap((id) => model.info[id].kcs).slice(0, 9);
  seed(model, { cards: dueCards(quizKcs, d) }, E);
  const p = planDay({ model, E, day: d });
  assert.equal(one(p, 'review').min, 9);
  assert.equal(p.h, 9);
  assert.deepEqual(p.admitted, ['ml-splits-leakage', 'ml-accuracy-lies']);
  assert.equal(kind(p, 'learn').reduce((a, x) => a + x.min, 0), 38);
  assert.equal(one(p, 'set').min, 14);
  assert.equal(p.binding, 'ceiling');
  assert.ok(p.notes.some((n) => /7 KCs|4 \+ 3 KCs > K = 6/.test(n.text)), JSON.stringify(p.notes));
  const k8 = { k_by_D: [{ D: 60, R: '25%', s: 0.4, k: 8 }, { D: 60, R: '15', s: 0.4, k: 8 }] };
  const p8 = planDay({ model, E, day: d, admission: k8 });
  assert.deepEqual(p8.admitted, ['ml-splits-leakage', 'ml-accuracy-lies']);
  assert.equal(p8.binding, 'time', '68 + 23 > 69');
});

test('F16: a deferred review closes admission until Review more clears it', () => {
  const c = synthCourse({ D: 60, units: [keptUnit(10), { id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: keptSpec(10, d), cards: dueCards(keptKcs(10), d, 40) });
  const p = plan(c, E, d);
  assert.equal(one(p, 'review').min, 15);
  assert.equal(p.deferredMin, 5);
  assert.deepEqual(p.admitted, []);
  assert.equal(p.binding, 'closed');
  const more = p.notes.find((n) => n.kind === 'review-more');
  assert.match(more.text, /Review 5 more \(~5 min\) to reopen new topics/);
  E.days[d] ||= { day: d, studied: true, studiedMin: 0, testMin: 0, handsOnMin: 0, D_day: 60, reviewMore: [], keepGoing: [], sittings: [] };
  E.days[d].reviewMore = [{ n: 5, minutes: 5 }];
  const p2 = plan(c, E, d, { reviewMore: 1 });
  assert.equal(p2.deferredMin, 0);
  assert.equal(one(p2, 'review').min, 20);
  assert.ok(p2.admitted.length >= 1, 'admission re-evaluated');
});

test('F18: one 120-minute sitting and two 60-minute sittings give the identical day plan; two sittings make two sets; sitting 2 resumes it', () => {
  const c = synthCourse({ D: 120, units: [{ id: 'u1', topics: [{ id: 'a', n: 2, min: 19 }, { id: 'b', n: 3, min: 25 }, { id: 'c', n: 2, min: 18 }, { id: 'd', n: 2, min: 20 }] }] });
  const d = MONDAY;
  const p1 = plan(c, seed(c.model), d);
  const p2 = plan(c, seed(c.model), d);
  assert.deepEqual(p1.items.map((x) => [x.kind, x.ref, x.min]), p2.items.map((x) => [x.kind, x.ref, x.min]));
  const one120 = sittings(p1, [120]);
  const two60 = sittings(p1, [60, 60]);
  assert.equal(one120.length, 1);
  assert.equal(one120[0].items.filter((x) => x.kind === 'set').length, 1);
  assert.equal(two60.flatMap((s) => s.items).filter((x) => x.kind === 'set').length, 2, 'two sittings make two sets');
  const learned = (ss) => ss.flatMap((s) => s.items).filter((x) => x.kind === 'learn').map((x) => [x.topic, x.min]);
  assert.deepEqual(learned(two60), learned(one120), 'the same topics and minutes');
  assert.ok(two60[1].items.length > 0, 'sitting 2 resumes the plan');
});

test('F24: D_day 30, 12 min of non-exempt reviews, the unit test due → a part of whole contracts ≤ 16 min; analysis tomorrow', () => {
  const c = loadCourse('embeddings-semantic-search', { budget: { daily_min: 30 } });
  const m = c.model;
  const d = MONDAY + 7;
  const u1 = m.units['emb-u1-meaning'].route;
  const other = ['emb-contrastive', 'emb-pooling', 'emb-model-choice', 'emb-chunking', 'emb-ivf', 'emb-hnsw'];
  const kcs = other.flatMap((id) => m.info[id].kcs).slice(0, 12);
  const E = seed(m, { topics: { ...Object.fromEntries(u1.map((id) => [id, { practiced: d - 2 }])), ...Object.fromEntries(other.map((id) => [id, { kept: d - 30 }])) }, cards: dueCards(kcs, d) });
  E.sets.half = { manifest: { id: 'half', scope: { topics: [{ id: 'emb-keyword-gap' }] }, items: [] }, halfway: true, status: 'submitted', day: d - 1 };
  const p = planDay({ model: m, E, day: d });
  const paper = one(p, 'paper');
  assert.equal(one(p, 'review').min, 12);
  assert.ok(paper.min <= 16, `part ${paper.min} ≤ M 16`);
  // these two lessons are understandings (three questions each, no writing); cosine, which ends in writing, waits
  assert.deepEqual(paper.part.map((e) => e.id), ['emb-keyword-gap', 'emb-features']);
  assert.equal(paper.min, 9);
  assert.equal(kind(p, 'analysis').length, 0, 'analysis follows the last part, tomorrow at the earliest');
  assert.ok(p.total <= 30);
});

test('F25: D_day 30, reviews 15, a Lab check pending → not scheduled (13 < 18); longer-day offer after 3 study days; on [Later] it runs right after the debrief and reviews take 10', () => {
  const c = loadCourse('embeddings-semantic-search', { budget: { daily_min: 30 } });
  const m = c.model;
  const other = ['emb-contrastive', 'emb-pooling', 'emb-model-choice', 'emb-chunking', 'emb-ivf', 'emb-hnsw', 'emb-pitfalls'];
  const kcs = other.flatMap((id) => m.info[id].kcs).slice(0, 18);
  let d = MONDAY;
  const E = seed(m, { topics: { 'emb-keyword-gap': { kept: d - 30 }, 'emb-features': { kept: d - 30 }, 'emb-cosine': { practiced: d - 1 }, ...Object.fromEntries(other.map((id) => [id, { kept: d - 30 }])) }, cards: dueCards(kcs, d) });
  E.topics['emb-cosine'].codePracticeDay = d - 1;
  E.topics['emb-cosine'].proof.concept = d - 1;
  E.papers.old = { attempt: 'old', blueprint: 'unit-test@1', status: 'done', doneDay: d - 1, analysisDone: true, meta: { obligation: 'unit:emb-u1-meaning' }, manifest: { topics: [] }, parts: [], flags: [] };
  E.sets.half = { manifest: { id: 'half', scope: { topics: [{ id: 'emb-keyword-gap' }] }, items: [] }, halfway: true, status: 'submitted', day: d - 1 };
  for (let i = 0; i < 3; i++) {
    const p = planDay({ model: m, E, day: d });
    assert.ok(!p.items.some((x) => x.ref === 'lab:emb-cosine'), 'the 18-minute Lab check does not fit 13');
    assert.ok(p.notes.some((n) => /second try needs 18 min in one go/.test(n.text)));
    applyEvent(E, { type: 'plan.day', ts: atDay(d), D_day: p.D_day, items: p.items.map((x) => ({ kind: x.kind, ref: String(x.ref), min: x.min, why: x.why })), deferred_min: p.deferredMin }, m.info);
    d = nextStudyDay(d, m.budget.study);
  }
  const p4 = planDay({ model: m, E, day: d });
  const offer = p4.notes.find((n) => n.kind === 'longer-day');
  assert.match(offer.text, /This needs a longer day \(18 min\): \[Make today 33\] \[Later\]/);
  applyEvent(E, { type: 'later', ts: atDay(d), obligation: 'lab:emb-cosine', t: atDay(d) }, m.info);
  const next = nextStudyDay(d, m.budget.study);
  const p5 = planDay({ model: m, E, day: next });
  assert.equal(one(p5, 'paper').ref, 'lab:emb-cosine');
  assert.equal(one(p5, 'review').min, 10, 'reviews take the remaining 10');
  assert.ok(p5.deferredMin > 0, 'the rest deferred');
  assert.ok(p5.total <= 30);
});

test('F27: D_day 120, a 60-minute sitting done, Keep going → the next topic and its set; reviews are not re-planned', () => {
  const c = synthCourse({ D: 120, units: [keptUnit(3), { id: 'u1', topics: [{ id: 'a', n: 2, min: 19 }, { id: 'b', n: 3, min: 25 }, { id: 'c', n: 2, min: 18 }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: keptSpec(3, d), cards: dueCards(keptKcs(3), d) });
  const p = plan(c, E, d);
  const [s1] = sittings(p, [60, 60]);
  const done = new Set(s1.items.filter((x) => x.kind !== 'set').map((x) => `${x.kind}:${x.ref}`));
  const kg = keepGoing(p, done);
  assert.equal(kg.kind, 'learn');
  assert.ok(kg.items.some((x) => x.kind === 'set'), 'next topic + set');
  assert.ok(!kg.items.some((x) => x.kind === 'review'), 'reviews not re-planned');
});

test('F28: same state at D_day 60 and 120 → admitted(120) ⊇ admitted(60)', () => {
  const c = synthCourse({ D: 60, units: [keptUnit(4), { id: 'u1', topics: [{ id: 'a', n: 1, size: 'micro', min: 8 }, { id: 'b', n: 2, min: 19 }, { id: 'c', n: 3, min: 25 }, { id: 'd', n: 2, min: 18 }] }] });
  const d = MONDAY;
  for (const due of [0, 6, 12]) {
    const E = seed(c.model, { topics: keptSpec(4, d), cards: dueCards(keptKcs(4).slice(0, due), d) });
    const a60 = plan(c, E, d, { D_day: 60 }).admitted, a120 = plan(c, E, d, { D_day: 120 }).admitted;
    assert.ok(a60.every((x) => a120.includes(x)), `${a60} ⊆ ${a120}`);
  }
});

test('F29: D_day 30, R_day 15, 15 min of reviews, next topic 1.3 (36 min, 4 KCs) → first-topic rule: b − h = 10; beats in order up to 10 less a set; the rest next study day', () => {
  const c = loadCourse('embeddings-semantic-search', { budget: { daily_min: 30 } });
  const m = c.model;
  const d = MONDAY;
  const other = ['emb-contrastive', 'emb-pooling', 'emb-model-choice', 'emb-chunking', 'emb-ivf', 'emb-hnsw', 'emb-pitfalls'];
  const kcs = other.flatMap((id) => m.info[id].kcs).filter((k) => m.info[other.find((id) => m.info[id].kcs.includes(k))].mode === 'quiz').slice(0, 15);
  const E = seed(m, { topics: { 'emb-keyword-gap': { practiced: d - 3 }, 'emb-features': { practiced: d - 3 }, ...Object.fromEntries(other.map((id) => [id, { kept: d - 30 }])) }, cards: dueCards(kcs, d) });
  const p = planDay({ model: m, E, day: d });
  assert.equal(p.R_day, 15);
  assert.equal(one(p, 'review').min, 15);
  const learn = one(p, 'learn');
  assert.equal(learn.topic, 'emb-cosine');
  assert.ok(learn.firstTopic);
  const set = one(p, 'set');
  assert.ok(learn.min + (set?.min || 0) <= 10, `${learn.min} + ${set?.min || 0} ≤ 10`);
  assert.ok(learn.min > 0);
  assert.ok(p.total <= 30);
});

test('F30: K = 3 (the control cell), a 4-KC topic first in the day → admitted; a second topic is not', () => {
  const c = synthCourse({ D: 180, units: [{ id: 'u1', topics: [{ id: 'big', size: 'big', n: 4, min: 36 }, { id: 'm', size: 'micro', n: 1, min: 8 }, { id: 'n', n: 2, min: 19 }] }] });
  const K3 = { k_by_D: [{ D: 60, R: '15', s: 0.3, k: 3 }, { D: 60, R: '25%', s: 0.3, k: 3 }] };
  const p = plan(c, seed(c.model), MONDAY, { admission: K3 });
  assert.equal(p.K, 3);
  assert.deepEqual(p.admitted, ['big']);
  assert.equal(p.binding, 'ceiling');
});

test('F32: 120 × 4, s 0.40 (s × M14 = 384), owed ≈ 320 with unit N awaiting its test, next unit Σ e ≈ 76 → not opened; Today says why', () => {
  const units = [
    { id: 'u1', topics: [1, 2, 3, 4, 5].map((i) => ({ id: `big${i}`, size: 'big', n: 4, min: 36, mode: 'code' })).concat([{ id: 'q1', n: 3, min: 25 }]) },
    { id: 'u2', topics: [{ id: 'x1', size: 'big', n: 4, min: 36 }, { id: 'x2', size: 'big', n: 4, min: 36 }, { id: 'x3', n: 2, min: 19, mode: 'prediction' }, { id: 'x4', n: 2, min: 19, mode: 'prediction' }] },
  ];
  const c = synthCourse({ D: 120, units });
  const d = MONDAY;
  const E = seed(c.model, { topics: Object.fromEntries(c.model.units.u1.topics.map((id) => [id, { practiced: d }])) });
  for (const id of c.model.units.u1.topics) if (c.model.info[id].mode === 'code') E.topics[id].codePracticeDay = d;
  const g = guardCheck(c.model, E, d, 120, 'x1');
  assert.equal(Math.round(g.budget), 384);
  assert.ok(Math.abs(g.owed - 320) < 4, `owed ${g.owed}`);
  assert.ok(Math.abs(g.sumE - 76) < 1, `Σe ${g.sumE}`);
  assert.equal(g.ok, false);
  assert.match(g.text, /^Next unit waits for Unit u1's test: evidence 39\d(\.\d)? > 384$/);
  const p = plan(c, E, d);
  assert.deepEqual(p.admitted, []);
  assert.equal(p.binding, 'guard');
  assert.equal(p.guard, g.text);
});

test('F36: standing D 180 (R 45), Today 30, 40 min of reviews due → R_day 15: 15 reviewed, 25 deferred, admission closed, a due one-topic contract (≤ 13) runs; Σ ≤ 30', () => {
  const c = synthCourse({ D: 180, units: [keptUnit(20), { id: 'u1', topics: [{ id: 't', n: 3, min: 25 }] }, { id: 'u2', topics: [{ id: 'z' }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: { ...keptSpec(20, d), t: { practiced: d - 1 } }, cards: dueCards(keptKcs(20), d) });
  assert.equal(c.model.budget.R, 45);
  assert.equal(rDay(45, 30), 15);
  const p = plan(c, E, d, { D_day: 30 });
  assert.equal(p.R_day, 15);
  assert.equal(one(p, 'review').min, 15);
  assert.equal(p.deferredMin, 25);
  assert.deepEqual(p.admitted, []);
  const paper = one(p, 'paper');
  assert.ok(paper && paper.min <= 13, 'one-topic contract');
  assert.ok(p.total <= 30);
  const covered = new Set([...one(p, 'review').kcs, ...p.deferred, ...paper.part.flatMap((e) => e.kcs)]);
  assert.ok(keptKcs(20).every((k) => covered.has(k)), 'every due KC reviewed, test-covered or deferred');
});

test('F37: D_day 30 with carried analysis 7, an earlier halfway check (8), debrief 2, 15 min of reviews → 2 + 7 + 8 + 13 = 30; 2 deferred; admission closed', () => {
  const c = synthCourse({ D: 30, units: [keptUnit(8), { id: 'u1', halfway_after: 2, topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'e' }] }] });
  const d = MONDAY + 3;
  const E = seed(c.model, {
    topics: { ...keptSpec(8, d), a: { practiced: d - 3 }, b: { practiced: d - 3 } },
    cards: dueCards(keptKcs(8).slice(0, 15), d),
    papers: [{ attempt: 'old', kind: 'weekly', status: 'done', doneDay: d - 1, day: d - 1, parts: [{ topics: [], minutes: 26, submittedDay: d - 1 }], manifest: { topics: [] }, meta: {} }],
  });
  const p = plan(c, E, d);
  assert.equal(one(p, 'debrief').min, 2);
  assert.equal(one(p, 'analysis').min, 7);
  assert.equal(one(p, 'halfway').min, 8);
  assert.equal(one(p, 'review').min, 13);
  assert.equal(p.deferredMin, 2);
  assert.deepEqual(p.admitted, []);
  assert.equal(p.total, 30);
});

test('F38: the guard counts r once: two six-MCQ Retained contracts owe 17.647; their booked weekly recall adds only 19 − 17.647 = 1.353', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'p', n: 3, min: 25 }, { id: 'q', n: 3, min: 25 }, { id: 'r', n: 3, min: 25 }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: { p: { practiced: d - 12, proof: d - 10 }, q: { practiced: d - 12, proof: d - 10 } } });
  assert.ok(Math.abs(owedOf(c.model, E).owed - 17.647) < 0.001);
  const ob = { cls: 'room', dueDay: d, entries: [{ id: 'p', qualification: 'retained', kcs: [] }, { id: 'q', qualification: 'retained', kcs: [] }] };
  assert.ok(Math.abs(bookedOf(c.model, E, d, [ob]) - 1.353) < 0.001);
});

test('F41: the hands-on floor is kept from new topics; trailing surplus zeroes it; a D 60 paper day leaves 3 of 6 and the shortfall is not carried', () => {
  const c = synthCourse({ D: 120, units: [{ id: 'u1', topics: [{ id: 'a', n: 2, min: 19 }, { id: 'b', n: 3, min: 25 }, { id: 'c', n: 2, min: 18 }, { id: 'd', n: 3, min: 25 }, { id: 'e', n: 3, min: 25 }] }] });
  const d = MONDAY + 14;
  const p = plan(c, seed(c.model), d);
  assert.equal(p.h, 12);
  const used = p.items.filter((x) => !['hands-on'].includes(x.kind)).reduce((a, x) => a + x.min, 0);
  assert.ok(used <= 120 - 12, 'admission stops at b − 12');
  assert.match(one(p, 'hands-on').why, /^hands-on floor 12.*Lab first/);
  const days = {};
  for (let i = 1; i <= 13; i++) days[d - i] = { studiedMin: 0, handsOnMin: 0 };
  days[d - 1] = { studiedMin: 420, handsOnMin: 62 };
  days[d - 3] = { studiedMin: 420, handsOnMin: 62 };
  const E2 = seed(c.model, { days });
  assert.equal(handsOnFloor(E2, d, 120), 0, '840 studied, 124 hands-on: surplus 40 → h = 0');
  const E3 = seed(c.model, { days: { [d - 1]: { studiedMin: 57, handsOnMin: 3 } } });
  assert.equal(handsOnFloor(E3, d, 60), 6, 'next D 60 day: h = 6, not 9');
});

test('F11: unit N test pending and N+1 done → N+2 not admitted unless "Study anyway"', () => {
  const c = synthCourse({ D: 120, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }, { id: 'u2', topics: [{ id: 'd' }, { id: 'e' }, { id: 'f' }] }, { id: 'u3', topics: [{ id: 'g' }, { id: 'h' }, { id: 'i' }] }] });
  const d = MONDAY;
  const spec = { topics: Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [id, { practiced: d - 1 }])) };
  const E = seed(c.model, spec);
  for (const id of ['d', 'e', 'f']) Object.assign(E.topics[id], { proof: { concept: d - 1, code: null }, firstProofDay: d - 1, fullProofDay: d - 1 });
  E.papers.u2 = { attempt: 'u2', kind: 'unit', status: 'done', doneDay: d - 1, meta: { obligation: 'unit:u2' }, parts: [], manifest: { topics: [] }, voided: new Set(), graded: {} };
  const p = plan(c, E, d);
  assert.ok(!p.admitted.includes('g'));
  assert.ok(p.notes.some((n) => n.kind === 'debt' && /Unit u1's test is pending/.test(n.text)));
  E.overrides.push({ op: 'study-anyway', topic: 'g', day: d, why: 'learner' });
  const p2 = plan(c, E, d);
  assert.ok(p2.admitted.includes('g'), 'Study anyway overrides the debt rule (logged)');
});

test('F14: 12 days away with 3 overdue obligations → one test offer; no new topic until a day ends with nothing deferred', () => {
  const units = [{ id: 'u1', topics: [{ id: 'a', mode: 'code', n: 3, min: 25 }, { id: 'b', mode: 'code', n: 3, min: 25 }, { id: 'c' }] }, { id: 'u2', topics: [{ id: 'd' }, { id: 'e' }, { id: 'f' }] }];
  const c = synthCourse({ D: 180, units });
  const d = MONDAY + 14;
  const E = seed(c.model, { topics: { a: { practiced: d - 13 }, b: { practiced: d - 13 }, c: { practiced: d - 13 } }, days: { [d - 13]: { D_day: 180, studiedMin: 100 } } });
  E.topics.a.codePracticeDay = d - 13; E.topics.b.codePracticeDay = d - 13;
  // tested by the old rule, so the two code checks stand apart and lesson c still owes its one more go
  E.topics.a.proof.concept = d - 13; E.topics.b.proof.concept = d - 13;
  E.papers.old = { attempt: 'old', blueprint: 'unit-test@1', status: 'done', doneDay: d - 13, analysisDone: true, meta: { obligation: 'unit:u1' }, manifest: { topics: [] }, parts: [], flags: [] };
  assert.deepEqual(obligations(c.model, E, d).list.map((o) => o.id).filter((x) => !x.startsWith('weekly')), ['lab:a', 'lab:b', 'retest:c'], '2 code checks + 1 retest overdue');
  const p = plan(c, E, d);
  assert.ok(p.welcomeBack);
  assert.equal(kind(p, 'paper').length, 1, 'one test offer');
  assert.deepEqual(p.admitted, []);
  E.days[d] = { day: d, studied: true, studiedMin: 60, testMin: 0, handsOnMin: 0, D_day: 180, plan: { items: [] }, deferredMin: 0 };
  const p2 = plan(c, E, nextStudyDay(d, c.model.budget.study));
  assert.ok(!p2.welcomeBack, 'a day ended with nothing deferred');
});

test('F21: Survey unit with an unstudied recommended topic → its test is due once the must topics are Practiced; Deep waits for optional route topics', () => {
  const mk = (depth) => synthCourse({ D: 60, depth, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'r', tier: 'recommended' }, { id: 'o', tier: 'optional' }] }] });
  const d = MONDAY + 3;
  const survey = mk('survey');
  const E = seed(survey.model, { topics: { a: { practiced: d - 1 }, b: { practiced: d - 1 } } });
  assert.ok(obligations(survey.model, E, d).list.some((o) => o.kind === 'unit'));
  const deep = mk('deep');
  const E2 = seed(deep.model, { topics: { a: { practiced: d - 1 }, b: { practiced: d - 1 }, r: { practiced: d - 1 } } });
  assert.ok(!obligations(deep.model, E2, d).list.some((o) => o.kind === 'unit'), 'Deep waits for the optional route topic');
});

test('F23: topic 3 of 5 Practiced today → the halfway check is planned tomorrow; today ≤ D_day', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'e' }, { id: 'f' }] }] });
  const d = MONDAY;
  const E = seed(c.model, { topics: { a: { practiced: d - 3 }, b: { practiced: d - 3 }, c: { practiced: d } } });
  const today = plan(c, E, d);
  assert.equal(kind(today, 'halfway').length, 0);
  assert.ok(today.total <= 60);
  const tomorrow = plan(c, E, nextStudyDay(d, c.model.budget.study));
  assert.equal(one(tomorrow, 'halfway').min, 8);
  assert.deepEqual(one(tomorrow, 'halfway').topics, ['a', 'b', 'c']);
});

test('pace line follows §6.3 (estimate): ≈ 1.8 then ≈ 1.4 topics a study day at 120 min, time binds', () => {
  const p = paceLine(120, 30, 0.4, 8);
  assert.equal(p.month1, 1.8);
  assert.equal(p.sustained, 1.4);
  assert.equal(p.binds, 'time');
  assert.equal(paceLine(90, 23, 0.4).month1, 1.4);
  assert.equal(paceLine(180, 45, 0.4, 8).sustained, 2.1);
});

test('K comes from admission.json: pre-gate 6; D below 60 uses K(60)', () => {
  const adm = readJson('framework/admission.json');
  assert.equal(kFor(null, 30, 15), 6);
  assert.equal(kFor({ k_by_D: [] }, 120, 30), 6);
  assert.equal(kFor(adm, 30, 15), adm.k_by_D.find((r) => r.D === 60 && r.R === '15').k);
  assert.equal(kFor({ k_by_D: [{ D: 60, R: '15', k: 7 }, { D: 120, R: '25%', k: 9 }, { D: 120, R: '15', k: 8 }] }, 30, 15), 7);
  assert.equal(kFor({ k_by_D: [{ D: 60, R: '15', k: 7 }, { D: 120, R: '25%', k: 9 }, { D: 120, R: '15', k: 8 }] }, 150, 38), 9);
});
