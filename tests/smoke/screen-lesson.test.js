// The screen lesson (app/views/screens.js) on a laptop, on the demo (app/core/demo-screens.js) served in place of
// sd-cache-basics' topic.json; the files on disk are unchanged. Quick recall before screen 1; a guess and its reveal;
// a columns screen and a wrong pick that explains itself once, then a second turn that opens once the first is
// answered (then); typed numbers (unreadable text, a common wrong answer, 2k); "know this already?" jumping ahead with
// the screens in between folded and still answerable; a code cell whose test runs on every variant against the
// solution (the app's own Pyodide); the end of part 1 with its own points to remember, stopping, and coming back to
// part 2 with "Last time" and the carried answers; system tabs remembered across lessons; an open answer with its
// pushback, rubric and model answer; carried answers shown again; a stepped picture that stops once with a note;
// everything back after a reload. Then the tutor check
// of an open answer through a real bridge with a fake provider (no AI provider is called).
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, animationsDone, learnerText } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const servers = [];
after(() => Promise.all(servers.map((s) => new Promise((r) => { s.closeAllConnections(); s.close(r); }))));
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const DEMO = demoScreens(flowLesson());
const PY = 60000;
const serveDemo = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: DEMO }));
const LAPTOP = { width: 1440, height: 900 };

const screen = (page, id) => page.locator(`section[data-testid="screen"][data-screen="${id}"]`);
const turnIn = (loc) => loc.locator('[data-testid="turn"]').first();
const pick = async (t, id) => { await t.locator(`[data-option="${id}"]`).click(); await t.getByTestId('turn-check').click(); };
const cont = (page) => page.getByTestId('screen-continue');
const box = (loc) => loc.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, r: b.right }; });

async function look(page, where) {
  await animationsDone(page);
  await assertNoJargon(page, where);
  const p = await primaryButtons(page);
  assert.ok(p.length <= 1, `${where}: ${p.length} primary buttons: ${p.join(' | ')}`);
  await assertLayout(page, where);
}

