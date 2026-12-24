// The map of near-cells on the lesson desk: the four tasks by pointer and by keyboard alone, the dot held on the map,
// the shading agreeing with the numbers, both looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';
import { places } from '../near-places.js';

const app = useApp();
const when = (...c) => ({ all: c.map(([v, op, value]) => ({ var: v, op, value })) });
const tool = (id, params, task, aha) => ({ type: 'visual', id, widget: 'near-cells', title: 'Who is near', goal_md: 'Move your dot.', alt: 'A map of places with a dot to drag.', params: { places: places(), start: [3, 3.8], ...params }, tasks: [{ id: `t-${id}`, prompt: `Do ${id}.`, when: task, aha_md: aha }] });
const TOPIC = {
  id: 'py-running-python', title: 'Near cells', status: 'drafted', size: 'small',
  screens: [
    { id: 's-own', title: 'Your square', blocks: [tool('own', { start: [2.45, 4.55] }, when(['nearest_lost', '==', 1]), 'Over the line.')] },
    { id: 's-around', title: 'The squares around', blocks: [tool('around', { controls: ['around'] }, when(['around', '==', 1], ['missed', '==', 0]), 'Nothing missed.')] },
    { id: 's-size', title: 'Five sizes', blocks: [tool('size', { controls: ['size'], around: true }, when(['sizes_tried', '>=', 5]), 'All five.')] },
    { id: 's-split', title: 'Split', blocks: [tool('split', { controls: ['around', 'split'], around: true }, when(['split', '==', 1], ['own_side', '>=', 2]), 'Wide squares.')] },
  ],
};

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
  await t.drag(3, 3.8);
  await t.aha('Over the line.').waitFor();
  assert.equal(await t.you.locator('.nc-arrows').count(), 0);
  await agrees(t);
  await t.drag(-2, -2);
  assert.deepEqual(await t.at(), [0.02, 0.02]);
  await t.drag(11, 11);
  assert.deepEqual(await t.at(), [7.98, 7.98]);

  await d.go(2);
  assert.match(await t.read('nearest'), /^32 m, missed$/);
  assert.equal(await t.tool.locator('.nc-nearest[data-fate=missed]').count(), 1);
  assert.equal(await t.read('cells'), '1');
  assert.equal(await t.tool.locator('.nc-asked').count(), 1);
  await agrees(t);
  for (const look of LOOKS) { await d.look(look); await d.check(`one square, ${look}`); }
  await t.tool.getByTestId('nc-around').click();
  assert.equal(await t.read('cells'), '9');
  assert.equal(await t.tool.locator('.nc-asked').count(), 9);
  assert.equal(await t.marks('missed'), 0);
  await t.aha('Nothing missed.').waitFor();
  await agrees(t);

  await d.go(3);
  const asked = { 0.25: '81', 0.5: '25', 1: '9', 2: '9', 4: '9' };
  for (const [size, n] of Object.entries(asked)) {
    assert.equal(await t.aha('All five.').count(), 0, `not before the last size (${size})`);
    await t.tool.locator(`[data-testid=nc-size][data-size="${size}"]`).click();
    assert.equal(await t.read('cells'), n);
    await agrees(t);
  }
  await t.aha('All five.').waitFor();

  await d.go(4);
  await t.tool.getByTestId('nc-split').click();
  assert.equal(await t.tool.getByTestId('nc-size').count(), 0);
  await agrees(t);
  await t.drag(6.5, 6.8);
  assert.equal(await t.read('own'), '2 km wide');
  await t.aha('Wide squares.').waitFor();
  for (const look of LOOKS) { await d.look(look); await d.check(`split, ${look}`); }
  await t.tool.getByTestId('nc-again').click();
  assert.deepEqual(await t.at(), [3, 3.8]);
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
  await press('ArrowRight', 5);
  await press('ArrowUp');
  await press('ArrowDown');
  await press('Shift+ArrowDown');
  await press('Shift+ArrowUp');
  assert.deepEqual(await t.at(), [2.95, 4.55]);
  await press('Home');
  assert.deepEqual(await t.at(), [2.45, 4.55]);
  await press('Shift+ArrowRight');
  await press('ArrowRight');
  await press('Shift+ArrowDown');
  await press('ArrowDown', 3);
  await press('ArrowUp');
  await press('ArrowDown');
  await t.tool.getByTestId('nc-said').filter({ hasText: 'Nearest of all' }).waitFor({ state: 'attached' });
  // walk on along the row, a step at a time, until a line is crossed and the nearest place left behind
  for (let i = 0; i < 20 && !await t.aha('Over the line.').count(); i++) await press('ArrowRight');
  await t.aha('Over the line.').waitFor();
  assert.equal(new URL(page.url()).hash.startsWith('#/dev/desk/1'), true, 'the arrows do not turn the page');
  await press('Shift+ArrowLeft', 30);
  assert.equal((await t.at())[0], 0.02);
  await d.check('keys, at the edge');

  await d.go(2);
  await t.you.focus();
  await press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'nc-around', 'the dot, then the switches');
  await press('Space');
  await t.aha('Nothing missed.').waitFor();

  await d.go(3);
  await t.tool.locator('[data-testid=nc-size][aria-checked=true]').focus();
  await press('ArrowLeft', 2);
  await press('ArrowRight', 4);
  assert.equal(await t.tool.locator('[data-testid=nc-size][aria-checked=true]').getAttribute('data-size'), '4');
  await t.aha('All five.').waitFor();

  await d.go(4);
  await t.tool.getByTestId('nc-split').focus();
  await press('Enter');
  await press('Shift+Tab', 2);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), 'nc-you');
  await press('Shift+ArrowRight', 7);
  await press('Shift+ArrowUp', 6);
  await t.aha('Wide squares.').waitFor();
  await d.check('split by keys');
  await d.end();
});
