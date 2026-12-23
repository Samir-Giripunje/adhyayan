// The flow lesson page (app/views/flow.js, app/views/turns.js) on the fixture lesson sd-cache-basics: the guess and
// the answer, the steps one at a time, a wrong then a right try, "Show me" after two misses, the points to remember,
// the practice button, the place kept across a reload, "Show the whole lesson", and a phone-width layout.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, resize, routeDone, readJson, THEMES } from './harness.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const STEPS = ['example', 'try', 'explain', 'worked'];

const steps = (page) => page.locator('[data-testid="flow-step"]');
const step = (page, n) => page.locator(`[data-testid="flow-step"][data-step="${n}"]`);
// The fixture lesson has no practice items yet. For the practice button, this browser is served the lesson with a
// three-question exit ticket: sd-ip-addresses' exit items, renamed and pointed at the cache lesson's ideas. The files
// on disk are unchanged.
const CACHE_KCS = flowLesson().kcs.map((k) => k.id);
const EXIT = readJson('atlas/topics/sd-ip-addresses/items.json').filter((x) => x.use === 'exit')
  .map((x, i) => ({ ...x, id: `sd-cache-basics/exit-${i + 1}`, family: `sd-cache-basics-exit-${i + 1}`, topic: 'sd-cache-basics', kcs: [CACHE_KCS[i % CACHE_KCS.length]] }));
