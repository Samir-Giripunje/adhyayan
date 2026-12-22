import { normBigO, leftRows } from '../../app/core/items.js';
import { rng, shuffle } from '../../app/core/util.js';

// As the learner types it: a text put in with setValue is not their own, and the end-of-unit screen would not keep it.
export const typeCode = (scope, code) => scope.evaluate((el, text) => { const cm = el.querySelector('.CodeMirror').CodeMirror; cm.replaceRange(text, { line: 0, ch: 0 }, { line: cm.lineCount(), ch: 0 }, '+input'); }, code);

// The end of a unit opens on what is coming; a paper already begun opens on its questions.
export async function startPaper(page) {
  await page.getByTestId('paper-intro').or(page.getByTestId('test-runner')).first().waitFor();
  if (await page.getByTestId('paper-intro').count()) await page.getByTestId('start-paper').click();
  await page.getByTestId('test-runner').waitFor();
}

export async function answer(page, scope, item) {
  const correct = (item.options || []).map((o, i) => [o, i]).filter(([o]) => o.correct);
  switch (item.kind) {
    case 'single': case 'pattern_id': case 'case': case 'assert_reason': case 'multi':
      for (const [o] of correct) await scope.locator(`.opts .opt-btn[data-option="${o.id}"]`).first().click();
      return;
    case 'numeric': case 'estimate': case 'predict_output':
      return scope.locator('.num-in').first().fill(String(item.answer.value));
    case 'complexity':
      for (const k of ['time', 'space']) {
        const sel = scope.locator(`select[aria-label="${k} complexity"]`);
        const values = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value));
        await sel.selectOption(values.find((v) => normBigO(v) === normBigO(item.answer[k])));
      }
      return;
    case 'order': {
      let cur = shuffle(item.options.map((o) => o.id), rng(item.id));
      if (cur.every((id, i) => id === item.answer.sequence[i])) cur = cur.slice(1).concat(cur[0]);
      for (let i = 0; i < cur.length; i++) {
        for (let j = cur.indexOf(item.answer.sequence[i]); j > i; j--) {
          await scope.locator('.order-list li').nth(j).getByRole('button', { name: 'move up' }).click();
          [cur[j - 1], cur[j]] = [cur[j], cur[j - 1]];
        }
      }
      return;
    }
    case 'match':
      for (const l of leftRows(item)) await scope.locator(`select[aria-label="match for row ${l.id}"]`).selectOption(item.answer.rows[l.id]);
      return;
    case 'trace':
      for (const [k, v] of Object.entries(item.answer.cells)) await scope.locator(`input[aria-label="cell ${k}"]`).fill(String(v));
      return;
    case 'passage':
      for (const [i, p] of item.parts.entries()) await answer(page, scope.locator('.ppart').nth(i), p);
      return;
    case 'code': case 'debug': {
      const ref = /```python\n([\s\S]*?)```/.exec(item.solution_md)[1];
      await scope.locator('.CodeMirror').waitFor();
      await typeCode(scope, ref);
      // the coding screen (practice: a pass shows the verdict; a test: "your last check counts"), or the small box of the
      // developer "kinds" page
      const submit = scope.getByRole('button', { name: 'Submit (adds held-out tests)' });
      if (await submit.count()) {
        await submit.click();
        await scope.locator('.test-out .test-row').first().waitFor({ timeout: 120000 });
      } else if (await scope.getByTestId('code-run').count() && !(await scope.getByTestId('code-submit').count())) {
        await scope.getByTestId('code-run').click();
        await scope.getByTestId('code-gentle-note').waitFor({ timeout: 120000 });
      } else {
        const exam = await scope.getByTestId('code-exam').count();
        await scope.getByTestId('code-submit').click();
        await scope.getByTestId(exam ? 'code-exam-note' : 'verdict').waitFor({ timeout: 120000 });
      }
      return;
    }
    case 'design': case 'explain': {
      const text = item.rubric.criteria.map((c) => `${c.text}.`).join(' ');
      // a practice run or quick check: write, compare, tick every point, done. Elsewhere: fill the box.
      if (!(await scope.getByTestId('written-text').count())) return scope.locator('textarea').fill(text);
      await scope.getByTestId('written-text').fill(text);
      await scope.getByTestId('written-compare').click();
      for (const tick of await scope.getByTestId('written-tick').all()) await tick.check();
      await scope.getByTestId('written-done').click();
      return;
    }
    default: throw new Error(item.kind);
  }
}
