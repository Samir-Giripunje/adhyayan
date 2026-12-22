// A code task in a practice run and on the Lab page: a wrong try says what was expected, the learner's text survives a
// reload, a right one passes, and it counts as the topic's code practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, useApp, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { typeCode, startPaper } from './answer.js';
import { obligations } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';

const app = useApp();
const set = (page, code) => page.locator('.ct .CodeMirror').evaluate((el, c) => el.CodeMirror.setValue(c), code);

for (const theme of THEMES) {
  test(`code task (${theme}): the Lab page shows it beside the editor, a miss says what happened, a pass is saved`, async () => {
    const { progress, c } = walkedProgress({ until: (E) => E.topics['emb-cosine']?.studiedDay != null });
    const task = c.items['emb-cosine'].find((x) => x.class === 'code' && x.use === 'set');
    const reference = /```python\n([\s\S]*?)```/.exec(task.solution_md)[1];
    const s = await openWith(app, theme, `#/c/${EMB}/u/${c.model.info['emb-cosine'].unit}/lab`, progress);
    const card = s.page.getByTestId('lab-code').first();
    await card.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
    const prompt = await card.locator('.ct-task').boundingBox(), editor = await card.locator('.ct-work').boundingBox();
    assert.ok(editor.x > prompt.x + prompt.width - 1, 'the editor sits beside the task');
    await card.locator('.CodeMirror').click();
    await s.page.keyboard.press('ControlOrMeta+A');
    await s.page.keyboard.type('# half done');
    await s.page.reload();
    await card.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
    assert.match(await card.locator('.CodeMirror').innerText(), /half done/, 'the text survives a reload');
    await set(s.page, task.code);
    await card.getByTestId('code-submit').click();
    await card.getByTestId('code-result').waitFor({ timeout: 120000 });
    assert.equal(await card.getByTestId('verdict').count(), 0, 'the starter does not pass');
    assert.ok(await card.locator('[data-testid="code-check"][data-passed="false"], .cc-tb').count() > 0, 'it says what went wrong');
    await set(s.page, reference);
    await card.getByTestId('code-submit').click();
    await card.getByTestId('verdict').waitFor({ timeout: 120000 });
    await s.page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'graded' && e.ctx === 'lab' && e.correct), null, { timeout: WAIT_MS });
    assert.deepEqual(s.errors, []);
    await s.close();
  });
}

test('code task in the second try: no hints or shown answer, Run says what went wrong, the text stays, and handing in proves the writing', async () => {
  const due = (E, d, m) => obligations(m, E, nextStudyDay(d, m.budget.study)).list.some((o) => o.id === 'lab:emb-cosine');
  // the second try is offered only after the writing in the unit test did not pass
  const learner = { answer: ({ ctx, item }) => (ctx === 'paper' && item.class === 'code' ? { correct: false } : {}) };
  const { progress, c } = walkedProgress({ until: due, learner, offset: (d, m) => nextStudyDay(d, m.budget.study) });
  const s = await openWith(app, 'light', `#/test/start/${encodeURIComponent('lab:emb-cosine')}`, progress);
  const { page } = s;
  try {
    await page.getByTestId('paper-intro').or(page.getByTestId('revision-done')).first().waitFor({ timeout: WAIT_MS });
    if (await page.getByTestId('revision-done').count()) await page.getByTestId('revision-done').click();
    await startPaper(page);
    for (let i = 0; i < 40 && !(await page.getByTestId('code-exam').count()); i++) await page.getByTestId('test-next').click();
    const box = page.getByTestId('code-exam'), card = page.getByTestId('runner-card');
    await box.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
    assert.equal(await page.getByRole('button', { name: /hint|answer/i }).count(), 0, 'no hints, no shown answer');
    const id = await page.locator('[data-testid="runner-card"] [data-item]').getAttribute('data-item');
    const task = Object.values(c.sealed).flatMap((x) => Object.values(x).flat()).concat(Object.values(c.items).flat()).find((x) => x?.id === id);
    await typeCode(card, 'raise ValueError("my own message")');
    await box.getByTestId('code-run').click();
    await box.getByTestId('code-gentle-note').waitFor({ timeout: 120000 });
    assert.match(await box.innerText(), /my own message/, 'the message is shown');
    // left and come back to: the text is kept
    await page.reload();
    await box.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
    assert.match(await box.locator('.CodeMirror').innerText(), /my own message/);
    await typeCode(card, /```python\n([\s\S]*?)```/.exec(task.solution_md)[1]);
    await box.getByTestId('code-run').click();
    await box.getByTestId('code-gentle-note').waitFor({ timeout: 120000 });
    assert.equal(await box.locator('[data-testid="code-check"][data-passed="false"]').count(), 0);
    assert.equal(await box.getByTestId('verdict').count(), 0);
    await page.getByTestId('submit-test').click();
    await page.getByTestId('result').waitFor({ timeout: 120000 });
    assert.equal(await page.getByTestId('result-lesson').getAttribute('data-group'), 'write');
    assert.deepEqual(s.errors, []);
  } finally { await s.close(); }
});
