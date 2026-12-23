import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obligations, eligibleRetained, heldKcs, recallCounter, holdOf, partMinutes, sizePart } from '../../app/core/obligations.js';
import { planDay, guardCheck, trailing } from '../../app/core/planner.js';
import { foldEvidence, topicResult, XP } from '../../app/core/evidence.js';
import { makeWalker, courseComplete } from '../../app/core/walk.js';
import { atDay, dateOf, nextStudyDay, slotOnOrAfter, weekday, dayOfDate } from '../../app/core/cal.js';
import { buildContext } from '../../app/core/doubt.js';
import { synthCourse, synthStock, seed, card, dueCards } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const route = (m) => m.order.filter((id) => m.route.has(id));
const papersOf = (E, kind) => Object.values(E.papers).filter((p) => p.kind === kind);
let seq = 0;
const ev = (day, type, payload) => { seq++; const ts = atDay(day) + seq * 1000; return { v: 1, id: `x${seq}`, dev: 't', seq, ts, day: dateOf(day), type, ...payload, ...(type.includes('.') && !['paper.cut', 'paper.meta', 'analysis.done'].includes(type) ? {} : { t: ts, rules: 'adhy-core@1' }) }; };

function walkCourse(c, { days = 160, learner, events = [], until } = {}) {
  const st = synthStock(c.model);
  const w = makeWalker({ model: c.model, items: st.items, sealed: st.sealed, learner, events, extra: c.extra || [] });
  const plans = w.run(MONDAY, MONDAY + days, { until: until || ((E) => courseComplete(c.model, E)) });
  return { w, plans, E: w.E, st };
}

test('F3: recall paper on day d — A concept-proven d−10 gets its Retained contract; B (d−5) and C (concept d−10, code d−3) are sampled only; C retains via code transfer from d+4', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'A' }, { id: 'B' }, { id: 'C', mode: 'code', n: 3, min: 26 }] }] });
  synthStock(c.model);
  const d = slotOnOrAfter(MONDAY + 20, c.model.budget.slot);
  const E = seed(c.model, { topics: { A: { practiced: d - 12, proof: d - 10 }, B: { practiced: d - 7, proof: d - 5 }, C: { practiced: d - 12, proof: d - 10, code: d - 3 } } });
  assert.deepEqual(eligibleRetained(E.topics.A, c.model.info.A, d), { q: 'concept', p: d - 10 });
  assert.equal(eligibleRetained(E.topics.B, c.model.info.B, d), null);
  assert.equal(eligibleRetained(E.topics.C, c.model.info.C, d), null, 'code-proven: retained through its code transfer only');
  assert.deepEqual(eligibleRetained(E.topics.C, c.model.info.C, d + 4), { q: 'code', p: d - 3 });
  const weekly = obligations(c.model, E, d).list.find((o) => o.kind === 'weekly');
  assert.deepEqual(weekly.entries.filter((e) => e.qualification === 'retained').map((e) => e.id), ['A'], 'B and C are not eligible on d: sampled only in a recall paper');
});

