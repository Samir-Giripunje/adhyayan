// Giving a question up, a test handed in empty, and code in the words as it was written.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, WAIT_MS } from './harness.js';
import { openWith, testDay } from './state.js';
import { startPaper } from './answer.js';

const app = useApp();

describe('every answer gets its explanation', () => {
  test('a practice question can be given up, and then the worked answer is open', async () => {
    const s = await openScreen(app, 'light', '#/practice/topic/system-design/sd-dns');
    const { page } = s;
    try {
      // tasks and written answers have ways of their own: go on to the first question
      const showMe = page.getByTestId('runner-showme');
      await page.locator('.d-page[data-item]').waitFor({ timeout: WAIT_MS });
      for (let i = 0; i < 20 && !(await showMe.count()); i++) {
        if (await page.getByTestId('written-stuck').count()) await page.getByTestId('written-stuck').click();
        await page.getByTestId('runner-next').click();
      }
      await showMe.click();
      await page.getByTestId('verdict-why').waitFor();
      assert.match(await page.getByTestId('verdict').innerText(), /Here is how it goes/);
      await page.getByTestId('runner-next').waitFor();
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

test('text in backticks keeps its edge spaces, and a code block in a choice keeps its lines', async () => {
  const s = await openScreen(app, 'light', '#/', {});
  try {
    const out = await s.page.evaluate(async () => {
      const { mdToHtml } = await import('/app/lib.js');
      return [mdToHtml('it prints ` hi `', true, false), mdToHtml('```python\nif x:\n    y()\n```', true, false)];
    });
    // the text inside the code, whatever colours it
    const texts = await s.page.evaluate((list) => list.map((h) => { const d = document.createElement('div'); d.innerHTML = h; return d.querySelector('code').textContent; }), out);
    assert.equal(texts[0], ' hi ');
    assert.equal(texts[1], 'if x:\n    y()');
    assertNoErrors(s.errors, 'rendering');
  } finally { await s.close(); }
});

test('a unit test handed in blank offers the test, and nothing to reread', async () => {
  const { progress } = testDay();
  const s = await openWith(app, 'light', '#/test/start/unit%3Aemb-u1-meaning', progress, { viewport: { width: 1280, height: 900 } });
  const { page } = s;
  try {
    await startPaper(page);
    for (let i = 0; i < 80 && !(await page.getByTestId('submit-test').count()); i++) await page.getByTestId('test-next').click();
    await page.getByTestId('submit-test').click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Hand it in' });
    if (await confirm.count()) await confirm.first().click();
    await page.getByTestId('take-test').waitFor({ timeout: WAIT_MS });
    const body = await page.locator('.app-body').first().innerText();
    assert.match(body, /Nothing was answered yet\./);
    assert.doesNotMatch(body, /Test passed|reread|Read .* again/i);
    if (process.env.PICS) await page.screenshot({ path: `${process.env.PICS}/5a-blank-test-1280.png` });
    assertNoErrors(s.errors, 'a blank test');
  } finally { await s.close(); }
});
