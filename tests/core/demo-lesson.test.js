// The demo of the lesson features (app/core/demo-lesson.js) is a correct lesson to copy: it validates, passes every
// G1 row and the Python run, and its picture opens at a step and stops twice. Also the gate on stepped pictures
// (start, pauses) and on try steps whose thing to do is a code cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validator, diagramValidator } from '../../tools/node.mjs';
import { demoTopic, PICTURE, CELL_FIX, CELL_RUN } from '../../app/core/demo-lesson.js';
import { lessonReport } from '../../app/core/stock.js';
import { flowParts } from '../../app/core/lesson.js';
import { diagramIssues, diagramSummary, steppedFrom, pauseBefore, playSteps, veilCut, veiledKeys, diagramText } from '../../app/core/diagram.js';
import { lessonText } from '../../app/core/referee.js';
import { blockText } from '../../app/core/tutor.js';
import { lessonCellFailures } from '../../tools/referee.mjs';
import { flowLesson } from '../content.mjs';

const base = flowLesson(); // the frozen flow lesson (tests/fixtures/lessons), never the live topic
const ctx = { validate: diagramValidator(), exists: () => true };
const opts = { validate: diagramValidator(), exists: () => true };
const failing = (t) => lessonReport(t, ctx).filter((x) => !x.ok).map((x) => `${x.id}: ${x.detail}`);
const P = (over = {}) => ({ ...structuredClone(PICTURE), ...over });
const has = (list, re) => list.some((m) => re.test(m));

test('the demo lesson validates, passes every G1 row and its cells run right with real Python', () => {
  const t = demoTopic(base);
  assert.deepEqual(validator()('topic', t), []);
  assert.deepEqual(failing(t), []);
  assert.deepEqual(lessonCellFailures(t), []);
});

test('a stepped picture: start and pauses validate, and the gate holds them to the steps there are', () => {
  assert.deepEqual(diagramValidator()(PICTURE), []);
  assert.deepEqual(diagramIssues(PICTURE, opts), []);
  assert.equal(steppedFrom(PICTURE), 1);
  assert.equal(pauseBefore(PICTURE, 0), null);
  assert.equal(pauseBefore(PICTURE, 1).guess, true, 'k is 0-based: the move to step 2');
  assert.equal(pauseBefore(PICTURE, 2).turn.id, 'tn-demo-which-changes');
  assert.equal(playSteps(PICTURE).length, 6);
  assert.match(diagramSummary(PICTURE), /Before step 2 it stops and asks \(a guess, no marks\): Line 2 is next/);
  assert.match(diagramSummary(PICTURE), /Before step 3 it stops and asks: `amounts\.remove\(430\)` is next/);

  const old = P({ start: undefined, pauses: undefined });
  delete old.start; delete old.pauses;
  assert.deepEqual(diagramIssues(old, opts), [], 'a picture without the new fields is as before');
  assert.equal(steppedFrom(old), null);
  assert.equal(pauseBefore(old, 1), null);

  const issues = (b) => diagramIssues(b, opts);
  assert.ok(has(issues({ ...old, pauses: PICTURE.pauses }), /pauses need start/));
  assert.ok(has(issues(P({ start: 6 })), /start 6 must be a step from 1 to 5/));
  assert.ok(has(issues(P({ pauses: [{ ...PICTURE.pauses[0], before: 1 }] })), /pauses\/0\/before must be >= 2|a pause before step 1/));
  assert.ok(has(issues(P({ pauses: [{ ...PICTURE.pauses[0], before: 7 }] })), /a pause before step 7/));
  assert.ok(has(issues(P({ pauses: [PICTURE.pauses[0], { ...PICTURE.pauses[1], before: 2 }] })), /two pauses before step 2/));
  assert.ok(has(issues(P({ pauses: [PICTURE.pauses[0], PICTURE.pauses[1], { ...PICTURE.pauses[1], before: 4 }, { ...PICTURE.pauses[1], before: 5 }] })), /more than 3 items|4 pauses \(at most 3\)/));
  const fill = { type: 'turn', id: 'tn-x', form: 'order', prompt_md: 'Put them in order.', spec: { items: [{ id: 'a', md: 'A' }, { id: 'b', md: 'B' }, { id: 'c', md: 'C' }] }, explain_md: 'A first.' };
  assert.ok(has(issues(P({ pauses: [{ before: 2, guess: true, turn: fill }] })), /a guess is a pick or a number/));
  assert.ok(diagramValidator()(P({ pauses: [{ before: 2 }] })).length > 0, 'a pause needs a turn (schema)');
  assert.ok(diagramValidator()(P({ start: 0 })).length > 0, 'start counts from 1 (schema)');
  const chart = { type: 'diagram', id: 'dg-c', kind: 'chart', title: 'A chart', alt: 'A line that rises from left to right.', start: 1, spec: { type: 'line', x: { label: 'x', min: 0, max: 1 }, y: { label: 'y', min: 0, max: 1 }, series: [{ label: 's', points: [[0, 0], [1, 1]] }] } };
  assert.ok(has(issues(chart), /a chart picture has no steps to play/));
});

