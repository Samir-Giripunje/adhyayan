// The map of near-cells on the lesson desk: the four tasks by pointer and by keyboard alone, the dot held on the map,
// the shading agreeing with the numbers, both looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';
import { readFileSync } from 'node:fs';

const app = useApp();
// the lesson's own four screens with the map ("Who is near?", screens 6, 7, 8 and 12), on its own scene
const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/near-cells/${f}`, import.meta.url), 'utf8'));
const SCENE = fixture('scene.json');
const TOPIC = {
  id: 'py-running-python', title: 'Who is near', status: 'drafted', size: 'small',
  screens: fixture('screens.json').map(({ screen, block }, i) => ({ id: `s-${i + 1}`, title: screen, blocks: [{ ...block, id: `v-${i + 1}`, params: { ...block.params, places: SCENE.places } }] })),
};
const AHA = TOPIC.screens.map((x) => x.blocks[0].tasks[0].aha_md.replaceAll('*', '').slice(0, 24));

const open = (look, theme, size) => openDesk({ app, topic: TOPIC, look, theme, size });
// the tool in front, its numbers, and the marks on its map
const tools = (page) => {
  const tool = page.locator('[data-testid=near-cells]:visible');
  const you = tool.getByTestId('nc-you');
  return {
    tool, you,
    at: async () => [+await tool.getAttribute('data-x'), +await tool.getAttribute('data-y')],
    read: (k) => tool.locator(`[data-read=${k}] dd`).first().innerText(),
    marks: (state) => tool.locator(`.nc-svg .nc-place[data-state=${state}]`).count(),
    aha: (words) => page.locator('[data-testid=desk-aha]:visible').filter({ hasText: words }),
    // the dot dragged to a place of the map, in km
    drag: async (x, y) => {
      const from = await you.locator('.nc-you-edge').boundingBox();
      const to = await tool.locator('.nc-ground').boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + (x / 8) * to.width, to.y + (1 - y / 8) * to.height, { steps: 6 });
      await page.mouse.up();
    },
  };
};
async function agrees(t) {
  const [found, of] = (await t.read('found')).split(' of ').map(Number);
  assert.equal(await t.marks('given'), found, 'as many solid places as given');
  assert.equal(await t.marks('missed'), of - found, 'as many rings as missed');
  assert.equal(await t.marks('given') + await t.marks('far'), +await t.read('looked'));
}

test('the four tasks with the mouse; the dot stops at the edge; numbers and map agree; both looks', { timeout: 90000 }, async () => {
  const d = await open('house', 'dark', SIZES[1]);
  const { page } = d;
  const t = tools(page);

  await d.go(1);
  await t.tool.waitFor();
  assert.equal(await t.you.locator('.nc-arrows').count(), 1, 'untouched: arrows round the dot');
  assert.equal(await t.you.evaluate((e) => getComputedStyle(e).cursor), 'grab');
  assert.match(await t.read('nearest'), /given$/);
  assert.equal(await page.locator('[data-testid=desk-aha]:visible').count(), 0, 'not ticked at the start');
  await t.drag(2.1, 4.6);
  await t.aha(AHA[0]).waitFor();
  assert.equal(await t.you.locator('.nc-arrows').count(), 0);
  await agrees(t);
  await t.drag(-2, -2);
  assert.deepEqual(await t.at(), [0.02, 0.02]);
  await t.drag(11, 11);
  assert.deepEqual(await t.at(), [7.98, 7.98]);

  await d.go(2);
  assert.match(await t.read('nearest'), /^32 m, missed$/);
  // 32 m is under the dot at this scale: the glass shows it large, clear of you, across the line
  assert.equal(await t.tool.locator('.nc-glass[data-fate=missed] .nc-glass-dist').textContent(), '32 m');
  const apart = await t.tool.locator('.nc-glass').evaluate((g) => { const c = (q) => { const r = g.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; const [a, b] = c('.nc-glass-you'), [x, y] = c('.nc-glass-place[data-state=missed]'); return { px: Math.hypot(a - x, b - y), left: x < a }; });
  assert.ok(apart.px > 30 && apart.left, `the missed place stands beside you, to the left of the line (${apart.px}px)`);
  assert.equal(await t.read('cells'), '1');
  assert.equal(await t.tool.locator('.nc-asked:not(.nc-glass-asked)').count(), 1);
  await agrees(t);
  for (const look of LOOKS) { await d.look(look); await d.check(`one square, ${look}`); }
  await t.tool.getByTestId('nc-around').click();
  assert.equal(await t.read('cells'), '9');
  assert.equal(await t.tool.locator('.nc-asked:not(.nc-glass-asked)').count(), 9);
  assert.equal(await t.marks('missed'), 0);
  await t.aha(AHA[1]).waitFor();
  await agrees(t);

  await d.go(3);
  const asked = { 0.25: '81', 0.5: '25', 1: '9', 2: '9', 4: '9' };
  for (const [size, n] of Object.entries(asked)) {
    assert.equal(await t.aha(AHA[2]).count(), 0, `not before the last size (${size})`);
    await t.tool.locator(`[data-testid=nc-size][data-size="${size}"]`).click();
    assert.equal(await t.read('cells'), n);
    await agrees(t);
  }
  await t.aha(AHA[2]).waitFor();

  await d.go(4);
  await t.tool.getByTestId('nc-split').click();
  assert.equal(await t.tool.getByTestId('nc-size').count(), 0);
  await agrees(t);
  await t.drag(6.5, 6.8);
  assert.equal(await t.read('own'), '2 km wide');
  await t.aha(AHA[3]).waitFor();
  for (const look of LOOKS) { await d.look(look); await d.check(`split, ${look}`); }
  await t.tool.getByTestId('nc-again').click();
  assert.deepEqual(await t.at(), [2.45, 4.55]);
  assert.equal(await t.tool.getByTestId('nc-split').getAttribute('aria-pressed'), 'false');
  await d.end();
});

test('the four tasks with the keyboard alone, at 1280 by 720, by day in the Code look', { timeout: 90000 }, async () => {
  const d = await open('code', 'light', SIZES[0]);
  const { page } = d;
  const t = tools(page);
  const press = async (key, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };

  await d.go(1);
  await t.you.focus();
  assert.equal(await t.aha(AHA[0]).count(), 0);
  // west, a step at a time, until the line is crossed and the nearest place left behind
  await press('ArrowUp');
  for (let i = 0; i < 20 && !await t.aha(AHA[0]).count(); i++) await press('ArrowLeft');
  await t.aha(AHA[0]).waitFor();
  await t.tool.getByTestId('nc-said').filter({ hasText: 'missed' }).waitFor({ state: 'attached' });
  assert.equal(new URL(page.url()).hash.startsWith('#/dev/desk/1'), true, 'the arrows do not turn the page');
  await press('Home');
  assert.deepEqual(await t.at(), [2.45, 4.55]);
  await press('ArrowRight', 5);
  await press('ArrowDown');
  await press('Shift+ArrowUp');
  assert.deepEqual(await t.at(), [2.95, 4.95]);
  await press('Shift+ArrowLeft', 30);
  assert.equal((await t.at())[0], 0.02);
  await d.check('keys, at the edge');

  await d.go(2);
  await t.you.focus();
  await press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'nc-around', 'the dot, then the switches');
  await press('Space');
  await t.aha(AHA[1]).waitFor();

  await d.go(3);
  await t.tool.locator('[data-testid=nc-size][aria-checked=true]').focus();
  await press('ArrowLeft', 2);
  await press('ArrowRight', 4);
  assert.equal(await t.tool.locator('[data-testid=nc-size][aria-checked=true]').getAttribute('data-size'), '4');
  await t.aha(AHA[2]).waitFor();

  await d.go(4);
  await t.tool.getByTestId('nc-split').focus();
  await press('Enter');
  await press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'nc-you');
  await press('Shift+ArrowRight', 8);
  await press('Shift+ArrowUp', 4);
  await t.aha(AHA[3]).waitFor();
  await d.check('split by keys');
  await d.end();
});

test('at 1280 by 800 nothing of the map, the figures or the key is cut off', { timeout: 60000 }, async () => {
  for (const look of LOOKS) {
    const d = await open(look, 'light', { width: 1280, height: 800 });
    const t = tools(d.page);
    await d.go(4);
    await t.tool.getByTestId('nc-split').click();
    await t.drag(6.5, 6.8);
    await t.aha(AHA[3]).waitFor();
    const over = await t.tool.evaluate((e) => {
      const stage = e.closest('.d-tool-stage'), side = e.querySelector('.nc-side');
      return { stage: stage.scrollHeight - stage.clientHeight, side: side.scrollHeight - side.clientHeight, key: e.querySelector('.nc-key').getBoundingClientRect().bottom - stage.getBoundingClientRect().bottom };
    });
    assert.ok(over.stage <= 0 && over.side <= 0 && over.key <= 0, `${look}: ${JSON.stringify(over)}`);
    await d.end();
  }
});