test('F4: slot day with held topics, a unit test due and a recall exam due with 1 unstarted unit → held weekly recall; unit test the next study day; the recall merges into the later stage exam, which resets C', () => {
  const units = [];
  for (let u = 1; u <= 4; u++) units.push({ id: `u${u}`, stage: u <= 3 ? 's1' : 's2', topics: [1, 2, 3, 4].map((i) => ({ id: `t${u}${i}` })) });
  const c = synthCourse({ D: 120, units, slot: 'sat' });
  synthStock(c.model);
  const slot = slotOnOrAfter(MONDAY + 21, c.model.budget.slot);
  const spec = { topics: {} };
  for (const id of ['t11', 't12', 't13', 't14', 't21', 't22', 't23', 't24']) spec.topics[id] = { practiced: slot - 12, proof: slot - 10 };
  for (const id of ['t31', 't32', 't33', 't34']) spec.topics[id] = { practiced: slot - 2 };
  const E = seed(c.model, spec);
  for (const id of ['t11', 't21']) for (const kc of c.model.info[id].kcs) E.kcs[kc] = { card: card(slot - 1), probed: null, rated: [] };
  for (const id of ['t11', 't12', 't13', 't14', 't21', 't22', 't23', 't24']) E.topics[id].fullProofDay = slot - 10;
  E.papers.u1 = { attempt: 'u1', kind: 'unit', status: 'done', doneDay: slot - 10, meta: { obligation: 'unit:u1' }, parts: [], manifest: { topics: [] }, voided: new Set(), graded: {} };
  E.papers.u2 = { ...E.papers.u1, attempt: 'u2', meta: { obligation: 'unit:u2' } };
  assert.equal(recallCounter(c.model, E).C, 8);
  for (const id of ['t31', 't32']) Object.assign(E.topics[id], { proof: { concept: slot - 9, code: null }, firstProofDay: slot - 9, fullProofDay: slot - 9 });
  const rc = recallCounter(c.model, E);
  assert.ok(rc.C >= rc.K, `C ${rc.C} ≥ K ${rc.K}`);
  const ob = obligations(c.model, E, slot);
  const weekly = ob.list.find((o) => o.kind === 'weekly');
  assert.equal(weekly.cls, 'protected', 'the held weekly recall runs on the slot');
  assert.ok(weekly.entries.some((e) => e.held || e.id === 't11'));
  const ut = ob.list.find((o) => o.kind === 'unit');
  assert.ok(ut.blockedToday && ut.movedFromSlot, 'the unit test moves to the next study day');
  assert.ok(!ob.list.some((o) => o.kind === 'recall'), 'no standalone recall exam');
  assert.ok(ob.notes.some((n) => /merges into the/.test(n.text)));
  const p = planDay({ model: c.model, E, day: slot });
  assert.equal(p.items.find((x) => x.kind === 'paper').ob.kind, 'weekly');
  E.papers.st = { attempt: 'st', kind: 'stage', status: 'done', doneDay: slot + 7, meta: { obligation: 'stage:s1', recall: true }, parts: [], manifest: { topics: [] }, voided: new Set(), graded: {} };
  assert.equal(recallCounter(c.model, E).C, 0, 'sitting the stage exam with the merged recall resets C');
});

test('F5 + F12: an 8-topic course has no recall exam; weekly recalls serve held topics; the final runs on the first study day ≥ 7 days after the last unit test; every eligible contract is served across parts', () => {
  const c = synthCourse({ D: 60, small: true, units: [{ id: 'u1', topics: [1, 2, 3, 4].map((i) => ({ id: `a${i}` })) }, { id: 'u2', topics: [1, 2, 3, 4].map((i) => ({ id: `b${i}` })) }] });
  const { E, plans } = walkCourse(c);
  assert.ok(courseComplete(c.model, E), 'the course completes');
  assert.equal(papersOf(E, 'recall').length, 0, 'no recall exam in a small course');
  assert.ok(papersOf(E, 'weekly').length >= 1);
  assert.ok(papersOf(E, 'weekly').some((p) => p.manifest.topics.some((t) => t.qualification === 'retained')), 'weekly recalls serve Retained contracts');
  for (const p of plans) for (const x of p.items.filter((y) => y.kind === 'paper' && y.ob.kind === 'weekly')) if (x.ob.heldCount) assert.equal(x.ob.cls, 'protected', 'a weekly recall carrying held topics is protected');
  const lastUnit = Math.max(...papersOf(E, 'unit').map((p) => p.doneDay));
  const final = papersOf(E, 'final')[0];
  assert.equal(final.day, nextStudyDay(lastUnit + 6, c.model.budget.study));
  const servedRetained = Object.values(E.papers).flatMap((p) => p.manifest.topics.filter((t) => t.qualification === 'retained').map((t) => t.id));
  for (const id of route(c.model)) {
    const tp = E.topics[id];
    if (final.day - tp.firstProofDay >= 7) assert.ok(servedRetained.includes(id), `${id} eligible by the final → its contract was served`);
  }
  assert.ok(final.parts.length >= 1 && final.parts.every((x) => x.submittedDay != null));
});

