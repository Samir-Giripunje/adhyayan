#!/usr/bin/env node
// The README's pictures: docs/media/demo.gif and demo.mp4 (a short guided tour, by night) and a set of screenshots, each
// by day and by night (docs/media/<name>-light.png, <name>-dark.png), in the two looks.
//
//   npm run media                                  everything
//   node tools/readme-media.mjs --only shots       screenshots only (or --only gif)
//   node tools/readme-media.mjs --courses <dir>    use this checkout of the course repository instead of cloning it
//   node tools/readme-media.mjs --repo <url|path>  clone the courses from here (a local checkout: its committed state only)
//   node tools/readme-media.mjs --work <dir>       keep the work folder there (default: a new folder in the OS temp folder)
//   node tools/readme-media.mjs --serve            set everything up, print the address, and wait (for a look by hand)
//
// What it does, in order:
//   1. clones the published courses (github.com/Samir-Giripunje/adhyayan-courses) into the work folder, or uses
//      --courses; only the published courses are ever shown (tools/publish.mjs leaves out every local-only section);
//   2. builds a course catalogue from them with tools/publish.mjs and serves it on 127.0.0.1;
//   3. starts the app (bridge/start.mjs) on free ports with ADHY_HOME set to a fresh folder inside the work folder,
//      gets its courses from that catalogue the way Explore → Get does, and seeds believable progress through the
//      app's own progress format (a learner a few weeks into Python, with System Design begun);
//   4. answers Ask Diya with a scripted reply streamed through a stand-in tutor: no AI provider is ever called;
//   5. drives the app with Playwright for the screenshots and the recorded tour (a drawn cursor shows each click), then
//      encodes the GIF and MP4 with ffmpeg and shrinks the PNGs (pngquant when installed).
//
// It never reads or writes ~/Adhyayan, never binds the ports other servers on this machine use, and removes its work
// folder at the end (unless --work or --keep). It is not part of npm test.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { start } from '../bridge/start.mjs';
import { listen } from '../bridge/server.mjs';
import { planModel } from '../app/core/model.js';
import { makeWalker } from '../app/core/walk.js';
import { dayIndex } from '../app/core/cal.js';
import { unitObligation } from '../app/core/obligations.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = join(ROOT, 'docs', 'media');
const COURSES_REPO = 'https://github.com/Samir-Giripunje/adhyayan-courses.git';
// Ports other servers on this machine use: never bound here (the app and bridge take free ports from the system).
const AVOID = new Set([5432, 8000, 8031, 8080, 8090, 8741, 8765, 8766]);
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((p) => existsSync(p)) || 'ffmpeg';
const has = (cmd) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const flag = (k) => argv.includes(k);
const ONLY = opt('--only');
const log = (...a) => console.log('  ', ...a);

// ── 1. The courses and their catalogue ──────────────────────────────────────────────────────────────────────────

