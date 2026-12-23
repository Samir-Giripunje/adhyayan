// The unit project, and lessons that aren't written yet (app/core/project.js, planModel's writtenOnly, coursePath).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planModel } from '../../app/core/model.js';
import { coursePath, lessonNumber, nextStep, stepCopy, moreIn, routeTopics } from '../../app/core/next.js';
import { dueProject, dueMixed, unitEnd, openProjects, projectPitch, projectState, projectText, projectWhere, projectKey, isCodeProject } from '../../app/core/project.js';
import { foldEvidence, emptyEvidence, XP } from '../../app/core/evidence.js';
import { hrefOf, shapeOf, tagOf, stepBar } from '../../app/core/steps.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { createValidator } from '../../app/core/lint.js';
import { SCHEMA_NAMES } from '../../app/core/lint.js';
import Ajv from 'ajv/dist/2020.js';
import { synthCourse } from './synth.js';
import { MONDAY, readJson } from './course-fixtures.js';

const spec = { D: 60, units: [{ id: 'u1', topics: [{ id: 'a', n: 2, min: 20 }, { id: 'b', n: 2, min: 20 }] }, { id: 'u2', topics: [{ id: 'c', n: 2, min: 30 }, { id: 'd', n: 2, min: 30 }] }] };
const c = synthCourse(spec);
const units = { u1: { id: 'u1', title: 'Files', topics: [], capstone: { prompt_md: '**A library**\n\nSave it in VS Code.', uses: [] } }, u2: { id: 'u2', title: 'Two', topics: [], capstone: { prompt_md: 'Do it.', uses: [] } } };
const model = (stubs = [], writtenOnly = true) => {
  const topics = { ...c.topics };
  for (const id of stubs) topics[id] = { ...topics[id], status: 'stub' };
  return planModel({ course: c.course, units, topics, writtenOnly });
};
let seq = 0;
const ev = (type, payload, day = MONDAY) => { const ts = atDay(day) + ++seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, t: ts, rules: 'adhy-core@1', day: dateOf(day), type, ...payload }; };
const read = (id) => ev('lesson.beat', { topic: id, beat: `${id}-b`, part: 'p', kcs: [], minutes: 5 });
const evidence = (m, events) => foldEvidence(events, m.info);
const finished = (m, events) => evidence(m, events).projects;

test('a project sits after its unit\'s lessons and before the unit test, with its title', () => {
  const m = model();
  const p = coursePath(m, emptyEvidence());
  const u1 = p.levels.flatMap((l) => l.units).find((u) => u.id === 'u1');
  assert.deepEqual(u1.nodes.map((n) => n.type), ['lesson', 'lesson', 'project', 'test']);
  const node = u1.nodes[2];
  assert.equal(node.title, 'A library');
  assert.equal(hrefOf(node, m.id), `#/c/${m.id}/u/u1/project`);
  assert.equal(tagOf(node), 'Project');
  assert.equal(shapeOf(node), 'new');
  assert.equal(shapeOf({ type: 'project', state: 'done' }), 'done');
  assert.equal(stepBar(p, m.id, { type: 'project', id: 'u1' }).index, 2);
});

test('Next offers the project once the unit\'s lessons are read, never after the learner has moved on, and never again once finished or set aside', () => {
  const m = model();
  const E = (events) => evidence(m, events);
  assert.equal(dueProject(m, E([read('a')])), null, 'one lesson to go');
  assert.equal(dueProject(m, E([read('a'), read('b')])), 'u1');
  assert.equal(dueProject(m, E([read('a'), read('b'), read('c')])), null, 'on to the next unit: nothing waits for it');
  assert.equal(dueProject(m, E([read('a'), read('b'), ev('project.finish', { course: m.id, unit: 'u1' })])), null);
  const later = [read('a'), read('b'), ev('project.later', { course: m.id, unit: 'u1', on: true })];
  assert.equal(dueProject(m, E(later)), null);
  assert.equal(projectState(E(later), m.id, 'u1'), 'later');
  assert.equal(projectState(E([...later, ev('project.finish', { course: m.id, unit: 'u1' })]), m.id, 'u1'), 'done');
  const items = [{ kind: 'learn', topic: 'c' }, { kind: 'project', ref: 'u1' }, { kind: 'set', topics: [] }];
  assert.equal(nextStep(items).kind, 'set', 'practice first');
  assert.equal(nextStep(items.slice(0, 2)).kind, 'project', 'then the project, before the next lesson');
  assert.equal(stepCopy({ kind: 'project', ref: 'u1' }, m).title, 'Project · A library', 'by the project’s own name');
});

test('finishing pays the biggest single reward, once', () => {
  const m = model();
  const done = [ev('project.finish', { course: m.id, unit: 'u1' }), ev('project.finish', { course: m.id, unit: 'u1' })];
  const E = evidence(m, done);
  assert.equal(E.xp, XP.project);
  assert.equal(E.ledger.length, 1);
  assert.equal(finished(m, done)[`${m.id}/u1`].done, true);
  assert.ok(XP.project > XP.firstPass({ mode: 'code' }) && XP.project > XP.proofCode({ n: 4 }) && XP.project > XP.retainedCode(3));
  assert.equal(projectKey(m.id, 'u1'), `project:${m.id}:u1`);
});

