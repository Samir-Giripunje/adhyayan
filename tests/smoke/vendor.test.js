// A fresh clone that never ran `npm run vendor`: every app/vendor file answers 404, and the page still works by loading
// the same pinned files from their CDN URLs (index.html's vendorOr, the stylesheet fallback, app/py-worker.js), with a
// console warning for each. The CDN requests are answered by the harness (the local copy, else its cache).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';

const app = useApp();

test('with app/vendor missing, the page falls back to the pinned CDN files, warns, and still renders, typesets and runs Python', async () => {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  await context.route(/\/app\/vendor\//, (route) => route.fulfill({ status: 404, body: 'not found' }));
  const cdn = new Set();
  context.on('request', (r) => { if (/^https:\/\/(unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//.test(r.url())) cdn.add(r.url()); });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const warnings = [];
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${app.base}/index.html#/`);
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    await page.waitForFunction(() => window.katex && window.CodeMirror?.runMode && window.ajv2020 && document.querySelectorAll('style').length >= 2);
    assert.equal(warnings.filter((w) => /is missing from app\/vendor, so it loads from the CDN/.test(w)).length, 11, warnings.join('\n'));
    assert.ok([...cdn].some((u) => u.includes('katex.min.css')), 'the stylesheets fall back too');
    assert.match(await page.evaluate(() => window.katex.renderToString('x^2')), /katex/);
    const py = await page.evaluate(() => new Promise((resolve) => {
      const w = new Worker('app/py-worker.js');
      w.onmessage = (e) => { if (e.data.type === 'ready') w.postMessage({ id: 1, code: 'print(6 * 7)', tests: [] }); else { w.terminate(); resolve(e.data); } };
    }));
    assert.equal(py.result?.stdout, '42\n', JSON.stringify(py));
    assert.ok([...cdn].some((u) => u.endsWith('/pyodide.asm.wasm')), 'Pyodide came from the pinned CDN folder');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
