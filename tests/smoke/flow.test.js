// The flow lesson page (app/views/flow.js, app/views/turns.js) on the fixture lesson sd-cache-basics: the guess and
// the answer, the steps one at a time, a wrong then a right try, "Show me" after two misses, the points to remember,
// the practice button, the place kept across a reload, "Show the whole lesson", and a phone-width layout.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, resize, routeDone, readJson, THEMES } from './harness.js';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const STEPS = ['example', 'try', 'explain', 'worked'];

const steps = (page) => page.locator('[data-testid="flow-step"]');
const step = (page, n) => page.locator(`[data-testid="flow-step"][data-step="${n}"]`);
// The fixture lesson has no practice items yet. For the practice button, this browser is served the lesson with a
// three-question exit ticket: sd-ip-addresses' exit items, renamed and pointed at the cache lesson's ideas. The files
// on disk are unchanged.
const CACHE_KCS = readJson('atlas/topics/sd-cache-basics/topic.json').kcs.map((k) => k.id);
const EXIT = readJson('atlas/topics/sd-ip-addresses/items.json').filter((x) => x.use === 'exit')
  .map((x, i) => ({ ...x, id: `sd-cache-basics/exit-${i + 1}`, family: `sd-cache-basics-exit-${i + 1}`, topic: 'sd-cache-basics', kcs: [CACHE_KCS[i % CACHE_KCS.length]] }));
async function withExitTicket(context) {
  await context.route('**/atlas/topics/sd-cache-basics/items.json', (route) => route.fulfill({ json: EXIT }));
  await context.route('**/atlas/topics/sd-cache-basics/topic.json', async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, json: { ...(await r.json()), exit_ticket: EXIT.map((x) => x.id) } });
  });
}
const isPrimary = (loc) => loc.evaluate((b) => b.classList.contains('primary'));

async function checkScreen(page, where) {
  await assertNoJargon(page, where);
  const p = await primaryButtons(page);
  assert.ok(p.length <= 1, `${where}: ${p.length} primary buttons: ${p.join(' | ')}`);
}