const WORK = resolve(opt('--work') || mkdtempSync(join(tmpdir(), 'adhy-media-')));
mkdirSync(WORK, { recursive: true });
const HOME = join(WORK, 'home');
if (resolve(HOME).startsWith(join(process.env.HOME || '/nonexistent', 'Adhyayan'))) throw new Error('refusing to use ~/Adhyayan');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed:\n${r.stderr || r.stdout}`);
  return r.stdout;
}

function coursesCheckout() {
  const given = opt('--courses');
  if (given) return resolve(given);
  const dir = join(WORK, 'courses');
  if (!existsSync(join(dir, 'published.json'))) {
    log('cloning the published courses…');
    const from = opt('--repo') || COURSES_REPO;
    run('git', ['clone', '--quiet', '--depth', '1', ...(/^[a-z]+:\/\//.test(from) ? [] : ['--no-local']), from, dir]);
  }
  return dir;
}

// Two publishes of the same courses, like two days of the real catalogue: "earlier", from before Python decorators'
// lesson on when decorator code runs was written, and "now", the checkout as it is. Getting Python decorators from the
// earlier one and then reading the current one is what makes the Library show a real "Update available · 1 new lesson".
const LATER_LESSON = { course: 'python-decorators', topic: 'pd-decoration-time' };
function buildCatalogues(courses) {
  const pages = join(WORK, 'pages');
  const earlier = join(WORK, 'courses-earlier');
  rmSync(earlier, { recursive: true, force: true });
  cpSync(courses, earlier, { recursive: true, filter: (src) => !src.split(/[\\/]/).includes('.git') });
  // The lesson as it was before it was written: its plan only (the fields an unwritten lesson keeps), no questions.
  const dir = join(earlier, 'atlas', 'topics', LATER_LESSON.topic);
  const t = readJson(join(dir, 'topic.json'));
  const plan = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
  writeFileSync(join(dir, 'topic.json'), `${JSON.stringify({ ...Object.fromEntries(plan.filter((k) => k in t).map((k) => [k, t[k]])), status: 'stub' }, null, 2)}\n`);
  writeFileSync(join(dir, 'items.json'), '[]\n');
  rmSync(join(dir, 'sealed'), { recursive: true, force: true });
  mkdirSync(join(dir, 'sealed'));
  for (const f of ['A.json', 'B.json']) writeFileSync(join(dir, 'sealed', f), '[]\n');
  const publish = (root, out, generated, previous) => run(process.execPath, [join(ROOT, 'tools', 'publish.mjs'), '--root', root, '--out', out, '--generated', generated, ...(previous ? ['--previous', previous] : [])]);
  rmSync(pages, { recursive: true, force: true });
  publish(earlier, join(pages, 'earlier'), '2026-11-06T09:00:00.000Z');
  publish(courses, join(pages, 'now'), '2026-11-20T09:00:00.000Z', join(pages, 'earlier', 'catalog.json'));
  return pages;
}

const TYPES = { '.json': 'application/json', '.adhy': 'application/zip' };
// The catalogue folder on 127.0.0.1 (the bridge reads plain http from this machine only with allowLocalHttp).
async function serveFolder(dir) {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(dir, rel);
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  const port = await listen(server, 0);
  return { server, url: `http://127.0.0.1:${port}/catalog.json` };
}

// ── 2. The scripted tutor ───────────────────────────────────────────────────────────────────────────────────────

// The doubt asked in the tour and in the Ask Diya screenshot, and the answer the stand-in tutor streams back. It is
// about the screen it is asked on (LOOP below).
export const DOUBT = 'Why does it stop at 1800 and not at 1500?';
export const ANSWER = [
  'Because the loop only looks at the total **between** passes.\n\n',
  '- After three passes `logged` is 1350. That is under 1500, so a fourth pass starts.\n',
  '- The fourth pass adds a **whole** 450, and `logged` becomes 1800.\n',
  '- Now `1800 < 1500` is false, so the loop ends.\n\n',
  'Nothing checks the total in the middle of a pass.',
];

