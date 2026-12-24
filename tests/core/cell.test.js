// Code cells (app/core/cell.js): the gate the Referee runs on a cell, the check of a run, the saved state, the
// Python jobs tools/stock-check.mjs runs for each cell, and the traceback the app's Python worker prints
// (app/py-worker.js), run here with a real python3.12 when there is one (Pyodide 0.27 is Python 3.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cellIssues, changeAt, cellFile, firstDiff, sameLine, gradeCell, failLine, tracebackParts, freshCell, cleanCell, afterRun, solutionReady, cellTried, isTask, cellText, cellWords, cellFeedbackWords, lockedLines, lockedAt, lockNote, withVariant, variantLines, cellRun, valuesOnly, everyTests, whitespaceIssues, showsWhitespace, folds, foldSummary, foldIssues, saysOnlyOutput, testSays, sameSaid, onceIds, partDone } from '../../app/core/cell.js';
import { CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR, CELL_AVERAGE } from '../../app/core/demo-lesson.js';
import { judged } from '../../app/core/said.js';
import { lessonCellJobs, judge, runPython } from '../../tools/stock-check.mjs';
import { lessonCellFailures } from '../../tools/referee.mjs';
import { FLOW_CAPS } from '../../app/core/lesson.js';
import { ticks } from '../../app/core/move.js';
import { validator } from '../../tools/node.mjs';
import { code } from '../../tools/node.mjs';

const C = (over = {}) => ({ ...structuredClone(CELL_FIX), ...over });
const has = (list, re) => list.some((m) => re.test(m));
const blockSchema = (() => {
  // topic.json's flow step block accepts a code_cell; check a cell through a one-step flow topic's block schema.
  const v = validator();
  return (b) => v('topic', { id: 'x', flow: [{ id: 's-x', kind: 'try', title: 'X', md: 'x', block: b }] }).filter((e) => /\/flow\/0\/block/.test(e));
})();

test('the demo cells pass the gate and the schema', () => {
  for (const b of [CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR, CELL_AVERAGE]) {
    assert.deepEqual(cellIssues(b), [], b.id);
    assert.deepEqual(blockSchema(b), [], `${b.id} schema`);
  }
  assert.equal(isTask(CELL_FIX), true);
  assert.equal(isTask(CELL_RUN), false, 'a readonly cell is an example, not a task');
  assert.equal(cellFile(CELL_FIX), 'report.py');
  assert.equal(cellFile(CELL_RUN), 'main.py', 'the default file name');
  assert.equal(cellFile({ file: '../x.py' }), 'main.py', 'a name that is not a plain file is never used');
});

