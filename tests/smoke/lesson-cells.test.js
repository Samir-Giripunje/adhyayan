// Code cells and stepped pictures in a flow lesson (app/views/cell.js, app/views/diagram.js, app/views/flow.js), on
// the demo lesson (app/core/demo-lesson.js) served in place of sd-cache-basics' topic.json; the files on disk are
// unchanged. Python is the app's own Pyodide: the first Run shows "Starting Python…", a wrong run names the first
// differing line, hints open one at a time, the solution after the last hint and one more failed run, a traceback as
// Python 3.12 prints it. The picture opens at line 1 and stops for a guess and for a marked question. The cells' code
// and states, the picture's place and the pause answers come back after a reload. Then a laptop window (wide code
// scrolls inside its box) and the style guide's cells.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, animationsDone } from './harness.js';
import { demoTopic, CELL_FIX } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const DEMO = demoTopic(flowLesson());
const PY = 60000;
const serveDemo = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: DEMO }));

const step = (page, id) => page.locator(`[data-testid="flow-step"]:has([data-cell="${id}"]), [data-testid="flow-step"]:has(#${id})`).first();
const cell = (page, id) => page.locator(`[data-testid="code-cell"][data-cell="${id}"]`);
const editorText = (c) => c.locator('.CodeMirror').evaluate((el) => el.CodeMirror.getValue());
// Types over one line (0-based), as a learner would: a locked line refuses the change.
const setLine = (c, n, text) => c.locator('.CodeMirror').evaluate((el, [k, t]) => { const cm = el.CodeMirror; cm.replaceRange(t, { line: k, ch: 0 }, { line: k, ch: cm.getLine(k).length }, '+input'); }, [n, text]);
const lineOf = async (page) => (await page.getByTestId('dg-stepper').locator('.dg-play-n').textContent()).trim();

async function checkScreen(page, where) {
  await animationsDone(page);
  await assertNoJargon(page, where);
  const p = await primaryButtons(page);
  assert.ok(p.length <= 1, `${where}: ${p.length} primary buttons: ${p.join(' | ')}`);
}

async function openAll(page) {
  await page.locator('[data-testid="lesson"][data-flow]').waitFor();
  if ((await page.getByTestId('flow-guess').first().getAttribute('data-state')) === 'idle') await page.getByTestId('guess-skip').first().click();
  const all = page.getByTestId('flow-show-all');
  if ((await all.getAttribute('aria-pressed')) !== 'true') await all.click();
  await page.locator('[data-testid="code-cell"]').first().waitFor();
}

