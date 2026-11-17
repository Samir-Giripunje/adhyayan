import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDpp } from '../../app/core/dpp.js';
import { fold } from '../../app/core/rules.js';
import { strataContent, T0 } from './fixtures.js';

const content = strataContent();

test('a DPP sheet is deterministic per day and falls back to the primary topic', () => {
  const d = fold([], content);
  const a = generateDpp('2026-11-19', d, content, T0);
  const b = generateDpp('2026-11-19', d, content, T0);
  assert.deepEqual(a, b);
  assert.equal(a.focus, content.primary);
  assert.ok(a.items.some((i) => i.section === 'A'));
  assert.equal(new Set(a.items.map((i) => i.qid)).size, a.items.length);
});
