// A unit's project: the learner writes their answer, it is kept, the good answer stays closed until then, and Finish
// is remembered. The fixture's capstone gets a title, a good answer and a checklist on the way to the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, readJson, THEMES } from './harness.js';

const C = 'embeddings-semantic-search';
const U = 'emb-u3-scale';
const unit = readJson(`courses/${C}/units/${U}.json`);
const CAPSTONE = { ...unit.capstone, title: 'Plan the search', answer_md: 'Start from the number of vectors.\n\n1. Then size the index:\n\n   ```python\n   size = 4 * 768\n   ```\n\n```mermaid\nflowchart TD\n  A["Query"] --> B["Index"]\n```\n', checklist: ['You said how many vectors there are.', 'You named one thing you gave up.'] };
const setup = (context) => context.route(new RegExp(`/courses/${C}/units/${U}\\.json$`), (r) => r.fulfill({ json: { ...unit, capstone: CAPSTONE } }));

const app = useApp();

for (const theme of THEMES) {
  test(`project (${theme}): write, keep across a reload, compare, finish`, async () => {
    const { page, errors, close } = await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup });
    try {
      await page.getByTestId('project').waitFor();
      assert.equal(await page.locator('h1').innerText(), 'Plan the search');
      assert.equal(await page.getByTestId('project-compare-open').count(), 0, 'the good answer starts closed');
      assert.equal(await page.getByTestId('project-compare').isDisabled(), true, 'nothing written yet');
      await assertNoJargon(page, 'the project');
      await assertLayout(page, 'the project');

      const answer = 'one line\n    indented  twice\n';
      await page.getByTestId('project-answer').fill(answer);
      await page.waitForTimeout(600);
      await page.reload();
      await page.getByTestId('project-answer').waitFor();
      assert.equal(await page.getByTestId('project-answer').inputValue(), answer, 'kept, spacing and all');

      await page.getByTestId('project-compare').click();
      await page.getByTestId('project-compare-open').waitFor();
      assert.equal(await page.locator('[data-testid="project-compare-open"] pre').count(), 1, 'an indented code fence is a code block');
      const svg = page.locator('[data-testid="project-compare-open"] .concept-map svg');
      assert.equal(await svg.getAttribute('aria-label'), 'Diagram: Query to Index', 'the diagram is drawn, and said');
      assert.equal(await page.locator('[data-testid="project-compare-open"] .concept-map rect').count(), 2);
      await page.getByTestId('project-checklist').locator('input').first().check();

      await page.getByTestId('project-finish').click();
      await page.getByTestId('project-done').waitFor();
      await page.reload();
      await page.getByTestId('project-done').waitFor();
      assert.equal(await page.getByTestId('project-checklist').locator('input').first().isChecked(), true);
      assertNoErrors(errors, 'the project');
    } finally { await close(); }
  });

  test(`project (${theme}): it can be finished without opening the answer, or left for later`, async () => {
    const { page, errors, close } = await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup });
    try {
      await page.getByTestId('project-later').click();
      await page.waitForFunction(() => !location.hash.includes('/project') && !location.hash.startsWith('#/next'));
      await page.evaluate((h) => { location.hash = h; }, `#/c/${C}/u/${U}/project`);
      await page.getByTestId('project-finish').click();
      await page.getByTestId('project-done').waitFor();
      assertNoErrors(errors, 'leaving and finishing');
    } finally { await close(); }
  });
}
