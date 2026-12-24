// A wrong fill-in says which gaps are wrong and why, never what goes there. A screen whose question has the desk keeps
// the earlier table it goes on from: under the question, or behind a key where there is no room for both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';

const app = useApp();
const blank = (id, answer, why) => ({ id, answer, options: [answer, 'kale', 'plum'], ...(why ? { why_md: why } : {}) });
const table = { type: 'compare', title: 'The fruit and their days', columns: ['Fruit', 'Days'], rows: [['pear', '5'], ['fig', '2'], ['plum', '4'], ['date', '30'], ['lime', '21'], ['melon', '7']] };
const TOPIC = {
  ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: [
    { id: 's-table', title: 'The table', md: 'Read the days.', blocks: [table] },
    { id: 's-asks', title: 'Which goes first?', md: 'The days are in the table.', beside: 's-table', turn: { type: 'turn', id: 'tn-first', form: 'pick', prompt_md: 'Which fruit goes first?', spec: { options: [{ id: 'a', md: 'the pear' }, { id: 'b', md: 'the fig', correct: true }] } } },
    { id: 's-fill', title: 'Fill it in', md: 'Two gaps.', turn: { type: 'turn', id: 'tn-fill', form: 'fill', prompt_md: 'Which fruit is which?', spec: { text: 'The {{1}} keeps 5 days and the {{2}} keeps 2.', blanks: [blank('1', 'pear'), blank('2', 'fig', 'Look at the shorter row of the table.')] } } },
  ],
};
const open = async (stop, look, viewport) => guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/${stop}`, { viewport, look, setup: (c) => c.route(`**/atlas/topics/${TOPIC.id}/topic.json`, (r) => r.fulfill({ json: TOPIC })) }));

for (const look of ['house', 'code']) {
  test(`${look}: a wrong fill-in marks the wrong gap, keeps the right one and gives its reason`, async () => {
    const d = await open(3, look, SIZES[0]);
    const { page } = d;
    const gaps = page.locator('.d-question[data-form="fill"] [data-blank]');
    await gaps.nth(0).selectOption('pear');
    await gaps.nth(1).selectOption('plum');
    await page.getByTestId('turn-check').click();
    const marks = page.locator('.d-gap-mark');
    await marks.nth(1).waitFor();
    assert.deepEqual(await marks.evaluateAll((els) => els.map((e) => e.dataset.is)), ['right', 'wrong']);
    const said = await page.locator('.d-question[data-form="fill"] .d-reply').innerText();
    assert.match(said, /1 of 2 gaps is right/);
    assert.match(said, /Look at the shorter row/);
    assert.doesNotMatch(said, /\bfig\b/, 'never the answer');
    assert.equal(await gaps.nth(0).inputValue(), 'pear');
    await gaps.nth(1).selectOption('kale'); // changed: its mark goes, the right one stays
    await page.waitForFunction(() => document.querySelectorAll('.d-gap-mark').length === 1);
    assert.equal(await marks.first().getAttribute('data-is'), 'right');
    await d.check(`fill, ${look}`);
    await d.close();
  });

  test(`${look}: the earlier table is seen with the question, or opens from a key`, async () => {
    const d = await open(2, look, SIZES[0]);
    const { page } = d;
    const earlier = page.getByTestId('desk-earlier');
    await earlier.locator('table').waitFor();
    assert.equal(await earlier.getAttribute('data-small'), null);
    await d.check(`beside, ${look}`);
    await page.setViewportSize({ width: 1280, height: 520 });
    await page.getByTestId('desk-earlier-open').click();
    const over = page.getByTestId('desk-earlier-over');
    await over.locator('table').waitFor();
    await page.keyboard.press('Escape');
    await over.waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).hash, `#/c/system-design/t/${TOPIC.id}/2`);
    assert.deepEqual(d.errors, []);
    await d.close();
  });
}
