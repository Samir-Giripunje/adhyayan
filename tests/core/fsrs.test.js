import { test } from 'node:test';
import assert from 'node:assert/strict';
import { review, emptyCard, retrievability, spacingBonus, Rating, nextInterval } from '../../app/core/fsrs.js';
import { DAY_MS } from '../../app/core/util.js';

const T0 = Date.UTC(2026, 10, 23, 9);
function path(g, n) {
  let c = emptyCard(), t = T0;
  const out = [];
  for (let i = 0; i < n; i++) { c = review(c, t, g); out.push(Math.round((c.due - t) / DAY_MS)); t = c.due; }
  return out;
}

test('ts-fsrs 6.0.0 port (enable_short_term false): all-Good 3/14/57/196/586, all-Hard 2/4/9/15, all-Easy 8/66/397 (FP §9.1)', () => {
  assert.deepEqual(path(Rating.Good, 5), [3, 14, 57, 196, 586]);
  assert.deepEqual(path(Rating.Hard, 4), [2, 4, 9, 15]);
  assert.deepEqual(path(Rating.Easy, 3), [8, 66, 397]);
});

test('a first Good (stability 2.3065) checkpointed the next day and rated Good reaches 7.3153: due in 7 days', () => {
  const c1 = review(emptyCard(), T0, Rating.Good);
  assert.equal(c1.stability, 2.3065);
  const c2 = review(c1, T0 + DAY_MS, Rating.Good);
  assert.equal(c2.stability, 7.31530068);
  assert.equal(c2.scheduled_days, 7);
});

test('Again lapses a review card; retrievability follows the forgetting curve; R = 0.9 at the interval', () => {
  const c1 = review(emptyCard(), T0, Rating.Good);
  const lapsed = review(c1, T0 + 3 * DAY_MS, Rating.Again);
  assert.equal(lapsed.lapses, 1);
  assert.ok(lapsed.stability < c1.stability);
  assert.ok(Math.abs(retrievability({ ...c1, stability: 10 }, T0 + nextInterval(10) * DAY_MS) - 0.9) < 0.01);
  assert.equal(retrievability(emptyCard(), T0), 0);
});

test('B(I) = min(2, 1 + 0.25·log2(1 + I)): 1 → 1.25, 7 → 1.75, 14 → 1.98, ≥ 15 → 2', () => {
  assert.equal(spacingBonus(1), 1.25);
  assert.equal(spacingBonus(7), 1.75);
  assert.equal(Math.round(spacingBonus(14) * 100) / 100, 1.98);
  assert.equal(spacingBonus(15), 2);
  assert.equal(spacingBonus(400), 2);
});
