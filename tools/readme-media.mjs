#!/usr/bin/env node
// The README's pictures: docs/media/demo.gif and demo.mp4 (a short guided tour, light theme) and a set of screenshots,
// each in light and dark (docs/media/<name>-light.png, <name>-dark.png).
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
//      gets two courses from that catalogue the way Explore → Get does, and seeds believable progress through the
//      app's own progress format (a learner a week into System design, with Python decorators started);
//   4. answers Ask Diya with a scripted reply streamed through a stand-in tutor: no AI provider is ever called;
//   5. drives the app with Playwright for the screenshots and the recorded tour (a drawn cursor shows each click), then
//      encodes the GIF and MP4 with ffmpeg and shrinks the PNGs (pngquant when installed). The lesson screens walk the
//      flow lesson sd-http (guess, Continue, turns); what they click is read from its topic.json (lessonPlan).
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
import { nextTopics } from '../app/core/planner.js';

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
// about the lesson on screen (HTTP: requests, methods and status codes).
export const DOUBT = 'Why is PUT safe to retry but POST is not?';
export const ANSWER = [
  'Because **PUT is idempotent** and POST is not.\n\n',
  '- `PUT /users/42` means *"make user 42 look exactly like this"*. Send it twice and the server ends up in the same state.\n',
  '- `POST /orders` means *"create an order"*. Every copy that arrives creates another one.\n\n',
  'So after a timeout, retrying a PUT is harmless, but retrying a POST can charge someone twice. ',
  'That is why payment APIs ask for an **idempotency key** with each POST.',
]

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

// The budget a learner picks on the course page (app/views/preview.js start): `minutes` a day on the course's days.
function budgetFor(root, id, minutes) {
  const b = readJson(join(root, 'courses', id, 'course.json')).budget;
  return { daily_min: minutes, days: b.days, test_share: b.test_share, weekly_slot: b.weekly_slot, review_min: Math.max(15, Math.round(0.25 * minutes)) };
}

// A learner who started `id` from its course page (the same events Start course writes), then studied with the app's
// own planner and evidence rules, getting most answers right (every `miss`-th one wrong, so the recall cards have
// something to bring back). Walks until the next lesson would be `until`, starting as many days back as it takes to
// get there on the last study day up to `endsAgo` days before today.
function walk(root, id, { until, minutes, dev, miss = 7, endsAgo = 1 }) {
  const budget = budgetFor(root, id, minutes);
  const c = loadCourse(root, id, budget);
  const diffsDir = join(root, 'courses', id, 'diffs');
  const diffs = existsSync(diffsDir) ? readdirSync(diffsDir).filter((f) => f.endsWith('.json')).map((f) => readJson(join(diffsDir, f)).id).filter(Boolean) : [];
  const today = dayIndex(Date.now());
  for (let back = endsAgo + 1; back < 60; back++) {
    let n = 0;
    const learner = { answer: () => ({ correct: (n++ % miss) !== miss - 1, confidence: n % 3 ? 'sure' : 'think' }) };
    const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner, dev });
    w.setDay(today - back);
    for (const diff of diffs) w.emit('plan.diff', { diff, status: 'rejected' });
    w.emit('adopt', { course: id, depth: c.course.goal.depth, budget, sittings: 1, route_version: c.course.committed_route.version, diffs: [] });
    let reached = null;
    for (let d = today - back; d <= today - endsAgo; d++) {
      w.studyDay(d);
      if (nextTopics(c.model, w.E)[0] === until) { reached = d; break; }
    }
    if (reached != null && reached >= today - endsAgo - 2) return { events: w.log, budget, last: reached }; // weekends are not study days
  }
  throw new Error(`could not walk ${id} to ${until}`);
}

