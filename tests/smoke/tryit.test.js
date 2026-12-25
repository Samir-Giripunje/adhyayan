import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, THEMES, readJson } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { walkedProgress, openWith } from './state.js';
import { typeCode } from './answer.js';
import { guarded, LOOKS } from './desk-open.js';
import { nextTopics } from '../../app/core/planner.js';

const app = useApp();
const servers = [];
after(() => Promise.all(servers.map((s) => new Promise((r) => { s.closeAllConnections(); s.close(r); }))));

const PD = 'python-decorators', SD = 'system-design';
const S = {
  written: readJson(`courses/${PD}/sections/${PD}-tryit-pd-closures.json`),
  code: readJson(`courses/${PD}/sections/${PD}-tryit-pd-decoration-time.json`),
  design: readJson(`courses/${SD}/sections/${SD}-tryit-sd-dns-routing.json`),
};
const events = (page) => page.evaluate(async () => { const m = await import('./app/store.js'); m.flush(); return JSON.parse(localStorage.getItem('adhy.progress.v1')).events; });

// A real bridge with a fake provider that quotes the learner's own words (plus one invented quote, which must come back "Not sure").
async function judgeBridge(context, calls) {
  const TOKEN = 'smoke-judge-token-0123456789';
  const provider = {
    detect: async () => ({ connected: true, models: [{ id: 'm1', label: 'Model One', efforts: ['low', 'high'] }], defaultModel: 'm1' }),
    run: async (args) => {
      calls.push(args);
      const answer = /<<<ANSWER\n([\s\S]*)\nANSWER>>>/.exec(args.prompt)[1];
      return { text: '', model: 'm1', latency_ms: 3, usage: { input: 1, cache_read: 0, cache_write: 0, output: 1 }, structured: { criteria: [
        { id: 'c1', verdict: 'pass', quote: answer.split('.')[0] }, { id: 'c2', verdict: 'pass', quote: 'a sentence the learner never wrote' }, { id: 'c3', verdict: 'revise', quote: '' }, { id: 'c4', verdict: 'revise', quote: '' },
      ], feedback: 'Good prediction; now add the two fixes.' } };
    },
  };
  const server = createBridge({ providers: { claude: provider, codex: { detect: async () => ({ connected: false, models: [] }) } }, token: TOKEN, origins: [app.base], healthTtl: 0 });
  servers.push(server);
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));
}

async function openTask(app, theme, s, setup) {
  const sc = await openScreen(app, theme, `#/preview/${s.course}`, { setup, viewport: { width: 1280, height: 900 } });
  const { page } = sc;
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
  return sc;
}

// open from the path → Skip for now → shown as skipped → open it again → (do it) → done on the path
async function skipThenOpen(page, s) {
  const node = page.locator(`[data-step="activity:${s.id}"]`);
  await node.waitFor();
  await node.locator('a').click();
  await page.locator(`.d-page[data-section="${s.id}"]`).waitFor();
  assert.equal(await page.locator('.d-page').getAttribute('data-format'), s.tryit.format);
  await assertNoJargon(page, `${s.tryit.format} task`);
  await page.getByTestId('tryit-skip').click();
  await page.getByTestId('path').waitFor();
  assert.equal(await node.getAttribute('data-state'), 'skipped');
  assert.match(await node.innerText(), /skipped/);
  await node.locator('a').click();
  await page.getByTestId('tryit-unskip').waitFor();
}

async function backToPathDone(page, s) {
  await page.locator('.d-page[data-done]').waitFor();
  await page.evaluate((c) => { location.hash = `#/c/${c}`; }, s.course);
  await page.getByTestId('path').waitFor();
  assert.equal(await page.locator(`[data-step="activity:${s.id}"]`).getAttribute('data-state'), 'done');
}

// how a numbered list would be drawn in a box: [its numbers' style, has room for them]
const numbered = (box) => {
  (box.querySelector('.md') || box).insertAdjacentHTML('beforeend', '<ol data-probe><li>first</li></ol>');
  const ol = box.querySelector('ol[data-probe]'), got = [getComputedStyle(ol.firstChild).listStyleType, parseFloat(getComputedStyle(ol).paddingLeft) > 0];
  ol.remove();
  return got;
};