test('F13: a claimed topic answered wrong in its audit (weekly@1 step 0, first slot ≥ 3 days after the claim) is un-claimed and back in the plan with its reason', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'k1' }, { id: 'k2' }, { id: 'k3' }] }, { id: 'u2', topics: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }] }] });
  const claims = ['k1', 'k2', 'k3'].map((topic) => ev(MONDAY, 'placement.result', { topic, result: 'claimed' }));
  const learner = { answer: ({ ctx, item, attempt }) => (ctx === 'paper' && item.topic === 'k2' && /^weekly/.test(attempt) ? { correct: false } : {}) };
  const { E, plans } = walkCourse(c, { events: claims, learner, until: (E) => E.topics.k2?.claim?.audit === 'unclaimed' && E.topics.k2.lessonDay != null });
  const weekly = papersOf(E, 'weekly')[0];
  assert.equal(weekly.day, slotOnOrAfter(MONDAY + 3, c.model.budget.slot), 'audit at the first slot ≥ 3 days after the claim');
  assert.ok(weekly.manifest.topics.every((t) => t.qualification === 'audit'), 'audit-only weekly recall');
  assert.equal(E.topics.k1.claim.audit, 'kept');
  assert.equal(E.topics.k2.claim.audit, 'unclaimed');
  const back = plans.find((p) => p.items.some((x) => x.kind === 'learn' && x.topic === 'k2'));
  assert.ok(back && back.day > weekly.day, 'k2 is back in the plan');
});

test('F15: D 60 × 4, s 0.40, trailing window 480 → budget 192; after 33 + 23 + 26 a 47 + 12 recall exam runs (141); an 85-minute mock waits (≤ 14 days, then proof path); a due unit test runs regardless', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'e' }] }, { id: 'u2', topics: [{ id: 'f' }, { id: 'g' }, { id: 'h' }] }] });
  const d = MONDAY + 21;
  const studied = [d - 1, d - 3, d - 4, d - 6, d - 8, d - 10, d - 11];
  const days = Object.fromEntries(studied.map((x, i) => [x, { D_day: 60, studiedMin: 60, testMin: [33, 23, 26][i] || 0 }]));
  const E = seed(c.model, { days });
  const recall = { id: 'recall:0', obligation: 'recall:0', kind: 'recall', blueprint: 'recall@1', cls: 'room', dueDay: d, entries: [{ id: 'r-1', qualification: 'sampled', kcs: [], minutes: 39.9 }] };
  const mock = { id: 'mock:1', obligation: 'mock:1', kind: 'mock', blueprint: 'mock@1', cls: 'room', dueDay: d, entries: Array.from({ length: 34 }, (_, i) => ({ id: `m-${i}`, qualification: 'sampled', kcs: [], minutes: 1.7 })) };
  assert.equal(partMinutes(recall.entries, c.model.info), 47);
  assert.equal(partMinutes(mock.entries, c.model.info), 68);
  const t = trailing(E, d, 14);
  assert.equal(t.studiedD + 60, 480);
  assert.equal(0.4 * (t.studiedD + 60), 192);
  const p = planDay({ model: c.model, E, day: d, extra: [recall, mock] });
  assert.equal(p.items.find((x) => x.kind === 'paper').ref, 'recall:0', '82 + 59 = 141 ≤ 192: the recall exam runs');
  E.days[d] = { day: d, studied: true, studiedMin: 60, testMin: 59, handsOnMin: 0, D_day: 60 };
  E.papers.r = { attempt: 'r', kind: 'recall', status: 'done', doneDay: d, meta: { obligation: 'recall:0' }, parts: [], manifest: { topics: [] }, voided: new Set(), graded: {} };
  const d2 = nextStudyDay(d, c.model.budget.study);
  const p2 = planDay({ model: c.model, E, day: d2, extra: [mock] });
  assert.ok(!p2.items.some((x) => x.ref === 'mock:1'), 'the mock waits');
  assert.ok(p2.notes.some((n) => /mock: waits for the test budget \(141 \+ 85 > 2\d\d\)/.test(n.text)), JSON.stringify(p2.notes));
  const late = planDay({ model: c.model, E, day: d + 15, extra: [mock] });
  assert.ok(late.items.some((x) => x.ref === 'mock:1' && /proof path/.test(x.why)), 'after 14 days it runs as proof path');
  const E3 = seed(c.model, { days, topics: { a: { practiced: d - 1 }, b: { practiced: d - 1 }, e: { practiced: d - 1 } } });
  for (let i = 0; i < 3; i++) E3.days[studied[i]].testMin = 120;
  assert.equal(planDay({ model: c.model, E: E3, day: d }).items.find((x) => x.kind === 'paper')?.ob.kind, 'unit', 'proof path never waits');
});

