// Rows on the lesson desk, in both looks: the buttons, the chips, what waits for the question, the keyboard and words.
// SHOTS=<folder> also saves pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const blocks = JSON.parse(readFileSync(new URL('../fixtures/rows/blocks.json', import.meta.url), 'utf8'));
const scan = structuredClone(blocks['data-model']);
scan.params.lists[0].rows[11] = { id: 'r12', cells: ['Qw1Ce9', 'public', '10:30:07'], opens: 'answered' };
const rest = structuredClone(blocks.rest);
rest.params.acts.find((a) => a.id === 'off').opens = 'answered';
const guess = { type: 'turn', id: 'tn-sure', form: 'pick', prompt_md: 'Can the store be sure yet?', spec: { options: [{ id: 'a', md: 'Yes', why_md: 'Not yet.' }, { id: 'b', md: 'No', why_md: 'Right.', correct: true }] }, explain_md: 'Row 12 could be newer.' };
const TOPIC = { id: 'py-running-python', title: 'Rows', status: 'drafted', size: 'small', screens: [
  { id: 's-scan', title: 'Play the scan', md: 'Read the records one at a time.', blocks: [scan], turn: guess, guess: true, after_md: 'It could not.' },
  { id: 's-page', title: 'Page 2', md: 'Add, then ask.', blocks: [rest], turn: { ...guess, id: 'tn-page' }, guess: true, after_md: 'Three again.' },
  { id: 's-four', title: 'Four lists', md: 'Publish.', blocks: [blocks['event-streaming']] },
  { id: 's-places', title: 'Who reads next', md: 'Read on.', blocks: [blocks['event-places']] },
] };
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const btn = (page, id) => page.locator(`[data-testid=rr-act][data-id=${id}]:visible`);

test('a walk, a hidden row and a button that wait for the answer, both looks, keyboard', { timeout: 120000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'dark', size: SIZES[0] });
  const { page } = d;
  await d.go(1);
  const hidden = page.locator('[data-testid=rr-row][data-id=r12]:visible');
  assert.match(await hidden.innerText(), /\?/);
  await btn(page, 'next').focus();
  await page.keyboard.press('Enter');
  assert.match(await page.getByTestId('rr-says').innerText(), /1 record looked at, of 12\./);
  for (let i = 0; i < 10; i++) await btn(page, 'next').click();
  assert.equal(await btn(page, 'next').isDisabled(), true);
  await shot(page, 'scan-asleep');
  await page.getByTestId('guess-skip').click();
  assert.match(await hidden.innerText(), /Qw1Ce9/);
  assert.equal(await btn(page, 'next').isDisabled(), false);
  await btn(page, 'next').click();
  assert.match(await page.getByTestId('rr-says').innerText(), /12 records looked at, of 12\./);
  for (const look of LOOKS) { await d.look(look); await d.check(`scan, ${look}`); }
  await d.go(2);
  assert.equal(await btn(page, 'off').isDisabled(), true);
  assert.match(await btn(page, 'off').innerText(), /after your guess/);
  await btn(page, 'add').click();
  await shot(page, 'page-asleep');
  await page.getByTestId('guess-skip').click();
  assert.equal(await btn(page, 'off').isDisabled(), false);
  await btn(page, 'off').click();
  assert.equal(await page.locator('.rr-chips:visible em[data-is=wrong]').count(), 6);
  await page.getByTestId('rr-reset').click();
  assert.equal(await btn(page, 'off').isDisabled(), false, 'start again does not put it back to sleep');
  await d.go(3);
  for (let i = 0; i < 6; i++) await btn(page, 'pub').click();
  assert.equal(await page.locator('[data-testid=rr-list][data-id=p1]:visible [data-testid=rr-row]').count(), 3);
  await page.locator('.rr-words summary:visible').click();
  assert.match(await page.locator('.rr-words:visible').innerText(), /Partition 1: 5121 placed; 5121 paid; 5121 cancelled\./);
  await d.go(4);
  const mark = page.locator('[data-testid=rr-mark][data-id=sg]:visible');
  const before = (await mark.boundingBox()).y;
  await btn(page, 'r48').click();
  assert.match(await mark.innerText(), /Suggestions next: 49/);
  assert.ok((await mark.boundingBox()).y > before);
  await d.check('places');
  await d.go(1);
  assert.match(await page.getByTestId('rr-says').innerText(), /12 records/, 'what was pressed stays');
  await d.end();
});

test('a row slides to its new place, and nothing moves with reduced motion', { timeout: 60000 }, async () => {
  for (const [motion, moving] of [['no-preference', true], ['reduce', false]]) {
    const d = await openDesk({ app, topic: TOPIC, look: 'code', theme: 'dark', motion });
    const { page } = d;
    await d.go(2);
    await btn(page, 'add').click();
    const n = await page.locator('[data-testid=rr-row][data-id=e18]:visible').evaluate((e) => e.getAnimations().length);
    assert.equal(n > 0, moving, motion);
    await d.end();
  }
});
