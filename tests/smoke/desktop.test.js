// The desktop app's own bits of the page, in a browser: with window.adhyDesktop stubbed the way electron/preload.cjs
// sets it, the first-run welcome appears once (no "import" in it: progress from the browser version is restored in
// Settings → Back up my progress, which says how while nothing is saved), and a CLI that is not installed gets plain
// install help in Settings → AI tutor. Without the stub (a normal browser) none of it shows. The welcome with no
// courses yet (it leads to Explore courses) is in tests/smoke/catalog.test.js; the real Electron launch is
// tests/desktop/electron.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, routeDone, THEMES } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';

const app = useApp();
const TOKEN = 'smoke-desktop-token-0123456789';

async function bridgeWithout(id) {
  const det = (on) => async () => (on ? { connected: true, installed: true, version: '1.0', login: 'subscription', models: [] } : { connected: false, installed: false, reason: 'not installed', login: 'not installed', models: [] });
  const b = createBridge({ providers: { claude: { detect: det(id !== 'claude') }, codex: { detect: det(id !== 'codex') } }, token: TOKEN, origins: [app.base], healthTtl: 0 });
  return { b, url: `http://127.0.0.1:${await listen(b, 0)}` };
}

const desktopStub = (context) => context.addInitScript(() => {
  window.__welcomed = 0;
  window.adhyDesktop = { desktop: true, platform: 'darwin', openFolder: async () => true, info: async () => ({ firstRun: !window.__welcomed, me: '/Users/you/Adhyayan/me' }), welcomed: async () => { window.__welcomed++; return true; } };
});

for (const theme of THEMES) {
  test(`S-desktop (${theme}): welcome once with no import in it, how to bring browser progress over in Settings, install help for a missing CLI; nothing of it in a browser`, async () => {
    const { b, url } = await bridgeWithout('codex');
    const s = await openScreen(app, theme, '#/you/settings', { setup: async (c) => { await desktopStub(c); await c.route('**/tutor-bridge.json', (r) => r.fulfill({ json: { url, token: TOKEN } })); } });
    try {
      const page = s.page;
      await routeDone(page);
      const welcome = page.getByTestId('desktop-welcome');
      await welcome.waitFor();
      await page.getByTestId('welcome-tutor').filter({ hasText: 'Codex: not installed' }).waitFor();
      assert.match(await page.getByTestId('welcome-tutor').innerText(), /Claude: connected/);
      assert.doesNotMatch(await welcome.innerText(), /import/i, 'the welcome offers no import');
      assert.equal(await welcome.locator('input[type=file]').count(), 0);
      await assertNoJargon(page, 'desktop welcome');
      await page.getByTestId('welcome-start').click();
      await welcome.waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => window.__welcomed), 1);
      await page.getByTestId('browser-copy-how').filter({ hasText: 'Restore from a file' }).waitFor();
      const help = page.getByTestId('tutor-missing-codex');
      await help.waitFor();
      assert.match(await help.innerText(), /Codex not found\. Codex isn’t installed on this computer.*codex login.*Check again/s);
      assert.equal(await page.getByTestId('tutor-missing-claude').count(), 0);
      assert.match(await page.getByTestId('tutor-provider-codex').innerText(), /Codex not found on this computer/);
      await assertNoJargon(page, 'settings in the desktop app');
      assertNoErrors(s.errors);
    } finally { await s.close(); b.closeAllConnections(); await new Promise((r) => b.close(r)); }
    const plain = await openScreen(app, theme, '#/you/settings');
    try {
      await routeDone(plain.page);
      await plain.page.getByTestId('backup').waitFor();
      assert.equal(await plain.page.getByTestId('browser-copy-how').count(), 0);
      assert.equal(await plain.page.getByTestId('desktop-welcome').count(), 0);
      assertNoErrors(plain.errors);
    } finally { await plain.close(); }
  });
}