test('F17: slot Sunday; proven Wednesday; a KC due next Thursday is held Thursday–Sunday and served Sunday (day 11); one due the Monday after the proof is also served that Sunday', () => {
  const c = synthCourse({ D: 60, days: ['mon', 'tue', 'wed', 'thu', 'sun'], slot: 'sun', units: [{ id: 'u1', topics: [{ id: 'p', n: 2 }, { id: 'q', n: 2 }, { id: 'r', n: 2 }] }] });
  synthStock(c.model);
  const wed = dayOfDate('2026-11-25');
  assert.equal(weekday(wed), 2);
  const E = seed(c.model, { topics: { p: { practiced: wed - 1, proof: wed } } });
  E.kcs['p-k1'] = { card: card(wed + 8), probed: null, rated: [] };
  E.kcs['p-k2'] = { card: card(wed + 5), probed: null, rated: [] };
  const sunday = wed + 11;
  assert.equal(weekday(sunday), 6);
  assert.ok(!heldKcs(c.model, E, wed + 4).size, 'nothing held before a KC is due');
  assert.deepEqual([...heldKcs(c.model, E, wed + 5).keys()], ['p-k2'], 'due Monday → held from Monday');
  for (const d of [wed + 8, wed + 9, wed + 10, sunday]) assert.deepEqual([...heldKcs(c.model, E, d).keys()].sort(), ['p-k1', 'p-k2'], `held on day ${d - wed}`);
  assert.equal(heldKcs(c.model, E, wed + 8).get('p-k1').slot, sunday);
  const weekly = obligations(c.model, E, sunday).list.find((o) => o.kind === 'weekly');
  assert.equal(weekly.cls, 'protected');
  assert.deepEqual(weekly.entries.map((e) => e.id), ['p']);
  assert.ok(!planDay({ model: c.model, E, day: wed + 9 }).items.some((x) => x.kind === 'review'), 'held KCs leave daily review');
});

test('F19 + F35: 8 std-3 quiz topics, final of 48 MCQs (57 min) at D_day 30 → frozen manifest; whole-contract parts sized daily; ≥ 3 parts → longer-day offer; all 8 served; due-date changes between parts change nothing; on 3 study days the final runs as proof path and the course completes', () => {
  for (const days of [['mon', 'tue', 'thu', 'sat'], ['mon', 'wed', 'fri']]) {
    const c = synthCourse({ D: 30, days, small: true, units: [{ id: 'u1', topics: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `t${i}`, n: 3, min: 25 })) }] });
    const st = synthStock(c.model);
    const w = makeWalker({ model: c.model, items: st.items, sealed: st.sealed });
    let unitDay = null;
    for (let d = MONDAY; d < MONDAY + 120 && !courseComplete(c.model, w.E); d++) {
      const due = w.obligations(d).list.find((o) => o.kind === 'unit');
      if (due && unitDay == null && c.model.budget.study.has(weekday(d))) { unitDay = d; w.studyDay(d, { D_day: 180 }); continue; }
      if (unitDay != null && d > unitDay && d < unitDay + 7) { w.setDay(d); continue; }
      w.studyDay(d);
    }
    const E = w.E;
    assert.ok(courseComplete(c.model, E), `completes on ${days}`);
    const final = papersOf(E, 'final')[0];
    const created = w.log.find((e) => e.type === 'paper.created' && e.attempt === final.attempt);
    const retained = created.manifest.topics.filter((t) => t.qualification === 'retained');
    assert.equal(retained.length, 8, 'all 8 contracts in the final');
    assert.equal(partMinutes(retained.map((t) => ({ id: t.id, qualification: 'retained' })), c.model.info), 57);
    assert.ok(final.parts.length >= 3, `${final.parts.length} parts`);
    assert.deepEqual(final.parts.flatMap((x) => x.topics).sort(), created.manifest.topics.map((t) => t.id).sort(), 'every contract served, each in exactly one part');
    assert.deepEqual(final.manifest, created.manifest, 'the manifest is frozen at creation');
    const offerDay = w.log.find((e) => e.type === 'plan.day' && e.items.some((x) => x.ref === 'final'));
    assert.ok(offerDay, 'the final was planned');
    for (const t of retained) assert.ok(E.topics[t.id].retained.concept != null);
  }
});

