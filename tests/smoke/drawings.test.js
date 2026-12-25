// The lesson's drawings on a laptop: a picture of our own takes each look's colours, a stepped sequence shown again beside
// later words is finished and readable, and a long sequence closes its rows up so that it stands whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';

const app = useApp();
const SRC = 'atlas/assets/sd-test-own.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120"><style>:root{--paper:#fff;--ink:#000}</style><rect width="320" height="120" fill="var(--paper)"/><text x="16" y="66" font-size="20" fill="var(--ink)">cache</text></svg>';
const parts = [['a', 'Catalog'], ['b', 'Cache'], ['c', 'Database']].map(([id, label]) => ({ id, label }));
const messages = Array.from({ length: 10 }, (_, i) => (i % 2 ? { from: 'b', to: 'a', label: 'here it is', kind: 'reply' } : { from: 'a', to: 'b', label: 'got book 812?' }));
const sequence = { type: 'diagram', kind: 'sequence', id: 'dg-read', title: 'Ten messages', alt: 'A catalog asks a cache five times.', start: 1, spec: { participants: parts, messages } };
const TOPIC = {
  ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: [
    { id: 's-own', title: 'Our own', md: 'A picture.', blocks: [{ type: 'diagram', kind: 'image', id: 'dg-own', title: 'The cache', alt: 'The word cache.', spec: { src: SRC, credit: 'Test', licence: 'CC0', width: 320, height: 120 } }] },
    { id: 's-read', title: 'A long read', md: 'Step through it.', blocks: [sequence] },
    { id: 's-after', title: 'After it', md: 'Look back.', beside: 's-read' },
  ],
};
const open = async (stop) => guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/${stop}`, { viewport: SIZES[0], look: 'house', setup: async (c) => {
  await c.route(`**/atlas/topics/${TOPIC.id}/topic.json`, (r) => r.fulfill({ json: TOPIC }));
  await c.route(`**/${SRC}`, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }));
} }));

test('a picture of our own takes the look\'s colours', async () => {
  const d = await open(1);
  const { page } = d;
  const read = () => page.evaluate(() => {
    const host = document.querySelector('.d-drawing .dg-own'), root = host?.shadowRoot;
    return root?.querySelector('text') && { text: getComputedStyle(root.querySelector('text')).fill, ink: getComputedStyle(host).color, paper: getComputedStyle(root.querySelector('rect')).fill };
  });
  for (const look of ['house', 'code']) {
    await d.look(look);
    await page.waitForFunction(() => document.querySelector('.d-drawing .dg-own')?.shadowRoot?.querySelector('text'));
    const got = await read();
    assert.equal(got.text, got.ink, look);
    assert.equal(got.paper, 'none', look);
  }
  assert.deepEqual(d.errors, []);
  await d.close();
});

test('a long sequence stands whole; shown again beside later words it is finished', async () => {
  const d = await open(2);
  const { page } = d;
  await page.locator('.d-drawing svg.dg-svg').first().waitFor();
  await page.waitForFunction(() => { const b = document.querySelector('.d-drawing'); return b.scrollHeight <= b.clientHeight + 4; });
  await page.evaluate((h) => { location.hash = h; }, `#/c/system-design/t/${TOPIC.id}/3`);
  await page.getByTestId('desk-step-through').waitFor();
  assert.equal(await page.locator('.d-drawing svg.dg-dim').count(), 0, 'nothing is held back or faded');
  assert.equal(await page.locator('.d-drawing svg.dg-svg .dg-msg').count(), 10);
  assert.deepEqual(d.errors, []);
  await d.close();
});