// Every page here is served the frozen flow lesson (tests/fixtures/lessons) in place of the topic on disk, so a
// rewrite of the live topic changes nothing.
const serveFlow = (context, over = {}) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: { ...flowLesson(), ...over } }));
async function withExitTicket(context) {
  await context.route('**/atlas/topics/sd-cache-basics/items.json', (route) => route.fulfill({ json: EXIT }));
  await serveFlow(context, { exit_ticket: EXIT.map((x) => x.id) });
}
// Focus moves in an effect, just after the paint.
async function focused(loc, what) {
  await loc.evaluate((el) => new Promise((ok) => { const t0 = performance.now(); (function poll() { if (el === document.activeElement || performance.now() - t0 > 2000) ok(); else requestAnimationFrame(poll); })(); }));
  assert.ok(await loc.evaluate((el) => el === document.activeElement), what);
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
      const s = await openScreen(app, theme, ROUTE, { setup: (context) => serveFlow(context) });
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
        assert.match(await chips.locator('.fl-fb').innerText(), /^You picked 1 of the 4 right ones\. One of your picks does not belong\./);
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
        await focused(chips.locator('.fl-fb'), 'after Check, focus moves to the feedback');
        assert.equal(await chips.locator('.fl-fb-slot').getAttribute('aria-live'), 'polite', 'and the feedback is announced');
        await checkScreen(page, 'chips turn');

        // step 3: explain, with the chart
        await cont.click();
        await step(page, 3).waitFor();
        assert.equal(await step(page, 3).getAttribute('data-kind'), 'explain');
        await step(page, 3).locator('.dg-card[data-kind="chart"]').waitFor();

        // step 4: the worked example, finished by the learner (a fill turn): two misses, then Show me
        await cont.click();
        await step(page, 4).waitFor();
        assert.doesNotMatch(await page.locator('.fl-next').innerText(), /Next|Points to remember/i, 'the next title stays hidden while the turn is open (APP-FIXES-8 item 16)');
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
        await focused(fill.locator('.fl-fb'), 'after Show me, focus moves to the answer');
        assert.equal(await fill.locator('select').inputValue(), '10', 'Show me fills in the answer');
        assert.match(await fill.locator('.fl-fb').innerText(), /The answer\s+2,000 ÷ 200 = 10/i);
        assert.match(await page.locator('.fl-next').innerText(), /Next\s+Points to remember/i, 'once the turn is answered, the next title shows');

        // the recap
        assert.equal(await page.getByTestId('go-deeper').count(), 0, 'Go deeper waits for the recap');
        await cont.click();
        const recap = page.getByTestId('flow-recap');
        await recap.waitFor();
        assert.equal(await page.getByTestId('flow-continue').count(), 0);
        assert.equal(await isPrimary(page.getByTestId('lesson-practice')), true, 'practice is the primary action once the recap is reached');
        assert.match(await recap.innerText(), /Think of your answer, then look\./);
        await page.getByTestId('recap-show').focus();
        await page.keyboard.press('Enter');
        // it opens on the next frame: a learner cannot tell, a test on a busy machine can
        await page.locator('[data-testid="flow-recap"][data-state="shown"]').waitFor();
        await focused(page.getByTestId('recap-points'), 'focus moves to the points');
        assert.equal(await page.getByTestId('recap-points').getAttribute('role'), 'region');
        assert.equal(await page.getByTestId('recap-points').getAttribute('aria-label'), 'The points');
        assert.match(await recap.innerText(), /hit ratio[\s\S]*Watch out[\s\S]*ten times fewer reads[\s\S]*hit ratio = hits/i);
        assert.doesNotMatch(await recap.innerText(), /In one line/i, 'the points do not repeat the answer the page already shows');
        assert.equal(await recap.getByTestId('recap-line').count(), 0);
        assert.equal(await recap.locator('.fl-points li').count(), 3);
        await page.getByTestId('go-deeper').waitFor();
        await checkScreen(page, 'recap');
        const rail = await page.getByTestId('flow-rail').boundingBox();
        const bar = await page.locator('.topbar').boundingBox();
        assert.ok(Math.abs(rail.y - (bar.y + bar.height)) <= 2, `the rail stays under the top bar (rail ${rail.y}, top bar ends ${bar.y + bar.height})`);
        assert.equal((await page.getByTestId('flow-rail').innerText()).trim(), 'Part 6 of 6');
        assert.equal(await page.locator('.fl-rail [role="progressbar"]').getAttribute('aria-label'), 'Lesson progress: part 6 of 6');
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

    test('a lesson with practice: “Practice this lesson · N problems” is quiet until the recap, then the primary action, and opens the practice', async () => {
      const s = await openScreen(app, theme, ROUTE, { setup: withExitTicket });
      const { page } = s;
      try {
        await page.locator('[data-testid="lesson"][data-flow]').waitFor();
        const practice = page.getByTestId('lesson-practice');
        await page.waitForFunction(() => /^Practice this lesson · \d+ problems?$/.test(document.querySelector('[data-testid="lesson-practice"]')?.innerText.trim() || ''));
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
      const s = await openScreen(app, theme, ROUTE, { setup: (context) => serveFlow(context) });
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
        // back to the lesson after leaving it early: what was not reached is still to be read
        await page.goto(`${app.base}/index.html${ROUTE}`);
        await page.locator('[data-testid="lesson"][data-flow]').waitFor();
        assert.equal(await page.getByTestId('flow-recap').count(), 0, 'the lesson is not counted as read');
        assert.equal(await page.getByTestId('flow-continue').count(), 1);
        assert.equal(await page.getByTestId('flow-guess').getAttribute('data-state'), 'skipped', 'and keeps what the learner did');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}

// The lesson as the browser gets it, changed (variant) after a place is saved: the saved place meets new content.
const TOPIC = flowLesson();
const HTTP = 'GET /users/42 HTTP/1.1\nHost: api.example.com\nAccept: application/json';
const VARIANTS = {
  same: (t) => t,
  // the guess's answer moves; the chips turn becomes a single pick with links and glossary terms in its choices; a new
  // last step shows a raw request
  revised: (t) => ({
    ...t,
    hook: { ...t.hook, guess: { ...t.hook.guess, spec: { ...t.hook.guess.spec, answer: 2 } } },
    flow: [
      t.flow[0],
      { ...t.flow[1], turn: { ...t.flow[1].turn, spec: { options: [
        { id: 'a', md: 'A [[cache]] hit, see [the notes](https://example.com/notes)', correct: true },
        { id: 'b', md: 'A **miss**' }, { id: 'c', md: 'Neither' } ] } } },
      t.flow[2], t.flow[3],
      { id: 's-raw-request', kind: 'explain', title: 'A raw request', md: 'This is what the browser sends.', block: { type: 'code', lang: 'http', code: HTTP } },
    ],
  }),
  shorter: (t) => ({ ...t, flow: t.flow.slice(0, 2), recap: { ...t.recap, ask: 'Why is the second `GET /logo.png` a hit?' } }),
};
async function serveVariant(page, which) {
  await page.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: VARIANTS[which.v](structuredClone(TOPIC)) }));
}