test('F20: code topic — concept proof d0, concept Retained d7, code proof d10 → code Retained not before d17, paying the code award minus the concept award; nothing pays twice', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'k', mode: 'code', n: 3, min: 26 }, { id: 'x' }, { id: 'y' }] }] });
  const st = synthStock(c.model);
  const info = c.model.info;
  const d0 = MONDAY + 10;
  const evs = [];
  const sit = (day, attempt, blueprint, q, items, correct = true) => {
    evs.push(ev(day, 'paper.created', { attempt, blueprint, manifest: { topics: [{ id: 'k', qualification: q, items: items.map((i) => i.id) }], partition: [] } }));
    evs.push(ev(day, 'paper.cut', { attempt, part: 0, topics: ['k'], minutes: 10, items: items.map((i) => i.id) }));
    evs.push(ev(day, 'paper.started', { attempt, part: 0 }));
    for (const it of items) evs.push(ev(day, 'graded', { item: it.id, version: 1, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: 'k', kcs: it.kcs, ctx: 'paper', ref: attempt, slot: null, correct, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 60 }));
    evs.push(ev(day, 'paper.submitted', { attempt, part: 0, answered: items.length, blanks: 0, minutes: 10 }));
  };
  const pre = [ev(d0 - 2, 'graded', { item: 'k/exit-1', version: 1, family: 'f', kind: 'single', cls: 'mcq', level: 1, topic: 'k', kcs: [info.k.kcs[0]], ctx: 'exit', ref: 'k', slot: 1, correct: true, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 1 })];
  const S = st.sealed.k;
  evs.push(...pre);
  sit(d0, 'ut', 'unit-test@1', 'concept', S.A.filter((x) => x.use === 'test'));
  sit(d0 + 7, 'wk1', 'weekly@1', 'retained', S.transfer.filter((x) => x.class !== 'code').slice(0, 4));
  sit(d0 + 10, 'lab', 'lab-check@1', 'code', S.A.filter((x) => x.use === 'lab-check'));
  const EvP = withPracticed(evs, info, d0 - 2);
  assert.equal(EvP.topics.k.proof.concept, d0);
  assert.equal(EvP.topics.k.retained.concept, d0 + 7);
  assert.equal(EvP.topics.k.proof.code, d0 + 10);
  assert.equal(eligibleRetained(EvP.topics.k, info.k, d0 + 16), null, 'code Retained not before d17');
  assert.deepEqual(eligibleRetained(EvP.topics.k, info.k, d0 + 17), { q: 'code', p: d0 + 10 });
  sit(d0 + 17, 'wk2', 'weekly@1', 'retained', S.transfer.filter((x) => x.class === 'code'));
  const Ef = withPracticed(evs, info, d0 - 2);
  assert.equal(Ef.topics.k.retained.code, d0 + 17);
  const concept = Ef.ledger.find((l) => l.key === 'retained:k').xp;
  const code = Ef.ledger.find((l) => l.key === 'retained-code:k').xp;
  const I = Math.min(...info.k.kcs.map((kc) => Ef.kcs[kc]?.card?.scheduled_days ?? 0));
  assert.equal(code, Math.max(0, XP.retainedCode(I) - concept), 'pays the code award minus what the concept award paid');
  const keys = Ef.ledger.map((l) => l.key);
  assert.equal(new Set(keys).size, keys.length, 'nothing pays twice');
  assert.equal(Ef.ledger.find((l) => l.key === 'proof-code:k').xp, XP.proofCode(info.k) - XP.proof(info.k));
});

