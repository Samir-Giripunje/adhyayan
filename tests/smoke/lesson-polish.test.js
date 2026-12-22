// The screen lesson, on a laptop, on the demo served in place of sd-cache-basics' topic.json: body text between and after
// a screen's blocks reads as the text above them does; "Previous" in the step bar goes back one screen of the lesson and,
// on the first, names where it leaves to; and a stepped picture's question opens where it can be seen, above the step bar.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertLayout } from './harness.js';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { picturesTopic } from '../../app/core/demo-pictures.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const serve = (topic) => (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: topic }));
const TEXT = () => {
  const t = structuredClone(demoScreens(flowLesson()));
  const s = t.screens[0];
  s.blocks = [{ type: 'code', lang: 'text', code: 'GET /products/42' }, { type: 'prose', md: 'This request is **the one** that was slow.' }];
  t.parts = screenParts(t);
  return t;
};

describe('lesson polish', () => {
  for (const width of [1440, 1280]) {
    test(`text after code, Previous one screen back, and where it leaves to (${width})`, async () => {
      const s = await openScreen(app, 'light', ROUTE, { setup: serve(TEXT()), viewport: { width, height: 800 } });
      const { page } = s;
      try {
        await page.getByTestId('recall-skip').click();
        const one = page.locator('section[data-screen="s-the-slow-page"]');
        await one.waitFor();
        // the text block: the same column, width and size as the screen's own text
        const [md, block] = await one.locator('.fl-text').evaluateAll((els) => els.slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), getComputedStyle(e.querySelector('p')).fontSize]; }));
        assert.deepEqual(block, md);
        assert.match(await one.locator('.sc-b-prose').innerText(), /This request is the one that was slow\./);
        await assertLayout(page, 'screen 1');

        // on screen 1 (after the recall) Previous goes to the recall, then leaves, saying where to
        await page.getByTestId('screen-continue').click();
        const two = page.locator('section[data-screen="s-hit-or-miss"]');
        await two.waitFor();
        const prev = page.getByTestId('screen-prev');
        await prev.click();
        await page.waitForFunction(() => Math.abs(document.querySelector('[data-screen="s-the-slow-page"]').getBoundingClientRect().top) < 250);
        assert.match(page.url(), /t\/sd-cache-basics/, 'still in the lesson');
        await prev.click();
        await page.waitForFunction(() => document.querySelector('[data-testid="recall"]').getBoundingClientRect().top > 0);
        const leave = page.getByTestId('step-prev');
        await leave.waitFor();
        assert.match(await leave.innerText(), /\S+: \S+|Unit test|project/i, 'it names where it goes');
        assert.equal(await prev.count(), 0);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  }

  test('a stepped picture opens its question above the step bar', async () => {
    const t = picturesTopic(flowLesson());
    const s = await openScreen(app, 'light', ROUTE, { setup: serve(t), viewport: { width: 1440, height: 800 } });
    const { page } = s;
    try {
      await page.getByTestId('flow-show-all').click();
      const pic = page.locator('figure#dg-default-made-once');
      await pic.getByTestId('dg-next-line').evaluate((e) => e.scrollIntoView({ block: 'end' }));
      const q = pic.getByTestId('dg-pause');
      for (let i = 0; i < 12 && !(await q.count()); i++) await pic.getByTestId('dg-next-line').click();
      await q.waitFor();
      await page.waitForFunction(() => {
        const r = document.querySelector('.dg-pause').getBoundingClientRect(), bar = document.querySelector('.stepbar').getBoundingClientRect();
        return r.top >= 0 && r.bottom <= bar.top + 1;
      });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
