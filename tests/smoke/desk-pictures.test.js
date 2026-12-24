// What a learner can do with a picture on the lesson page, in both looks: a numbered step of the text and its part of the
// picture light each other, a sequence can be broken at a few places, and the names of a long one stay in sight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const messages = [['a', 'b', 'POST /orders', 1], ['b', 'c', 'save it', 2], ['c', 'b', 'saved', 2], ['b', 'a', '201 Created', 3], ['a', 'b', 'GET /orders/1', 4], ['b', 'a', 'the order', 4], ['a', 'b', 'GET /me', 5], ['b', 'a', 'the name', 5]]
  .map(([from, to, label, step]) => ({ from, to, label, step }));
const parts = [['a', 'Browser'], ['b', 'Server'], ['c', 'Database']].map(([id, label]) => ({ id, label }));
const picture = (x = {}) => ({ type: 'diagram', kind: 'sequence', id: 'dg-buy', title: 'One order', alt: 'A browser sends an order, the server saves it.', spec: { participants: parts, messages, ...x } });
const TOPIC = {
  ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: [
    { id: 's-linked', title: 'Steps and lines', md: '1. The order goes out.\n2. The server saves it.\n3. The answer comes back.\n4. The page asks for it.\n5. And for the name.', blocks: [picture()] },
    { id: 's-broken', title: 'Break it', md: 'Something goes wrong once.', blocks: [{ ...picture({ faults: { prompt_md: 'How many orders are there?', outcomes: ['no order', 'one order'], ok: 'one order', predict: true, points: [
      { id: 'f-lost', kind: 'cut', label: 'The request is lost', outcome: 'no order', md: 'It never came.', between: ['a', 'b'], after: 0, skip: [1, 2, 3, 4] },
      { id: 'f-late', kind: 'crash', label: 'The server stops at the end', outcome: 'one order', md: 'It was saved before.', at: 'b', after: 7 }] } }), id: 'dg-broken' }] },
  ],
};

