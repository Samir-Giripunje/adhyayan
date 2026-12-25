// What a learner can do with a picture on the lesson page, in both looks: a numbered step of the text and its part of the
// picture light each other, a sequence can be broken at a few places, and the names of a long one stay in sight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { picturesTopic } from '../../app/core/demo-pictures.js';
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
  // …and however far he has got, the drawing's own row of names never shows beside the one that stays: one row
  for (const look of ['code', 'house']) {
    await d.look(look);
    const twice = await page.evaluate(() => {
      const box = document.querySelector('.d-drawing'), own = box.querySelector('svg.dg-svg .dg-part .dg-box'), kept = box.querySelector('.dg-heads .dg-box');
      const out = [];
      for (let s = 0; s <= box.scrollHeight - box.clientHeight; s += 3) {
        box.scrollTop = s;
        const b = box.getBoundingClientRect(), o = own.getBoundingClientRect(), k = kept.getBoundingClientRect();
        const seen = o.bottom > b.top + 3, under = Math.max(o.top, b.top) >= k.top - 2 && o.bottom <= k.bottom + 2; // what is in sight of it lies under the one that stays
        if (seen && !under) out.push(`${s}: ${Math.round(o.top - b.top)} beside ${Math.round(k.top - b.top)}`);
      }
      box.scrollTop = 0;
      return out;
    });
    assert.deepEqual(twice, [], `two rows of names, ${look}`);
  }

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

// The other pictures and tools, on the demo that has one of each: calls that end, a traceback whose lines are the answers,
// a queue and a ring to try things with.
const LONG = 'print(team, "tickets on average, per working day, over the last full week of the quarter so far:", average(counts))';
const SHORT = 'print(team, average(counts))';
const carets = (line) => `${' '.repeat(4 + line.indexOf('average('))}${'^'.repeat('average(counts)'.length)}`;
const PICTURES = JSON.parse(JSON.stringify(picturesTopic(flowLesson()), (k, v) => (typeof v !== 'string' || !v.includes(SHORT) ? v
  : v.includes('Traceback') ? v.replace(`    ${SHORT}\n${carets(SHORT)}`, `    ${LONG}\n${carets(LONG)}`) : v.replace(SHORT, LONG))));
test('calls that end, a traceback that takes a tap, a queue and a ring', { timeout: 90000 }, async () => {
  const route = `#/c/system-design/t/${PICTURES.id}/`;
  const d = guarded(await openScreen(app, 'dark', `${route}4`, { viewport: SIZES[0], look: 'house', setup: (c) => c.route(`**/atlas/topics/${PICTURES.id}/topic.json`, (r) => r.fulfill({ json: PICTURES })) }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const go = async (n) => { await page.evaluate((h) => { location.hash = h; }, route + n); await page.locator(`.d-page[data-stop="${n}"][data-ready]`).waitFor(); };
  const step = page.getByTestId('desk-step');
  await step.waitFor();
  for (let i = 0; i < 3; i++) await step.click();
  assert.equal(await page.locator('.d-mem-frame[data-gone]').count(), 1, 'the call that ended stays for one step, as an outline');
  await d.both('a call that ended');
  await step.click(); // it asks
  await page.getByTestId('guess-skip').click();
  await step.click();
  if (await page.locator('.d-picture-count').innerText() !== 'Step 6 of 7') await step.click();
  assert.equal(await page.locator('.d-mem-frame[data-gone]').count(), 0);

  await go(5);
  const turn = page.getByTestId('desk-turn');
  await page.locator('.d-drawing [data-key="tb:e2"]').hover();
  assert.match(await page.locator('.d-drawing .tb-line.is-lit').innerText(), /15\s+item, amount = parse\(row\)/);
  await page.locator('.d-drawing [data-key="tb:e1"]').click();
  assert.equal(await turn.locator('[data-option="a"]').getAttribute('aria-checked'), 'true', 'a tap picks the answer');
  await page.getByTestId('turn-check').click();
  assert.equal(await turn.getAttribute('data-state'), 'wrong');
  await d.both('the wrong entry');
  await page.getByTestId('turn-again').click();
  await turn.locator('[data-option="c"]').click();
  assert.match(await page.locator('.d-drawing [data-key="tb:e3"]').getAttribute('class'), /is-picked/, 'an answer lights the entry');
  await page.getByTestId('turn-check').click();
  assert.equal(await turn.getAttribute('data-state'), 'right');

  await go(6);
  for (const look of ['house', 'code']) {
    await d.look(look);
    const line = page.locator('.d-drawing .tb-line[data-key="src:tickets.py:7"]');
    await line.scrollIntoViewIfNeeded();
    const at = await line.evaluate((el) => { const pane = el.closest('.tb-code'); pane.scrollLeft = pane.scrollWidth; const a = el.querySelector('.tb-t').getBoundingClientRect(), p = pane.getBoundingClientRect(); const r = { long: pane.scrollWidth > pane.clientWidth + 1, end: a.right <= p.right + 1 }; pane.scrollLeft = 0; return r; });
    assert.equal(at.end, true, `${look}: a long line can be read to its end: ${JSON.stringify(at)}`);
  }
  await page.locator('.d-drawing button[data-key="src:tickets.py:3"]').click();
  await page.getByTestId('turn-check').click();
  assert.equal(await turn.getAttribute('data-state'), 'right', 'a line of the program is an answer too');

  const tool = page.getByTestId('desk-tool');
  const has = (...words) => page.waitForFunction((w) => w.every((x) => document.querySelector('[data-testid="desk-tool"]').innerText.includes(x)), words).catch(async () => assert.fail(`${words} in: ${await tool.innerText()}`));
  await go(8);
  await has('15,600 jobs', '390 s', '780 s');
  const workers = (n) => tool.getByTestId('desk-handle').fill(String(n));
  await workers(75);
  await has('9,000 jobs', '60 s', '69.2 s');
  await page.getByTestId('desk-tool-answer').click();
  await d.both('the fewest workers');
  await workers(10);
  await has('never: stays at 16,800');
  await workers(9);
  await has('never: grows by 2 a second');
  await go(9);
  await has('0 of 12');
  await tool.getByRole('button', { name: /^D/ }).click();
  await has('3 of 12', '9 of 12', 'u5 C → D');
  await d.both('a server more');
  await d.end();
});