test('old progress replays the same: no event of it is changed, and the new events change nothing else', () => {
  const m = model();
  const old = [read('a'), read('b'), ev('handson.done', { unit: 'u1', ref: 'x', kind: 'lab', minutes: 10 }), ev('mystery.event', {})];
  const before = evidence(m, old);
  const after = evidence(m, [...old, ev('project.later', { course: m.id, unit: 'u1', on: true })]);
  assert.equal(before.xp, after.xp);
  assert.deepEqual(before.topics, after.topics);
  assert.equal(before.projects, undefined);
  assert.equal(projectState(before, m.id, 'u1'), 'todo');
});

test('a lesson that isn\'t written is not a step: not numbered, not on the path, and it blocks nothing', () => {
  const m = model(['b']);
  assert.deepEqual(routeTopics(m), ['a', 'c', 'd']);
  assert.deepEqual(m.waiting, ['b']);
  assert.equal(lessonNumber(m, 'b'), null);
  assert.equal(lessonNumber(m, 'c'), 2);
  assert.deepEqual(m.units.u1.route, ['a'], 'the unit is finished with what exists');
  const p = coursePath(m, emptyEvidence());
  assert.equal(p.total, 3);
  assert.equal(p.waiting, 1);
  const u1 = p.levels.flatMap((l) => l.units).find((u) => u.id === 'u1');
  assert.deepEqual(u1.topics.map((t) => t.id), ['a']);
  assert.equal(u1.more, 1);
  assert.equal(moreIn(m, 'u2'), 0);
  assert.equal(dueProject(m, evidence(m, [read('a')])), 'u1', 'the unit\'s only written lesson is enough');
  const all = model(['a', 'b']);
  assert.deepEqual(coursePath(all, emptyEvidence()).levels.flatMap((l) => l.units).map((u) => u.id), ['u2'], 'a unit with nothing written is not shown');
  // tools that write the lessons still see them on the route
  assert.ok(model(['b'], false).units.u1.route.includes('b'));
});

test('unit files may give a title, a good answer and a checklist, and topics a short edition; events are typed', () => {
  const schemas = Object.fromEntries(SCHEMA_NAMES.map((n) => [n, readJson(`schemas/${n}.json`)]));
  const v = createValidator(Ajv.default || Ajv, schemas, readJson('topic-schema.json'));
  const unit = { schema: 'adhy.unit/1', id: 'u1', title: 'U', status: 'stub', topics: [{ id: 'a', tier: 'must', order: 1 }], capstone: { prompt_md: 'x', uses: [], title: 'T', answer_md: 'A', checklist: ['one'] } };
  assert.deepEqual(v('unit', unit), []);
  const env = { v: 1, id: 'e', dev: 'd', seq: 1, ts: 1, t: 1, rules: 'adhy-core@1', day: '2026-12-22' };
  assert.deepEqual(v('event', { ...env, type: 'project.finish', course: 'c1', unit: 'u1', title: 'T' }), []);
  assert.deepEqual(v('event', { ...env, type: 'project.later', course: 'c1', unit: 'u1', on: true }), []);
  assert.ok(v('event', { ...env, type: 'project.later', course: 'c1', unit: 'u1' }).length, 'on is required');
});

test('the project\'s title and where line', () => {
  assert.deepEqual(projectText({ prompt_md: '**Stars**\n\nDo this.' }, 'U'), { title: 'Stars', task: 'Do this.' });
  assert.deepEqual(projectText({ title: 'Given', prompt_md: 'Do.' }, 'U'), { title: 'Given', task: 'Do.' });
  assert.equal(projectText({ prompt_md: 'Do.' }, 'Files').title, 'Your project: Files');
  assert.match(projectWhere({ prompt_md: 'open it in VS Code' }, true), /VS Code/);
  assert.match(projectWhere({ prompt_md: 'open report.py' }, true), /your own editor/);
  assert.match(projectWhere({ prompt_md: 'x' }, false), /write your answer here/);
  assert.equal(isCodeProject({ prompt_md: 'write `summary.py` there' }), true);
  assert.equal(isCodeProject({ prompt_md: 'Design the caching.' }, ['quiz']), false);
  assert.equal(isCodeProject({ prompt_md: 'x' }, ['code']), true);
});

test('the end of a unit is one path: the mixed practice, then the project, which stays in sight until it is done', () => {
  const m = model();
  m.units.u1.halfwayAfter = 2;
  // the lessons read, then marked practised as a finished practice marks them
  const E = (ids, patch = {}) => { const e = evidence(m, ids.map(read)); for (const id of ids) Object.assign(e.topics[id], { practicedDay: MONDAY, studiedDay: MONDAY }); return { ...e, ...patch }; };
  const state = (e) => unitEnd(m, e, 'u1');
  assert.equal(state(E([])), null, 'the lessons come first');
  const all = E(['a', 'b']);
  assert.deepEqual(openProjects(m, all), ['u1']);
  assert.equal(state(all).project, 'todo');
  assert.equal(state(all).mixed, true);
  assert.equal(dueMixed(m, all), 'u1');
  const sat = E(['a', 'b'], { sets: { h: { halfway: true, status: 'submitted', manifest: { scope: { topics: [{ id: 'a' }] } } } } });
  assert.equal(state(sat).mixed, false);
  assert.equal(dueMixed(m, sat), null);
});

test('a project is named with what the learner will have at the end and its length, in its own words', () => {
  const p = projectPitch({ title: 'Times', prompt_md: 'Your code lives in files. Build a small package about your times. It takes one to two hours. Stop after any step.\n\n**Step 1.** More.' });
  assert.deepEqual(p, { title: 'Times', what: 'Build a small package about your times.', long: 'It takes one to two hours.' });
  assert.equal(projectPitch({ prompt_md: 'Somebody wants a playlist. This unit’s project is that tool.' }).what, 'This unit’s project is that tool.');
});
