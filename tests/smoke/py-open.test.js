// The plug in the real app (app/py-open.js): opening a course with programs brings the computer's Python, leaving it or
// opening another brings the browser's back, and nothing is unpacked before. And the developer page runs on both.
// Needs the archive (npm run vendor); skipped, saying so, without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';
import { createBridge, listen, ROOT } from '../../bridge/server.mjs';
import { createPython } from '../../bridge/python.mjs';
import { findArchive } from '../../bridge/python-home.mjs';
import { tmp } from '../tmp.js';

const app = useApp();
const TOKEN = 'py-open-token';
const archive = findArchive({ code: ROOT });

test('the engine follows the course on screen, and the developer page runs on either', { skip: !archive && 'no vendor-python archive here (npm run vendor)', timeout: 180000 }, async () => {
  const python = createPython({ home: tmp('adhy-pyopen-'), code: ROOT, root: tmp('adhy-pyopenlib-'), env: { ADHY_PYTHON: '1' } });
  const server = createBridge({ providers: {}, token: TOKEN, origins: [app.base], python: { ...python, official: (c) => c === 'python-decorators' } });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const context = await app.browser.newContext();
  await isolateDesk(context);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN, python: python.key } }));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS * 2);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const kind = () => page.evaluate(async () => { const o = await import('/app/py-open.js'); await o.pyReady(); return (await import('/app/py.js')).engine().kind; });
  const visit = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(300); return kind(); };
  try {
    await page.goto(`${app.base}/index.html?dev=1#/`);
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    assert.equal(await visit('#/you/courses'), 'pyodide');
    assert.equal(await visit('#/c/aws-certified-cloud-practitioner-clf2'), 'pyodide', 'no programs');
    assert.equal(python.home.ready(), false, 'nothing unpacked yet');
    assert.equal(await visit('#/c/python-decorators'), 'real');
    assert.equal(await visit('#/c/embeddings-semantic-search'), 'pyodide', 'another course, not the app’s own');
    assert.equal(await visit('#/c/python-decorators'), 'real');
    assert.equal(await visit('#/'), 'pyodide');

    await page.evaluate(() => { location.hash = '#/dev/run'; });
    const T = (id) => page.getByTestId(id);
    const said = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-testid=devrun-said]').textContent), re);
    for (const [engine, name] of [['', 'pyodide'], ['python-decorators', 'real']]) {
      await T('devrun-engine').selectOption(engine);
      await page.waitForFunction((n) => document.querySelector('[data-testid=devrun-kind]').textContent.startsWith(n), name);
      await T('devrun-trial').selectOption('error on line 2');
      await T('devrun-run').click();
      await said('^Python stopped at line 2\\. Line 1 ran; line 3 never did\\.$');
      // the lessons' own boxes: what was printed, and the error as Python printed it
      assert.equal(await page.locator('[data-kind=printed] [data-testid=devrun-out]').textContent(), 'one\n');
      assert.match(await page.locator('[data-kind=error] [data-testid=devrun-error]').textContent(), /ZeroDivisionError: division by zero/);
      await T('devrun-prompt').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=devrun-prompt-out]')?.textContent.includes('>>> '));
      // half a statement, dropped by Stop on both engines; the prompt is there again
      await T('devrun-line').fill('for i in range(2):');
      await T('devrun-line').press('Enter');
      await page.waitForFunction(() => document.querySelector('[data-testid=devrun-prompt-out]').textContent.endsWith('... '));
      await T('devrun-prompt-stop').click();
      await page.waitForFunction(() => /KeyboardInterrupt\n>>> $/.test(document.querySelector('[data-testid=devrun-prompt-out]').textContent));
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    python.close();
    server.closeAllConnections();
    server.close();
  }
});
