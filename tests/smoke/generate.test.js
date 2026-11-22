import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, isolateDesk, animationsDone, watchRequests, WAIT_MS, ROOT, THEMES } from './harness.js';
import { walkedProgress, withSkipped } from './state.js';
import { fakeBridge as bridgeFor, closeBridges } from './fake-bridge.js';
import { nextTopics } from '../../app/core/planner.js';
import { CONTENT } from '../content.mjs';
import { tmp } from '../tmp.js';

const SD = 'system-design';
// The screenshot goes to ADHY_SHOTS, or a folder in the run's temp folder (tests/tmp.js), removed when the run ends.
const SHOT = join(process.env.ADHY_SHOTS || tmp('adhy-smoke-shots-'), '18-path-generate.png');
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const course = rj(join(CONTENT, 'courses', SD, 'course.json'));
const UNITS = course.stages.flatMap((s) => s.units);
const ROUTE = new Set(course.committed_route.topics);
const statusOf = (t) => rj(join(CONTENT, 'atlas', 'topics', t, 'topic.json')).status;
const UNWRITTEN = Object.entries(course.placements).filter(([t]) => ROUTE.has(t) && statusOf(t) === 'stub').sort((a, b) => UNITS.indexOf(a[1].unit) - UNITS.indexOf(b[1].unit) || a[1].order - b[1].order).map(([t]) => t);
const unitOf = (t) => course.placements[t].unit;
const [T1, T2] = UNWRITTEN;
const U = unitOf(T1);
const LATER = UNWRITTEN.find((t) => unitOf(t) !== U);

const app = useApp();
const open = [];
after(() => closeBridges(open));

const fakeBridge = (mode = 'ok', o = {}) => bridgeFor(app, open, SD, { mode, from: 'sd-http', ...o });

const row = (page, t) => page.locator(`li.topic-node[data-topic="${t}"]`);
const stateOf = (page, t) => row(page, t).getByTestId('lesson-state');
const waitState = (page, t, s, timeout = 20000) => page.locator(`li.topic-node[data-topic="${t}"] [data-testid="lesson-state"][data-state="${s}"]`).waitFor({ timeout });
const words = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim();

async function startCourse(page) {
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
}

for (const theme of THEMES) {
  test(`S-generate (${theme}): an unwritten lesson says so and offers Generate; Generate goes Queued → Writing… → Ready, using the Settings choice`, async () => {
    const f = await fakeBridge('ok', { gate: true });
    const s = await openScreen(app, theme, `#/preview/${SD}`, { setup: f.setup, viewport: { width: 1440, height: 1000 } });
    const { page } = s;
    try {
      await page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('tutor', 'codex'); m.flush(); });
      await startCourse(page);
      await waitState(page, T1, 'none');
      assert.equal(await words(stateOf(page, T1)), 'Not written yet Generate');
      assert.equal(await row(page, T1).locator('a').count(), 0, 'it does not open');
      assert.equal(await words(page.locator(`[data-unit="${U}"] [data-testid="generate-unit"]`)), 'Generate this unit');
      assert.equal(await page.getByText('Being written').count(), 0, 'no lesson claims to be written when nothing writes it');
      assert.deepEqual(await primaryButtons(page), ['Continue'], 'Generate is never the page’s primary action');
      await assertNoJargon(page, 'Path · not written yet');
      await assertLayout(page, 'Path · not written yet');
      await row(page, T1).getByTestId('generate').click();
      await waitState(page, T1, 'writing');
      assert.equal(await words(stateOf(page, T1)), 'Writing…');
      assert.equal(await row(page, T1).locator('.build-dot').count(), 1);
      assert.equal(await stateOf(page, T2).getAttribute('data-state'), 'none', 'only what was asked for is written');
      await assertNoJargon(page, 'Path · writing');
      f.release();
      await page.locator(`li.topic-node[data-topic="${T1}"] a.tn-title`).waitFor({ timeout: 20000 });
      assert.equal(await row(page, T1).getByTestId('lesson-state').count(), 0, 'Ready: a normal lesson row that opens');
      assert.deepEqual(f.calls.map((c) => [c.course, c.topics, c.provider, c.efforts]), [[SD, [T1], 'codex', { claude: 'high', codex: 'high' }]], 'the Settings provider and efforts are sent');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-generate: the path with mixed states, Generate this unit, and Try again after a failure', async () => {
  const f = await fakeBridge('ok', { gate: true, blocked: [LATER] }); // never released: the first lesson stays “Writing…”, the rest “Queued”
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup, viewport: { width: 1440, height: 1000 } });
  const { page } = s;
  try {
    await startCourse(page);
    const written = Object.keys(course.placements).find((t) => unitOf(t) === U && ROUTE.has(t) && statusOf(t) !== 'stub');
    if (written) await page.locator(`li.topic-node[data-topic="${written}"] a.tn-title`).waitFor();
    await waitState(page, LATER, 'failed');
    assert.equal(await words(stateOf(page, LATER)), 'Couldn’t write this lesson Try again');
    await page.locator(`[data-unit="${U}"] [data-testid="generate-unit"]`).click();
    const rest = UNWRITTEN.filter((t) => unitOf(t) === U);
    await waitState(page, rest[0], 'writing');
    for (const t of rest.slice(1)) assert.equal(await stateOf(page, t).getAttribute('data-state'), 'queued', t);
    assert.equal(await words(stateOf(page, rest[1])), 'Queued');
    assert.equal(await page.locator(`[data-unit="${U}"] [data-testid="generate-unit"]`).count(), 0, 'nothing left to ask for in this unit');
    assert.deepEqual(f.calls.at(-1).unit, U);
    await assertNoJargon(page, 'Path · mixed states');
    await assertLayout(page, 'Path · mixed states');
    await page.locator(`[data-unit="${U}"]`).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 220));
    await page.mouse.move(0, 0);
    await animationsDone(page);
    mkdirSync(join(SHOT, '..'), { recursive: true });
    await page.screenshot({ path: SHOT });
    await row(page, LATER).getByTestId('try-again').click();
    await waitState(page, LATER, 'queued');
    assert.equal(f.calls.at(-1).retry, true);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: a lesson that cannot be written shows Try again, which writes it', async () => {
  const f = await fakeBridge('lesson-fail-once', { gate: true });
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup });
  const { page } = s;
  const idle = watchRequests(page, app.base);
  try {
    await startCourse(page);
    await row(page, T1).getByTestId('generate').click();
    await waitState(page, T1, 'failed');
    await assertNoJargon(page, 'Path · failed');
    await row(page, T1).getByTestId('try-again').click();
    await waitState(page, T1, 'writing');
    await idle();
    f.release();
    await page.locator(`li.topic-node[data-topic="${T1}"] a.tn-title`).waitFor({ timeout: 20000 });
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: a usage limit shows Paused', async () => {
  const f = await fakeBridge('worker-quota', { step: 300 });
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup });
  const { page } = s;
  try {
    await startCourse(page);
    await row(page, T1).getByTestId('generate').click();
    await waitState(page, T1, 'paused');
    assert.equal(await words(stateOf(page, T1)), 'Paused · continues when your usage limit resets');
    await assertNoJargon(page, 'Path · paused');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

async function walkedPath(theme, setup) {
  const { progress: walked, model, E } = walkedProgress({ course: SD, learner: {}, until: (e, d, m) => { const c = nextTopics(m, e)[0]; return c && !m.info[c].stocked; } });
  const progress = withSkipped(walked, SD, ['system-design-tryit-sd-dns-routing']); // the hands-on task Next offers first is skipped for now (tryit.test.js covers it)
  const context = await app.browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  if (setup) await setup(context);
  await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(progress));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html#/preview/${SD}`);
  await startCourse(page);
  return { page, errors, upcoming: nextTopics(model, E)[0], close: () => context.close() };
}

