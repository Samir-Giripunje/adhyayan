import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, THEMES } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';

const TOKEN = 'smoke-build-token-0123456789';
const app = useApp();
const servers = [];
after(() => Promise.all(servers.map((b) => new Promise((r) => { b.closeAllConnections(); b.close(r); }))));

function scripted(script) {
  let cur = { state: 'idle' };
  let i = 0;
  const calls = [];
  return {
    calls,
    status() { if (cur.state !== 'idle' && i < script.length) cur = { ...cur, ...script[i++] }; return cur; },
    start(body) { calls.push({ start: body }); cur = { id: body.id, goal: body.goal, state: 'running', step: 'sources', steps: { sources: 'running', outline: 'waiting', lesson: 'waiting' }, provider: { picked: body.provider, used: null, note: null } }; return { body: cur }; },
    cancel() { calls.push({ cancel: true }); cur = { ...cur, state: 'cancelled', steps: { ...cur.steps } }; i = script.length; return cur; },
  };
}

async function bridgeWith(builds) {
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const b = createBridge({ providers, token: TOKEN, origins: [app.base], healthTtl: 0, builds });
  servers.push(b);
  return `http://127.0.0.1:${await listen(b, 0)}`;
}
const withBridge = (url) => (context) => context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));

const STEPS = [
  { provider: { picked: 'codex', used: 'claude', note: 'schema' } },
  { step: 'outline', steps: { sources: 'done', outline: 'running', lesson: 'waiting' } },
  { step: 'lesson', steps: { sources: 'done', outline: 'done', lesson: 'running' } },
  { step: 'lesson', steps: { sources: 'done', outline: 'done', lesson: 'running' } },
  { state: 'ready', step: null, steps: { sources: 'done', outline: 'done', lesson: 'done' } },
];

for (const theme of THEMES) {
  test(`S-build (${theme}): Make my course starts the builder over the bridge, shows plain-words progress and lands on the preview`, async () => {
    const builds = scripted(STEPS);
    const url = await bridgeWith(builds);
    const s = await openScreen(app, theme, '#/', { setup: withBridge(url) });
    const { page } = s;
    try {
      await page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('tutor', 'codex'); m.flush(); });
      await page.getByTestId('goal-input').fill('Python decorators');
      await page.getByTestId('make-course').click();
      await page.getByTestId('build-live').waitFor();
      assert.deepEqual(builds.calls[0].start, { goal: 'Python decorators', id: 'python-decorators', provider: 'codex' }, 'the Settings provider is sent');
      await page.getByTestId('build-headline').filter({ hasText: /^(Building your course…|Outline ready…)$/ }).waitFor();
      await assertNoJargon(page, 'Build page');
      await page.getByTestId('build-provider').filter({ hasText: "Using Claude: Codex can't plan courses yet." }).waitFor();
      await page.getByTestId('build-headline').filter({ hasText: 'Outline ready…' }).waitFor();
      await page.locator('[data-step="outline"][data-state="done"]').filter({ hasText: 'Outline ready' }).waitFor();
      await page.waitForFunction(() => location.hash === '#/preview/python-decorators', null, { timeout: 15000 });
      assert.equal(builds.calls.filter((c) => c.start).length, 1, 'one start, even across polls');
      assertNoErrors(s.errors.filter((e) => !/python-decorators/.test(e)));
    } finally { await s.close(); }
  });
}

test('S-build: the page picks up a running build after a reload, can stop it, and says a usage limit plainly', async () => {
  const builds = scripted([{}, {}, {}, {}, {}, {}, {}, {}]);
  const url = await bridgeWith(builds);
  const s = await openScreen(app, 'light', '#/', { setup: withBridge(url) });
  const { page } = s;
  try {
    await page.getByTestId('goal-input').fill('Rust async');
    await page.getByTestId('make-course').click();
    await page.getByTestId('build-live').waitFor();
    await page.reload();
    await page.getByTestId('build-live').waitFor();
    assert.equal(builds.calls.filter((c) => c.start).length, 1, 'a reload resumes the same build, it does not start another');
    await page.getByTestId('build-cancel').click();
    await page.getByTestId('build-headline').filter({ hasText: 'Stopped' }).waitFor();
    await page.getByTestId('build-retry').waitFor();
    assert.ok(builds.calls.some((c) => c.cancel));
    assertNoErrors(s.errors);
  } finally { await s.close(); }
  const q = scripted([{ state: 'quota', resetsAt: Date.UTC(2026, 10, 18, 16, 10), provider: { picked: 'claude', used: 'claude', note: null }, steps: { sources: 'done', outline: 'running', lesson: 'waiting' } }]);
  const qurl = await bridgeWith(q);
  const s2 = await openScreen(app, 'light', '#/', { setup: withBridge(qurl) });
  try {
    await s2.page.getByTestId('goal-input').fill('Rust async');
    await s2.page.getByTestId('make-course').click();
    await s2.page.getByTestId('build-quota').waitFor();
    assert.match(await s2.page.getByTestId('build-quota').innerText(), /^Your Claude usage limit is reached; it resets at .+\. What's done so far is kept\. Try again after that\.$/);
    await assertNoJargon(s2.page, 'Build page · quota');
  } finally { await s2.close(); }
});
