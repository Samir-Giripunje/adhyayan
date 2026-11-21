import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse, MONDAY } from './course-fixtures.js';
import { planTryits, planProblems, courseProfile, guessFit, fitsFor, courseMinutes, plannedSection, whyLine, UNIT_MAX } from '../../app/core/tryit-plan.js';
import { planDay } from '../../app/core/planner.js';
import { emptyEvidence } from '../../app/core/evidence.js';
import { planModel } from '../../app/core/model.js';
import { routeTopics } from '../../app/core/next.js';
import { validator } from '../../tools/node.mjs';
import { planCourse } from '../../tools/tryit.mjs';
import { jargonHits } from '../../app/core/jargon.js';

const v = validator();
const IDS = ['python-decorators', 'system-design', 'embeddings-semantic-search', 'aws-certified-cloud-practitioner-clf2'];
const C = Object.fromEntries(IDS.map((id) => [id, loadCourse(id)]));
const unitRoute = (m, u) => m.units[u].route.filter((id) => m.info[id]);

function assertBudget(m, plan, where) {
  assert.deepEqual(planProblems(m, plan), [], where);
  const route = routeTopics(m);
  const at = plan.tasks.map((t) => route.indexOf(t.topic)).sort((a, b) => a - b);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 2, `${where}: never two lessons in a row`);
  assert.ok(plan.minutes.used <= Math.floor(0.15 * courseMinutes(m)), `${where}: at most 15% of the course's lesson and practice minutes`);
  for (const u of m.unitOrder) assert.ok(plan.tasks.filter((t) => t.unit === u).length <= UNIT_MAX, `${where}: at most 3 in ${u}`);
  for (const t of plan.tasks) {
    assert.ok(t.minutes >= 10 && t.minutes <= 25, `${where}: ${t.topic} takes 10–25 minutes`);
    assert.equal(t.topics.at(-1), t.topic, 'a task practises the lesson it sits after, last');
    assert.ok(t.topics.length <= 3 && t.topics.every((x) => m.info[x].unit === t.unit), 'up to 3 recent lessons of its own unit');
    assert.ok(t.kcs.length >= 2 || m.info[t.topic].kcs.length < 2, `${where}: ${t.topic} covers 2+ ideas where it can`);
  }
}

test('try-it picker on all four courses: the budget rules hold, and the exam syllabus (CLF-C02) gets none', () => {
  const out = {};
  for (const id of IDS) {
    const m = C[id].model;
    const plan = planTryits({ model: m, labs: new Set(Object.keys(C[id].units).filter((u) => C[id].units[u]?.lab)) });
    assertBudget(m, plan, id);
    out[id] = plan;
  }
  const clf = out['aws-certified-cloud-practitioner-clf2'];
  assert.equal(clf.profile.profile, 'none');
  assert.match(clf.profile.why, /exam syllabus/);
  assert.deepEqual(clf.tasks, []);
  for (const id of ['python-decorators', 'system-design', 'embeddings-semantic-search']) {
    const m = C[id].model;
    assert.notEqual(out[id].profile.profile, 'none', id);
    assert.ok(out[id].tasks.length >= 2, `${id} gets some tasks`);
    assert.ok(out[id].tasks.length <= Math.ceil(routeTopics(m).length / 3), `${id}: about one per 3 lessons, never more`);
  }
  const sd = out['system-design'];
  assert.ok(sd.tasks.length >= 0.6 * Math.round(routeTopics(C['system-design'].model).length / 3), 'system design: about one per 3 lessons, within the minutes cap');
  assert.deepEqual(planTryits({ model: C['system-design'].model }), planTryits({ model: C['system-design'].model }), 'deterministic');
});

