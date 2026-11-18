import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jargonHits, HIDDEN } from '../../app/core/jargon.js';

test('every hide-list term from the old screens is caught', () => {
  const old = [
    'next must topic; unit opens: guard 111.5 ≤ 144', 'the KC ceiling binds', 'K 3, s 0.3', '≈ 30.4 weeks · p90 33.6', 'median of 101 seeded runs',
    'WHY', 'L2 Apply', 'Session Set', 'Forge · generate more', 'Abhyas', 'Exit ticket', '81 must · 9 recommended · 44 optional', 'Proposed edits from the critic',
    'drafted', 'Receipts', "Today's budget", 'sealed forms', 'evidence guard', 'the manifest freezes', 'MOCK', 'run /adhy-work', 'No agent', 'Format axis · Appendix F.1',
    'Close the day', 'Your ladder', 'audit item', 'Halfway check', '1 knowledge component', 'quiz mode',
  ];
  for (const s of old) assert.ok(jargonHits(s).length > 0, s);
});

test('the plain words the design allows pass', () => {
  for (const s of ['About 7 weeks at 1 h/day', 'Topic 6 of 29', 'Next: Lesson 6 · HTTP requests · 10 min', '+20 XP', '🔥 4 · 320 XP', 'Practice · 5 problems', 'Quick check', 'Unit 1 complete', 'Retry missed', 'Save and leave', 'Flag question', 'Basics → Core → Advanced → Interview', 'Use at work', 'Mixed practice · The request path', 'Fix-up · DNS', 'You must answer every question', 'Client-server and three-tier architecture']) {
    assert.deepEqual(jargonHits(s), [], s);
  }
});

test('each rule has an id and reports where it matched', () => {
  assert.equal(new Set(HIDDEN.map((h) => h.id)).size, HIDDEN.length);
  assert.match(jargonHits('Plan · the KC ceiling binds today')[0].at, /KC ceiling/);
});
