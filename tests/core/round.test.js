// A practice interview with a clock (app/core/round.js): the clock, what is written down, the review's sums, the gate.
// Every time here is a number handed in: nobody waits 45 minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN, startRound, elapsed, pause, resume, nextStep, backStep, markBox, unmarkBox, stepOf, restore, slept, cardAt, finish, review, wholes, stepAt, roundIssues, reviewIssues, clockText, asksAgain, speaker, roundText } from '../../app/core/round.js';
import { screenChecks } from '../../app/core/stock.js';
import { validator } from '../../tools/node.mjs';
import { readFileSync } from 'node:fs';
import { flowLesson } from '../content.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { boardOf } from '../../app/core/board.js';
import { lessonText } from '../../app/core/referee.js';

const topic = JSON.parse(readFileSync(new URL('../fixtures/desk/round-topic.json', import.meta.url), 'utf8'));
const round = topic.screens[0].blocks[0];
const look = topic.screens[1].blocks[0];
const withOthers = topic.screens[2].blocks[0];
const T0 = 1_800_000_000_000;
const at = (m, s = 0) => T0 + m * MIN + s * 1000;

test('each card stands from its own minute', () => {
  const r = startRound(T0, round);
  const card = (t) => round.cards[cardAt(round, elapsed(r, t, round))].at;
  assert.deepEqual([at(0), at(3, 59), at(4), at(19, 59), at(20), at(29), at(36), at(44)].map(card), [0, 0, 4, 4, 20, 29, 36, 36]);
  assert.equal(elapsed(r, at(50), round), 45 * MIN, 'the clock stops at the end');
  assert.equal(clockText(12 * MIN + 5000), '12:05');
});

test('a pause stops the clock and is noted', () => {
  let r = pause(startRound(T0, round), at(10), round);
  assert.equal(elapsed(r, at(30), round), 10 * MIN);
  assert.equal(nextStep(r, at(30), round), r, 'nothing is written down while it is paused');
  assert.equal(markBox(r, at(30), round), r);
  r = resume(r, at(30));
  assert.equal(elapsed(r, at(34), round), 14 * MIN);
  assert.deepEqual(r.pauses, [{ at: 10 * MIN, why: 'asked', from: at(10), to: at(30) }]);
});

test('a step back is kept as it was done: a second visit', () => {
  let r = startRound(T0, round);
  r = nextStep(r, at(4), round);
  r = nextStep(r, at(12), round);
  r = backStep(r, at(14), round);
  assert.equal(stepOf(r), 1);
  r = nextStep(r, at(17), round);
  assert.deepEqual(r.visits.map((v) => [v.step, v.at / MIN]), [[0, 0], [1, 4], [2, 12], [1, 14], [2, 17]]);
  assert.equal(backStep(startRound(T0, round), at(1), round).visits.length, 1, 'there is nothing before the first');
});

test('after a reload the round stands paused at the last moment it was known to run', () => {
  const r = startRound(T0, round);
  const found = restore(r, at(7, 30), round);
  assert.equal(found.since, null);
  assert.equal(elapsed(found, at(300), round), 7.5 * MIN);
  assert.equal(found.pauses[0].why, 'closed');
  assert.equal(restore(found, at(400), round), found, 'a paused round is left as it is');
});

test('after sleep the time asleep is not counted', () => {
  const r = startRound(T0, round);
  assert.equal(slept(r, at(5), at(5, 1), false, round), null);
  assert.equal(slept(r, at(5), at(6), true, round), null, 'a window out of sight gets its timers once a minute');
  const s = slept(r, at(5), at(65), false, round);
  assert.equal(elapsed(s, at(65), round), 5 * MIN);
  assert.equal(s.pauses[0].why, 'slept');
});

test('the review adds up', () => {
  let r = startRound(T0, round);
  r = nextStep(r, at(3, 40), round);          // numbers
  r = nextStep(r, at(9, 20), round);          // calls
  r = nextStep(r, at(14, 10), round);         // the drawing
  r = markBox(r, at(14, 30), round);
  r = backStep(r, at(16), round);             // calls again
  r = nextStep(r, at(17), round);             // the drawing again
  r = nextStep(r, at(25, 30), round);         // the deep part
  const run = finish(r, at(31, 20), round);
  const x = review(round, run, 12);
  assert.equal(x.minutes, 31);
  assert.deepEqual(review(round, finish(resume(pause(r, at(27), round), at(40)), at(44), round)).pauses, [27], 'a pause is noted with its minute');
  assert.deepEqual(x.perStep, [3, 6, 6, 10, 6, 0]);
  assert.equal(x.perStep.reduce((a, b) => a + b, 0), 31, 'the steps add up to the whole');
  assert.equal(x.box, 14);
  assert.equal(x.deep, 25);
  assert.deepEqual(x.asked, { at: 12, step: 2 });
  assert.deepEqual(x.cards.map((c) => [c.at, c.step, c.recorded]), [[0, 0, null], [4, 1, null], [20, 3, null], [29, 4, null]]);
  assert.deepEqual(x.bar.map((p) => p.step), [0, 1, 2, 3, 2, 3, 4], 'the bar is in the order it was done');
  const none = review(round, finish(unmarkBox(r), at(10), round), 12);
  assert.deepEqual([none.box, none.deep, none.asked], [null, null, null], 'what did not happen is left out');
  assert.equal(stepAt(run, 40), null);
  assert.equal(finish(r, at(60), round).how, 'end');
  assert.deepEqual(wholes([1.5, 1.5, 1.5, 1.5]), [2, 2, 1, 1]);
});

