// Round 9, as a learner meets it: a program that stops in a check is said in plain words with its line.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB, testDay } from './state.js';
import { startPaper } from './answer.js';

const app = useApp();
const set = (loc, code) => loc.locator('.CodeMirror').evaluate((el, c) => el.CodeMirror.setValue(c), code);

describe('a program that goes wrong', () => {
  test('a practice task: an error names the line in plain words, with Python’s own message folded away', async () => {
    const { progress, c } = walkedProgress({ until: (E) => E.topics['emb-cosine']?.studiedDay != null });
    const s = await openWith(app, 'light', `#/c/${EMB}/u/${c.model.info['emb-cosine'].unit}/lab`, progress);
    try {
      const card = s.page.getByTestId('lab-code').first();
      await card.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
      await set(card, 'def f():\n    pass\nprint(totl)\n');
      await card.getByTestId('code-submit').click();
      const says = card.getByTestId('stop-says').first();
      await says.waitFor({ timeout: 120000 });
      assert.match(await says.innerText(), /stopped on line 3[\s\S]*name that Python doesn’t know[\s\S]*print\(totl\)[\s\S]*NameError/);
      assert.equal(await card.locator('[data-testid="cell-traceback"]').isVisible(), false);
      // another try is in front; the worked answer is one step further and still there
      const again = card.getByTestId('code-again');
      assert.match(await again.innerText(), /Try again/);
      assert.equal(await card.getByTestId('code-solution').count(), 0);
      await again.getByTestId('code-try-again').click();
      await again.getByTestId('code-show').click();
      await card.getByTestId('code-solution').waitFor();
      assert.deepEqual(s.errors, []);
    } finally { await s.close(); }
  });
});

describe('every answer gets its explanation', () => {
  test('a practice question can be given up, and then the worked answer is open', async () => {
    const s = await openScreen(app, 'light', '#/practice/topic/system-design/sd-dns');
    const { page } = s;
    try {
      // tasks and written answers have ways of their own: go on to the first question
      const card = page.getByTestId('runner-card'), showMe = page.getByTestId('runner-showme');
      await card.waitFor({ timeout: WAIT_MS });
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