test('try-it picker: at least one per unit with a fitting lesson, formats rotate within a unit, every unit idea touched when spacing allows', () => {
  const m = C['system-design'].model;
  const units = m.unitOrder.filter((u) => unitRoute(m, u).length >= 6).slice(0, 4);
  // judged tags: everything fits, alternating design and written, so rotation is possible everywhere
  const fits = Object.fromEntries(routeTopics(m).map((id, i) => [id, { fit: i % 2 ? 'design' : 'written', why: 'judged', by: 'judged' }]));
  const plan = planTryits({ model: { ...m, unitOrder: units, units: Object.fromEntries(units.map((u) => [u, m.units[u]])) }, fits });
  for (const u of units) {
    const ts = plan.tasks.filter((t) => t.unit === u);
    assert.ok(ts.length >= 1, `${u} has a task`);
    for (let i = 1; i < ts.length; i++) assert.notEqual(ts[i].format, ts[i - 1].format, `${u}: formats rotate`);
  }
  // a small synthetic unit of 6 lessons with room for 2 tasks: windows of 3 cover every idea of the unit
  const u = units[0];
  const six = unitRoute(m, u).slice(0, 6);
  const info = { ...m.info, ...Object.fromEntries(six.map((id) => [id, { ...m.info[id], est_min: 80 }])) }; // room in the minutes cap for 2 tasks
  const one = { ...m, info, unitOrder: [u], units: { [u]: { ...m.units[u], route: six } }, order: six, route: new Set(six) };
  const p1 = planTryits({ model: one, fits });
  assert.equal(p1.tasks.length, 2);
  const touched = new Set(p1.tasks.flatMap((t) => t.kcs));
  for (const id of six) for (const k of m.info[id].kcs) assert.ok(touched.has(k), `${k} is touched by a task`);
  // a unit where nothing fits gets none; a profile of none gets none
  const nofit = Object.fromEntries(six.map((id) => [id, { fit: 'none', why: 'x', by: 'judged' }]));
  assert.deepEqual(planTryits({ model: one, fits: nofit }).tasks, []);
  assert.deepEqual(planTryits({ model: one, fits, chosen: { profile: 'none', why: 'You asked for no hands-on tasks.' } }).tasks, []);
});

test('try-it picker: written tasks stay where they are, a task the learner removed is never planned again, a Lab unit puts code last', () => {
  const m = C['python-decorators'].model;
  const route = routeTopics(m);
  const pinned = [{ topic: 'pd-closures', format: 'written', minutes: 12, kcs: ['kc-late-binding', 'kc-closure-captures-variable'], topics: ['pd-first-class-functions', 'pd-closures'] }];
  const plan = planTryits({ model: m, pinned });
  assertBudget(m, plan, 'pinned');
  const kept = plan.tasks.find((t) => t.topic === 'pd-closures');
  assert.ok(kept?.pinned && kept.format === 'written' && kept.minutes === 12, 'a written task is kept as it is');
  const i = route.indexOf('pd-closures');
  assert.ok(!plan.tasks.some((t) => [route[i - 1], route[i + 1]].includes(t.topic)), 'and nothing lands next to it');
  const first = planTryits({ model: m }).tasks[0].topic;
  assert.ok(!planTryits({ model: m, removed: new Set([first]) }).tasks.some((t) => t.topic === first), 'a removed task stays removed');
  const mixed = Object.fromEntries(route.map((id) => [id, { fit: m.info[id].mode === 'code' ? 'code' : 'written', why: 'x', by: 'judged' }]));
  const chosen = { profile: 'code', why: 'Mostly code.' };
  const u1 = m.unitOrder[0];
  const firstIn = (labs) => planTryits({ model: m, fits: mixed, chosen, labs }).tasks.find((t) => t.unit === u1);
  const a = firstIn(new Set()), b = firstIn(new Set([u1]));
  assert.ok(a.topics.some((x) => mixed[x].fit === 'code') && a.topics.some((x) => mixed[x].fit === 'written'), 'both formats fit this task');
  assert.equal(a.format, 'code', 'a code course picks code');
  assert.equal(b.format, 'written', 'but where the unit already has a Lab, the task is written instead');
});

