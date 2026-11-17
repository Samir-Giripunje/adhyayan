import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchDoubt, words } from '../../app/core/doubt.js';
import { strataContent } from './fixtures.js';

const content = strataContent();
const topic = content.topics[content.primary];

test('a doubt matches its anticipated answer by phrase', () => {
  const d = topic.anticipated_doubts[0];
  assert.equal(matchDoubt(d.question, { beat: d.beat, selection: '' }, topic).id, d.id);
  assert.equal(matchDoubt('zzz qqq', { selection: '' }, topic), null);
  assert.deepEqual(words('Why is the cosine used?'), ['cosine', 'used']);
});
