import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stopWords, stopLine, readError, ranTooLong } from '../../app/core/errors.js';
import { gradeCell, failLine } from '../../app/core/cell.js';

test('a stopped program is said with its line and in plain words', () => {
  const w = stopWords({ type: 'NameError', message: "name 'totl' is not defined", line: 2 }, 'def f():\n    return totl\n');
  assert.equal(w.where, 'Your program stopped on line 2');
  assert.equal(w.at.src, 'return totl');
  assert.match(w.why, /name that Python doesn’t know/);
  assert.equal(w.python, "NameError: name 'totl' is not defined");
  assert.equal(stopLine({ line: 9 }, 'x = 1'), null);
  assert.deepEqual(readError('ValueError: bad'), { type: 'ValueError', message: 'bad' });
  assert.ok(ranTooLong({ type: 'Stopped' }) && ranTooLong({ type: 'Timeout' }) && !ranTooLong({ type: 'KeyError' }));
});

test('a check that stopped the program is marked, so its advice for another mistake is not shown', () => {
  const block = { type: 'code_cell', check: { tests: [{ id: 'a', name: 'adds', code: 'x', fail_md: 'Did you add?' }] } };
  const g = gradeCell(block, { stdout: '', tests: [{ id: 'a', passed: false, message: 'TypeError: no', raised: { type: 'TypeError', message: 'no', line: 3 } }] });
  assert.equal(g.failed.raised.line, 3);
  assert.match(failLine({ passed: false, error: { type: 'NameError', line: 4 } }), /on line 4/);
});
