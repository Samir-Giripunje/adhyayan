#!/usr/bin/env node
// One lesson as pictures, screen by screen, the way a learner on a laptop meets it.
//
//   node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir>
//        [--review] [--look house|code] [--night] [--app <app checkout>]
//
// Writes, in <out>:
//   slices/<topic>-NN.jpg  every screen at 1440 wide, in the order of the lesson: as it opens, and, where something is
//                          asked or a picture goes step by step, once more after the answer and the last step. Words that need more than 900 px make the picture taller,
//                          so that nothing has to be scrolled.
//   <topic>-1440.png       all of them on one sheet, to see the lesson at a glance
//   <topic>-1280.png       the same sheet at 1280 x 720, the smallest laptop, exactly as it stands in the window
//   <topic>-text.txt       what the pages say
//   <topic>-console.txt    page errors, failed requests and console errors ("no errors" when clean)
//
// --review adds, after a screen, a page with what it shows only once the learner acts (tools/review-notes.mjs): model
// answers and follow-up questions, what each fault of a picture reveals, the questions a picture asks on the way, skip
// offers, the feedback on every choice, a program's hints and solution. Its files are named <topic>-review-…, so it never
// writes over a plain render.
//
// --app defaults to the repo this file lives in, --content to $ADHY_ROOT. The app's own static server runs on a free port
// the system picks. No AI calls. The browser profile and the app home are throwaway folders under <out> (.home, .tmp), so
// nothing touches ~/Adhyayan or the installed app. A picture of the lesson (atlas/assets/) that does not load is listed in
// the console file, and the command exits 1. (--slices <px> is taken and does nothing: every screen is a slice.)
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const usage = 'usage: node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir> [--review] [--look house|code] [--night] [--app <app>]';
const fail = (msg) => { console.error(`${msg}\n${usage}`); process.exit(2); };

const APP = resolve(opt('--app', resolve(dirname(fileURLToPath(import.meta.url)), '..')));
const CONTENT_ARG = opt('--content', process.env.ADHY_ROOT || null);
if (!CONTENT_ARG) fail('--content is required (or set ADHY_ROOT)');
const CONTENT = resolve(CONTENT_ARG);
const COURSE = opt('--course'); const TOPIC = opt('--topic');
if (!COURSE || !TOPIC) fail('--course and --topic are required');
const LOOK = opt('--look', 'house');
if (!['house', 'code'].includes(LOOK)) fail('--look is house or code');
const THEME = argv.includes('--night') ? 'dark' : 'light';
const OUT = resolve(opt('--out', join(process.cwd(), 'renders')));
const REVIEW = argv.includes('--review');
const STEM = REVIEW ? `${TOPIC}-review` : TOPIC;

const SLICES = join(OUT, 'slices'), WORK = join(OUT, '.tmp');
mkdirSync(SLICES, { recursive: true });
mkdirSync(WORK, { recursive: true });
process.env.ADHY_HOME = join(OUT, '.home');
process.env.TMPDIR = WORK;

const from = (path) => import(pathToFileURL(join(APP, path)));
const { chromium } = await from('node_modules/playwright/index.mjs');
const { staticServer } = await from('bridge/start.mjs');
const { listen } = await from('bridge/server.mjs');
const { deskLayout, stepKey } = await from('app/core/desk-layout.js');
const { stopsOf } = await from('app/core/stops.js');
const { answerOfTurn } = await from('app/core/turn.js');
const { turnSig, thenKey, sitKey, picSig } = await from('app/core/kept.js');
const { keepsState, steppedFrom, playSteps } = await from('app/core/diagram.js');
const { reviewNotes } = await from('tools/review-notes.mjs');

let topic;
try { topic = JSON.parse(readFileSync(join(CONTENT, 'atlas', 'topics', TOPIC, 'topic.json'), 'utf8')); } catch (e) { fail(`no lesson ${TOPIC} in --content: ${e.message}`); }
const L = deskLayout(topic);
if (!L) fail(`${TOPIC} is not written yet`);
const stops = stopsOf(L);

