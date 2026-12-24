import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, ROOT, THEMES } from './harness.js';
import { fakeBridge as bridgeFor, closeBridges } from './fake-bridge.js';
import { CONTENT } from '../content.mjs';

const SD = 'system-design';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const course = rj(join(CONTENT, 'courses', SD, 'course.json'));
const UNITS = course.stages.flatMap((s) => s.units);
const ROUTE = new Set(course.committed_route.topics);
const statusOf = (t) => rj(join(CONTENT, 'atlas', 'topics', t, 'topic.json')).status;
const UNWRITTEN = Object.entries(course.placements).filter(([t]) => ROUTE.has(t) && statusOf(t) === 'stub').sort((a, b) => UNITS.indexOf(a[1].unit) - UNITS.indexOf(b[1].unit) || a[1].order - b[1].order).map(([t]) => t);
const unitOf = (t) => course.placements[t].unit;
const [T1] = UNWRITTEN;
const U = unitOf(T1);

const app = useApp();
const open = [];
after(() => closeBridges(open));

const words = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim();
const fakeBridge = (mode = 'ok', o = {}) => bridgeFor(app, open, SD, { mode, from: 'sd-http', ...o });

// A lesson not written yet is not on the path. Its unit ends with one quiet line saying how many are being written,
// with a way to ask for them; a unit with nothing written yet is counted in the line at the end of the course.
const row = (page, t) => page.locator(`li.topic-node[data-topic="${t}"]`);
const written = (t) => (page) => page.locator(`li.topic-node[data-topic="${t}"] a.tn-title`).waitFor({ timeout: 30000 });
const line = (page, unit = U) => page.locator(`[data-testid="more-line"][data-unit="${unit}"]`);
const lineSays = (page, re, unit = U) => line(page, unit).filter({ hasText: re }).waitFor({ timeout: 20000 });
const ask = (page, unit = U) => line(page, unit).getByTestId('generate-unit').click();
const IN_U = UNWRITTEN.filter((t) => unitOf(t) === U);

async function startCourse(page) {
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
  await page.getByTestId('view-outline').click().catch(() => {});
}

for (const theme of THEMES) {
  test(`S-generate (${theme}): lessons not written yet are one quiet line; asking writes them, with the Settings choice, and they appear`, async () => {
    const f = await fakeBridge('ok', { gate: true });
    const s = await openScreen(app, theme, `#/preview/${SD}`, { setup: f.setup, viewport: { width: 1440, height: 1000 } });
    const { page } = s;
    try {
      await page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('tutor', 'codex'); m.flush(); });
      await startCourse(page);
      await lineSays(page, new RegExp(`${IN_U.length} more lessons? (is|are) being written\\.`));
      assert.equal(await row(page, T1).count(), 0, 'an unwritten lesson is not a step');
      assert.equal(await page.getByText('Not written yet').count(), 0);
      assert.deepEqual(await primaryButtons(page), ['Continue'], 'asking is never the page’s primary action');
      await assertNoJargon(page, 'Path · lessons still to come');
      await assertLayout(page, 'Path · lessons still to come');
      await ask(page);
      await lineSays(page, /Writing now…/);
      await assertNoJargon(page, 'Path · writing');
      f.release();
      await written(T1)(page);
      assert.deepEqual(f.calls.map((c) => [c.course, c.unit, c.provider, c.efforts]), [[SD, U, 'codex', { claude: 'high', codex: 'high' }]], 'the Settings provider and efforts are sent');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-generate: a lesson that cannot be written says so, and Try again writes it', async () => {
  const f = await fakeBridge('lesson-fail-once');
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup });
  const { page } = s;
  try {
    await startCourse(page);
    await ask(page);
    await lineSays(page, /Writing didn’t work last time\./);
    assert.equal(await words(line(page).getByTestId('generate-unit')), 'Try again');
    await assertNoJargon(page, 'Path · failed');
    await ask(page);
    await line(page).waitFor({ state: 'detached', timeout: 30000 });
    assert.equal(f.calls.at(-1).retry, true);
    await written(T1)(page);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: a usage limit shows as paused', async () => {
  const f = await fakeBridge('worker-quota', { step: 300 });
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup });
  const { page } = s;
  try {
    await startCourse(page);
    await ask(page);
    await lineSays(page, /Writing is paused\. It will continue when your limit resets\./);
    await assertNoJargon(page, 'Path · paused');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-generate: without the app running, asking says how to start it', async () => {
  const s = await openScreen(app, 'light', `#/preview/${SD}`);
  const { page } = s;
  try {
    await startCourse(page);
    await ask(page);
    await line(page).getByTestId('gen-offline').waitFor();
    assert.equal(await line(page).getByTestId('gen-offline').innerText(), 'Start the Adhyayan app on your computer to write new lessons.');
    await assertNoJargon(page, 'Path · offline Generate');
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
    // the bank stands at the end of the course and has its own page; its key leads to the box with the cursor in it
    await page.locator('[data-testid="course-section"][data-kind="question-bank"] a').click();
    await page.getByTestId('add-papers').click();
    await page.waitForFunction(() => { const r = document.querySelector('[data-testid="change-box"]')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.top < innerHeight; });
    await assertNoJargon(page, 'Path · empty bank');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
