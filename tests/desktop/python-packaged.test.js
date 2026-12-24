// The real Python in a built app: what a system must pass before it gets it (install, start, Run, Stop, input(), a
// flood, check, >>>, and quitting without a leftover). ADHY_APP=<built app> (dist/mac-arm64/Adhyayan.app,
// dist/win-unpacked/Adhyayan.exe, dist/linux-unpacked/adhyayan); skipped without it. A temporary ADHY_HOME holds one
// course marked as from the app's own catalogue, so nothing is downloaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserEnv } from '../tmp-browser.js';
import { _electron as electron } from 'playwright';
import { descendants, processTable } from '../../electron/processes.mjs';
import { tmp } from '../tmp.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BUILT = process.env.ADHY_APP ? resolve(ROOT, process.env.ADHY_APP) : null;
const EXE = BUILT?.endsWith('.app') ? join(BUILT, 'Contents', 'MacOS', 'Adhyayan') : BUILT;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('the built app runs its own Python and leaves nothing behind', { skip: !BUILT && 'set ADHY_APP to a built app', timeout: 300000 }, async () => {
  const home = tmp('adhy-pyapp-');
  mkdirSync(join(home, 'library', 'courses'), { recursive: true });
  writeFileSync(join(home, 'library', '.courses.json'), JSON.stringify({ format: 'adhy.installed/1', courses: { python: { source: 'catalogue', official: true, sha256: 'x', version: 1 } } }));
  const env = browserEnv({ ...process.env, ADHY_HOME: home, ADHY_PYTHON: '1', ADHY_CATALOG: 'http://127.0.0.1:1/none' });
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: EXE, args: [], env, timeout: 90000 });
  const seen = new Set();
  const watch = setInterval(() => { for (const p of descendants(app.process().pid, processTable())) seen.add(p); }, 250);
  let out;
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(90000);
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//);
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    // the key is not served over HTTP in the desktop app
    assert.equal(await page.evaluate(async () => (await (await fetch('tutor-bridge.json')).json()).python), undefined);
    out = await page.evaluate(async () => {
      const real = await import('./app/py-real.js');
      const res = { ok: await real.connect('python') };
      const run = (req, on = () => {}) => new Promise((done) => {
        const events = [];
        let h = null;
        h = real.startRun(req, (e) => { events.push(e); on(e, h); if (e.type === 'end') done(events); });
      });
      const said = (ev) => ev.filter((e) => e.type === 'out').map((e) => e.text).join('');
      let t = performance.now();
      let ev = await run({ file: 'report.py', code: 'import os, sys, json, sqlite3, ssl\nprint(sys.version.split()[0], __name__)\n' });
      res.first = [said(ev), ev.at(-1).how, Math.round(performance.now() - t)];
      t = performance.now();
      ev = await run({ file: 'report.py', code: 'print("again")\n' });
      res.second = Math.round(performance.now() - t);
      ev = await run({ file: 'report.py', code: 'name = input("Name? ")\nprint("Hi", name)\n', where: 'mine' }, (e, h) => { if (e.type === 'wait') h.send('Meera ₹'); });
      res.input = [said(ev), ev.at(-1).how];
      let stopAt = 0;
      ev = await run({ file: 'report.py', code: 'while True:\n    print("Tick")\n' }, (e, h) => { if (e.type === 'pause') { stopAt = performance.now(); h.stop(); } });
      res.flood = [ev.at(-1).how, said(ev).split('\n').length - 1, Math.round(performance.now() - stopAt)];
      ev = await run({ file: 'report.py', code: 'while True:\n    pass\n' }, (e, h) => { if (e.type === 'start') setTimeout(() => { stopAt = performance.now(); h.stop(); }, 1500); });
      res.stop = [ev.at(-1).how, Math.round(performance.now() - stopAt)];
      res.check = await real.check({ file: 'report.py', code: 'total = 450 + 510\nprint(total)\n', tests: [{ id: 'a', code: 'assert total == 960' }] });
      const seen = [];
      const prompt = real.openPrompt((e) => seen.push(e));
      const waitFor = async (f) => { for (let i = 0; i < 1000 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); };
      await waitFor(() => seen.some((e) => e.type === 'wait'));
      prompt.send('450 + 510');
      await waitFor(() => said(seen).includes('960'));
      res.prompt = said(seen);
      // left running (with the >>> prompt) while the app quits
      let pid = 0;
      real.startRun({ file: 'report.py', code: 'import os, time\nprint(os.getpid())\ntime.sleep(120)\n' }, (e) => { if (e.type === 'out') pid = +e.text; });
      await waitFor(() => pid);
      res.pid = pid;
      return res;
    });
  } finally {
    clearInterval(watch);
    await app.close();
  }
  console.log('packaged', JSON.stringify(out));
  assert.equal(out.ok, true);
  assert.deepEqual(out.first.slice(0, 2), ['3.13.18 __main__\n', 'done']);
  assert.deepEqual(out.input, ['Name? Hi Meera ₹\n', 'done']);
  assert.equal(readFileSync(join(home, 'python', 'reports', 'report.py'), 'utf8').startsWith('name = input'), true);
  assert.deepEqual(out.flood.slice(0, 2), ['stopped', 5000]);
  assert.ok(out.flood[2] < 3000 && out.stop[1] < 3000, 'Stop is quick');
  assert.equal(out.stop[0], 'stopped');
  assert.deepEqual(out.check.tests, [{ id: 'a', passed: true }], JSON.stringify(out.check));
  assert.match(out.prompt, /960/);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(alive(out.pid), false, 'the running program ended with the app');
  for (let i = 0; i < 100 && [...seen].some(alive); i++) await new Promise((r) => setTimeout(r, 100));
  const left = [...seen].filter(alive);
  const names = new Map(processTable().map((p) => [p.pid, p.name]));
  assert.deepEqual(left.map((p) => `${p} ${names.get(p) || '?'}`), [], 'nothing the app started is left');
  assert.ok(existsSync(join(home, 'runtime', 'python-3.13')), 'unpacked under ADHY_HOME');
});
