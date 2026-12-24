// Given files (app/core/given.js) that make a package. (In a lesson: desk-program.test.js. In a task: practice-code.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';

const app = useApp();
test('a package: the given program imports the learner’s file in its folder, a mistake shows as that program’s traceback, and the tests read the module anew', async () => {
  const s = await openScreen(app, 'light', '#/');
  try {
    const got = await s.page.evaluate(async () => {
      const { runPython } = await import('./app/runner.js');
      const given = [{ name: 'stall/money.py', code: 'def label(paise):\n    return f"{paise / 100:.2f}"\n' }, { name: 'till.py', code: 'from stall.receipt import total\n\nprint(total([1250, 2000]))\n' }];
      const tests = [{ id: 'sum', code: 'from stall.receipt import total\nassert total([100, 5]) == "1.05"\n' }];
      const run = (code) => runPython({ prelude: '', code, tests, file: 'stall/receipt.py', given, run: 'till.py' });
      const good = 'from .money import label\n\n\ndef total(order):\n    return label(sum(order))\n';
      return [await run(good), await run('from money import label\n'), await run('def total(order):\n    return str(1 / 0)\n'), await run(good.replace('sum(order)', '0'))];
    });
    assert.deepEqual([got[0].error, got[0].stdout, got[0].tests.map((t) => t.passed)], [null, '32.50\n', [true]]);
    assert.equal(got[1].error.type, 'ModuleNotFoundError');
    assert.equal(got[2].error.type, 'ZeroDivisionError');
    assert.equal(got[2].error.line, 2, 'the line in the learner’s own file');
    assert.match(got[2].error.traceback, /File "till.py"[\s\S]*File "stall\/receipt.py", line 2/);
    assert.deepEqual(got[3].tests.map((t) => t.passed), [false], 'the module of the last run is not the one tested');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
