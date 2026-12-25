// `>>>` reaches the screen's given files and the program's names; a picture stopped at a question keeps what comes later
// unreadable; a drawing that follows prefers-color-scheme follows the app's own day and night; an earlier answer takes the
// empty pane; a queue's chart keeps its axis title.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { QUEUE } from '../../app/core/demo-pictures.js';

const app = useApp();
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><style>rect{fill:#fff}@media (prefers-color-scheme:dark){rect{fill:#000}}</style><rect width="200" height="100"/></svg>';
const base = { ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [] };
const turn = { type: 'turn', id: 'tn-next', form: 'pick', prompt_md: 'What happens next?', spec: { options: [{ id: 'a', md: 'nothing' }, { id: 'b', md: 'it is saved', correct: true }] }, explain_md: 'It is saved.' };
const asked = (x) => ({ type: 'diagram', title: 'An order', alt: 'An order is sent and saved.', start: 1, pauses: [{ before: 2, turn }], ...x });
const SEQUENCE = asked({ kind: 'sequence', id: 'dg-seq', spec: { participants: [{ id: 'a', label: 'Browser' }, { id: 'b', label: 'Server' }], messages: [{ from: 'a', to: 'b', label: 'the order' }, { from: 'b', to: 'a', label: 'saved' }, { from: 'a', to: 'b', label: 'thank you' }] } });
const NODES = asked({ kind: 'flow', id: 'dg-flow', spec: { nodes: ['one', 'two', 'three', 'four'].map((id) => ({ id, label: id })), edges: [{ from: 'one', to: 'two' }, { from: 'two', to: 'three' }, { from: 'three', to: 'four' }] } });
const TOPIC = {
  ...base,
  screens: [
    { id: 's-try', title: 'Try the shop', md: 'Run it, then ask.', blocks: [{ type: 'code_cell', id: 'cc-shop', lang: 'python', file: 'mine.py', readonly: true, code: 'import shop\ntotal = shop.price("tea") * 2\nprint(total)',
      given: [{ name: 'shop.py', code: 'def price(item):\n    return {"tea": 30}[item]', note_md: 'The price list.' }] }] },
    { id: 's-drawn', title: 'A drawing', md: 'Night or day.', blocks: [{ type: 'diagram', kind: 'image', id: 'dg-night', title: 'A sheet', alt: 'A plain sheet.', spec: { src: 'atlas/assets/night-sheet.svg', width: 200, height: 100, credit: 'Drawn here', license: 'CC0' } }] },
    { id: 's-seq', title: 'In order', md: 'Step through it.', blocks: [SEQUENCE] },
    { id: 's-flow', title: 'By the arrows', md: 'Step through it.', blocks: [NODES] },
    { id: 's-again', title: 'What you said', md: 'Your answer from before.', blocks: [{ type: 'carried', title: 'What you said', turns: ['tn-next'] }] },
    { id: 's-queue', title: 'The line', md: 'Size it.', blocks: [QUEUE] },
  ],
};
const serve = (topic) => async (c) => {
  await c.route(`**/atlas/topics/${topic.id}/topic.json`, (r) => r.fulfill({ json: topic }));
  await c.route('**/atlas/assets/night-sheet.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
};

for (const look of ['house', 'code']) {
  test(`${look}: >>> imports the given file, and has the program's names once it has run`, { timeout: 90000 }, async () => {
    const d = guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/1`, { viewport: SIZES[0], look, setup: serve(TOPIC) }));
    const { page } = d;
    const note = page.getByTestId('desk-given-here');
    const type = page.getByTestId('desk-type');
    const say = async (line, came) => {
      await page.waitForFunction(() => document.querySelector('[data-testid=desk-type]')?.readOnly === false);
      await type.fill(line);
      await type.press('Enter');
      await page.waitForFunction((t) => document.querySelector('[data-testid=desk-talk]').innerText.includes(t), came);
    };
    await page.getByRole('tab', { name: '>>>' }).click();
    await note.first().waitFor();
    assert.equal(await note.first().innerText(), 'shop.py can be imported here. After you press Run, your program’s names are here too.');
    await say('import shop; shop.price("tea") + 1', '31');
    await page.getByRole('tab', { name: /mine\.py/ }).click();
    await page.getByRole('button', { name: /^Run/ }).click();
    await page.locator('.d-page[data-end="done"]').waitFor();
    await page.getByRole('tab', { name: '>>>' }).click();
    await note.nth(1).waitFor();
    assert.match(await note.nth(1).innerText(), /names are here, as it last ran/);
    await say('total + 1', '61');
    assert.doesNotMatch(await page.getByTestId('desk-talk').innerText(), /adhy|Error/, 'the load itself is not shown');
    await d.end();
  });

  // (Code draws on the editor's ground, which is dark by day too: a drawing there is the one for the night)
  test(`${look}: a drawing follows the ground it stands on, not the computer's day and night`, async () => {
    for (const [app_, computer] of [['dark', 'light'], ['light', 'dark']]) {
      const d = guarded(await openScreen(app, computer, `#/c/system-design/t/${TOPIC.id}/2`, { viewport: SIZES[0], look, setup: serve(TOPIC) }));
      const { page } = d;
      const img = page.locator('img.dg-img');
      await img.waitFor();
      await page.evaluate(async (t) => (await import('./app/looks/theme.js')).applyTheme(t), app_);
      await page.waitForTimeout(400);
      const shot = (await img.screenshot()).toString('base64');
      const grey = await page.evaluate(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(i.width / 2, i.height / 2, 1, 1).data[0]; }, shot);
      assert.equal(grey < 128, look === 'code' || app_ === 'dark', `app ${app_}, computer ${computer}: ${grey}`);
      await d.close();
    }
  });
}

for (const [n, kind] of [[3, 'a sequence'], [4, 'a node picture']]) {
  test(`${kind} stopped at a question shows nothing of what comes after, even after a wrong answer`, async () => {
    const d = guarded(await openScreen(app, 'light', `#/c/system-design/t/${TOPIC.id}/${n}`, { viewport: SIZES[0], look: 'code', setup: serve(TOPIC) }));
    const { page } = d;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const pause = page.locator('.d-pause');
    const later = () => page.locator('.d-drawing [data-veil]').evaluateAll((els) => els.map((e) => getComputedStyle(e).visibility));
    await page.getByTestId('desk-step').click();
    await pause.locator('[data-option="a"]').click();
    await pause.getByTestId('turn-check').click();
    await pause.locator('[data-testid="desk-turn"][data-state="wrong"]').waitFor();
    const hidden = await later();
    assert.ok(hidden.length > 0 && hidden.every((v) => v === 'hidden'), JSON.stringify(hidden));
    await pause.getByTestId('turn-again').click();
    await pause.locator('[data-option="b"]').click();
    await pause.getByTestId('turn-check').click();
    await page.getByTestId('desk-step').click();
    await page.waitForFunction(() => !document.querySelector('.d-drawing [data-veil]'));
    await d.end();
  });
}

test('an earlier answer takes the empty pane, and a short screen keeps the queue chart’s axis title', async () => {
  const d = guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/5`, { viewport: { width: 1280, height: 800 }, look: 'house', setup: serve(TOPIC) }));
  const { page } = d;
  await page.locator('.d-desk .d-carried').waitFor();
  assert.equal(await page.locator('.d-read .d-carried').count(), 0);
  await page.evaluate((h) => { location.hash = h; }, `#/c/system-design/t/${TOPIC.id}/6`);
  await page.locator('.d-graph[data-kind="queue"] svg').waitFor();
  await page.waitForTimeout(400);
  const fits = await page.locator('.d-graph[data-kind="queue"]').evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
  assert.ok(fits, 'the whole chart is in its box');
  await d.end();
});
