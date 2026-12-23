import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldEvidence, XP, practicedParts, evidenceLabel, ratingFor, cardDueDay } from '../../app/core/evidence.js';
import { Rating } from '../../app/core/fsrs.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { synthCourse } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'q', n: 2, min: 19 }, { id: 'p', n: 2, min: 18, mode: 'prediction' }, { id: 'k', n: 3, min: 26, mode: 'code' }, { id: 'm', size: 'micro', n: 1, min: 8 }] }] });
const info = c.model.info;
let seq = 0;
const ev = (day, type, payload) => { seq++; const ts = atDay(day) + seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, day: dateOf(day), type, ...payload, ...(type.includes('.') && !['lesson.beat', 'lesson.slice'].includes(type) ? {} : { t: ts, rules: 'adhy-core@1' }) }; };
const g = (day, topic, item, kcs, correct, extra = {}) => ev(day, 'graded', { ...(extra.mends ? { mends: extra.mends } : {}), item: `${topic}/${item}`, version: 1, family: `${topic}-${item}`, kind: extra.cls === 'predict' ? 'numeric' : extra.cls === 'code' ? 'code' : 'single', cls: extra.cls || 'mcq', level: extra.level ?? 2, topic, kcs, ctx: extra.ctx || 'set', ref: extra.ref || 's1', slot: extra.slot ?? 'current', correct, first: true, assisted: false, revealed: false, confidence: extra.confidence || 'think', hints: 0, seconds: 60 });

function study(day, id, { setCorrect = [true, true, true, true], cls = 'mcq' } = {}) {
  const t = info[id];
  const out = [];
  for (const b of t.beats) out.push(ev(day, 'lesson.beat', { topic: id, beat: b.id, part: b.part, kcs: b.kcs, minutes: b.min }));
  for (const p of t.parts) out.push(ev(day, 'study.encounter', { topic: id, topic_version: 1, part: p, kcs: t.kcs, minutes: 10, source: 'lesson' }));
  t.exit.forEach((_, i) => out.push(g(day, id, `exit-${i + 1}`, [t.kcs[i % t.n]], true, { ctx: 'exit', slot: i + 1, cls })));
  out.push(ev(day, 'set.frozen', { manifest: { id: `set-${id}`, created: '2026-11-23T09:00:00.000Z', scope: { mode: 'session', topics: [{ id, version: 1, kcs: t.kcs, c_t: 4 }] }, minutes: 6, seed: 1, items: setCorrect.map((_, i) => ({ item: `${id}/s${i}`, version: 1, hash: 'h', slot: 'current', reason: 't' })), rule: 'done@2', pending_coverage: [], rungs_at_start: {}, status: 'open' } }));
  setCorrect.forEach((ok, i) => out.push(g(day, id, `s${i}`, [t.kcs[i % t.n]], ok, { ref: `set-${id}`, cls, level: i ? 2 : 1 })));
  out.push(ev(day, 'set.submitted', { set: `set-${id}` }));
  return out;
}

test('done = read, quick check, a practice, and every missed question put right; no score decides it; pays quiz slots once and first-pass', () => {
  const d = MONDAY;
  const E = foldEvidence(study(d, 'q'), info);
  assert.equal(E.topics.q.practicedDay, d);
  assert.equal(E.topics.q.studiedDay, d);
  assert.equal(E.ledger.filter((l) => l.key.startsWith('quiz:q:')).length, 3);
  assert.ok(E.ledger.every((l) => !l.key.startsWith('quiz:q:') || l.xp === 4));
  assert.equal(E.ledger.find((l) => l.key === 'first-pass:q').xp, Math.round(3.75 * 3));
  // three of four missed: not done while they stand, done as soon as each is put right (itself, or the one asked in its place)
  const evs = study(d, 'p', { setCorrect: [false, false, false, true], cls: 'predict' });
  const weak = foldEvidence(evs, info);
  assert.equal(weak.topics.p.practicedDay, null);
  assert.equal(practicedParts(weak.topics.p, info.p).missed, 3);
  const mend = (item, mends) => g(d, 'p', item, [info.p.kcs[0]], true, { ctx: 'extra', ref: 'retry:set-p', slot: null, cls: 'predict', ...(mends ? { mends } : {}) });
  const two = foldEvidence([...evs, mend('s0'), { ...mend('other'), mends: 'p/s1' }], info);
  assert.equal(practicedParts(two.topics.p, info.p).missed, 1);
  const all = foldEvidence([...evs, mend('s0'), { ...mend('other'), mends: 'p/s1' }, mend('s2')], info);
  assert.equal(all.topics.p.practicedDay, d);
  assert.ok(all.mended.has('p/s1'));
  // a missed comeback does not stand in for the question, and an unrelated right answer does not clear it
  assert.equal(foldEvidence([...evs, mend('unrelated')], info).topics.p.practicedDay, null);
});

