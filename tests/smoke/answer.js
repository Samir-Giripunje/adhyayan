// Answers what stands on the desk, as a learner does: in a practice, a quick check, a test and the few questions before a course.
import { normBigO, leftRows } from '../../app/core/items.js';

// As the learner types it: a text put in with setValue is not their own, and the end-of-unit screen would not keep it.
export const typeCode = (scope, code) => scope.evaluate((el, text) => { const cm = el.querySelector('.CodeMirror').CodeMirror; cm.replaceRange(text, { line: 0, ch: 0 }, { line: cm.lineCount(), ch: 0 }, '+input'); }, code);
export const reference = (item) => /```python\n([\s\S]*?)```/.exec(item.solution_md)[1];
export const CHOICE = ['single', 'multi', 'assert_reason', 'pattern_id', 'case'];

// The end of a unit opens on what is coming; a paper already begun opens on its questions.
export async function startPaper(page) {
  await page.getByTestId('paper-intro').or(page.getByTestId('test-runner')).first().waitFor();
  if (await page.getByTestId('paper-intro').count()) await page.getByTestId('start-paper').click();
  await page.getByTestId('test-runner').waitFor();
}

// One question, right or wrong. An order that is to be wrong stays as it lies.
export async function answer(scope, item, right = true) {
  if (CHOICE.includes(item.kind)) {
    const list = scope.locator('.d-options').first();
    for (const o of right ? item.options.filter((x) => x.correct) : [item.options.find((x) => !x.correct)]) await list.locator(`[data-option="${o.id}"]`).click();
    return;
  }
  switch (item.kind) {
    case 'numeric': case 'estimate': case 'predict_output': return scope.locator('.d-blank').first().fill(right ? String(item.answer.value) : '12345');
    case 'complexity': for (const k of ['time', 'space']) {
      const s = scope.locator(`select[aria-label="${k}"]`);
      const values = await s.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
      await s.selectOption(values.find((v) => (normBigO(v) === normBigO(item.answer[k])) === right));
    } return;
    case 'match': for (const [i, l] of leftRows(item).entries()) { const s = scope.locator('select').nth(i); if (right) await s.selectOption(item.answer.rows[l.id]); else await s.selectOption({ index: 1 }); } return;
    case 'trace': for (const [k, v] of Object.entries(item.answer.cells)) await scope.locator(`[data-blank="${k}"]`).fill(right ? String(v) : '0.123'); return;
    case 'passage': for (const [i, p] of item.parts.entries()) await answer(scope.locator('.d-parts > li').nth(i), p, right); return;
    case 'order': if (right) for (const [i, id] of item.answer.sequence.entries()) {
      const at = async () => (await scope.locator('.d-order > li').evaluateAll((els) => els.map((e) => e.dataset.item))).indexOf(id);
      for (let j = await at(); j > i; j--) await scope.locator(`.d-order > li[data-item="${id}"] [data-way="up"]`).click();
    } return;
    default: throw new Error(item.kind);
  }
}

// The question in front, answered and left behind, in a run (practice, quick check, recall) or a test.
//   right(item): whether to answer it right → { item, ran: in a run it was checked at once }
export async function answerFront(page, all, right = () => true) {
  const desk = page.locator('.d-page[data-item]');
  const id = await desk.getAttribute('data-item');
  const item = all[id];
  if (!item) throw new Error(`no such question: ${id}`);
  const ok = right(item);
  const test = await page.getByTestId('test-next').count();
  if (['code', 'debug'].includes(item.kind)) {
    await desk.locator('.CodeMirror').waitFor();
    await typeCode(desk, ok ? reference(item) : 'print("not this")\n');
    if (!test) { await page.getByTestId('desk-run').click(); await page.waitForFunction((d) => { const p = document.querySelector('.d-page'); return p.dataset.end && !p.hasAttribute('data-running') && (!d || p.hasAttribute('data-done')) && !document.querySelector('[data-testid=desk-sentence]')?.textContent.includes('…'); }, ok, { timeout: 90000 }); }
  } else if (item.rubric) {
    const text = item.rubric.criteria.map((c) => `${c.text}.`).join(' ');
    if (test) await desk.locator('textarea').first().fill(text);
    else {
      await page.getByTestId('written-text').fill(text);
      await page.getByTestId('written-compare').click();
      if (ok) for (const tick of await page.getByTestId('written-tick').all()) await tick.check();
      await page.getByTestId('written-done').click();
    }
  } else {
    await answer(desk, item, ok);
    if (!test) { await page.getByTestId('runner-check').click(); await page.getByTestId('verdict').waitFor(); }
  }
  return { item, ok };
}
export async function goOn(page) {
  const before = await page.evaluate(() => `${location.hash} ${document.querySelector('.d-page')?.dataset.item || ''} ${document.querySelector('.d-numbers [aria-current]')?.textContent || ''}`);
  await page.getByTestId('test-next').or(page.getByTestId('runner-next')).first().click();
  await page.waitForFunction((b) => `${location.hash} ${document.querySelector('.d-page')?.dataset.item || ''} ${document.querySelector('.d-numbers [aria-current]')?.textContent || ''}` !== b, before);
}
// All of them, to the page after the last one. → what was asked
export async function answerAll(page, all, right) {
  const asked = [];
  while (await page.locator('.d-page[data-item]').count()) {
    if (asked.length > 80) throw new Error('it never ended');
    asked.push(await answerFront(page, all, right));
    await goOn(page);
  }
  return asked;
}
