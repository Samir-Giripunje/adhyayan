import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useApp, openScreen, assertNoErrors, assertNoJargon, ROOT, THEMES } from './harness.js';
import { walkedProgress, openWith, withSkipped } from './state.js';
import { nextTopics } from '../../app/core/planner.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createBuilds } from '../../bridge/build.mjs';
import { CONTENT } from '../content.mjs';

const FAKE = fileURLToPath(new URL('../fixtures/fake-adhy.mjs', import.meta.url));
const TOKEN = 'smoke-build-token-0123456789';
const BUILT = 'python-decorators';
const app = useApp();
const open = [];
after(() => Promise.all(open.map(async ({ server, builds }) => {
  await builds.close();
  await new Promise((r) => { server.closeAllConnections(); server.close(r); });
})));

// With `gate`, the builder stays at its first step (“Being built”) until the test calls release().
async function fakeBridge(mode, { step = 100, gate = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-smoke-build-'));
  mkdirSync(join(root, 'courses'), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [] }));
  const builds = createBuilds({ root, cli: [process.execPath, FAKE], env: { ...process.env, ADHY_ROOT: root, FAKE_BUILD: mode, FAKE_COURSE_FROM: CONTENT, FAKE_STEP_MS: String(step), ...(gate ? { FAKE_GATE: '1' } : {}) }, pollMs: 50 });
  const calls = [];
  const spy = { ...builds, start: (b) => { calls.push(b); return builds.start(b); }, cancel: () => { calls.push('cancel'); return builds.cancel(); } };
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [app.base], healthTtl: 0, builds: spy });
  open.push({ server, builds });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const setup = async (context) => {
    await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));
    await context.route('**/courses/index.json', async (route) => {
      const r = await route.fetch();
      const idx = await r.json();
      const built = JSON.parse(readFileSync(join(root, 'courses', 'index.json'), 'utf8')).courses;
      await route.fulfill({ response: r, json: { ...idx, courses: [...idx.courses.filter((id) => id !== BUILT), ...built] } });
    });
  };
  const release = () => { mkdirSync(join(root, 'desk'), { recursive: true }); writeFileSync(join(root, 'desk', 'fake-release'), '1'); };
  return { root, builds, calls, setup, release };
}

const make = async (page, goal) => {
  await page.getByTestId('goal-input').fill(goal);
  await page.getByTestId('make-course').click();
};
const card = (page) => page.getByTestId('build-card');

for (const theme of THEMES) {
  test(`S-build (${theme}): Make my course goes straight back to Home, where the course shows as being built and then as a course to start`, async () => {
    const f = await fakeBridge('ok', { gate: true });
    const s = await openScreen(app, theme, '#/', { setup: f.setup });
    const { page } = s;
    try {
      await page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('tutor', 'codex'); m.flush(); });
      await make(page, 'Python decorators');
      await card(page).waitFor();
      assert.equal(await page.evaluate(() => location.hash), '#/', 'no build page: Home, with the card');
      assert.deepEqual(f.calls[0], { goal: 'Python decorators', id: BUILT, provider: 'codex', efforts: { claude: 'high', codex: 'high' } }, 'the Settings provider and efforts are sent');
      assert.equal(await page.getByTestId('my-courses').locator('h2').textContent(), 'Your courses');
      assert.equal(await card(page).getAttribute('data-state'), 'running');
      assert.equal((await card(page).innerText()).replace(/\s+/g, ' ').trim(), 'Python decorators Being built Cancel', 'title, one calm line, Cancel: no steps, times or percentages');
      assert.equal(await card(page).locator('.build-dot').count(), 1);
      assert.equal(await page.getByTestId('explore-card').filter({ has: page.locator(`[data-course="${BUILT}"]`) }).count(), 0);
      await assertNoJargon(page, 'Home · being built');
      f.release();
      const ready = page.getByTestId('my-course-card').and(page.locator(`[data-course="${BUILT}"]`));
      await ready.waitFor({ timeout: 20000 });
      assert.equal(await card(page).count(), 0, 'the card became a normal course card');
      assert.equal(await page.locator(`[data-testid="explore"] [data-course="${BUILT}"]`).count(), 0, 'your own course is not offered under Explore');
      assert.equal(f.calls.filter((c) => c.goal).length, 1, 'one start, even across polls');
      await ready.getByTestId('explore-open').click();
      await page.getByTestId('start-course').click();
      await page.getByTestId('path').waitFor();
      const unwritten = page.getByTestId('unwritten');
      assert.ok(await unwritten.count() > 0, 'lessons not written yet are listed');
      const state = unwritten.first().getByTestId('lesson-state');
      assert.equal(await state.getAttribute('data-state'), 'none', 'nothing is writing it, so it does not say so');
      assert.equal((await state.innerText()).replace(/\s+/g, ' ').trim(), 'Not written yet Generate');
      assert.equal(await unwritten.first().locator('a').count(), 0, 'an unwritten lesson does not open');
      assert.doesNotMatch(await unwritten.first().innerText(), /\d+ ?min|%/);
      await assertNoJargon(page, 'Path · not written yet');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-build: the card survives a reload, one course is built at a time, and Cancel removes it', async () => {
  const f = await fakeBridge('slow');
  const s = await openScreen(app, 'light', '#/', { setup: f.setup });
  const { page } = s;
  try {
    await make(page, 'Rust async');
    await card(page).waitFor();
    await page.reload();
    await card(page).filter({ hasText: 'Being built' }).waitFor();
    assert.equal(f.calls.filter((c) => c.goal).length, 1, 'a reload shows the same build, it does not start another');
    await make(page, 'Go generics');
    await page.getByTestId('goal-note').filter({ hasText: 'Another course is being built. One course is built at a time.' }).waitFor();
    assert.equal(await card(page).count(), 1);
    assert.equal(await card(page).locator('.ec-title').innerText(), 'Rust async');
    await card(page).getByTestId('build-cancel').click();
    await card(page).waitFor({ state: 'detached' });
    assert.ok(f.calls.includes('cancel'));
    assert.equal(f.builds.status().state, 'cancelled');
    assertNoErrors(s.errors.filter((e) => !/status of 409/.test(e)));
  } finally { await s.close(); }
});