test('the learner\'s own file (mine) may grow: far higher limits, and they are limits still', () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `x${i} = ${i}`).join('\n');
  const own = (over) => cellIssues(C({ mine: true, file: 'report.py', ...over }));
  const long = (b) => has(b, /lines \(at most|characters|variants|tests \(/);
  assert.ok(!long(own({ code: lines(200), solution: `${lines(200)}\ny = 1` })), 'a file of 200 lines is checked');
  assert.ok(has(own({ code: lines(201) }), /201 lines \(at most 200\)$/), 'and says nothing about a small idea');
  assert.ok(!long(own({ code: `x = "${'a'.repeat(73)}"` })), '79 characters, as PEP 8 has it');
  assert.ok(has(own({ code: `x = "${'a'.repeat(74)}"` }), /over 79 characters/));
  const check = (n, tests = 1) => ({ output: lines(n), tests: Array.from({ length: tests }, (_, i) => ({ id: `t${i}`, name: `t ${i}`, code: 'assert True' })) });
  assert.ok(!has(own({ check: check(60, 8) }), /check.output is|tests \(/));
  assert.ok(has(own({ check: check(61) }), /check.output is 61 lines \(at most 60\)/));
  assert.ok(has(own({ check: check(1, 9) }), /9 tests \(1–8\)/));
  // a practice program keeps the small numbers
  assert.ok(has(cellIssues(C({ check: check(21) })), /check.output is 21 lines \(at most 20\)/));
  assert.ok(has(cellIssues(C({ check: check(1, 6) })), /6 tests \(1–5\)/));
});

test('the gate: caps, readonly cells, checks that need a solution, hints that need a check', () => {
  assert.ok(has(cellIssues(C({ id: 'fix' })), /cc-<slug>/));
  assert.ok(has(cellIssues(C({ lang: 'js' })), /only python/));
  assert.ok(has(cellIssues(C({ file: 'Report.PY' })), /plain Python file name/));
  assert.ok(has(cellIssues(C({ code: '  ' })), /no code/));
  assert.ok(has(cellIssues(C({ code: Array.from({ length: 31 }, (_, i) => `x${i} = ${i}`).join('\n') })), /31 lines \(at most 30\)/));
  assert.ok(has(cellIssues(C({ code: `x = "${'a'.repeat(70)}"` })), /over 60 characters/));
  assert.ok(has(cellIssues(C({ goal_md: Array(85).fill('word').join(' ') })), /goal is 85 words/));
  assert.ok(has(cellIssues({ ...structuredClone(CELL_RUN), check: { output: 'x' } }), /readonly cell .* no check/));
  assert.ok(has(cellIssues({ ...structuredClone(CELL_RUN), hints: ['a'] }), /no hints/));
  assert.ok(has(cellIssues(C({ check: {} })), /check is empty/));
  assert.ok(has(cellIssues(C({ check: { output: '  \n' } })), /check.output is blank/));
  assert.ok(has(cellIssues(C({ solution: undefined })), /a check needs a solution/));
  assert.ok(has(cellIssues(C({ raises: 'NameError' })), /raises is for a readonly cell/));
  assert.ok(has(cellIssues(C({ raises: 'not an error' })), /not an exception name/));
  assert.ok(has(cellIssues(C({ hints: ['a', 'b', 'c', 'd', 'e'] })), /5 hints \(1–4\)/));
  assert.ok(has(cellIssues(C({ hints: [] })), /0 hints/));
  assert.ok(has(cellIssues(C({ hints: [Array(61).fill('w').join(' ')] })), /hint 1 is 61 words/));
  assert.ok(has(cellIssues(C({ solution: CELL_FIX.code })), /the solution is the starter/));
  const { check, ...noCheck } = C();
  assert.ok(has(cellIssues(noCheck), /a solution with no check/));
  assert.ok(has(cellIssues({ ...noCheck, solution: undefined }), /hints with no check/));
  const t = structuredClone(CELL_TESTS);
  t.check.tests[1].id = 'adds';
  assert.ok(has(cellIssues(t), /test id adds is used twice/));
  t.check.tests = [];
  assert.ok(has(cellIssues(t), /check is empty/));
  // the schema holds the same shape
  assert.ok(blockSchema(C({ check: {} })).length > 0, 'an empty check fails the schema');
  assert.ok(blockSchema(C({ extra: 1 })).length > 0, 'unknown fields fail the schema');
  assert.ok(blockSchema(C({ hints: ['a', 'b', 'c', 'd'] })).length > 0);
});

test('a run against the check: the first differing line, kindly; tests by id; an error', () => {
  assert.equal(firstDiff('a\nb  \n', 'a\nb\n'), null, 'trailing spaces and the final newline do not count');
  assert.deepEqual(firstDiff('a\nb', 'a\nc'), { line: 2, expected: 'b', got: 'c' });
  assert.deepEqual(firstDiff('a\nb', 'a'), { line: 2, expected: 'b', got: null });
  assert.deepEqual(firstDiff('a', 'a\nb'), { line: 2, expected: null, got: 'b' });

  const wrong = gradeCell(CELL_FIX, { stdout: 'Before: [1200, 850, 2150, 990]\nAfter:  [1200, 850, 2150, 990]\n', tests: [] });
  assert.equal(wrong.passed, false);
  assert.deepEqual(wrong.diff, { line: 1, expected: 'Before: [1200, 850, 430, 2150]', got: 'Before: [1200, 850, 2150, 990]' });
  assert.equal(failLine(wrong), 'Not yet. Line 1 of the output is different.');
  assert.match(failLine(gradeCell(CELL_FIX, { stdout: 'Before: [1200, 850, 430, 2150]\n', tests: [] })), /Line 2 is missing/);
  assert.equal(gradeCell(CELL_FIX, { stdout: `${CELL_FIX.check.output}\n`, tests: [] }).passed, true);

  const t = gradeCell(CELL_TESTS, { stdout: '', tests: [{ id: 'adds', passed: true }, { id: 'keeps', passed: false, message: 'assertion failed' }] });
  assert.equal(t.passed, false);
  assert.equal(t.failed.id, 'keeps');
  assert.match(failLine(t), /One check did not pass: it leaves the list it was given as it was/);
  assert.equal(gradeCell(CELL_TESTS, { stdout: '', tests: [{ id: 'adds', passed: true }] }).failed.id, 'keeps', 'a test that did not run fails');

  const e = gradeCell(CELL_FIX, { stdout: '', error: { type: 'IndexError', message: 'x' }, tests: [] });
  assert.match(failLine(e), /^Python stopped with an IndexError\./);
  assert.match(failLine(gradeCell(CELL_FIX, { error: { type: 'Timeout' } })), /too long/);
  assert.equal(gradeCell(CELL_RUN, { stdout: 'x' }).passed, null, 'a cell with no check only runs');

  assert.deepEqual(tracebackParts({ traceback: 'Traceback (most recent call last):\n  File "main.py", line 1\nNameError: x\n' }), { head: 'Traceback (most recent call last):\n  File "main.py", line 1\n', last: 'NameError: x' });
  assert.deepEqual(tracebackParts({ type: 'Timeout', message: 'too long' }), { head: '', last: 'Timeout: too long' }, 'no traceback: the type and message');
});

test('the saved state: runs, failures, hints and when the solution opens; a stale or odd record is cleaned', () => {
  let r = freshCell(CELL_FIX);
  assert.equal(r.code, CELL_FIX.code);
  assert.equal(cellTried(r), false);
  const bad = { passed: false, diff: { line: 1 } };
  r = afterRun(CELL_FIX, r, bad);
  assert.deepEqual([r.s, r.runs, r.fails, r.late], ['wrong', 1, 1, 0], 'a failure with hints still closed is not late');
  assert.equal(cellTried(r), true);
  assert.equal(solutionReady(CELL_FIX, r), false);
  r = { ...r, hints: 2 };
  assert.equal(solutionReady(CELL_FIX, r), false, 'every hint open is not enough');
  r = afterRun(CELL_FIX, r, bad);
  assert.equal(r.late, 1);
  assert.equal(solutionReady(CELL_FIX, r), true, 'every hint open and one more failed run');
  r = afterRun(CELL_FIX, r, { passed: true });
  assert.equal(r.s, 'right');
  assert.equal(afterRun(CELL_FIX, r, bad).s, 'right', 'a later miss never takes back a pass');
  assert.equal(solutionReady(CELL_FIX, { ...freshCell(CELL_FIX), s: 'right' }), true, 'a pass opens the solution');
  const noHints = { ...structuredClone(CELL_FIX), hints: undefined };
  assert.equal(solutionReady(noHints, { ...freshCell(noHints), fails: 1 }), false);
  assert.equal(solutionReady(noHints, { ...freshCell(noHints), fails: 2 }), true, 'with no hints: two failed runs');
  assert.equal(afterRun(CELL_RUN, freshCell(CELL_RUN), { passed: null }).s, 'ran');

  assert.equal(cleanCell(CELL_FIX, null), null);
  assert.equal(cleanCell(CELL_FIX, { code: 1, s: 'idle' }), null);
  assert.equal(cleanCell(CELL_FIX, { code: 'x', s: 'done' }), null);
  assert.deepEqual(cleanCell(CELL_FIX, { code: 'x = 1', s: 'wrong', runs: 2, fails: -1, hints: 9, late: 'a', sol: true }), { code: 'x = 1', s: 'wrong', runs: 2, fails: 0, hints: 2, late: 0, sol: true });
  assert.equal(cleanCell(CELL_RUN, { code: 'edited', s: 'right', runs: 1 }).code, CELL_RUN.code, 'a readonly cell keeps its code');
  assert.equal(cleanCell(CELL_RUN, { code: 'x', s: 'right', runs: 1 }).s, 'ran', 'a cell with no check never shows right');
  assert.equal(cleanCell({ ...CELL_RUN, solution: undefined }, { code: 'x', s: 'ran', sol: true }).sol, false);
});

test('the tutor reads the goal, the starter and what a right run prints, never the solution; words are capped on the goal', () => {
  const t = cellText(CELL_FIX);
  assert.match(t, /Code to edit and run: Make the \*\*Before\*\* line show/);
  assert.match(t, /original = amounts\n/);
  assert.match(t, /A right answer prints:\n```\nBefore: \[1200, 850, 430, 2150\]/);
  assert.doesNotMatch(t, /amounts\.copy\(\)/, 'no solution');
  assert.match(cellText(CELL_TESTS), /Check: it leaves the list it was given as it was/);
  assert.match(cellText(CELL_TRACEBACK), /It ends with a NameError/);
  assert.ok(cellWords(CELL_FIX) > 5 && cellWords(CELL_FIX) < 20);
  assert.ok(cellFeedbackWords(CELL_FIX) > cellWords({}), 'hints and the success line count as feedback');
});

// ── real Python ─────────────────────────────────────────────────────────────────────────────────────────────────────
const topic = (...blocks) => ({ flow: blocks.map((b, i) => ({ id: `s-${i}`, kind: 'try', block: b })) });

test('stock-check runs every cell with real Python: the solution, the starter, the run-only cells', () => {
  const t = topic(CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR);
  const jobs = lessonCellJobs(t);
  assert.deepEqual(jobs.map((j) => j.id), ['cell-solution:cc-fix-change-log', 'cell-starter:cc-fix-change-log', 'cell-variant:cc-fix-change-log:1', 'cell-starter-variant:cc-fix-change-log:1', 'cell-variant:cc-fix-change-log:2', 'cell-starter-variant:cc-fix-change-log:2', 'cell-solution:cc-with-late', 'cell-starter:cc-with-late', 'cell-run:cc-backup', 'cell-run:cc-typo', 'cell-run:cc-label']);
  assert.match(jobs[2].code, /^amounts = \[300, 430, 75\]\noriginal = amounts\.copy\(\)/, 'the solution with variant 1 in line 1');
  assert.equal(jobs[0].file, 'report.py');
  assert.deepEqual(lessonCellFailures(t), [], 'the demo cells are right');

  const wrongOut = C({ check: { ...CELL_FIX.check, output: 'Before: [1200, 850, 430, 2150]\nAfter: [1200, 850, 2150, 990]' } });
  assert.deepEqual(lessonCellFailures(topic(wrongOut)), ['cell-solution:cc-fix-change-log: the solution prints "After:  [1200, 850, 2150, 990]" on line 2, but check.output says "After: [1200, 850, 2150, 990]"']);
  const solved = C({ code: CELL_FIX.solution, solution: `${CELL_FIX.solution}\n` });
  assert.ok(has(lessonCellFailures(topic(solved)), /starter already passes/));
  const raising = C({ solution: `${CELL_FIX.solution}\n[][1]` });
  assert.ok(has(lessonCellFailures(topic(raising)), /the solution raises IndexError/));
  const badTest = structuredClone(CELL_TESTS);
  badTest.check.tests[0].code = 'assert with_late([1], 2) == [2, 1]';
  assert.ok(has(lessonCellFailures(topic(badTest)), /the solution fails test adds/));
  assert.ok(has(lessonCellFailures(topic({ ...CELL_TRACEBACK, raises: 'KeyError' })), /should end with KeyError \(raises\), but it raises NameError/));
  assert.ok(has(lessonCellFailures(topic({ ...CELL_RUN, raises: 'KeyError' })), /but it runs cleanly/));
  const { raises, ...quiet } = CELL_TRACEBACK;
  assert.ok(has(lessonCellFailures(topic(quiet)), /raises NameError; a cell that is meant to fail names the exception/));
  // judge alone, on a made-up result
  assert.equal(judge(jobs[1], { stdout: 'x', raised: null, tests: [] }), null, 'a starter that does not pass is the point');
  assert.match(judge(jobs[0], { error: 'boom' }), /boom/);
});

test('locked lines and variants: the gate, finding the locked lines in edited code, swapping in a variant', () => {
  assert.deepEqual(lockedLines(CELL_FIX), [1, 3, 4, 5, 6]);
  assert.deepEqual(lockedLines(CELL_RUN), [], 'a readonly cell has no locked list');
  // the learner may add lines between locked ones; a changed locked line is found missing
  const added = CELL_FIX.code.replace('original = amounts', 'backup = 1\noriginal = list(amounts)\n# done');
  assert.deepEqual(lockedAt(CELL_FIX, added), [0, 4, 5, 6, 7]);
  assert.equal(lockedAt(CELL_FIX, CELL_FIX.code.replace('remove(430)', 'remove(850)')), null);
  assert.equal(withVariant(CELL_FIX, added, CELL_FIX.check.variants[0]).split('\n')[0], 'amounts = [300, 430, 75]');
  assert.equal(withVariant(CELL_FIX, 'print(1)', CELL_FIX.check.variants[0]), null);
  assert.deepEqual(variantLines(CELL_AVERAGE.check.variants[0]), ['mon = 300', 'tue = 420', 'wed = 480']);

  const A = (over = {}, check = {}) => ({ ...structuredClone(CELL_AVERAGE), ...over, check: { ...structuredClone(CELL_AVERAGE.check), ...check } });
  assert.ok(has(cellIssues(A({ locked: [0, 2] })), /locked line 0 is not a line/));
  assert.ok(has(cellIssues(A({ locked: [1, 1] })), /listed twice/));
  assert.ok(has(cellIssues(A({ locked: [1, 2, 3, 4, 5] })), /every line is locked/));
  assert.ok(has(cellIssues(A({ solution: CELL_AVERAGE.solution.replace('mon = 450', 'mon = 451') })), /the solution changes a locked line/));
  assert.ok(has(cellIssues({ ...structuredClone(CELL_RUN), locked: [1] }), /readonly cell .* no locked/));
  assert.ok(has(cellIssues(A({}, { variants: [CELL_AVERAGE.check.variants[0]] })), /1 variants \(2–6\)/));
  assert.ok(has(cellIssues(A({}, { variants: Array(7).fill(0).map((_, i) => ({ lines: { 1: `mon = ${i}` } })) })), /7 variants/));
  assert.ok(has(cellIssues(A({ locked: undefined })), /lock the given data lines first/));
  assert.ok(has(cellIssues(A({}, { variants: [{ lines: { 4: 'average = 0' } }, { lines: { 1: 'mon = 1' } }] })), /variant 1 changes line 4, which is not locked/));
  assert.ok(has(cellIssues(A({}, { variants: [{ lines: { 1: 'mon = 450' } }, { lines: { 1: 'mon = 1' } }] })), /variant 1 is the data shown/));
  assert.ok(has(cellIssues(A({}, { variants: [{ lines: { 1: 'mon = 1' } }, { lines: { 1: 'mon = 1' } }] })), /variant 2 repeats another variant/));
  assert.ok(has(cellIssues(A({}, { variants: [{ lines: { 1: 'mon = 1\ntue = 2' } }, { lines: { 1: 'mon = 2' } }] })), /must be one line of code/));
  assert.ok(blockSchema(A({}, { variants: [{ lines: { x: 'mon = 1' } }, { lines: { 1: 'mon = 2' } }] })).length > 0, 'a variant names lines by number (schema)');
  assert.ok(blockSchema(A({ locked: [] })).length > 0);
  assert.match(cellText(CELL_AVERAGE), /The check also runs it with 2 other sets of values in the locked lines\./);
  assert.doesNotMatch(cellText(CELL_AVERAGE), /300|451/, 'the tutor never sees the other data sets');
});

test('outputs compare words exactly and numbers by kind and value', () => {
  assert.equal(sameLine('Daily average: 450.3333333333333', 'Daily average: 450.33333333333337'), true, 'two right ways to write a float sum');
  assert.equal(sameLine('Daily average: 450.0', 'Daily average: 450'), false, '450 is not 450.0');
  assert.equal(sameLine('Total: 3', 'Total: 3.0'), false);
  assert.equal(sameLine('Total: 1350', 'Total minutes: 1350'), false, 'words must match');
  assert.equal(sameLine('x = -2.5e-07', 'x = -2.5000000000000004e-07'), true);
  assert.equal(sameLine('[1, 2]', '[1, 2.0]'), false);
  assert.equal(sameLine('a 10', 'a 11'), false);
  assert.equal(firstDiff('a\n1.0\n\n\n', 'a\n1.0'), null, 'trailing blank lines do not count');
});

test('a run with variants: the data set that failed is named, kindly; a changed grey line says so', () => {
  const vs = (a, b) => [{ run: { stdout: a }, expected: 'Daily average: 400.0', lines: ['mon = 300', 'tue = 420', 'wed = 480'] }, { run: { stdout: b }, expected: 'Daily average: 450.3333333333333', lines: ['mon = 451'] }];
  const main = { stdout: 'Daily average: 450.0\n', tests: [] };
  assert.equal(gradeCell(CELL_AVERAGE, main, { expected: 'Daily average: 450.0', variants: vs('Daily average: 400.0', 'Daily average: 450.33333333333337') }).passed, true);
  const g = gradeCell(CELL_AVERAGE, main, { expected: 'Daily average: 450.0', variants: vs('Daily average: 450.0', '') });
  assert.equal(g.passed, false);
  assert.deepEqual(g.variant, { n: 2, of: 3, lines: ['mon = 300', 'tue = 420', 'wed = 480'] });
  assert.deepEqual(g.diff, { line: 1, expected: 'Daily average: 400.0', got: 'Daily average: 450.0' });
  assert.equal(failLine(g), 'It works for the values shown. With data set 2 of 3, line 1 of the output is different. If your lines use the numbers from the locked lines instead of their names, that could be why.');
  const e = gradeCell(CELL_AVERAGE, main, { expected: 'Daily average: 450.0', variants: [{ run: { stdout: '', error: { type: 'IndexError', message: 'x' } }, expected: 'y', lines: ['mon = 1'] }] });
  assert.match(failLine(e), /With data set 2 of 2, Python stopped with an IndexError\./);
  assert.equal(gradeCell(CELL_AVERAGE, main, { expected: 'Daily average: 400.0' }).diff.line, 1, 'with no output stated, the data shown is compared with the solution');
  const l = gradeCell(CELL_AVERAGE, main, { locked: false });
  assert.equal(l.locked, true);
  assert.match(failLine(l), /locked lines was changed\. Reset puts them back/);
});

// What the page does on Run and check, with stock-check's Python in place of Pyodide: the learner's code on the data
// shown, then the code and the solution on each variant.
function check(block, code) {
  const jobs = [{ kind: 'cell', id: 'me', code, tests: block.check.tests || [], file: 'x.py' }];
  if (block.check.output == null) jobs.push({ kind: 'cell', id: 'sol', code: block.solution, tests: [], file: 'x.py' });
  const vs = block.check.variants || [];
  vs.forEach((v, i) => { const mine = withVariant(block, code, v); if (mine != null) jobs.push({ kind: 'cell', id: `me${i}`, code: mine, tests: [], file: 'x.py' }, { kind: 'cell', id: `sol${i}`, code: withVariant(block, block.solution, v), tests: [], file: 'x.py' }); });
  const r = runPython(jobs);
  const asRun = (x) => ({ stdout: x.stdout, error: x.raised ? { type: x.raised, message: '' } : null, tests: (block.check.tests || []).map((t, i) => ({ id: t.id, passed: x.tests[i] })) });
  if (lockedAt(block, code) === null) return gradeCell(block, asRun(r.me), { locked: false });
  return gradeCell(block, asRun(r.me), { expected: r.sol?.stdout, variants: vs.map((v, i) => ({ run: asRun(r[`me${i}`]), expected: r[`sol${i}`].stdout, lines: variantLines(v) })) });
}

test('real Python: typing in the answer passes the data shown and fails a variant; the right fixes pass every data set', () => {
  const hard = CELL_FIX.code.replace('original = amounts', 'original = [1200, 850, 430, 2150]');
  const h = check(CELL_FIX, hard);
  assert.equal(gradeCell(CELL_FIX, { stdout: 'Before: [1200, 850, 430, 2150]\nAfter:  [1200, 850, 2150, 990]', tests: [] }).passed, true, 'it does print the right lines for the figures shown');
  assert.equal(h.passed, false);
  assert.equal(h.variant.n, 2);
  assert.deepEqual(h.diff, { line: 1, expected: 'Before: [300, 430, 75]', got: 'Before: [1200, 850, 430, 2150]' });
  for (const fix of ['original = amounts.copy()', 'original = amounts[:]', 'original = list(amounts)']) assert.equal(check(CELL_FIX, CELL_FIX.code.replace('original = amounts', fix)).passed, true, fix);
  assert.equal(check(CELL_FIX, CELL_FIX.code).passed, false, 'the starter');

  const avg = (line) => CELL_AVERAGE.code.replace('average = mon + tue + wed / 3', line);
  for (const ok of ['average = (mon + tue + wed) / 3', 'average = mon / 3 + tue / 3 + wed / 3', 'total = mon + tue + wed\naverage = total / 3']) assert.equal(check(CELL_AVERAGE, avg(ok)).passed, true, ok);
  const typed = check(CELL_AVERAGE, avg('average = 450.0'));
  assert.equal(typed.passed, false, 'typing in the average');
  assert.deepEqual([typed.variant.n, typed.diff.expected, typed.diff.got], [2, 'Daily average: 400.0', 'Daily average: 450.0']);
  const floor = check(CELL_AVERAGE, avg('average = (mon + tue + wed) // 3'));
  assert.deepEqual([floor.passed, floor.variant, floor.diff.got], [false, null, 'Daily average: 450'], '450 is not 450.0, on the data shown');
  assert.equal(check(CELL_AVERAGE, CELL_AVERAGE.code.replace('mon = 450', 'mon = 1')).locked, true);
});

test('the Referee runs the solution on every variant: a broken variant or one that cannot catch a typed answer fails', () => {
  assert.deepEqual(lessonCellFailures(topic(CELL_AVERAGE)), []);
  const raising = structuredClone(CELL_AVERAGE);
  raising.check.variants[1] = { lines: { 1: 'mon = "451"' } };
  assert.ok(has(lessonCellFailures(topic(raising)), /cell-variant:cc-fix-average:2: the solution raises TypeError on variant 2 \(mon = "451"\)/));
  const same = structuredClone(CELL_AVERAGE);
  same.check.variants[1] = { lines: { 1: 'mon = 390', 3: 'wed = 450' } };
  assert.ok(has(lessonCellFailures(topic(same)), /on variant 2 the solution prints the same as on the data shown, so typing in the answer would pass/));
  // a starter that types in the answer passes the data shown but not the variants: it is a fair starting point
  const typedStarter = { ...structuredClone(CELL_AVERAGE), code: CELL_AVERAGE.code.replace('mon + tue + wed / 3', '450.0') };
  typedStarter.solution = typedStarter.code.replace('450.0', '(mon + tue + wed) / 3');
  assert.deepEqual(lessonCellFailures(topic(typedStarter)), []);
  const solvedStarter = { ...structuredClone(CELL_AVERAGE), code: CELL_AVERAGE.solution, solution: CELL_AVERAGE.solution.replace('(mon + tue + wed) / 3', '(tue + mon + wed) / 3') };
  assert.ok(has(lessonCellFailures(topic(solvedStarter)), /starter already passes/));
});

// The worker's harness, as Pyodide runs it, with a CPython of the same version.
const PY312 = [process.env.ADHY_PYTHON, 'python3.12'].filter(Boolean).find((p) => /^Python 3\.12\./.test(spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout || ''));
const HARNESS = /const HARNESS = `([\s\S]*?)`;/.exec(readFileSync(code('app', 'py-worker.js'), 'utf8'))[1];
function worker(src, file, tests = []) {
  const call = `\nimport json as _j\nprint(__adhy_run("", ${JSON.stringify(src)}, ${JSON.stringify(JSON.stringify(tests))}${file ? `, ${JSON.stringify(file)}` : ''}))\n`;
  const r = spawnSync(PY312, ['-I', '-c', HARNESS + call], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('a cell’s traceback is what Python 3.12 prints: the file, the source line, "Did you mean", the carets, no harness frames', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const n = worker(CELL_TRACEBACK.code, 'report.py');
  assert.equal(n.error.type, 'NameError');
  assert.equal(n.error.line, 4);
  assert.equal(n.error.traceback, [
    'Traceback (most recent call last):',
    '  File "report.py", line 4, in <module>',
    '    print("Total:", totl)',
    '                    ^^^^',
    "NameError: name 'totl' is not defined. Did you mean: 'total'?",
    '',
  ].join('\n'));
  assert.doesNotMatch(n.error.traceback, /__adhy_run|<string>/, 'the harness frames are left out');

  const t = worker(CELL_TYPE_ERROR.code, 'report.py');
  assert.equal(t.error.type, 'TypeError');
  const lines = t.error.traceback.trimEnd().split('\n');
  assert.equal(lines[0], 'Traceback (most recent call last):');
  assert.equal(lines.at(-1), 'TypeError: can only concatenate str (not "int") to str');
  const at = lines.indexOf('    return "Tickets: " + count');
  assert.ok(at > 0, 'the line inside the function is shown');
  assert.match(lines[at + 1], /^\s+~+\^~+$/, 'its caret line marks the + and both sides');
  assert.ok(lines.includes('  File "report.py", line 4, in <module>') && lines.includes('  File "report.py", line 2, in label'));
  assert.equal(t.stdout, '');

  const s = worker('print("ok")\nif True\n    pass', 'main.py');
  assert.equal(s.error.type, 'SyntaxError');
  assert.equal(s.error.line, 2);
  assert.match(s.error.traceback, /File "main\.py", line 2\n\s+if True\n\s+\^\nSyntaxError: expected ':'/);
});

test('practice items keep their error shape: type, message and the line, under "<your code>"', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const r = worker('x = 1\ny = x / 0', null, [{ id: 't1', code: 'assert True' }]);
  assert.equal(r.error.type, 'ZeroDivisionError');
  assert.equal(r.error.message, 'division by zero');
  assert.equal(r.error.line, 2);
  assert.match(r.error.traceback, /File "<your code>", line 2/);
  assert.deepEqual(r.tests, [], 'no tests run after an error');
  const ok = worker('def f():\n    return 2', null, [{ id: 'a', code: 'assert f() == 2' }, { id: 'b', code: 'assert f() == 3, "f() should be 3"' }]);
  assert.equal(ok.error, null);
  assert.deepEqual(ok.tests, [{ id: 'a', passed: true }, { id: 'b', passed: false, message: 'f() should be 3' }]);
});

test('the Python the Referee runs answers the same as runPython in stock-check for a cell job', () => {
  const [job] = lessonCellJobs(topic(CELL_TRACEBACK));
  const res = runPython([job]);
  assert.equal(res[job.id].raised, 'NameError');
  assert.equal(res[job.id].stdout, '');
});

// A cell whose test compares the learner's names with the solution's (ref) on the data shown and on every variant.
const TOP3 = {
  type: 'code_cell', id: 'cc-top-three', lang: 'python', file: 'scores.py',
  goal_md: 'Fix the sort so `top3` holds the three highest scorers, best first.',
  code: 'scores = {"ana": 91, "raj": 78, "li": 85, "eve": 88}\nranked = sorted(scores, key=scores.get)\ntop3 = ranked[:3]\nprint(top3)',
  locked: [1],
  check: {
    tests: [{ id: 'top3', name: 'top3 holds the three highest scorers, best first', code: 'assert top3 == ref.top3', every_variant: true }],
    variants: [{ lines: { 1: 'scores = {"a": 5, "b": 9, "c": 7, "d": 1}' } }, { lines: { 1: 'scores = {"x": 40, "y": 70, "z": 55, "w": 90, "v": 10}' } }],
  },
  hints: ['Which end of the sorted list are the highest scores at?'],
  solution: 'scores = {"ana": 91, "raj": 78, "li": 85, "eve": 88}\nranked = sorted(scores, key=scores.get, reverse=True)\ntop3 = ranked[:3]\nprint(top3)',
};
function checkEvery(block, code) {
  const first = cellRun(block, code);
  const vs = block.check.variants || [];
  const jobs = [{ kind: 'cell', id: 'me', ...first, file: 'x.py' }, ...vs.map((v, i) => ({ kind: 'cell', id: `me${i}`, ...cellRun(block, code, v), file: 'x.py' }))];
  const r = runPython(jobs);
  const asRun = (x, j) => ({ stdout: x.stdout, error: x.raised ? { type: x.raised, message: '' } : null, tests: j.tests.map((t, i) => ({ id: t.id, passed: x.tests[i] })) });
  return gradeCell(block, asRun(r.me, jobs[0]), { variants: vs.map((v, i) => ({ run: asRun(r[`me${i}`], jobs[i + 1]), expected: '', lines: variantLines(v) })) });
}

test('tests on every variant: the gate, the run plan, and the learner\'s names against the solution\'s on the same data', () => {
  assert.deepEqual(cellIssues(TOP3), []);
  assert.ok(valuesOnly(TOP3), 'no check.output: the printed text is not compared, the names are');
  assert.equal(everyTests(TOP3).length, 1);
  const noVariants = { ...structuredClone(TOP3), check: { tests: TOP3.check.tests } };
  assert.ok(has(cellIssues(noVariants), /runs on every variant, but the cell has no variants/));
  const unmarked = structuredClone(TOP3);
  delete unmarked.check.tests[0].every_variant;
  assert.ok(has(cellIssues(unmarked), /a test reads ref .* no test is marked every_variant/));
  const plan = cellRun(TOP3, TOP3.code, TOP3.check.variants[0]);
  assert.match(plan.code, /^scores = \{"a": 5/);
  assert.match(plan.prelude, /ref = __adhy_ref\("scores = \{\\"a\\": 5/, 'ref is the solution run on the same variant');
  assert.equal(plan.tests.length, 1);

  // real Python
  assert.equal(checkEvery(TOP3, TOP3.solution).passed, true, 'the solution');
  assert.equal(checkEvery(TOP3, TOP3.code.replace('key=scores.get)', 'key=lambda k: -scores[k])')).passed, true, 'another right fix');
  const start = checkEvery(TOP3, TOP3.code);
  assert.deepEqual([start.passed, start.variant, start.failed?.id], [false, null, 'top3'], 'the starter fails on the data shown');
  const typed = checkEvery(TOP3, TOP3.code.replace('top3 = ranked[:3]', 'top3 = ["ana", "eve", "li"]'));
  assert.deepEqual([typed.passed, typed.variant?.n, typed.failed?.id], [false, 2, 'top3'], 'typing in the names passes the data shown and fails a variant');
  assert.equal(failLine(typed), 'It works for the values shown. With data set 2 of 3, one check did not pass: top3 holds the three highest scorers, best first.');

  // the Referee: the solution passes every variant; a test the solution cannot pass fails the lesson
  assert.deepEqual(lessonCellFailures(topic(TOP3)), []);
  const jobs = lessonCellJobs(topic(TOP3));
  assert.deepEqual(jobs.map((j) => j.id), ['cell-solution:cc-top-three', 'cell-starter:cc-top-three', 'cell-variant:cc-top-three:1', 'cell-starter-variant:cc-top-three:1', 'cell-variant:cc-top-three:2', 'cell-starter-variant:cc-top-three:2']);
  const strict = structuredClone(TOP3);
  strict.check.tests[0].code = 'assert top3 == ref.top3 and top3[0] == "ana"';
  assert.ok(has(lessonCellFailures(topic(strict)), /cell-variant:cc-top-three:1: on variant 1 the solution fails test top3/));
  const solved = { ...structuredClone(TOP3), code: TOP3.solution };
  assert.ok(has(lessonCellFailures(topic(solved)), /starter already passes/));
  // a cell in a screen lesson is run too
  assert.equal(lessonCellJobs({ screens: [{ id: 's-a', title: 'A', blocks: [TOP3] }] }).length, 6);
});

test('item 15: the carets sit under the right column when the failing line is the last and has no final newline', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const caretLine = (src) => worker(src, 'main.py').error.traceback.split('\n').find((l) => /^\s+\^+$/.test(l));
  const bare = 'total = 5\nprint(totl)'; // no "\n" after the last line
  const ended = `${bare}\n`;
  assert.equal(caretLine(bare), '          ^^^^', 'under totl: 4 spaces of traceback indent, then "print("');
  assert.equal(caretLine(bare), caretLine(ended), 'the same carets with or without the final newline');
  // an indented last line, and a line that is not a name error
  const fn = 'def f():\n    return 1 + "a"\nf()';
  assert.equal(caretLine(fn), caretLine(`${fn}\n`));
  assert.equal(caretLine('x = 1\nx.nope'), caretLine('x = 1\nx.nope\n'));
  // the source a test reads back is still the learner's source
  const r = worker('print(1)\nraise ValueError("x")', 'main.py', [{ id: 't', code: 'import linecache; assert "".join(linecache.getlines(__file__)).rstrip("\\n") == "print(1)\\nraise ValueError(\\"x\\")"' }]);
  assert.equal(r.error.type, 'ValueError');
});

test('show_whitespace: a code block draws every line\'s leading spaces (true) or the lines it names; a code cell takes true; the gate and the schema check both', async () => {
  const { literalCodeIssues } = await import('../../app/core/stock.js');
  const { needs031App } = await import('../../bridge/pack.mjs');
  const code = { type: 'code', lang: 'python', code: 'total = 0\n total = total + 450\nprint(total)' };
  assert.equal(showsWhitespace(true, 3), true);
  assert.equal(showsWhitespace([2], 2), true);
  assert.equal(showsWhitespace([2], 1), false);
  assert.equal(showsWhitespace(undefined, 1), false);
  assert.deepEqual(whitespaceIssues({ ...code, show_whitespace: true }), []);
  assert.deepEqual(whitespaceIssues({ ...code, show_whitespace: [2] }), []);
  assert.match(whitespaceIssues({ ...code, show_whitespace: [1] }).join('\n'), /line 1, which starts with no space/);
  assert.match(whitespaceIssues({ ...code, show_whitespace: [4] }).join('\n'), /line 4, but the code has 3 lines/);
  assert.match(literalCodeIssues({ ...code, show_whitespace: [3] }).join('\n'), /^the python code block: show_whitespace names line 3/, 'the flow and screen rows run it');
  assert.deepEqual(cellIssues(C({ show_whitespace: true })), []);
  assert.match(whitespaceIssues({ ...CELL_FIX, show_whitespace: [1] }).join('\n'), /code cell .* is true or false/);
  const v = validator();
  const stepBlock = (b) => v('topic', { id: 'x', flow: [{ id: 's-x', kind: 'example', title: 'X', md: 'x', block: b }] }).filter((e) => /\/flow\/0\/block/.test(e));
  assert.deepEqual(stepBlock({ ...code, show_whitespace: [2] }), []);
  assert.deepEqual(stepBlock({ ...code, show_whitespace: true }), []);
  assert.ok(stepBlock({ ...code, show_whitespace: [0] }).length, 'lines count from 1');
  assert.ok(stepBlock({ ...code, show_whitespace: 'yes' }).length);
  assert.deepEqual(blockSchema(C({ show_whitespace: true })), []);
  assert.ok(blockSchema(C({ show_whitespace: [2] })).length, 'a cell takes true or false only');
  assert.equal(needs031App({ flow: [{ block: { ...code, show_whitespace: true } }] }), true, 'a course file using it asks for app 0.3.1');
  assert.equal(needs031App({ flow: [{ block: code }] }), false);
});

test('collapsed: a code block folds to its summary and line count; the gate wants a one-line summary; the schema and the course file know it', async () => {
  const { literalCodeIssues } = await import('../../app/core/stock.js');
  const { needs031App } = await import('../../bridge/pack.mjs');
  const code = { type: 'code', lang: 'python', code: 'a = 1\nb = 2\nprint(a + b)\n', collapsed: true, summary: 'report.py so far' };
  assert.equal(folds(code), true);
  assert.equal(folds({ ...code, collapsed: false }), false);
  assert.equal(folds({ ...CELL_FIX, collapsed: true }), false, 'only a code block folds');
  assert.deepEqual(foldSummary(code), { label: 'report.py so far', count: '3 lines', text: 'report.py so far · 3 lines' });
  assert.equal(foldSummary({ type: 'code', lang: 'bash', code: 'ls' }).text, 'Shell · 1 line');
  assert.deepEqual(foldIssues(code), []);
  assert.match(foldIssues({ ...code, summary: undefined }).join('\n'), /collapsed needs a summary/);
  assert.match(foldIssues({ ...code, summary: 'x'.repeat(61) }).join('\n'), /one line of at most 60/);
  assert.match(foldIssues({ ...code, summary: 'report.py · 3 lines' }).join('\n'), /counts lines itself/);
  assert.match(foldIssues({ ...code, collapsed: undefined }).join('\n'), /summary shows only on a collapsed block/);
  assert.match(literalCodeIssues({ ...code, summary: '' }).join('\n'), /^the python code block: collapsed needs a summary/, 'the flow and screen rows run it');
  const v = validator();
  const stepBlock = (b) => v('topic', { id: 'x', flow: [{ id: 's-x', kind: 'example', title: 'X', md: 'x', block: b }] }).filter((e) => /\/flow\/0\/block/.test(e));
  assert.deepEqual(stepBlock(code), []);
  assert.ok(stepBlock({ ...code, summary: 'two\nlines' }).length);
  assert.ok(stepBlock({ ...code, collapsed: 'yes' }).length);
  assert.equal(needs031App({ screens: [{ blocks: [code] }] }), true, 'a course file using it asks for app 0.3.1');
  assert.equal(needs031App({ screens: [{ blocks: [{ ...code, collapsed: false }] }] }), false);
});

test('a sentence of ours answers a Python error, from the program or from a test, beside Python\'s own message', () => {
  const b = { ...structuredClone(CELL_TESTS), check: { ...structuredClone(CELL_TESTS.check), errors: [
    { error: 'NameError', has: "'number'", md: 'Write `self.number`.' },
    { error: 'NameError', md: 'A name Python does not know.' },
    { error: 'TypeError', has: 'NoneType', md: 'A call gave back nothing: is the `return` there?' },
  ] } };
  assert.deepEqual(cellIssues(b), []);
  assert.deepEqual(blockSchema(b), []);
  const passed = b.check.tests.map((t) => ({ id: t.id, passed: true }));
  const raised = gradeCell(b, { error: { type: 'NameError', message: "name 'number' is not defined" }, tests: [] });
  assert.equal(raised.note, 'Write `self.number`.', 'the narrower entry comes first');
  assert.equal(raised.error.type, 'NameError', "Python's error is kept");
  assert.equal(gradeCell(b, { error: { type: 'NameError', message: "name 'x' is not defined" }, tests: [] }).note, 'A name Python does not know.');
  assert.equal(gradeCell(b, { error: { type: 'KeyError', message: "'a'" }, tests: [] }).note, undefined);
  const inTest = gradeCell(b, { error: null, stdout: '', tests: [{ id: passed[0].id, passed: false, message: "TypeError: unsupported operand type(s) for +: 'NoneType' and 'int'" }] });
  assert.match(inTest.note, /return/);
  assert.match(inTest.said, /^TypeError: unsupported/);
  const asserted = gradeCell(b, { error: null, stdout: '', tests: [{ id: passed[0].id, passed: false, message: 'assertion failed' }] });
  assert.equal(asserted.note, undefined);
  assert.equal(gradeCell(b, { error: null, stdout: '', tests: passed }).passed, true);
  assert.ok(has(cellIssues({ ...b, check: { ...b.check, errors: [{ error: 'bad one', md: 'x' }] } }), /not an exception name/));
  assert.ok(has(cellIssues({ ...b, check: { ...b.check, errors: [{ error: 'NameError' }] } }), /no sentence/));
  assert.ok(has(cellIssues({ ...b, check: { ...b.check, errors: [] } }), /1 to 6/));
  assert.match(cellText(b), /NameError \('number'\), the learner is told/);
});

test('the note over a cell says which lines are locked, by their numbers now, and which the check changes', () => {
  const code = 'a = 1\nb = 2\nc = 3\nd = 4\nprint(a)\n';
  const b = { ...structuredClone(CELL_FIX), code, locked: [1, 3, 4, 5], check: { output: '1' }, solution: code };
  assert.equal(lockNote(b), 'Lines 1 and 3–5 are locked (shaded). Change the others.');
  assert.equal(lockNote({ ...b, locked: [2] }), 'Line 2 is locked (shaded). Change the others.');
  assert.equal(lockNote(b, `x = 0\n${code}`), 'Lines 2 and 4–6 are locked (shaded). Change the others.');
  const v = { ...b, check: { output: '1', variants: [{ lines: { 1: 'a = 9' } }, { lines: { 1: 'a = 8', 3: 'c = 7' } }] } };
  assert.match(lockNote(v), /also tries other values in lines 1 and 3, so make your code work/);
  assert.equal(lockNote({ ...b, locked: undefined }), '');
});


test('a test’s own message is shown when it is a sentence for a learner, and said once beside the advice', () => {
  assert.equal(testSays('average([]) should give back 0'), 'average([]) should give back 0');
  for (const m of ['assertion failed', 'It should be true that: x == 2', 'Could not read your code: run it again.', 'TypeError: nope happened here', 'got {x} instead', 'nope', '']) assert.equal(testSays(m), '', m);
  assert.ok(sameSaid('Count the empty list too.', 'count the empty list too'));
  assert.ok(!sameSaid('Count the empty list.', 'Return 0 instead.'));
});

test('where the change of a screen stands in the file', () => {
  const block = { code: 'a = 1\nprint(a)\nprint("end")\n', solution: 'a = 1\nprint(a + 1)\nprint("end")\n' };
  assert.equal(changeAt(block, block.code), 2);
  assert.equal(changeAt(block, `# his note\n\n${block.code}`), 4, 'found by what the line says');
  assert.equal(changeAt(block, 'nothing alike'), 1, 'never past the end');
  assert.equal(changeAt({ code: block.code }, block.code), null, 'no solution, no place');
  assert.equal(changeAt({ code: block.code, solution: block.code }, block.code), null);
  assert.equal(changeAt({ code: 'x = 1\n', solution: 'x = 1\ny = 2\n' }, 'x = 1\n'), 2, 'something added at the end');
});

test('a check that stops in its own code is never answered with Python\'s words about it', () => {
  const failed = (raised, extra = {}) => ({ passed: false, failed: { id: 't', name: 'the verdict', raised, message: `${raised.type}: ${raised.message}`, ...extra } });
  const none = judged({ g: failed({ type: 'AttributeError', message: "'NoneType' object has no attribute 'split'", line: null }), block: {} });
  assert.equal(none.python, null);
  assert.equal(none.md, 'Still missing: the verdict.');
  assert.equal(judged({ g: failed({ type: 'NameError', message: "name 'week' is not defined", line: null }), block: {} }).md, 'Your program has no `week` yet.');
  assert.equal(judged({ g: failed({ type: 'AttributeError', message: 'x', line: null }, { fail_md: 'Give it a return.' }), block: {} }).md, 'Give it a return.');
  const his = judged({ g: failed({ type: 'TypeError', message: 'bad', line: 3 }), block: {} });
  assert.match(his.python, /TypeError: bad/, 'a line of his own: Python\'s message is about his code');
});

test('a step with once: done, undone again, and the check still finds the screen right', () => {
  const block = { type: 'code_cell', id: 'cc-once', lang: 'python', code: 'print(480)\n', solution: 'print(480)\n', check: { tests: [{ id: 'more', name: 'It printed 481', code: 'pass' }, { id: 'back', name: 'It prints 480 again', code: 'pass' }] } };
  const blocks = [{ type: 'steps', items: [{ md: 'a', when: 'more', once: true }, { md: 'b', when: 'back' }] }];
  assert.deepEqual([...onceIds(blocks)], ['more']);
  assert.deepEqual(cellIssues(block, { once: onceIds(blocks) }), []);
  assert.match(cellIssues(block).join(), /the solution is the starter/);
  const run = (more, back) => ({ stdout: '', tests: [{ id: 'more', passed: more }, { id: 'back', passed: back }] });
  const first = gradeCell(block, run(true, false));
  assert.equal(partDone(blocks[0].items, run(true, false).tests, first.failed), true);
  assert.equal(gradeCell(block, run(false, true)).passed, false);
  assert.equal(gradeCell(block, run(false, true), { spare: ['more'] }).passed, true);
  const facts = { how: 'done', tests: { more: false, back: true }, held: ['more'], passed: true };
  assert.deepEqual(ticks(blocks[0].items, facts), [true, true]);
  assert.deepEqual(cleanCell(block, { code: 'x', s: 'ran', held: ['more', 3] }).held, ['more']);
});

test('the schema lets a long file be stored in a code cell', () => {
  const at = JSON.parse(readFileSync(new URL('../../topic-schema.json', import.meta.url))).$defs.block_code_cell.properties;
  const report = Array.from({ length: FLOW_CAPS.mine.cell_lines }, () => 'x'.repeat(FLOW_CAPS.mine.cell_width)).join('\n');
  assert.ok(at.code.maxLength >= report.length && at.solution.maxLength >= report.length);
});
