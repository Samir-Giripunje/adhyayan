// The paper sheet on the lesson desk, in both looks: the two versions, a signature, lines that wait for the answer, and a
// later screen that keeps the sheet and lights the lines its words speak of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const card = { type: 'paper', id: 'p-card', form: 'page', title: 'BasketStore', from: 'Rhys, Monday', before: { name: 'Version 1', now: 'Version 2', by: 'Rhys, Friday' }, sign: 'Your signature', sign_opens: 'answered', lines: [
  { head: 'What it does' },
  { id: 'read', label: 'Read', md: 'Ask two.', was: 'Ask one.' },
  { id: 'sweep', label: 'Sweeping', md: 'Deleted after 10 days.', new: true },
  { id: 'size', label: 'Size', md: '4 million customers.', gone: true },
  { id: 'why', label: 'Why', md: 'Because a copy was away.', opens: 'answered' },
  ...Array.from({ length: 14 }, (_, i) => ({ id: `n${i}`, label: `N${i}`, md: `A line of the page, number ${i}, long enough to take its room.` })),
] };
const TOPIC = { id: 'py-running-python', title: 'Paper', status: 'drafted', size: 'small', screens: [
  { id: 's-sheet', title: 'The page', md: '**INTERVIEWER.** Read it.', blocks: [card], turn: { type: 'turn', id: 't1', form: 'pick', prompt_md: 'Sign it?', spec: { options: [{ id: 'a', md: 'Yes', correct: true }, { id: 'b', md: 'No', why_md: 'Look again.' }] } } },
  { id: 's-again', title: 'One line of it', md: 'Read the thirteenth line.', beside: 's-sheet', lit: ['n12'] },
] };

test('the two versions, the signature, a line that waits, and the lit line of a sheet shown again', { timeout: 100000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'dark', size: SIZES[0] });
  const { page } = d;
  await d.go(1);
  const line = (id) => page.locator(`[data-testid=desk-paper] [data-line=${id}]`);
  assert.equal(await page.locator('.d-speaker').first().innerText(), 'INTERVIEWER.');
  assert.match(await line('why').innerText(), /shown after your answer/i);
  assert.equal(await page.getByTestId('paper-sign').isDisabled(), true);
  assert.equal(await line('sweep').getAttribute('data-state'), 'new');
  assert.equal(await line('size').isVisible(), false, 'the House shows a line taken out only under Before');
  await d.look('code');
  assert.equal(await line('size').isVisible(), true);
  assert.match(await line('read').locator('del').innerText(), /Ask one/);
  await page.getByTestId('paper-before').focus();
  await page.keyboard.press('Enter');
  assert.equal(await line('sweep').count(), 0);
  assert.match(await line('read').innerText(), /Ask one/);
  assert.match(await page.locator('[data-testid=desk-paper] header').innerText(), /Rhys, Friday/);
  await page.getByTestId('paper-now').click();
  await page.getByText('Yes', { exact: true }).click();
  await page.getByRole('button', { name: /^Check/ }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=opens-waits]'));
  await page.getByTestId('paper-sign').click();
  assert.equal(await page.getByTestId('paper-signed').innerText(), 'you');
  for (const look of LOOKS) { await d.look(look); await d.check(`signed, ${look}`); }
  await d.go(2);
  const lit = line('n12');
  await lit.waitFor();
  assert.equal(await lit.getAttribute('data-lit'), '');
  assert.equal(await line('n1').getAttribute('data-quiet'), '');
  assert.equal(await line('sweep').getAttribute('data-state'), null, 'nothing is marked new on a sheet shown again');
  const seen = await lit.evaluate((el) => { const box = el.closest('.d-pieces').getBoundingClientRect(); const r = el.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; });
  assert.ok(seen, 'the lit line was brought into sight');
  for (const look of LOOKS) { await d.look(look); await d.check(`shown again, ${look}`); }
  await d.end();
});
