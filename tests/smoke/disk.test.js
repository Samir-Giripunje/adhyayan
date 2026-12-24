// Progress saved on this computer (app/disk.js → bridge/me.mjs), end to end in the browser: the first visit uploads the
// browser's progress and says so; a fresh browser with empty storage gets it back from the files; two browsers that
// change settings at once both keep their change; Settings shows the folder and opens it. A real bridge over a temp
// ADHY_HOME, with a fake folder opener; no provider is called.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { useApp, isolateDesk, assertNoErrors, assertNoJargon, assertLayout, WAIT_MS, THEMES } from './harness.js';
import { walkedProgress, EMB } from './state.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createMe } from '../../bridge/me.mjs';
import { tmp } from '../tmp.js';

const app = useApp();
const TOKEN = 'smoke-disk-token-0123456789';
const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null }).progress;

async function withBridge() {
  const home = tmp('adhy-smoke-home-');
  const opened = [];
  const me = createMe({ home, opener: (p) => opened.push(p) });
  const providers = { claude: { detect: async () => ({ connected: false, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const builds = { status: () => ({ state: 'idle' }) };
  const server = createBridge({ providers, token: TOKEN, origins: [app.base], healthTtl: 0, me, builds });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  return { home, me, opened, url, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

// A browser (its own context, so its own storage) pointed at the bridge, optionally with progress already in it.
async function browser(theme, b, hash, { seed, clipboard = false } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: b.url, token: TOKEN } }));
  if (clipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: app.base });
  if (seed) await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, seed);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  // A stale write answers 409 by design (the page merges and sends again); the browser logs that response as an error.
  page.on('console', (m) => { if ((m.type() === 'error' && !/status of 409/.test(m.text())) || /saving progress .* failed/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  return { page, errors, close: () => context.close() };
}

const until = async (f, what) => { const end = Date.now() + WAIT_MS; while (!(await f())) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'));

for (const theme of THEMES) {
  describe(`saved on this computer (${theme})`, () => {
    let b;
    before(async () => { b = await withBridge(); });
    after(async () => { await b.close(); });

    test('first visit uploads the browser\'s progress once and says so; a fresh browser with empty storage gets it back from the files', async () => {
      const progress = practiced();
      const seed = JSON.stringify(progress);
      const one = await browser(theme, b, '#/', { seed });
      try {
        const note = one.page.getByTestId('disk-note');
        await note.waitFor();
        assert.match(await note.innerText(), /Your progress is now saved on this computer\./);
        await assertNoJargon(one.page, 'the saved note');
        const snap = b.me.snapshot();
        assert.deepEqual(snap.events.slice(0, progress.events.length).map((e) => e.id), progress.events.map((e) => e.id), 'every event reached the files, in order');
        const copies = readdirSync(join(b.home, 'me', 'backups')).filter((n) => n.startsWith('browser-copy-'));
        assert.equal(copies.length, 1);
        assert.equal(readFileSync(join(b.home, 'me', 'backups', copies[0]), 'utf8'), seed, 'the browser\'s original copy, byte for byte');
        // A change after the upload: an event and a setting, saved within a moment.
        await one.page.evaluate(async () => { const m = await import('/app/store.js'); m.emit('smoke.disk', { note: 'saved after the upload' }); m.setSetting('theme', 'dark'); });
        await until(() => b.me.snapshot().events.some((e) => e.type === 'smoke.disk') && b.me.snapshot().settings.theme === 'dark', 'the change reaches the files');
        assertNoErrors(one.errors);
      } finally { await one.close(); }
      const saved = b.me.snapshot().events;

      const two = await browser(theme, b, '#/');
      try {
        await two.page.getByTestId('continue-card').waitFor();
        await two.page.getByTestId('disk-note').waitFor();
        assert.match(await two.page.getByTestId('disk-note').innerText(), /Your progress was loaded from this computer\./);
        const s = await stored(two.page);
        // Every saved event came back, in order, into this browser's storage too (the page may add its own after them).
        assert.deepEqual(s.events.slice(0, saved.length).map((e) => e.id), saved.map((e) => e.id));
        assert.ok(s.events.some((e) => e.type === 'smoke.disk'));
        assert.equal(s.settings.theme, 'dark');
        assert.equal(await two.page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
        assert.notEqual(s.device, progress.device, 'this browser writes its own log');
        assertNoErrors(two.errors);
      } finally { await two.close(); }
    });

    test('two browsers change settings at the same time: the second write is stale, merges, and both changes stay', async () => {
      const x = await browser(theme, b, '#/you/settings');
      const y = await browser(theme, b, '#/you/settings');
      try {
        await x.page.getByTestId('saved-on-disk').waitFor();
        await y.page.getByTestId('saved-on-disk').waitFor();
        await x.page.evaluate(async () => { const m = await import('/app/store.js'); m.setSetting('plain', true); });
        await until(() => b.me.snapshot().settings.plain === true, 'the first change is saved');
        await y.page.evaluate(async () => { const m = await import('/app/store.js'); m.setSetting('weekly_target', 6); });
        await until(() => b.me.snapshot().settings.weekly_target === 6, 'the second change is saved');
        const settings = b.me.snapshot().settings;
        assert.equal(settings.plain, true, 'the first browser\'s change was not overwritten');
        assert.equal(settings.weekly_target, 6);
        await until(async () => (await stored(y.page)).settings.plain === true, 'the second browser took the first one\'s change');
        assertNoErrors(x.errors);
        assertNoErrors(y.errors);
      } finally { await x.close(); await y.close(); }
    });

    test('Settings → Back up my progress: where the files are, Open folder, Copy path; the copy and restore buttons stay', async () => {
      const s = await browser(theme, b, '#/you/settings', { clipboard: true });
      try {
        const folder = s.page.getByTestId('progress-folder');
        await folder.waitFor();
        assert.equal(await folder.innerText(), join(b.home, 'me'));
        await s.page.getByTestId('open-folder').click();
        await until(() => b.opened.length > 0, 'the folder opens');
        assert.deepEqual(b.opened, [join(b.home, 'me')]);
        await s.page.getByTestId('copy-path').click();
        await s.page.getByTestId('backup').getByText('Copied.').waitFor();
        assert.equal(await s.page.evaluate(() => navigator.clipboard.readText()), join(b.home, 'me'));
        for (const name of ['Save a copy', 'Restore from a file', 'Start over']) await s.page.getByTestId('backup').getByRole('button', { name }).waitFor();
        await assertNoJargon(s.page, 'Settings with progress on this computer');
        await assertLayout(s.page, 'Settings with progress on this computer');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Start over clears the files too, after a copy goes to the backups folder; a fresh browser then starts empty', async () => {
      const before = b.me.snapshot();
      assert.ok(before.events.length > 0);
      const s = await browser(theme, b, '#/you/settings');
      try {
        await s.page.getByTestId('saved-on-disk').waitFor();
        await s.page.getByTestId('backup').getByRole('button', { name: 'Start over' }).click();
        assert.match(await s.page.locator('.modal').innerText(), /A copy of them is kept in the backups folder\./);
        const box = await s.page.locator('.modal').boundingBox(), win = s.page.viewportSize();
        assert.ok(box.y > 0 && box.y + box.height < win.height && Math.abs(box.x + box.width / 2 - win.width / 2) < 12, 'the question stands in the middle of the window');
        await s.page.locator('.modal').getByRole('button', { name: 'Start over' }).click();
        await until(() => b.me.snapshot().epoch !== before.epoch, 'the files are replaced');
        assert.equal(b.me.snapshot().events.length, 0);
        const copy = readdirSync(join(b.home, 'me', 'backups')).find((n) => n.startsWith('before-start-over-'));
        assert.ok(copy, 'a copy was kept');
        assert.equal(JSON.parse(readFileSync(join(b.home, 'me', 'backups', copy), 'utf8')).events.length, before.events.length);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
      const fresh = await browser(theme, b, '#/');
      try {
        await fresh.page.getByTestId('goal-input').first().waitFor();
        assert.equal((await stored(fresh.page))?.events?.length || 0, 0, 'the old events did not come back');
      } finally { await fresh.close(); }
    });
  });
}

test('with no local server the page keeps working on the browser alone, as before', async () => {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(practiced()));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  try {
    await page.goto(`${app.base}/index.html#/you/settings`);
    await page.getByTestId('saved-in-browser').waitFor();
    assert.equal(await page.getByTestId('disk-note').count(), 0);
    assert.equal(await page.getByTestId('saved-on-disk').count(), 0);
    await page.evaluate(async () => { const m = await import('/app/store.js'); m.setSetting('weekly_target', 5); m.flush(); });
    assert.equal((await stored(page)).settings.weekly_target, 5);
    assert.equal(EMB, (await stored(page)).settings.course);
  } finally { await context.close(); }
});