test('S-generate: without the app running, Generate says how to start it, on Next, on a lesson and on a unit', async () => {
  const s = await walkedPath('light');
  const { page } = s;
  try {
    const next = page.getByTestId('path-next');
    assert.equal(await next.getByTestId('next-line').innerText(), 'Your next lesson isn’t written yet. Meanwhile, practice what you have learned.');
    assert.match(await next.getByTestId('continue').innerText(), /^Practice/);
    await next.getByTestId('next-generate').click();
    await next.getByTestId('gen-offline').waitFor();
    assert.equal(await next.getByTestId('gen-offline').innerText(), 'Start the Adhyayan app on your computer to write new lessons.');
    await row(page, T2).getByTestId('generate').click();
    await row(page, T2).getByTestId('gen-offline').waitFor();
    await page.locator(`[data-unit="${U}"] [data-testid="generate-unit"]`).click();
    await page.locator(`[data-unit="${U}"] .unit-head [data-testid="gen-offline"]`).waitFor();
    await assertNoJargon(page, 'Path · offline Generate');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: Next offers Generate for the unwritten next lesson; once written, Next opens it', async () => {
  const f = await fakeBridge('ok', { gate: true });
  const s = await walkedPath('light', f.setup);
  const { page, upcoming } = s;
  try {
    const next = page.getByTestId('path-next');
    await next.getByTestId('next-generate').click();
    await next.getByTestId('next-line').filter({ hasText: /^Your next lesson (is queued to be written|is being written)\. Meanwhile, practice what you have learned\.$/ }).waitFor();
    assert.equal(await next.getByTestId('next-generate').count(), 0);
    assert.deepEqual(f.calls.map((c) => c.topics), [[upcoming]]);
    f.release();
    await page.locator(`li.topic-node[data-topic="${upcoming}"] a.tn-title`).waitFor({ timeout: 20000 });
    assert.doesNotMatch(await page.locator('main, body').first().innerText(), /isn’t written yet|being written|queued to be written/, 'Next stops talking about writing once the lesson is there');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: an empty question bank keeps Add papers, which goes to the change box', async () => {
  const bank = { schema: 'adhy.section/1', id: `${SD}-asked`, course: SD, kind: 'question-bank', title: 'Asked in interviews', blurb: 'Questions candidates were asked before, grouped by round.', after: 'end', origin: 'default', created: '2026-11-18', status: 'empty', sets: [], questions: [] };
  const setup = async (context) => {
    await context.route('**/courses/index.json', async (route) => { const r = await route.fetch(); const idx = await r.json(); await route.fulfill({ response: r, json: { ...idx, sections: { ...(idx.sections || {}), [SD]: [bank.id] } } }); });
    await context.route(`**/courses/${SD}/sections/*.json`, (route) => route.fulfill({ json: bank }));
  };
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup });
  const { page } = s;
  try {
    await startCourse(page);
    assert.equal(await page.locator('[data-kind="question-bank"] [data-testid="generate"]').count(), 0, 'a bank needs your papers: no Generate');
    await page.getByTestId('add-papers').click();
    await page.waitForFunction(() => { const r = document.querySelector('[data-testid="change-box"]').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
    await assertNoJargon(page, 'Path · empty bank');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
