// A wrong try never prints the answer: it says what is wrong about that try, and the explanation, which holds the
// answer, waits for the right one or for "Show me".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';
import { guarded, SIZES, LOOKS } from './desk-open.js';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const BECAUSE = 'Because the reasons hold the answer.';
const number = { id: 'tn-t-number', form: 'number', prompt_md: 'How many?', explain_md: BECAUSE, spec: { typed: true, answer: 4000, unit: 'reads/s', tolerance: 1, common_wrong: [{ value: 36000, why_md: 'Those are the hits.' }] } };
const order = { id: 'tn-t-order', form: 'order', prompt_md: 'Put the read in order.', explain_md: BECAUSE, spec: { items: [{ id: 'a', md: 'Ask the cache' }, { id: 'b', md: 'Miss' }, { id: 'c', md: 'Ask the database' }, { id: 'd', md: 'Keep the copy' }] } };
const output = { id: 'tn-t-output', form: 'output', prompt_md: 'What does it print?', explain_md: BECAUSE, spec: { answer: 'miss\nhit\nhit' } };

const lesson = () => {
  const t = structuredClone(demoScreens(flowLesson()));
  t.screens = [number, order, output].map((turn) => ({ id: `s-${turn.form}`, title: turn.form, md: 'Try it.', turn }));
  return { ...t, parts: screenParts(t) };
};

for (const look of LOOKS) test(`a wrong try says what is wrong with it and keeps the answer back (${look})`, { timeout: 90000 }, async () => {
  const topic = lesson();
  const d = guarded(await openScreen(app, 'light', ROUTE, { viewport: SIZES[1], look, setup: (c) => c.route('**/atlas/topics/sd-cache-basics/topic.json', (r) => r.fulfill({ json: topic })) }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  const turn = (id) => page.locator(`[data-turn="${id}"]`);
  const go = async (n) => { await page.evaluate((h) => { location.hash = h; }, `${ROUTE}/${n}`); await turn(topic.screens[n - 1].turn.id).waitFor(); };
  const reply = (id) => turn(id).locator('.d-reply').innerText();
  const kept = async (id) => assert.doesNotMatch(await reply(id), new RegExp(`${BECAUSE}|4,000|The answer`), 'the answer waits');
  const tryNumber = async (value) => { await turn(number.id).getByTestId('typed-number').fill(value); await turn(number.id).getByTestId('turn-check').click(); };

  await go(1);
  assert.equal(await turn(number.id).getByTestId('turn-show').count(), 0, 'nothing to give up on yet');
  await tryNumber('36000');
  assert.match(await reply(number.id), /Not quite: 36,000 reads\/s is too high\.\s+Those are the hits\./);
  await kept(number.id);
  await turn(number.id).getByTestId('turn-again').click();
  await tryNumber('10');
  assert.match(await reply(number.id), /10 reads\/s is too low\./);
  await kept(number.id);
  await turn(number.id).getByTestId('turn-show').click();
  assert.match(await reply(number.id), new RegExp(`The answer: 4,000 reads/s\\.[\\s\\S]*${BECAUSE}`));

  await go(2);
  await turn(order.id).getByTestId('turn-check').click();
  assert.match(await reply(order.id), /stands? in the right place|stand in the right place|None of the 4/);
  await kept(order.id);
  assert.equal(await turn(order.id).getByTestId('turn-show').count(), 1, 'Show me from the first wrong try');

  await go(3);
  await turn(output.id).locator('textarea').fill('miss\nmiss\nhit');
  await turn(output.id).getByTestId('turn-check').click();
  assert.match(await reply(output.id), /The first line is right; line 2 is not\./);
  await kept(output.id);
  assert.deepEqual(d.errors, []);
});
