import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { before, after } from 'node:test';
import { chromium } from 'playwright';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const THEMES = ['light', 'dark'];
const BACKGROUND = { light: 'rgb(236, 238, 234)', dark: 'rgb(11, 20, 36)' };

export const readJson = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function waitForServer(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start: ${url}`);
}

export function useApp() {
  const app = { base: '', browser: null, server: null };
  before(async () => {
    const port = await freePort();
    app.server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    app.base = `http://127.0.0.1:${port}`;
    await waitForServer(`${app.base}/index.html`);
    app.browser = await chromium.launch();
  });
  after(async () => {
    await app.browser?.close();
    app.server?.kill();
  });
  return app;
}

export async function openScreen(app, theme, hash, { viewport = { width: 1280, height: 900 }, setup } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport });
  await isolateDesk(context);
  if (setup) await setup(context);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor();
  assert.match(await page.locator('.topbar .brand').innerText(), /Adhyayan/);
  await page.getByTestId('mock-banner').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), BACKGROUND[theme]);
  return { page, errors, close: () => context.close() };
}

export async function isolateDesk(context) {
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: null } }));
  await context.route('**/desk/queue.json', async (route) => {
    const r = await route.fetch();
    const q = await r.json();
    await route.fulfill({ response: r, json: { ...q, worker: { ...(q.worker || {}), state: 'off', bridge: null, heartbeat: 0, running: 0, status: undefined } } });
  });
}

export function assertNoErrors(errors) {
  assert.deepEqual(errors, [], errors.join('\n'));
}