describe('lesson code cells and stepped pictures', () => {
  test('run, check, hints, the solution, a traceback; the picture steps and pauses; everything comes back after a reload', async () => {
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serveDemo });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-flow]').waitFor();
      await checkScreen(page, 'opening');

      // one step at a time: the try step's cell is a thing to do, so Continue reads "Skip this one" until it has run
      await page.getByTestId('guess-skip').first().click();
      const cont = page.getByTestId('flow-continue');
      await cont.click();
      await cell(page, 'cc-backup').waitFor();
      assert.equal(await cont.getAttribute('data-skip'), null, 'a run-only example is not a task');
      await cont.click();
      await page.getByTestId('dg-stepper').waitFor();
      await cont.click();
      await cell(page, 'cc-fix-change-log').waitFor();
      assert.equal(await cont.getAttribute('data-skip'), '', 'a cell with a check is a task: Skip this one until it runs');
      assert.equal(await cell(page, 'cc-fix-change-log').getByTestId('cell-run').evaluate((b) => b.classList.contains('primary')), true, 'Run and check leads');
      await checkScreen(page, 'a code cell to fix');

      // the first run starts Python
      const fix = cell(page, 'cc-fix-change-log');
      assert.equal(await fix.getByTestId('cell-reset').isDisabled(), true, 'nothing to reset yet');
      await fix.getByTestId('cell-run').click();
      await fix.locator('[data-testid="cell-output"][data-state="starting"]').waitFor({ timeout: 5000 });
      assert.match(await fix.getByTestId('cell-output').innerText(), /Starting Python…/);
      const verdict = fix.getByTestId('cell-verdict');
      await verdict.waitFor({ timeout: PY });
      assert.equal(await verdict.getAttribute('data-state'), 'wrong');
      assert.match(await verdict.innerText(), /Not yet\. Line 1 of the output is different\./);
      assert.match(await fix.getByTestId('cell-diff').innerText(), /Expected\s+Before: \[1200, 850, 430, 2150\]\s+Got\s+Before: \[1200, 850, 2150, 990\]/i);
      assert.equal(await fix.getAttribute('data-state'), 'wrong');
      assert.equal(await cont.getAttribute('data-skip'), null, 'tried: Continue');
      assert.equal(await fix.getByTestId('cell-show-solution').count(), 0, 'no solution yet');

      // hints, one at a time; then one more failed run opens the solution
      await fix.getByTestId('cell-hint').click();
      assert.equal(await fix.locator('[data-testid="cell-hints"] li').count(), 1);
      assert.match(await fix.getByTestId('cell-hint').innerText(), /Another hint \(2 of 2\)/);
      await fix.getByTestId('cell-hint').click();
      assert.equal(await fix.locator('[data-testid="cell-hints"] li').count(), 2);
      assert.equal(await fix.getByTestId('cell-hint').count(), 0);
      assert.equal(await fix.getByTestId('cell-show-solution').count(), 0, 'every hint open is not enough');
      // the grey lines: shown, locked, and said so
      assert.equal(await fix.locator('.cc-locked').count(), 5, 'every line but line 2 is grey');
      assert.match(await fix.getByTestId('cell-lock-note').innerText(), /Lines? .*locked \(shaded\)\. Change the others\. Run and check also tries other values in lines? /);
      await setLine(fix, 0, 'amounts = [1, 2]');
      assert.equal(await editorText(fix), CELL_FIX.code, 'a locked line cannot be changed');
      // a typo: Reset puts the starter back
      await setLine(fix, 1, 'original = amounts.cop()');
      await page.waitForFunction(() => !document.querySelector('[data-cell="cc-fix-change-log"] [data-testid="cell-reset"]').disabled);
      await fix.getByTestId('cell-reset').click();
      assert.equal(await editorText(fix), CELL_FIX.code);
      await fix.getByTestId('cell-run').click();
      await fix.getByTestId('cell-show-solution').waitFor({ timeout: PY });
      await fix.getByTestId('cell-show-solution').click();
      assert.match(await fix.getByTestId('cell-solution').innerText(), /original = amounts\.copy\(\)/);
      // typing in the figures passes the data shown and fails another data set
      await setLine(fix, 1, 'original = [1200, 850, 430, 2150]');
      await fix.getByTestId('cell-run').click();
      await fix.getByTestId('cell-variant').waitFor({ timeout: PY });
      assert.equal(await fix.getByTestId('cell-stdout').innerText(), CELL_FIX.check.output, 'it prints the right lines for the figures shown');
      assert.match(await fix.getByTestId('cell-verdict').innerText(), /It works for the values shown\. With data set 2 of 3, line 1 of the output is different\. If your lines use the numbers from the locked lines instead of their names/);
      assert.equal(await fix.getByTestId('cell-variant').locator('pre').innerText(), 'amounts = [300, 430, 75]');
      assert.match(await fix.getByTestId('cell-diff').innerText(), /Expected\s+Before: \[300, 430, 75\]\s+Got\s+Before: \[1200, 850, 430, 2150\]/i);
      // write the fix (not the solution button) and pass, on every data set
      await setLine(fix, 1, 'original = amounts.copy()');
      await fix.getByTestId('cell-run').click();
      await fix.locator('[data-testid="cell-verdict"][data-state="right"]').waitFor({ timeout: PY });
      assert.match(await fix.getByTestId('cell-verdict').innerText(), /The change log is right now/);
      assert.equal(await fix.getAttribute('data-state'), 'right');
      assert.equal(await fix.getByTestId('cell-stdout').innerText(), CELL_FIX.check.output);

      // the whole lesson: the run-only example, the picture, the traceback
      await page.getByTestId('flow-show-all').click();
      const backup = cell(page, 'cc-backup');
      await backup.getByTestId('cell-run').click();
      await backup.getByTestId('cell-stdout').waitFor({ timeout: PY });
      assert.equal(await backup.getByTestId('cell-stdout').innerText(), '[1200, 850, 990]\n[1200, 850]');
      assert.equal(await backup.getByTestId('cell-verdict').count(), 0, 'an example is never marked');
      assert.equal(await backup.getByTestId('cell-reset').count(), 0);

      const typo = cell(page, 'cc-typo');
      await typo.getByTestId('cell-run').click();
      const tb = typo.getByTestId('cell-traceback');
      await tb.waitFor({ timeout: PY });
      assert.equal(await typo.getByTestId('cell-output').getAttribute('data-state'), 'error');
      assert.equal(await tb.innerText(), 'Traceback (most recent call last):\n  File "report.py", line 4, in <module>\n    print("Total:", totl)\n                    ^^^^\nNameError: name \'totl\' is not defined. Did you mean: \'total\'?');
      assert.equal(await tb.locator('b.cc-tb-last').innerText(), "NameError: name 'totl' is not defined. Did you mean: 'total'?", 'the last line is the one in bold');

      // the stepped picture: line 1, a guess pause (never marked), a marked pause, Back
      const pic = page.locator('#dg-one-list');
      assert.equal(await lineOf(page), 'Step 1 of 6');
      assert.equal(await pic.getByTestId('dg-play').count(), 0, 'no Play steps: it steps by line');
      assert.equal(await pic.getByTestId('dg-back').isDisabled(), true);
      assert.match(await pic.locator('.dg-play-cap').innerText(), /amounts = \[1200, 850, 430, 2150\]/);
      const box = await pic.locator('.dg-obj rect').first().boundingBox();
      const tag = await pic.locator('.dg-otype').first().boundingBox();
      assert.ok(tag.y + tag.height <= box.y + 1, `the type tag sits above its box (${tag.y + tag.height} vs ${box.y})`);
      await pic.getByTestId('dg-next-line').click();
      const pause = pic.getByTestId('dg-pause');
      await pause.waitFor();
      assert.equal(await pause.getAttribute('data-guess'), '');
      assert.equal(await pause.locator('.opt-btn code.nw').first().evaluate((el) => getComputedStyle(el).whiteSpace), 'pre', 'short inline code in a choice keeps its spaces and does not wrap');
      assert.equal(await lineOf(page), 'Step 1 of 6', 'it stops before step 2');
      assert.equal(await pic.getByTestId('dg-next-line').innerText(), 'Skip this one');
      await pause.locator('[data-option="a"]').click();
      await pause.getByTestId('guess-lock').click();
      assert.equal(await pause.getByTestId('flow-guess').getAttribute('data-state'), 'locked');
      assert.equal(await pause.locator('.fl-mark.no, .wrong').count(), 0, 'a guess is never marked wrong');
      assert.match(await pic.getByTestId('dg-next-line').innerText(), /Next step/);
      await pic.getByTestId('dg-next-line').click();
      assert.equal(await lineOf(page), 'Step 2 of 6');
      await pic.getByTestId('dg-next-line').click();
      const marked = pic.getByTestId('dg-pause-turn');
      await marked.waitFor();
      await marked.locator('[data-option="b"]').click();
      await marked.getByTestId('turn-check').click();
      assert.equal(await marked.getAttribute('data-state'), 'wrong', 'a normal pause is marked');
      assert.equal(await pic.getByTestId('dg-next-line').getAttribute('data-skip'), null, 'tried: Next step');
      await marked.getByTestId('turn-again').click();
      await marked.locator('[data-option="a"]').click();
      await marked.getByTestId('turn-check').click();
      assert.equal(await marked.getAttribute('data-state'), 'right');
      await pic.getByTestId('dg-next-line').click();
      assert.equal(await lineOf(page), 'Step 3 of 6');
      assert.equal(await pic.getByTestId('dg-pause').count(), 0);
      await pic.getByTestId('dg-back').click();
      assert.equal(await lineOf(page), 'Step 2 of 6');
      await checkScreen(page, 'the whole demo lesson');

      // a reload: the cells, the picture's place and the pause answers come back
      await page.waitForTimeout(600);
      await page.reload();
      await page.locator('#dg-one-list').waitFor();
      const fix2 = cell(page, 'cc-fix-change-log');
      assert.equal(await fix2.getAttribute('data-state'), 'right');
      assert.equal(await editorText(fix2), CELL_FIX.solution, 'the edited code is kept');
      assert.equal(await fix2.getByTestId('cell-passed').count(), 1, 'it says the check passed before');
      assert.equal(await fix2.locator('[data-testid="cell-hints"] li').count(), 2, 'the open hints stay open');
      assert.equal(await lineOf(page), 'Step 2 of 6');
      await page.locator('#dg-one-list').getByTestId('dg-next-line').click();
      assert.equal(await lineOf(page), 'Step 3 of 6', 'the answered pause does not stop it again');
      await page.locator('#dg-one-list').getByTestId('dg-back').click();
      await page.locator('#dg-one-list').getByTestId('dg-back').click();
      await page.locator('#dg-one-list').getByTestId('dg-next-line').click();
      assert.equal(await lineOf(page), 'Step 2 of 6', 'nor does the answered guess');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('a 1280 × 800 laptop window: long code and long output scroll inside their own boxes and say so; the bottom bar covers nothing', async () => {
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serveDemo, viewport: { width: 1280, height: 800 } });
    const { page } = s;
    try {
      await openAll(page);
      await assertLayout(page, 'demo lesson at 1280 × 800');
      const fix = cell(page, 'cc-fix-change-log');
      await setLine(fix, 1, `original = amounts.copy()  # ${'a long note that will not fit '.repeat(4)}`);
      const ed = fix.locator('.CodeMirror-scroll');
      assert.ok(await ed.evaluate((el) => el.scrollWidth > el.clientWidth), 'the long line scrolls inside the editor');
      await setLine(fix, 1, `original = amounts.copy(); print("${'-'.repeat(140)}")`);
      await fix.getByTestId('cell-run').click();
      await fix.getByTestId('cell-verdict').waitFor({ timeout: PY });
      const out = fix.getByTestId('cell-stdout');
      assert.ok(await out.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto'), 'the output scrolls inside its box');
      assert.match(await fix.getByTestId('cell-more').innerText(), /Scroll for more/i, 'and says so');
      await assertLayout(page, 'a wide output at 1280 × 800');
      assert.equal(await cell(page, 'cc-backup').getByTestId('cell-more').count(), 0, 'no cue on a box that fits');
      // the step bar counts the unit's steps, not the lesson's parts
      const bar = page.getByTestId('stepbar');
      if (await bar.count()) assert.match(await bar.getByTestId('step-count').textContent(), /^Unit step\s*Step \d+ of \d+$|^Unit step \d+ of \d+$|steps in this unit$/);
      // the last thing on the page clears the fixed bottom bar
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      const gap = await page.evaluate(() => {
        const bar = document.querySelector('.stepbar');
        const items = [...document.querySelectorAll('.app-body [data-testid="lesson"] *')].filter((e) => e.offsetParent && !e.closest('.stepbar') && e.getBoundingClientRect().height > 0);
        const last = Math.max(...items.map((e) => e.getBoundingClientRect().bottom));
        return bar ? bar.getBoundingClientRect().top - last : 1;
      });
      assert.ok(gap >= 0, `the bottom bar covers the end of the lesson by ${-gap}px`);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('the style guide: a TypeError with its caret line, a picture at line 1, given data locked and checked on other weeks', async () => {
    const s = await openScreen(app, 'light', '?dev=1#/dev/kit');
    const { page } = s;
    try {
      const kit = page.locator('#sg-cells');
      await kit.waitFor();
      const te = page.getByTestId('sg-cell-type-error');
      await te.getByTestId('cell-run').click();
      const tb = te.getByTestId('cell-traceback');
      await tb.waitFor({ timeout: PY });
      const lines = (await tb.innerText()).split('\n');
      const at = lines.indexOf('    return "Tickets: " + count');
      assert.ok(at > 0, lines.join('\n'));
      assert.match(lines[at + 1], /^\s+~+\^~+$/, 'the caret line');
      assert.equal(lines.at(-1), 'TypeError: can only concatenate str (not "int") to str');
      assert.equal((await page.getByTestId('stepped-diagram').locator('.dg-play-n').textContent()).trim(), 'Step 1 of 6');
      // the given data is locked; a float division written as // fails on the data shown (450 is not 450.0); typing
      // in the average fails the second week
      const avg = page.getByTestId('sg-cell-average');
      assert.equal(await avg.locator('.cc-locked').count(), 3);
      await setLine(avg, 3, 'average = (mon + tue + wed) // 3');
      await avg.getByTestId('cell-run').click();
      await avg.getByTestId('cell-verdict').waitFor({ timeout: PY });
      assert.match(await avg.getByTestId('cell-diff').innerText(), /Expected\s+Daily average: 450\.0\s+Got\s+Daily average: 450$/i);
      assert.equal(await avg.getByTestId('cell-variant').count(), 0, 'the data shown fails first');
      await setLine(avg, 3, 'average = 450.0');
      await avg.getByTestId('cell-run').click();
      await avg.getByTestId('cell-variant').waitFor({ timeout: PY });
      assert.match(await avg.getByTestId('cell-verdict').innerText(), /With data set 2 of 3/);
      assert.equal(await avg.getByTestId('cell-variant').locator('pre').innerText(), 'mon = 300\ntue = 420\nwed = 480');
      await setLine(avg, 3, 'average = mon / 3 + tue / 3 + wed / 3');
      await avg.getByTestId('cell-run').click();
      await avg.locator('[data-testid="cell-verdict"][data-state="right"]').waitFor({ timeout: PY });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
