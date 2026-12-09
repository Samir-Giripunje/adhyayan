// App batch 5 in the real app, on the style guide's frozen example turns (#/dev/kit): an order turn says how to move,
// numbers its slots only after the first move, and moves by drag and by the arrows; a sequence/memory picture and the
// carried history are in the later tests of this file as they land.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';

const app = useApp();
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
