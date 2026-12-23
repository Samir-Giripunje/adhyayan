// Where a learner stands with a unit's test (app/core/unittest.js): what is missing, when it opens, and that a test
// taken ahead of the plan counts like any other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitTestState, unitStanding, standLine, topicNeed, lessonNote, testLine, testShort, whenWords, firstGo, firstGoLine } from '../../app/core/unittest.js';
import { foldEvidence, applyEvent } from '../../app/core/evidence.js';
import { atDay, dateOf, nextStudyDay } from '../../app/core/cal.js';
import { synthCourse, synthStock, seed } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const course = () => {
  const c = synthCourse({ units: [{ id: 'u1', topics: [{ id: 'A' }, { id: 'B' }] }] });
  synthStock(c.model);
  return c.model;
};
const day = MONDAY + 3; // Thursday; the learner studies Mon, Tue, Thu, Sat

test('what is still missing is named lesson by lesson, and a lesson says what there is to show for it', () => {
  const model = course();
  const E = seed(model, {});
  assert.deepEqual(unitTestState(model, E, 'u1', day).missing, [{ id: 'A', need: 'lesson' }, { id: 'B', need: 'lesson' }]);
  assert.equal(lessonNote(model, E, 'A'), null, 'not begun');

  seed(model, { topics: { A: { studied: day }, B: { lesson: day } } }, E);
  E.topics.A.setDays = []; // the lesson read, no practice yet
  E.topics.B.beats.add(model.info.B.beats[0]?.id);
  assert.equal(topicNeed(model, E, 'A'), 'practice');
  assert.equal(lessonNote(model, E, 'A'), 'Read · practice still to do');
  E.topics.A.setDays = [day];
  E.topics.A.setsBeforePracticed = 1;
  assert.equal(topicNeed(model, E, 'A'), 'again');
  assert.equal(lessonNote(model, E, 'A'), 'Still to do: finish its quick check');
  E.topics.A.exitSlots = Object.fromEntries(Array.from({ length: model.info.A.exitSlots }, (_, i) => [i + 1, { correct: true, items: [] }]));
  E.topics.A.missed = { 'A/s0': { kcs: [] }, 'A/s1': { kcs: [] } };
  assert.equal(lessonNote(model, E, 'A'), 'Still to do: put 2 questions right');
  E.topics.A.missed = {};
  const s = unitTestState(model, E, 'u1', day);
  assert.equal(s.status, 'missing');
  assert.match(testLine(s, day), /^Not open yet\./);
  assert.equal(testShort(s, day), '2 lessons to do first');
});

test('all lessons done: tomorrow in the plan, open today to somebody ahead of it, plain on the day', () => {
  const model = course();
  const E = seed(model, { topics: { A: { practiced: day }, B: { practiced: day } } });
  const early = unitTestState(model, E, 'u1', day);
  assert.equal(early.status, 'early');
  assert.equal(early.due, nextStudyDay(day, model.budget.study));
  assert.equal(early.ob.id, 'unit:u1');
  assert.equal(testShort(early, day), 'Opens on Saturday · or take it now');
  assert.match(testLine(early, day), /Your plan has the test on Saturday.*You can take it now, and it counts\./);
  assert.equal(unitTestState(model, E, 'u1', early.due).status, 'due');
  assert.equal(whenWords(day + 1, day), 'tomorrow');
});

test('a lesson practised twice and still shaky does not hold the test back, and is asked in it', () => {
  const model = course();
  const E = seed(model, { topics: { A: { practiced: day }, B: { studied: day } } });
  E.topics.B.setDays = [day, day];
  E.topics.B.setsBeforePracticed = 2;
  const s = unitTestState(model, E, 'u1', day);
  assert.equal(s.status, 'early');
  assert.deepEqual(s.shaky, ['B']);
  assert.deepEqual(s.ob.entries.map((e) => e.id), ['A', 'B']);
  assert.match(testLine(s, day), /^You have practised every lesson\. /, 'never "done" while one is shaky');
  // one screen's count is every screen's: what is done, and what is still shaky
  const stand = unitStanding(model, E, 'u1', day);
  assert.equal(standLine(stand, model, 'Unit', E), `Unit: 1 of 2 lessons done. Still to do in ${model.info.B.title}: finish its quick check.`);
});

