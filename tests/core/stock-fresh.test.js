// tools/stock-check.mjs runs many cells and items in one Python: each must start as a fresh program does, as in the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonCellJobs, judge, runPython } from '../../tools/stock-check.mjs';

test('the authoring checks start every run as a fresh program does: logging keeps nothing from the run before', () => {
  const says = (id) => ({ type: 'code_cell', id, lang: 'python', code: 'import logging, sys\nlogging.basicConfig(stream=sys.stdout, format="%(levelname)s %(message)s")\nlogging.warning("x")\nprint("done")', check: { output: 'x' }, solution: 'import logging, sys\nlogging.basicConfig(stream=sys.stdout, format="%(message)s", level=logging.INFO)\nlogging.info("x")' });
  const jobs = lessonCellJobs({ screens: [{ blocks: [says('cc-a'), says('cc-b')] }] });
  const r = runPython(jobs);
  assert.deepEqual(jobs.map((j) => judge(j, r[j.id], r)).filter(Boolean), []);
  // warnings filters and the recursion limit are put back too
  const sets = { type: 'code_cell', id: 'cc-w', lang: 'python', readonly: true, code: 'import warnings, sys\nwarnings.simplefilter("error")\nsys.setrecursionlimit(60)' };
  const sees = { type: 'code_cell', id: 'cc-x', lang: 'python', readonly: true, code: 'import warnings, sys\nwarnings.warn("fine")\nassert sys.getrecursionlimit() == 1000' };
  const j2 = lessonCellJobs({ screens: [{ blocks: [sets, sees] }] });
  const r2 = runPython(j2);
  assert.deepEqual(j2.map((j) => judge(j, r2[j.id], r2)).filter(Boolean), []);
});