describe('screen lessons', () => {
  test('recall, screens one at a time, typed answers, skipping ahead, a cell checked on every variant, sittings, system tabs, an open answer; all kept', async () => {
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serveDemo, viewport: LAPTOP });
    const { page } = s;
    try {
      const lesson = page.locator('[data-testid="lesson"][data-screens]');
      await lesson.waitFor();
      assert.equal(await lesson.getAttribute('data-format'), 'design-walkthrough');
      // the header's minutes are the topic's est_min, as the course page shows them
      assert.match(await page.locator('.fl-head .kicker').innerText(), new RegExp(`· about ${DEMO.est_min} min · 2 parts$`, 'i'));
      assert.equal(await page.getByTestId('screen').count(), 0, 'the recall comes first');
      await look(page, 'recall');

      // the reading column is about 700px on a 1440 laptop
      const col = await box(page.locator('.sc-recall .block-wrap').first());
      assert.ok(col.w >= 660 && col.w <= 720, `recall column ${col.w}px`);

      // recall: never marked; answer one, skip the other, then start
      const rc = page.getByTestId('recall-turn');
      assert.equal(await rc.count(), 2);
      assert.match(await rc.first().innerText(), /Recall · no marks/i);
      await rc.first().locator('[data-option="a"]').click();
      await rc.first().getByTestId('guess-lock').click();
      assert.match(await rc.first().innerText(), /Your guess[\s\S]*The answer/i);
      await rc.nth(1).getByTestId('guess-skip').click();
      await page.getByTestId('recall-start').click();

      // screen 1: a guess, then its reveal
      const s1 = screen(page, 's-the-slow-page');
      await s1.waitFor();
      assert.equal(await s1.getByTestId('screen-after').count(), 0, 'the reveal waits for the guess');
      assert.equal(await cont(page).getAttribute('data-skip'), '', 'a screen with something to do: Skip this one');
      await s1.locator('[data-option="b"]').click();
      await s1.getByTestId('guess-lock').click();
      await s1.getByTestId('screen-after').waitFor();
      await cont(page).click();

      // screen 2: columns side by side; a wrong pick explains itself once, under the option
      const s2 = screen(page, 's-hit-or-miss');
      await s2.waitFor();
      // side by side once the blocks have settled in
      await page.waitForFunction(() => { const [a, b] = [...document.querySelectorAll('[data-screen="s-hit-or-miss"] .sc-columns > .block-wrap')].map((e) => e.getBoundingClientRect()); return a && b && Math.abs(a.top - b.top) < 2 && b.left > a.right; }, null, { timeout: 5000 });
      assert.ok((await box(s2.locator('.sc-columns'))).w > 1000, 'side-by-side cases use the wide width');
      const t2 = turnIn(s2);
      assert.equal(await s2.getByTestId('screen-then').count(), 0, 'the second turn waits for the first');
      await pick(t2, 'a');
      const why = 'The cache was checked first, and that took 1 ms too.';
      assert.equal(await t2.locator('.opt-why').innerText(), why);
      // the option's own reason is the feedback: no box repeating it, no generic "Have another look" beside it (only
      // a screen reader hears "Not this one" and the reason)
      assert.equal(await t2.locator('.fl-fb.wrong').count(), 0, 'no feedback box under an option that explains itself');
      assert.equal(await t2.getByTestId('turn-wrong').getAttribute('data-own-reason'), '');
      assert.doesNotMatch(await learnerText(page), /Have another look/);
      await t2.getByTestId('turn-again').click();
      await pick(t2, 'b');
      assert.equal(await t2.getAttribute('data-state'), 'right');
      // then: the second turn opens under the first, with its own reveal once answered
      const th = s2.getByTestId('screen-then');
      await th.waitFor();
      const t2b = turnIn(th);
      assert.match(await t2b.innerText(), /^Now this/i);
      assert.equal(await cont(page).getAttribute('data-skip'), '', 'the open second turn is still to do');
      assert.equal(await s2.getByTestId('screen-then-after').count(), 0);
      await t2b.getByTestId('typed-number').fill('23');
      await t2b.getByTestId('turn-check').click();
      assert.match(await t2b.getByTestId('turn-wrong').innerText(), /The miss pays for the cache check too/);
      await t2b.getByTestId('turn-again').click();
      await t2b.getByTestId('typed-number').fill('24 ms');
      await t2b.getByTestId('turn-check').click();
      assert.equal(await t2b.getAttribute('data-state'), 'right');
      assert.match(await s2.getByTestId('screen-then-after').innerText(), /The one miss takes 21 of the 24 ms/);
      assert.equal(await cont(page).getAttribute('data-skip'), null, 'both turns answered: Continue');
      await look(page, 'a columns screen with a second turn');
      await cont(page).click();

      // screen 3: a typed number with a unit; unreadable text says so; a common wrong answer brings its reason
      const s3 = screen(page, 's-hit-ratio');
      await s3.waitFor();
      const t3 = turnIn(s3);
      const typed = t3.getByTestId('typed-number');
      await typed.fill('1,5');
      await t3.getByTestId('typed-unreadable').waitFor();
      assert.equal(await t3.getByTestId('turn-check').isDisabled(), true);
      await typed.fill('25');
      await typed.press('Enter');
      assert.equal(await t3.getAttribute('data-state'), 'wrong');
      assert.match(await t3.getByTestId('turn-wrong').innerText(), /Not quite\.\s+That is the share of misses\./);
      await t3.getByTestId('turn-again').click();
      await typed.fill('75 %');
      await t3.getByTestId('turn-check').click();
      assert.equal(await t3.getAttribute('data-state'), 'right');

      // "know this already?": pass the check, jump to screen 6; screens 4 and 5 fold, one tap from open
      await s3.getByTestId('skip-open').click();
      const sk = s3.getByTestId('skip-turn');
      await sk.getByTestId('typed-number').fill('80');
      await sk.getByTestId('typed-number').press('Enter');
      await s3.getByTestId('skip-ahead').click();
      const s6 = screen(page, 's-count-in-code');
      await s6.waitFor();
      assert.equal(await page.getByTestId('screen-skipped').count(), 2);
      const folded = page.locator('[data-testid="screen-skipped"][data-screen="s-what-reaches-the-db"]');
      await folded.locator(':scope > summary').click();
      const t5 = turnIn(folded);
      await t5.getByTestId('typed-number').fill('2k');
      await t5.getByTestId('turn-check').click();
      assert.equal(await t5.getAttribute('data-state'), 'right', '2k reads as 2,000');
      await folded.getByTestId('screen-after').waitFor();

      // screen 6, wide: the code cell beside its output; its test compares the learner's ratio with the solution's
      // on the data shown and on each variant, so typing in 0.5 (right for the data shown) fails on another data set
      const cell = s6.getByTestId('code-cell');
      assert.ok((await box(cell)).w > 1000, 'a wide screen uses the wide width');
      const [ed, below] = [await box(cell.locator('.cc-editor')), await box(cell.locator('.cc-below'))];
      assert.ok(below.x >= ed.r, 'the output sits beside the code');
      const setLine = (n, text) => cell.locator('.CodeMirror').evaluate((el, [k, t]) => { const cm = el.CodeMirror; cm.replaceRange(t, { line: k, ch: 0 }, { line: k, ch: cm.getLine(k).length }, '+input'); }, [n, text]);
      await setLine(7, 'ratio = 0.5');
      await cell.getByTestId('cell-run').click();
      const verdict = cell.getByTestId('cell-verdict');
      await verdict.waitFor({ timeout: PY });
      assert.match(await verdict.innerText(), /With data set \d of 3, one check did not pass: ratio is hits out of all reads\./);
      await setLine(7, 'ratio = hits / len(reads)');
      await cell.getByTestId('cell-run').click();
      await cell.locator('[data-testid="cell-verdict"][data-state="right"]').waitFor({ timeout: PY });
      await look(page, 'a wide screen with a code cell');

      // the last screen of part 1 ends with the end of the part in place of Continue: stop here, come back to part 2
      assert.equal(await cont(page).count(), 0);
      const end = page.getByTestId('sitting-end');
      await end.waitFor();
      assert.match(await end.innerText(), /End of part 1 of 2/i);
      // the part's own points to remember close it: think of the answer, then show them
      const sr = page.locator('[data-testid="sitting-recap"][data-sitting="1"]');
      const card = sr.getByTestId('sitting-recap-card');
      assert.equal(await card.getAttribute('data-state'), 'asked');
      assert.match(await card.innerText(), /Remember from part 1[\s\S]*A read misses\. What does the database see\?/i);
      assert.ok((await box(sr)).y < (await box(end)).y, 'the recap sits above the end of the part');
      await card.getByTestId('recap-show').click();
      assert.match(await card.getByTestId('recap-points').innerText(), /The database sees only the misses\.[\s\S]*Watch out[\s\S]*Leaving out the 1 ms check/i);
      await look(page, 'the end of a sitting');
      await page.getByTestId('sitting-stop').click();
      await page.waitForFunction(() => /#\/c\/system-design$/.test(location.hash));
      await page.goto(`${app.base}/index.html${ROUTE}`);
      await lesson.waitFor();
      const last = page.getByTestId('last-time');
      await last.waitFor();
      assert.match(await last.innerText(), /Part 2 of 2\s+Design a cache[\s\S]*Last time[\s\S]*A hit costs 1 ms[\s\S]*Database load at a 90% hit ratio\s+2k reads\/s/i);
      assert.equal(await page.getByTestId('sitting-done').count(), 1, 'part 1 folds');
      assert.equal(await page.locator('[data-testid="sitting-done"]').evaluate((d) => d.open), false);
      // part 1 keeps both of screen 2's answers and its shown recap
      await page.locator('[data-testid="sitting-done"] > summary').click();
      assert.equal(await turnIn(screen(page, 's-hit-or-miss').getByTestId('screen-then')).getAttribute('data-state'), 'right');
      assert.equal(await page.locator('[data-testid="sitting-recap"][data-sitting="1"] [data-testid="sitting-recap-card"]').getAttribute('data-state'), 'shown');
      await page.locator('[data-testid="sitting-done"] > summary').click();
      assert.equal(await page.getByTestId('recall').count(), 1, 'the recall stays, answered');

      // screen 7: system tabs open on the learner's system; another tab is remembered for every lesson
      const s7 = screen(page, 's-ttl-by-system');
      const sys = s7.getByTestId('systems');
      assert.equal(await sys.getAttribute('data-system'), 'mac-linux', 'a Mac learner sees Mac or Linux first');
      await sys.locator('[data-system="windows-ps"]').click();
      assert.match(await sys.getByTestId('system-panel').innerText(), /\$env:CACHE_TTL = "60"/);
      assert.equal(await page.evaluate(async () => (await import('./app/store.js')).getState().settings.system), 'windows-ps');
      await pick(turnIn(s7), 'a');
      await cont(page).click();

      // screen 8: an open answer: write, the interviewer's pushback, a second answer, then the rubric and model
      const s8 = screen(page, 's-write-plan');
      await s8.waitFor();
      const op = turnIn(s8);
      assert.equal(await op.getAttribute('data-form'), 'open');
      const plan = 'Cache the product record by id for 60 seconds. Delete the key when the price changes.';
      await op.getByTestId('open-text').fill(plan);
      await op.getByTestId('open-submit').click();
      await op.getByTestId('open-pushback').waitFor();
      assert.equal(await op.getByTestId('open-model').count(), 0, 'the model answer waits for the second answer');
      await op.getByTestId('open-again').fill('Checkout reads the price from the database.');
      await op.getByTestId('open-again-submit').click();
      await op.getByTestId('open-review').waitFor();
      assert.equal(await op.getByTestId('open-tick').count(), 4);
      await op.getByTestId('open-tick').nth(0).check();
      await op.getByTestId('open-tick').nth(2).check();
      assert.equal(await op.getByTestId('open-count').innerText(), '2 of 4 ticked');
      assert.match(await op.getByTestId('open-model').innerText(), /Cache the product record by id for 60 seconds[\s\S]*Checkout must read the price from the database/);
      assert.equal(await op.getByTestId('open-ask-tutor').count(), 0, 'no tutor running: no tutor check');
      await look(page, 'an open answer, checked against the rubric');
      await cont(page).click();

      // screen 9: the learner's own answers again
      const s9 = screen(page, 's-check-plan');
      const carried = s9.getByTestId('carried');
      assert.match(await carried.innerText(), /Database load at a 90% hit ratio\s+2k reads\/s\s+Your cache plan\s+Cache the product record by id for 60 seconds\. Delete the key when the price changes\.\s+Then: Checkout reads the price from the database\./);
      // compact history (batch 5, item 1): the short number is one line; the long open answer is folded text that starts open (it is the latest)
      assert.equal(await carried.locator('li.sc-carried-row').count(), 2);
      assert.equal(await carried.getByTestId('carried-fold').count(), 1, 'only the long answer folds');
      assert.equal(await carried.getByTestId('carried-fold').evaluate((el) => el.open), true, 'the latest answers start open');
      await carried.getByTestId('carried-fold').locator('summary').click();
      assert.equal(await carried.getByTestId('carried-fold').evaluate((el) => el.open), false, 'a tap folds it to one line');
      assert.match(await carried.locator('summary .sc-carried-line').innerText(), /^Cache the product record by id/);
      await carried.getByTestId('carried-fold').locator('summary').click();

      // a reload keeps everything: the place, the open answer and its ticks, the tab, the folded part
      await page.reload();
      await lesson.waitFor();
      await screen(page, 's-check-plan').waitFor();
      const op2 = turnIn(screen(page, 's-write-plan'));
      assert.equal(await op2.getAttribute('data-state'), 'review');
      assert.equal(await op2.getByTestId('open-count').innerText(), '2 of 4 ticked');
      assert.equal(await screen(page, 's-ttl-by-system').getByTestId('systems').getAttribute('data-system'), 'windows-ps');
      assert.equal(await turnIn(screen(page, 's-ttl-by-system')).getAttribute('data-state'), 'right');
      await pick(turnIn(screen(page, 's-check-plan')), 'a');
      await screen(page, 's-check-plan').getByTestId('screen-after').waitFor();
      await cont(page).click();

      // the last screen: a stepped picture that stops once with a note before message 6, then goes on
      const pic = screen(page, 's-wrap').getByTestId('diagram');
      const nextLine = pic.getByTestId('dg-next-line');
      for (let k = 0; k < 4; k += 1) await nextLine.click();
      assert.match(await pic.getByTestId('dg-stepper').innerText(), /Message 5 of 7/i);
      assert.equal(await pic.getByTestId('dg-pause').count(), 0);
      await nextLine.click();
      assert.match(await pic.getByTestId('dg-pause-note').innerText(), /The copy is kept now\./);
      assert.match(await pic.getByTestId('dg-stepper').innerText(), /Message 5 of 7/i, 'Next stopped for the note');
      assert.equal(await nextLine.getAttribute('data-skip'), null, 'a note asks nothing: Next is not a skip');
      await nextLine.click();
      assert.match(await pic.getByTestId('dg-stepper').innerText(), /Message 6 of 7/i);
      assert.equal(await pic.getByTestId('dg-pause').count(), 0);
      await pic.getByTestId('dg-back').click();
      await nextLine.click();
      assert.match(await pic.getByTestId('dg-stepper').innerText(), /Message 6 of 7/i, 'a note stops once');
      await cont(page).click();
      await page.getByTestId('flow-recap').getByTestId('recap-show').click();
      await page.getByTestId('flow-recap').getByTestId('recap-points').waitFor();
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('an open answer checked by the tutor: a verdict per point and one follow-up question (a fake provider)', async () => {
    const calls = [];
    const setup = async (context) => {
      await serveDemo(context);
      const TOKEN = 'smoke-screens-token-0123456789';
      const provider = {
        detect: async () => ({ connected: true, models: [{ id: 'm1', label: 'Model One', efforts: ['low', 'high'] }], defaultModel: 'm1' }),
        run: async (args) => {
          calls.push(args);
          const answer = /<<<ANSWER\n([\s\S]*)\nANSWER>>>/.exec(args.prompt)[1];
          return { text: '', model: 'm1', latency_ms: 3, usage: { input: 1, cache_read: 0, cache_write: 0, output: 1 }, structured: { criteria: [
            { id: 'what', verdict: 'pass', quote: answer.split('.')[0] }, { id: 'ttl', verdict: 'revise', quote: '' }, { id: 'change', verdict: 'uncertain', quote: '' }, { id: 'miss', verdict: 'revise', quote: '' },
          ], feedback: 'Say how long an entry lives, and why.', followup: 'What happens to the database when the cache restarts empty?' } };
        },
      };
      const server = createBridge({ providers: { claude: provider, codex: { detect: async () => ({ connected: false, models: [] }) } }, token: TOKEN, origins: [app.base], healthTtl: 0 });
      servers.push(server);
      const url = `http://127.0.0.1:${await listen(server, 0)}`;
      await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));
    };
    const s = await openScreen(app, 'dark', ROUTE, { old: true, setup, viewport: { width: 1280, height: 800 } });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      await screen(page, 's-the-slow-page').waitFor();
      await page.getByTestId('flow-show-all').click();
      const op = turnIn(screen(page, 's-write-plan'));
      await op.getByTestId('open-text').fill('Cache the product record by id. Expire it after a while.');
      await op.getByTestId('open-submit').click();
      await op.getByTestId('open-again').fill('Checkout reads the database.');
      await op.getByTestId('open-again-submit').click();
      await op.getByTestId('open-ask-tutor').click();
      await op.getByTestId('open-tutor').waitFor();
      assert.deepEqual(await op.getByTestId('open-verdict').allInnerTexts(), ['Meets it', 'Not yet', 'Not sure', 'Not yet']);
      assert.equal(await op.getByTestId('open-tutor-feedback').innerText(), 'Say how long an entry lives, and why.');
      assert.match(await op.getByTestId('open-tutor-followup').innerText(), /What happens to the database when the cache restarts empty\?/);
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0].schema.required, ['criteria', 'feedback', 'followup']);
      assert.match(calls[0].prompt, /## Rubric\n- what: Names what is cached/);
      assert.match(calls[0].prompt, /Follow-up question: A shopper sees the old price at checkout[\s\S]*My answer: Checkout reads the database\./);
      // kept with the answer; rewriting clears the check
      await page.reload();
      const op2 = turnIn(screen(page, 's-write-plan'));
      await op2.getByTestId('open-tutor').waitFor();
      await op2.getByTestId('open-rewrite').click();
      assert.equal(await op2.getAttribute('data-state'), 'idle');
      assert.equal(await op2.getByTestId('open-text').inputValue(), 'Cache the product record by id. Expire it after a while.');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  // A code block in a columns screen: once, as written, side by side, on a 1440 and a 1280 laptop. The narrow column
  // made the block scroll sideways, the re-render put the plain text back after the highlighted lines, and the code
  // showed twice ("print(original)amounts = …").
  test('code blocks side by side in a columns screen show their code once, at 1440 and 1280; a callout title reads markdown', async () => {
    const SHARED = 'amounts = [1200, 850, 430]\nbackup = amounts\nbackup.append(99)\nprint("after the append, amounts is", amounts, "and backup is", backup)';
    const COPIED = 'amounts = [1200, 850, 430]\nbackup = amounts[:]\nbackup.append(99)\nprint("after the append, amounts is", amounts, "and backup is", backup)';
    const t = { ...DEMO, screens: DEMO.screens.map((x) => (x.id === 's-hit-or-miss' ? { ...x, blocks: [
      { type: 'code', lang: 'python', code: SHARED, caption_md: 'Two names, one list' },
      { type: 'code', lang: 'python', code: COPIED, caption_md: 'A copy' },
    ] } : x.id === 's-wrap' ? { ...x, blocks: x.blocks.map((b) => (b.type === 'callout' ? { ...b, title: 'Watch `hit_ratio` on a *dashboard*' } : b)) } : x)) };
    const COLS = { ...t, parts: screenParts(t) };
    for (const viewport of [LAPTOP, { width: 1280, height: 800 }]) {
      const s = await openScreen(app, 'light', ROUTE, { old: true, setup: (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: COLS })), viewport });
      const { page } = s;
      try {
        await page.locator('[data-testid="lesson"][data-screens]').waitFor();
        await page.getByTestId('flow-show-all').click();
        const sc = screen(page, 's-hit-or-miss');
        const codes = sc.locator('.sc-columns pre code');
        await codes.nth(1).waitFor();
        await page.waitForFunction(() => { const [a, b] = [...document.querySelectorAll('[data-screen="s-hit-or-miss"] .sc-columns > .block-wrap')].map((e) => e.getBoundingClientRect()); return a && b && Math.abs(a.top - b.top) < 2 && b.left > a.right; }, null, { timeout: 5000 });
        await animationsDone(page);
        await page.waitForTimeout(300);
        assert.deepEqual(await codes.evaluateAll((els) => els.map((e) => e.textContent)), [SHARED, COPIED], `${viewport.width}: each code block shows its code once`);
        assert.equal(await sc.locator('.sc-columns pre code .cm-keyword, .sc-columns pre code [class^="cm-"]').count() > 0, true, 'the code is highlighted');
        await page.setViewportSize({ width: viewport.width - 200, height: viewport.height });
        await page.waitForTimeout(300);
        await page.setViewportSize(viewport);
        await page.waitForTimeout(300);
        assert.deepEqual(await codes.evaluateAll((els) => els.map((e) => e.textContent)), [SHARED, COPIED], `${viewport.width}: still once after a resize`);
        // a callout title reads inline markdown: code, not backticks
        const title = screen(page, 's-wrap').locator('.callout-title');
        assert.equal(await title.innerText(), 'Watch hit_ratio on a dashboard');
        assert.equal(await title.locator('code').innerText(), 'hit_ratio');
        assert.equal(await title.locator('em').innerText(), 'dashboard');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    }
  });

  test('the style guide shows the screen lesson pieces in both themes, with no errors', async () => {
    for (const theme of ['light', 'dark']) {
      const s = await openScreen(app, theme, '?dev=1#/dev/kit', { viewport: LAPTOP });
      const { page } = s;
      try {
        const kit = page.locator('#sg-screens');
        await kit.waitFor();
        await kit.scrollIntoViewIfNeeded();
        assert.equal(await kit.getByTestId('typed-number').count(), 3);
        const then = kit.getByTestId('sg-then');
        assert.match(await then.innerText(), /^Your turn[\s\S]*A read misses[\s\S]*Now this[\s\S]*Four reads/i);
        assert.deepEqual(await kit.getByTestId('sg-sit-recap').evaluateAll((els) => els.map((e) => e.dataset.state)), ['asked', 'shown']);
        assert.match(await kit.getByTestId('sg-sitting-recap').innerText(), /Remember from part 1[\s\S]*Watch out/i);
        assert.match(await kit.getByTestId('turn-wrong').innerText(), /That is the share of misses\./);
        assert.equal(await kit.getByTestId('open-count').innerText(), '2 of 4 ticked');
        assert.equal(await kit.getByTestId('system-tab').count(), 3);
        await kit.getByTestId('sg-note-pause').scrollIntoViewIfNeeded();
        assert.match(await kit.getByTestId('dg-stepper').innerText(), /Message 1 of 7/i);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    }
  });
});