function scriptedProviders() {
  const models = [{ id: 'opus', resolved: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'] }];
  const words = ANSWER.join('').match(/\S+\s*/g);
  return {
    claude: {
      async detect() { return { connected: true, version: '2.1.325', login: 'Claude subscription', models, defaultModel: 'opus' }; },
      async run(a) {
        if (a.schema) throw new Error('only doubts are scripted');
        await new Promise((r) => setTimeout(r, 400)); // "thinking"
        for (let i = 0; i < words.length; i += 3) { a.onDelta(words.slice(i, i + 3).join('')); await new Promise((r) => setTimeout(r, 42)); }
        return { text: ANSWER.join(''), session: 'demo-session-1', model: 'claude-opus-5-5', usage: { input: 2100, cache_read: 3200, cache_write: 0, output: 160 }, latency_ms: 2600, ttft_ms: 900 };
      },
    },
    codex: { async detect() { return { connected: false, reason: 'not logged in', login: 'not logged in', models: [] }; }, async run() { throw new Error('not used'); } },
  };
}

// ── 3. Demo progress ────────────────────────────────────────────────────────────────────────────────────────────

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const maybeJson = (p, d) => (existsSync(p) ? readJson(p) : d);

// The same shape tests/core/course-fixtures.js loads, from the installed library.
function loadCourse(root, id, budget = {}) {
  const course = readJson(join(root, 'courses', id, 'course.json'));
  const units = {};
  for (const u of course.stages.flatMap((s) => s.units)) units[u] = maybeJson(join(root, 'courses', id, 'units', `${u}.json`), null);
  const topics = {}, items = {}, sealed = {}, forms = {};
  for (const t of Object.keys(course.placements)) {
    const at = (f) => join(root, 'atlas', 'topics', t, f);
    topics[t] = readJson(at('topic.json'));
    items[t] = maybeJson(at('items.json'), []);
    const A = maybeJson(at('sealed/A.json'), []), B = maybeJson(at('sealed/B.json'), []), transfer = maybeJson(at('sealed/transfer.json'), []);
    sealed[t] = { A, B, transfer };
    forms[t] = { transfer: transfer.filter((x) => x.class !== 'code').length, transferCode: transfer.filter((x) => x.class === 'code').length, labCheck: [...A, ...B].filter((x) => x.use === 'lab-check').length };
  }
  const model = planModel({ course, units: Object.fromEntries(Object.entries(units).filter(([, u]) => u)), topics, budget, sealed: forms });
  return { course, items, sealed, model };
}

// The budget a learner picks on the course page (app/views/pages/preview.js start): `minutes` a day on the course's days.
function budgetFor(root, id, minutes) {
  const b = readJson(join(root, 'courses', id, 'course.json')).budget;
  return { daily_min: minutes, days: b.days, test_share: b.test_share, weekly_slot: b.weekly_slot, review_min: Math.max(15, Math.round(0.25 * minutes)) };
}

// A learner who started `id` from its course page (the same events Start course writes) and then did one lesson a day:
// read it, practised it, and at the end of a unit its project and its test. Every `miss`-th answer in a test is wrong.
// Stops when `until` has been read and not yet practised, `endsAgo` days ago.
function walk(root, id, { until, minutes, dev, miss = 7, endsAgo = 1 }) {
  const budget = budgetFor(root, id, minutes);
  const c = loadCourse(root, id, budget), m = c.model;
  const go = (first) => {
    let n = 0, d = first;
    const todo = [];
    const learner = { execute: () => todo.splice(0), answer: ({ ctx }) => ({ correct: ctx !== 'paper' || (n++ % miss) !== miss - 1, confidence: 'sure' }) };
    const w = makeWalker({ model: m, items: c.items, sealed: c.sealed, learner, dev });
    const day = (...work) => { todo.push(...work.map((it) => ({ it: { min: 20, ...it }, min: it.min || 20 }))); for (let k = 0; k < 9 && !w.studyDay(d++); k++); todo.length = 0; };
    w.setDay(d);
    w.emit('adopt', { course: id, depth: c.course.goal.depth, budget, sittings: 1, route_version: c.course.committed_route.version, diffs: [] });
    for (const u of m.unitOrder) {
      for (const t of m.units[u].route) {
        const read = { kind: 'learn', topic: t, beats: m.info[t].beats.map((b) => b.id), exit: true };
        if (t === until) { day(read); return { events: w.log, budget, last: d - 1 }; }
        day(read, { kind: 'set', topics: [{ id: t, kcs: m.info[t].kcs }] });
      }
      if (m.units[u].project) { w.setDay(d); w.emit('project.finish', { course: id, unit: u, title: m.units[u].project }); }
      const ob = unitObligation(m, w.E, u, d);
      if (ob) day({ kind: 'paper', ob, part: ob.entries, ref: ob.id }, { kind: 'analysis', ref: ob.id, pending: true, min: 5 });
    }
    throw new Error(`could not walk ${id} to ${until}`);
  };
  const today = dayIndex(Date.now());
  return go(today - endsAgo - (go(today - 60).last - (today - 60)));
}

function demoProgress(root) {
  const py = walk(root, 'python', { until: LOOP.topic, minutes: 45, dev: 'demo' });
  const sd = walk(root, 'system-design', { until: 'sd-dns', minutes: 30, dev: 'demo-sd', endsAgo: 4 });
  const events = [...py.events, ...sd.events].sort((a, b) => a.ts - b.ts);
  return {
    format: 'adhy.progress/1', device: 'demo', seq: events.length, created: events[0].ts, updated: events.at(-1).ts, events, cards: {}, notes: {}, drafts: {},
    settings: { theme: 'system', look: 'house', plain: false, clock_offset_days: 0, worker: 'off', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course: 'python', budgets: { python: py.budget, 'system-design': sd.budget } },
  };
}

// ── 4. The app ──────────────────────────────────────────────────────────────────────────────────────────────────

async function setUp() {
  const courses = coursesCheckout();
  log(`courses: ${courses}`);
  const pages = buildCatalogues(courses);
  const cat = await serveFolder(pages);
  cat.now = cat.url.replace(/catalog\.json$/, 'now/catalog.json');
  cat.earlier = cat.url.replace(/catalog\.json$/, 'earlier/catalog.json');
  rmSync(HOME, { recursive: true, force: true });
  const library = join(HOME, 'library');
  const s = await start({
    home: HOME, content: library, providers: scriptedProviders(), ports: { app: null, bridge: null, avoid: AVOID },
    builds: null, changes: null, lessons: null, opener: () => {}, allowLocalHttp: true, log: () => {},
  });
  // Explore → Get, as the page does it: download, check, install.
  for (const id of ['system-design', 'python']) s.packs.apply((await s.packs.get(id, cat.now)).id);
  const progress = demoProgress(library);
  progress.settings.catalog_url = cat.now;
  s.me.migrate({ device: 'demo', progress });
  // Every screen starts from this same progress (a screen that answers something must not change the next one).
  const reset = (look = 'house') => s.me.replace({ device: 'demo', progress: { ...progress, settings: { ...progress.settings, look } }, reason: 'restore' });
  // For the Library: Python decorators, got from the earlier catalogue, so the current one offers an update.
  const olderPython = async () => s.packs.apply((await s.packs.get(LATER_LESSON.course, cat.earlier)).id);
  log(`app: ${s.url}`);
  return { s, cat, courses, progress, reset, olderPython };
}

// ── 5. Driving the page ─────────────────────────────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A drawn cursor for the recorded tour (a recording shows no real pointer): an arrow that glides to each target and a
// soft ring on each click. Only the tour's pages get it; the screenshots have none.
const CURSOR = () => {
  const make = () => {
    if (document.getElementById('tour-cursor')) return;
    const css = document.createElement('style');
    css.textContent = `#tour-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transition:transform var(--d,700ms) cubic-bezier(.45,.05,.25,1);will-change:transform;filter:drop-shadow(0 2px 3px rgba(0,0,0,.28))}
      .tour-ring{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;z-index:2147483646;pointer-events:none;border:2px solid rgba(240,150,20,.9);background:rgba(240,150,20,.18);animation:tour-ring 520ms ease-out forwards}
      @keyframes tour-ring{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}`;
    document.head.appendChild(css);
    const c = document.createElement('div');
    c.id = 'tour-cursor';
    c.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M5 3 L5 21 L9.6 16.8 L12.8 23.4 L15.9 22 L12.8 15.6 L19 15.4 Z" fill="#141826" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const at = JSON.parse(sessionStorage.getItem('tour-cursor') || '[640,420]');
    c.style.transform = `translate(${at[0] - 5}px,${at[1] - 3}px)`;
    document.body.appendChild(c);
  };
  window.tourCursor = {
    move(x, y, ms) { make(); const c = document.getElementById('tour-cursor'); c.style.setProperty('--d', `${ms}ms`); c.style.transform = `translate(${x - 5}px,${y - 3}px)`; sessionStorage.setItem('tour-cursor', JSON.stringify([x, y])); },
    ring(x, y) { const r = document.createElement('div'); r.className = 'tour-ring'; r.style.left = `${x}px`; r.style.top = `${y}px`; document.body.appendChild(r); setTimeout(() => r.remove(), 600); },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', make); else make();
};

function pageHelpers(page, base) {
  const h = {
    // Opens a screen and waits for it to settle: the content is drawn, the fonts are in, nothing is still moving.
    async open(hash) {
      await page.goto(`${base}index.html${hash}`);
      await page.locator('.topbar').waitFor({ state: 'attached' });
      await h.settle();
    },
    async settle(ms = 1900) { // Diya's flame takes her place last
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => !document.documentElement.hasAttribute('data-route-pending') && !document.querySelector('[aria-busy="true"], .skeleton'), null, { timeout: 15000 }).catch(() => {});
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
      await sleep(ms);
    },
    // The one-time "Your progress was loaded from this computer" note: closed the way a learner would.
    async closeDiskNote() {
      const note = page.getByTestId('disk-note');
      try { await note.waitFor({ timeout: 6000 }); } catch { return; }
      await note.getByRole('button', { name: 'Close' }).click();
      await note.waitFor({ state: 'detached' });
    },
    // Scrolls so `locator`'s top sits `offset` px below the top bar (smoothly when `ms`).
    async scrollTo(locator, { offset = 90, ms = 0 } = {}) {
      const box = await locator.boundingBox();
      const top = Math.max(0, (await page.evaluate(() => scrollY)) + box.y - offset);
      await page.evaluate(([y, smooth]) => window.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'instant' }), [top, !!ms]);
      await sleep(ms || 150);
    },
    // The tour's click: the cursor glides to the target, a ring shows the click, then the real click lands there.
    async click(locator, { glide = 540, after = 500 } = {}) {
      await locator.scrollIntoViewIfNeeded();
      const b = await locator.boundingBox();
      const x = Math.round(b.x + Math.min(b.width / 2, 60)), y = Math.round(b.y + b.height / 2);
      await page.evaluate(([x, y, ms]) => window.tourCursor?.move(x, y, ms), [x, y, glide]);
      await page.mouse.move(x, y, { steps: 6 });
      await sleep(glide + 80);
      await page.evaluate(([x, y]) => window.tourCursor?.ring(x, y), [x, y]);
      await sleep(90);
      await page.mouse.click(x, y);
      await sleep(after);
    },
    // Scrolls so `locator`'s bottom sits at `y` (px from the top of the window).
    async scrollBottomTo(locator, y, { ms = 0 } = {}) {
      const box = await locator.boundingBox();
      const top = Math.max(0, (await page.evaluate(() => scrollY)) + box.y + box.height - y);
      await page.evaluate(([t, smooth]) => window.scrollTo({ top: t, behavior: smooth ? 'smooth' : 'instant' }), [top, !!ms]);
      await sleep(ms || 150);
    },
    async hover(locator, { glide = 700, after = 400 } = {}) {
      const b = await locator.boundingBox();
      const x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
      await page.evaluate(([x, y, ms]) => window.tourCursor?.move(x, y, ms), [x, y, glide]);
      await page.mouse.move(x, y, { steps: 12 });
      await sleep(glide + after);
    },
    async type(locator, text, { perChar = 20 } = {}) {
      for (const ch of text) { await locator.press(ch === ' ' ? 'Space' : ch); await sleep(perChar + (/[,.?]/.test(ch) ? 60 : 0)); }
    },
  };
  return h;
}