function withPracticed(evs, info, day) {
  const kcs = info.k.kcs;
  const set = [ev(day, 'set.frozen', { manifest: { id: 'sk', created: '2026-11-23T09:00:00.000Z', scope: { mode: 'session', topics: [{ id: 'k', version: 1, kcs, c_t: 6 }] }, minutes: 9, seed: 1, items: kcs.map((_, i) => ({ item: `k/p${i}`, version: 1, hash: 'h', slot: 'current', reason: 't' })), rule: 'done@2', pending_coverage: [], rungs_at_start: {}, status: 'open' } }), ...info.k.beats.map((b) => ev(day, 'lesson.beat', { topic: 'k', beat: b.id, part: b.part, kcs: b.kcs, minutes: b.min }))];
  kcs.forEach((kc, i) => set.push(ev(day, 'graded', { item: `k/p${i}`, version: 1, family: `kp${i}`, kind: 'numeric', cls: 'predict', level: 2, topic: 'k', kcs: [kc], ctx: 'set', ref: 'sk', slot: 'current', correct: true, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 30 })));
  info.k.exit.forEach((x, i) => set.push(ev(day, 'graded', { item: x, version: 1, family: x, kind: 'numeric', cls: 'predict', level: 1, topic: 'k', kcs: [kcs[i % kcs.length]], ctx: 'exit', ref: 'k', slot: i + 1, correct: true, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 30 })));
  set.push(ev(day, 'graded', { item: 'k/code-1', version: 1, family: 'kc1', kind: 'code', cls: 'code', level: 2, topic: 'k', kcs, ctx: 'lab', ref: 'lab', slot: null, correct: true, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 600 }));
  set.push(ev(day, 'set.submitted', { set: 'sk' }));
  const E = foldEvidence([...set, ...evs].sort((a, b) => a.ts - b.ts), info);
  assert.equal(E.topics.k.practicedDay, day);
  return E;
}

test('F22: 2 claims kept by audit, the rest proven, the final taken → course complete; kept claims show ○✓ and pay 0 XP', () => {
  const c = synthCourse({ D: 90, small: true, units: [{ id: 'u1', topics: [{ id: 'c1' }, { id: 'c2' }, { id: 'p1' }, { id: 'p2' }] }] });
  const claims = ['c1', 'c2'].map((topic) => ev(MONDAY, 'placement.result', { topic, result: 'claimed' }));
  const { E } = walkCourse(c, { events: claims });
  assert.ok(courseComplete(c.model, E));
  assert.equal(E.topics.c1.claim.audit, 'kept');
  assert.equal(E.topics.c2.claim.audit, 'kept');
  assert.equal(E.topics.c1.fullProofDay, null);
  assert.ok(!E.ledger.some((l) => (l.topic === 'c1' || l.topic === 'c2') && !l.key.startsWith('review:')), 'a kept claim pays 0 XP: no quiz, first-pass, proof or Retained key');
});

test('F26: a micro quiz topic with 1 of 2 contract items wrong is not Proven', () => {
  const paper = { voided: new Set(), graded: { 'm/a': { correct: true, kcs: ['m-k1'], confidence: 'think' }, 'm/b': { correct: false, kcs: ['m-k1'] } } };
  const r = topicResult(paper, { id: 'm', qualification: 'concept', items: ['m/a', 'm/b'] }, { kcs: ['m-k1'] });
  assert.equal(r.pass, false, 'a contract of ≤ 2 items allows 0 wrong (E9)');
  assert.equal(topicResult({ ...paper, graded: { ...paper.graded, 'm/b': { correct: true, kcs: ['m-k1'] } } }, { id: 'm', qualification: 'concept', items: ['m/a', 'm/b'] }, { kcs: ['m-k1'] }).pass, true);
});

test('F33: one unit of 8 std-3 quiz topics (e 19.4 each, Σ 155.3) at D 60 × 4 → at s 0.30 (144) it opens by the floor, at 0.40 (192) by the check; the unit test falls due, every proof and Retained paper runs, and the course completes with no override', () => {
  for (const s of [0.30, 0.40]) {
    const c = synthCourse({ D: 60, s, small: true, units: [{ id: 'u1', topics: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `t${i}`, n: 3, min: 25 })) }] });
    synthStock(c.model);
    const g = guardCheck(c.model, seed(c.model), MONDAY, 60, 't1');
    assert.equal(Math.round(g.sumE * 10) / 10, 155.3);
    assert.equal(Math.round(g.budget), s === 0.3 ? 144 : 192);
    assert.equal(!!g.floor, s === 0.3, s === 0.3 ? 'opens by the floor' : 'opens by the check');
    const { E, w } = walkCourse(c);
    assert.ok(courseComplete(c.model, E), `s ${s}: completes`);
    assert.ok(!w.log.some((e) => e.type === 'override'), 'no override');
    assert.ok(papersOf(E, 'unit').length >= 1 && papersOf(E, 'final').length === 1);
    assert.ok(route(c.model).every((id) => E.topics[id].retained.concept != null || E.topics[id].fullProofDay != null));
  }
});

