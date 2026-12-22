#!/usr/bin/env node
// Render one lesson the way a learner on a laptop sees it, with every screen opened ("show all").
//
//   node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir>
//        [--app <app checkout>] [--slices <px>] [--review]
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
//
// --review (app batch 7, item 8): also show, in place and labelled "REVIEW · …" with when the learner sees it, what
// "show all" hides: open turns' checklists, model answers and follow-up questions; what each fault of a fault picture
// reveals; pause questions and notes; skip offers with their quick check; every turn's answer and feedback; a widget's
// task feedback and a code cell's hints and solution (tools/review-notes.mjs). The notes are in the text and in every
// picture and slice. Its files are named <topic>-review-… so a review render never overwrites a plain one, and the
// default render (no --review) is unchanged.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const usage = 'usage: node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir> [--app <app>] [--slices <px>] [--review]';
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
const REVIEW = argv.includes('--review');
const STEM = REVIEW ? `${TOPIC}-review` : TOPIC;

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
// --review: the notes for this lesson, each with the id of its screen (where it goes when its own place is not on the page).
let notes = null;
const reviewCounts = { placed: 0, atScreen: 0, atEnd: 0 };
if (REVIEW) {
  const { reviewNotes } = await import(`${APP}/tools/review-notes.mjs`);
  let topic;
  try { topic = JSON.parse(readFileSync(join(CONTENT, 'atlas', 'topics', TOPIC, 'topic.json'), 'utf8')); } catch (e) { fail(`--review reads atlas/topics/${TOPIC}/topic.json in --content: ${e.message}`); }
  notes = reviewNotes(topic).map((n) => ({ ...n, screenId: n.screen ? topic.screens?.[n.screen - 1]?.id || null : null }));
}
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
    if (REVIEW) {
      const r = await placeReviewNotes(page, notes);
      if (w === 1440) Object.assign(reviewCounts, r);
    }
    // Every picture has loaded before the screenshot: any still lazy is made eager, then each must be complete with a
    // size. One that does not load fails the render (exit 1), so a blank picture never passes for a finished page.
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }));
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
    for (const src of await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')))) { errors.push(`[${w}] picture did not load: ${src}`); brokenPictures.add(src); }
    if (REVIEW) await keepReviewNotes(page, notes);
    // The page is taken whole, so nothing may be pinned to the window (it would lie across a picture half way down), and
    // every picture has finished drawing (parts come in one after another) before it is taken.
    await page.addStyleTag({ content: '.dg-play, .dg-heads { position: static !important; } .dg-heads { visibility: hidden; }' });
    await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 5000))]));
    await page.screenshot({ path: join(OUT, `${STEM}-${w}.png`), fullPage: true });
    if (w === 1440) {
      const text = await page.getByTestId('lesson').innerText();
      writeFileSync(join(OUT, `${STEM}-text.txt`), text);
      if (SLICE) {
        const dir = join(OUT, 'slices'); mkdirSync(dir, { recursive: true });
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < height; y += SLICE) {
          slices += 1;
          await page.screenshot({ path: join(dir, `${STEM}-${String(slices).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80,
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
writeFileSync(join(OUT, `${STEM}-console.txt`), errors.join('\n') || 'no errors\n');
console.log(`rendered ${TOPIC} → ${OUT} (${errors.length} page errors${SLICE ? `, ${slices} slices` : ''})`);
if (REVIEW) console.log(`review: ${notes.length} notes, ${reviewCounts.placed} in place${reviewCounts.atScreen ? `, ${reviewCounts.atScreen} at the end of their screen` : ''}${reviewCounts.atEnd ? `, ${reviewCounts.atEnd} at the end of the lesson` : ''}`);
if (brokenPictures.size) {
  console.error(`✗ ${brokenPictures.size} picture(s) did not load, so the render shows them blank: ${[...brokenPictures].join(', ')}`);
  process.exitCode = 1;
}

// ── --review: put each note in the page ────────────────────────────────────────────────────────────────────────────
// Each note is a box with a dashed magenta border, headed "REVIEW · <LABEL> (<when the learner sees it>)", placed at the
// first of its anchors found in the lesson (after, before or at the end of that element), else at the end of its screen,
// else at the end of the lesson. Markdown goes through the app's own renderer (app/lib.js mdToHtml). Placing is
// idempotent: it clears any earlier notes first.
async function placeReviewNotes(page, list) {
  return page.evaluate(async (items) => {
    const { mdToHtml } = await import('/app/lib.js');
    const root = document.querySelector('[data-testid="lesson"]');
    root.querySelectorAll('.review-note').forEach((x) => x.remove());
    if (!document.getElementById('review-note-style')) {
      const st = document.createElement('style');
      st.id = 'review-note-style';
      st.textContent = `.review-note { margin: 14px 0; padding: 10px 14px 12px; border: 2px dashed #b0216f; border-radius: 10px; background: #fdf1f7; color: #2b1020; font: 15px/1.5 system-ui, sans-serif; text-align: left; }
        .review-note .rv-k { margin: 0 0 6px; font-weight: 700; font-size: 13px; letter-spacing: 0.04em; color: #b0216f; }
        .review-note .rv-k span { font-weight: 500; letter-spacing: 0; color: #6d2a50; }
        .review-note .rv-part + .rv-part { margin-top: 8px; }
        .review-note .rv-l { font-weight: 650; }
        .review-note p, .review-note ul, .review-note ol, .review-note pre { margin: 2px 0; }
        .review-note pre { white-space: pre-wrap; background: #fff; padding: 6px 8px; border-radius: 6px; }`;
      document.head.append(st);
    }
    const counts = { placed: 0, atScreen: 0, atEnd: 0 };
    const lastAfter = new Map();
    const box = (n, parts) => {
      const d = document.createElement('div');
      d.className = 'review-note';
      d.dataset.review = n.kind;
      d.setAttribute('data-testid', 'review-note');
      const head = document.createElement('p');
      head.className = 'rv-k';
      head.textContent = `REVIEW · ${n.label} `;
      const when = document.createElement('span');
      when.textContent = `(${n.when})`;
      head.append(when);
      d.append(head);
      for (const p of parts) {
        const part = document.createElement('div');
        part.className = 'rv-part';
        part.innerHTML = `${p.label ? `<div class="rv-l">${mdToHtml(p.label, true)}</div>` : ''}<div class="rv-md">${mdToHtml(p.md)}</div>`;
        d.append(part);
      }
      return d;
    };
    const put = (el, place, d) => {
      if (place === 'before') el.before(d);
      else if (place === 'end') el.append(d);
      else { (lastAfter.get(el) || el).after(d); lastAfter.set(el, d); }
    };
    for (const n of items) {
      const hit = n.anchors.map((a) => ({ a, el: root.querySelector(a.sel) })).find((x) => x.el);
      if (hit) {
        // A note that labels a question (a pause) adds the question itself only when it had to fall back to another place.
        put(hit.el, hit.a.place, box(n, hit.a === n.anchors[0] ? n.parts : [...n.parts, ...(n.fallback || [])]));
        counts.placed += 1;
        continue;
      }
      const d = box(n, [...n.parts, ...(n.fallback || [])]);
      const sec = n.screenId && root.querySelector(`[data-screen="${CSS.escape(n.screenId)}"]`);
      if (sec) { sec.append(d); counts.atScreen += 1; } else { root.append(d); counts.atEnd += 1; }
    }
    return counts;
  }, list);
}
// The app may redraw a part of the page after the notes go in (a picture settling, a fold): put them back if any went.
async function keepReviewNotes(page, list) {
  await page.waitForTimeout(300);
  const n = await page.locator('[data-testid="lesson"] .review-note').count();
  if (n !== list.length) await placeReviewNotes(page, list);
}
