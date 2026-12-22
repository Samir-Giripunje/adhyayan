// A given file may stand in a folder, and so may the learner's: it runs as a module of that package, started by the given
// program named in `run`, never as a script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pythonJobs, runPython, judge } from '../../tools/stock-check.mjs';
import { givenIssues } from '../../app/core/given.js';

const money = { name: 'stall/money.py', note_md: 'The neighbour.', code: 'def label(paise):\n    return f"{paise / 100:.2f}"\n' };
const till = { name: 'till.py', note_md: 'Run starts it.', code: 'from stall.receipt import total\n\nprint(total([1250, 2000]))\n' };
const task = {
  id: 'pk/a1', kind: 'code', file: 'stall/receipt.py', run: 'till.py', given: [money, till],
  code: 'def total(order):\n    return ""\n',
  solution_md: '```python\nfrom .money import label\n\n\ndef total(order):\n    return label(sum(order))\n```',
  tests: { visible: [{ id: 'sum', name: 'adds up', code: 'from stall.receipt import total\nassert total([100, 5]) == "1.05"\n' }] },
};

test('the task’s solution passes and its starter does not, with the file in a package', () => {
  const jobs = pythonJobs([task], {});
  const out = runPython(jobs);
  assert.deepEqual(jobs.map((j) => [j.id, out[j.id].error || out[j.id].tests]), [['ref:pk/a1', [true]], ['starter:pk/a1', [false]]]);
});

test('a file in a folder needs run, and run names a given program outside it', () => {
  assert.deepEqual(givenIssues([money, till], { file: 'stall/receipt.py', run: 'till.py' }), []);
  assert.match(givenIssues([money, till], { file: 'stall/receipt.py' }).join(), /needs run/);
  assert.match(givenIssues([money, till], { file: 'stall/receipt.py', run: 'desk.py' }).join(), /names a given/);
  assert.match(givenIssues([money, till], { file: 'stall/receipt.py', run: 'stall/money.py' }).join(), /names a given/);
  assert.match(givenIssues([{ ...money, name: 'json/money.py' }, till], { run: 'till.py' }).join(), /Python's own/);
});
