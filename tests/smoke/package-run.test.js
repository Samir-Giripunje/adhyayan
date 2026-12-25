// A task whose file stands in a folder, run by clicking Run on the page against the computer's own Python: the line over
// the result names what was really run, with and without a neighbour imported by a dot, and a traceback fits it.
// Needs the archive (npm run vendor); skipped, saying so, without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';
import { LOOKS } from './desk-open.js';
import { createBridge, listen, ROOT } from '../../bridge/server.mjs';
import { createPython } from '../../bridge/python.mjs';
import { findArchive } from '../../bridge/python-home.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmp } from '../tmp.js';

const app = useApp();
const findVendored = () => existsSync(join(ROOT, 'app/vendor/pyodide-0.27.7'));
const TOKEN = 'py-smoke-token';
const archive = findArchive({ code: ROOT });
const MONEY = 'def rupees(n):\n    return f"Rs {n}"\n';
const task = (id, code) => ({ id, kind: 'code', class: 'code', file: 'stall/receipt.py', code, prompt_md: 'Write `receipt()`.', given: [{ name: 'stall/money.py', code: MONEY }], tests: { visible: [] } });
const DOT = task('dot', 'from .money import rupees\nprint(rupees(5))\n');
const PLAIN = task('plain', 'from stall.money import rupees\nprint(rupees(7))\nprint(1 / 0)\n');

async function show(page, look) {
  await page.goto(`${app.base}/index.html?dev=1#/dev/run`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  await page.evaluate(async ([rows, look]) => {
    (await import('./app/store.js')).setSetting('look', look);
    const { html, render, useState } = await import('./app/lib.js');
    const { DeskRun } = await import('./app/views/desk/task.js');
    const { courses } = (await import('./app/store.js')).getContent();
    const courseId = courses.ids[0], topic = Object.keys(courses.courses[courseId].course.placements)[0];
    const queue = rows.map((item) => ({ key: item.id, item, topic, ctx: 'set', seed: 1 }));
    const Host = () => {
      const [at, go] = useState(0);
      window.__go = go;
      return html`<${DeskRun} courseId=${courseId} title="Practice" queue=${queue} at=${at} go=${go} answered=${{}} onAnswered=${() => {}} onDone=${() => {}} runRef="t" testid="run" />`;
    };
    const root = document.getElementById('app');
    render(null, root);
    render(html`<${Host} />`, root);
    await new Promise((r) => setTimeout(r, 800)); // the page has said which engine it wants
  }, [[DOT, PLAIN], look]);
}
const runner = (page) => async (id, at, said) => {
    await page.evaluate((i) => window.__go(i), at);
    await page.locator(`.d-page[data-item="${id}"] .CodeMirror`).waitFor();
    assert.match(await page.locator('.d-command').innerText(), /^python3? -m stall\.receipt$/);
    await page.getByTestId('desk-run').click();
    await page.waitForFunction((t) => document.querySelector('.d-result')?.textContent.includes(t), said).catch(async (e) => { console.log('STUCK', await page.evaluate(() => document.querySelector('.d-desk')?.innerText.slice(0, 900))); throw e; });
    return page.locator('.d-result').innerText();
};

// These tasks have no check: once the run has been looked at, what it printed still stands, and nothing is claimed.
async function stands(page) {
  await page.waitForFunction(() => document.querySelector('.d-page[data-item="dot"]')?.dataset.end === 'done' && /ran to the end/.test(document.querySelector('.d-result')?.textContent || ''));
  await page.waitForTimeout(1500);
  const kept = await page.locator('.d-result').innerText();
  assert.match(kept, /Rs 5/);
  assert.doesNotMatch(kept, /no checks|could not be loaded/i);
}

for (const look of LOOKS) {
  test(`Run on a module of a package, ${look}: the command shown is the one run`, { skip: !archive && 'no vendor-python archive here (npm run vendor)', timeout: 90000 }, async () => {
    const python = createPython({ home: tmp('adhy-pkg-'), code: ROOT, root: tmp('adhy-pkglib-'), env: { ADHY_PYTHON: '1' } });
    const server = createBridge({ providers: {}, token: TOKEN, origins: [app.base], python: { ...python, official: () => true } });
    const url = `http://127.0.0.1:${await listen(server, 0)}`;
    const context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
    await isolateDesk(context);
    await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN, python: python.key } }));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT_MS);
    try {
      await show(page, look);
      await page.evaluate(async () => {
        const courseId = (await import('./app/store.js')).getContent().courses.ids[0];
        const real = await import('./app/py-real.js');
        if (!(await real.connect(courseId))) throw new Error('no real Python');
        (await import('./app/py.js')).useEngine(real);
      });
      const run = runner(page);
      await run('dot', 0, 'Rs 5');
      // once Python has been asked about checks too (the task has none), the printout still stands and no check is spoken of
      await page.waitForFunction(() => document.querySelector('.d-result')?.textContent.includes('It ran to the end and printed 1 line'));
      const ran = await page.locator('.d-result').innerText();
      assert.match(ran, /Rs 5/);
      assert.doesNotMatch(ran, /checks?\b/i);
      const stopped = await run('plain', 1, 'ZeroDivisionError');
      assert.match(stopped, /Rs 7/);
      assert.match(stopped, /stall\/receipt\.py|line 3/);
      await page.screenshot({ path: `${process.env.SHOTS || tmp('adhy-pkgshot-')}/package-${look}.jpg`, type: 'jpeg', quality: 70 });
      console.log(stopped);
    } finally {
      await context.close();
      python.close();
      server.closeAllConnections();
      server.close();
    }
  });
}

// On the web the same task runs in the browser's Python: the neighbour imported by a dot is found there too.
const web = findVendored();
for (const look of LOOKS) {
  test(`Run on a module of a package on the web, ${look}`, { skip: !web && 'no Python for the web here (npm run vendor)', timeout: 120000 }, async () => {
    const context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
    await isolateDesk(context);
    await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: null } }));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT_MS);
    try {
      await show(page, look);
      const run = runner(page);
      await run('dot', 0, 'Rs 5');
      // once Python has been asked about checks too (the task has none), the printout still stands and no check is spoken of
      await page.waitForFunction(() => document.querySelector('.d-result')?.textContent.includes('It ran to the end and printed 1 line'));
      const ran = await page.locator('.d-result').innerText();
      assert.match(ran, /Rs 5/);
      assert.doesNotMatch(ran, /checks?\b/i);
      const stopped = await run('plain', 1, 'ZeroDivisionError');
      assert.match(stopped, /Rs 7/);
    } finally {
      await context.close();
    }
  });
}