test('course profile: derived from archetype, target and fits; a learner’s choice wins and keeps its reason', () => {
  assert.equal(courseProfile({ archetype: 'syllabus', target: 'exam' }).profile, 'none');
  assert.equal(courseProfile({ archetype: 'syllabus', target: 'exam', chosen: { profile: 'mixed', why: 'I want to write things down.' } }).by, 'learner');
  const fits = (xs) => Object.fromEntries(xs.map((f, i) => [`t${i}`, { fit: f }]));
  assert.equal(courseProfile({ archetype: 'concept', target: 'curious', fits: fits(['code', 'code', 'written', 'none']) }).profile, 'code');
  assert.equal(courseProfile({ archetype: 'field', target: 'interview', fits: fits(['design', 'design', 'written', 'none']) }).profile, 'design');
  assert.equal(courseProfile({ archetype: 'concept', target: 'job', fits: fits(['code', 'written', 'design', 'written']) }).profile, 'mixed');
  assert.equal(courseProfile({ archetype: 'concept', target: 'job', fits: fits(['none', 'none']) }).profile, 'none');
  const pd = C['python-decorators'].model;
  for (const [id, f] of Object.entries(fitsFor(pd))) { assert.equal(f.by, 'guess'); assert.equal(f.fit === 'code', pd.info[id].mode === 'code', id); }
  assert.equal(guessFit({ mode: 'quiz', n: 1, size: 'micro' }).fit, 'none', 'a one-idea lesson is left to its questions');
  for (const id of IDS) { const p = planTryits({ model: C[id].model }); assert.deepEqual(jargonHits(`${p.profile.why} ${['code', 'written', 'design'].map((f) => whyLine(f, ['Lesson one', 'Lesson two'])).join(' ')}`), [], id); }
});

test('planned tasks validate as sections, and `adhy tryit plan --dry-run` persists nothing', () => {
  const m = C['system-design'].model;
  for (const t of planTryits({ model: m }).tasks) assert.deepEqual(v('section', plannedSection(C['system-design'].course, t, '2026-11-20')), [], t.topic);
  const r = planCourse({ course: 'aws-certified-cloud-practitioner-clf2', dryRun: true });
  assert.equal(r.record.profile, 'none');
  assert.deepEqual(v('practice', r.record), []);
  assert.deepEqual(r.planned, []);
  const sd = planCourse({ course: 'system-design', dryRun: true, fits: { 'sd-http': { fit: 'design', why: 'judged', by: 'judged' } } });
  assert.equal(sd.record.fits['sd-http'].by, 'judged', 'judged tags are recorded as judged');
  assert.ok(sd.plan.tasks.some((t) => t.pinned && t.topic === 'sd-dns-routing'), 'the written sample stays pinned');
  assert.deepEqual(sd.problems, []);
});

test('the unit Lab is not offered when a course’s profile is none (CLF-C02); other courses keep it', () => {
  const clf = C['aws-certified-cloud-practitioner-clf2'];
  const with_ = planModel({ course: clf.course, units: Object.fromEntries(Object.entries(clf.units).filter(([, u]) => u)), topics: clf.topics });
  const none = planModel({ course: clf.course, units: Object.fromEntries(Object.entries(clf.units).filter(([, u]) => u)), topics: clf.topics, practice: 'none' });
  const kinds = (model) => planDay({ model, E: emptyEvidence(), day: MONDAY, D_day: 120 }).items.map((x) => x.kind);
  assert.ok(kinds(with_).includes('hands-on'), 'without a profile the old behaviour stays (the sim gate sees no change)');
  assert.ok(!kinds(none).includes('hands-on'), 'profile none: no Lab step');
  const emb = C['embeddings-semantic-search'].model;
  assert.ok(planDay({ model: { ...emb, practice: 'mixed' }, E: emptyEvidence(), day: MONDAY, D_day: 120 }).items.some((x) => x.kind === 'hands-on'), 'a course with Labs keeps them');
});
