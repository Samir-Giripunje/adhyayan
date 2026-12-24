// Python in the page: what the checks print stays out of the learner's output, and in practice nothing is held from the run
// before. (Warnings and logging in a lesson: desk-program.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';

const app = useApp();

test('what goes to the error stream is kept apart from what checks judge', async () => {
  const s = await openScreen(app, 'light', '#/');
  try {
    const r = await s.page.evaluate(async () => (await import('/app/runner.js')).runPython({ code: 'import logging\nlogging.warning("w")\nprint("p")', tests: [] }));
    assert.equal(r.stdout, 'p\n', 'checks judge standard output only');
    assert.deepEqual(r.parts, [['e', 'WARNING:root:w\n'], ['o', 'p\n']]);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('what the checks print is not the learner’s output', async () => {
  const s = await openScreen(app, 'light', '#/');
  const { page } = s;
  try {
    const r = await page.evaluate(async () => (await import('/app/runner.js')).runPython({
      code: 'def f(x):\n    print("called with", x)\n    return x * 2\nprint("mine")',
      tests: [{ id: 't1', code: 'print("from the test")\nassert f(2) == 4' }, { id: 't2', code: 'import sys\nassert "mine" in sys.stdout.getvalue()' }],
    }));
    assert.equal(r.stdout, 'mine\n');
    assert.deepEqual(r.tests.map((t) => t.passed), [true, true], 'a test can still read what the program printed');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('in practice every run starts in a clean folder, and nothing is held from the run before; a lesson keeps its files', async () => {
  const s = await openScreen(app, 'light', '#/');
  const { page } = s;
  try {
    const run = (request) => page.evaluate(async (r) => (await import('/app/runner.js')).runPython(r), request);
    const hold = 'import sqlite3\nopen("note.txt", "w").write("x")\ndb = sqlite3.connect("t.db")\ndb.execute("create table if not exists t(a)")\ndb.execute("insert into t values (1)")\n';
    const look = 'import os, sqlite3\nprint(os.path.exists("note.txt"), os.path.exists("t.db"))\ndb = sqlite3.connect("t.db", timeout=0.1)\ndb.execute("create table if not exists t(a)")\ndb.execute("insert into t values (2)")\ndb.commit()\nprint("ok")';
    assert.equal((await run({ code: hold, tests: [] })).error, null);
    const clean = await run({ code: look, tests: [] });
    assert.equal(clean.stdout, 'False False\nok\n', clean.error?.traceback);
    assert.equal((await run({ code: hold, tests: [], keep: true })).error, null);
    const kept = await run({ code: look, tests: [], keep: true });
    assert.equal(kept.stdout, 'True True\nok\n', kept.error?.traceback);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
