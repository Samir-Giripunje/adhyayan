// App batch 6 in the real app, on the frozen demo screen lesson (app/core/demo-screens.js) served in place of
// sd-cache-basics' topic.json (the files on disk are unchanged): a code block and a code cell that show their leading
// spaces; the later tests of this file add the other batch 6 features as they land.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const LAPTOP = { width: 1440, height: 900 };
const lesson = (fn = () => {}) => { const t = structuredClone(demoScreens(flowLesson())); fn(t); return { ...t, parts: screenParts(t) }; };
const serve = (t) => (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: t }));
const screenOf = (t, id) => t.screens.find((x) => x.id === id);
async function showAll(page) {
  await page.locator('[data-testid="lesson"][data-screens]').waitFor();
  const skip = page.getByTestId('recall-skip');
  if (await skip.count()) await skip.click();
  const all = page.getByTestId('flow-show-all');
  if ((await all.getAttribute('aria-pressed')) !== 'true') await all.click();
}

// One stray space on line 2: the bug the learner is meant to see.
const STRAY = 'total = 0\n total = total + 450\nprint(total)';

describe('batch 6 · whitespace (item 1)', () => {
  test('a code block draws its leading spaces as dots, only on the lines it names; the code and Copy are unchanged; a code cell marks them as the learner types', async () => {
    const t = lesson((x) => {
      screenOf(x, 's-hit-ratio').blocks = [{ type: 'code', lang: 'python', code: STRAY, show_whitespace: [2] }, { type: 'code', lang: 'python', code: 'if x:\n    y = 1' }];
      screenOf(x, 's-count-in-code').blocks[0].show_whitespace = true;
    });
    const s = await openScreen(app, 'light', ROUTE, { setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await showAll(page);
      const blocks = page.locator('section[data-screen="s-hit-ratio"] figure.code-block');
      const shown = blocks.nth(0);
      await shown.scrollIntoViewIfNeeded();
      assert.equal(await shown.getAttribute('class'), 'code-block show-ws is-python');
      assert.match(await shown.getByTestId('code-ws-note').innerText(), /dots mark spaces/);
      const lead = shown.locator('code .ws-lead');
      assert.equal(await lead.count(), 1, 'only line 2 is marked');
      assert.equal(await lead.textContent(), ' ', 'the mark holds the real space');
      assert.match(await lead.evaluate((el) => getComputedStyle(el).backgroundImage), /radial-gradient/, 'drawn as a dot');
      assert.equal(await shown.locator('code').evaluate((el) => el.textContent), STRAY, 'the text is the code, byte for byte');
      assert.match(await shown.locator('code').evaluate((el) => getComputedStyle(el).borderLeftStyle), /dashed/, 'the guide at column 0');
      // the dot sits on the space: the stray line's text starts one character to the right of the line above
      const xs = await shown.locator('code').evaluate((el) => {
        const r = document.createRange();
        const first = el.firstChild; // "total" of line 1
        r.setStart(first, 0); r.setEnd(first, 1);
        const a = r.getBoundingClientRect().left;
        const span = el.querySelector('.ws-lead').getBoundingClientRect();
        return { a, lead: span.left, after: span.right, ch: span.width };
      });
      assert.ok(Math.abs(xs.lead - xs.a) < 1, 'the space starts at column 0');
      assert.ok(xs.ch > 4, 'and is one character wide');
      // Copy gives the code as written
      await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
      await shown.getByRole('button', { name: 'Copy' }).click();
      assert.equal(await page.evaluate(() => window.__copied), STRAY);
      // a block without the option is drawn as before
      assert.equal(await blocks.nth(1).getAttribute('class'), 'code-block is-python');
      assert.equal(await blocks.nth(1).locator('.ws-lead').count(), 0);
      // the code cell marks leading spaces in the editor, and keeps marking them as the learner types
      const cell = page.locator('section[data-screen="s-count-in-code"] [data-testid="cell-editor"]');
      await cell.scrollIntoViewIfNeeded();
      assert.match(await cell.getAttribute('class'), /show-ws/);
      const marks = await cell.locator('.cm-ws-lead').count();
      assert.ok(marks >= 1, `the starter's indented lines are marked (${marks})`);
      await cell.locator('.CodeMirror-line').nth(7).click(); // the free line, the one to fix
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await page.keyboard.type('  x = 1');
      assert.ok(await cell.locator('.cm-ws-lead').count() > marks, 'a new indented line is marked too');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

// The learner's whole file so far: long, so it starts folded.
const SO_FAR = 'tickets = [12, 45, 30, 8]\ntotal = 0\nfor t in tickets:\n    total = total + t\nprint("Total minutes:", total)\naverage = total / len(tickets)\nprint("Average:", average)\nlongest = max(tickets)\nprint("Longest:", longest)\nprint("Done")';

describe('batch 6 · collapsed code blocks (item 2)', () => {
  test('a collapsed block shows its summary and line count, opens on a click, stays open after a reload, folds again, and shows open in "show all"', async () => {
    const t = lesson((x) => {
      screenOf(x, 's-the-slow-page').blocks = [{ type: 'code', lang: 'python', code: SO_FAR, collapsed: true, summary: 'report.py so far', caption_md: 'Your file from the last lesson.' }];
    });
    const s = await openScreen(app, 'light', ROUTE, { setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    const block = () => page.locator('section[data-screen="s-the-slow-page"] figure.code-block');
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      if (await page.getByTestId('recall-skip').count()) await page.getByTestId('recall-skip').click();
      await block().waitFor();
      // folded: one line, the summary and how many lines; no code on the page; the caption still shows
      const open = block().getByTestId('code-open');
      assert.equal(await open.innerText().then((x) => x.replace(/\s+/g, ' ').trim()), 'report.py so far · 10 lines Show');
      assert.equal(await open.getAttribute('aria-expanded'), 'false');
      assert.equal(await block().locator('pre').count(), 0);
      assert.match(await block().locator('figcaption').innerText(), /Your file from the last lesson/);
      // a click opens it: the code, the summary in the bar, Fold and Copy
      await open.click();
      assert.equal(await block().locator('code').evaluate((el) => el.textContent), SO_FAR);
      assert.match(await block().locator('.code-bar').innerText(), /report\.py so far · 10 lines/);
      assert.equal(await block().getByTestId('code-fold').count(), 1);
      // remembered: after a reload it is still open
      await page.reload();
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await block().waitFor();
      assert.equal(await block().locator('pre').count(), 1, 'still open after a reload');
      // folded again, and that is remembered too
      await block().getByTestId('code-fold').click();
      assert.equal(await block().getByTestId('code-open').count(), 1);
      await page.reload();
      await block().waitFor();
      assert.equal(await block().getByTestId('code-open').count(), 1, 'still folded after a reload');
      // "show all" shows it open, with no Fold: the review view hides nothing
      await page.getByTestId('flow-show-all').click();
      assert.equal(await block().locator('pre').count(), 1);
      assert.equal(await block().getByTestId('code-fold').count(), 0);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('in a flow lesson too: opened, it stays open after a reload', async () => {
    const t = flowLesson();
    t.flow[0].block = { type: 'code', lang: 'python', code: SO_FAR, collapsed: true, summary: 'report.py so far' };
    const s = await openScreen(app, 'light', ROUTE, { setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    const block = () => page.locator('[data-testid="lesson"][data-flow] figure.code-block').first();
    try {
      await page.locator('[data-testid="lesson"][data-flow]').waitFor();
      // the hook's guess skipped, then on to the first step, which holds the block
      for (let i = 0; i < 3 && !(await block().count()); i++) {
        const g = page.getByTestId('guess-skip').first();
        if (await g.count() && await g.isVisible()) await g.click();
        const c = page.getByTestId('flow-continue').first();
        if (await c.count() && await c.isVisible()) await c.click();
      }
      await block().waitFor();
      await block().getByTestId('code-open').click();
      assert.equal(await block().locator('pre').count(), 1);
      await page.reload();
      await page.locator('[data-testid="lesson"][data-flow]').waitFor();
      await block().waitFor();
      assert.equal(await block().locator('pre').count(), 1, 'still open after a reload');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

// A three-line program whose middle line takes two steps (work out the right side, then move the arrow).
const COUNT_PICTURE = {
  type: 'diagram', id: 'dg-count-up', kind: 'memory', title: 'Adding one to x', alt: 'x points to 1, then the right side x + 1 is worked out as 2, then x points to 2 and print shows 2.', start: 1,
  pauses: [{ before: 3, note_md: 'Now watch the arrow move.' }],
  spec: { code: 'x = 1\nx = x + 1\nprint(x)', steps: [
    { line: 1, run: 'x = 1', label: 'x names 1', frames: [{ name: 'global', vars: [{ name: 'x', value: '1' }] }] },
    { line: 2, run: 'x + 1', label: 'Python works out the right side first: 2', frames: [{ name: 'global', vars: [{ name: 'x', value: '1' }] }] },
    { line: 2, run: 'x = x + 1', label: 'Then x names 2', frames: [{ name: 'global', vars: [{ name: 'x', value: '2' }] }] },
    { line: 3, run: 'print(x)', label: 'print shows 2', frames: [{ name: 'global', vars: [{ name: 'x', value: '2' }] }], output: ['2'] },
  ] },
};

describe('batch 6 · memory pictures count steps (item 3)', () => {
  test('a line that takes two steps: "Step n of 4" for a three-line program, Next step, and a pause before step 3', async () => {
    const t = lesson((x) => { screenOf(x, 's-the-slow-page').blocks = [COUNT_PICTURE]; });
    const s = await openScreen(app, 'light', ROUTE, { setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      if (await page.getByTestId('recall-skip').count()) await page.getByTestId('recall-skip').click();
      const pic = page.locator('#dg-count-up');
      await pic.waitFor();
      const n = async () => (await pic.getByTestId('dg-stepper').locator('.dg-play-n').textContent()).trim();
      const next = pic.getByTestId('dg-next-line');
      assert.equal(await n(), 'Step 1 of 4');
      assert.equal((await next.innerText()).trim(), 'Next step');
      await next.click();
      assert.equal(await n(), 'Step 2 of 4');
      assert.match(await pic.locator('.dg-play-cap').innerText(), /right side first/);
      await next.click();
      assert.equal((await pic.getByTestId('dg-pause').locator('.dg-pause-h').textContent()).trim(), 'Before step 3');
      await next.click();
      assert.equal(await n(), 'Step 3 of 4');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