for (const theme of THEMES) {
  test(`S-tryit written (${theme}): open from the path, skip, answer, AI feedback with verified quotes, revise and check again, done`, async () => {
    const calls = [];
    const s = S.written;
    const sc = await openTask(app, theme, s, (ctx) => judgeBridge(ctx, calls));
    const { page } = guarded(sc);
    try {
      await skipThenOpen(page, s);
      await sc.both(`${s.tryit.format} task`);
      await page.getByTestId('tryit-text').fill('It prints quit three times. Each lambda keeps the variable label and reads it when called.');
      await page.getByTestId('tryit-submit').click();
      const result = page.getByTestId('tryit-result');
      await result.waitFor();
      assert.equal(await result.getAttribute('data-by'), 'ai');
      assert.match(await page.getByTestId('tryit-by').innerText(), /^Read by Claude m1\. An AI can be wrong/);
      assert.equal(await page.getByTestId('tryit-feedback').innerText(), 'Good prediction; now add the two fixes.');
      assert.deepEqual(await page.getByTestId('tryit-verdict').evaluateAll((els) => els.map((e) => e.dataset.verdict)), ['pass', 'uncertain', 'revise', 'revise'], 'the invented quote is shown as Not sure');
      assert.equal(await page.getByText('MOCK').count(), 0);
      await assertNoJargon(page, 'written task, AI feedback');
      await sc.both('written task, what the AI said');
      assert.equal(calls.length, 1);
      await backToPathDone(page, s);
      await page.locator(`[data-step="activity:${s.id}"] a`).click();
      await page.getByTestId('tryit-revise').click();
      await page.getByTestId('tryit-text').fill('It prints quit three times. Fix it with lambda label=label, or with a factory function.');
      await page.getByTestId('tryit-submit').click();
      await page.getByTestId('tryit-history').waitFor();
      assert.match(await page.getByTestId('tryit-history').innerText(), /^Try 1: 1 of 4 points\.$/);
      const ev = await events(page);
      assert.deepEqual(ev.filter((e) => e.type.startsWith('activity.')).map((e) => [e.type, e.round ?? e.on ?? null, e.by ?? null]), [['activity.skip', true, null], ['activity.submit', 1, null], ['activity.check', 1, 'ai'], ['activity.submit', 2, null], ['activity.check', 2, 'ai']], 'every round is kept');
      assert.equal(ev.filter((e) => e.type === 'graded').length, 0, 'a written answer never touches grading');
      assertNoErrors(sc.errors);
      assert.deepEqual(sc.wrong, []);
    } finally { await sc.close(); }
  });

  test(`S-tryit design (${theme}): open from the path, skip, estimate and design, the tutor is offline so a self-check against the model answer, done`, async () => {
    const s = S.design;
    const sc = await openTask(app, theme, s);
    const { page } = guarded(sc);
    try {
      await skipThenOpen(page, s);
      await sc.both(`${s.tryit.format} task`);
      const est = page.getByTestId('tryit-estimate');
      assert.equal(await est.count(), 2);
      await est.nth(0).fill('500');
      await est.nth(1).fill('150');
      await page.getByTestId('tryit-text').fill('Latency-based routing with health checks; A records per region, www as a CNAME; a 60 s TTL.');
      await page.getByTestId('tryit-submit').click();
      await page.getByTestId('tryit-self-check').waitFor();
      assert.equal(await page.getByTestId('tryit-self-reason').count(), 0, 'no AI set up is nothing to excuse: he compares it himself');
      await assertNoJargon(page, 'design task, self-check');
      for (const l of LOOKS) { await sc.look(l); await page.getByTestId('tryit-self-done').scrollIntoViewIfNeeded(); await sc.check(`design task, beside the good answer, ${l}`);
        assert.deepEqual(await page.getByTestId('tryit-model').evaluate(numbered), ['decimal', true], `a numbered list in the good answer keeps its numbers, ${l}`); } // he reads down to it
      const ticks = page.getByTestId('tryit-self-tick');
      assert.equal(await ticks.count(), 5);
      await ticks.nth(0).check();
      await ticks.nth(3).check();
      await page.getByTestId('tryit-self-done').click();
      await page.getByTestId('tryit-result').waitFor();
      assert.equal(await page.getByTestId('tryit-by').innerText(), 'You checked this yourself.');
      assert.deepEqual(await page.getByTestId('tryit-verdict').evaluateAll((els) => els.map((e) => e.dataset.verdict)), ['pass', 'revise', 'revise', 'pass', 'revise']);
      await sc.both('design task, what he found');
      await backToPathDone(page, s);
      const ev = (await events(page)).filter((e) => e.type === 'activity.submit');
      assert.deepEqual(ev.map((e) => e.estimates), [{ e1: '500', e2: '150' }]);
      assertNoErrors(sc.errors);
      assert.deepEqual(sc.wrong, []);
    } finally { await sc.close(); }
  });

  test(`S-tryit code (${theme}): open from the path, skip, fix the code, the cases pass, the graded event of each lesson is sent, done`, async () => {
    const s = S.code;
    const sc = await openTask(app, theme, s);
    const { page } = guarded(sc);
    try {
      await skipThenOpen(page, s);
      await sc.both(`${s.tryit.format} task`);
      await page.locator('.d-page .CodeMirror').waitFor();
      const settled = (end) => page.waitForFunction((e) => { const p = document.querySelector('.d-page'); return p.dataset.end === e && !p.hasAttribute('data-running') && !document.querySelector('[data-testid=desk-sentence]')?.textContent.includes('…'); }, end, { timeout: 90000 });
      await page.getByTestId('desk-run').click();
      await settled('done');
      assert.equal(await page.locator('.d-page[data-done]').count(), 0, 'failing cases: not done');
      await sc.both('code task, a case that fails');
      await typeCode(page.locator('.d-page'), s.tryit.exercise.solution);
      await page.getByTestId('desk-run').click();
      await page.locator('.d-page[data-done]').waitFor({ timeout: 60000 });
      await sc.both('code task, solved');
      await assertNoJargon(page, 'code task passed');
      const graded = (await events(page)).filter((e) => e.type === 'graded');
      assert.deepEqual(graded.map((e) => [e.ctx, e.cls, e.topic, e.correct, e.first]), ['pd-decorator-syntax', 'pd-wrapper-functions', 'pd-decoration-time'].map((t) => ['lab', 'code', t, true, true]), 'a try that does not work yet is no answer: only the one he got right is written down');
      await backToPathDone(page, s);
      assertNoErrors(sc.errors);
      assert.deepEqual(sc.wrong, []);
    } finally { await sc.close(); }
  });
}

