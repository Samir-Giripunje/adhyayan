import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayQuests } from '../../app/core/quests.js';
import { fold } from '../../app/core/rules.js';
import { strataContent, T0 } from './fixtures.js';

const content = strataContent();

test('a fresh learner gets at most three quests, each with a reason', () => {
  const q = todayQuests(fold([], content), content, T0, '2026-11-19');
  assert.ok(q.length >= 1 && q.length <= 3);
  for (const x of q) assert.ok(x.why && x.href);
  assert.ok(q.some((x) => x.href.includes(`#/t/${content.primary}/`)));
});
