// The learner's own files from the page (app/files.js): real files through the bridge, or the browser's storage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createFiles } from '../../bridge/files.mjs';
import { tmp } from '../tmp.js';

const app = useApp();
const TOKEN = 'smoke-files-token-0123456789';

async function open(bridge) {
  const context = await app.browser.newContext();
  await isolateDesk(context);
  if (bridge) await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: bridge, token: TOKEN } }));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${app.base}/index.html#/`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  return { page, errors, close: () => context.close() };
}

test('on this computer: real files, a change from outside is told, nothing is written over it', async () => {
  const home = tmp('adhy-smoke-files-');
  const files = createFiles({ home });
  const server = createBridge({ providers: {}, token: TOKEN, origins: [app.base], files });
  const b = await open(`http://127.0.0.1:${await listen(server, 0)}`);
  try {
    const first = await b.page.evaluate(async () => {
      const f = await import('/app/files.js');
      window.f = f;
      const where = await f.filesWhere();
      const made = await f.makeFile('report.py', 'print("Report")\n');
      window.seen = null;
      window.watch = f.watchFile('report.py', made.file.hash, (x) => { window.seen = x; });
      return { where: where.kind, made: made.created, hash: made.file.hash };
    });
    assert.deepEqual([first.where, first.made], ['disk', true]);
    const path = join(files.dir, 'report.py');
    writeFileSync(path, 'print("saved by VS Code")\n');
    await b.page.evaluate(() => window.watch.look());
    await b.page.waitForFunction(() => window.seen?.text === 'print("saved by VS Code")\n');
    const tried = await b.page.evaluate((hash) => window.f.saveFile('report.py', 'print("mine")\n', { base: hash }), first.hash);
    assert.deepEqual([tried.saved, tried.disk.text], [false, 'print("saved by VS Code")\n']);
    assert.equal(readFileSync(path, 'utf8'), 'print("saved by VS Code")\n');
    const after = await b.page.evaluate(async (hash) => {
      await window.f.saveFile('report.py', 'print("mine")\n', { base: hash });
      await window.f.keepCopy('report.py');
      const vs = await window.f.listVersions('report.py');
      return (await Promise.all(vs.map((v) => window.f.readVersion('report.py', v.id)))).map((v) => v.text);
    }, tried.disk.hash);
    assert.deepEqual(after, ['print("mine")\n', 'print("saved by VS Code")\n', 'print("Report")\n']);
    assert.equal(readFileSync(path, 'utf8'), 'print("mine")\n');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});

test('on the website: the same, kept in this browser, and it says so', async () => {
  const b = await open(null);
  try {
    const r = await b.page.evaluate(async () => {
      const f = await import('/app/files.js');
      const where = await f.filesWhere();
      const made = await f.makeFile('report.py', 'a\n');
      const saved = await f.saveFile('report.py', 'b\n', { base: made.file.hash });
      return { where, saved: saved.saved, list: (await f.listFiles()).map((x) => x.name), shown: await f.showFolder() };
    });
    assert.equal(r.where.kind, 'browser');
    assert.match(r.where.note, /kept in this browser/);
    assert.deepEqual([r.saved, r.list, r.shown], [true, ['report.py'], false]);
    await b.page.reload();
    await b.page.locator('.topbar .brand').waitFor({ state: 'attached' });
    assert.equal(await b.page.evaluate(async () => (await (await import('/app/files.js')).readFile('report.py')).text), 'b\n');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
