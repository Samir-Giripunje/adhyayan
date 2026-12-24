// The page's side of the computer's own Python (app/py-real.js) in a real browser, against a real bridge: the key, the
// cross-origin calls, the event stream, input(), a flood, check, >>> and a page that goes away. Needs the archive
// (npm run vendor); skipped, saying so, without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';
import { createBridge, listen, ROOT } from '../../bridge/server.mjs';
import { createPython } from '../../bridge/python.mjs';
import { findArchive } from '../../bridge/python-home.mjs';
import { tmp } from '../tmp.js';

const app = useApp();
const TOKEN = 'py-smoke-token';
const archive = findArchive({ code: ROOT });

test('the real engine: connect, run, input, flood, check, >>>, and nothing left when the page goes', { skip: !archive && 'no vendor-python archive here (npm run vendor)', timeout: 120000 }, async () => {
  const python = createPython({ home: tmp('adhy-pysmoke-'), code: ROOT, root: tmp('adhy-pylib-'), env: { ADHY_PYTHON: '1' } });
  const offered = { ...python, official: (c) => c === 'python' };
  const server = createBridge({ providers: {}, token: TOKEN, origins: [app.base], python: offered });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const context = await app.browser.newContext();
  await isolateDesk(context);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN, python: python.key } }));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  try {
    await page.goto(`${app.base}/index.html#/`);
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    const out = await page.evaluate(async () => {
      const real = await import('./app/py-real.js');
      const res = { other: await real.connect('by-file'), ok: await real.connect('python') };
      const run = (req, on = () => {}) => new Promise((done) => {
        const events = [];
        let h = null;
        h = real.startRun(req, (e) => { events.push(e); on(e, h); if (e.type === 'end') done(events); });
      });
      const said = (ev) => ev.filter((e) => e.type === 'out').map((e) => e.text).join('');
      let ev = await run({ file: 'report.py', code: 'name = input("Name? ")\nprint("Hi", name)\n' }, (e, h) => { if (e.type === 'wait') h.send('Meera ₹'); });
      res.input = [said(ev), ev.at(-1).how];
      res.state = real.engine().state;
      let pauses = 0;
      ev = await run({ file: 'report.py', code: 'while True:\n    print("Tick")\n' }, (e, h) => { if (e.type === 'pause') { if (++pauses === 1) h.more(); else h.stop(); } });
      res.flood = [pauses, ev.at(-1).how, ev.at(-1).why, said(ev).split('\n').length - 1];
      res.check = await real.check({ file: 'report.py', code: 'total = 450 + 510\nprint(total)\n', tests: [{ id: 'a', code: 'assert total == 960' }] });
      const seen = [];
      const prompt = real.openPrompt((e) => seen.push(e));
      const waitFor = async (f) => { for (let i = 0; i < 500 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); };
      await waitFor(() => seen.some((e) => e.type === 'wait'));
      prompt.send('450 + 510');
      await waitFor(() => said(seen).includes('960'));
      res.prompt = said(seen);
      prompt.close();
      await waitFor(() => seen.some((e) => e.type === 'end'));
      // left running: the page goes away below
      real.startRun({ file: 'report.py', code: 'import time\ntime.sleep(60)\n' }, () => {});
      await new Promise((r) => setTimeout(r, 1500));
      return res;
    });
    assert.equal(out.other, false, 'another course keeps the browser’s Python');
    assert.equal(out.ok, true);
    assert.deepEqual(out.input, ['Name? Hi Meera ₹\n', 'done']);
    assert.equal(out.state, 'ready');
    assert.deepEqual(out.flood, [2, 'stopped', 'user', 10000]);
    assert.deepEqual(out.check.tests, [{ id: 'a', passed: true }], JSON.stringify(out.check));
    assert.equal(out.check.stdout, '960\n');
    assert.match(out.prompt, /960/);
    assert.equal(python.service.running(), true);
    await page.close();
    for (let i = 0; i < 100 && python.service.running(); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(python.service.running(), false, 'the page is gone, the program too');
  } finally {
    await context.close();
    python.close();
    server.closeAllConnections();
    server.close();
  }
});
