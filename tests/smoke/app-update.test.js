// The app update control and the Settings row (app/views/desktop.js), in a browser with window.adhyDesktop.update
// stubbed the way electron/preload.cjs sets it, driven by states the test sends: Update to 0.2.2 → Downloading
// update… 43% → Restart to update; it sits above Ask Diya and waits while he is in a lesson; Later hides it; a copy that cannot update itself offers the download page; Settings shows "Adhyayan 0.2.1" and
// Check for updates. Without the stub (a normal browser), none of it shows. The main process side is in
// tests/core/app-update.test.js; the real packaged app was walked through by hand (docs/ARCHITECTURE.md, App updates).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { useApp, openScreen, assertNoErrors, assertNoJargon, routeDone, animationsDone, THEMES } from './harness.js';

const app = useApp();
const LESSON = '#/c/system-design/t/sd-dns';

const stub = (initial) => (context) => context.addInitScript((init) => {
  const subs = new Set();
  let st = init;
  const calls = [];
  const emit = (s) => { st = s; for (const f of subs) f(JSON.parse(JSON.stringify(s))); };
  window.__upd = { emit, calls };
  window.adhyDesktop = {
    desktop: true, platform: 'darwin', openFolder: async () => true, info: async () => ({ firstRun: false, me: '/Users/you/Adhyayan/me' }), welcomed: async () => true,
    update: {
      state: async () => st,
      check: async () => { calls.push('check'); emit({ status: 'checking', current: st.current, notice: true }); setTimeout(() => emit({ status: 'idle', current: st.current }), 100); return st; },
      download: async () => { calls.push('download'); emit({ status: 'downloading', current: st.current, version: st.version, percent: 43, notice: true }); return st; },
      restart: async () => { calls.push('restart'); return st; },
      openPage: async () => { calls.push('open-page'); return st; },
      onState: (cb) => { subs.add(cb); return () => subs.delete(cb); },
    },
  };
}, initial);

const rect = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
const apart = (a, b) => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
const emit = (page, s) => page.evaluate((x) => window.__upd.emit(x), s);

