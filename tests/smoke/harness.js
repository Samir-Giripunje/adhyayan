import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { before, after } from 'node:test';
import { chromium } from 'playwright';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const THEMES = ['light', 'dark'];
// The page colour (--bg-0) of the Lamplight design: "morning paper" cream in light, deep ink blue in dark.
const BACKGROUND = { light: 'rgb(246, 243, 236)', dark: 'rgb(14, 18, 32)' };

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

export async function openScreen(app, theme, hash, { viewport = { width: 1280, height: 900 }, setup, view } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport });
  await isolateDesk(context, { view });
  if (setup) await setup(context);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  const dev = hash.startsWith('?dev=1');
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor();
  assert.match(await page.locator('.topbar .brand').innerText(), /Adhyayan/);
  if (dev) await page.getByTestId('mock-banner').waitFor({ state: 'visible' });
  else assert.equal(await page.getByTestId('mock-banner').count(), 0, 'the MOCK notice is dev-only');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), BACKGROUND[theme]);
  return { page, errors, close: () => context.close() };
}

const SKIP = '[data-content], .opts, .opt-why, .order-list, .match-grid, .trace-tbl, .code-item, .num-key, .solution, .hint, .rubric, .rubric-out, pre, code, script, style, .tutor .thread, .term-pop, .sel-quote';

export async function learnerText(page) {
  return page.evaluate((skip) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || n.matches(skip)) return;
      for (const c of n.childNodes) walk(c);
      if (n.getAttribute('aria-label')) out.push(n.getAttribute('aria-label'));
      if (n.getAttribute('placeholder')) out.push(n.getAttribute('placeholder'));
    };
    walk(document.body);
    return out.join(' ').replace(/\s+/g, ' ');
  }, SKIP);
}

export async function assertNoJargon(page, where) {
  const { jargonHits } = await import('../../app/core/jargon.js');
  const hits = jargonHits(await learnerText(page));
  assert.deepEqual(hits, [], `${where}: engine words on a learner screen:\n${hits.map((h) => `  ${h.id}: “${h.match}” … ${h.at}`).join('\n')}`);
}

export async function primaryButtons(page) {
  return page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.background = 'var(--accent)';
    document.body.appendChild(probe);
    const primary = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...document.querySelectorAll('.app-body .btn')].filter((b) => b.offsetParent && !b.closest('details:not([open])') && getComputedStyle(b).backgroundColor === primary).map((b) => b.innerText.trim());
  });
}

export async function assertLayout(page, where) {
  const r = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const fab = document.querySelector('.fab:not(.hidden)')?.getBoundingClientRect();
    const hits = !fab ? [] : [...document.querySelectorAll('.app-body button, .app-body a, .app-body input, .app-body textarea, .app-body select, .app-body p, .app-body h1, .app-body h2, .app-body h3, .app-body li')].filter((el) => {
      if (el.closest('.fab, .toasts, .modal-back')) return false;
      const shut = el.closest('details:not([open])');
      if (shut && !el.closest('summary')) return false;
      const b = el.getBoundingClientRect();
      return b.width && b.height && b.left < fab.right && b.right > fab.left && b.top < fab.bottom && b.bottom > fab.top;
    }).map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${(el.innerText || '').slice(0, 40)}`);
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, hits };
  });
  assert.ok(r.overflow <= 1, `${where}: the page scrolls sideways by ${r.overflow}px`);
  assert.deepEqual(r.hits, [], `${where}: the doubt button covers content`);
}

// The course page opens on the map on desktop (Lamplight phase 2). Most path tests read outline rows, so a context
// starts with the outline picked, as a learner would after one click on the Map / Outline switch. The map's own
// tests (map.test.js) pass `view: null` to see the real default.
export async function isolateDesk(context, { view = 'outline' } = {}) {
  if (view) await context.addInitScript((v) => { try { if (!sessionStorage.getItem('view-seeded')) { const u = JSON.parse(localStorage.getItem('adhy.ui.v1') || '{}'); localStorage.setItem('adhy.ui.v1', JSON.stringify({ ...u, pathView: v })); sessionStorage.setItem('view-seeded', '1'); } } catch { /* storage blocked */ } }, view);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: null } }));
  await context.route('**/desk/queue.json', async (route) => {
    try {
      const r = await route.fetch();
      const q = await r.json();
      await route.fulfill({ response: r, json: { ...q, worker: { ...(q.worker || {}), state: 'off', bridge: null, heartbeat: 0, running: 0, status: undefined } } });
    } catch { await route.abort().catch(() => {}); /* the page closed while this request was in flight */ }
  });
}

export function assertNoErrors(errors) {
  assert.deepEqual(errors, [], errors.join('\n'));
}
