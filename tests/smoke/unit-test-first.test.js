// A due unit test comes before a new lesson (app/core/next.js), says why in one sentence, and is still offered on the
// unit's project after "Finish". The learner is walked until unit 1 is practised; on the test's day their practice is
// done, and the day is long enough that the plan also holds new lessons, which used to come first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, assertNoJargon, assertLayout, THEMES, WAIT_MS } from './harness.js';
import { EMB, openWith } from './state.js';
import { makeWalker } from '../../app/core/walk.js';
import { planDay } from '../../app/core/planner.js';
import { nextStep, isUnitTest } from '../../app/core/next.js';
import { unitReady } from '../../app/core/obligations.js';
import { dayIndex } from '../../app/core/cal.js';
import { loadCourse } from '../core/course-fixtures.js';

const UNIT = 'emb-u1-meaning';
const app = useApp();

function testDay() {
  const c = loadCourse(EMB);
  const today = dayIndex(Date.now());
  let target = null;
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, dev: 'smoke', learner: { execute: (plan, day) => plan.items.filter((it) => day !== target || it.kind === 'set').map((it) => ({ it, min: it.min })) } });
  let d = today;
  for (; d < today + 60 && unitReady(c.model, w.E, UNIT) == null; d++) w.studyDay(d);
  target = d + 1; // the day after the last lesson is practised
  w.studyDay(target, { D_day: 120 });
  const plan = planDay({ model: c.model, E: w.E, day: target, D_day: 120, admission: c.admission || null });
  const progress = { format: 'adhy.progress/1', device: 'smoke', seq: w.log.length, created: Date.now(), events: w.log, cards: {}, notes: {}, drafts: {}, settings: { theme: 'system', plain: false, clock_offset_days: target - today, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course: EMB, budgets: {} } };
  return { progress, plan };
}

test('the unit test is planned, and comes before a new lesson', () => {
  const { plan } = testDay();
  assert.ok(plan.items.some(isUnitTest));
  // (the writing is proven in this test now, so the plan itself opens the next unit only after it: a lesson is put beside it here)
  const open = [{ kind: 'learn', ref: 'emb-contrastive' }, ...plan.items.filter((it) => !['set', 'analysis'].includes(it.kind))];
  assert.ok(isUnitTest(nextStep(open)), 'the test, or its recap, comes first');
  assert.equal(nextStep([...open, { kind: 'review', ref: 'r' }]).kind, 'review', 'what is due for repetition stays ahead');
});

for (const theme of THEMES) {
  test(`unit test first (${theme}): home says so and why; the project keeps the button after Finish`, async () => {
    const { progress } = testDay();
    const s = await openWith(app, theme, '#/', progress, { viewport: { width: 1440, height: 900 } });
    const { page } = s;
    try {
      await page.getByTestId('continue-card').waitFor({ timeout: WAIT_MS });
      // the unit's own project is offered first; the unit test can be taken from there, before and after "Finish"
      assert.match(await page.getByTestId('next-line').innerText(), /^Next: Project · /);
      await page.getByTestId('continue').click();
      await page.getByTestId('project').waitFor();
      await page.getByTestId('project-test').waitFor();
      await page.getByTestId('project-finish').click();
      await page.getByTestId('project-done').waitFor();
      await page.getByTestId('project-test').waitFor();

      await page.evaluate(() => { location.hash = '#/'; });
      await page.getByTestId('continue-card').waitFor();
      assert.match(await page.getByTestId('next-line').innerText(), /^Next: (Unit test|Quick recap before your test)/);
      assert.match(await page.getByTestId('next-why').innerText(), /^You have been through every lesson of .+, so its test comes now, before you start a new lesson\.$/);
      await assertNoJargon(page, 'home');
      await assertLayout(page, 'home');
      await page.getByTestId('continue').click();
      await page.waitForFunction(() => /#\/(test|revision)\//.test(location.hash));
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}