for (const theme of THEMES) {
  describe(`flow lesson · ${theme}`, () => {
    test('guess, answer, steps one at a time, a wrong then a right try, Show me, the recap, the place kept, practice', async () => {
      const s = await openScreen(app, theme, ROUTE);
      const { page } = s;
      try {
        const root = page.locator('[data-testid="lesson"][data-flow]');
        await root.waitFor();
        assert.equal(await root.getAttribute('data-topic'), 'sd-cache-basics');
        assert.equal(await page.locator('.jumps').count(), 0, 'no jump chips: a progress rail instead');
        assert.match(await page.locator('.fl-head .kicker').innerText(), /· about \d+ min$/i, 'the lesson’s own reading time, not the topic’s');
        assert.equal(await page.locator('.fl-rail .progress-segs i').count(), STEPS.length + 2, 'one segment for the opening, one per step, one for the recap');
        assert.equal(await steps(page).count(), 0, 'only the opening at first');
        assert.equal(await page.getByTestId('flow-answer').count(), 0, 'the answer waits for the guess');
        assert.equal(await page.getByTestId('flow-continue').count(), 0);
        assert.equal(await isPrimary(page.getByTestId('lesson-practice')), false, 'practice is not the primary action before the recap');
        assert.equal(await page.locator('[data-block-id][data-content]').count() >= 2, true, 'blocks keep their tutor wrappers');
        await checkScreen(page, 'opening');

        // the guess: never marked wrong
        const guess = page.getByTestId('flow-guess');
        await guess.locator('input[type=range]').fill('3');
        await page.getByTestId('guess-lock').click();
        await page.getByTestId('flow-answer').waitFor();
        assert.equal(await guess.getAttribute('data-state'), 'locked');
        assert.match(await guess.locator('.fl-compare').innerText(), /Your guess\s+3\.0 ms\s+The answer\s+1\.5 ms/i);
        assert.equal(await guess.locator('.fl-mark.no, .wrong').count(), 0, 'a guess is never styled as wrong');

        // step 1: an example with its diagram, scoped to the step's numbered list
        const cont = page.getByTestId('flow-continue');
        assert.match(await page.locator('.fl-next').innerText(), /The first read misses, the second hits/);
        assert.equal(await isPrimary(cont), true);
        await cont.click();
        await step(page, 1).waitFor();
        assert.equal(await step(page, 1).getAttribute('data-kind'), 'example');
        assert.ok(await step(page, 1).evaluate((el) => el.hasAttribute('data-diagram-scope')));
        await step(page, 1).locator('.dg-card').waitFor();
        assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-testid="flow-step"]')?.dataset.step), '1', 'focus moves to the new step');

        // step 2: the chips turn. Until it is tried, Continue reads "Skip this one" and is not the primary action.
        await cont.click();
        await step(page, 2).waitFor();
        assert.equal(await cont.innerText(), 'Skip this one');
        assert.equal(await step(page, 2).locator('.fl-step-kicker').count(), 0, 'a try step leaves “Your turn” to its card');
        assert.equal(await isPrimary(cont), false);
        const chips = step(page, 2).getByTestId('turn');
        assert.equal(await chips.getAttribute('data-form'), 'pick');
        assert.equal(await chips.getAttribute('data-state'), 'idle');
        assert.equal(await chips.getByTestId('turn-check').isDisabled(), true, 'Check waits for a pick');
        for (const id of ['a', 'c']) await chips.locator(`[data-option="${id}"]`).click();
        assert.equal(await chips.locator('[data-option="a"]').getAttribute('aria-pressed'), 'true');
        const chip = await chips.locator('[data-option="a"]').boundingBox();
        assert.ok(chip.height >= 44, `a chip is ${chip.height}px tall`);
        const rows = (els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size;
        assert.equal(await chips.locator('.fl-chip').evaluateAll(rows), 1, 'ten short chips sit in one row on a desktop');
        const widths = () => chips.locator('.fl-chip').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
        const before = await widths();
        assert.equal(new Set(before).size, 1, 'the chips are equal columns');
        await chips.getByTestId('turn-check').click();
        assert.deepEqual(await widths(), before, 'a marked chip keeps its width');
        assert.equal(await chips.getAttribute('data-state'), 'wrong');
        assert.match(await chips.locator('.fl-fb').innerText(), /^You found 1 of 4, and 1 pick is not one of them\./);
        assert.doesNotMatch(await step(page, 2).innerText(), /Not quite|Incorrect|Wrong|Oops/i);
        assert.match(await chips.locator('[data-option="c"]').innerText(), /not one of them/, 'a cross comes with words');
        assert.equal(await chips.getByTestId('turn-show').count(), 0, 'Show me only after two misses');
        assert.equal(await cont.innerText(), 'Continue', 'after a try, Continue');
        assert.equal(await isPrimary(cont), true);
        await chips.getByTestId('turn-again').click();
        assert.equal(await chips.getAttribute('data-state'), 'idle');
        assert.equal(await chips.locator('[data-option="a"]').getAttribute('aria-pressed'), 'true', 'what was right is kept');
        assert.equal(await chips.locator('[data-option="c"]').getAttribute('aria-pressed'), 'false', 'what was not is cleared');
        for (const id of ['b', 'd', 'g']) await chips.locator(`[data-option="${id}"]`).click();
        await chips.getByTestId('turn-check').click();
        assert.equal(await chips.getAttribute('data-state'), 'right');
        assert.match(await chips.locator('.fl-fb').innerText(), /^Right\.\s+Only the first read of each key misses/);
        await checkScreen(page, 'chips turn');

        // step 3: explain, with the chart
        await cont.click();
        await step(page, 3).waitFor();
        assert.equal(await step(page, 3).getAttribute('data-kind'), 'explain');
        await step(page, 3).locator('.dg-card[data-kind="chart"]').waitFor();

        // step 4: the worked example, finished by the learner (a fill turn): two misses, then Show me
        await cont.click();
        await step(page, 4).waitFor();
        assert.match(await page.locator('.fl-next').innerText(), /Points to remember/);
        await step(page, 4).getByRole('button', { name: 'Show all' }).click();
        const fill = step(page, 4).getByTestId('turn');
        assert.equal(await fill.getAttribute('data-form'), 'fill');
        for (const wrong of ['9', '1.1']) {
          await fill.locator('select').selectOption(wrong);
          await fill.getByTestId('turn-check').click();
          assert.equal(await fill.getAttribute('data-state'), 'wrong');
          if (wrong === '9') { assert.equal(await fill.getByTestId('turn-show').count(), 0); await fill.getByTestId('turn-again').click(); }
        }
        await fill.getByTestId('turn-show').click();
        assert.equal(await fill.getAttribute('data-state'), 'shown');
        assert.equal(await fill.locator('select').inputValue(), '10', 'Show me fills in the answer');
        assert.match(await fill.locator('.fl-fb').innerText(), /The answer\s+2,000 ÷ 200 = 10/i);

        // the recap
        assert.equal(await page.getByTestId('go-deeper').count(), 0, 'Go deeper waits for the recap');
        await cont.click();
        const recap = page.getByTestId('flow-recap');
        await recap.waitFor();
        assert.equal(await page.getByTestId('flow-continue').count(), 0);
        assert.equal(await isPrimary(page.getByTestId('lesson-practice')), true, 'practice is the primary action once the recap is reached');
        assert.match(await recap.innerText(), /Think of your answer, then look\./);
        await page.getByTestId('recap-show').click();
        assert.equal(await recap.getAttribute('data-state'), 'shown');
        assert.match(await recap.innerText(), /In one line[\s\S]*cache hit[\s\S]*Watch out[\s\S]*ten times fewer reads[\s\S]*hit ratio = hits/i);
        assert.equal(await recap.locator('.fl-points li').count(), 3);
        await page.getByTestId('go-deeper').waitFor();
        await checkScreen(page, 'recap');
        const rail = await page.getByTestId('flow-rail').boundingBox();
        const bar = await page.locator('.topbar').boundingBox();
        assert.ok(Math.abs(rail.y - (bar.y + bar.height)) <= 2, `the rail stays under the top bar (rail ${rail.y}, top bar ends ${bar.y + bar.height})`);
        assert.equal((await page.getByTestId('flow-rail').innerText()).trim(), '6 / 6');
        assert.equal((await page.locator('.fl-rail .progress-segs i.done').count()), STEPS.length + 2);

        // the place is kept
        await page.reload();
        await root.waitFor();
        await page.getByTestId('flow-recap').waitFor();
        assert.equal(await steps(page).count(), STEPS.length);
        assert.deepEqual(await steps(page).evaluateAll((els) => els.map((e) => e.dataset.kind)), STEPS);
        assert.equal(await page.getByTestId('flow-guess').getAttribute('data-state'), 'locked');
        assert.deepEqual(await page.getByTestId('turn').evaluateAll((els) => els.map((e) => e.dataset.state)), ['right', 'shown']);
        assert.equal(await page.getByTestId('flow-recap').getAttribute('data-state'), 'shown');

        // practice still works, and leaves the lesson
        await page.getByTestId('lesson-practice').click();
        await page.waitForFunction(() => !location.hash.includes('/t/sd-cache-basics'));
        await routeDone(page);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('a lesson with practice: “Practice · N problems” is quiet until the recap, then the primary action, and opens the practice', async () => {
      const s = await openScreen(app, theme, ROUTE, { setup: withExitTicket });
      const { page } = s;
      try {
        await page.locator('[data-testid="lesson"][data-flow]').waitFor();
        const practice = page.getByTestId('lesson-practice');
        await page.waitForFunction(() => /^Practice · \d+ problems?$/.test(document.querySelector('[data-testid="lesson-practice"]')?.innerText.trim() || ''));
        assert.equal(await isPrimary(practice), false, 'quiet before the recap');
        await page.getByTestId('guess-skip').click();
        for (let i = 0; i < STEPS.length + 1; i++) {
          assert.equal(await isPrimary(practice), false, `quiet at part ${i}`);
          await page.getByTestId('flow-continue').click();
        }
        await page.getByTestId('flow-recap').waitFor();
        assert.equal(await isPrimary(practice), true, 'the primary action once the recap is reached');
        assert.deepEqual(await primaryButtons(page), [], 'nothing on the page competes with it');
        await practice.click();
        await page.waitForFunction(() => !location.hash.includes('/t/sd-cache-basics'));
        await routeDone(page);
        assert.match(await page.evaluate(() => location.hash), /^#\/(practice\/topic|check)\/system-design\/sd-cache-basics\b/, 'it opens the lesson’s practice (its exit ticket first)');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Show the whole lesson opens everything, One step at a time goes back; the practice button works before the recap; 390 px', async () => {
      const s = await openScreen(app, theme, ROUTE);
      const { page } = s;
      try {
        await page.locator('[data-testid="lesson"][data-flow]').waitFor();
        await page.getByTestId('guess-skip').click();
        assert.equal(await page.getByTestId('flow-guess').getAttribute('data-state'), 'skipped');
        assert.match(await page.getByTestId('flow-guess').innerText(), /Your guess\s+Skipped/i);
        const all = page.getByTestId('flow-show-all');
        assert.equal(await all.innerText(), 'Show the whole lesson');
        await all.click();
        assert.equal(await all.getAttribute('aria-pressed'), 'true');
        assert.equal(await steps(page).count(), STEPS.length);
        assert.equal(await page.getByTestId('flow-recap').getAttribute('data-state'), 'shown');
        await page.getByTestId('go-deeper').waitFor();
        assert.equal(await page.getByTestId('flow-continue').count(), 0);
        assert.equal(await page.getByTestId('turn').count(), 2);
        await checkScreen(page, 'whole lesson');
        await resize(page, { width: 390, height: 844 });
        await assertLayout(page, 'whole lesson @390');
        await checkScreen(page, 'whole lesson @390');
        const seg = await step(page, 2).locator('.fl-chip').first().boundingBox();
        assert.ok(seg.height >= 44);
        assert.equal(await step(page, 2).locator('.fl-chip').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size), 2, 'two rows of five on a phone');
        await resize(page, { width: 1280, height: 900 });
        assert.equal(await all.innerText(), 'One step at a time');
        await all.click();
        assert.equal(await steps(page).count(), 0, 'back to where the learner was');
        assert.equal(await page.getByTestId('flow-continue').count(), 1);
        await page.getByTestId('lesson-practice').click();
        await page.waitForFunction(() => !location.hash.includes('/t/sd-cache-basics'));
        await routeDone(page);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
