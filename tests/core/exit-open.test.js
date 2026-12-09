// App batch 5, item 10: the exit ticket's pass counts only auto-graded items. An open item (class "judged") is practice:
// shown with its model answer, never scored, never retried. Frozen, in-test fixtures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldEvidence, exitOpenSlots, exitNeeded, exitPassed } from '../../app/core/evidence.js';
import { planModel } from '../../app/core/model.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { synthCourse } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const c = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'q', n: 2, min: 19 }] }] }); // exit ticket q/exit-1..3
const items = { q: [{ id: 'q/exit-1', class: 'mcq' }, { id: 'q/exit-2', class: 'predict' }, { id: 'q/exit-3', class: 'judged' }] };
const unitFiles = { u1: { id: 'u1', title: 'Unit u1', topics: [{ id: 'q' }] } };
const model = planModel({ course: c.course, units: unitFiles, topics: c.topics, items });
const info = model.info;
let seq = 0;
const g = (topic, slot, cls, correct, day = MONDAY) => { seq++; const ts = atDay(day) + seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, t: ts, rules: 'adhy-core@1', day: dateOf(day), type: 'graded', item: `${topic}/exit-${slot}`, version: 1, family: `f${slot}`, kind: 'single', cls, level: 1, topic, kcs: [`${topic}-k1`], ctx: 'exit', ref: topic, slot, correct, first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 30 }; };

test('exitOpenSlots lists the judged exit items; planModel carries them into info.exitOpen', () => {
  assert.deepEqual(exitOpenSlots(c.topics.q, items.q), [3]);
  assert.deepEqual(info.q.exitOpen, [3]);
  assert.equal(info.q.exitSlots, 3, 'the ticket is still three items long');
  assert.equal(exitNeeded(info.q), 2);
  // without items the model behaves as before: every slot must be right
  assert.equal(exitNeeded(synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'q', n: 2, min: 19 }] }] }).model.info.q), 3);
});

test('the pass needs only the auto-graded items: two right and an open answer passes', () => {
  const E = foldEvidence([g('q', 1, 'mcq', true), g('q', 2, 'predict', true), g('q', 3, 'judged', false)], info);
  assert.ok(E.topics.q.exitPassedDay != null, 'open item did not gate the pass');
  assert.equal(E.topics.q.exitSlots[3].open, true);
  assert.equal(E.topics.q.exitSlots[3].correct, false);
  assert.ok(exitPassed(E.topics.q, info.q));
});

test('an open item answered alone does not pass; a wrong auto-graded item still blocks', () => {
  const only = foldEvidence([g('q', 3, 'judged', true)], info);
  assert.equal(only.topics.q.exitPassedDay, null);
  assert.equal(only.topics.q.exitSlots[3].correct, false, 'a judged item is never "correct"');
  const miss = foldEvidence([g('q', 1, 'mcq', true), g('q', 2, 'predict', false), g('q', 3, 'judged', true)], info);
  assert.equal(miss.topics.q.exitPassedDay, null);
});

test('an open item pays no quiz XP', () => {
  const E = foldEvidence([g('q', 1, 'mcq', true), g('q', 3, 'judged', true)], info);
  assert.equal(E.ledger.filter((l) => l.key.startsWith('quiz:q:')).length, 1);
  assert.ok(!E.ledger.some((l) => l.key === 'quiz:q:3'));
});

test('a ticket of only open items passes once attempted', () => {
  const allOpen = { ...info.q, exitOpen: [1, 2, 3] };
  const E = foldEvidence([g('q', 1, 'judged', false)], { q: allOpen });
  assert.ok(E.topics.q.exitPassedDay != null);
});
