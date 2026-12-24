// The course catalogue end to end in a browser, over a real bridge with an empty library (the app ships no courses)
// and a catalogue built by `adhy publish` from a copy of the fixture courses, served by a local server
// (bridge/catalog.mjs, bridge/packs.mjs, app/catalogue.js, app/views/pages/catalogue.js, app/views/pages/library.js):
//   - Home → Explore courses: cards with lessons, hours and size, Get → progress → Start → the course preview;
//     no "import" anywhere in the main flows (Home, Explore, Library, the course path and Course tools, the welcome);
//   - an update published without a course.json bump: the dot on You, the line on Home, "Update available" with
//     what's new, the update preview ("your progress is kept"), Update; then Update all;
//   - Remove asks first and the course can be got again;
//   - Settings → Advanced → Install from a file: the preview first, then Install;
//   - offline with nothing cached: a plain line with Try again; the first-run welcome with no courses leads to
//     Explore courses.
// No provider is called and nothing reaches the network.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { browserEnv } from '../tmp-browser.js';
import { chromium } from 'playwright';
import { ROOT, CONTENT, isolateDesk, assertNoErrors, assertNoJargon, assertLayout, learnerText, routeDone, WAIT_MS, THEMES } from './harness.js';
import { drawnInBothLooks } from './pages-guard.js';
import { staticServer } from '../../bridge/start.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createPacks } from '../../bridge/packs.mjs';
import { createCatalogReader } from '../../bridge/catalog.mjs';
import { collectCourse, packBytes } from '../../bridge/pack.mjs';
import { ensureRoot } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';
import { tmp } from '../tmp.js';

const TOKEN = 'smoke-catalog-token-0123456789';
const PD = 'python-decorators';
const EMB = 'embeddings-semantic-search';
const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };
const NO_IMPORT = /\bimport(s|ed|ing)?\b/i;

