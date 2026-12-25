// What waits for a screen's question (`opens: "answered"`, app/opens.js), and what stays in sight beside a later
// question (`beside`, app/views/desk/earlier.js), in a real browser and in both looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS } from './desk-open.js';

const app = useApp();
const pick = (id, prompt) => ({ type: 'turn', id, form: 'pick', prompt_md: prompt, spec: { options: [{ id: 'a', md: 'One' }, { id: 'b', md: 'Six' }], answer: 'b' }, explain_md: 'Every account has a place of its own.' });
const boxes = {
  type: 'visual', id: 'v-boxes', widget: 'shard-boxes', title: 'Six accounts, two rules', alt: 'Six accounts in three boxes.',
  params: { boxes: ['1', '2', '3'], chips: ['101', '102', '103', '104', '105', '106'], rules: [{ id: 'range', label: 'By range', holds: { 1: ['101', '102'], 2: ['103', '104'], 3: ['105', '106'] } }, { id: 'hash', label: 'By hash', opens: 'answered', holds: { 1: ['101', '104'], 2: ['102', '105'], 3: ['103', '106'] } }], questions: [] },
};
const table = { type: 'compare', opens: 'answered', title: 'Who holds what', columns: ['Shard', 'Accounts'], rows: [['1', '101, 104'], ['2', '102, 105']] };
const TOPIC = {
  format: 'screens',
  screens: [
    { id: 's-boxes', title: 'Where they go', md: 'Six accounts.', blocks: [boxes], turn: pick('t-1', 'How many accounts?'), guess: true },
    { id: 's-again', title: 'The same again', md: 'Look at the boxes while you answer.', beside: 's-boxes', turn: pick('t-2', 'And how many now?') },
    { id: 's-table', title: 'A table that waits', md: 'Guess first.', blocks: [table], turn: pick('t-3', 'Who holds 105?'), guess: true },
  ],
};

for (const look of LOOKS) {
  test(`${look}: a guess stays a guess, and what was shown stays in sight`, async () => {
    const d = await openDesk({ app, topic: TOPIC, look, theme: 'dark', size: { width: 1280, height: 800 } });
    const { page } = d;
    await d.go(1);
    const hash = page.locator('[data-testid="sb-rule"][data-id="hash"]');
    assert.equal(await hash.isDisabled(), true, 'the second rule sleeps');
    assert.match(await hash.innerText(), /after your guess/);
    await page.getByTestId('guess-skip').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="sb-rule"][data-id="hash"]').disabled);
    assert.equal(await hash.getAttribute('data-woke'), '', 'the eye is drawn to it');

    await d.go(2);
    const earlier = page.getByTestId('desk-earlier');
    await page.waitForTimeout(800);
    assert.notEqual(await earlier.getAttribute('data-at'), 'link', 'three boxes are seen beside the question');
    assert.equal(await earlier.getByTestId('shard-boxes').count(), 1, 'the tool itself, not its title and caption');
    assert.equal(await earlier.locator('[data-testid="sb-rule"][data-id="hash"]').isDisabled(), false, 'nothing waits when it is shown again');
    const over = await page.evaluate(() => [...document.querySelectorAll('.d-read, .d-asks-box')].map((x) => x.scrollHeight - x.clientHeight));
    assert.ok(over.every((n) => n <= 2), `nothing scrolls for it: ${over}`);

    await d.go(3);
    await page.getByTestId('opens-waits').waitFor();
    assert.equal(await page.locator('.d-compare').count(), 0, 'the table is not there yet');
    await page.getByTestId('guess-skip').click();
    await page.locator('.d-compare').waitFor();
    await d.go(1);
    assert.equal(await hash.isDisabled(), false, 'awake on a later visit');
    assert.deepEqual(d.errors, []);
    await d.close();
  });
}
