import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWalker, courseComplete } from '../../app/core/walk.js';
import { evidenceLabel } from '../../app/core/evidence.js';
import { trailing, topicE } from '../../app/core/planner.js';
import { validator } from '../../tools/node.mjs';
import { loadCourse, MONDAY } from './course-fixtures.js';

const EMB = 'embeddings-semantic-search';
const U1 = ['emb-keyword-gap', 'emb-features', 'emb-cosine', 'emb-model', 'emb-search'];

function walkU1(D, days = 42, learner) {
  const c = loadCourse(EMB, { budget: { daily_min: D } });
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner });
  const plans = w.run(MONDAY, MONDAY + days, { until: (E) => U1.every((id) => E.topics[id]?.retained.concept || E.topics[id]?.retained.code) });
  return { c, w, plans };
}

for (const D of [60, 30]) {
  test(`demo clock walks U1 at D = ${D}: lessons → sets → halfway → unit test (writing included) → weekly recall; no plan exceeds D_day; every event is schema-valid`, () => {
    const { c, w, plans } = walkU1(D);
    for (const p of plans) assert.ok(p.total <= p.D_day + 1e-9, `day ${p.day}: ${p.total} > ${p.D_day}`);
    const E = w.E;
    for (const id of U1) {
      assert.ok(E.topics[id].practicedDay != null, `${id} Practiced`);
      assert.ok(E.topics[id].fullProofDay != null, `${id} full proof`);
      assert.ok(E.topics[id].fullProofDay > E.topics[id].practicedDay, 'proof on a later day than Practiced');
    }
    assert.equal(evidenceLabel(E, 'emb-cosine', c.model.info['emb-cosine']).startsWith('Retained') || evidenceLabel(E, 'emb-cosine', c.model.info['emb-cosine']) === 'Proven', true);
    assert.ok(E.topics['emb-cosine'].proof.code != null, '1.3 Proven (code) through the writing in its unit test');
    assert.ok(Object.values(E.sets).some((s) => s.halfway && s.manifest.scope.topics.some((t) => t.id === 'emb-keyword-gap') && s.status === 'submitted'), 'halfway check taken');
    assert.ok(Object.values(E.papers).some((p) => p.meta.obligation === 'unit:emb-u1-meaning' && p.status === 'done'));
    assert.ok(!Object.values(E.papers).some((p) => p.kind === 'lab-check'), 'writing that passed in the test needs no second try');
    assert.equal(Object.values(E.papers).find((p) => p.meta.obligation === 'unit:emb-u1-meaning').blueprint, 'unit-test@2');
    assert.ok(U1.some((id) => E.topics[id].retained.concept || E.topics[id].retained.code), 'a weekly recall retained U1 topics');
    const validate = validator();
    const bad = w.log.map((ev) => [ev, validate('event', ev)]).filter(([, e]) => e.length);
    assert.deepEqual(bad.slice(0, 3).map(([ev, e]) => `${ev.type}: ${e.join('; ')}`), []);
    for (const ev of w.log.filter((e) => e.type === 'set.frozen')) assert.deepEqual(validate('set', ev.manifest), []);
    const keys = E.ledger.map((l) => l.key);
    assert.equal(new Set(keys).size, keys.length, 'no key pays twice');
    assert.ok(E.ledger.some((l) => l.key === 'proof-code:emb-cosine' && l.xp === 7 * 16 - 35));
  });
}

