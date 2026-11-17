import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adaptStrata, primaryTopicId, crumbsFor, topicStats } from '../../app/core/legacy.js';
import { strataContent } from './fixtures.js';

test('the primary topic is the first roadmap topic with full content, never hard-coded', () => {
  const c = strataContent();
  assert.equal(c.primary, 'embeddings');
  assert.notEqual(c.topics[c.primary].status, 'stub');
  const roadmap = { title: 'R', sections: [{ title: 'S', nodes: [{ id: 'a', file: 'a.json' }, { id: 'b', file: 'b.json' }] }] };
  assert.equal(primaryTopicId(roadmap, { a: { status: 'stub' }, b: { status: 'sample' } }), 'b');
  assert.deepEqual(crumbsFor(roadmap, 'b'), ['R', 'S']);
});

test('the adapter indexes every Strata question, KC and beat', () => {
  const c = strataContent();
  const t = c.topics[c.primary];
  const st = topicStats(t);
  assert.equal(st.beats, 17);
  assert.equal(Object.values(c.beats).filter((b) => b.topic === t.id).length, 17);
  assert.ok(c.q['q-dpp-b1']);
  assert.equal(c.kc['kc-dot-cosine'].topic, t.id);
  assert.equal(adaptStrata({ roadmap: c.roadmap, topics: {} }).primary, null);
});
