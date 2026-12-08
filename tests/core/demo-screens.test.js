// The demo screen lesson (app/core/demo-screens.js) is a correct lesson to copy: it uses every feature of the screen
// shape, validates, passes every G1 row, and its code cell runs right with real Python (tests on every variant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, readJson, validator, diagramValidator } from '../../tools/node.mjs';
import { demoScreens, SCREENS, CELL_RATIO, SYSTEMS_TTL, PLAN, RECALL } from '../../app/core/demo-screens.js';
import { isScreens, carriedTurns } from '../../app/core/screens.js';
import { isFlow, isV2 } from '../../app/core/lesson.js';
import { lessonReport } from '../../app/core/stock.js';
import { cellIssues, valuesOnly } from '../../app/core/cell.js';
import { lessonCellFailures } from '../../tools/referee.mjs';

const base = readJson(at('atlas', 'topics', 'sd-cache-basics', 'topic.json'));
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
  assert.equal(row(t, 'format').detail, 'Design walkthrough: 10 screens (8–32), 2 sitting(s)');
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
