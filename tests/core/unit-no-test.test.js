// A unit that says it has no test ("test": false; its mock interviews are the test): nothing is planned, shown or asked
// by the gates, and what a learner did before the unit said so still replays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planModel } from '../../app/core/model.js';
import { coursePath } from '../../app/core/next.js';
import { courseStory } from '../../app/core/house.js';
import { emptyEvidence, foldEvidence } from '../../app/core/evidence.js';
import { unitTestState } from '../../app/core/unittest.js';
import { unitObligation, lastUnitTestDay } from '../../app/core/obligations.js';
import { projectState } from '../../app/core/project.js';
import { lint } from '../../app/core/lint.js';
import { stockReport } from '../../app/core/stock.js';
import { validator, loadCourseBundle, readJson, code } from '../../tools/node.mjs';
import { atDay, dateOf } from '../../app/core/cal.js';
import { synthCourse, seed } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a', n: 2 }, { id: 'b', n: 2 }] }, { id: 'u2', topics: [{ id: 'c', n: 2 }] }] });
const unit = (id, extra = {}) => ({ id, title: id, topics: [], ...extra });
const model = (extra = { test: false }) => planModel({ course: c.course, units: { u1: unit('u1', extra), u2: unit('u2') }, topics: c.topics, writtenOnly: true });
const story = (m, E) => courseStory({ model: m, E, path: coursePath(m, E), title: 'A course', project: (u) => projectState(E, m.id, u) });

test('the unit file may say it, as true or false and nothing else', () => {
  const stub = readJson(code('tests', 'schemas', 'unit.valid.json'));
  assert.deepEqual(validator()('unit', { ...stub, test: false }), []);
  assert.ok(validator()('unit', { ...stub, test: 'no' }).length > 0);
});

test('no test is planned for it, and none stands on its path or in its room', () => {
  const m = model();
  const E = seed(m, { topics: { a: { practiced: MONDAY }, b: { practiced: MONDAY } } });
  assert.deepEqual(unitTestState(m, E, 'u1', MONDAY + 3), { status: 'none' });
  assert.equal(unitObligation(m, E, 'u1', MONDAY + 3), null);
  assert.notEqual(unitTestState(model({}), E, 'u1', MONDAY + 3).status, 'none', 'the same unit with a test has one');
  const units = coursePath(m, E).levels.flatMap((l) => l.units);
  assert.deepEqual(units.map((u) => [u.id, u.nodes.some((n) => n.type === 'test')]), [['u1', false], ['u2', true]]);
  const s = story(m, E);
  assert.equal(s.byId.u1.test, 'none');
  assert.equal(s.stages[0].passed, false, 'the other unit still has its test to pass');
  assert.deepEqual(lastUnitTestDay(m, E), { done: false });
});

test('a test handed in before the unit dropped it still replays, and nothing is lost', () => {
  const ts = atDay(MONDAY);
  const ev = (seq, type, payload) => ({ v: 1, id: `e${seq}`, dev: 't', seq, ts: ts + seq * 1000, rules: 'adhy-core@1', day: dateOf(MONDAY), type, ...payload });
  const events = [
    ev(1, 'paper.created', { attempt: 'p1', blueprint: 'unit-test@2', manifest: { id: 'p1', obligation: 'unit:u1', kind: 'unit', topics: [{ id: 'a', qualification: 'concept', items: [] }] } }),
    ev(2, 'paper.meta', { attempt: 'p1', meta: { obligation: 'unit:u1', unit: 'u1' } }),
    ev(3, 'paper.submitted', { attempt: 'p1', part: 0, answered: 3, blanks: 0, minutes: 5 }),
  ];
  const had = model({});
  const has = model();
  assert.deepEqual(foldEvidence(events, has.info), foldEvidence(events, had.info));
  assert.equal(unitTestState(has, foldEvidence(events, has.info), 'u1', MONDAY + 3).status, unitTestState(had, foldEvidence(events, had.info), 'u1', MONDAY + 3).status);
});

test('the gates ask for no contract pool and no two forms, and for everything else still', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  const of = (bundle) => Object.fromEntries(lint(bundle, { phases: ['T', 'U'] }).map((x) => [x.id, x]));
  const topic = Object.values(b.topics).find((t) => t.status === 'stocked');
  const unitId = b.course.placements[topic.id].unit;
  const bare = { ...b, sealed: { ...b.sealed, [topic.id]: { A: [], B: [] } } };
  assert.ok(of(bare).L7.failures.some((f) => f.message === 'no sealed contract item'));
  assert.equal(of(bare).L16.result, 'fail');
  const none = { ...bare, units: { ...b.units, [unitId]: { ...b.units[unitId], test: false } } };
  assert.deepEqual(of(none).L7.failures.filter((f) => f.target.startsWith(topic.id)), []);
  assert.ok(!of(none).L16.failures.some((f) => f.target.startsWith(topic.id)));
  const unpractised = { ...none, items: { ...none.items, [topic.id]: [] } };
  assert.ok(of(unpractised).L7.failures.some((f) => f.message === 'no practice item'), 'the rest of L7 holds');
  const rows = (noTest) => stockReport(topic, b.items[topic.id], { A: [], B: [] }, b.profiles, { noTest }).filter((r) => !r.ok).map((r) => r.id);
  assert.ok(rows(false).includes('form-A') && rows(false).includes('form-B'));
  assert.deepEqual(rows(true).filter((id) => /^(form|unit-test|lab-check)/.test(id)), []);
});