for (const theme of THEMES) {
  test(`S-app-update (${theme}): available → downloading → ready, clear of Ask Diya, waiting during a lesson, Later hides it; Settings row; nothing in a browser`, async () => {
    const s = await openScreen(app, theme, '#/', { setup: stub({ status: 'available', current: '0.2.1', version: '0.2.2' }) });
    try {
      const { page } = s;
      await routeDone(page);
      const card = page.getByTestId('app-update');
      await card.waitFor();
      const action = page.getByTestId('app-update-action');
      assert.equal((await action.innerText()).trim(), 'Update to 0.2.2');
      const fab = page.getByTestId('ask-fab');
      if (await fab.count() && await fab.isVisible()) assert.ok(apart(await rect(card), await rect(fab)), 'clear of Ask Diya');
      await assertNoJargon(page, 'app update: available');

      await action.click();
      await card.filter({ hasText: 'Downloading update… 43%' }).waitFor();
      assert.equal(await page.getByTestId('app-update-action').count(), 0, 'nothing to press while it downloads');
      assert.equal(await card.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '43');

      await emit(page, { status: 'ready', current: '0.2.1', version: '0.2.2', notice: true });
      await card.filter({ hasText: 'or it installs when you quit' }).waitFor();
      assert.equal((await page.getByTestId('app-update-action').innerText()).trim(), 'Restart to update');
      await assertNoJargon(page, 'app update: ready');

      // In a lesson it waits; it is there again when he comes out.
      await page.evaluate((h) => { location.hash = h; }, LESSON);
      await page.locator('.d-page[data-topic]').waitFor();
      await card.waitFor({ state: 'hidden' });
      await page.evaluate(() => { location.hash = '#/'; });
      await card.waitFor();
      await animationsDone(page);
      if (process.env.ADHY_SHOTS) await page.screenshot({ path: join(process.env.ADHY_SHOTS, `app-update-${theme}.png`) });
      await page.getByTestId('app-update-action').click();
      assert.deepEqual(await page.evaluate(() => window.__upd.calls), ['download', 'restart']);

      // Settings: the version, the state in words, the next step.
      await page.evaluate(() => { location.hash = '#/you/settings'; });
      const row = page.getByTestId('app-version');
      await row.waitFor();
      assert.match(await row.innerText(), /Adhyayan 0\.2\.1/);
      assert.match(await page.getByTestId('app-version-state').innerText(), /Version 0\.2\.2 is ready\. It installs when you quit\./);
      assert.equal((await page.getByTestId('app-version-action').innerText()).trim(), 'Restart to update');
      await emit(page, { status: 'idle', current: '0.2.1' });
      await page.getByTestId('app-version-state').filter({ hasText: 'You have the latest version.' }).waitFor();
      assert.equal(await card.count(), 0, 'nothing to show when up to date');
      await page.getByTestId('app-version-check').click();
      await page.getByTestId('app-version-state').filter({ hasText: 'Checking…' }).waitFor();
      await page.getByTestId('app-version-state').filter({ hasText: 'You have the latest version.' }).waitFor();
      await assertNoJargon(page, 'settings: app version');

      // A copy that cannot update itself: the button opens the download page. Later hides the control.
      await emit(page, { status: 'available', current: '0.2.1', version: '0.2.2', manual: true });
      await card.filter({ hasText: 'Version 0.2.2 is out' }).waitFor();
      await page.getByTestId('app-update-action').click();
      assert.equal((await page.evaluate(() => window.__upd.calls)).at(-1), 'open-page');
      assert.equal((await page.getByTestId('app-version-action').innerText()).trim(), 'Get it');
      await page.getByTestId('app-update-later').click();
      await card.waitFor({ state: 'detached' });
      await emit(page, { status: 'ready', current: '0.2.1', version: '0.2.2', notice: true });
      await page.getByTestId('app-version-state').filter({ hasText: 'is ready' }).waitFor();
      assert.equal(await card.count(), 0, 'Later holds until the app starts again');

      // An error from a background check stays in Settings; one after the learner's action shows.
      await page.reload();
      await row.waitFor();
      await emit(page, { status: 'error', current: '0.2.1', message: 'Couldn’t check for updates. Check your internet connection and try again.' });
      await page.getByTestId('app-version-state').filter({ hasText: 'Couldn’t check' }).waitFor();
      assert.equal(await card.count(), 0);
      await emit(page, { status: 'error', current: '0.2.1', message: 'The download didn’t finish. Check your internet connection and try again.', notice: true });
      await card.filter({ hasText: 'The download didn’t finish' }).waitFor();
      assert.equal((await page.getByTestId('app-update-action').innerText()).trim(), 'Try again');
      await assertNoJargon(page, 'app update: error');
      assertNoErrors(s.errors);
    } finally { await s.close(); }

    // Updates off (a development build): the row says so, no control.
    const offState = await openScreen(app, theme, '#/you/settings', { setup: stub({ status: 'off', current: '0.2.1' }) });
    try {
      await routeDone(offState.page);
      await offState.page.getByTestId('app-version-state').filter({ hasText: 'doesn’t check for updates' }).waitFor();
      assert.equal(await offState.page.getByTestId('app-version-check').count(), 0);
      assert.equal(await offState.page.getByTestId('app-update').count(), 0);
      assertNoErrors(offState.errors);
    } finally { await offState.close(); }

    // A normal browser: nothing of it.
    const plain = await openScreen(app, theme, '#/you/settings');
    try {
      await routeDone(plain.page);
      await plain.page.getByTestId('backup').waitFor();
      assert.equal(await plain.page.getByTestId('app-version').count(), 0);
      assert.equal(await plain.page.getByTestId('app-update').count(), 0);
      assertNoErrors(plain.errors);
    } finally { await plain.close(); }
  });
}

test('S-app-update: the control in its four states', async () => {
  const s = await openScreen(app, 'light', '#/');
  try {
    await s.page.evaluate(async () => {
      const { html, render } = await import('./app/lib.js');
      const { UpdateCard } = await import('./app/views/desktop.js');
      const states = [{ status: 'available', version: '0.2.2' }, { status: 'downloading', version: '0.2.2', percent: 43 }, { status: 'ready', version: '0.2.2' }, { status: 'available', version: '0.2.2', manual: true }];
      const root = document.getElementById('app');
      render(null, root);
      render(html`<div>${states.map((x, i) => html`<${UpdateCard} key=${i} state=${x} onAct=${() => {}} />`)}</div>`, root);
    });
    const all = s.page.getByTestId('app-update');
    await all.first().waitFor();
    assert.deepEqual(await all.evaluateAll((els) => els.map((e) => e.dataset.status)), ['available', 'downloading', 'ready', 'available']);
    assert.match((await all.allInnerTexts()).join('\n'), /Update to 0\.2\.2[\s\S]*Downloading update… 43%[\s\S]*Restart to update[\s\S]*Version 0\.2\.2 is out[\s\S]*Get it/);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
