import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSheets, parsePastedList, linkOnlyViolations, canonicalKey, PATTERNS, PENDING } from '../../app/core/sheets.js';
import { listProgress } from '../../app/core/tracker.js';
import { validator } from '../../tools/node.mjs';
import { readJson } from './course-fixtures.js';

const blind = readJson('sheets/blind-75.json'), neet = readJson('sheets/neetcode-150.json');
const records = mergeSheets([blind, neet]);
const rec = (k) => records.find((r) => r.key === k);

test('the sample sheets: valid, link-only, real public metadata, and every pattern and topic tag known', () => {
  const v = validator();
  const dsa = new Set(Object.keys(readJson('tests/golden/dsa/course.json').placements));
  for (const s of [blind, neet]) {
    assert.deepEqual(v('sheet', s), []);
    assert.deepEqual(linkOnlyViolations(s), []);
    for (const p of s.problems) {
      assert.equal(p.key, canonicalKey(p.url));
      assert.match(p.url, /^https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/$/);
      assert.ok(p.patterns.every((x) => PATTERNS[x]), `${p.key} patterns`);
      assert.ok(p.topics.every((x) => dsa.has(x)), `${p.key} topics map to the DSA golden`);
      assert.equal(p.rung, { Easy: 2, Medium: 3, Hard: 4 }[p.difficulty_label]);
    }
  }
  assert.deepEqual([blind.problems.length, neet.problems.length], [25, 28]);
});

test('cross-list duplicates import as one record with one membership per list (§10.1)', () => {
  assert.equal(records.length, 35);
  assert.equal(new Set(records.map((r) => r.key)).size, 35);
  assert.equal(records.filter((r) => r.lists.length === 2).length, 18);
  assert.deepEqual(rec('lc:two-sum').lists.map((m) => [m.id, m.section]), [['blind-75', 'Array'], ['neetcode-150', 'Arrays & Hashing']]);
  const pasted = parsePastedList('title,url,difficulty,section\nTwo Sum,https://leetcode.com/problems/two-sum/,Easy,Warm-up\n"Jump Game",https://leetcode.com/problems/jump-game/,Medium,Greedy', { list: 'mine', known: records });
  assert.deepEqual(validator()('sheet', pasted), []);
  const all = mergeSheets([blind, neet, pasted]);
  assert.equal(all.length, 36);
  const two = all.find((r) => r.key === 'lc:two-sum');
  assert.deepEqual(two.lists.map((m) => m.id), ['blind-75', 'neetcode-150', 'mine']);
  assert.equal(two.gist, rec('lc:two-sum').gist, 'our gist and hints carry over by key');
  assert.equal(all.find((r) => r.key === 'lc:jump-game').gist, PENDING.gist);
  assert.deepEqual(linkOnlyViolations({ problems: [{ ...pasted.problems[0], statement: 'Given an array…' }] }).length, 1, 'statements are refused');
  assert.deepEqual(listProgress(all, {}).mine, { id: 'mine', total: 2, attempted: 0, solved: 0, mastered: 0 });
});