test('a test taken ahead of the plan proves what it passes; the same day without the choice does not', () => {
  const model = course();
  let seq = 0;
  const ev = (type, payload) => { seq++; const ts = atDay(day) + seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, day: dateOf(day), type, t: ts, rules: 'adhy-core@1', ...payload }; };
  for (const early of [true, false]) {
    const E = foldEvidence([], model.info);
    seed(model, { topics: { A: { practiced: day } } }, E);
    const entry = { id: 'A', qualification: 'concept', kcs: model.info.A.kcs, items: [] };
    E.papers.p = { attempt: 'p', blueprint: 'unit-test@1', kind: 'unit', manifest: { topics: [entry] }, meta: { obligation: 'unit:u1', ...(early ? { early: true } : {}) }, parts: [{ topics: ['A'], minutes: 5, items: [], startedDay: day, submittedDay: null }], graded: {}, voided: new Set(), flags: [], reviewPass: {}, causes: {}, assisted: false, status: 'open' };
    for (const kc of model.info.A.kcs) {
      const item = `A/q-${kc}`;
      entry.items.push(item);
      E.papers.p.graded[item] = { item, correct: true, kcs: [kc], cls: 'predict', confidence: 'think' };
    }
    applyEvent(E, ev('paper.submitted', { attempt: 'p', part: 0, answered: entry.items.length, blanks: 0, minutes: 5 }), model.info);
    assert.equal(E.topics.A.proof.concept != null, early, `early ${early}`);
    assert.equal(unitTestState(model, E, 'u1', day).status, 'taken');
  }
});

test('a unit test handed in blank passes nothing and earns nothing; one right answer beside a blank one still counts', () => {
  const model = course();
  model.info.A.unitTest = 'write';
  let seq = 0;
  const ev = (type, payload) => { seq++; const ts = atDay(day) + seq * 1000; return { v: 1, id: `b${seq}`, dev: 't', seq, ts, day: dateOf(day), type, t: ts, rules: 'adhy-core@1', ...payload }; };
  const hand = (rights) => {
    const E = foldEvidence([], model.info);
    seed(model, { topics: { A: { practiced: day - 1 } } }, E);
    const items = rights.map((_, i) => `A/q${i}`);
    const entry = { id: 'A', qualification: 'concept', writes: true, kcs: model.info.A.kcs, items };
    E.papers.p = { attempt: 'p', blueprint: 'unit-test@2', kind: 'unit', manifest: { topics: [entry] }, meta: { obligation: 'unit:u1' }, parts: [{ topics: ['A'], minutes: 5, items, startedDay: day, submittedDay: null }], graded: {}, voided: new Set(), flags: [], reviewPass: {}, causes: {}, assisted: false, status: 'open' };
    rights.forEach((r, i) => { E.papers.p.graded[items[i]] = { item: items[i], correct: !!r, blank: r == null, kcs: model.info.A.kcs, cls: i ? 'code' : 'predict', confidence: 'think' }; });
    applyEvent(E, ev('paper.submitted', { attempt: 'p', part: 0, answered: 0, blanks: 0, minutes: 5, rule: 'read@2' }), model.info);
    return E;
  };
  // the one reading question and the task, both left blank
  const blank = hand([null, null]);
  assert.equal(blank.papers.p.results.A.reading.pass, false);
  assert.equal(blank.papers.p.results.A.pass, false);
  assert.equal(blank.topics.A.proof.concept ?? null, null);
  assert.deepEqual(blank.ledger.filter((l) => l.xp > 0), []);
  assert.ok(hand([true, null]).topics.A.proof.concept != null, 'the question was answered right');
  assert.ok(hand([false, true]).topics.A.proof.concept != null, 'the task decides: one slip beside a passed task');
  assert.equal(hand([false, false]).topics.A.proof.concept ?? null, null);
});

test('a practice keeps one count: the first go, and what became of the misses since', () => {
  const answers = [{ correct: true }, { correct: true }, { correct: false }, { correct: false }];
  const slots = (second) => [{ correct: true, items: ['x'] }, { correct: second, items: second ? ['y', 'z'] : ['y'] }];
  const before = firstGo(answers, slots(false), 3);
  assert.deepEqual([before.right, before.total, before.missed, before.mended], [3, 6, 3, 0]);
  assert.equal(firstGoLine(before, 'Sets'), "3 to go back to. Retry them now, while it's fresh, to help Sets stick.");
  const after = firstGo(answers, slots(true), 1);
  assert.deepEqual([after.right, after.total], [3, 6], 'the count does not change its base after a retry');
  assert.equal(firstGoLine(after), "You have since put 2 of the 3 you missed right. 1 still to go. Retry it now, while it's fresh.");
  assert.equal(firstGoLine(firstGo(answers, slots(true), 0)), 'You have since put all 3 you missed right.');
  assert.equal(firstGoLine(firstGo([{ correct: true }], [], 0)), '');
});