async function newPage(browser, env, { theme, look, viewport, scale = 1, cursor = false }) {
  await env.reset(look);
  const context = await browser.newContext({ colorScheme: theme, viewport, deviceScaleFactor: scale, reducedMotion: 'no-preference' });
  if (cursor) await context.addInitScript(CURSOR);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
  return { context, page, problems, h: pageHelpers(page, env.s.url) };
}

// ── 6. Screenshots ──────────────────────────────────────────────────────────────────────────────────────────────

// The screen the pictures and the tour stand on: "Write the loop yourself" in Python's lesson on while loops.
const LOOP = { topic: 'py-while-loops', stop: 6, lines: ['while logged < limit:', '    logged += 450', '    days += 1'] };
const loopPage = `#/c/python/t/${LOOP.topic}/${LOOP.stop}`;
const VIEW = { width: 1440, height: 900 };

// Puts the loop where the comment stands (line 4), at once or typed as a learner would.
async function writeLoop(page, { typing = false } = {}) {
  await page.locator('.d-page .CodeMirror').waitFor();
  await page.evaluate(() => { const cm = document.querySelector('.d-page .CodeMirror').CodeMirror; cm.focus(); cm.replaceRange('', { line: 3, ch: 0 }, { line: 3, ch: cm.getLine(3).length }, '+input'); cm.setCursor({ line: 3, ch: 0 }); });
  const put = (text) => page.evaluate((t) => { const cm = document.querySelector('.d-page .CodeMirror').CodeMirror; cm.replaceSelection(t, 'end', '+input'); }, text);
  if (!typing) return put(LOOP.lines.join('\n'));
  for (const ch of LOOP.lines.join('\n')) { await put(ch); await sleep(ch === '\n' ? 160 : 34); }
}
async function runLoop(page, press = (at) => at.click()) {
  await press(page.getByTestId('desk-run'));
  await page.getByTestId('desk-result').waitFor({ timeout: 90000 });
  await page.locator('[data-testid="desk-sentence"][data-is="ok"]').waitFor({ timeout: 90000 });
}