test('F31: embeddings at 30 × 4, s 0.40 (s × M14 = 96): U1 opens by the guard floor (Σ e 111.5 > 96); 1.3 (e 60.5) is admitted inside the opened unit; U2 opens by the floor only after U1’s test is sat, at a trailing share ≤ 0.40', () => {
  const c = loadCourse(EMB, { budget: { daily_min: 30 } });
  const m = c.model;
  assert.equal(Math.round(m.units['emb-u1-meaning'].route.reduce((a, id) => a + topicE(m.info[id]).e, 0) * 10) / 10, 111.5);
  assert.equal(Math.round(topicE(m.info['emb-cosine']).e * 10) / 10, 60.5);
  assert.equal(Math.round(m.units['emb-u2-retrieval'].route.reduce((a, id) => a + topicE(m.info[id]).e, 0) * 10) / 10, 128.7);
  const w = makeWalker({ model: m, items: c.items, sealed: c.sealed });
  const plans = w.run(MONDAY, MONDAY + 42, { until: (E) => E.topics['emb-contrastive']?.lessonDay != null });
  const first = plans.find((p) => p.admitted.includes('emb-keyword-gap') || p.items.some((x) => x.topic === 'emb-keyword-gap'));
  assert.match(first.items.find((x) => x.topic === 'emb-keyword-gap').why, /guard floor \(evidence 111\.5 > 96/);
  const cos = plans.find((p) => p.items.some((x) => x.kind === 'learn' && x.topic === 'emb-cosine'));
  assert.ok(!cos.notes.some((n) => n.kind === 'guard'), 'an opened unit is never guard-blocked');
  const u2 = plans.find((p) => p.items.some((x) => x.kind === 'learn' && x.topic === 'emb-contrastive'));
  const unitTest = Object.values(w.E.papers).find((p) => p.meta.obligation === 'unit:emb-u1-meaning');
  assert.ok(unitTest.doneDay < u2.day, 'U2 opens only after U1’s test is sat');
  const learn = u2.items.find((x) => x.topic === 'emb-contrastive');
  assert.match(learn.why, /opened by the guard floor/);
  const share = Number(/tests (\d+)%/.exec(learn.why)[1]) / 100;
  assert.ok(share <= 0.40, `trailing share ${share}`);
  const t = trailing(w.E, u2.day, 14);
  assert.ok(t.test <= 0.4 * (t.studiedD + 30));
});

test('step 6 demo clock: U1 test proves 4 and fails 1 → repair → retest → Today changes; a failed writing gets its second try', () => {
  const learner = {
    answer: ({ ctx, item, attempt }) => (ctx === 'paper' && /^unit-/.test(attempt) && item.form === 'A' && (item.topic === 'emb-model' || (item.topic === 'emb-cosine' && item.class === 'code')) ? { correct: false } : {}),
    reviewPass: () => false,
  };
  const c = loadCourse(EMB, { budget: { daily_min: 60 } });
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner });
  const plans = w.run(MONDAY, MONDAY + 28, { until: (E) => E.topics['emb-model']?.proof.concept != null });
  const E = w.E;
  const ut = Object.values(E.papers).find((p) => p.meta.obligation === 'unit:emb-u1-meaning');
  const proven = U1.filter((id) => E.topics[id].proof.concept === ut.doneDay);
  assert.equal(proven.length, 4, `proved ${proven}`);
  assert.equal(E.topics['emb-model'].failed.length, 1);
  const repair = E.actions.find((a) => a.target === 'emb-model' && a.kind === 'repair');
  assert.ok(repair, 'analysis proposes a repair for the failed topic');
  const repairDay = plans.find((p) => p.items.some((x) => x.kind === 'repair'));
  assert.ok(repairDay && repairDay.day > ut.doneDay, 'Today changes: the repair is planned');
  const retest = Object.values(E.papers).find((p) => p.meta.obligation === 'retest:emb-model');
  assert.ok(retest && retest.day > repair.doneDay, 'retest ≥ 1 study day after the repair');
  assert.ok(E.topics['emb-model'].proof.concept != null, 'the retest proves it on form B');
  assert.ok(E.topics['emb-cosine'].proof.code != null, '1.3 Proven through its second try');
  assert.ok(Object.values(E.papers).some((p) => p.meta.obligation === 'lab:emb-cosine' && p.status === 'done'));
});

test('a lesson longer than a day’s time is read over several days, and until it is read the plan offers it again every day', () => {
  const c = loadCourse(EMB, { budget: { daily_min: 30 } });
  // the first lesson as the real courses have theirs: one long beat, here 45 minutes
  const first = c.model.order.find((id) => c.model.route.has(id));
  const info = c.model.info[first];
  const beat = { ...info.beats[0], kcs: info.kcs, min: 45 };
  Object.assign(info, { beats: [beat], est_min: 45 });
  // the app records nothing for a lesson until the learner finishes it: it must stay the lesson of the day
  const idle = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner: { execute: (plan) => plan.items.filter((it) => it.kind !== 'learn').map((it) => ({ it, min: it.min })) } });
  for (let d = MONDAY; d < MONDAY + 4; d++) { const p = idle.studyDay(d); if (p) assert.ok(p.items.some((x) => x.kind === 'learn' && x.topic === first && x.partial), `day ${d - MONDAY}: the long lesson is offered`); }
  // the simulated learner reads a slice a day and goes on where it stopped
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed });
  const plans = w.run(MONDAY, MONDAY + 14, { until: (E) => E.topics[first]?.beats.has(beat.id) });
  assert.ok(w.E.topics[first].beats.has(beat.id), 'read in the end');
  assert.ok(plans.filter((p) => p.items.some((x) => x.kind === 'learn' && x.partial)).length >= 2, 'over more than one day');
});
