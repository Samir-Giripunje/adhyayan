// The end of a unit: the paper of the new rule (unit-test@2, retest@2), its rule of passing, the second try, the one
// more go for a lesson an old test left without a verdict, and an old record replaying to the same states.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthCourse, seed } from './synth.js';
import { MONDAY } from './course-fixtures.js';
import { assemblePaper, partItems, topicMinutes } from '../../app/core/blueprint.js';
import { applyEvent, evidenceState, evidenceLabel, topicResult, writes } from '../../app/core/evidence.js';
import { obligations, unitTestEntries, unitObligation, retestOf, secondTryOf } from '../../app/core/obligations.js';
import { planModel } from '../../app/core/model.js';
import { analyse } from '../../app/core/analysis.js';
import { dateOf, atDay, nextStudyDay } from '../../app/core/cal.js';
import { validator } from '../../tools/node.mjs';

const D = MONDAY + 7;
const item = (topic, name, cls, kcs, level = 1, extra = {}) => ({ id: `${topic}/${name}`, version: 1, family: `${topic}-${name}`, kind: cls === 'code' ? 'code' : cls === 'mcq' ? 'single' : 'numeric', class: cls, level, topic, kcs, use: extra.use || 'test', est_seconds: cls === 'code' ? 300 : 75, prompt_md: name, ...(cls === 'code' ? {} : { answer: { value: 1, tolerance: 0 } }), ...extra });
const form = (t, f, { task = true, reads = 4 } = {}) => [
  ...Array.from({ length: reads }, (_, i) => item(t, `${f}${i + 1}`, 'predict', [`${t}-k${(i % 2) + 1}`], i < 2 ? 1 : 2)),
  ...(task ? [item(t, `${f}-task`, 'code', [`${t}-k1`], 2, { use: 'lab-check' })] : []),
];
const sealedFor = (t, opts) => ({ [t]: { A: form(t, 'a', opts), B: form(t, 'b', opts), transfer: [] } });

// u1: w (a skill), r (an understanding, though code mode), e (optional, a skill). n=2 ideas each.
function course() {
  const c = synthCourse({ D: 180, units: [{ id: 'u1', topics: [{ id: 'w', mode: 'code' }, { id: 'r', mode: 'code' }, { id: 'e', mode: 'code', tier: 'optional' }] }] });
  c.topics.r.unit_test = 'read';
  c.model = planModel({ course: c.course, units: { u1: { id: 'u1', title: 'Unit u1', topics: [{ id: 'w' }, { id: 'r' }, { id: 'e' }] } }, topics: c.topics });
  return c;
}
const sealed = { ...sealedFor('w'), ...sealedFor('r'), ...sealedFor('e') };
const lookupOf = (s) => Object.fromEntries(Object.values(s).flatMap((f) => [...f.A, ...f.B]).map((x) => [x.id, x]));
const lookup = lookupOf(sealed);

