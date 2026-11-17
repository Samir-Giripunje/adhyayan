import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindAllowed, freshLadder, ladderStep, override, earlyExit, enoughForToday, START_RUNG } from '../../app/core/ladder.js';
import { readJson } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';

const profiles = readJson('framework/profiles.json');
const hit = (family, level = 2, extra = {}) => ({ family, level, first: true, correct: true, ...extra });

test('F10: faded code at L1 (pattern-track) and assertion–reason at L4 both validate; independent code at L1 does not', () => {
  assert.equal(kindAllowed('code', 1, { profiles, archetype: 'pattern-track', scaffold: 'faded' }), true);
  assert.equal(kindAllowed('assert_reason', 4, { profiles, archetype: 'concept' }), true);
  assert.equal(kindAllowed('code', 1, { profiles, archetype: 'concept', scaffold: 'faded' }), false);
  assert.equal(kindAllowed('code', 1, { profiles, archetype: 'pattern-track', scaffold: 'independent' }), false);
  assert.equal(kindAllowed('assert_reason', 1, { profiles }), false, 'below its minimum rung');
  const base = readJson('atlas/topics/emb-cosine/items.json').find((x) => x.kind === 'code');
  const items = [{ ...base, id: 'emb-cosine/f10-faded', level: 1, scaffold: 'faded' }, { ...readJson('atlas/topics/emb-model/items.json').find((x) => x.kind === 'assert_reason'), id: 'emb-model/f10-ar', level: 4 }];
  assert.deepEqual(validator()('items', items), []);
});

test('promotion needs 2 unaided first-attempt successes on different families; demotion follows 2 consecutive misses and offers a repair', () => {
  let s = freshLadder();
  assert.equal(s.rung, START_RUNG);
  s = ladderStep(s, hit('f1')).state;
  s = ladderStep(s, hit('f1')).state;
  assert.equal(s.rung, 2, 'same family twice does not promote');
  const up = ladderStep(s, hit('f2'));
  assert.equal(up.state.rung, 3);
  assert.match(up.move.why, /promote/);
  let d = ladderStep(up.state, { family: 'a', level: 3, first: true, correct: false }).state;
  const down = ladderStep(d, { family: 'b', level: 3, first: true, correct: false });
  assert.equal(down.state.rung, 2);
  assert.equal(down.move.repair, true);
});

test('assisted or revealed attempts never promote; a revealed attempt counts as a miss; a correct guess is neither', () => {
  let s = freshLadder();
  s = ladderStep(s, hit('f1', 2, { assisted: true })).state;
  s = ladderStep(s, hit('f2', 2, { confidence: 'guess' })).state;
  assert.equal(s.hits.length, 0);
  assert.equal(s.misses, 0);
  s = ladderStep(s, hit('f3', 2, { revealed: true })).state;
  assert.equal(s.misses, 1);
});

test('early exit: first 5 all correct, unaided, first attempt and fast; learner overrides; anti-grind', () => {
  const est = { a: 60, b: 60, c: 60, d: 60, e: 60 };
  const fast = ['a', 'b', 'c', 'd', 'e'].map((item) => ({ item, correct: true, first: true, seconds: 40 }));
  assert.equal(earlyExit(fast, est), true);
  assert.equal(earlyExit(fast.map((x, i) => (i === 2 ? { ...x, seconds: 55 } : x)), est), false);
  assert.equal(override(freshLadder(), 'harder').state.rung, 3);
  const back = override(override(freshLadder(), 'harder').state, 'same');
  assert.equal(back.state.rung, 2);
  assert.equal(enoughForToday({ a: 3, b: 4 }, {}), true);
  assert.equal(enoughForToday({ a: 2 }, { a: 3 }), true);
  assert.equal(enoughForToday({ a: 2 }, { a: 1 }), false);
});