test('a pause turn is held to the turn rules and read by the tutor and the critic', () => {
  const t = demoTopic(base);
  const bad = structuredClone(t);
  bad.flow[1].block.pauses[1].turn.spec.options.forEach((o) => { o.correct = false; });
  assert.ok(failing({ ...bad, parts: flowParts(bad) }).some((m) => /^turn:/.test(m)), 'a marked pause with no right option fails the turn row');
  const text = lessonText(t);
  assert.match(text, /Which list will change\?/);
  assert.match(blockText(CELL_FIX), /Code to edit and run/);
  assert.match(blockText(CELL_RUN), /Code to run/);
});

test('a try step may give its thing to do as a code cell with a check; a run-only cell is not enough', () => {
  const t = demoTopic(base);
  const runOnly = structuredClone(t);
  runOnly.flow[2].block = structuredClone(CELL_RUN);
  runOnly.flow[2].block.id = 'cc-other';
  const f = failing({ ...runOnly, parts: flowParts(runOnly) });
  assert.ok(f.some((m) => /needs a turn or a code cell with a check/.test(m)), f.join('\n'));
  assert.deepEqual(validator()('topic', { ...runOnly, parts: flowParts(runOnly) }), [], 'the schema takes any code cell; the gate knows a run-only one is not a task');
  const dup = structuredClone(t);
  dup.flow[3].block.id = dup.flow[2].block.id;
  assert.ok(failing({ ...dup, parts: flowParts(dup) }).some((m) => /code cell id cc-fix-change-log is used twice/.test(m)));
  const bad = structuredClone(t);
  bad.flow[2].block.hints = ['a', 'b', 'c', 'd', 'e'];
  assert.ok(failing({ ...bad, parts: flowParts(bad) }).some((m) => /5 hints/.test(m)));
});

test('a stepped picture holds back what comes after an unanswered question, and nothing once it is answered or passed', () => {
  const none = () => false;
  assert.equal(veilCut(PICTURE, 0, none), 1, 'one step shows before the guess before step 2');
  assert.equal(veilCut(PICTURE, 0, (p) => p.before === 2), 2, 'the next question holds back from step 3');
  assert.equal(veilCut(PICTURE, 0, () => true), null);
  assert.equal(veilCut(PICTURE, 2, none), null, 'a skipped question holds nothing behind the learner');
  assert.equal(diagramText(PICTURE, 1).length, 1);
  assert.equal(diagramText(PICTURE).length, playSteps(PICTURE).length);
  const seq = { kind: 'sequence', start: 1, pauses: [{ before: 2, turn: {} }], spec: {
    participants: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    frames: [{ kind: 'group', label: 'later', from: 2, to: 2 }],
    messages: [{ from: 'a', to: 'b', label: 'ask' }, { from: 'b', to: 'c', label: 'secret' }] } };
  const keys = veiledKeys(seq, veilCut(seq, 0, none));
  assert.deepEqual([...keys].sort(), ['f:0', 'm:1'], 'the cast stays on stage');
  assert.ok(!diagramText(seq, 1).join(' ').includes('secret'));
});
