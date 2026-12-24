// App batch 7 in the real app, on the frozen demo screen lesson (app/core/demo-screens.js) served in place of
// sd-cache-basics' topic.json (the files on disk are unchanged): a plot's author-set markers; the later tests of this
// file add the other batch 7 features as they land.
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

// sd-dns-routing screen 7's failover graph, with the marker the lesson wants.
const FAILOVER = { type: 'visual', id: 'v-failover-window', widget: 'plot', title: 'How long the dead address lives', goal_md: 'Move the two sliders and watch where the line reaches zero.',
  alt: 'A line of the share of busy caches still holding the dead address, flat, then falling to zero.',
  params: { x: { label: 'Seconds after the failure', min: 0, max: 700 }, y: { min: 0, max: 100 },
    sliders: [{ name: 'ttl', label: 'TTL (seconds)', min: 60, max: 600, step: 60, value: 300 }, { name: 'detect', label: 'Seconds until DNS stops', min: 10, max: 60, step: 10, value: 30 }],
    curves: [{ label: 'Caches still holding the dead address (%)', expr: 'min(100, max(0, 100*(detect+ttl-x)/ttl))' }],
    markers: [{ x: 330, label: '330 s worst case' }, { y: 50, label: 'half the caches' }] },
  tasks: [{ id: 't1', prompt: 'Set detect to 10.', when: { all: [{ var: 'detect', op: '==', value: 10 }] } }] };

describe('batch 7 · plot markers (item 6)', () => {
  test('a plot draws its markers as labelled dashed lines that stay put as the sliders move', async () => {
    const t = lesson((x) => screenOf(x, 's-what-reaches-the-db').blocks.push(FAILOVER));
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await showAll(page);
      const plot = page.locator('#v-failover-window');
      await plot.waitFor();
      await plot.scrollIntoViewIfNeeded();
      const marks = plot.getByTestId('plot-marker');
      assert.equal(await marks.count(), 2);
      assert.deepEqual(await marks.locator('text').allTextContents(), ['330 s worst case', 'half the caches']);
      assert.deepEqual(await marks.evaluateAll((els) => els.map((e) => e.getAttribute('data-axis'))), ['x', 'y']);
      const at = () => marks.first().locator('line').evaluate((l) => ({ x1: +l.getAttribute('x1'), x2: +l.getAttribute('x2'), y1: +l.getAttribute('y1'), y2: +l.getAttribute('y2') }));
      const before = await at();
      // x = 330 of 0..700 between the plot's edges, 60 and 864: 60 + 330/700 × 804
      assert.ok(Math.abs(before.x1 - (60 + (330 / 700) * 804)) < 0.01, `vertical at x = 330 (${before.x1})`);
      assert.equal(before.x1, before.x2, 'a vertical line');
      assert.ok(before.y2 - before.y1 > 150, 'it spans the plot');
      const dash = await marks.first().locator('line').evaluate((l) => getComputedStyle(l).strokeDasharray);
      assert.notEqual(dash, 'none', 'dashed, not a curve');
      assert.match(await plot.locator('svg.w-svg').getAttribute('aria-label'), /marked: 330 s worst case \(x = 330\); half the caches \(y = 50\)/);
      await plot.locator('input[type=range]').nth(1).evaluate((el) => { el.value = '10'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.deepEqual(await at(), before, 'the marker stays where the author put it');
      // the label sits inside the plot, clear of the right edge
      const box = await marks.first().locator('text').boundingBox();
      const svg = await plot.locator('svg.w-svg').boundingBox();
      assert.ok(box.x >= svg.x && box.x + box.width <= svg.x + svg.width, 'the label fits inside the plot');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 7 · every curve of a plot is drawn', () => {
  test('two curves have two visible colours, each the same as its legend mark', async () => {
    const TWO = structuredClone(FAILOVER);
    TWO.id = 'v-two-curves';
    TWO.params.curves.push({ label: 'A flat line', expr: '40' });
    const t = lesson((x) => screenOf(x, 's-what-reaches-the-db').blocks.push(TWO));
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await showAll(page);
      const plot = page.locator('#v-two-curves');
      await plot.waitFor();
      const lines = await plot.locator('path.gv-curve').evaluateAll((els) => els.map((e) => getComputedStyle(e).stroke));
      const keys = await plot.locator('.gv-legend i').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      assert.equal(lines.length, 2);
      assert.ok(!lines.includes('none'), `no curve is invisible (${lines})`);
      assert.notEqual(lines[0], lines[1]);
      assert.deepEqual(keys, lines);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

describe('batch 7 · lines in a fill (item 7)', () => {
  test('a line break in a fill template starts a new line, in the prose form and the code form', async () => {
    // sd-http screen 2: the request line, then the Host line
    const HTTP = '{{1}} /orders HTTP/1.1\nHost: {{2}}';
    const t = lesson((x) => {
      screenOf(x, 's-ratio-words').turn.spec = { text: HTTP, blanks: [{ id: '1', answer: 'POST', accept: ['post'] }, { id: '2', answer: 'www.stubwhistle.example' }] };
      const code = structuredClone(screenOf(x, 's-ratio-words').turn);
      screenOf(x, 's-hit-ratio').turn = { ...code, id: 'tn-http-code', spec: { ...code.spec, code: true } };
      delete screenOf(x, 's-hit-ratio').skip;
    });
    const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve(t), viewport: LAPTOP });
    const { page } = s;
    try {
      await showAll(page);
      for (const [id, form] of [['tn-ratio-fill', 'prose'], ['tn-http-code', 'code']]) {
        const fill = page.locator(`[data-turn="${id}"] .fl-fill`);
        await fill.scrollIntoViewIfNeeded();
        const [b1, b2] = [await fill.locator('input').nth(0).boundingBox(), await fill.locator('input').nth(1).boundingBox()];
        assert.ok(b2.y >= b1.y + b1.height - 1, `${form}: the Host blank is on the line below the method blank (${b1.y} → ${b2.y})`);
        assert.ok(b2.x < b1.x + b1.width, `${form}: the second line starts at the left again`);
        assert.match(await fill.innerText(), /\/orders HTTP\/1\.1\s*\n\s*Host:/, `${form}: "Host:" starts its own line`);
      }
      assert.equal(await page.locator('[data-turn="tn-ratio-fill"] .fl-fill br.fl-br').count(), 1, 'one break for one \\n');
      assert.equal(await page.locator('.fl-fill br').count(), 1, 'no break anywhere else');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