async function askDiya(page, h, { typing = false } = {}) {
  const ask = page.getByTestId('ask-diya');
  await (typing ? h.click(ask) : ask.click());
  const panel = page.locator('aside.tutor');
  await panel.getByTestId('tutor-chip').filter({ hasText: 'live' }).waitFor();
  const box = panel.locator('.composer textarea');
  if (typing) { await h.hover(box, { glide: 450, after: 100 }); await box.focus(); await h.type(box, DOUBT); await sleep(300); } else await box.fill(DOUBT);
  await box.press('Enter');
  await panel.getByTestId('live-tag').first().waitFor({ timeout: 20000 });
  return panel;
}
// No hover left on whatever was clicked last.
const parkMouse = (page) => page.mouse.move(2, VIEW.height - 4);

// name → how to get the screen ready. Each runs in a fresh page; `look` is House unless it says Code.
const lesson = { async run({ page, h }) { await h.open(loopPage); await h.closeDiskNote(); await writeLoop(page); await runLoop(page); await parkMouse(page); await h.settle(); } };
const SHOTS = {
  home: { async run({ h }) { await h.open('#/'); await h.closeDiskNote(); } },
  'home-code': { look: 'code', async run({ h }) { await h.open('#/'); await h.closeDiskNote(); } },
  unit: { async run({ h }) { await h.open('#/c/python/u/py-u3-control-flow'); await h.closeDiskNote(); } },
  path: { look: 'code', async run({ h }) { await h.open('#/c/python'); await h.closeDiskNote(); } },
  lesson,
  'lesson-code': { ...lesson, look: 'code' },
  recall: { async run({ h }) { await h.open('#/review'); await h.closeDiskNote(); } },
  'ask-diya': { look: 'code', async run({ page, h }) { await lesson.run({ page, h }); await askDiya(page, h); await parkMouse(page); await h.settle(); } },
  explore: { async run({ h }) { await h.open('#/explore'); await h.closeDiskNote(); } },
  library: {
    look: 'code',
    before: (env) => env.olderPython(),
    after: (env) => env.s.packs.remove(LATER_LESSON.course),
    async run({ page, h }) { await h.open('#/library'); await h.closeDiskNote(); await page.getByText('Update available').first().waitFor(); await h.settle(); },
  },
};