// A picture that goes step by step, played to its end.
const played = (s) => s.blocks.map((x) => x.block).filter((b) => keepsState(b) && steppedFrom(b));
// Every question answered, as the learner's own state keeps it: the second picture of a screen shows what comes after.
const answered = (() => {
  const rec = (block, guess) => (block.form === 'open' ? { v: { text: '(his answer)', again: '(his answer)', ticks: {} }, s: 'review', n: 1, sig: turnSig(block) }
    : { v: answerOfTurn(block), s: guess ? 'locked' : 'right', n: 1, sig: turnSig(block) });
  const turns = {}, recall = {}, pics = {};
  for (const s of L.steps) {
    if (s.turn) turns[s.key] = rec(s.turn.block, s.guess);
    if (s.then) turns[thenKey(s)] = rec(s.then.block, s.then.guess);
    for (const b of played(s)) pics[b.id] = { at: playSteps(b).length - 1, ask: null, pauses: Object.fromEntries((b.pauses || []).map((p) => [p.before, p.turn ? rec(p.turn, p.guess) : { seen: true }])), sig: picSig(b) };
  }
  for (const r of L.recall) recall[r.block.id] = rec(r.block, true);
  return { at: L.steps.length + 1, place: 'recap', recap: true, recallDone: true, turns, recall, pics, sitRecaps: Object.fromEntries(L.sittings.map((x) => [sitKey(L, x), true])) };
})();
const asks = (stop) => stop.kind === 'recall' || (stop.kind === 'screen' ? !!(stop.s.turn || stop.s.then || played(stop.s).length) : stop.kind === 'part' ? !!stop.sit.recap : !!L.recap?.block.ask);

// The notes of a review, by the place in the address of their screen.
const notes = {};
if (REVIEW) for (const n of reviewNotes(topic)) {
  const own = (topic.screens || topic.flow || [])[n.screen - 1];
  const s = own && L.steps.find((x) => x.key === stepKey(own, n.screen));
  const at = s ? String(s.n) : n.screen == null ? stops[0].at : 'end';
  (notes[at] ||= []).push(n);
}
const noteCount = Object.values(notes).flat().length;

const server = staticServer({ root: `${APP}/`, content: CONTENT, bridgeInfo: () => null });
const base = `http://127.0.0.1:${await listen(server, 0)}`;
const browser = await chromium.launch();
const errors = new Set(), broken = new Set(), text = [];
const two = (n) => String(n).padStart(2, '0');

// The lesson at one size: [{ stop, after, file, title, height }] in its order.
async function walk(w, h, whole) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', colorScheme: THEME });
  await ctx.route('**/tutor-bridge.json', (r) => r.fulfill({ status: 404, body: '' }));
  await ctx.addInitScript(([look, theme]) => {
    if (!localStorage.getItem('adhy.progress.v1')) localStorage.setItem('adhy.progress.v1', JSON.stringify({ format: 'adhy.progress/1', device: 'render', seq: 0, created: 0, events: [], cards: {}, notes: {}, drafts: {}, settings: { look, theme } }));
  }, [LOOK, THEME]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.add(`[${w}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.add(`[${w}] console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !/tutor-bridge\.json|desk\/queue\.json/.test(r.url())) errors.add(`[${w}] ${r.status()} ${r.url()}`); });
  const at = `#/c/${COURSE}/t/${TOPIC}`;
  const shown = {};
  const shoot = async (stop, after) => {
    if (whole) await page.setViewportSize({ width: w, height: h });
    await page.evaluate((x) => { location.hash = x; }, `${at}/${stop.at}`);
    await page.waitForFunction((t) => document.title.startsWith(`${t} · `) && document.querySelector('.d-page[data-ready]'), stop.title, { timeout: 30000 });
    await page.evaluate(() => { document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }); return document.fonts.ready; });
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
    for (const src of await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')))) { errors.add(`[${w}] picture did not load: ${src}`); broken.add(src); }
    // the words and the desk without scrolling: the window grows by what is hidden
    for (let i = 0; whole && i < 3; i++) {
      const more = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.d-page *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && !e.closest('.CodeMirror, .d-shell')).map((e) => e.scrollHeight - e.clientHeight)));
      if (more < 2) break;
      await page.setViewportSize({ width: w, height: Math.min(4000, page.viewportSize().height + more) });
      await page.waitForTimeout(80);
    }
    await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), new Promise((r) => { setTimeout(r, 3000); })]));
    await page.waitForTimeout(120);
    const file = join(WORK, `${w}-${stop.at}${after ? '-after' : ''}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
    const says = await page.evaluate(() => [...document.querySelectorAll('.d-read, .d-desk')].filter((e) => !e.parentElement.closest('.d-read, .d-desk')).map((e) => e.innerText.trim()).filter(Boolean).join('\n\n'));
    const steps = after && stop.kind === 'screen' ? played(stop.s).map((b) => `${b.title || 'The picture'}, step by step:\n${playSteps(b).map((x, i) => `${i + 1}. ${x.caption || ''}`).join('\n')}`) : [];
    shown[`${stop.at}${after ? '+' : ''}`] = { stop, after, file, says: [says, ...steps].join('\n\n'), title: `${stop.title}${after ? ' (afterwards)' : ''}` };
  };
  await page.goto(`${base}/index.html${at}/${stops[0].at}`);
  await page.locator('.d-page[data-ready]').waitFor({ timeout: 30000 });
  for (const stop of stops) await shoot(stop, false);
  await page.evaluate(async ([key, draft]) => { location.hash = '#/'; const { setDraft } = await import('/app/store.js'); setDraft(key, draft); }, [`screens:${COURSE}:${TOPIC}`, answered]);
  await page.locator('.d-page').waitFor({ state: 'detached' });
  for (const stop of stops.filter(asks)) await shoot(stop, true);
  await ctx.close();
  return stops.flatMap((s) => [shown[s.at], shown[`${s.at}+`]]).filter(Boolean);
}

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
async function sheet(views, w, file) {
  const page = await browser.newPage({ viewport: { width: 1980, height: 900 } });
  const html = join(WORK, `sheet-${w}.html`);
  writeFileSync(html, `<meta charset="utf-8"><style>body{margin:0;padding:15px;background:#e9e9e6;color:#222;font:600 15px system-ui;display:grid;grid-template-columns:repeat(3,640px);gap:15px;align-items:start}figure{margin:0}figcaption{padding:0 0 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}img{display:block;width:100%}</style>${views.map((v) => `<figure><figcaption>${esc(`${v.no} · ${v.title}`)}</figcaption><img src="${pathToFileURL(v.file)}"></figure>`).join('')}`);
  await page.goto(String(pathToFileURL(html)));
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
}

// What a screen shows only after the learner acts, as a page of its own behind it.
async function notePage(list, title, file) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 400 } });
  await page.goto(`${base}/index.html#/`);
  await page.evaluate(async ([items, head]) => {
    const { mdToHtml } = await import('/app/lib.js');
    const md = (s, line) => mdToHtml(s, line);
    document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((x) => x.remove());
    document.head.insertAdjacentHTML('beforeend', '<style>body{margin:0;padding:24px 40px 30px;background:#fff;color:#2b1020;font:17px/1.5 system-ui,sans-serif}h1{font-size:20px}section{margin:14px 0;padding:10px 16px 12px;border:2px dashed #b0216f;border-radius:10px;background:#fdf1f7;max-width:1100px}h2{margin:0 0 6px;font-size:14px;letter-spacing:.04em;color:#b0216f}h2 span{font-weight:500;letter-spacing:0;color:#6d2a50}b.l{display:block;margin-top:8px}p,ul,ol,pre{margin:2px 0}pre{white-space:pre-wrap;background:#fff;padding:6px 8px;border-radius:6px}</style>');
    document.body.innerHTML = `<h1></h1>${items.map((n) => `<section><h2>REVIEW · ${n.label} <span></span></h2>${n.parts.map((p) => `${p.label ? `<b class="l">${md(p.label, true)}</b>` : ''}<div>${md(p.md)}</div>`).join('')}</section>`).join('')}`;
    document.querySelector('h1').textContent = head;
    document.querySelectorAll('h2 span').forEach((x, i) => { x.textContent = `(${items[i].when})`; });
  }, [list, title]);
  await page.screenshot({ path: file, type: 'jpeg', quality: 82, fullPage: true });
  const says = await page.evaluate(() => document.body.innerText.trim());
  await page.close();
  return says;
}

