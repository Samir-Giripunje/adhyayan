import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChips, intentFor, courseIdFor, goalCore, DEFAULT_CHIPS } from '../../app/core/intake.js';

test('chip parser reads target, level, depth and daily minutes from the goal text', () => {
  const { chips, parsed_from } = parseChips('System design for interviews, 2 hours a day, deep dive');
  assert.equal(chips.target, 'interview');
  assert.equal(chips.depth, 'deep');
  assert.equal(chips.daily_min, 120);
  assert.deepEqual(parsed_from.map((p) => p.chip).sort(), ['daily_min', 'depth', 'target']);
  assert.equal(parseChips('Rust async, 45 min per day, I am rusty').chips.level, 'rusty');
  assert.equal(parseChips('Rust async, 45 min per day').chips.daily_min, 45);
});

test('"interview-focused" in parentheses sets the target and leaves the course id clean', () => {
  const intent = intentFor('System design (interview-focused)');
  assert.equal(intent.chips.target, 'interview');
  assert.equal(intent.goal_text, 'System design (interview-focused)');
  assert.equal(courseIdFor('System design (interview-focused)'), 'system-design');
  assert.equal(goalCore('DSA for interviews'), 'DSA');
});

test('overrides win over parsed chips; defaults fill the rest; days keep week order', () => {
  const intent = intentFor('Machine Learning', { target: 'job', daily_min: 90, days: ['thu', 'mon', 'sat', 'tue'] });
  assert.deepEqual(intent.chips, { ...DEFAULT_CHIPS, target: 'job', daily_min: 90, days: ['mon', 'tue', 'thu', 'sat'] });
  assert.deepEqual(intent.pasted, []);
});

test('implausible daily minutes are ignored', () => {
  assert.equal(parseChips('learn it in 5 minutes').chips.daily_min, undefined);
});