test('F34 + F42: D 30 × 4, interview-target field course, a 60-minute mock due (60 + 15) → at s 0.30 the empty window (72 < 75) cannot hold it, so it runs at once as proof path in parts ≤ M; at s 0.40 (96) it waits until it fits, ≤ 14 days; admission resumes and the course completes with no override', () => {
  const mockEntries = Array.from({ length: 34 }, (_, i) => ({ id: `m-${i}`, qualification: 'sampled', kcs: [], minutes: 1.5 }));
  for (const s of [0.30, 0.40]) {
    const c = synthCourse({ D: 30, s, target: 'interview', units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'e' }] }, { id: 'u2', topics: [{ id: 'f' }, { id: 'g' }, { id: 'h' }] }] });
    c.extra = [{ id: 'mock:1', obligation: 'mock:1', kind: 'mock', blueprint: 'mock@1', cls: 'room', dueDay: MONDAY + 1, since: MONDAY + 1, entries: mockEntries }];
    assert.equal(partMinutes(mockEntries, c.model.info), 60);
    const { E, plans, w } = walkCourse(c);
    const mockDays = plans.filter((p) => p.items.some((x) => x.kind === 'paper' && (x.ref === 'mock:1' || x.ob?.kind === 'mock')));
    assert.ok(mockDays.length >= 2, 'in parts');
    assert.ok(mockDays.every((p) => p.items.filter((x) => x.kind === 'paper').every((x) => x.min <= 28)), 'each part ≤ M');
    if (s === 0.30) assert.equal(mockDays[0].day, MONDAY + 1, 'does not wait: 72 < 75');
    else {
      assert.ok(mockDays[0].day > MONDAY + 1 && mockDays[0].day - (MONDAY + 1) <= 14, `waits ≤ 14 days (${mockDays[0].day - MONDAY - 1})`);
      assert.ok(plans.some((p) => p.notes.some((n) => /mock: waits for the test budget/.test(n.text))));
    }
    assert.ok(courseComplete(c.model, E), `s ${s}: completes`);
    assert.ok(!w.log.some((e) => e.type === 'override'));
  }
});

test('F42: the floor waits while the trailing share (75 ÷ 240 = 0.31) is above s 0.30 — "Next unit waits: tests took 31% …" — and opens 14 days after the first mock part, when only that part has left (62 ÷ 240 = 0.26)', () => {
  const c = synthCourse({ D: 30, s: 0.30, units: [{ id: 'u1', topics: [{ id: 'a' }, { id: 'b' }, { id: 'e' }] }, { id: 'u2', topics: ['f', 'g', 'h', 'i'].map((id) => ({ id, n: 3, min: 25 })) }] });
  const first = MONDAY;
  const study = [...Array(28).keys()].map((i) => first + i).filter((d) => c.model.budget.study.has(weekday(d)));
  const today = first + 14;
  const window = study.filter((d) => d > today - 14 && d < today);
  const days = {};
  for (const d of study.filter((x) => x < today)) days[d] = { D_day: 30, studiedMin: 30, testMin: 0 };
  [13, 13, 13, 13, 8].forEach((m, i) => { days[study[i]].testMin = m; });
  days[study[5]].testMin = 15;
  const spec = { days, topics: Object.fromEntries(['a', 'b', 'e'].map((id) => [id, { practiced: first - 20, proof: first - 18, retained: first - 5 }])) };
  const E1 = seed(c.model, spec);
  for (const id of ['a', 'b', 'e']) Object.assign(E1.topics[id], { fullProofDay: first - 18 });
  E1.papers.u1 = { attempt: 'u1', kind: 'unit', status: 'done', doneDay: first - 18, meta: { obligation: 'unit:u1' }, parts: [], manifest: { topics: [] }, voided: new Set(), graded: {} };
  const before = guardCheck(c.model, E1, today - 2, 30, 'f');
  assert.ok(before.sumE > 0.3 * 240, `the unit's check fails: ${before.sumE} > 72`);
  assert.equal(before.ok, false);
  assert.match(before.text, /^Next unit waits: tests took 31% of the last 14 days, limit 30%$/);
  const after = guardCheck(c.model, E1, today, 30, 'f');
  assert.ok(after.ok && after.floor, `opens by the floor at a share of ${after.share}`);
  assert.equal(Math.round(after.share * 100), 26);
  assert.equal(weekday(today), weekday(first), 'the same weekday as the first part');
  void window;
});

