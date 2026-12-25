// A page opened by its address before any course was chosen (the test's result page came up empty in such a profile).
import { test } from 'node:test';
import { useApp, assertNoErrors, WAIT_MS } from './harness.js';
import { openWith, testDay } from './state.js';

const app = useApp();
const chosenNone = (progress) => ({ ...progress, settings: { ...progress.settings, course: null } });

for (const hash of ['#/practice/halfway/nothing']) {
  test(`${hash} with no course chosen stands, without an error`, async () => {
    const { progress } = testDay();
    const s = await openWith(app, 'light', hash, chosenNone(progress), { viewport: { width: 1280, height: 800 } });
    try {
      await s.page.locator('h1, [data-testid="page-loading"]').first().waitFor({ timeout: WAIT_MS });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}