describe('flow lesson · a saved place against changed content', () => {
  test('worked reveal survives the whole lesson and a reload; changed turns start fresh; the place is clamped; choices hold no controls; a raw request is a plain code box', async () => {
    const which = { v: 'same' };
    const s = await openScreen(app, 'light', ROUTE, { setup: (context) => serveVariant(context, which) });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-flow]').waitFor();
      await page.getByTestId('flow-guess').locator('input[type=range]').fill('3');
      await page.getByTestId('guess-lock').click();
      const cont = page.getByTestId('flow-continue');
      await cont.click();
      await cont.click();
      const chips = step(page, 2).getByTestId('turn');
      for (const id of ['a', 'b', 'd', 'g']) await chips.locator(`[data-option="${id}"]`).click();
      await chips.getByTestId('turn-check').click();
      assert.equal(await chips.getAttribute('data-state'), 'right');
      await cont.click();
      await cont.click();

      // the worked example's own reveal: one step, then the whole lesson and back, then a reload
      const worked = step(page, 4);
      const revealed = () => worked.locator('.worked-steps:not(.worked-last) > li').count();
      await worked.getByRole('button', { name: /^Reveal step 1 of 2/ }).click();
      assert.equal(await revealed(), 1);
      const all = page.getByTestId('flow-show-all');
      await all.click();
      assert.equal(await revealed(), 2, 'the whole lesson shows every worked step');
      assert.equal(await worked.getByTestId('turn').count(), 1, 'and the worked step’s turn');
      await all.click();
      assert.equal(await revealed(), 1, 'one step at a time goes back to where the learner was');
      await page.reload();
      await worked.waitFor();
      assert.equal(await revealed(), 1, 'a reload keeps it');
      await worked.getByRole('button', { name: /^Reveal step 2 of 2/ }).click();
      const fill = worked.getByTestId('turn');
      await fill.locator('select').selectOption('9');
      await page.reload();
      await fill.waitFor();
      assert.equal(await fill.locator('select').inputValue(), '9', 'a chosen but unchecked answer comes back with its turn in view');

      // the lesson changes under the saved place
      which.v = 'revised';
      await page.reload();
      await worked.waitFor();
      assert.equal(await page.getByTestId('flow-guess').getAttribute('data-state'), 'idle', 'a changed guess starts fresh');
      const pick = step(page, 2).getByTestId('turn');
      assert.equal(await pick.getAttribute('data-state'), 'idle', 'a changed turn starts fresh, never “Right.” on a new question');
      assert.equal(await pick.locator('[aria-pressed="true"]').count(), 0);
      assert.equal(await pick.locator('.opt-btn a, .opt-btn button, .opt-btn [tabindex]').count(), 0, 'no link or term button inside a choice');
      assert.match(await pick.locator('[data-option="a"]').innerText(), /A cache hit, see the notes/);
      assert.equal(await pick.locator('[data-option="b"] strong').count(), 1, 'formatting stays');
      assert.equal(await fill.locator('select').inputValue(), '9', 'an unchanged turn keeps its answer');
      assert.equal(await steps(page).count(), 4, 'the place is kept by step');
      assert.doesNotMatch(await page.locator('.fl-next').innerText(), /A raw request/, 'a fresh turn hides the next title (APP-FIXES-8 item 16)');
      await cont.click();
      const req = step(page, 5);
      await req.waitFor();
      assert.equal(await req.locator('.code-block .code-bar span').first().innerText(), 'HTTP');
      assert.equal(await req.locator('.code-block pre code').innerText(), HTTP, 'the request is shown as written');
      assert.equal(await req.locator('.code-block pre code *').count(), 0, 'no highlighting');
      assert.equal((await page.getByTestId('flow-rail').innerText()).trim(), 'Part 6 of 7');

      // a shorter lesson: the place is clamped to the parts there are
      which.v = 'shorter';
      await page.reload();
      await page.getByTestId('flow-recap').waitFor();
      assert.equal(await steps(page).count(), 2);
      assert.equal(await page.getByTestId('flow-recap').getAttribute('data-state'), 'asked');
      assert.equal(await page.locator('.fl-recap-ask code').innerText(), 'GET /logo.png', 'the recap question shows code as code');
      assert.doesNotMatch(await page.locator('.fl-recap-ask').innerText(), /`/);
      assert.equal((await page.getByTestId('flow-rail').innerText()).trim(), 'Part 4 of 4');
      assert.equal(await page.locator('.fl-rail .progress-segs i').count(), 4);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('flow lesson · output turns', () => {
  test('an output turn compares the prediction with the stated output and never runs the code', async () => {
    const s = await openScreen(app, 'light', '?dev=1#/dev/kit');
    const { page } = s;
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    try {
      const kit = page.locator('#sg-flow');
      await kit.waitFor();
      const out = kit.locator('[data-testid="turn"][data-form="output"]');
      assert.ok(await out.count() >= 2);
      assert.deepEqual([...new Set(await out.evaluateAll((els) => els.map((e) => e.dataset.state)))].sort(), ['idle', 'right']);
      assert.deepEqual([...new Set(await kit.locator('[data-testid="turn"]').evaluateAll((els) => els.map((e) => e.dataset.state)))].sort(), ['idle', 'right', 'shown', 'wrong'], 'every saved state the style guide shows survives the check on saved values');
      assert.equal(await page.getByTestId('turn-run').count(), 0, 'no Run it');
      assert.doesNotMatch(await kit.innerText(), /Run it|Starting Python/);
      const typed = out.filter({ has: page.locator('textarea') }).first();
      await typed.locator('textarea').fill('wrong guess');
      await typed.getByTestId('turn-check').click();
      assert.equal(await typed.getAttribute('data-state'), 'wrong');
      assert.equal(asked.filter((u) => /py-worker|pyodide/.test(u)).length, 0, 'nothing that runs code is loaded');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
