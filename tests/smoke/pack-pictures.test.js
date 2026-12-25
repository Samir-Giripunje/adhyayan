// A course's own picture (atlas/assets/) reaches a learner who installed the course from a course file: the course is
// packed from a copy of the fixtures whose sd-cache-basics lesson shows an image, installed into an empty temp library
// (bridge/install.mjs), and the lesson is opened from that library through the app's server with the desktop app's
// Content-Security-Policy. The picture loads at its own size; nothing fails.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { browserEnv } from '../tmp-browser.js';
import { tmp } from '../tmp.js';
import { CONTENT, flowLesson } from '../content.mjs';
import { ROOT, WAIT_MS, assertNoErrors } from './harness.js';
import { staticServer, contentPolicy } from '../../bridge/start.mjs';
import { listen } from '../../bridge/server.mjs';
import { collectCourse, packBytes, readPack } from '../../bridge/pack.mjs';
import { applyImport, ensureRoot } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';

const SD = 'system-design';
const SRC = 'atlas/assets/sd-cache-picture.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120"><rect width="320" height="120" rx="8" fill="#e7dcc4"/><text x="16" y="66" font-size="20">cache → database</text></svg>\n';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));

// The author's folder: system-design and its lessons, sd-cache-basics as the flow lesson with an image as its third step.
function authorFolder() {
  const root = tmp('adhy-pics-author-');
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  for (const t of Object.keys(rj(join(CONTENT, 'courses', SD, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  const lesson = flowLesson();
  lesson.flow[2].block = { type: 'diagram', id: 'dg-cache-picture', kind: 'image', title: 'The cache in front of the database', alt: 'A box labelled cache, with an arrow on to the database behind it.', spec: { src: SRC, credit: 'Drawn for the test', licence: 'CC0', width: 320, height: 120 } };
  writeFileSync(join(root, 'atlas', 'topics', 'sd-cache-basics', 'topic.json'), JSON.stringify(lesson));
  mkdirSync(join(root, 'atlas', 'assets'), { recursive: true });
  writeFileSync(join(root, ...SRC.split('/')), SVG);
  return root;
}

const app = { base: '', browser: null, server: null };
before(async () => {
  const pack = readPack(packBytes(collectCourse(authorFolder(), SD)), { validate: validator() });
  const library = tmp('adhy-pics-library-');
  ensureRoot(library, ROOT);
  applyImport(library, pack, { code: ROOT, source: 'file' });
  app.server = staticServer({ root: ROOT, content: library, bridgeInfo: () => null, csp: ({ hashes }) => contentPolicy({ bridgeUrl: null, hashes }) });
  app.base = `http://127.0.0.1:${await listen(app.server, 0)}`;
  app.browser = await chromium.launch({ env: browserEnv() });
});
after(async () => {
  await app.browser?.close();
  await new Promise((r) => { if (!app.server) return r(); app.server.closeAllConnections(); app.server.close(r); });
});

describe('pictures from an installed course file', () => {
  test('the lesson shows the course\'s picture from the library', async () => {
    // A context of its own: the desktop app's policy allows no inline init scripts, so the harness's are left out.
    const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route('**/tutor-bridge.json', (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT_MS);
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
    const seen = [];
    page.on('response', (r) => { if (r.url().includes('/atlas/assets/')) seen.push(r.status()); });
    try {
      await page.goto(`${app.base}/index.html#/c/${SD}/t/sd-cache-basics/4`); // the opening, then the steps: the third
      await page.locator('.d-page[data-ready]').waitFor();
      const img = page.locator('.d-drawing img.dg-img');
      await page.waitForFunction(() => { const i = document.querySelector('.d-drawing img.dg-img'); return i?.complete && i.naturalWidth > 0; });
      assert.equal(await img.getAttribute('src'), SRC);
      assert.deepEqual(await img.evaluate((i) => [i.naturalWidth, i.naturalHeight]), [320, 120]);
      assert.deepEqual([...new Set(seen)], [200]); // (an SVG is read once to see whether it takes the look's colours, and then shown)
      assertNoErrors(errors);
    } finally { await context.close(); }
  });
});
