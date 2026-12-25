// A fault put into a sequence changes what "Step through it" tells: nothing that never happened is stepped to or listed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk } from './desk-open.js';

const app = useApp();
const seq = { type: 'diagram', id: 'dg-order', kind: 'sequence', title: 'One order', alt: 'A browser sends an order to a server, which saves it, charges and replies; the browser may send it again.', spec: {
  participants: [{ id: 'br', label: 'Browser', type: 'client' }, { id: 'ap', label: 'Server', type: 'server' }],
  messages: [{ from: 'br', to: 'ap', label: 'POST /orders' }, { from: 'ap', kind: 'note', label: 'save order and charge card' }, { from: 'ap', to: 'br', kind: 'reply', label: '201 Created' }, { from: 'br', to: 'ap', label: 'POST /orders again' }, { from: 'ap', kind: 'note', label: 'save again' }],
  faults: { prompt_md: 'Put a fault somewhere.', outcomes: ['one charge', 'two charges'], points: [{ id: 'dies', kind: 'crash', at: 'ap', after: 1, label: 'The server dies before saving', outcome: 'one charge', md: 'Nothing was saved.', skip: [2, 3] }, { id: 'lost', kind: 'cut', between: ['br', 'ap'], after: 2, label: 'The reply is lost', outcome: 'two charges', md: 'It was saved.', skip: [3] }] },
} };
const TOPIC = { format: 'screens', screens: [{ id: 's-order', title: 'An order', md: 'Put the fault somewhere.', blocks: [seq] }] };

test('stepping walks the story of the fault that is picked', async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'dark', size: { width: 1280, height: 800 } });
  const { page } = d;
  await d.go(1);
  await page.locator('[data-testid="desk-faults"] [data-option="dies"]').click();
  await page.getByTestId('desk-step-through').click();
  const said = [];
  for (let i = 0; i < 9; i++) {
    said.push(await page.locator('.d-picture-says').innerText());
    const next = page.getByTestId('desk-step');
    if (await next.isDisabled()) break;
    await next.click();
  }
  assert.equal(said.length, 4, said.join(' | '));
  assert.match(said[1], /The fault\s+Fault: The server dies before saving/);
  assert.ok(!said.join(' ').includes('charge card') && !said.join(' ').includes('201'), said.join(' | '));
  const words = await page.locator('.d-in-words').textContent();
  assert.ok(words.includes('dies before saving') && !words.includes('charge card'), words);
  // another fault: the picture stands finished again, and walks the other story
  await page.locator('[data-testid="desk-faults"] [data-option="lost"]').click();
  await page.getByTestId('desk-step-through').click();
  await page.getByTestId('desk-step').click();
  assert.match(await page.locator('.d-picture-says').innerText(), /charge card/);
  assert.deepEqual(d.errors, []);
  await d.close();
});
