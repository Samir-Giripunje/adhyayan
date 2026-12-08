// Code cells (app/core/cell.js): the gate the Referee runs on a cell, the check of a run, the saved state, the
// Python jobs tools/stock-check.mjs runs for each cell, and the traceback the app's Python worker prints
// (app/py-worker.js), run here with a real python3.12 when there is one (Pyodide 0.27 is Python 3.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cellIssues, cellFile, firstDiff, gradeCell, failLine, tracebackParts, freshCell, cleanCell, afterRun, solutionReady, cellTried, isTask, cellText, cellWords, cellFeedbackWords } from '../../app/core/cell.js';
import { CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR } from '../../app/core/demo-lesson.js';
import { lessonCellJobs, judge, runPython } from '../../tools/stock-check.mjs';
import { lessonCellFailures } from '../../tools/referee.mjs';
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
  for (const b of [CELL_FIX, CELL_TESTS, CELL_RUN, CELL_TRACEBACK, CELL_TYPE_ERROR]) {
    assert.deepEqual(cellIssues(b), [], b.id);
    assert.deepEqual(blockSchema(b), [], `${b.id} schema`);
  }
  assert.equal(isTask(CELL_FIX), true);
  assert.equal(isTask(CELL_RUN), false, 'a readonly cell is an example, not a task');
  assert.equal(cellFile(CELL_FIX), 'report.py');
  assert.equal(cellFile(CELL_RUN), 'main.py', 'the default file name');
  assert.equal(cellFile({ file: '../x.py' }), 'main.py', 'a name that is not a plain file is never used');
});

test('the gate: caps, readonly cells, checks that need a solution, hints that need a check', () => {
  assert.ok(has(cellIssues(C({ id: 'fix' })), /cc-<slug>/));
  assert.ok(has(cellIssues(C({ lang: 'js' })), /only python/));
  assert.ok(has(cellIssues(C({ file: 'Report.PY' })), /plain Python file name/));
  assert.ok(has(cellIssues(C({ code: '  ' })), /no code/));
  assert.ok(has(cellIssues(C({ code: Array.from({ length: 21 }, (_, i) => `x${i} = ${i}`).join('\n') })), /21 lines \(at most 20\)/));
  assert.ok(has(cellIssues(C({ code: `x = "${'a'.repeat(70)}"` })), /over 60 characters/));
  assert.ok(has(cellIssues(C({ goal_md: Array(45).fill('word').join(' ') })), /goal is 45 words/));
  assert.ok(has(cellIssues({ ...structuredClone(CELL_RUN), check: { output: 'x' } }), /readonly cell .* no check/));
  assert.ok(has(cellIssues({ ...structuredClone(CELL_RUN), hints: ['a'] }), /no hints/));
  assert.ok(has(cellIssues(C({ check: {} })), /check is empty/));
  assert.ok(has(cellIssues(C({ check: { output: '  \n' } })), /check.output is blank/));
  assert.ok(has(cellIssues(C({ solution: undefined })), /a check needs a solution/));
  assert.ok(has(cellIssues(C({ raises: 'NameError' })), /raises is for a readonly cell/));
  assert.ok(has(cellIssues(C({ raises: 'not an error' })), /not an exception name/));
  assert.ok(has(cellIssues(C({ hints: ['a', 'b', 'c', 'd'] })), /4 hints \(1–3\)/));
  assert.ok(has(cellIssues(C({ hints: [] })), /0 hints/));
  assert.ok(has(cellIssues(C({ hints: [Array(31).fill('w').join(' ')] })), /hint 1 is 31 words/));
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
  assert.deepEqual(jobs.map((j) => j.id), ['cell-solution:cc-fix-change-log', 'cell-starter:cc-fix-change-log', 'cell-solution:cc-with-late', 'cell-starter:cc-with-late', 'cell-run:cc-backup', 'cell-run:cc-typo', 'cell-run:cc-label']);
  assert.equal(jobs[0].file, 'report.py');
  assert.deepEqual(lessonCellFailures(t), [], 'the demo cells are right');

  const wrongOut = C({ check: { output: 'Before: [1200, 850, 430, 2150]\nAfter: [1200, 850, 2150, 990]' } });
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
    '                     ^^^^',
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
