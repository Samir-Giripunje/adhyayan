// Home, a unit, the finished lesson and the street in a real browser, in both looks: one set of parts drawn by each
// look (tests/smoke/pages-guard.js), one next thing on every page, the look switch by keyboard and remembered, and
// reduced motion holds when the look changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, THEMES } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { pagesGuard, partsIn } from './pages-guard.js';

const app = useApp();
const LOOKS = ['house', 'code'];
// Parts that only hold others or mark a place: nothing to draw.
// pg-progress holds the steps and pg-trail the way back: Code gives them a band and a row of their own, the House
// lets what is in them stand by itself.
const PLAIN = ['pg-page', 'pg-world', 'pg-over', 'pg-in', 'pg-side', 'pg-go', 'pg-ways-end', 'pg-points', 'pg-unseen', 'pg-wide', 'pg-frontdoor', 'pg-min', 'pg-progress', 'pg-trail'];
// the three laptop sizes every page is checked at
const SIZES = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }];
const SIZE = SIZES[0];
// a line under each lesson of the unit, as courses give them (content field `line`), so the rows are seen with it
const LINES = ['See where matching words misses what you meant.', 'Describe meaning with numbers a computer can compare.', 'Measure how close two meanings point, with `cosine`.', 'Find the nearest meanings in a pile of notes.'];
const withLines = (context) => context.route('**/units/emb-u1-meaning.json', async (route) => {
  const unit = await (await route.fetch()).json();
  unit.topics.forEach((t, i) => { t.line = LINES[i % LINES.length]; });
  await route.fulfill({ json: unit });
});
const started = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });

async function look(page, id) {
  await page.getByTestId(`bar-look-${id}`).click();
  await page.waitForFunction((l) => document.documentElement.dataset.look === l, id);
  // with motion, the page turns over to the other look: wait until the turn is over
  await page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((a) => a.effect?.pseudoElement?.startsWith('::view-transition')).map((a) => a.finished.catch(() => {}))));
  await page.waitForTimeout(80);
}

for (const theme of THEMES) for (const size of SIZES) {
  test(`every page in both looks: drawn, said, one next thing (${theme}, ${size.width}×${size.height})`, { timeout: 120000 }, async () => {
    const s = await openWith(app, theme, '#/', started().progress, { viewport: size, setup: withLines });
    const { page } = s;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('continue-card').waitFor();
    const unit = await page.locator('.pg-into').getAttribute('href');
    const pages = [['home', '#/', 'continue-card'], ['unit', unit, 'room'], ['finished', `#/lamp/${EMB}/emb-features`, 'finished'], ['street', '#/street', 'street'], ['course', `#/c/${EMB}`, 'path'],
      ...['courses', 'progress', 'notes', 'problems', 'settings'].map((t) => [`you, ${t}`, `#/you/${t}`, `you-${t}`, t === 'courses'])];
    await page.evaluate(async () => {
      const store = await import('/app/store.js');
      store.setNote('one', 'Close in **meaning** is close in space.', { title: 'What an embedding is' });
      store.emit('doubt', { id: 'd1', text: 'Why a cosine and not a distance?', ctx: { beatTitle: 'Close or far' }, answer: 'It asks only for the direction.', topic: 'emb-features', mocked: true });
      store.emit('doubt', { id: 'd2', text: 'What is a dimension?', ctx: { beatTitle: 'Numbers' }, answer: 'One of the numbers.', topic: 'emb-features', mocked: true });
      store.emit('doubt_resolve', { doubt: 'd2', by: 'self', topic: 'emb-features' });
    });
    for (const [name, hash, id, leads = true] of pages) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.getByTestId(id).first().waitFor();
      const parts = {};
      for (const l of LOOKS) {
        await look(page, l);
        await page.waitForTimeout(400);
        const found = await page.evaluate(pagesGuard, { plain: PLAIN, leads });
        assert.deepEqual(found, [], `${name}, ${l}, ${theme}:\n  ${found.join('\n  ')}`);
        parts[l] = await page.evaluate(partsIn);
      }
      assert.deepEqual(parts.code, parts.house, `${name}: both looks are made of the same parts`);
    }
    assertNoErrors(s.errors.filter((e) => !/status of 404/.test(e)));
    await s.close();
  });
}

