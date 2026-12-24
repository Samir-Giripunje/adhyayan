// The pictures in the style guide. On the lesson page: desk-pictures.test.js.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, resize, THEMES } from './harness.js';

const app = useApp();

describe('lesson diagrams', () => {
  const theme = THEMES[THEMES.length - 1];
  test('the style guide shows every diagram kind', async () => {
    const s = await openScreen(app, theme, '?dev=1#/dev/kit');
    try {
      await s.page.locator('#sg-diagram').scrollIntoViewIfNeeded();
      assert.deepEqual(await s.page.locator('#sg-diagram [data-testid="sg-diagram"]').evaluateAll((els) => els.map((e) => e.dataset.kind)), ['flow', 'architecture', 'sequence', 'chart', 'memory', 'image']);
      assert.equal(await s.page.locator('#sg-diagram [data-testid="compare-visual"]').count(), 1);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

test('a picture with steps of any kind never has the step bar over its first lines, at any step, on either laptop width', async () => {
  const s = await openScreen(app, THEMES[0], '?dev=1#/dev/kit');
  try {
    const cards = s.page.locator('#sg-diagram .dg-card');
    await cards.first().waitFor();
    const kinds = new Set();
    for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1280, height: 480 }]) {
      await resize(s.page, vp);
      for (let c = 0; c < await cards.count(); c++) {
        const card = cards.nth(c);
        if (!(await card.getByTestId('dg-play').count())) continue;
        await card.getByTestId('dg-play').click();
        await card.getByTestId('dg-playbar').waitFor();
        kinds.add(await card.getAttribute('data-kind'));
        for (let step = 0; step < 4; step++) {
          const top = await card.evaluate((e) => e.getBoundingClientRect().top + scrollY);
          for (const off of [vp.height - 200, vp.height - 340, vp.height / 2, 90]) {
            await s.page.evaluate((y) => scrollTo(0, y), top - off);
            await s.page.waitForTimeout(80);
            const over = await card.evaluate((e) => { const b = e.querySelector('.dg-play').getBoundingClientRect(), st = e.querySelector('.dg-stage').getBoundingClientRect(); return st.top < 58 ? 0 : Math.min(b.bottom, st.top + 112, st.bottom) - Math.max(b.top, st.top); });
            assert.ok(over <= 0.5, `${await card.getAttribute('data-kind')} step ${step + 1} at ${vp.width}×${vp.height}, ${off}: the bar lies ${over}px over the top of the picture`);
          }
          const next = card.getByTestId('dg-next');
          if (!(await next.isEnabled())) break;
          await next.click();
        }
        await card.locator('[data-testid="dg-playbar"] button').last().click();
      }
    }
    assert.ok(kinds.has('memory') && kinds.has('sequence'), [...kinds].join());
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
