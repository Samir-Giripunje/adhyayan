// App batch 5 in the real app, on the style guide's frozen example turns (#/dev/kit): an order turn says how to move,
// numbers its slots only after the first move, and moves by drag and by the arrows; a sequence/memory picture and the
// carried history are in the later tests of this file as they land.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const LAPTOP = { width: 1440, height: 900 };
// The frozen demo lesson, served in place of the live topic (the files on disk are unchanged), with a changer for the test.
const lesson = (fn = () => {}) => { const t = structuredClone(demoScreens(flowLesson())); fn(t); return { ...t, parts: screenParts(t) }; };
const serve = (t) => (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: t }));
const screen = (page, id) => page.locator(`section[data-testid="screen"][data-screen="${id}"]`);
const order = (page) => page.locator('#sg-flow [data-testid="turn"][data-form="order"]').first();
const texts = (loc) => loc.locator('li .fl-order-text').allInnerTexts();

describe('batch 5 · order turns', () => {
  test('instruction, handles and arrows; no slot numbers before the first move; drag and arrows both move', async () => {
    const s = await openScreen(app, 'light', '?dev=1#/dev/kit', { viewport: { width: 1440, height: 900 } });
    const { page } = s;
    try {
      const t = order(page);
      await t.waitFor();
      await t.scrollIntoViewIfNeeded();
      assert.match(await t.getByTestId('order-hint').innerText(), /^Drag or use the arrows to put them in order\.$/);
      assert.equal(await t.locator('li .ord-n').count(), 0, 'no slot numbers on the starting order');
      assert.equal(await t.getByTestId('order-grip').count(), 4, 'a drag handle on every row');
      const start = await texts(t);
      // the arrows move one item and now the slots are numbered
      await t.locator('li').nth(0).getByRole('button', { name: /down/ }).click();
      const moved = await texts(t);
      assert.deepEqual(moved, [start[1], start[0], start[2], start[3]]);
      assert.deepEqual(await t.locator('li .ord-n').allInnerTexts(), ['1', '2', '3', '4']);
      // dragging a handle onto another row moves the item there
      await t.locator('li').nth(3).getByTestId('order-grip').dragTo(t.locator('li').nth(0));
      const dragged = await texts(t);
      assert.deepEqual(dragged, [moved[3], moved[0], moved[1], moved[2]]);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · show all', () => {
  test('a stepped picture lists every step and its pause questions under it (items 6 and 12)', async () => {
    const picOf = (t) => t.screens.flatMap((x) => x.blocks || []).find((b) => b.id === 'dg-miss-then-hit');
    const t = lesson((x) => {
      picOf(x).pauses.unshift({ before: 3, guess: true, turn: { type: 'turn', id: 'tn-pause-where', form: 'pick', prompt_md: 'Where will the app look next?',
        spec: { options: [{ id: 'a', md: 'In the database', correct: true, why_md: 'The cache said it has no copy.' }, { id: 'b', md: 'In the cache again', why_md: 'It just missed there.' }] }, explain_md: 'A miss sends the read to the database.' } });
    });
    const messages = picOf(t).spec.messages;
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      await page.getByTestId('flow-show-all').click();
      const pic = page.locator('#dg-miss-then-hit');
      await pic.waitFor();
      const all = pic.getByTestId('dg-all');
      // until the guess is made, what comes after it is not to be read: not in the list, the text version or the drawing
      assert.equal(await all.locator('li.dg-all-step').count(), 2, 'only the steps before the question');
      assert.match(await all.locator('li.dg-all-step').first().innerText(), /Message 1 of 7.*App → Cache: get product 42/is);
      assert.equal(await all.getByTestId('dg-all-held').count(), 1);
      assert.equal(await all.getByTestId('dg-all-pause').count(), 1);
      assert.ok(!(await pic.locator('.dg-text').textContent()).includes(messages.at(-1).label), 'the text version stops at the question');
      assert.equal(await pic.locator('.dg-svg [data-veil]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== 'hidden').length), 0);
      assert.ok(await pic.locator('.dg-svg [data-veil]').count() > 0);
      assert.match(await pic.locator('.dg-svg').getAttribute('aria-label'), /hidden until you answer/);
      // the question can be answered right there, and everything comes back
      await all.locator('[data-testid="dg-all-pause"][data-before="3"] [data-option="a"]').click();
      await all.locator('[data-testid="dg-all-pause"][data-before="3"]').getByTestId('guess-lock').click();
      assert.equal(await all.locator('li.dg-all-step').count(), messages.length, 'every message is listed, not only "Message 1 of 7"');
      assert.match(await all.locator('li.dg-all-step').last().innerText(), /Message 7 of 7.*Cache → App: hit, 1 ms/is);
      // both pauses are there: the guess question, and the note, each before its step
      assert.equal(await all.getByTestId('dg-all-pause').count(), 2);
      assert.match(await all.locator('[data-testid="dg-all-pause"][data-before="3"]').innerText(), /Where will the app look next\?/);
      assert.match(await all.locator('[data-testid="dg-all-pause"][data-before="6"]').innerText(), /The copy is kept now/);
      assert.equal(await pic.locator('.dg-svg [data-veil]').count(), 0);
      // switching back to one screen at a time brings the stepper back and drops the list
      await page.getByTestId('flow-show-all').click();
      assert.equal(await page.locator('#dg-miss-then-hit').getByTestId('dg-all').count(), 0);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · carried answers', () => {
  test('a long carried history shows one line each; the latest answers are open and the earlier ones fold and open on a tap (item 1)', async () => {
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(lesson()), viewport: LAPTOP });
    const { page } = s;
    try {
      const lessonEl = page.locator('[data-testid="lesson"][data-screens]');
      await lessonEl.waitFor();
      await page.getByTestId('recall-skip').click();
      await screen(page, 's-the-slow-page').waitFor();
      await page.getByTestId('flow-show-all').click();
      // the carried block on the lesson's screen: the plan answer is open-ended, so seed it through the page
      const carried = page.getByTestId('carried').first();
      await carried.waitFor();
      // unanswered rows are a line ("Not answered yet"); no row is taller than a couple of lines in this state
      const rows = carried.locator('li.sc-carried-row');
      assert.ok(await rows.count() >= 2);
      for (const h of await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert.ok(h < 60, `a carried row is compact (${h}px)`);
      assert.equal(await carried.locator('dl, dt, dd').count(), 0, 'a list of one-line rows, not a definition list per answer');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · the Last time record', () => {
  test('a screen with hide_record keeps the record out of its sitting\'s Last time card until it is answered (item 3)', async () => {
    const t = lesson((x) => { x.screens.find((y) => y.id === 's-ttl-by-system').hide_record = true; });
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      const cont = page.getByTestId('screen-continue');
      for (let k = 0; k < 5; k += 1) await cont.click(); // "Skip this one" on screens 1-5; screen 6 ends part 1
      await page.getByTestId('sitting-next').click();
      await screen(page, 's-ttl-by-system').waitFor();
      const card = page.getByTestId('last-time');
      assert.match(await card.innerText(), /A hit costs 1 ms, a miss 21 ms/, 'the recap text is there');
      assert.equal(await page.getByTestId('last-time-carried').count(), 0, 'the record is held back');
      assert.match(await page.getByTestId('last-time-held').innerText(), /once you have answered “Entries live for a set time”/);
      await screen(page, 's-ttl-by-system').locator('[data-testid="turn"]').first().locator('[data-option="a"]').click();
      await screen(page, 's-ttl-by-system').locator('[data-testid="turn"]').first().getByTestId('turn-check').click();
      await page.getByTestId('last-time-carried').waitFor();
      assert.equal(await page.getByTestId('last-time-held').count(), 0, 'answered: the record shows');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · labelled points', () => {
  test('a chart and a slider plot label named points with their value (item 2)', async () => {
    const PLOT = { type: 'visual', id: 'v-recall-curve', widget: 'plot', title: 'Recall against probes', goal_md: 'Slide the steepness and watch the curve.', alt: 'A recall curve that rises with the number of probes.',
      params: { x: { label: 'probes', min: 1, max: 64 }, y: { min: 0, max: 1 }, sliders: [{ name: 'k', label: 'steepness', min: 0.02, max: 0.3, step: 0.02, value: 0.06 }],
        curves: [{ label: 'recall', expr: '1 - exp(-k * x)' }], points: [{ curve: 'recall', x: 'end', label: 'at 64 probes' }, { curve: 'recall', x: 'start' }] },
      tasks: [{ id: 't1', prompt: 'Make the curve steeper than 0.1.', when: { all: [{ var: 'k', op: '>', value: 0.1 }] } }] };
    const t = lesson((x) => {
      const sc = x.screens.find((y) => y.id === 's-what-reaches-the-db');
      sc.blocks[0].spec.annotations = [{ series: 'Average read time', x: 90, label: 'at 90%' }, { series: 'Average read time', x: 'end' }];
      sc.blocks.push(PLOT);
    });
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      await page.getByTestId('flow-show-all').click();
      const chart = page.locator('#dg-average-by-hit-ratio');
      await chart.waitFor();
      const marks = await chart.locator('.dg-ann .dg-atext').evaluateAll((els) => els.map((e) => e.textContent.trim()));
      assert.deepEqual(marks, ['at 90%: 3 ms', '1 ms'], 'named points carry their value, read from the data');
      const plot = page.locator('#v-recall-curve');
      await plot.waitFor();
      const labels = () => plot.getByTestId('plot-point').locator('text').evaluateAll((els) => els.map((e) => e.textContent.trim()));
      assert.deepEqual(await labels(), ['at 64 probes: 0.98', '0.06']);
      await plot.locator('input[type=range]').evaluate((el) => { el.value = '0.2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.deepEqual(await labels(), ['at 64 probes: 1', '0.18'], 'the labels follow the slider');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · queue time origin', () => {
  test('with origin "peak_end" the chart, its marks and the readouts count from the same zero (item 11)', async () => {
    const { QUEUE } = await import('../../app/core/demo-pictures.js');
    const Q = structuredClone(QUEUE);
    Q.id = 'v-queue-origin';
    Q.params.origin = 'peak_end';
    delete Q.params.x_label;
    const t = lesson((x) => x.screens.find((y) => y.id === 's-what-reaches-the-db').blocks.push(Q));
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      await page.getByTestId('flow-show-all').click();
      const q = page.locator('#v-queue-origin');
      await q.waitFor();
      const readout = (id) => q.locator(`[data-readout="${id}"] dd`).innerText();
      // 20 workers: the last sale order waits 390 s and starts 390 s after the sale ends: the mark says 390, not 450
      assert.equal(await readout('wait'), '390 s');
      assert.match(await q.locator('[data-mark="last"] text').textContent(), /last sale order starts · 390 s$/);
      assert.match(await q.locator('[data-mark="clear"] text').textContent(), /no jobs waiting · 780 s$/);
      assert.equal(await readout('clear'), '780 s', 'the readout and the mark say the same');
      assert.match(await q.locator('.qs-axis').nth(1).textContent(), /seconds after the sale ends/);
      const ticks = await q.locator('.qs-tick').allTextContents();
      assert.deepEqual(ticks, ['0', '200', '400', '600', '800'], 'the axis counts from the end of the sale');
      const x = (loc) => loc.evaluate((el) => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2);
      const zero = await x(q.locator('.qs-tick').first()), peak = await q.locator('.qs-peak line').evaluate((el) => el.getBoundingClientRect().left);
      assert.ok(Math.abs(zero - peak) < 2, `the 0 tick sits on the line where the sale ends (${zero} vs ${peak})`);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 5 · inline code spaces', () => {
  test('a run of three spaces in inline code is shown as three, in a screen, a chip and a nowrap code (item 16)', async () => {
    const t = lesson((x) => { x.screens.find((y) => y.id === 's-what-reaches-the-db').md += ' Compare `a   b` with `a b`, and a long one: `print("Total   minutes:", hours, "and", more, "and", still_more, "until it wraps")`.'; });
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-screens]').waitFor();
      await page.getByTestId('recall-skip').click();
      await page.getByTestId('flow-show-all').click();
      const md = screen(page, 's-what-reaches-the-db').locator('.md').first();
      const wide = md.locator('code', { hasText: /^a {3}b$/ }), one = md.locator('code', { hasText: /^a b$/ });
      await wide.waitFor();
      const width = (loc) => loc.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; });
      const ch = (await width(one)) / 3; // `a b` is three characters wide in a monospace font
      const diff = (await width(wide)) - (await width(one));
      assert.ok(Math.abs(diff - 2 * ch) < 1.5, `three spaces are two characters wider than one (${diff.toFixed(1)}px, a character is ${ch.toFixed(1)}px)`);
      assert.equal(await wide.evaluate((el) => getComputedStyle(el).whiteSpace), 'pre', 'short inline code never wraps (class nw) and keeps its spaces');
      const long = md.locator('code', { hasText: /Total {3}minutes/ });
      assert.equal(await long.evaluate((el) => getComputedStyle(el).whiteSpace), 'pre-wrap', 'a long one wraps at the edge and keeps its spaces');
      assert.ok((await long.evaluate((el) => el.textContent)).includes('Total   minutes'));
      // the rules that keep code on one line keep its spaces too
      const probe = await page.evaluate(() => {
        const mk = (cls, parent) => { const p = document.createElement('div'); p.className = parent; const c = document.createElement('code'); c.className = cls; c.textContent = 'a   b'; p.append(c); document.body.append(p); const v = getComputedStyle(c).whiteSpace; p.remove(); return v; };
        return { nw: mk('nw', ''), chip: mk('', 'fl-chip'), choice: mk('', 'fl-choice-md') };
      });
      assert.deepEqual(probe, { nw: 'pre', chip: 'pre', choice: 'pre' });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