let count = 0;
try {
  const [views, small] = await Promise.all([walk(1440, 900, true), walk(1280, 720, false)]);
  const all = [];
  for (const [i, v] of views.entries()) {
    all.push(v);
    const list = notes[v.stop.at];
    if (list && views[i + 1]?.stop !== v.stop) {
      const file = join(WORK, `notes-${v.stop.at}.jpg`);
      all.push({ stop: v.stop, file, title: `${v.stop.title} (what only shows later)`, says: await notePage(list, `${v.stop.title}: what only shows after the learner acts`, file) });
    }
  }
  for (const v of all) { count += 1; v.no = two(count); writeFileSync(join(SLICES, `${STEM}-${v.no}.jpg`), readFileSync(v.file)); text.push(`━━ ${v.no} · ${v.title}\n\n${v.says}`); }
  for (const v of small) v.no = all.find((x) => x.title === v.title && x.stop === v.stop)?.no;
  await sheet(all, 1440, join(OUT, `${STEM}-1440.png`));
  await sheet(small, 1280, join(OUT, `${STEM}-1280.png`));
} finally {
  await browser.close();
  await new Promise((r) => { server.closeAllConnections(); server.close(r); });
  rmSync(WORK, { recursive: true, force: true });
}
writeFileSync(join(OUT, `${STEM}-text.txt`), `${text.join('\n\n\n')}\n`);
writeFileSync(join(OUT, `${STEM}-console.txt`), [...errors].join('\n') || 'no errors\n');
console.log(`rendered ${TOPIC} → ${OUT} (${errors.size} page errors, ${count} slices)`);
if (REVIEW) console.log(`review: ${noteCount} notes`);
if (broken.size) {
  console.error(`✗ ${broken.size} picture(s) did not load, so the render shows them blank: ${[...broken].join(', ')}`);
  process.exitCode = 1;
}
