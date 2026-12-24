// What stands round every page, in both looks: the bar, the menu, Ask Diya, an address that leads nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, animationsDone } from './harness.js';

const app = useApp();

const LOOKS = ['house', 'code'];
const inWindow = async (loc, what) => {
  await loc.waitFor();
  await animationsDone(loc.page());
  const { box, w, h } = { box: await loc.boundingBox(), ...await loc.evaluate(() => ({ w: innerWidth, h: innerHeight })) };
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= w + 1 && box.y + box.height <= h + 1, `${what} is inside the window: ${JSON.stringify(box)}`);
};

const said = {};
for (const look of LOOKS) {
  test(`${look}: the bar, its menu, Ask Diya and an address that leads nowhere`, async () => {
    const s = await openScreen(app, 'dark', '#/you/courses', { look });
    const { page } = s;
    try {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.look), look);
      const bar = page.locator('.topbar');
      assert.ok((await bar.boundingBox()).height <= 60, 'one line');
      assert.match((await page.getByTestId('streak-chip').innerText()).replace(/\s+/g, ' '), /0 days.*0 XP/);

      await page.getByTestId('you-btn').click();
      await inWindow(page.locator('.you-pop'), 'the menu');
      const words = await page.locator('.you-pop > a').allInnerTexts();
      await page.evaluate(() => { location.hash = '#/library'; });
      await page.locator('.you-pop').waitFor({ state: 'detached' });

      await page.getByTestId('ask-fab').click();
      const panel = page.getByTestId('tutor-panel');
      await inWindow(panel, 'Ask Diya');
      assert.equal(await panel.locator('.btn.primary').count(), 0, 'Send is quiet until something is asked');
      const starters = await panel.locator('.suggest .chip').allInnerTexts();
      await panel.locator('.suggest .chip').first().click();
      await panel.locator('.msg.ai .md').first().waitFor();
      await panel.getByRole('tab', { name: /Asked before \(1\)/ }).click();
      await panel.locator('.log-item').first().waitFor();
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });

      await page.evaluate(() => { location.hash = '#/nowhere/at/all'; });
      const nowhere = page.getByTestId('nowhere');
      await nowhere.waitFor();
      assert.match(await nowhere.innerText(), /Nothing here/);
      assert.match(await nowhere.innerText(), /#\/nowhere\/at\/all/, 'it says which address');
      assert.equal(await page.locator('.lk-key.lit').count(), 1);
      await nowhere.locator('.lk-key.lit').click();
      await nowhere.waitFor({ state: 'detached' });

      // a lesson has its own bar: the app's lies behind it, out of the Tab key's reach
      await page.evaluate(() => { location.hash = '#/c/embeddings-semantic-search/t/emb-features'; });
      await page.locator('.d-page[data-ready]').waitFor();
      assert.equal(await page.evaluate(() => { const brand = document.querySelector('.topbar .brand'); brand.focus(); return document.activeElement === brand; }), false);
      said[look] = { words, starters };
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}
test('both looks say the same', () => { assert.deepEqual(said.house, said.code); });