for (const theme of THEMES) test(`his program on home: Run runs it as the lesson page does; the card shows what it printed, the main card the names it left; every code well reads (${theme})`, { timeout: 120000 }, async () => {
  const s = await openWith(app, theme, '#/', started().progress, { viewport: SIZES[1] });
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => { const f = await import('/app/files.js'); await f.makeFile('report.py', '# three days\nmon = 450\ntue = 510\nprint("Total:", mon + tue)\n'); });
  await page.reload();
  await page.getByTestId('continue-card').waitFor();
  await look(page, 'code');
  const card = page.locator('.pg-file[data-file="report.py"]');
  // before a run: its first whole lines in colour, and no names anywhere: nothing is made up
  await card.locator('.pg-file-code .cm-number').first().waitFor();
  assert.equal(await page.locator('.pg-names').count(), 0);
  assert.match(await page.locator('.pg-peek').innerText(), /report\.py[\s\S]*mon = 450/);
  await page.getByTestId('run-report.py').click();
  await card.locator('.pg-file-out[data-is="printed"]').waitFor({ timeout: 60000 });
  assert.match(await card.locator('.pg-file-out').innerText(), /printed one line when you ran it just now[\s\S]*Total: 960/);
  assert.deepEqual(await page.locator('.pg-names dt').allInnerTexts(), ['mon', 'tue']);
  assert.deepEqual(await page.locator('.pg-names dd').allInnerTexts(), ['450', '510']);
  for (const l of LOOKS) {
    await look(page, l);
    assert.deepEqual(await page.evaluate(pagesGuard, { plain: PLAIN }), [], `home with a run, ${l}, ${theme}`);
  }
  const unit = await page.locator('.pg-into').getAttribute('href');
  // the finished lesson shows under What you made what it printed
  await page.evaluate((h) => { location.hash = h; }, `#/lamp/${EMB}/emb-features`);
  await page.getByTestId('made-printed').waitFor();
  assert.match(await page.getByTestId('made-printed').innerText(), /It printed, when you ran it just now:\s*Total: 960/);
  // with his file and its run, every page in both looks: each piece of code stands out from its ground
  for (const [hash, id] of [[`#/lamp/${EMB}/emb-features`, 'finished'], [unit, 'room'], ['#/street', 'street']]) {
    if (!hash) continue;
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.getByTestId(id).first().waitFor();
    for (const l of LOOKS) {
      await look(page, l);
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(pagesGuard, { plain: PLAIN }), [], `${id} with his file and a run, ${l}, ${theme}`);
    }
    await look(page, 'code');
  }
  await page.evaluate(() => { location.hash = '#/'; });
  // the run is kept for the file as it stands; a changed file has no run to show
  await page.reload();
  await page.getByTestId('continue-card').waitFor();
  await look(page, 'code');
  await card.locator('.pg-file-out[data-is="printed"]').waitFor();
  await page.evaluate(async () => { const f = await import('/app/files.js'); const was = await f.readFile('report.py'); await f.saveFile('report.py', 'mon = 1\n', { base: was.hash }); });
  await page.reload();
  await page.getByTestId('continue-card').waitFor();
  await look(page, 'code');
  await card.locator('.pg-file-out[data-is="lines"]').waitFor();
  assert.equal(await page.locator('.pg-names').count(), 0);
  assertNoErrors(s.errors.filter((e) => !/status of 404/.test(e)));
  await s.close();
});

test('the look switch: by keyboard, in settings, remembered after a reload, and no view transition when motion is reduced', { timeout: 60000 }, async () => {
  const s = await openWith(app, THEMES[0], '#/', started().progress, { viewport: SIZE });
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('continue-card').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.look), 'house', 'old progress, with no look in it, opens in the House');
  await page.evaluate(() => { window.turns = 0; const vt = document.startViewTransition?.bind(document); if (vt) document.startViewTransition = (f) => { window.turns++; return vt(f); }; });
  await page.getByTestId('bar-look-house').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.documentElement.dataset.look === 'code');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'bar-look-code', 'the key goes with the choice');
  assert.equal(await page.evaluate(() => window.turns), 0, 'no view transition when motion is reduced');
  await page.reload();
  await page.getByTestId('continue-card').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.look), 'code', 'the look is remembered');
  await page.evaluate(() => { location.hash = '#/you/settings'; });
  await page.getByTestId('look-setting').waitFor();
  await page.getByTestId('set-look-house').click();
  await page.waitForFunction(() => document.documentElement.dataset.look === 'house');
  assert.equal(await page.getByTestId('bar-look-house').getAttribute('aria-checked'), 'true', 'the bar and settings say the same');
  assertNoErrors(s.errors.filter((e) => !/status of 404/.test(e)));
  await s.close();
});

test('a first visit in Code: the street of programs, with the goal box and one lit key', { timeout: 60000 }, async () => {
  const s = await openScreen(app, THEMES[0], '#/', { viewport: SIZE });
  const { page } = s;
  await page.getByTestId('home-first').waitFor();
  await look(page, 'code');
  const found = await page.evaluate(pagesGuard, { plain: PLAIN });
  assert.deepEqual(found, [], found.join('\n'));
  assert.ok(await page.getByTestId('house').count() >= 2);
  await s.close();
});

test('the guard bites: a part a look forgets, words it hides, a second lit key and code that cannot be read are all found', { timeout: 60000 }, async () => {
  const s = await openWith(app, THEMES[0], '#/', started().progress, { viewport: SIZE });
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('continue-card').waitFor();
  await look(page, 'code');
  await page.evaluate(() => {
    const st = document.head.appendChild(document.createElement('style'));
    st.textContent = ':root[data-look="code"] .pg-where { display: none !important }';
    document.querySelector('.pg-hello').classList.add('pg-forgotten');
    document.querySelector('.pg-into').classList.add('lk-key', 'lit');
    // a code well by day that kept the day's colours: dark blue on near-black
    document.querySelector('.pg-lead').insertAdjacentHTML('afterend', '<pre style="background:#0a0d0e"><code><span style="color:#1d4e89">print</span></code></pre>');
  });
  const found = await page.evaluate(pagesGuard, { plain: PLAIN });
  assert.ok(found.some((f) => /pg-where is not shown/.test(f)), found.join('\n'));
  assert.ok(found.some((f) => /pg-forgotten is not drawn/.test(f)), found.join('\n'));
  assert.ok(found.some((f) => /2 next things/.test(f)), found.join('\n'));
  assert.ok(found.some((f) => /code “print” is [0-9.]+ to 1 on its ground/.test(f)), found.join('\n'));
  await s.close();
});
