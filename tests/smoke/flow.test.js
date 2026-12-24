// Questions about what a program prints, in the style guide: they compare his words with the output the lesson states.
// (A lesson in steps is on the lesson page: older-lessons.test.js.)
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';

const app = useApp();

describe('flow lesson · output turns', () => {
  test('an output turn compares the prediction with the stated output and never runs the code', async () => {
    const s = await openScreen(app, 'light', '?dev=1#/dev/kit');
    const { page } = s;
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    try {
      const kit = page.locator('#sg-flow');
      await kit.waitFor();
      const out = kit.locator('[data-testid="turn"][data-form="output"]');
      assert.ok(await out.count() >= 2);
      assert.deepEqual([...new Set(await out.evaluateAll((els) => els.map((e) => e.dataset.state)))].sort(), ['idle', 'right']);
      assert.deepEqual([...new Set(await kit.locator('[data-testid="turn"]').evaluateAll((els) => els.map((e) => e.dataset.state)))].sort(), ['idle', 'right', 'shown', 'wrong'], 'every saved state the style guide shows survives the check on saved values');
      assert.equal(await page.getByTestId('turn-run').count(), 0, 'no Run it');
      assert.doesNotMatch(await kit.innerText(), /Run it|Starting Python/);
      const typed = out.filter({ has: page.locator('textarea') }).first();
      await typed.locator('textarea').fill('wrong guess');
      await typed.getByTestId('turn-check').click();
      assert.equal(await typed.getAttribute('data-state'), 'wrong');
      assert.equal(asked.filter((u) => /py-worker|pyodide/.test(u)).length, 0, 'nothing that runs code is loaded');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});