let n = 0;
function emit(E, m, day, type, payload) {
  const ev = { v: 1, id: `e${++n}`, dev: 't', seq: n, ts: atDay(day) + n, day: dateOf(day), type, ...payload };
  applyEvent(E, ev, m.info);
  return ev;
}
// Sit one paper: `wrong(item)` says which answers are wrong. Returns { attempt, ids }.
function sit(E, m, ob, day, { wrong = () => false, s = sealed } = {}) {
  const lk = lookupOf(s);
  const attempt = `${ob.kind}-${dateOf(day)}-${++n}`;
  const res = assemblePaper({ ob, model: m, E, sealed: s, items: {}, attempt });
  emit(E, m, day, 'paper.created', { attempt, blueprint: ob.blueprint, manifest: res.manifest });
  emit(E, m, day, 'paper.meta', { attempt, meta: { obligation: ob.obligation, unit: ob.unit } });
  const topics = res.manifest.topics.map((t) => t.id);
  const ids = partItems(res.manifest, topics, lk, attempt);
  emit(E, m, day, 'paper.cut', { attempt, part: 0, topics, minutes: 10, items: ids });
  emit(E, m, day, 'paper.started', { attempt, part: 0 });
  for (const id of ids) { const it = lk[id]; emit(E, m, day, 'graded', { item: id, topic: it.topic, kcs: it.kcs, cls: it.class, level: it.level, ctx: 'paper', ref: attempt, correct: !wrong(it), blank: false, first: true, confidence: 'think' }); }
  emit(E, m, day, 'paper.submitted', { attempt, part: 0, answered: ids.length, blanks: 0, minutes: 10 });
  return { attempt, ids, manifest: res.manifest };
}
const practiced = (m, ids = ['w', 'r', 'e']) => seed(m, { topics: Object.fromEntries(ids.map((id) => [id, { practiced: D - 2 }])) });
const unitOb = (m, E) => unitObligation(m, E, 'u1', D);
const state = (E, m, id) => evidenceState(E, id, m.info[id]);

