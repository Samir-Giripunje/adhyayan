#!/usr/bin/env node
// Render one lesson the way a learner on a laptop sees it, with every screen opened ("show all").
//
//   node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir>
//        [--app <app checkout>] [--slices <px>]
//
// Writes, in <out>:
//   <topic>-1440.png   full page at 1440 x 900
//   <topic>-1280.png   full page at 1280 x 800
//   <topic>-text.txt   what the page says (from the 1440 view)
//   <topic>-console.txt  page errors, failed requests and console errors ("no errors" when clean)
//   slices/<topic>-NN.jpg  only with --slices <px>: the 1440 page cut top to bottom into slices of that height,
//                          for a learner panel to read in order
//
// --app defaults to the repo this file lives in. --content defaults to $ADHY_ROOT. The app's own static server runs
// on a free port the system picks (never a fixed port). No AI calls. The browser profile and the app home are
// throwaway folders under <out> (.home, .tmp), so nothing touches ~/Adhyayan or the installed app.
// A lesson's pictures (atlas/assets/) are served from --content, as the app serves them from the library. Every picture
// must have loaded before a screenshot: one that does not is listed in <topic>-console.txt and the command exits 1.
// Note: in "show all", record cards ("Not answered yet") look empty and a picture's pause questions may not show.
// That is the review view, not the lesson.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const usage = 'usage: node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir> [--app <app>] [--slices <px>]';
const fail = (msg) => { console.error(`${msg}\n${usage}`); process.exit(2); };

const APP = resolve(opt('--app', resolve(dirname(fileURLToPath(import.meta.url)), '..')));
const CONTENT_ARG = opt('--content', process.env.ADHY_ROOT || null);
if (!CONTENT_ARG) fail('--content is required (or set ADHY_ROOT)');
const CONTENT = resolve(CONTENT_ARG);
const COURSE = opt('--course'); const TOPIC = opt('--topic');
if (!COURSE || !TOPIC) fail('--course and --topic are required');
const OUT = resolve(opt('--out', join(process.cwd(), 'renders')));
const SLICE = opt('--slices') ? Number(opt('--slices')) : 0;
if (opt('--slices') && !(SLICE >= 200)) fail('--slices takes a height in px of at least 200');

mkdirSync(OUT, { recursive: true });
process.env.ADHY_HOME = join(OUT, '.home');
process.env.TMPDIR = join(OUT, '.tmp'); mkdirSync(process.env.TMPDIR, { recursive: true });

const { chromium } = await import(`${APP}/node_modules/playwright/index.mjs`);
const { staticServer } = await import(`${APP}/bridge/start.mjs`);
const { listen } = await import(`${APP}/bridge/server.mjs`);

const server = staticServer({ root: `${APP}/`, content: CONTENT, bridgeInfo: () => null });
const base = `http://127.0.0.1:${await listen(server, 0)}`;
const browser = await chromium.launch();
const errors = [];
const brokenPictures = new Set();
let slices = 0;
try {
  for (const [w, h] of [[1440, 900], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.route('**/tutor-bridge.json', (r) => r.fulfill({ status: 404, body: '' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`[${w}] pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${w}] console: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !/tutor-bridge\.json|desk\/queue\.json/.test(r.url())) errors.push(`[${w}] ${r.status()} ${r.url()}`); });
    await page.goto(`${base}/index.html#/c/${COURSE}/t/${TOPIC}`);
    await page.getByTestId('lesson').waitFor({ timeout: 30000 });
    const all = page.getByTestId('flow-show-all');
    if (await all.count()) { await all.first().click(); await page.waitForTimeout(800); }
    // Every picture has loaded before the screenshot: any still lazy is made eager, then each must be complete with a
    // size. One that does not load fails the render (exit 1), so a blank picture never passes for a finished page.
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }));
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
    for (const src of await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')))) { errors.push(`[${w}] picture did not load: ${src}`); brokenPictures.add(src); }
    await page.screenshot({ path: join(OUT, `${TOPIC}-${w}.png`), fullPage: true });
    if (w === 1440) {
      const text = await page.getByTestId('lesson').innerText();
      writeFileSync(join(OUT, `${TOPIC}-text.txt`), text);
      if (SLICE) {
        const dir = join(OUT, 'slices'); mkdirSync(dir, { recursive: true });
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < height; y += SLICE) {
          slices += 1;
          await page.screenshot({ path: join(dir, `${TOPIC}-${String(slices).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80,
            fullPage: true, clip: { x: 0, y, width: w, height: Math.min(SLICE, height - y) } });
        }
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => { server.closeAllConnections(); server.close(r); });
}
writeFileSync(join(OUT, `${TOPIC}-console.txt`), errors.join('\n') || 'no errors\n');
console.log(`rendered ${TOPIC} → ${OUT} (${errors.length} page errors${SLICE ? `, ${slices} slices` : ''})`);
if (brokenPictures.size) {
  console.error(`✗ ${brokenPictures.size} picture(s) did not load, so the render shows them blank: ${[...brokenPictures].join(', ')}`);
  process.exitCode = 1;
}
