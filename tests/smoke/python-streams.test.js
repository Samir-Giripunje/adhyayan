// A code cell shows what goes to the error stream too (logging, warnings), in the order written and set apart, and
// each run starts as a fresh program does: logging keeps nothing from the run before. "stdout", which checks judge,
// holds only what went to standard output (app/py-worker.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const CODE = [
  'import logging, re, sys, warnings',
  'logging.basicConfig(stream=sys.stdout, format="%(levelname)s %(message)s")',
  'print("one")',
  'logging.warning("two")',
  'warnings.warn("three")',
  'print(re.findall("\\d+", "a4"))',
  'sys.stderr.write("five\\n")',
].join('\n');
const DEMO = demoTopic(flowLesson());
const serve = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => {
  const t = structuredClone(DEMO);
  const walk = (o) => { if (o && typeof o === 'object') { if (o.id === 'cc-backup') o.code = CODE; Object.values(o).forEach(walk); } };
  walk(t);
  return route.fulfill({ json: t });
});

test('a cell shows warnings and logging, in order, the same on every run', async () => {
  const s = await openScreen(app, 'light', ROUTE, { setup: serve, viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await page.locator('[data-testid="lesson"][data-flow]').waitFor();
    await page.getByTestId('guess-skip').first().click();
    await page.getByTestId('flow-continue').click();
    const cell = page.locator('[data-testid="code-cell"][data-cell="cc-backup"]');
    const out = cell.getByTestId('cell-stdout');
    for (const run of [1, 2]) {
      await cell.getByTestId('cell-run').click();
      await out.waitFor({ timeout: 60000 });
      await page.waitForFunction(() => document.querySelector('[data-cell="cc-backup"] [data-testid="cell-output"]:not([data-state="starting"])'));
      const text = await out.innerText();
      const at = ['SyntaxWarning', 'one', 'WARNING two', 'UserWarning: three', "['4']", 'five'].map((x) => text.indexOf(x));
      assert.ok(at.every((x) => x >= 0), `run ${run}: all of it shows:\n${text}`);
      assert.deepEqual([...at].sort((a, b) => a - b), at, `run ${run}: in the order written:\n${text}`);
      const aside = (await cell.getByTestId('stream-err').allInnerTexts()).join('');
      assert.match(aside, /SyntaxWarning[\s\S]*UserWarning: three[\s\S]*five/);
      assert.doesNotMatch(aside, /WARNING two|\bone\b/, 'what went to standard output is not set apart');
      assert.match(await cell.getByTestId('cell-output').innerText(), /error stream/);
    }
    const r = await page.evaluate(async () => (await import('/app/runner.js')).runPython({ code: 'import logging\nlogging.warning("w")\nprint("p")', tests: [] }));
    assert.equal(r.stdout, 'p\n', 'checks judge standard output only');
    assert.deepEqual(r.parts, [['e', 'WARNING:root:w\n'], ['o', 'p\n']]);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('what the checks print is not the learner’s output', async () => {
  const s = await openScreen(app, 'light', ROUTE, { setup: serve, viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await page.locator('[data-testid="lesson"][data-flow]').waitFor();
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
  const s = await openScreen(app, 'light', ROUTE, { setup: serve, viewport: { width: 1440, height: 900 } });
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