test('the gate says in plain words what is wrong', () => {
  assert.deepEqual(roundIssues(round), []);
  assert.deepEqual(reviewIssues(look, [round]), []);
  assert.deepEqual(reviewIssues(withOthers, [round]), []);
  assert.equal(look.others, undefined, 'nobody else stands on the first of the two');
  const bad = (over) => roundIssues({ ...structuredClone(round), ...over }).join('\n');
  assert.match(bad({ minutes: 40 }), /add up to 45, and the round has 40/);
  assert.match(bad({ deep: 'x' }), /names the step that is the deep part/);
  assert.match(bad({ steps: [{ name: 'a' }, ['b', 45]] }), /every step is \[name/);
  assert.match(bad({ cards: [{ at: 1, md: 'a' }] }), /first card comes at minute 0/);
  assert.match(bad({ cards: [{ at: 0, md: 'a' }, { at: 0, md: 'b' }] }), /each later than the one before/);
  assert.match(bad({ cards: [{ at: 0, md: 'a' }, { at: 45, md: 'b' }] }), /before minute 45/);
  assert.match(reviewIssues({ ...look, of: 'rd-other' }, [round]).join(), /there is no round "rd-other"/);
  assert.match(reviewIssues({ ...look, others: [['Dov', [1, 2]]] }, [round]).join(), /Dov: one whole number for each of the 6 steps/);
  assert.match(reviewIssues({ ...look, show: ['bars'] }, [round]).join(), /"show" lists what the review holds/);
});

test('a lesson with a round passes the schema and the screen rows, and its words reach the critic', () => {
  const whole = { ...topic, id: 'sd-x' };
  const issues = screenChecks(whole).find((r) => r.id === 'screens');
  assert.ok(issues.ok, issues.detail);
  const late = structuredClone(whole);
  late.screens.reverse();
  assert.match(screenChecks(late).find((r) => r.id === 'screens').detail, /no round "rd-news-feed"/, 'a review never comes before its round');
  const demo = demoScreens(flowLesson());
  assert.deepEqual(validator()('topic', { ...demo, screens: [...demo.screens, ...topic.screens] }), [], 'the schema takes both blocks');
  assert.match(lessonText(whole), /Minute 20, the interviewer:\nSomebody who sat here before you/);
  assert.match(lessonText(whole), /Noor: 4, 5, 5, 11, 16, 4 minutes; first box at minute 14/);
});

test('a round and its review stand on the right, as what a screen is about', () => {
  for (const b of [round, look]) {
    const { pieces } = boardOf([{ id: 'x', block: { type: 'prose', md: 'Words.' } }, { id: 'y', block: b }]);
    assert.equal(pieces.length, 1);
    assert.equal(pieces[0].name, b === round ? 'The round' : 'Your minutes');
  }
});

test('a round without steps has only its cards', () => {
  const short = { type: 'round', id: 'rd-short', minutes: 15, cards: [0, 3, 5, 7, 9, 11, 13, 14].map((at) => ({ at, md: 'Go on.' })) };
  assert.deepEqual(roundIssues(short), [], 'eight cards at any minute');
  let r = startRound(T0, short);
  assert.equal(nextStep(r, at(2), short), r);
  r = markBox(r, at(2), short);
  const x = review(short, finish(r, at(10), short));
  assert.deepEqual([x.bar, x.perStep, x.asked, x.box], [[], [], null, 2]);
  assert.deepEqual(x.cards.map((c) => [c.at, c.step]), [[0, null], [3, null], [5, null], [7, null], [9, null]]);
  assert.match(reviewIssues({ of: 'rd-short', others: [['Dov', []]] }, [short]).join(), /has no steps/);
});

test('a pause moves where a card falls in a recording that ran on', () => {
  let r = startRound(T0, round);
  r = resume(pause(r, at(10), round), at(16));          // six minutes standing still at minute 10
  r = restore(r, at(31), round);                        // the app closed at clock minute 25 …
  r = resume(r, at(33));                                // … and opened two minutes later
  const x = review(round, finish(r, at(50), round));
  assert.deepEqual(x.cards.map((c) => [c.at, c.recorded && clockText(c.recorded)]), [[0, null], [4, null], [20, '26:00'], [29, '37:00'], [36, '44:00']]);
});

test('a later review of the same round does not ask again, unless it says "ask" itself', () => {
  const rv = (id, of, more = {}) => ({ type: 'round-review', id, of, ...more });
  const list = [rv('rr-1', 'rd-a'), rv('rr-2', 'rd-a'), rv('rr-3', 'rd-a', { ask: 20 }), rv('rr-4', 'rd-b'), rv('rr-5', 'rd-c', { show: ['cards'] }), rv('rr-6', 'rd-c')];
  const lesson = { screens: list.map((b) => ({ blocks: [b] })) };
  assert.deepEqual(list.map((b) => asksAgain(lesson, b)), [true, false, true, true, true, true], 'a review without the minutes never asked');
});

test('who speaks: the card, else the round, else the interviewer', () => {
  const r = { type: 'round', id: 'rd-a', minutes: 10, cards: [{ at: 0, md: 'One.' }, { at: 5, md: 'Two.', from: 'Kaya' }] };
  assert.equal(speaker(r, r.cards[0]), 'The interviewer');
  assert.equal(speaker({ ...r, from: 'Dr Moll' }, r.cards[0]), 'Dr Moll');
  assert.equal(speaker({ ...r, from: 'Dr Moll' }, r.cards[1]), 'Kaya');
  assert.match(roundText(r), /Minute 0, the interviewer:/);
  assert.match(roundText(r), /Minute 5, Kaya:/);
  assert.deepEqual(review(r, { date: 0, ms: 10 * MIN, visits: [], box: null, pauses: [] }).cards.map((c) => c.who), ['The interviewer', 'Kaya']);
  assert.deepEqual(roundIssues(r), []);
  assert.match(roundIssues({ ...r, from: ' ' }).join(), /who speaks/);
});