test('the paper goes lesson by lesson, in the course’s order, questions before the writing, optional lessons last and marked', () => {
  const { model: m } = course();
  const E = practiced(m);
  assert.deepEqual(unitTestEntries(m, E, 'u1').map((e) => [e.id, e.writes, !!e.extra]), [['w', true, false], ['r', false, false], ['e', true, true]]);
  const ob = unitOb(m, E);
  assert.equal(ob.blueprint, 'unit-test@2');
  const res = assemblePaper({ ob, model: m, E, sealed, items: {}, attempt: 'x' });
  const ids = partItems(res.manifest, ['w', 'r', 'e'], lookup, 'x').map((id) => id.replace(/^.\//, (p) => p));
  // two questions and a task for a skill; three questions for an understanding (easier first)
  assert.deepEqual(res.manifest.topics.map((t) => t.items.length), [3, 3, 3]);
  assert.deepEqual(res.manifest.topics.map((t) => t.writes), [true, false, true]);
  assert.equal(res.manifest.topics[2].extra, true);
  assert.deepEqual(ids.map((id) => lookup[id].topic), ['w', 'w', 'w', 'r', 'r', 'r', 'e', 'e', 'e']);
  assert.deepEqual(ids.map((id) => lookup[id].class === 'code'), [false, false, true, false, false, false, false, false, true]);
  // the honest time is the items' own est_seconds
  assert.equal(topicMinutes(res.manifest, lookup).w, (75 + 75 + 300) / 60);
  assert.deepEqual(validator()('event', { v: 1, id: 'z', dev: 't', seq: 1, ts: 1, day: '2026-12-01', type: 'paper.created', attempt: 'a-1', blueprint: 'unit-test@2', manifest: { topics: res.manifest.topics, partition: [] } }), []);
});

test('the author’s picks are asked; without them, one question for each idea the task does not cover, harder first', () => {
  const { model: m } = course();
  const picks = { w: { A: form('w', 'a').map((x) => (['w/a2', 'w/a-task'].includes(x.id) ? { ...x, pick: true } : x)), B: form('w', 'b'), transfer: [] } };
  const ob = unitOb(m, practiced(m, ['w']));
  assert.deepEqual(assemblePaper({ ob, model: m, E: practiced(m, ['w']), sealed: picks, items: {}, attempt: 'x' }).manifest.topics[0].items, ['w/a2', 'w/a-task']);
  // the task covers idea 1: the first question is for idea 2, the next fills up, both the harder ones
  const got = assemblePaper({ ob, model: m, E: practiced(m, ['w']), sealed: sealedFor('w'), items: {}, attempt: 'x' }).manifest.topics[0].items;
  assert.deepEqual(got, ['w/a3', 'w/a4', 'w/a-task'].sort((a, b) => (a.includes('task') ? 1 : b.includes('task') ? -1 : a < b ? -1 : 1)));
});

test('a lesson whose task is still to come, or has none at all, is asked a third question and can be proven', () => {
  const { model: m } = course();
  const none = sealedFor('w', { task: false });
  const E = practiced(m, ['w']);
  const ob = unitOb(m, E);
  const r = sit(E, m, ob, D, { s: none });
  assert.equal(r.manifest.topics[0].items.length, 3);
  assert.equal(r.manifest.topics[0].writes, false);
  assert.equal(state(E, m, 'w'), 'proven');
});

test('the rule of passing: a skill passes with its writing and at most one question wrong; an understanding with at most one wrong', () => {
  const run = (wrong) => { const { model: m } = course(); const E = practiced(m); sit(E, m, unitOb(m, E), D, { wrong }); return { E, m }; };
  let { E, m } = run(() => false);
  assert.deepEqual(['w', 'r', 'e'].map((t) => state(E, m, t)), ['proven', 'proven', 'proven']);
  // one question wrong still passes; the understanding lesson too (three asked)
  ({ E, m } = run((it) => it.id === 'w/a3' || it.id === 'r/a3'));
  assert.deepEqual(['w', 'r'].map((t) => state(E, m, t)), ['proven', 'proven']);
  // two of the understanding's three wrong: not proven, and its retest follows a fix-up
  ({ E, m } = run((it) => it.id === 'r/a1' || it.id === 'r/a3'));
  assert.equal(state(E, m, 'r'), 'practiced');
  assert.equal(E.topics.r.failed.length, 1);
  // the writing wrong: she can read it, writing it is next
  ({ E, m } = run((it) => it.id === 'w/a-task'));
  assert.equal(state(E, m, 'w'), 'partial');
  assert.equal(evidenceLabel(E, 'w', m.info.w), 'Proven (reading) · writing is next');
  assert.equal(E.topics.w.failed.length, 0, 'writing that failed is not a reading that failed');
  assert.ok(E.topics.w.writeOwed);
  // both questions wrong, the writing right: the writing is kept, one idea is still shaky
  ({ E, m } = run((it) => ['w/a3', 'w/a4'].includes(it.id)));
  assert.ok(E.topics.w.labPassedDay != null);
  assert.equal(state(E, m, 'w'), 'practiced');
  assert.equal(E.topics.w.failed.length, 1);
});

test('the second try: form B’s task, the next study day in the plan, never locked, and it proves the writing', () => {
  const { model: m } = course();
  const E = practiced(m);
  sit(E, m, unitOb(m, E), D, { wrong: (it) => it.id === 'w/a-task' });
  const second = secondTryOf(m, E, 'w', D);
  assert.equal(second.dueDay, nextStudyDay(D, m.budget.study));
  assert.equal(second.form, 'B');
  assert.ok(!obligations(m, E, D).list.some((o) => o.id === 'lab:w'), 'not today in the plan');
  assert.ok(obligations(m, E, second.dueDay).list.some((o) => o.id === 'lab:w'), 'the next study day');
  // taken at once, ahead of the plan: it counts
  const r = sit(E, m, second, D + 1);
  assert.deepEqual(r.ids, ['w/b-task']);
  assert.equal(state(E, m, 'w'), 'proven');
  assert.equal(secondTryOf(m, E, 'w', D + 3), null);
});

test('a lesson with no second form, or both used up, comes back with what it has: nobody is left stuck', () => {
  const { model: m } = course();
  const only = { w: { A: form('w', 'a'), B: [], transfer: [] } };
  const E = practiced(m, ['w']);
  sit(E, m, unitOb(m, E), D, { wrong: () => true, s: only });
  E.actions.push({ target: 'w', kind: 'repair', status: 'done', doneDay: D });
  const retest = retestOf(m, E, 'w', D + 1);
  assert.ok(retest.ready);
  let r = sit(E, m, retest, D + 1, { s: only, wrong: () => true });
  assert.ok(r.ids.includes('w/a-task'), 'the only task comes back');
  E.actions.push({ target: 'w', kind: 'repair', status: 'done', doneDay: D + 2 });
  r = sit(E, m, retestOf(m, E, 'w', D + 3), D + 3, { s: only });
  assert.ok(r.ids.length >= 2);
  assert.equal(state(E, m, 'w'), 'proven');
});

test('a retest asks only what failed: the questions, and the writing only if it was not shown yet', () => {
  const { model: m } = course();
  const E = practiced(m, ['w']);
  sit(E, m, unitOb(m, E), D, { wrong: (it) => ['w/a3', 'w/a4'].includes(it.id) });
  E.actions.push({ target: 'w', kind: 'repair', status: 'done', doneDay: D });
  const r = sit(E, m, retestOf(m, E, 'w', D + 1), D + 1);
  assert.ok(r.ids.every((id) => lookup[id].class !== 'code'), 'the writing already passed');
  assert.ok(r.ids.every((id) => id.startsWith('w/b')), 'form B');
  assert.equal(state(E, m, 'w'), 'proven');
});

test('an optional lesson never forces a retest or a second try; it can still be taken', () => {
  const { model: m } = course();
  const E = practiced(m);
  sit(E, m, unitOb(m, E), D, { wrong: (it) => it.topic === 'e' });
  const list = obligations(m, E, D + 3).list.map((o) => o.id);
  assert.ok(!list.includes('retest:e') && !list.includes('lab:e'), list.join());
  assert.ok(retestOf(m, E, 'e', D + 3));
});

// A lesson left without a verdict by an old test: one short go, once.
const oldPaper = (lessons, day, over = {}) => ({ type: 'paper.created', attempt: 'unit-old', blueprint: 'unit-test@1', manifest: { topics: lessons, partition: [] }, ...over, day: dateOf(day) });

test('a lesson an old test only sampled gets one new go, once, and can be proven by it', () => {
  const { model: m } = course();
  const E = practiced(m);
  emit(E, m, D, 'paper.created', { attempt: 'unit-old', blueprint: 'unit-test@1', manifest: { topics: [{ id: 'w', qualification: 'sampled', items: ['w/a1'] }], partition: [] } });
  emit(E, m, D, 'paper.meta', { attempt: 'unit-old', meta: { obligation: 'unit:u1', unit: 'u1' } });
  emit(E, m, D, 'paper.cut', { attempt: 'unit-old', part: 0, topics: ['w'], minutes: 2, items: ['w/a1'] });
  emit(E, m, D, 'paper.started', { attempt: 'unit-old', part: 0 });
  emit(E, m, D, 'graded', { item: 'w/a1', topic: 'w', kcs: ['w-k1'], cls: 'predict', ctx: 'paper', ref: 'unit-old', correct: true });
  emit(E, m, D, 'paper.submitted', { attempt: 'unit-old', part: 0, answered: 1, blanks: 0, minutes: 2 });
  assert.equal(state(E, m, 'w'), 'practiced');
  const day = nextStudyDay(D, m.budget.study);
  const chance = retestOf(m, E, 'w', day);
  assert.ok(chance.chance);
  assert.match(chance.why, /asked too little about Topic w to say/);
  assert.ok(obligations(m, E, day).list.some((o) => o.id === 'retest:w'));
  sit(E, m, chance, day);
  assert.equal(state(E, m, 'w'), 'proven');
  assert.equal(retestOf(m, E, 'w', day + 7), null, 'once');
});

// An old learner's record: an old unit test passed, failed and stuck lessons, a code check, an open paper.
function oldRecord(m) {
  const evs = [];
  const at = (day, type, x) => { evs.push({ v: 1, id: `o${evs.length}`, dev: 't', seq: evs.length + 1, ts: atDay(day) + evs.length, day: dateOf(day), type, ...x }); };
  const g = (day, ref, t, name, correct, cls = 'predict') => at(day, 'graded', { item: `${t}/${name}`, topic: t, kcs: lookup[`${t}/${name}`].kcs, cls, ctx: 'paper', ref, correct, confidence: 'think' });
  for (const t of ['w', 'r', 'e']) {
    at(D - 3, 'lesson.beat', { topic: t, beat: `${t}-b1`, minutes: 5 });
    for (let s = 1; s <= 3; s++) at(D - 3, 'graded', { item: `${t}/x${s}`, topic: t, kcs: [`${t}-k${(s % 2) + 1}`], cls: 'predict', ctx: 'exit', slot: s, ref: t, correct: true, level: 2 });
    at(D - 3, 'set.frozen', { manifest: { id: `s-${t}`, scope: { topics: [{ id: t, kcs: [`${t}-k1`, `${t}-k2`] }] }, items: [{ item: `${t}/y`, slot: 1 }] } });
    for (let s = 1; s <= 3; s++) at(D - 3, 'graded', { item: `${t}/y${s}`, topic: t, kcs: [`${t}-k${(s % 2) + 1}`], cls: s === 3 ? 'code' : 'predict', ctx: 'set', slot: s, ref: `s-${t}`, correct: true, first: true, level: 2 });
    at(D - 3, 'set.submitted', { set: `s-${t}` });
  }
  at(D - 1, 'paper.created', { attempt: 'u', blueprint: 'unit-test@1', manifest: { topics: [{ id: 'w', qualification: 'concept', items: ['w/a1', 'w/a2', 'w/a3'] }, { id: 'r', qualification: 'concept', items: ['r/a1', 'r/a2', 'r/a3'] }, { id: 'e', qualification: 'sampled', items: ['e/a1'] }], partition: [] } });
  at(D - 1, 'paper.meta', { attempt: 'u', meta: { obligation: 'unit:u1', unit: 'u1' } });
  at(D - 1, 'paper.cut', { attempt: 'u', part: 0, topics: ['w', 'r', 'e'], minutes: 10, items: ['w/a1', 'w/a2', 'w/a3', 'r/a1', 'r/a2', 'r/a3', 'e/a1'] });
  at(D - 1, 'paper.started', { attempt: 'u', part: 0 });
  for (const x of ['a1', 'a2', 'a3']) g(D - 1, 'u', 'w', x, true);
  g(D - 1, 'u', 'r', 'a1', false); g(D - 1, 'u', 'r', 'a2', false); g(D - 1, 'u', 'r', 'a3', true);
  g(D - 1, 'u', 'e', 'a1', true);
  at(D - 1, 'paper.submitted', { attempt: 'u', part: 0, answered: 7, blanks: 0, minutes: 10 });
  at(D, 'paper.created', { attempt: 'lab', blueprint: 'lab-check@1', manifest: { topics: [{ id: 'w', qualification: 'code', items: ['w/a-task'] }], partition: [] } });
  at(D, 'paper.meta', { attempt: 'lab', meta: { obligation: 'lab:w' } });
  at(D, 'paper.cut', { attempt: 'lab', part: 0, topics: ['w'], minutes: 18, items: ['w/a-task'] });
  at(D, 'paper.started', { attempt: 'lab', part: 0 });
  g(D, 'lab', 'w', 'a-task', false, 'code');
  at(D, 'paper.submitted', { attempt: 'lab', part: 0, answered: 1, blanks: 0, minutes: 18 });
  at(D, 'paper.created', { attempt: 'open', blueprint: 'unit-test@1', manifest: { topics: [{ id: 'r', qualification: 'concept', items: ['r/b1', 'r/b2', 'r/b3'] }], partition: [] } });
  at(D, 'paper.meta', { attempt: 'open', meta: { obligation: 'retest:r' } });
  return evs;
}

test('an old learner’s record replays to the same states as before (old papers are scored by the old rule)', () => {
  const { model: m } = course();
  const E = seed(m);
  for (const ev of oldRecord(m)) applyEvent(E, ev, m.info);
  // what the app of learner-app 8fb6557 made of the same record
  assert.deepEqual(['w', 'r', 'e'].map((t) => [t, state(E, m, t), E.topics[t].failed.length, E.topics[t].labFailed || 0]), [['w', 'partial', 0, 1], ['r', 'practiced', 1, 0], ['e', 'practiced', 0, 0]]);
  assert.deepEqual(E.papers.u.results.w, { items: 3, correct: 3, wrong: 0, kcOk: true, pass: true });
  assert.equal(E.topics.w.proof.concept, D - 1);
  assert.equal(E.topics.w.writeOwed, undefined, 'the old rule says nothing of what is owed');
  assert.equal(E.topics.w.fullProofDay, null);
  // and it offers a way on for each: the old code check still, a retest of what failed, one go for what was only sampled
  const later = obligations(m, E, D + 7).list.map((o) => o.id);
  assert.ok(later.includes('lab:w'), later.join());
  assert.equal(topicResult(E.papers.u, E.papers.u.manifest.topics[0], m.info.w).reading, undefined);
});

// The whole of both courses, as released: a paper for every unit, and no lesson in it without a verdict.
const CONTENT = process.env.ADHY_FULL_CONTENT || fileURLToPath(new URL('../../../../release-2026-12-18/courses', import.meta.url));
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

test('every unit of Python and System Design: every lesson in its test can come out proven, and a failed one has a way on', { skip: existsSync(join(CONTENT, 'atlas')) ? false : 'no released content beside the repo' }, () => {
  for (const id of ['python', 'system-design']) {
    const dir = join(CONTENT, 'courses', id);
    const course = json(join(dir, 'course.json'));
    const units = Object.fromEntries(course.stages.flatMap((s) => s.units).map((u) => [u, existsSync(join(dir, 'units', `${u}.json`)) ? json(join(dir, 'units', `${u}.json`)) : null]).filter(([, u]) => u));
    const topics = {}, forms = {};
    for (const t of Object.keys(course.placements)) {
      const td = join(CONTENT, 'atlas', 'topics', t);
      if (!existsSync(join(td, 'topic.json'))) continue;
      topics[t] = json(join(td, 'topic.json'));
      const read = (f) => (existsSync(join(td, 'sealed', `${f}.json`)) ? json(join(td, 'sealed', `${f}.json`)) : []);
      forms[t] = { A: read('A'), B: read('B'), transfer: [] };
    }
    const m = planModel({ course, units, topics, writtenOnly: true });
    let lessons = 0;
    for (const uid of m.unitOrder) {
      const ids = m.units[uid].topics.filter((t) => m.info[t] && m.info[t].status !== 'stub');
      if (!ids.length) continue;
      const E = practiced(m, ids);
      const ob = unitObligation(m, E, uid, D);
      if (!ob) continue;
      const r = sit(E, m, ob, D, { s: forms });
      for (const t of ids) {
        if (!forms[t].A.length && !forms[t].B.length) continue;
        lessons++;
        assert.ok(E.topics[t].fullProofDay != null, `${t}: all right and still not proven (${JSON.stringify(E.papers[r.attempt].results?.[t])})`);
      }
      // and all wrong: each route lesson has its way on
      const F = practiced(m, ids);
      sit(F, m, unitObligation(m, F, uid, D), D, { s: forms, wrong: () => true });
      for (const t of ids) {
        if (!forms[t].A.length && !forms[t].B.length) continue;
        assert.ok(retestOf(m, F, t, D + 1) || secondTryOf(m, F, t, D + 1), `${t}: failed, and no way on`);
      }
    }
    assert.ok(lessons > 50, `${id}: ${lessons} lessons`);
  }
});
