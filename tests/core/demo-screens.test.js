// The demo screen lesson (app/core/demo-screens.js) is a correct lesson to copy: it uses every feature of the screen
// shape, validates, passes every G1 row, and its code cell runs right with real Python (tests on every variant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validator, diagramValidator } from '../../tools/node.mjs';
import { demoScreens, SCREENS, CELL_RATIO, SYSTEMS_TTL, PLAN, RECALL, MISS_THEN_HIT } from '../../app/core/demo-screens.js';
import { diagramIssues, diagramSummary, pauseBefore, playSteps, playIssues } from '../../app/core/diagram.js';
import { isScreens, carriedTurns } from '../../app/core/screens.js';
import { isFlow, isV2 } from '../../app/core/lesson.js';
import { lessonReport } from '../../app/core/stock.js';
import { cellIssues, valuesOnly } from '../../app/core/cell.js';
import { lessonCellFailures } from '../../tools/referee.mjs';
import { flowLesson } from '../content.mjs';

const base = flowLesson(); // the frozen flow lesson (tests/fixtures/lessons), never the live topic
const ctx = { validate: diagramValidator(), exists: () => true };
const demo = () => demoScreens(base);
const failing = (t) => lessonReport(t, ctx).filter((x) => !x.ok).map((x) => `${x.id}: ${x.detail}`);
const row = (t, id) => lessonReport(t, ctx).find((r) => r.id === id);

test('the demo screen lesson validates, passes every G1 row, and its cell runs right with real Python', () => {
  const t = demo();
  assert.ok(isScreens(t) && !isFlow(t) && !isV2(t));
  assert.deepEqual(validator()('topic', t), []);
  assert.deepEqual(failing(t), []);
  assert.deepEqual(lessonCellFailures(t), []);
  assert.equal(row(t, 'format').detail, 'Design walkthrough: 10 screens (usually 8–32), 2 sitting(s)');
});

test('the demo uses every feature of the screen shape', () => {
  const t = demo();
  const turns = [...t.recall, ...SCREENS.flatMap((s) => [s.turn, s.skip?.turn]).filter(Boolean)];
  assert.equal(RECALL.length, 2, 'recall');
  assert.ok(SCREENS.some((s) => s.guess && s.after_md), 'a guess screen with a reveal');
  assert.ok(SCREENS.some((s) => s.skip), 'a "you know this" skip');
  assert.ok(SCREENS.some((s) => s.sitting?.recap_md), 'a second sitting with a "last time" recap');
  assert.deepEqual([...new Set(SCREENS.map((s) => s.layout).filter(Boolean))].sort(), ['columns', 'wide']);
  assert.ok(turns.some((b) => b.spec.typed && b.spec.common_wrong), 'a typed number with a common wrong answer');
  assert.ok(turns.some((b) => b.form === 'fill' && b.spec.blanks.every((k) => !k.options)), 'typed fill blanks');
  assert.ok(turns.some((b) => b.form === 'open' && b.spec.pushback), 'an open answer with a pushback');
  assert.equal(carriedTurns(t).length, 2, 'carried answers');
  assert.ok(SCREENS.some((s) => (s.blocks || []).some((b) => b.type === 'carried')));
  assert.ok(SCREENS.some((s) => (s.blocks || []).includes(SYSTEMS_TTL)), 'system tabs');
  assert.ok(valuesOnly(CELL_RATIO) && !cellIssues(CELL_RATIO).length, 'a cell tested on every variant');
  assert.ok(SCREENS.some((s) => (s.blocks || []).some((b) => b.type === 'diagram')), 'a picture');
  assert.ok(PLAN.carry);
  assert.ok(isScreens(t) && !isFlow(t) && !isV2(t));
});

test('a stepped picture may stop with a note and no question: checked like a pause, and the tutor reads it', () => {
  const opts = { validate: diagramValidator(), exists: () => true };
  const issues = (over) => diagramIssues({ ...structuredClone(MISS_THEN_HIT), ...over }, opts);
  assert.deepEqual(issues({}), []);
  assert.equal(playSteps(MISS_THEN_HIT).length, 7);
  assert.equal(pauseBefore(MISS_THEN_HIT, 5).note_md, MISS_THEN_HIT.pauses[0].note_md);
  assert.match(diagramSummary(MISS_THEN_HIT), /Before step 6 it stops with a note: The copy is kept now\./);
  const turn = RECALL[0];
  // the schema refuses each wrong shape; playIssues says why in words
  const both = (pauses, re) => {
    assert.ok(issues({ pauses }).some((m) => /schema \/pauses\/0/.test(m)), JSON.stringify(pauses));
    assert.ok(playIssues({ ...MISS_THEN_HIT, pauses }).some((m) => re.test(m)), JSON.stringify(pauses));
  };
  both([{ before: 6, note_md: 'x y', turn }], /both a turn and a note/);
  both([{ before: 6, note_md: 'x y', guess: true }], /only a question is a guess/);
  both([{ before: 6 }], /no turn and no note/);
  both([{ before: 1, note_md: 'x y' }], /a pause before step 1/);
  assert.deepEqual(issues({ pauses: [{ before: 6, guess: true, turn }] }), [], 'a question pause is as before');
});
