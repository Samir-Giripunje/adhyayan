// A due unit test comes before a new lesson (app/core/next.js), says why in one sentence, and is still offered on the
// unit's project after "Finish". The learner is walked until unit 1 is practised; on the test's day their practice is
// done, and the day is long enough that the plan also holds new lessons, which used to come first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, assertNoJargon, assertLayout, THEMES, WAIT_MS } from './harness.js';
import { EMB, openWith, testDay } from './state.js';
import { planDay } from '../../app/core/planner.js';
import { nextStep, isUnitTest } from '../../app/core/next.js';

const app = useApp();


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
