// A code task in a practice run and on the Lab page: a wrong try says what was expected, the learner's text survives a
// reload, a right one passes, and it counts as the topic's code practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, useApp, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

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
