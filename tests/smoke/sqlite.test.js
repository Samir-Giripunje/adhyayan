// A real small database inside a lesson: a program that names sqlite3 gets Python's module (app/py-worker.js loads
// Pyodide's package for it, from app/vendor, never from the network), and no other program pays for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk } from './harness.js';

const app = useApp();
const WHEEL = /sqlite3-[^/]*\.whl$/;

const PLAN = `import sqlite3
db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE t (a INTEGER, b INTEGER)")
def plan():
    for row in db.execute("EXPLAIN QUERY PLAN SELECT b FROM t WHERE a = 1"):
        print(row[-1])
plan()
db.execute("CREATE INDEX t_a ON t (a)")
plan()
`;
const FILE = `import os
import sqlite3
if os.path.exists("shop.db"):
    os.remove("shop.db")
db = sqlite3.connect("shop.db")
db.execute("PRAGMA foreign_keys = ON")
db.execute("CREATE TABLE c (id INTEGER PRIMARY KEY)")
db.execute("CREATE TABLE o (c INTEGER REFERENCES c (id))")
try:
    db.execute("INSERT INTO o VALUES (9)")
except sqlite3.IntegrityError as e:
    print(e)
db.commit()
db.close()
print(os.path.getsize("shop.db") > 0)
`;

// One Python worker in a page of the app; run() posts one program to it and resolves with its result.
async function open({ setup } = {}) {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  const asked = [];
  context.on('request', (r) => asked.push(r.url()));
  if (setup) await setup(context);
  const page = await context.newPage();
  await page.goto(`${app.base}/index.html#/`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  await page.evaluate(() => new Promise((ready) => {
    window.w = new Worker('app/py-worker.js');
    window.w.onmessage = () => ready();
  }));
  const run = (code, tests = []) => page.evaluate(([c, t]) => new Promise((done) => {
    window.w.onmessage = (e) => done(e.data.result);
    window.w.postMessage({ id: 1, code: c, tests: t });
  }), [code, tests]);
  return { context, run, asked };
}

test('sqlite3 is loaded only for a program that names it, from app/vendor, with plans, files and foreign keys working', async () => {
  const s = await open();
  try {
    assert.equal((await s.run('print(1)')).stdout, '1\n');
    assert.deepEqual(s.asked.filter((u) => WHEEL.test(u)), [], 'a program without sqlite3 loads nothing more');
    const r = await s.run(PLAN);
    assert.equal(r.error, null, JSON.stringify(r.error));
    assert.equal(r.stdout, 'SCAN t\nSEARCH t USING INDEX t_a (a=?)\n');
    assert.ok(s.asked.some((u) => WHEEL.test(u) && u.startsWith(app.base)), 'the package came from this app');
    assert.equal((await s.run(FILE)).stdout, 'FOREIGN KEY constraint failed\nTrue\n');
    assert.deepEqual(s.asked.filter((u) => /^https?:/.test(u) && !u.startsWith(app.base)), [], 'nothing from the network');
  } finally { await s.context.close(); }
});

test('a test alone may name sqlite3 (a code item whose program is handed the connection)', async () => {
  const s = await open();
  try {
    const r = await s.run('def rows(db):\n    return db.execute("select 1").fetchall()', [{ id: 't1', code: 'import sqlite3\nassert rows(sqlite3.connect(":memory:")) == [(1,)]' }]);
    assert.deepEqual(r.tests, [{ id: 't1', passed: true }]);
  } finally { await s.context.close(); }
});

test('when the package cannot be loaded the learner is told in plain words, and the next run tries again', async () => {
  const s = await open({ setup: (ctx) => ctx.route(WHEEL, (r) => r.fulfill({ status: 404, body: 'not found' })) });
  try {
    const r = await s.run('import sqlite3');
    assert.equal(r.error.type, 'RuntimeUnavailable');
    assert.match(r.error.message, /SQLite could not be loaded/);
    assert.equal((await s.run('print(2)')).stdout, '2\n', 'other programs still run');
    await s.context.unroute(WHEEL);
    assert.equal((await s.run('import sqlite3\nprint("ok")')).stdout, 'ok\n');
  } finally { await s.context.close(); }
});
