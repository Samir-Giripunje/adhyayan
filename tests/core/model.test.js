import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse } from './course-fixtures.js';
import { reviewAllowance, budgetOf, routeOrder, planModel } from '../../app/core/model.js';
import { courseModel } from '../../app/core/lint.js';
import { unitNumbers } from '../../app/core/util.js';
import { levelsOf } from '../../app/core/next.js';

test('the plan model of the embeddings course: order, route, units, halfway, labels and budget', () => {
  const { model } = loadCourse('embeddings-semantic-search');
  assert.equal(model.order.length, 17);
  assert.equal(routeOrder(model).length, 16);
  assert.deepEqual(model.unitOrder, ['emb-u1-meaning', 'emb-u2-retrieval', 'emb-u3-scale']);
  assert.equal(model.units['emb-u1-meaning'].halfwayAfter, 3);
  assert.equal(model.info['emb-cosine'].label, '1.3');
  assert.equal(model.info['emb-cosine'].mode, 'code');
  assert.equal(model.info['emb-cosine'].beats.length, 4);
  assert.equal(model.info['emb-cosine'].exitMin, 4);
  assert.equal(model.budget.D, 60);
  assert.equal(model.budget.R, 15);
  assert.equal(model.setShare, 0.25);
});

test('R = max(15, round-half-up(0.25 × D)); a settings override replaces the course budget', () => {
  assert.deepEqual([30, 60, 90, 120, 180].map(reviewAllowance), [15, 15, 23, 30, 45]);
  const { course } = loadCourse('embeddings-semantic-search');
  const b = budgetOf(course, { daily_min: 120, review_min: undefined });
  assert.equal(b.D, 120);
  assert.equal(b.study.size, 4);
});

// App batch 7, item 5: a unit is numbered by its position in the course, as the course outline (path.js) numbers it,
// not by the "-u<n>" in its id. sd-u0a-… and sd-u0b-… both read "Unit 0" before.
test('units are numbered by their position in the course, not by the number in their id', () => {
  const units = ['sd-u0a-find-the-server', 'sd-u0b-talk-to-the-server', 'sd-u1-one-box', 'sd-u2-many-boxes'];
  const topicIds = ['sd-dns', 'sd-ip', 'sd-http', 'sd-tcp', 'sd-box', 'sd-lb'];
  const unitOf = { 'sd-dns': 0, 'sd-ip': 0, 'sd-http': 1, 'sd-tcp': 1, 'sd-box': 2, 'sd-lb': 3 };
  const course = {
    id: 'system-design', goal: { target: 'skill' }, cadence: {}, budget: { daily_min: 30, days: ['mon', 'wed', 'fri'] },
    stages: [{ id: 's1', title: 'Start', units: units.slice(0, 2) }, { id: 's2', title: 'Then', units: units.slice(2) }],
    placements: Object.fromEntries(topicIds.map((t, i) => [t, { unit: units[unitOf[t]], tier: 'must', order: i + 1 }])),
    committed_route: { topics: topicIds },
  };
  const topic = (id) => ({ id, title: id, kcs: [{ id: `${id}-k1` }], requires: [], size: 'standard', status: 'stub' });
  const topics = Object.fromEntries(topicIds.map((t) => [t, topic(t)]));
  assert.deepEqual(unitNumbers(course), { 'sd-u0a-find-the-server': 1, 'sd-u0b-talk-to-the-server': 2, 'sd-u1-one-box': 3, 'sd-u2-many-boxes': 4 });
  const m = courseModel({ course, topics });
  assert.deepEqual(['sd-dns', 'sd-ip', 'sd-http', 'sd-tcp', 'sd-box', 'sd-lb'].map((t) => m.label[t]), ['1.1', '1.2', '2.1', '2.2', '3.1', '4.1']);
  assert.equal(m.unitNo['sd-u0b-talk-to-the-server'], 2);
  const p = planModel({ course, topics });
  assert.equal(p.info['sd-http'].label, '2.1');
  assert.equal(p.info['sd-dns'].label, '1.1');
  // The same numbers the outline gives: its units, in order, numbered from 1.
  const outline = levelsOf({ ...p, stages: course.stages }).flatMap((l) => l.units);
  assert.deepEqual(Object.fromEntries(outline.map((u, i) => [u, i + 1])), unitNumbers(course));
});