test('an old record: a practice finished under the earlier rule made the lesson done, whatever was missed', () => {
  const d = MONDAY;
  const old = study(d, 'p', { setCorrect: [false, false, false, true], cls: 'predict' }).map((e) => (e.type === 'set.frozen' ? { ...e, manifest: { ...e.manifest, rule: undefined } } : e));
  const E = foldEvidence(old, info);
  assert.equal(E.topics.p.practicedDay, d);
  assert.ok(E.ledger.some((l) => l.key === 'first-pass:p'));
});

test('code mode also needs its practice code item passed (in a set or the Lab)', () => {
  const d = MONDAY;
  const evs = study(d, 'k', { cls: 'predict' });
  assert.equal(foldEvidence(evs, info).topics.k.practicedDay, null);
  const E = foldEvidence([...evs, g(d + 1, 'k', 'code-1', info.k.kcs, true, { ctx: 'lab', cls: 'code', ref: 'lab' })], info);
  assert.equal(E.topics.k.practicedDay, d + 1);
  assert.equal(E.ledger.find((l) => l.key === 'first-pass:k').xp, 60);
});

test('one rating per KC per day, lowest wins; practice rates only due or new KCs; reviews pay review:<kc>:<due>', () => {
  const d = MONDAY;
  const kc = info.q.kcs[0];
  const E1 = foldEvidence([g(d, 'q', 'a', [kc], true, { ctx: 'exit', slot: 1 }), g(d, 'q', 'b', [kc], false)], info);
  assert.equal(E1.kcs[kc].rated.length, 1);
  assert.equal(E1.kcs[kc].rated[0].g, Rating.Again);
  const E2 = foldEvidence([g(d, 'q', 'a', [kc], true, { ctx: 'exit', slot: 1 }), g(d + 1, 'q', 'b', [kc], true)], info);
  assert.equal(E2.kcs[kc].rated.length, 1, 'not due the next day: practice does not rate it');
  const due = cardDueDay(E2.kcs[kc].card);
  const E3 = foldEvidence([g(d, 'q', 'a', [kc], true, { ctx: 'exit', slot: 1 }), g(due, 'q', 'r', [kc], true, { ctx: 'review', ref: 'reviews' })], info);
  assert.equal(E3.kcs[kc].rated.length, 2);
  assert.ok(E3.ledger.some((l) => l.key.startsWith(`review:${kc}:`) && l.xp === XP.review('mcq', 3)));
  assert.equal(ratingFor({ correct: true, first: true, confidence: 'sure' }), Rating.Easy);
  assert.equal(ratingFor({ correct: true, first: true, confidence: 'guess' }), Rating.Hard);
});

test('new material is paid on ≤ 12 new KCs a day; keys already paid (legacy migration) pay 0', () => {
  const units = [{ id: 'u1', topics: Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, n: 3, min: 25 })) }];
  const cc = synthCourse({ D: 180, units });
  const d = MONDAY;
  const evs = [];
  for (let i = 0; i < 5; i++) { const t = cc.model.info[`t${i}`]; evs.push(g(d, `t${i}`, 'x1', [t.kcs[0]], true, { ctx: 'exit', slot: 1 })); }
  const E = foldEvidence(evs, cc.model.info);
  assert.equal(E.ledger.filter((l) => l.key.startsWith('quiz:')).length, 4, '4 topics × 3 KCs = 12; the fifth is over the cap');
  const E2 = foldEvidence(study(d, 'q'), info, { paid: new Set(['quiz:q:1', 'first-pass:q']) });
  assert.ok(!E2.ledger.some((l) => l.key === 'quiz:q:1' || l.key === 'first-pass:q'), 'a legacy-paid key pays 0');
});

test('labels: Practiced → Proven (concept) after a later-day unit test; code topics show ◕ until the Lab check', () => {
  const d = MONDAY;
  const evs = [...study(d, 'q'), ev(d + 1, 'paper.created', { attempt: 'ut', blueprint: 'unit-test@1', manifest: { topics: [{ id: 'q', qualification: 'concept', items: ['q/t1', 'q/t2', 'q/t3', 'q/t4'] }], partition: [] } }),
    ev(d + 1, 'paper.cut', { attempt: 'ut', part: 0, topics: ['q'], minutes: 5, items: ['q/t1', 'q/t2', 'q/t3', 'q/t4'] }), ev(d + 1, 'paper.started', { attempt: 'ut', part: 0 }),
    ...['t1', 't2', 't3', 't4'].map((x, i) => g(d + 1, 'q', x, [info.q.kcs[i % 2]], i !== 3, { ctx: 'paper', ref: 'ut' })), ev(d + 1, 'paper.submitted', { attempt: 'ut', part: 0, answered: 4, blanks: 0, minutes: 5 })];
  const E = foldEvidence(evs, info);
  assert.equal(E.topics.q.proof.concept, d + 1, '1 wrong of 4 is allowed');
  assert.equal(evidenceLabel(E, 'q', info.q), 'Proven (concept)');
  assert.equal(E.ledger.find((l) => l.key === 'proof:q').xp, Math.round(7 * 1.5 * 2));
});
