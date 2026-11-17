import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse } from './course-fixtures.js';
import { reviewAllowance, budgetOf, routeOrder } from '../../app/core/model.js';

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