test('text and picture light each other; a fault is placed, guessed and kept', async () => {
  const d = guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/1`, { viewport: SIZES[0], look: 'house', setup: (c) => c.route(`**/atlas/topics/${TOPIC.id}/topic.json`, (r) => r.fulfill({ json: TOPIC })) }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.d-drawing svg.dg-svg').waitFor();
  const lit = () => page.locator('.d-drawing svg.dg-svg .dg-item.is-lit').evaluateAll((els) => els.map((e) => e.dataset.key));
  await page.locator('.d-read li[data-step="2"]').hover();
  await page.waitForFunction(() => document.querySelector('.d-drawing svg.dg-dim'));
  assert.deepEqual(await lit(), ['m:1', 'm:2']);
  await d.check('a step pointed at');
  await page.locator('.d-read h1').hover();
  await page.waitForFunction(() => !document.querySelector('.d-drawing svg.dg-dim'));
  await page.locator('.d-read li[data-step="4"]').focus();
  assert.deepEqual(await lit(), ['m:4', 'm:5'], 'with the keyboard too');
  await page.evaluate(() => document.activeElement.blur());
  await page.locator('.d-drawing .dg-item[data-key="m:0"]').first().hover();
  await page.waitForFunction(() => document.querySelector('.d-read li[data-lit]')?.dataset.step === '1');
  await page.locator('.d-read h1').hover();
  await page.getByTestId('desk-step-through').click();
  await page.waitForFunction(() => document.querySelector('.d-read li[data-lit]')?.dataset.step === '1');
  await page.locator('.d-page h1').click();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.d-read li[data-lit]')?.dataset.step === '2');
  await d.both('walked one step on');
  // a long one: its names stay at the top while he reads down
  const names = await page.evaluate(() => { const box = document.querySelector('.d-drawing'); box.scrollTop = 1e5; const n = document.querySelector('.dg-heads .dg-label').getBoundingClientRect(); return { scrolled: box.scrollTop, off: n.top - box.getBoundingClientRect().top }; });
  assert.ok(names.off >= -1 && names.off < 60, JSON.stringify(names));

  await page.getByTestId('desk-next').click();
  const box = page.getByTestId('desk-faults');
  await box.waitFor();
  assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'try', 'the fault is his next move');
  await d.both('nothing placed yet');
  await box.locator('[data-option="f-lost"]').click();
  assert.equal(await page.getByTestId('desk-fault-end').getAttribute('data-state'), 'ask', 'first he says what comes of it');
  assert.equal(await page.locator('.dg-fz.is-on').getAttribute('data-fault'), 'f-lost');
  await d.both('a fault placed');
  await page.getByTestId('desk-fault-say').last().click();
  assert.match(await page.getByTestId('desk-fault-end').innerText(), /You said one order; it is no order\.\s+It never came\./);
  assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'next');
  await d.both('not what he said');
  // the place further down is brought into view, and can be chosen in the picture too
  await box.locator('[data-option="f-late"]').click();
  await page.getByTestId('desk-fault-say').last().click();
  assert.match(await page.getByTestId('desk-fault-end').innerText(), /As you said: one order\./);
  assert.ok(await page.evaluate(() => { const b = document.querySelector('.d-drawing').getBoundingClientRect(), f = document.querySelector('.dg-fz.is-on .dg-fz-dot').getBoundingClientRect(); return f.top >= b.top && f.bottom <= b.bottom; }), 'the fault is in view');
  await d.both('as he said');
  await page.reload();
  await box.waitFor();
  assert.equal(await box.getAttribute('data-fault'), 'f-late');
  assert.deepEqual(await box.locator('.d-fault-end').allInnerTexts(), ['one order', 'no order', 'one order'], 'what he found out stays');
  await d.end();
});

test('a picture that asks on the way: a guess is never marked, a question is, and his place and answers come back after a reload', async () => {
  const demo = demoTopic(flowLesson());
  const d = guarded(await openScreen(app, 'light', `#/c/system-design/t/${demo.id}/3`, { viewport: SIZES[0], look: 'code', setup: (c) => c.route(`**/atlas/topics/${demo.id}/topic.json`, (r) => r.fulfill({ json: demo })) }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const at = (n) => page.waitForFunction((x) => document.querySelector('.d-picture-count')?.textContent.trim() === x, `Step ${n} of 6`);
  const on = () => page.getByTestId('desk-step').click();
  await at(1);
  assert.equal(await page.getByTestId('desk-step-back').isDisabled(), true);
  await on();
  const pause = page.locator('.d-pause');
  await pause.waitFor();
  await at(1); // it stops before step 2
  assert.match(await page.getByTestId('desk-step').innerText(), /Skip this one/);
  if (process.env.PICS) for (const l of ['house', 'code']) { await d.look(l); await page.screenshot({ path: `${process.env.PICS}/pause-guess-${l}.png` }); }
  await d.both('a guess on the way');
  await pause.locator('[data-option="a"]').click();
  await pause.getByTestId('guess-lock').click();
  assert.equal(await pause.getByTestId('desk-guess').getAttribute('data-state'), 'locked');
  assert.match(await page.getByTestId('desk-step').innerText(), /Next step/);
  await on();
  await at(2);
  await on();
  await pause.locator('[data-option="b"]').click();
  await pause.getByTestId('turn-check').click();
  assert.equal(await pause.getByTestId('desk-turn').getAttribute('data-state'), 'wrong');
  if (process.env.PICS) for (const l of ['house', 'code']) { await d.look(l); await page.screenshot({ path: `${process.env.PICS}/pause-wrong-${l}.png` }); }
  await d.both('a question on the way, not yet');
  await pause.getByTestId('turn-again').click();
  await pause.locator('[data-option="a"]').click();
  await pause.getByTestId('turn-check').click();
  assert.equal(await pause.getByTestId('desk-turn').getAttribute('data-state'), 'right');
  await on();
  await at(3);
  assert.equal(await pause.count(), 0);
  await page.getByTestId('desk-step-back').click();
  await at(2);
  await page.reload();
  await at(2);
  await on();
  await at(3); // an answered question does not stop him again
  await page.getByTestId('desk-step-back').click();
  await page.getByTestId('desk-step-back').click();
  await at(1);
  await on();
  await at(2);
  await d.end();
});