function demoProgress(root) {
  const sd = walk(root, 'system-design', { until: 'sd-http', minutes: 30, dev: 'demo' });
  const pd = walk(root, 'python-decorators', { until: 'pd-what-is-a-decorator', minutes: 30, dev: 'demo-py', miss: 5, endsAgo: 3 });
  const events = [...sd.events, ...pd.events].sort((a, b) => a.ts - b.ts);
  // Run on a Monday, the learner's last study day is Friday and the weekend would show a broken streak: the app's own
  // clock (the demo clock) is set back so that the last study day is yesterday.
  const clock = Math.min(0, sd.last + 1 - dayIndex(Date.now()));
  return {
    format: 'adhy.progress/1', device: 'demo', seq: events.length, created: events[0].ts, updated: events.at(-1).ts, events, cards: {}, notes: {}, drafts: {},
    settings: { theme: 'system', plain: false, clock_offset_days: clock, worker: 'off', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course: 'system-design', budgets: { 'system-design': sd.budget, 'python-decorators': pd.budget } },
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
  for (const id of ['system-design', 'python-decorators']) s.packs.apply((await s.packs.get(id, cat.now)).id);
  const progress = demoProgress(library);
  progress.settings.catalog_url = cat.now;
  s.me.migrate({ device: 'demo', progress });
  // Every screen starts from this same progress (a screen that answers something must not change the next one).
  const reset = () => s.me.replace({ device: 'demo', progress, reason: 'restore' });
  // For the Library: Python decorators as it was got from the earlier catalogue, so the current one offers an update.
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
      await page.locator('.topbar .brand').waitFor();
      await h.settle();
    },
    async settle(ms = 400) {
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

async function newPage(browser, env, { theme, viewport, scale = 1, cursor = false }) {
  await env.reset();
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

const LESSON = '#/c/system-design/t/sd-http';
// What the screens click in the flow lesson, read from the lesson itself (atlas/topics/sd-http/topic.json), so a
// rewritten lesson changes the clicks rather than breaking them: the guess's right option, the first chips turn (its
// step and its right options), the first sort turn and the step that explains idempotency.
let PLAN = null;
function lessonPlan(courses) {
  const t = readJson(join(courses, 'atlas', 'topics', 'sd-http', 'topic.json'));
  if (!Array.isArray(t.flow)) throw new Error('sd-http is not a flow lesson');
  const opts = (turn) => turn.spec.options;
  const guess = opts(t.hook.guess).find((o) => o.correct === true).id;
  const at = (pred) => { const i = t.flow.findIndex(pred); if (i < 0) throw new Error('sd-http: a step the media needs is missing'); return i + 1; };
  const chipsStep = at((s) => s.turn?.form === 'pick' && s.turn.spec.layout === 'chips' && s.turn.spec.multi);
  const chips = t.flow[chipsStep - 1].turn;
  const right = opts(chips).filter((o) => o.correct === true).map((o) => o.id);
  const sortStep = at((s) => s.turn?.form === 'sort');
  const sort = t.flow[sortStep - 1].turn;
  const idem = t.flow.findIndex((s) => /idempotent/i.test(`${s.title} ${s.md || ''}`) && !s.turn) + 1 || sortStep;
  return {
    guess, chipsStep, chipsTurn: chips.id, right,
    // the sort as one wrong try: every item in its group (by the group's label), except the first item that belongs in
    // the second group, placed in the first
    sortStep, sortTurn: sort.id,
    sortTry: (() => {
      const label = (id) => sort.spec.buckets.find((b) => b.id === id).label;
      const miss = sort.spec.items.find((x) => x.bucket === sort.spec.buckets[1].id).id;
      return sort.spec.items.map((x) => (x.id === miss ? sort.spec.buckets[0].label : label(x.bucket)));
    })(),
    idemStep: idem,
  };
}

// Through the flow lesson the quick way (screenshots): the guess locked in, then Continue up to step `upTo`.
async function lessonTo(page, h, upTo) {
  await h.open(LESSON); await h.closeDiskNote();
  const guess = page.getByTestId('flow-guess');
  await guess.locator(`[data-option="${PLAN.guess}"]`).click();
  await page.getByTestId('guess-lock').click();
  await page.getByTestId('flow-answer').waitFor();
  for (let k = 1; k <= upTo; k++) {
    await page.getByTestId('flow-continue').click();
    await page.locator(`[data-testid="flow-step"][data-step="${k}"]`).waitFor();
  }
  await h.settle();
}
const chipsTurn = (page) => page.locator(`[data-testid="turn"][data-turn="${PLAN.chipsTurn}"]`);
async function pickChips(turn, ids) { for (const id of ids) await turn.locator(`[data-option="${id}"]`).click(); }
// The practice item whose wording is on screen (the recall screen), from the courses the screens use.
let COURSES = null;
const plainMd = (md) => String(md).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
function recallItem(text) {
  const topics = join(COURSES, 'atlas', 'topics');
  for (const t of readdirSync(topics)) {
    for (const x of maybeJson(join(topics, t, 'items.json'), [])) if (x.prompt_md && text.includes(plainMd(x.prompt_md))) return x;
  }
  return null;
}
// No hover left on whatever was clicked last.
const parkMouse = (page) => page.mouse.move(2, 790);

const TRY_IT = '#/c/python-decorators/a/python-decorators-tryit-pd-decoration-time';
// Half of the fix: the registration moved to decoration time, the call counter not added yet, so the checks show
// both a pass and a helpful fail.
const HALF_FIXED = 'registry = []\n\n\ndef tracked(func):\n    """Record func\'s name in registry once, when it is decorated,\n    and count every call in wrapper.calls."""\n    registry.append(func.__name__)\n\n    def wrapper(*args, **kwargs):\n        return func(*args, **kwargs)\n    wrapper.calls = 0\n    return wrapper\n';

async function askDiya(page, h, { typing = false } = {}) {
  const ask = page.getByTestId('stepbar').getByRole('button', { name: 'Ask Diya' });
  await (typing ? h.click(ask) : ask.click());
  const panel = page.locator('aside.tutor');
  await panel.getByTestId('tutor-chip').filter({ hasText: 'live' }).waitFor();
  const box = panel.locator('.composer textarea');
  if (typing) { await h.hover(box, { glide: 450, after: 100 }); await box.focus(); await h.type(box, DOUBT); await sleep(300); } else await box.fill(DOUBT);
  await box.press('Enter');
  await panel.getByTestId('live-tag').first().waitFor({ timeout: 20000 });
  return panel;
}

// name → how to get the screen ready. Each runs in a fresh page at 1280×800.
const SHOTS = {
  // Home in a taller window: its last row (courses to get) is half the point.
  home: { what: 'Home: the course in progress, your other course, and courses to get', viewport: { width: 1280, height: 1280 }, async run({ h }) { await h.open('#/'); await h.closeDiskNote(); } },
  explore: { what: 'Explore courses: the catalogue, with Get on the courses not on this computer yet', viewport: { width: 1280, height: 896 }, async run({ h }) { await h.open('#/explore'); await h.closeDiskNote(); } },
  'course-map': {
    what: 'The course map: what is done, what is due for recall, and where you are',
    async run({ page, h }) {
      await h.open('#/c/system-design'); await h.closeDiskNote();
      // "Up next" at the top, then the map's controls, the first level and its unit (the next unit starts below).
      await h.scrollTo(page.locator('.cmap-bar'), { offset: 196 });
      await h.settle();
    },
  },
  lesson: {
    what: 'A flow lesson part-way: the progress rail, the question, the guess locked in beside the answer, and the first step',
    viewport: { width: 1280, height: 1300 },
    async run({ page, h }) {
      await lessonTo(page, h, 1);
      await parkMouse(page);
      await page.evaluate(() => document.activeElement?.blur());
      // the first step's end just above the step bar
      await h.scrollBottomTo(page.locator('[data-testid="flow-step"][data-step="1"]'), 1300 - 96);
      await h.settle();
    },
  },
  'lesson-turn': {
    what: 'A turn inside a lesson: sort the requests, and a wrong group gets its reason',
    viewport: { width: 1280, height: 1000 },
    async run({ page, h }) {
      await lessonTo(page, h, PLAN.sortStep);
      const turn = page.locator(`[data-testid="turn"][data-turn="${PLAN.sortTurn}"]`);
      const rows = turn.locator('.fl-sort > li');
      for (let i = 0; i < PLAN.sortTry.length; i++) await rows.nth(i).getByRole('radio', { name: PLAN.sortTry[i], exact: true }).click();
      await turn.getByTestId('turn-check').click();
      await turn.locator('.fl-fb.wrong').waitFor();
      await parkMouse(page);
      await page.evaluate(() => document.activeElement?.blur());
      await h.settle();
      await h.scrollTo(page.locator(`[data-testid="flow-step"][data-step="${PLAN.sortStep}"]`), { offset: 96 });
      await h.settle();
    },
  },
  recall: {
    what: 'Spaced recall: a question from an earlier lesson comes back, with the reason for each answer',
    async run({ page, h }) {
      await h.open('#/review'); await h.closeDiskNote();
      // Which question comes back first depends on the day and the courses: it is looked up in the course files by its
      // wording and answered right (a choice question; or the private-ranges match, by its selects).
      const shown = (await page.locator('.app-body').innerText()).replace(/\s+/g, ' ');
      const item = recallItem(shown);
      if (item?.kind === 'single' || item?.kind === 'multi') {
        for (const o of item.options.filter((x) => x.correct === true)) {
          await page.locator('.app-body .opt').filter({ hasText: plainMd(o.md) }).first().click();
        }
      } else {
        const want = ['10.0.0.0 – 10.255.255.255', '172.16.0.0 – 172.31.255.255', '192.168.0.0 – 192.168.255.255'];
        const sels = page.locator('.app-body select');
        for (let k = 0; k < want.length; k++) await sels.nth(k).selectOption({ label: want[k] });
      }
      await parkMouse(page);
      await page.getByRole('button', { name: 'Check', exact: true }).click();
      await parkMouse(page);
      await page.getByText('Correct', { exact: true }).waitFor();
      // The "+5 XP" note comes a moment later and leaves by itself.
      await page.getByTestId('xp-toast').waitFor({ timeout: 4000 }).catch(() => {});
      await page.getByTestId('xp-toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
      await h.settle();
    },
  },
  'ask-diya': {
    what: 'Ask Diya: a doubt answered inside the lesson, about what is on screen',
    async run({ page, h }) {
      // at the step on idempotent methods, which the doubt is about (the turn before it answered)
      await lessonTo(page, h, PLAN.chipsStep);
      const turn = chipsTurn(page);
      await pickChips(turn, PLAN.right);
      await turn.getByTestId('turn-check').click();
      for (let k = PLAN.chipsStep + 1; k <= PLAN.idemStep; k++) {
        await page.getByTestId('flow-continue').click();
        await page.locator(`[data-testid="flow-step"][data-step="${k}"]`).waitFor();
      }
      await h.settle();
      await h.scrollTo(page.locator(`[data-testid="flow-step"][data-step="${PLAN.idemStep}"]`), { offset: 96 });
      const panel = await askDiya(page, h);
      await parkMouse(page);
      // The doubt and the whole answer, from the top of the thread (it scrolls to its end by itself).
      const fits = await panel.locator('.thread').evaluate((box) => {
        box.scrollTop = 0;
        const answer = box.querySelector('.msg.ai:not(.thinking)');
        return !!answer && answer.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom;
      });
      if (!fits) log('ask-diya: the answer is taller than the thread; shorten ANSWER');
      await h.settle();
    },
  },
  python: {
    what: 'A hands-on task: real Python runs in the app, and each check says what went wrong',
    async run({ page, h }) {
      await h.open(TRY_IT); await h.closeDiskNote();
      await page.locator('.CodeMirror').waitFor();
      await page.evaluate((code) => document.querySelector('.CodeMirror').CodeMirror.setValue(code), HALF_FIXED);
      await page.getByRole('button', { name: 'Run visible checks' }).click();
      await page.getByText(/3 of 4 pass/).waitFor({ timeout: 90000 });
      // The checks take room from the editor: scroll it to the function, so both halves of the change show.
      await page.evaluate(() => {
        const cm = document.querySelector('.CodeMirror').CodeMirror;
        const y = cm.heightAtLine(3, 'local') - 6;
        for (let el = cm.getScrollerElement(); el && el !== document.body; el = el.parentElement) {
          if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { el.scrollTop = y; break; }
        }
      });
      await h.settle();
    },
  },
  library: {
    what: 'Library: courses on this computer, with an update waiting and what it adds',
    async before(env) { env.s.packs.remove(LATER_LESSON.course); await env.olderPython(); },
    async after(env) { env.s.packs.apply((await env.s.packs.get(LATER_LESSON.course, env.cat.now)).id); },
    async run({ page, h }) {
      await h.open('#/library'); await h.closeDiskNote();
      await page.getByText('Update available').first().waitFor();
      await h.settle();
    },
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
      const p = await newPage(browser, env, { theme, viewport: shot.viewport || { width: 1280, height: 800 }, scale: 2 });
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

const TOUR_VIEW = { width: 1200, height: 750 };

async function tour(page, h) {
  const at = [];
  const beat = (what) => at.push({ what, t: Date.now() });
  await h.open('#/');
  await h.closeDiskNote();
  await page.evaluate(() => window.tourCursor?.move(860, 470, 0));
  await sleep(300);
  // ---- the take starts here ----
  const start = Date.now();
  beat('Home');
  await sleep(650);
  await h.click(page.getByRole('link', { name: 'See all' }).first(), { after: 200 });
  await h.settle(150);
  beat('Explore courses');
  await sleep(650);
  await h.click(page.locator('[data-testid="cat-card"][data-course="system-design"] [data-testid="cat-continue"]'), { after: 200 });
  await h.settle(150);
  beat('Course map');
  await sleep(300);
  await h.scrollTo(page.locator('.cmap-bar'), { offset: 70, ms: 550 });
  await sleep(250);
  await h.click(page.getByTestId('course-map').getByText('HTTP: requests, methods and status codes').first(), { after: 200 });
  beat('Lesson details');
  await sleep(800);
  await h.click(page.getByTestId('drawer-open'), { after: 200 });
  await h.settle(150);
  beat('Lesson: guess first');
  await sleep(450);
  await h.click(page.getByTestId('flow-guess').locator(`[data-option="${PLAN.guess}"]`), { glide: 420, after: 100 });
  await h.click(page.getByTestId('guess-lock'), { glide: 380, after: 200 });
  beat('Your guess beside the answer');
  await h.scrollBottomTo(page.getByTestId('flow-continue'), TOUR_VIEW.height - 90, { ms: 450 });
  await sleep(800);
  beat('Steps, one at a time');
  // The step bar covers the window's last 70 px: what is clicked next is scrolled up above it first, as a learner would.
  const above = async (loc) => {
    const b = await loc.boundingBox();
    if (b.y + b.height > TOUR_VIEW.height - 96) await h.scrollBottomTo(loc, TOUR_VIEW.height - 100, { ms: 380 });
  };
  const cont = page.getByTestId('flow-continue');
  for (let k = 1; k <= PLAN.chipsStep; k++) {
    await above(cont);
    await h.click(cont, { glide: k === 1 ? 380 : 260, after: k === PLAN.chipsStep ? 450 : 520 });
  }
  // One right try here (the lesson-turn screenshot shows a wrong one with its reason): the tour stays short.
  beat('Your turn');
  const turn = chipsTurn(page);
  await above(turn);
  for (const id of PLAN.right) await h.click(turn.locator(`[data-option="${id}"]`), { glide: 220, after: 40 });
  await h.click(turn.getByTestId('turn-check'), { glide: 320, after: 80 });
  await h.scrollBottomTo(cont, TOUR_VIEW.height - 90, { ms: 450 });
  beat('Feedback: right, and why');
  await sleep(1300);
  beat('Ask Diya');
  await askDiya(page, h, { typing: true });
  beat('Answer streamed in');
  await sleep(1700);
  return { start, end: Date.now(), at: at.map((b) => ({ what: b.what, s: Math.max(0, (b.t - start) / 1000) })) };
}

// Records the tour with the browser's own frame stream (sharp frames, real timing), then encodes the MP4 and the GIF.
async function recordTour(browser, env) {
  const p = await newPage(browser, env, { theme: 'light', viewport: TOUR_VIEW, scale: 1, cursor: true });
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
  const vf = 'fps=12,scale=1200:-1:flags=lanczos'; // 12 a second keeps the GIF near 5.5 MB
  run(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp4, '-vf', `${vf},palettegen=max_colors=128:stats_mode=diff`, palette]);
  run(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp4, '-i', palette, '-lavfi', `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, gif]);
  log(`demo.mp4  ${Math.round(statSync(mp4).size / 1024)} KB · demo.gif  ${Math.round(statSync(gif).size / 1024)} KB · ${((took.end - took.start) / 1000).toFixed(1)} s`);
  for (const b of took.at) log(`  ${b.s.toFixed(1).padStart(5)} s  ${b.what}`);
  return [mp4, gif];
}

async function main() {
  const env = await setUp();
  PLAN = lessonPlan(env.courses);
  COURSES = env.courses;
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