async function shrinkPng(src, dest, width = 1600) {
  run(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', `scale=${width}:-1:flags=lanczos`, dest]);
  if (has('pngquant')) run('pngquant', ['--force', '--skip-if-larger', '--quality', '70-92', '--speed', '1', '--strip', '--output', dest, dest]);
}

async function screenshots(browser, env) {
  const made = [];
  const raw = join(WORK, 'raw');
  mkdirSync(raw, { recursive: true });
  const pick = opt('--shot')?.split(',');
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (pick && !pick.includes(name)) continue;
    if (shot.before) await shot.before(env);
    for (const theme of ['light', 'dark']) {
      const p = await newPage(browser, env, { theme, look: shot.look, viewport: VIEW, scale: 2 });
      try {
        await shot.run(p);
        const file = join(raw, `${name}-${theme}.png`);
        await p.page.screenshot({ path: file });
        const dest = join(OUT, `${name}-${theme}.png`);
        await shrinkPng(file, dest);
        made.push(dest);
        log(`${name}-${theme}.png  ${Math.round(statSync(dest).size / 1024)} KB${p.problems.length ? `  (${p.problems.join('; ')})` : ''}`);
      } finally { await p.context.close(); }
    }
    if (shot.after) await shot.after(env);
  }
  return made;
}

// ── 7. The tour (demo.gif, demo.mp4) ────────────────────────────────────────────────────────────────────────────

const TOUR_VIEW = { width: 1280, height: 800 };