test('S-build: a failed build and a paused one each say so in one plain line', async () => {
  const f = await fakeBridge('fail', { step: 40 });
  const s = await openScreen(app, 'light', '#/', { setup: f.setup });
  try {
    await make(s.page, 'Rust async');
    await card(s.page).and(s.page.locator('[data-state="failed"]')).waitFor();
    assert.equal((await card(s.page).getByTestId('build-line').innerText()).replace(/\s+/g, ' '), 'Couldn’t finish building this course. Try again');
    await assertNoJargon(s.page, 'Home · build failed');
    await card(s.page).getByTestId('build-retry').click();
    await s.page.waitForFunction(() => document.querySelector('[data-testid="build-card"]')?.dataset.state === 'failed');
    assert.equal(f.calls.filter((c) => c.goal).length, 2, 'Try again starts the build again');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
  const q = await fakeBridge('quota', { step: 40 });
  const s2 = await openScreen(app, 'light', '#/', { setup: q.setup });
  try {
    await make(s2.page, 'Rust async');
    await card(s2.page).and(s2.page.locator('[data-state="quota"]')).waitFor();
    assert.equal((await card(s2.page).innerText()).replace(/\s+/g, ' ').trim(), 'Rust async Paused — will continue when your limit resets Cancel');
    await assertNoJargon(s2.page, 'Home · paused');
    assertNoErrors(s2.errors);
  } finally { await s2.close(); }
});

test('S-build: when the next lesson is not written yet, Next offers Generate and practice on what is done', async () => {
  const { progress: walked, model, E } = walkedProgress({ course: 'system-design', learner: {}, until: (e, d, m) => { const c = nextTopics(m, e)[0]; return c && !m.info[c].stocked; } });
  const progress = withSkipped(walked, 'system-design', ['system-design-tryit-sd-dns-routing']); // the hands-on task Next offers first is skipped for now (tryit.test.js covers it)
  const upcoming = nextTopics(model, E)[0];
  assert.equal(model.info[upcoming].stocked, false);
  const s = await openWith(app, 'light', '#/', progress);
  const { page } = s;
  try {
    await page.getByTestId('continue-card').waitFor();
    assert.equal(await page.getByTestId('next-line').innerText(), 'Your next lesson isn’t written yet. Meanwhile, practice what you have learned.');
    assert.match(await page.getByTestId('continue').innerText(), /^Practice/);
    await page.goto(`${app.base}/index.html#/preview/system-design`);
    await page.getByTestId('start-course').click();
    await page.getByTestId('path').waitFor();
    const next = page.getByTestId('path-next');
    assert.equal(await next.getByTestId('next-line').innerText(), 'Your next lesson isn’t written yet. Meanwhile, practice what you have learned.');
    assert.equal(await next.getByTestId('next-generate').innerText(), 'Generate');
    await page.locator(`[data-testid="unwritten"][data-topic="${upcoming}"]`).waitFor();
    await assertNoJargon(page, 'Path · next lesson not written');
    await next.getByTestId('continue').click();
    await page.waitForFunction(() => /^#\/(practice\/set-|check\/)/.test(location.hash));
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-build: without the app running locally, the build page explains how to start it', async () => {
  const s = await openScreen(app, 'light', '#/');
  try {
    await make(s.page, 'Rust async');
    await s.page.getByTestId('build-offline').waitFor();
    assert.equal(await s.page.evaluate(() => location.hash), '#/build/rust-async');
    await assertNoJargon(s.page, 'Build page · offline');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
