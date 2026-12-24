// The style guide's program blocks and its stepped picture. (Programs in a lesson: desk-program.test.js; pictures that ask:
// desk-pictures.test.js.)
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, animationsDone } from './harness.js';

const app = useApp();
const PY = 60000;

const editorText = (c) => c.locator('.CodeMirror').evaluate((el) => el.CodeMirror.getValue());
// Types over one line (0-based), as a learner would: a locked line refuses the change.
const setLine = (c, n, text) => c.locator('.CodeMirror').evaluate((el, [k, t]) => { const cm = el.CodeMirror; cm.replaceRange(t, { line: k, ch: 0 }, { line: k, ch: cm.getLine(k).length }, '+input'); }, [n, text]);

describe('lesson code cells and stepped pictures', () => {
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