async function tour(page, h) {
  const at = [];
  const beat = (what) => at.push({ what, t: Date.now() });
  await h.open('#/');
  await h.closeDiskNote();
  await page.evaluate(() => window.tourCursor?.move(560, 640, 0));
  await sleep(300);
  // ---- the take starts here ----
  const start = Date.now();
  beat('Home: the house of the course');
  await sleep(1300);
  await h.click(page.getByRole('link', { name: 'Look into the room' }), { after: 200 });
  await page.getByTestId('room').waitFor();
  await h.settle(150);
  beat('The room of the unit');
  await sleep(1000);
  await h.click(page.locator('.lk-row[aria-current]').first(), { after: 200 });
  await page.locator('.d-page[data-ready]').waitFor();
  await h.settle(500);
  beat('A lesson');
  await sleep(1100);
  await h.open(loopPage);
  await page.evaluate(() => window.tourCursor?.move(700, 420, 0));
  beat('Write the loop yourself');
  await sleep(600);
  await writeLoop(page, { typing: true });
  await sleep(300);
  await runLoop(page, (at) => h.click(at));
  beat('Run: what it printed, and the check');
  await sleep(1800);
  await h.click(page.locator('[data-testid="look-code"]'), { after: 200 });
  await h.settle(150);
  beat('The same screen in the other look');
  await sleep(1600);
  beat('Ask Diya');
  await askDiya(page, h, { typing: true });
  beat('The answer');
  await sleep(2400);
  return { start, end: Date.now(), at: at.map((b) => ({ what: b.what, s: Math.max(0, (b.t - start) / 1000) })) };
}

// Records the tour with the browser's own frame stream (sharp frames, real timing), then encodes the MP4 and the GIF.
async function recordTour(browser, env) {
  const p = await newPage(browser, env, { theme: 'dark', viewport: TOUR_VIEW, scale: 1, cursor: true });
  const frames = [];
  const cdp = await p.context.newCDPSession(p.page);
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp * 1000 });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch { /* closing */ }
  });
  let took;
  try {
    await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: TOUR_VIEW.width, maxHeight: TOUR_VIEW.height });
    took = await tour(p.page, p.h);
    await cdp.send('Page.stopScreencast');
  } catch (e) {
    await p.page.screenshot({ path: join(WORK, 'tour-failed.png') }).catch(() => {});
    throw e;
  } finally { await p.context.close(); }
  if (p.problems.length) log(`tour: ${p.problems.join('; ')}`);

  // The frames between start and end, each shown until the next one (the page only sends a frame when it changes).
  const dir = join(WORK, 'frames');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const kept = frames.filter((f) => f.t <= took.end);
  let first = kept.findLastIndex((f) => f.t <= took.start);
  if (first < 0) first = 0;
  const list = [];
  for (let i = first; i < kept.length; i++) {
    const file = join(dir, `f${String(i).padStart(5, '0')}.png`);
    writeFileSync(file, Buffer.from(kept[i].data, 'base64'));
    const from = Math.max(kept[i].t, took.start), to = i + 1 < kept.length ? kept[i + 1].t : took.end;
    list.push(`file '${file}'\nduration ${Math.max(0.001, (to - from) / 1000).toFixed(4)}`);
  }
  list.push(`file '${join(dir, `f${String(kept.length - 1).padStart(5, '0')}.png`)}'`);
  writeFileSync(join(dir, 'list.txt'), `${list.join('\n')}\n`);

  const mp4 = join(OUT, 'demo.mp4'), gif = join(OUT, 'demo.gif'), palette = join(dir, 'palette.png');
  run(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', '-an', mp4]);
  const vf = 'fps=12,scale=1100:-1:flags=lanczos'; // 12 a second keeps the GIF small
  run(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp4, '-vf', `${vf},palettegen=max_colors=128:stats_mode=diff`, palette]);
  run(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp4, '-i', palette, '-lavfi', `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, gif]);
  log(`demo.mp4  ${Math.round(statSync(mp4).size / 1024)} KB · demo.gif  ${Math.round(statSync(gif).size / 1024)} KB · ${((took.end - took.start) / 1000).toFixed(1)} s`);
  for (const b of took.at) log(`  ${b.s.toFixed(1).padStart(5)} s  ${b.what}`);
  return [mp4, gif];
}

async function main() {
  const env = await setUp();
  if (flag('--serve')) {
    console.log(`\n  ${env.s.url}\n  catalogue ${env.cat.now}\n  Ctrl+C stops.\n`);
    const quit = async () => { await env.s.stop({ graceMs: 0 }); env.cat.server.close(); process.exit(0); };
    process.on('SIGINT', quit); process.on('SIGTERM', quit);
    return;
  }
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    if (ONLY !== 'gif') await screenshots(browser, env);
    if (ONLY !== 'shots') await recordTour(browser, env);
  } finally {
    await browser.close();
    await env.s.stop({ graceMs: 0 });
    await new Promise((r) => env.cat.server.close(r));
    if (!opt('--work') && !flag('--keep')) rmSync(WORK, { recursive: true, force: true });
  }
  log(`done: ${OUT}`);
}

await main();
