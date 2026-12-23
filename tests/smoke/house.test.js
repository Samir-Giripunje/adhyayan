// The House: home, a unit's room and the street, on a course with no drawn house (the plain building stands in), and
// the keyboard and reduced motion (LOOK.md 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, THEMES } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const started = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });

for (const theme of THEMES) {
  test(`home, room and street by keyboard (${theme})`, async () => {
    const { progress } = started();
    const s = await openWith(app, theme, '#/', progress, { viewport: { width: 1440, height: 900 } });
    const { page } = s;
    await page.getByTestId('home').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.look), 'house');
    await page.getByTestId('continue').waitFor();
    assert.match(await page.getByTestId('next-line').innerText(), /\S/);

    // the list of all units opens, takes the keyboard and closes with Escape
    await page.getByTestId('all-units').click();
    await page.getByTestId('all-units-list').waitFor();
    await page.waitForFunction(() => !!document.activeElement.closest('[data-testid="all-units-list"]'));
    await page.keyboard.press('Escape');
    await page.getByTestId('all-units-list').waitFor({ state: 'detached' });

    // a window of the plain building is a button: Enter goes into that unit's room
    const win = page.locator('.pb-win').first();
    await win.focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('room').waitFor();
    assert.ok(await page.locator('.lk-row').count() > 1, 'the room lists its lessons');

    await page.evaluate(() => { location.hash = '#/street'; });
    await page.getByTestId('street').waitFor();
    assert.ok(await page.getByTestId('house').count() >= 2);
    assertNoErrors(s.errors.filter((e) => !/status of 404/.test(e)));
    await s.close();
  });
}

test('reduced motion: nothing flies or fades in', async () => {
  const { progress } = started();
  const s = await openWith(app, THEMES[0], '#/', progress);
  await s.page.emulateMedia({ reducedMotion: 'reduce' });
  await s.page.getByTestId('home').waitFor();
  const t = await s.page.evaluate(() => [...document.querySelectorAll('.hs-diya, .hs-over, .hs-full')].map((e) => parseFloat(getComputedStyle(e).transitionDuration)));
  assert.ok(t.every((x) => x < 0.05), `durations: ${t}`);
  await s.close();
});

test('a first visit stands on the street, with the goal box', async () => {
  const s = await openScreen(app, THEMES[0], '#/');
  await s.page.getByTestId('home-first').waitFor();
  assert.equal(await s.page.locator('h1').count(), 1);
  assert.ok(await s.page.getByTestId('house').count() >= 2);
  assertNoErrors(s.errors.filter((e) => !/status of 404/.test(e)));
  await s.close();
});
