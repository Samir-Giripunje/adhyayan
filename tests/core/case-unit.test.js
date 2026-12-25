// A unit of case studies may have no project (its lessons are projects already): the schema and lint L4 let it be,
// and nothing that counts or shows a project finds one. Any other unit still needs its project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint } from '../../app/core/lint.js';
import { planModel } from '../../app/core/model.js';
import { coursePath } from '../../app/core/next.js';
import { courseStory, roomLamps } from '../../app/core/house.js';
import { foldEvidence } from '../../app/core/evidence.js';
import { unitEnd, openProjects, projectState } from '../../app/core/project.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { validator, loadCourseBundle } from '../../tools/node.mjs';
import { synthCourse } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const v = validator();
const drop = ({ capstone, ...unit }) => unit;

for (const status of ['drafted', 'stocked']) {
  test(`schema: a ${status} unit goes without a project only if it is a case study`, () => {
    const b = loadCourseBundle('embeddings-semantic-search');
    const unit = drop(Object.values(b.units)[0]);
    const u = { ...unit, status };
    const missing = (x) => v('unit', x).filter((e) => /capstone/.test(e));
    assert.deepEqual(v('unit', { ...u, case_study: true }), []);
    assert.ok(missing({ ...u, case_study: false }).length > 0);
    assert.ok(missing((({ case_study, ...rest }) => rest)(u)).length > 0);
  });
}

test('L4: a case-study unit without a project passes, any other unit without one fails', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  const id = Object.keys(b.units)[0];
  const l4 = (unit) => lint({ ...b, units: { ...b.units, [id]: unit } }).find((r) => r.id === 'L4');
  const unit = drop(b.units[id]);
  assert.equal(l4({ ...unit, case_study: true }).result, 'pass');
  assert.equal(l4({ ...unit, case_study: false }).result, 'fail');
  // a case study that does have a project is held to it
  assert.equal(l4({ ...b.units[id], case_study: true, capstone: { ...b.units[id].capstone, uses: [] } }).result, 'fail');
  // the bench is asked of every unit
  const { bench, ...bare } = unit;
  assert.equal(l4({ ...bare, case_study: true }).result, 'fail');
});

test('a unit with no project: none to start, to leave open or to light a lamp', () => {
  const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'a', n: 2, min: 20 }, { id: 'b', n: 2, min: 20 }] }] });
  const units = { u1: { id: 'u1', title: 'Cases', topics: [], case_study: true } };
  const model = planModel({ course: c.course, units, topics: c.topics, writtenOnly: true });
  assert.equal(model.units.u1.project, null);
  let seq = 0;
  const ev = (type, payload) => { const ts = atDay(MONDAY) + ++seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, t: ts, rules: 'adhy-core@1', day: dateOf(MONDAY), type, ...payload }; };
  const done = (id) => [ev('lesson.beat', { topic: id, beat: `${id}-b`, part: 'p', kcs: [], minutes: 5 }), ev('set.frozen', { manifest: { id: `s-${id}`, items: [{ item: `i-${id}`, slot: 'x' }], scope: { topics: [{ id, kcs: [] }] } } }), ev('set.submitted', { set: `s-${id}` })];
  const E = foldEvidence([...done('a'), ...done('b')], model.info);
  assert.equal(unitEnd(model, E, 'u1').project, null);
  assert.deepEqual(openProjects(model, E), []);
  const path = coursePath(model, E);
  assert.deepEqual(path.levels.flatMap((l) => l.units.flatMap((u) => u.nodes)).filter((n) => n.type === 'project'), []);
  const unit = courseStory({ model, E, path, title: 'A course', project: (u) => projectState(E, model.id, u) }).byId.u1;
  assert.equal(unit.project, null);
  assert.equal(unit.done, true);
  // a room drawn with two lamps more than its lessons is still lit whole: no lamp waits for a project
  assert.deepEqual(roomLamps(unit, 4), [1, 1, 1, 1]);
});
