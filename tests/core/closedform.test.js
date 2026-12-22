import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courseShape, components, closedForm, recallProjection, GATE_CELLS } from '../../app/core/closedform.js';
import { loadCourseBundle } from '../../tools/node.mjs';

const b = loadCourseBundle('embeddings-semantic-search');
const shape = courseShape(b.course, b.architect, b.coursePass);

test('§14 embeddings column is reproduced component by component', () => {
  assert.deepEqual(components(shape), { unit_tests: 108, retests: 22, lab_checks: 55, retained_concept: 108, retained_code: 46, samples: 26, mocks: 0,
    lessons: 346, first_sets: 131, halfway: 24, revision: 24, repairs: 48, reviews: 87 });
});

test('weeks = max(tests ÷ sDdays, total ÷ (D − 3 − h)days) + 1, naming the binding term', () => {
  const c = components(shape);
  assert.deepEqual(closedForm(c, { D: 60, days: 4, s: 0.40 }), { D: 60, days: 4, s: 0.40, h: 6, tests: 365, total: 1025, weeks: 6.02, binding: 'time' });
  assert.equal(closedForm(c, { D: 60, days: 4, s: 0.30 }).binding, 'tests');
  assert.equal(closedForm(c, { D: 120, days: 4, s: 0.40 }).weeks, 3.44);
  assert.equal(GATE_CELLS.length, 9);
});

test('the recall trigger at 10 fires after U2 and merges into the stage exam, which is the final', () => {
  assert.deepEqual(recallProjection(shape), [{ after_unit: 'emb-u2-retrieval', c: 11, merged_into: 'emb-core' }, { after_unit: 'emb-u3-scale', c: 5, merged_into: 'emb-core' }]);
});

test('a lesson with more than four ideas still counts: the estimate is a number (it showed "NaN weeks")', () => {
  const many = { ...shape, route: shape.route.map((t, i) => (i ? t : { ...t, kcs: 6 })) };
  assert.ok(Number.isFinite(closedForm(components(many), { D: 60, days: 4, s: 0.4 }).weeks));
});