// A course repository checkout with copies of the fixture courses, and a site built from it.
function checkout(ids) {
  const root = tmp('adhy-smoke-courses-');
  const ix = rj(join(CONTENT, 'courses', 'index.json'));
  const pick = (k, id) => (Array.isArray(ix[k]) ? ix[k].includes(id) : ix[k]?.[id]);
  const index = { courses: ids, sections: {}, practice: [], forecast: [], migrated: [], findings: {}, probe_pools: {} };
  for (const id of ids) {
    cpSync(join(CONTENT, 'courses', id), join(root, 'courses', id), { recursive: true });
    for (const t of Object.keys(rj(join(CONTENT, 'courses', id, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
    for (const k of ['sections', 'findings', 'probe_pools']) if (pick(k, id)) index[k][id] = ix[k][id];
    for (const k of ['practice', 'forecast', 'migrated']) if (pick(k, id)) index[k].push(id);
  }
  wj(join(root, 'courses', 'index.json'), index);
  cpSync(join(CONTENT, 'sheets'), join(root, 'sheets'), { recursive: true });
  wj(join(root, 'published.json'), { title: 'Adhyayan courses', courses: ids.map((id) => ({ id, tags: id === PD ? ['python'] : ['search'] })), lists: ['blind-75'] });
  return root;
}
function build(root, previous = null) {
  const out = join(tmp('adhy-smoke-site-'), 'site');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'publish.mjs'), '--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z', ...(previous ? ['--previous', join(previous, 'catalog.json')] : [])], { stdio: 'pipe' });
  return out;
}
function improve(root, id) {
  const placed = Object.keys(rj(join(root, 'courses', id, 'course.json')).placements);
  const t = placed.find((x) => rj(join(root, 'atlas', 'topics', x, 'topic.json')).status !== 'stub');
  const p = join(root, 'atlas', 'topics', t, 'topic.json');
  wj(p, { ...rj(p), title: `${rj(p).title}, revised` });
}

async function setup({ catalog = true } = {}) {
  const home = tmp('adhy-smoke-home-');
  const content = join(home, 'library');
  ensureRoot(content, ROOT);
  const repo = checkout([PD, EMB]);
  const site = build(repo);
  // The catalogue server. The course files are answered after a moment, so the progress shows.
  const served = {};
  const serve = (dir) => {
    const walk = (pre = '') => readdirSync(join(dir, pre), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${pre}${d.name}/`) : [`${pre}${d.name}`]));
    for (const k of Object.keys(served)) delete served[k];
    for (const f of walk()) served[`/${f}`] = { type: f.endsWith('.json') ? 'application/json' : 'application/octet-stream', body: readFileSync(join(dir, f)) };
  };
  if (catalog) serve(site);
  const remote = createServer((req, res) => {
    const r = served[req.url];
    if (!r) { res.writeHead(404); return res.end(); }
    setTimeout(() => { res.writeHead(200, { 'content-type': r.type }); res.end(r.body); }, req.url.endsWith('.adhy') ? 700 : 0);
  });
  const remoteUrl = `http://127.0.0.1:${await listen(remote, 0)}`;
  const reader = createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, defaultUrl: `${remoteUrl}/catalog.json` });
  const packs = createPacks({ root: content, code: ROOT, home, allowLocalHttp: true, catalog: reader });
  const app = staticServer({ root: ROOT, content, bridgeInfo: () => null });
  const base = `http://127.0.0.1:${await listen(app, 0)}`;
  const providers = { claude: { detect: async () => ({ connected: false, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const bridge = createBridge({ providers, token: TOKEN, origins: [base], healthTtl: 0, packs, builds: { status: () => ({ state: 'idle' }) } });
  const bridgeUrl = `http://127.0.0.1:${await listen(bridge, 0)}`;
  const browser = await chromium.launch({ env: browserEnv() });
  const close = async () => {
    await browser.close();
    for (const s of [app, bridge, remote]) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  };
  return { home, content, repo, site, serve, base, bridgeUrl, browser, close };
}

async function open(env, theme, hash, { desktop = false } = {}) {
  const context = await env.browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: env.bridgeUrl, token: TOKEN } }));
  // A fresh library has no generation queue yet: the app reads that as "nothing queued".
  await context.route('**/desk/queue.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
  if (desktop) await context.addInitScript(() => { window.adhyDesktop = { desktop: true, platform: 'darwin', openFolder: async () => true, info: async () => ({ firstRun: true, me: '/Users/you/Adhyayan/me' }), welcomed: async () => true }; });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  // A course's optional files (its run report, findings) are not in every course: those 404s are expected here.
  page.on('response', (r) => { if (r.status() === 404 && !/\/courses\/[^/]+\/(runs|findings|diffs)\//.test(new URL(r.url()).pathname)) errors.push(`404 ${new URL(r.url()).pathname}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409|422)/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${env.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  return { page, errors, close: () => context.close() };
}
const card = (page, id) => page.locator(`[data-testid="cat-card"][data-course="${id}"]`);
const row = (page, id) => page.locator(`[data-testid="installed-course"][data-course="${id}"]`);
const noImport = async (page, where) => assert.doesNotMatch(await learnerText(page), NO_IMPORT, `${where}: no "import" on a main screen`);

for (const theme of THEMES) {
  describe(`Course catalogue (${theme})`, () => {
    let env;
    before(async () => { env = await setup(); });
    after(async () => { await env?.close(); });

    test('first run: Explore courses on Home, Get → progress → Start; no "import" on Home, Explore, Library, the path or Course tools', async () => {
      const s = await open(env, theme, '#/');
      const { page } = s;
      try {
        await page.getByTestId('home-first').waitFor();
        await page.getByTestId('explore-courses').waitFor();
        await card(page, PD).waitFor();
        assert.equal(await page.getByTestId('cat-card').count(), 2);
        assert.match(await card(page, PD).getByTestId('cat-meta').innerText(), /^4 lessons · about \d+ h of lessons · \d+ KB$/);
        assert.match(await card(page, EMB).getByTestId('cat-meta').innerText(), /^17 lessons · about \d+ h of lessons · \d+ KB$/);
        assert.equal(await card(page, PD).getByTestId('cat-get').innerText(), 'Get');
        await noImport(page, 'Home');
        await assertNoJargon(page, 'Home with the catalogue');
        await assertLayout(page, 'Home with the catalogue');
        // Get: progress while it downloads and installs, then Start.
        await card(page, PD).getByTestId('cat-get').click();
        await card(page, PD).getByTestId('get-progress').waitFor();
        await card(page, PD).getByTestId('cat-start').waitFor();
        assert.ok(existsSync(join(env.content, 'courses', PD, 'course.json')), 'installed in the library');
        assert.equal(await card(page, EMB).getByTestId('cat-get').count(), 1, 'the other course is still to get');
        await card(page, PD).getByTestId('cat-start').click();
        await page.getByTestId('preview').waitFor();
        assert.equal(await page.getByTestId('preview').getAttribute('data-course'), PD);
        await noImport(page, 'course preview');
        await page.getByTestId('start-course').click();
        await page.waitForURL((u) => !u.hash.startsWith('#/preview'));
        // Explore (from the You menu): the course just started shows Continue, the other Get.
        await page.getByTestId('you-btn').click();
        await page.getByTestId('you-menu-explore').click();
        await routeDone(page);
        await page.getByTestId('explore-page').waitFor();
        await card(page, PD).getByTestId('cat-continue').waitFor();
        await card(page, EMB).getByTestId('cat-get').waitFor();
        await page.getByTestId('catalog-lists').waitFor();
        await drawnInBothLooks(page, `Explore, ${theme}`);
        await noImport(page, 'Explore courses');
        await assertNoJargon(page, 'Explore courses');
        await page.goto(`${env.base}/index.html#/library`);
        await row(page, PD).getByTestId('course-status').and(page.locator('[data-state="current"]')).waitFor();
        assert.match(await row(page, PD).getByTestId('installed-meta').innerText(), /Version 1 · .* · 4 of 25 lessons written · updated .* · from the course catalogue/);
        await card(page, EMB).getByTestId('cat-get').waitFor();
        await drawnInBothLooks(page, `Library, ${theme}`, { leads: false });
        await noImport(page, 'Library');
        await assertNoJargon(page, 'Library');
        await assertLayout(page, 'Library');
        // The course path and its Course tools: no Export, no import.
        await page.goto(`${env.base}/index.html#/c/${PD}`);
        await page.getByTestId('course-tools').click();
        await page.locator('.tools-pop').waitFor();
        assert.equal(await page.getByTestId('tools-export').count(), 0, 'exporting is for authors (adhy pack export)');
        assert.doesNotMatch(await page.locator('.tools-pop').innerText(), /export|import/i);
        await noImport(page, 'course path');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('an update without a course.json bump: the dot, the line on Home, Update available with what’s new, the preview keeps progress, Update; then Update all', async () => {
      // The author improves a lesson of each course; CI publishes against the live catalogue.
      const s = await open(env, theme, '#/library');
      const { page } = s;
      try {
        if (!existsSync(join(env.content, 'courses', EMB))) { await card(page, EMB).getByTestId('cat-get').click(); await row(page, EMB).waitFor(); }
        improve(env.repo, PD);
        const site2 = build(env.repo, env.site);
        env.serve(site2);
        assert.equal(rj(join(site2, 'catalog.json')).courses.find((c) => c.id === PD).version, 2);
        await page.getByTestId('check-updates').click();
        const status = row(page, PD).getByTestId('course-status');
        await status.and(page.locator('[data-state="update"]')).waitFor();
        assert.equal(await row(page, PD).getByTestId('whats-new').innerText(), '1 improved');
        assert.equal(await row(page, EMB).getByTestId('course-status').getAttribute('data-state'), 'current');
        await page.getByTestId('updates-dot').waitFor();
        await page.getByTestId('you-btn').click();
        assert.match(await page.getByTestId('you-menu-library').innerText(), /1 course update waiting/);
        await page.keyboard.press('Escape');
        await page.goto(`${env.base}/index.html#/`);
        await page.getByTestId('home-updates').filter({ hasText: '1 course update' }).waitFor();
        await noImport(page, 'Home with an update');
        await page.getByTestId('home-updates').locator('a').click();
        await routeDone(page);
        // Update: the preview first, with what changes and that progress is kept.
        await row(page, PD).getByTestId('update-course').click();
        const preview = page.getByTestId('course-preview');
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-action'), 'update');
        assert.match(await preview.innerText(), /Version 2 \(you have version 1\)/);
        assert.equal(await page.getByTestId('preview-whats-new').innerText(), 'What’s new: 1 improved');
        assert.equal(await page.getByTestId('diff-counts').innerText(), '0 added, 1 changed, 0 removed');
        assert.match(await page.getByTestId('progress-kept').innerText(), /Your progress is kept/);
        await drawnInBothLooks(page, `Library with an update asked about, ${theme}`);
        await noImport(page, 'update preview');
        await assertNoJargon(page, 'update preview');
        await page.getByTestId('confirm-update').click();
        await page.getByTestId('library-note').filter({ hasText: 'is up to date. Your progress is kept.' }).waitFor();
        await status.and(page.locator('[data-state="current"]')).waitFor();
        await page.getByTestId('updates-dot').waitFor({ state: 'detached' });
        assert.equal(rj(join(env.content, '.courses.json')).courses[PD].revision, 2);
        assert.match(rj(join(env.content, 'courses', PD, 'course.json')).title, /Python/);
        // Update all: both courses changed again.
        improve(env.repo, PD);
        improve(env.repo, EMB);
        env.serve(build(env.repo, site2));
        await page.getByTestId('check-updates').click();
        await page.getByTestId('update-all').waitFor();
        await page.getByTestId('update-all').click();
        assert.equal(await page.getByTestId('update-all-list').locator('li').count(), 2);
        await page.getByTestId('confirm-update-all').click();
        await page.getByTestId('library-note').filter({ hasText: '2 courses updated. Your progress is kept.' }).waitFor();
        assert.deepEqual([PD, EMB].map((id) => rj(join(env.content, '.courses.json')).courses[id].revision), [3, 2]);
        assert.equal(await page.getByTestId('update-all').count(), 0);
        // Remove asks first; the course can be got again.
        await row(page, EMB).getByTestId('remove-course').click();
        await page.getByTestId('confirm-remove').click();
        await row(page, EMB).waitFor({ state: 'detached' });
        await card(page, EMB).getByTestId('cat-get').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Settings → Advanced: the catalogue address and Install from a file (preview first, then Install)', async () => {
      const s = await open(env, theme, '#/you/settings');
      const { page } = s;
      try {
        const adv = page.getByTestId('advanced');
        await adv.waitFor();
        assert.equal(await adv.getAttribute('open'), null, 'folded away');
        await adv.locator('summary').click();
        assert.match(await page.getByTestId('catalog-source-input').getAttribute('placeholder'), /^http:\/\/127\.0\.0\.1:\d+\/catalog\.json$/, 'the address in use is shown');
        await page.getByTestId('catalog-source-input').fill('http://example.com/catalog.json');
        await page.getByTestId('catalog-source-save').click();
        await page.getByTestId('catalog-source-msg').filter({ hasText: 'https://' }).waitFor();
        await page.getByTestId('catalog-source-input').fill('');
        await assertNoJargon(page, 'Settings → Advanced');
        const file = packBytes(collectCourse(CONTENT, 'aws-certified-cloud-practitioner-clf2'));
        await page.getByTestId('install-file-input').setInputFiles({ name: 'aws.adhy', mimeType: 'application/x-adhyayan-course', buffer: file });
        await page.waitForURL(/#\/library\/open\/imp-[a-f0-9]{16}$/);
        const preview = page.getByTestId('course-preview');
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-action'), 'install');
        assert.equal(await row(page, 'aws-certified-cloud-practitioner-clf2').count(), 0, 'not installed before confirming');
        await page.getByTestId('confirm-install').click();
        await page.getByTestId('library-note').filter({ hasText: 'is installed' }).waitFor();
        await row(page, 'aws-certified-cloud-practitioner-clf2').getByTestId('course-status').and(page.locator('[data-state="none"]')).waitFor();
        assert.match(await row(page, 'aws-certified-cloud-practitioner-clf2').getByTestId('installed-meta').innerText(), /from a file/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });

  describe(`Course catalogue offline, first run (${theme})`, () => {
    let env;
    before(async () => { env = await setup({ catalog: false }); });
    after(async () => { await env?.close(); });

    test('no courses and no catalogue: the welcome leads to Explore courses, which says plainly to try again; Try again works once it is back', async () => {
      const s = await open(env, theme, '#/', { desktop: true });
      const { page } = s;
      try {
        const welcome = page.getByTestId('desktop-welcome');
        await welcome.waitFor();
        assert.doesNotMatch(await welcome.innerText(), NO_IMPORT);
        await page.getByTestId('welcome-explore-line').waitFor();
        await page.getByTestId('welcome-explore').click();
        await page.waitForURL(/#\/explore$/);
        await page.getByTestId('explore-page').waitFor();
        const off = page.getByTestId('catalog-offline');
        await off.waitFor();
        assert.match(await off.innerText(), /Couldn’t reach the course catalogue\. Check your internet connection, then try again\./);
        await drawnInBothLooks(page, `Explore offline, ${theme}`, { leads: false });
        await noImport(page, 'Explore offline');
        await assertNoJargon(page, 'Explore offline');
        env.serve(env.site);
        await page.getByTestId('catalog-retry').click();
        await card(page, PD).getByTestId('cat-get').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