test('S-tryit switch: hands-on tasks off in You → Settings folds them on the path; back on, they return', async () => {
  const s = S.design;
  const sc = await openTask(app, 'light', s);
  const { page } = sc;
  try {
    const node = page.locator(`[data-step="activity:${s.id}"]`);
    assert.equal(await node.getAttribute('data-state'), 'todo');
    await page.evaluate(() => { location.hash = '#/you/settings'; });
    const sw = page.locator(`[data-testid="handson-switch"][data-course="${SD}"] input`);
    await sw.waitFor({ state: 'attached' });
    assert.equal(await sw.isChecked(), true);
    await assertNoJargon(page, 'settings with the hands-on switch');
    await sw.evaluate((el) => el.click());
    await page.evaluate((c) => { location.hash = `#/c/${c}`; }, SD);
    await page.getByTestId('path').waitFor();
    assert.equal(await node.count(), 0, 'no step of the way');
    assert.match(await page.getByTestId('tasks-off').first().innerText(), /turned off in your settings/);
    assert.equal(await page.getByTestId('tasks-off').getByRole('link', { name: s.title }).count(), 1, 'and still there to open');
    await assertNoJargon(page, 'path with hands-on off');
    await page.evaluate(() => { location.hash = '#/you/settings'; });
    await sw.waitFor({ state: 'attached' });
    await sw.evaluate((el) => el.click());
    await page.evaluate((c) => { location.hash = `#/c/${c}`; }, SD);
    await page.getByTestId('path').waitFor();
    assert.equal(await node.getAttribute('data-state'), 'todo');
    assertNoErrors(sc.errors);
  } finally { await sc.close(); }
});

test('S-tryit Next: after a lesson’s practice, Next offers its hands-on task before the next lesson; Skip for now takes it out of Next', async () => {
  const s = S.design;
  const { progress, model, E } = walkedProgress({ course: SD, learner: {}, until: (e, d, m) => { const c = nextTopics(m, e)[0]; return c && !m.info[c].stocked; } });
  assert.ok(E.topics['sd-dns-routing']?.setDays.length, 'the walked learner practised the lesson the task sits after');
  const sc = await openWith(app, 'light', `#/preview/${SD}`, progress);
  const { page } = sc;
  try {
    await page.getByTestId('start-course').click();
    await page.getByTestId('path').waitFor();
    await page.evaluate(() => { location.hash = '#/'; });
    await page.getByTestId('continue-card').waitFor();
    assert.equal(await page.getByTestId('next-line').innerText(), `Next: ${s.title} · ${s.brief.minutes} min`);
    await page.getByTestId('continue').click();
    await page.locator(`[data-testid="activity-page"][data-section="${s.id}"]`).waitFor();
    await assertNoJargon(page, 'Next → hands-on task');
    await page.getByTestId('tryit-skip').click();
    await page.getByTestId('path').waitFor();
    assert.match(await page.getByTestId('path-next').getByTestId('next-line').innerText(), /^Done for today\. Next time: Lesson \d+ · /, 'skipped: Next moves on');
    assert.equal(await page.locator(`[data-step="activity:${s.id}"]`).getAttribute('data-state'), 'skipped');
    assertNoErrors(sc.errors);
  } finally { await sc.close(); }
});
