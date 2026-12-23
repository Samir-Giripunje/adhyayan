// Round 9, as a learner meets it: a program that never ends keeps what it printed and can be stopped; a program that
// stops in a check is said in plain words with its line.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB, testDay } from './state.js';
import { startPaper } from './answer.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const DEMO = demoTopic(flowLesson());
const serveDemo = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => route.fulfill({ json: DEMO }));
const set = (loc, code) => loc.locator('.CodeMirror').evaluate((el, c) => el.CodeMirror.setValue(c), code);

async function openCells(page) {
  await page.locator('[data-testid="lesson"][data-flow]').waitFor();
  await page.getByTestId('guess-skip').first().click();
  await page.getByTestId('flow-show-all').click();
  await page.locator('[data-testid="code-cell"]').first().waitFor();
}

describe('a program that goes wrong', () => {
  test('a loop keeps its first lines and has a Stop button; a stopped run is not a try', async () => {
    const s = await openScreen(app, 'light', '#/c/system-design/t/sd-cache-basics', { setup: serveDemo });
    const { page } = s;
    try {
      await openCells(page);
      const cell = page.locator('[data-testid="code-cell"][data-cell="cc-with-late"]');
      await set(cell, 'n = 0\nwhile True:\n    n += 1\n    print("round", n)\n');
      await cell.getByTestId('cell-run').click();
      await cell.getByTestId('run-stop').click({ timeout: 120000 });
      await cell.getByTestId('cell-long').waitFor();
      assert.equal(await cell.getByTestId('cell-long').innerText(), 'You stopped it.');
      const printed = await cell.getByTestId('cell-stdout').innerText();
      assert.match(printed, /^round 1\n[\s\S]*round 20$/);
      assert.equal(await cell.getByTestId('cell-verdict').count(), 0, 'nothing is judged');
      // and the next run works in a fresh Python
      await set(cell, 'print("back")\n');
      await cell.getByTestId('cell-run').click();
      await cell.locator('[data-testid="cell-stdout"]', { hasText: 'back' }).waitFor({ timeout: 120000 });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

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

describe('nothing is given away before the learner tries', () => {
  test('the whole lesson holds what follows an untried guess until it is opened; a blank is one width', async () => {
    const s = await openScreen(app, 'light', '#/c/system-design/t/sd-cache-basics', { setup: serveDemo });
    const { page } = s;
    try {
      await page.locator('[data-testid="lesson"][data-flow]').waitFor();
      await page.getByTestId('flow-show-all').click();
      const held = page.getByTestId('held').first();
      await held.waitFor();
      assert.equal(await held.getByTestId('flow-answer').isVisible(), false);
      await held.locator('summary').click();
      await held.getByTestId('flow-answer').waitFor();
      const sizes = await page.locator('input.fl-blank').evaluateAll((e) => e.map((x) => x.size));
      assert.ok(sizes.every((n) => n === 14), `every empty blank is the same width: ${sizes}`);
      assertNoErrors(s.errors);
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
