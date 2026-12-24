// The style guide shows every picture and tool of the lessons. (In a lesson: desk-pictures.test.js.)
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, animationsDone } from './harness.js';

const app = useApp();

describe('lesson pictures and widgets', () => {
  test('the style guide shows every new picture and widget, in both themes, with no errors', async () => {
    for (const theme of ['light', 'dark']) {
      const s = await openScreen(app, theme, '?dev=1#/dev/kit', { viewport: { width: 1440, height: 900 } });
      const { page } = s;
      try {
        const kit = page.locator('#sg-pictures');
        await kit.waitFor();
        for (const id of ['sg-mem-table', 'sg-mem-grid', 'sg-mem-default', 'sg-traceback', 'sg-traceback-lines', 'sg-faults', 'sg-queue', 'sg-ring']) {
          const el = kit.getByTestId(id);
          await el.scrollIntoViewIfNeeded();
          assert.ok((await el.boundingBox()).height > 120, `${theme}: ${id} renders`);
        }
        assert.equal(await kit.locator('.qs-svg path').count() > 0, true);
        // memory pictures in plain words: Names and Values over the columns, "your script" for the module's frame
        assert.deepEqual(await kit.getByTestId('sg-mem-table').locator('.dg-colhead').allTextContents(), ['Names', 'Values']);
        assert.ok((await kit.getByTestId('sg-mem-default').locator('.dg-fname').allTextContents()).includes('your script'));
        assert.equal(await kit.locator('.dg-fname', { hasText: /^global$/ }).count(), 0);
        assert.equal(await kit.locator('.hr-key').count(), 12);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    }
  });
});
