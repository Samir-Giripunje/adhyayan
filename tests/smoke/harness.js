import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync, utimesSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { before, after } from 'node:test';
import { browserEnv } from '../tmp-browser.js';
import { chromium } from 'playwright';
import { staticServer } from '../../bridge/start.mjs';
import { listen } from '../../bridge/server.mjs';
import { readManifest, localFor } from '../../tools/vendor.mjs';
import { CONTENT, repoPath } from '../content.mjs';
import { CDN_CACHE, pruneCache } from '../tmp.js';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// The courses the tests read: tests/fixtures/content/ (tests/content.mjs).
export { CONTENT };
// How long a page waits for something to show. Six files share the CPU (`--test-concurrency=6`), and a long flow can
// stall for a while when the machine is busy: a wait that runs out is a failure, so it gets room. It never makes a
// passing test slower.
export const WAIT_MS = 30000;
// SMOKE_THEMES=dark (or light) runs one theme for a quick loop; unset, every theme runs.
const ALL_THEMES = ['light', 'dark'];
export const THEMES = process.env.SMOKE_THEMES ? process.env.SMOKE_THEMES.split(',').map((t) => t.trim()).filter(Boolean) : ALL_THEMES;
for (const t of THEMES) if (!ALL_THEMES.includes(t)) throw new Error(`SMOKE_THEMES: unknown theme "${t}" (use ${ALL_THEMES.join(', ')})`);
// The page colour (--bg-0) of the Lamplight design: "morning paper" cream in light, deep ink blue in dark.
const BACKGROUND = { house: { light: 'rgb(203, 217, 220)', dark: 'rgb(13, 28, 38)' }, code: { light: 'rgb(242, 239, 231)', dark: 'rgb(14, 18, 19)' } };
// the learner's own settings before the first page: setup for openScreen
const wear = (look) => (context) => context.addInitScript((l) => {
  if (sessionStorage.getItem('worn')) return;
  sessionStorage.setItem('worn', '1');
  const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null') || { format: 'adhy.progress/1', device: 'test', seq: 0, created: 0, events: [], cards: {}, notes: {}, drafts: {}, settings: {} };
  localStorage.setItem('adhy.progress.v1', JSON.stringify({ ...p, settings: { ...p.settings, look: l } }));
}, look);

export const readJson = (p) => JSON.parse(readFileSync(repoPath(p), 'utf8'));

// Much of the fixture's System design is not written, and an unwritten lesson is not a step. For a test that needs the
// whole course on the path, this serves those lessons as drafted (matching topic ids only).
export const asWritten = (match = /./) => (context) => context.route(/\/atlas\/topics\/[^/]+\/topic\.json$/, (route) => {
  const id = route.request().url().split('/').at(-2);
  const t = readJson(`atlas/topics/${id}/topic.json`);
  return route.fulfill({ json: t.status === 'stub' && match.test(id) ? { ...t, status: 'drafted' } : t }).catch(() => {});
});

// The app is served by the same static server `npm start` uses (bridge/start.mjs), in this test process, on a free
// port: keep-alive connections, no Python process to start per file. /tutor-bridge.json answers 404 here, and every
// context routes it anyway (isolateDesk).
export function useApp() {
  const app = { base: '', browser: null, server: null };
  before(async () => {
    app.server = staticServer({ root: ROOT, content: CONTENT, bridgeInfo: () => null });
    app.base = `http://127.0.0.1:${await listen(app.server, 0)}`;
    app.browser = await chromium.launch({ env: browserEnv() });
  });
  after(async () => {
    await app.browser?.close();
    await new Promise((r) => { if (!app.server) return r(); app.server.closeAllConnections(); app.server.close(r); });
  });
  return app;
}

// The page's libraries come from app/vendor (npm run vendor), served by the app's own server. A file that is not
// vendored makes the page fall back to its CDN URL; those requests are answered from the local copy when it exists
// (tools/vendor-manifest.json maps the URL), else from a cache outside the repo, fetched once, so the smoke tests do
// not depend on the network after the first run. That cache (<os temp>/adhy-smoke-cdn) is the one thing the tests keep
// between runs; it is bounded by age and size (pruneCache in tests/tmp.js), and a hit marks the entry as used.
pruneCache();
const MANIFEST = readManifest();
const VENDOR_TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.zip': 'application/zip', '.json': 'application/json' };
function vendored(url) {
  const f = MANIFEST.files.find((x) => x.url === url);
  const file = f && localFor(url, { manifest: MANIFEST });
  try { return file && statSync(file).size === f.bytes ? file : null; } catch { return null; }
}
async function fromCdnCache(route) {
  const url = route.request().url();
  const local = vendored(url);
  if (local) return route.fulfill({ status: 200, headers: { 'content-type': VENDOR_TYPES[extname(local)] || 'application/octet-stream', 'access-control-allow-origin': '*' }, body: readFileSync(local) });
  const base = join(CDN_CACHE, createHash('sha256').update(url).digest('hex').slice(0, 32));
  try {
    const meta = JSON.parse(readFileSync(`${base}.json`, 'utf8'));
    const body = readFileSync(base);
    try { const now = new Date(); utimesSync(base, now, now); } catch { /* pruned meanwhile */ }
    return await route.fulfill({ status: 200, headers: { 'content-type': meta.type, 'access-control-allow-origin': '*' }, body });
  } catch { /* not cached yet */ }
  try {
    const r = await route.fetch();
    const body = await r.body();
    if (r.ok()) {
      mkdirSync(CDN_CACHE, { recursive: true });
      const tmp = `${base}.${process.pid}.tmp`;
      writeFileSync(tmp, body);
      renameSync(tmp, base);
      writeFileSync(`${tmp}.json`, JSON.stringify({ url, type: r.headers()['content-type'] || 'application/octet-stream' }));
      renameSync(`${tmp}.json`, `${base}.json`);
    }
    await route.fulfill({ response: r, body });
  } catch { await route.abort().catch(() => {}); /* offline, or the page closed while this request was in flight */ }
}

