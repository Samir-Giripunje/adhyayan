// Batch 3 pictures and widgets in a flow lesson (app/views/diagram.js, app/visuals.js), on the pictures demo lesson
// (app/core/demo-pictures.js) served in place of sd-cache-basics' topic.json; the files on disk are unchanged.
// A memory picture whose call frames come and go (and a guess before the second call), a traceback whose entries light
// their lines and take a tap answer, a two-file traceback that takes a line, fault toggles with a prediction before the
// outcome, the queue simulator against the design's numbers, the hash ring. The fault, the predictions and the tap
// answers come back after a reload. Then the style guide's section, on a laptop window.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, animationsDone } from './harness.js';
import { picturesTopic } from '../../app/core/demo-pictures.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const DEMO = picturesTopic(flowLesson());
const serveDemo = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: DEMO }));
const LAPTOP = { width: 1280, height: 800 };

async function openAll(page) {
  await page.locator('[data-testid="lesson"][data-flow]').waitFor();
  const g = page.getByTestId('guess-skip').first();
  if (await g.count()) await g.click();
  const all = page.getByTestId('flow-show-all');
  if ((await all.getAttribute('aria-pressed')) !== 'true') await all.click();
  await page.locator('#v-hash-ring').waitFor();
}
const readout = (fig, id) => fig.locator(`[data-readout="${id}"] dd`).innerText();
const setRange = (fig, v) => fig.locator('input[type=range]').evaluate((el, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);

describe('lesson pictures and widgets', () => {
  test('frames come and go, a traceback takes a tap, faults move, the queue and the ring answer; it all comes back', async () => {
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serveDemo, viewport: LAPTOP });
    const { page } = s;
    try {
      await openAll(page);

      // the default list: made at def, line 1 first; the first call's frame goes, drawn as a ghost for one step
      const def = page.locator('#dg-default-made-once');
      const line = async () => (await def.locator('.dg-play-n').textContent()).trim();
      assert.equal(await line(), 'Step 1 of 7');
      assert.equal(await def.locator('[data-key="o:fn"]').count(), 1, 'the function object is there from the def line');
      assert.equal(await def.locator('.dg-ghost').count(), 0);
      const next = def.getByTestId('dg-next-line');
      await next.click(); await next.click(); await next.click();
      assert.equal(await line(), 'Step 4 of 7');
      assert.equal(await def.locator('.dg-ghost').count(), 1, 'the finished call is a dashed outline');
      assert.match(await def.locator('.dg-ghost').textContent(), /call finished/);
      // a guess before the second call; then the second call's frame points at the same list
      await next.click();
      const pause = def.getByTestId('dg-pause');
      await pause.waitFor();
      assert.equal(await pause.getAttribute('data-guess'), '');
      await pause.getByTestId('guess-skip').click().catch(async () => { await pause.locator('[data-option]').first().click(); await pause.getByTestId('guess-lock').click(); });
      await next.click(); await next.click();
      assert.equal(await line(), 'Step 6 of 7');
      assert.equal(await def.locator('.dg-ghost').count(), 0, 'a ghost lasts one step');
      // type tags stay outside the boxes
      const box = await def.locator('[data-key="o:d"] rect').first().boundingBox();
      const tag = await def.locator('.dg-otype').last().boundingBox();
      assert.ok(tag.y + tag.height <= box.y + 1, 'the type tag sits above its box');

      // the traceback: pointing at entry 2 lights line 15 of the source
      const tb = page.locator('#dg-sales-traceback');
      assert.equal(await tb.locator('.tb-l').first().innerText(), 'Traceback (most recent call last):');
      assert.equal(await tb.locator('.tb-marks').nth(2).innerText(), '                 ^^^^^^^^^^^', 'the marker line is printed as Python printed it');
      await tb.locator('[data-key="tb:e2"]').hover();
      assert.match(await tb.locator('.tb-line.is-lit').innerText(), /^(entry 2\s+)?15\s+item, amount = parse\(row\)/);
      await page.mouse.move(2, 2);
      // tap the wrong entry, then the right one; the pick list says the same thing
      await tb.locator('[data-key="tb:e1"]').click();
      const turn = tb.getByTestId('tb-turn');
      assert.equal(await turn.locator('[data-option="a"]').getAttribute('aria-pressed'), 'true', 'a tap picks the option');
      await turn.getByTestId('turn-check').click();
      assert.equal(await turn.getAttribute('data-state'), 'wrong');
      assert.match(await tb.locator('[data-key="tb:e1"]').getAttribute('class'), /v-wrong/);
      await turn.getByTestId('turn-again').click();
      await turn.locator('[data-option="c"]').click();
      assert.match(await tb.locator('[data-key="tb:e3"]').getAttribute('class'), /is-picked/, 'a pick lights the part');
      await turn.getByTestId('turn-check').click();
      assert.equal(await turn.getAttribute('data-state'), 'right');
      // two files: the question is a line of the program, shown first
      const tb2 = page.locator('#dg-tickets-traceback');
      await tb2.locator('button[data-key="src:tickets.py:3"]').click();
      await tb2.getByTestId('turn-check').click();
      assert.equal(await tb2.getByTestId('tb-turn').getAttribute('data-state'), 'right');

      // faults: no fault is one book; a crash after printer OK asks first, then shows two books and fades 7 and 8
      const fz = page.locator('#dg-print-job-faults');
      assert.equal(await fz.getByTestId('dg-fout').getAttribute('data-state'), 'shown');
      assert.match(await fz.locator('.dg-fo.on').innerText(), /one book/);
      await fz.locator('[data-testid="dg-fchip"][data-id="a-after-ok"]').click();
      assert.equal(await fz.getByTestId('dg-fout').getAttribute('data-state'), 'ask', 'predict first');
      assert.equal(await fz.locator('.dg-item.is-skipped').count(), 2);
      await fz.locator('[data-testid="dg-fpredict"]', { hasText: 'one book' }).click();
      assert.equal(await fz.getByTestId('dg-fout').getAttribute('data-state'), 'shown');
      assert.match(await fz.locator('.dg-fo.on').innerText(), /two books/);
      assert.match(await fz.locator('.dg-fout-mark').innerText(), /You said one book/);
      // the chips are a radio group: arrow keys move the fault
      await fz.locator('[data-testid="dg-fchip"][data-id="a-after-ok"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await fz.getByTestId('dg-faults').getAttribute('data-fault'), 'ack-lost');
      assert.equal(await fz.locator('.dg-fz-link').count(), 1, 'a cut link is drawn across the two lanes');

      // the queue: the design's numbers at 20, 75, 10, 9 and 11 workers
      const q = page.locator('#v-sale-workers');
      // the y-axis label sits inside the chart, not cut off on its left
      const axis = await q.evaluate((el) => { const sv = el.querySelector('.qs-svg').getBoundingClientRect(); const t = el.querySelector('.qs-axis').getBoundingClientRect(); return { text: el.querySelector('.qs-axis').textContent, left: t.left - sv.left, right: sv.right - t.right }; });
      assert.equal(axis.text, 'jobs waiting');
      assert.ok(axis.left >= 0 && axis.right >= 0, `the y-axis label is clipped: ${JSON.stringify(axis)}`);
      assert.deepEqual([await readout(q, 'backlog'), await readout(q, 'wait'), await readout(q, 'clear')], ['15,600 jobs', '390 s', '780 s']);
      await setRange(q, 75);
      assert.deepEqual([await readout(q, 'backlog'), await readout(q, 'wait'), await readout(q, 'clear')], ['9,000 jobs', '60 s', '69.2 s']);
      await q.getByTestId('qs-answer').click();
      await q.locator('.vtasks li.done').first().waitFor();
      await setRange(q, 10);
      assert.equal(await readout(q, 'clear'), 'never: stays at 16,800');
      await setRange(q, 9);
      assert.equal(await readout(q, 'clear'), 'never: grows by 2 a second');
      assert.equal(await q.locator('[data-readout="grows"]').count(), 1);
      await setRange(q, 11);
      assert.deepEqual([await readout(q, 'wait'), await readout(q, 'clear')], ['758.2 s', '8,340 s']);
      await q.getByRole('button', { name: 'more workers' }).click();
      assert.match(await q.locator('.qs-drain').innerText(), /12 workers/);

      // the ring: D on moves 3 of 12 (C → D); hash mod 4 would move 9
      const r = page.locator('#v-hash-ring');
      assert.equal(await readout(r, 'moved'), '0 of 12');
      await r.getByRole('button', { name: 'D: off' }).click();
      assert.equal(await readout(r, 'moved'), '3 of 12');
      assert.equal(await readout(r, 'mod'), '9 of 12');
      assert.match(await r.locator('.hr-moved').innerText(), /u5 C → D, u6 C → D, u7 C → D/);
      assert.equal(await r.locator('.hr-key.is-moved').count(), 3);
      await r.locator('.vtasks li.done').first().waitFor();

      await animationsDone(page);
      await assertNoJargon(page, 'the pictures lesson');
      const p = await primaryButtons(page);
      assert.ok(p.length <= 1, `${p.length} primary buttons: ${p.join(' | ')}`);
      await assertLayout(page, 'pictures lesson at 1280 × 800');

      // a reload: the fault, its prediction and the tap answers come back
      await page.waitForTimeout(600);
      await page.reload();
      await openAll(page);
      const fz2 = page.locator('#dg-print-job-faults');
      assert.equal(await fz2.getByTestId('dg-faults').getAttribute('data-fault'), 'ack-lost');
      await fz2.locator('[data-testid="dg-fchip"][data-id="a-after-ok"]').click();
      assert.equal(await fz2.getByTestId('dg-fout').getAttribute('data-state'), 'shown', 'the prediction is kept');
      assert.equal(await page.locator('#dg-sales-traceback').getByTestId('tb-turn').getAttribute('data-state'), 'right');
      assert.equal(await page.locator('#dg-tickets-traceback').getByTestId('tb-turn').getAttribute('data-state'), 'right');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  // A long line of the program that a traceback entry names: its "entry 2" tag stays inside the source pane (it was
  // cut off at the pane's right edge), at 1440 and 1280; the line still scrolls to its end.
  test('a traceback entry\'s tag stays inside the source pane on a long line, at 1440 and 1280', async () => {
    const SHORT = 'print(team, average(counts))';
    const LONG = 'print(team, "tickets on average, per working day, over the last full week of the quarter so far:", average(counts))';
    const carets = (line) => `${' '.repeat(4 + line.indexOf('average('))}${'^'.repeat('average(counts)'.length)}`;
    const json = JSON.stringify(DEMO, (k, v) => (typeof v !== 'string' || !v.includes(SHORT) ? v
      : v.includes('Traceback') ? v.replace(`    ${SHORT}\n${carets(SHORT)}`, `    ${LONG}\n${carets(LONG)}`) : v.replace(SHORT, LONG)));
    const LONGDEMO = JSON.parse(json);
    assert.match(JSON.stringify(LONGDEMO), /per working day/);
    for (const viewport of [{ width: 1440, height: 900 }, LAPTOP]) {
      const s = await openScreen(app, 'light', ROUTE, { old: true, setup: (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: LONGDEMO })), viewport });
      const { page } = s;
      try {
        await openAll(page);
        const tb = page.locator('#dg-tickets-traceback');
        await page.mouse.move(2, 2);
        const tab = tb.locator('.tb-tab', { hasText: 'tickets.py' });
        if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
        const line = tb.locator('.tb-line[data-key="src:tickets.py:7"]');
        assert.match(await line.innerText(), /per working day/);
        await line.scrollIntoViewIfNeeded();
        await page.mouse.move(2, 2);
        const [pane, tag, text0] = [await tb.locator('.tb-code').boundingBox(), await line.locator('.tb-ref').boundingBox(), await line.locator('.tb-t').boundingBox()];
        assert.ok(await tb.locator('.tb-code').evaluate((el) => el.scrollWidth > el.clientWidth + 1), `${viewport.width}: the line is longer than the pane`);
        assert.ok(tag.x >= pane.x && tag.x + tag.width <= pane.x + pane.width + 1, `${viewport.width}: the tag is inside the pane`);
        assert.ok(tag.x + tag.width <= text0.x + 1, `${viewport.width}: the tag is in the gutter, left of the code (batch 5, item 8)`);
        assert.equal(await line.locator('.tb-ref').innerText(), 'entry 2');
        // scrolled to the end, the code's last characters are not covered by the tag, and the tag is still in view in the gutter
        await tb.locator('.tb-code').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
        const [text, tag2, pane2] = [await line.locator('.tb-t').boundingBox(), await line.locator('.tb-ref').boundingBox(), await tb.locator('.tb-code').boundingBox()];
        assert.ok(tag2.x + tag2.width <= pane2.x + 60, `${viewport.width}: the tag stays at the left edge`);
        assert.ok(text.x + text.width <= pane2.x + pane2.width + 1, `${viewport.width}: the end of the code is fully in view`);
        const endCover = await line.locator('.tb-t').evaluate((el) => { const b = el.getBoundingClientRect(); const hit = document.elementFromPoint(b.right - 3, b.top + b.height / 2); return !!hit && (el === hit || el.contains(hit)); });
        assert.equal(endCover, true, `${viewport.width}: nothing sits over the end of the line`);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    }
  });

  test('the style guide shows every new picture and widget, in both themes, with no errors', async () => {
    for (const theme of ['light', 'dark']) {
      const s = await openScreen(app, theme, '?dev=1#/dev/kit', { viewport: { width: 1440, height: 900 } });
      const { page } = s;
      try {
        const kit = page.locator('#sg-pictures');
        await kit.waitFor();
        for (const id of ['sg-mem-table', 'sg-mem-grid', 'sg-mem-default', 'sg-traceback', 'sg-traceback-lines', 'sg-faults', 'sg-queue', 'sg-ring']) {
          const el = kit.getByTestId(id);
          await el.scrollIntoViewIfNeeded();
          assert.ok((await el.boundingBox()).height > 120, `${theme}: ${id} renders`);
        }
        assert.equal(await kit.locator('.qs-svg path').count() > 0, true);
        // memory pictures in plain words: Names and Values over the columns, "your script" for the module's frame
        assert.deepEqual(await kit.getByTestId('sg-mem-table').locator('.dg-colhead').allTextContents(), ['Names', 'Values']);
        assert.ok((await kit.getByTestId('sg-mem-default').locator('.dg-fname').allTextContents()).includes('your script'));
        assert.equal(await kit.locator('.dg-fname', { hasText: /^global$/ }).count(), 0);
        assert.equal(await kit.locator('.hr-key').count(), 12);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    }
  });
});