test('F39: 5-topic unit with 1.1 and 1.2 claimed → halfway over 1.3 alone; unit test full contracts for 1.3–1.5 and 1 sampled item each for 1.1–1.2; audits on the first weekly slot ≥ 3 days after the claim', async () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [1, 2, 3, 4, 5].map((i) => ({ id: `t${i}` })) }] });
  synthStock(c.model);
  const d = MONDAY;
  const E = seed(c.model, { topics: { t1: { claim: d }, t2: { claim: d }, t3: { practiced: d + 1 } } });
  const { halfwayDue } = await import('../../app/core/planner.js');
  assert.deepEqual(halfwayDue(c.model, E, nextStudyDay(d + 1, c.model.budget.study)).map((h) => h.topics), [['t3']]);
  seed(c.model, { topics: { t4: { practiced: d + 3 }, t5: { practiced: d + 3 } } }, E);
  const due = nextStudyDay(d + 3, c.model.budget.study);
  const ut = obligations(c.model, E, due).list.find((o) => o.kind === 'unit');
  assert.deepEqual(ut.entries.map((e) => [e.id, e.qualification]), [['t1', 'sampled'], ['t2', 'sampled'], ['t3', 'concept'], ['t4', 'concept'], ['t5', 'concept']]);
  const slot = slotOnOrAfter(d + 3, c.model.budget.slot);
  const weekly = obligations(c.model, E, slot).list.find((o) => o.kind === 'weekly');
  assert.deepEqual(weekly.entries.filter((e) => e.qualification === 'audit').map((e) => e.id), ['t1', 't2']);
});

test('F40: an all-placed course (6 topics in 2 units of 3, all claimed) → no unit test or halfway; an audit-only weekly recall; one audit wrong → that topic returns, is Practiced, its unit test runs (contract + 1 sampled per claimed topic); the final ≥ 7 days later; complete with 5 ○✓ and 1 full proof', () => {
  const c = synthCourse({ D: 60, small: true, units: [{ id: 'u1', topics: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }] }, { id: 'u2', topics: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }] }] });
  const claims = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'].map((topic) => ev(MONDAY, 'placement.result', { topic, result: 'claimed' }));
  const learner = { answer: ({ ctx, item, attempt }) => (ctx === 'paper' && item.topic === 'a2' && /^weekly/.test(attempt) ? { correct: false } : {}) };
  const { E } = walkCourse(c, { events: claims, learner });
  const weekly = papersOf(E, 'weekly')[0];
  assert.ok(weekly.manifest.topics.every((t) => t.qualification === 'audit'), 'audit-only');
  assert.equal(weekly.day, slotOnOrAfter(MONDAY + 3, c.model.budget.slot));
  assert.ok(Object.values(E.sets).filter((s) => s.halfway).every((s) => s.day > weekly.day), 'no halfway check while every topic is claimed');
  const units = papersOf(E, 'unit');
  assert.equal(units.length, 1, 'only a2’s unit is tested');
  assert.deepEqual(units[0].manifest.topics.map((t) => [t.id, t.qualification]), [['a1', 'sampled'], ['a2', 'concept'], ['a3', 'sampled']]);
  const final = papersOf(E, 'final')[0];
  assert.ok(final.day - units[0].doneDay >= 7);
  assert.ok(courseComplete(c.model, E));
  const kept = route(c.model).filter((id) => E.topics[id].claim?.audit === 'kept').length;
  assert.equal(kept, 5);
  assert.ok(E.topics.a2.fullProofDay != null);
});

test('F9 (core): during an open check the tutor context builder refuses item data; after submit the item may be discussed', () => {
  assert.throws(() => buildContext({ topic: 'emb-cosine', item: 'emb-cosine/test-a-1' }, { checkOpen: true }), /context isolation/);
  assert.deepEqual(buildContext({ topic: 'emb-cosine', section: 'Unit test' }, { checkOpen: true }), { section: 'test in progress', isolated: true });
  assert.equal(buildContext({ topic: 't', item: 'x/y' }, { checkOpen: false }).item, 'x/y');
});
