// A program to write: on the hands-on page of a unit, and in the second try at a unit test's writing. A wrong try says
// what was expected and where Python stopped, the text survives a reload, a right one counts as the lesson's practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { typeCode, startPaper } from './answer.js';
import { guarded } from './desk-open.js';
import { obligations } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';

const app = useApp();
const SHOP = { name: 'shop.py', code: 'def price(name):\n    return {"tea": 30}[name]\n', note_md: 'The shop\'s own code.' };
const solutionOf = (item) => /```python\n([\s\S]*?)```/.exec(item.solution_md)[1];

async function run(page, how) {
  await page.getByTestId('desk-run').click();
  await page.waitForFunction((h) => { const p = document.querySelector('.d-page'); return p.dataset.end === h && !p.hasAttribute('data-running') && !document.querySelector('[data-testid=desk-sentence]')?.textContent.includes('…'); }, how, { timeout: 90000 });
}

test('hands-on: the task beside the file, a given file as a tab, what went wrong, and a pass that is kept', { timeout: 170000 }, async () => {
  const { progress: walked, c } = walkedProgress({ until: (E) => E.topics['emb-cosine']?.studiedDay != null });
  const progress = { ...walked, events: walked.events.filter((e) => !(e.type === 'graded' && e.cls === 'code' && e.topic === 'emb-cosine')) }; // the lesson read, its program not written yet
  const unit = c.model.info['emb-cosine'].unit;
  const setup = (context) => context.route('**/atlas/topics/emb-cosine/items.json', async (route) => {
    const items = await (await route.fetch()).json();
    for (const x of items) if (x.class === 'code') x.given = [SHOP];
    return route.fulfill({ json: items });
  });
  const s = guarded(await openWith(app, 'dark', `#/c/${EMB}/u/${unit}/lab`, progress, { setup, viewport: { width: 1280, height: 800 } }));
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // the unit's own exercises come first; each can be left for later
  for (let i = 0; i < 12 && !(await page.getByTestId('desk-tab-given-shop.py').count()); i++) { await page.getByTestId('runner-next').click(); await page.locator('.d-page[data-ready] .CodeMirror').waitFor(); await page.waitForTimeout(300); }
  const id = await page.locator('.d-page[data-ready]').getAttribute('data-item');
  const task = c.items['emb-cosine'].find((x) => x.id === id);
  await s.both('a program to write');
  await page.getByTestId('desk-tab-given-shop.py').click();
  await page.getByText('def price(name):').first().waitFor();
  await s.both('its given file');
  await page.getByTestId('desk-tab-file').click();

  await typeCode(page.locator('.d-page'), 'import shop\nprint("price", shop.price("tea"))\nprint(totl)\n');
  await page.reload();
  await page.locator('.d-page[data-ready] .CodeMirror').waitFor();
  assert.match(await page.locator('.CodeMirror').innerText(), /shop\.price/, 'the text survives a reload');
  await run(page, 'error');
  assert.match(await page.locator('.d-said').innerText(), /price 30[\s\S]*totl/, 'what it printed, and the name Python does not know');
  assert.equal(await page.locator('.is-stop').count(), 1, 'the line it stopped at');
  await s.both('it stopped with an error');

  await typeCode(page.locator('.d-page'), 'print("not this")\n');
  await run(page, 'done');
  assert.equal(await page.locator('.d-page[data-done]').count(), 0);
  await s.both('it runs, and does something else');
  await typeCode(page.locator('.d-page'), solutionOf(task));
  await page.getByTestId('desk-run').click();
  await page.locator('.d-page[data-done]').waitFor({ timeout: 90000 });
  await s.both('solved');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'graded' && e.ctx === 'lab' && e.correct), null, { timeout: WAIT_MS });
  while (await page.getByTestId('runner-next').count()) { await page.getByTestId('runner-next').click(); await page.waitForTimeout(200); }
  await page.getByTestId('answers').waitFor();
  await s.both('the end of the hands-on work');
  await s.end();
});

test('hands-on before any lesson with a program: the page says what comes here', async () => {
  const { progress, c } = walkedProgress({ until: () => true });
  const bare = (route) => route.fulfill({ json: { schema: 'adhy.lab/1', exercises: [] } });
  const s = guarded(await openWith(app, 'light', `#/c/${EMB}/u/${c.model.info['emb-cosine'].unit}/lab`, { ...progress, events: [] }, { setup: (context) => context.route('**/units/*.lab.json', bare) }));
  await s.page.getByTestId('no-hands-on').waitFor();
  await s.both('nothing to write yet');
  await s.end();
});

test('the second try at the writing: no hints or shown answer, an error is said, the text stays, and handing in proves it', { timeout: 170000 }, async () => {
  const due = (E, d, m) => obligations(m, E, nextStudyDay(d, m.budget.study)).list.some((o) => o.id === 'lab:emb-cosine');
  // the second try is offered only after the writing in the unit test did not pass
  const learner = { answer: ({ ctx, item }) => (ctx === 'paper' && item.class === 'code' ? { correct: false } : {}) };
  const { progress, c } = walkedProgress({ until: due, learner, offset: (d, m) => nextStudyDay(d, m.budget.study) });
  const s = guarded(await openWith(app, 'light', `#/test/start/${encodeURIComponent('lab:emb-cosine')}`, progress));
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('paper-intro').or(page.getByTestId('revision-done')).first().waitFor({ timeout: WAIT_MS });
  if (await page.getByTestId('revision-done').count()) { await s.both('a last look before it'); await page.getByTestId('revision-done').click(); }
  await startPaper(page);
  for (let i = 0; i < 40 && !(await page.locator('.d-page .CodeMirror').count()); i++) { await page.getByTestId('test-next').click(); await page.waitForTimeout(250); }
  assert.equal(await page.getByTestId('desk-hint').count() + await page.getByTestId('runner-showme').count(), 0, 'no hints, no shown answer');
  const id = await page.locator('.d-page').getAttribute('data-item');
  const task = Object.values(c.sealed).flatMap((x) => Object.values(x).flat()).concat(Object.values(c.items).flat()).find((x) => x?.id === id);
  await typeCode(page.locator('.d-page'), 'raise ValueError("my own message")');
  await run(page, 'error');
  assert.match(await page.locator('.d-said').innerText(), /my own message/, 'the message is shown');
  await s.both('an error in the second try');
  // left and come back to: the text is kept
  await page.reload();
  await page.locator('.d-page[data-ready] .CodeMirror').waitFor({ timeout: WAIT_MS });
  assert.match(await page.locator('.CodeMirror').innerText(), /my own message/);
  await typeCode(page.locator('.d-page'), solutionOf(task));
  await run(page, 'done');
  for (let i = 0; i < 40 && !(await page.getByTestId('submit-test').count()); i++) { await page.getByTestId('test-next').click(); await page.waitForTimeout(250); }
  await page.getByTestId('submit-test').click();
  await page.getByTestId('result').waitFor({ timeout: 120000 });
  assert.equal(await page.getByTestId('result-lesson').getAttribute('data-group'), 'write');
  await s.both('its result');
  await s.end();
});