// old: the screen lessons of System Design open on the old lesson page, as those of a course do that is on its way to the
// new one, unit by unit (app/views/topic.js `waits`). Goes with that page.
const onItsWay = (context) => context.route('**/courses/system-design/units/sd-u12-nosql.json', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...(await r.json()), page: 'desk' } }); });

export async function openScreen(app, theme, hash, { viewport = { width: 1280, height: 900 }, setup, view, look, old } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport });
  if (look) await wear(look)(context);
  await isolateDesk(context, { view });
  if (old) await onItsWay(context);
  if (setup) await setup(context);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  const dev = hash.startsWith('?dev=1');
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor();
  assert.match(await page.locator('.topbar .brand').innerText(), /Adhyayan/);
  if (dev) await page.getByTestId('mock-banner').waitFor({ state: 'visible' });
  else assert.equal(await page.getByTestId('mock-banner').count(), 0, 'the MOCK notice is dev-only');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), BACKGROUND[look || 'house'][theme]);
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
  return page.evaluate(() => [...document.querySelectorAll('.app-body .btn.primary, .app-body .lk-key.lit')]
    .filter((b) => b.offsetParent && !b.disabled && !b.closest('details:not([open])')).map((b) => b.innerText.trim()));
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
  // While something is being written or built the page asks the local app how it goes every 1.5 s; the tests ask it to
  // look every 100 ms (app/core/poll.js), so each state shows as soon as it is true. The idle poll stays at 15 s, and the
  // states and their order are the app's own.
  await context.addInitScript(() => { window.__adhyTestPoll = { live: 100 }; });
  if (view) await context.addInitScript((v) => { try { if (!sessionStorage.getItem('view-seeded')) { const u = JSON.parse(localStorage.getItem('adhy.ui.v1') || '{}'); localStorage.setItem('adhy.ui.v1', JSON.stringify({ ...u, pathView: v })); sessionStorage.setItem('view-seeded', '1'); } } catch { /* storage blocked */ } }, view);
  await context.route(/^https:\/\/(unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//, fromCdnCache);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: null } }));
  await context.route('**/desk/queue.json', async (route) => {
    try {
      const r = await route.fetch();
      const q = await r.json();
      await route.fulfill({ response: r, json: { ...q, worker: { ...(q.worker || {}), state: 'off', bridge: null, heartbeat: 0, running: 0, status: undefined } } });
    } catch { await route.abort().catch(() => {}); /* the page closed while this request was in flight */ }
  });
}

// A page change with a view transition swaps the DOM a frame later and blocks the pointer until it has (app/motion.js
// marks it on <html>): after a hash change, wait for that before using the new page.
export async function routeDone(page) {
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-route-pending'));
}

// Counts the page's requests for the app's own files (course, topic and item JSON…). idle() waits until none has been in
// flight for a moment: after a lesson fails, the page reloads the course files, and a test that lets the retry finish
// while that reload is still out would race it (the reload carries the files from before the lesson was written).
export function watchRequests(page, base) {
  let n = 0;
  const mine = (r) => r.url().startsWith(base);
  page.on('request', (r) => { if (mine(r)) n += 1; });
  page.on('requestfinished', (r) => { if (mine(r)) n -= 1; });
  page.on('requestfailed', (r) => { if (mine(r)) n -= 1; });
  return async function idle(ms = 20000) {
    const end = Date.now() + ms;
    for (let still = 0; still < 3; still = n <= 0 ? still + 1 : 0) {
      if (Date.now() > end) throw new Error(`the page kept loading for ${ms} ms (${n} requests in flight)`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };
}

// A new viewport, once the page has taken it: the window has the new width, a frame has rendered, and the layout's own
// transitions have finished (what a fixed 150 ms wait used to stand in for).
export async function resize(page, viewport) {
  await page.setViewportSize(viewport);
  await page.waitForFunction((w) => innerWidth === w, viewport.width);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await animationsDone(page);
}

// A smooth scroll has come to rest: `selector`'s place on screen has not moved for six frames in a row.
export async function scrollSettled(page, selector) {
  await page.evaluate((sel) => new Promise((resolve) => {
    let last = null, still = 0;
    const tick = () => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      const at = r ? `${r.top},${r.left},${scrollY}` : 'gone';
      still = at === last ? still + 1 : 0;
      last = at;
      if (still >= 6) resolve(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), selector);
}

// Before a screenshot: every animation that ends (entrances, scrolls into view) has ended. Looping ones, like the
// “being written” dot, are left running.
export async function animationsDone(page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
}

export function assertNoErrors(errors) {
  assert.deepEqual(errors, [], errors.join('\n'));
}
