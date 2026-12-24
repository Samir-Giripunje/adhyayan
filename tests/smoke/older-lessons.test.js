// Lessons that were not written for the lesson page: one in steps (a guess, its answer, a few steps, what to keep) and an
// answer-first one. They open on the same page, in both looks, with everything a learner could do there before: wrong and
// right, a note Diya added, more to read, and his place, also the place the page before this one had kept.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { turnSig } from '../../app/core/kept.js';
import { flowLesson, answerFirstLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const CHART = flowLesson().flow[2].block;
// as the fixture has it, with one step of words that goes on from the picture before it, and a picture in "more"
const LESSON = (() => {
  const t = flowLesson();
  t.flow.splice(1, 0, { id: 's-what-a-miss-costs', kind: 'explain', title: 'What a miss costs', md: 'A miss pays for the look in the cache, and then for the database.', beside: t.flow[0].id });
  t.deeper = [...t.deeper, { title: 'The same line, again', md: 'It bends late.', visual: { ...CHART, id: 'again-chart' } }];
  return t;
})();
const serve = (context, topic = LESSON) => context.route(`**/atlas/topics/${topic.id}/topic.json`, (r) => r.fulfill({ json: topic }));

async function open(theme, route, { size = SIZES[0], look = 'house', setup = serve } = {}) {
  const d = guarded(await openScreen(app, theme, route, { viewport: size, look, setup }));
  d.page.setDefaultTimeout(12000);
  await d.page.emulateMedia({ reducedMotion: 'reduce' });
  await d.page.locator('.d-page[data-ready]').waitFor();
  d.title = (t) => d.page.waitForFunction((x) => document.querySelector('.d-read h1')?.textContent === x, t);
  d.next = async (t) => { await d.page.getByTestId('desk-next').click(); await d.title(t); };
  return d;
}
const lit = (page) => page.locator('.lk-key[data-lit]:visible, .d-key[data-lit]:visible').count();

describe('a lesson in steps, on the lesson page', () => {
  test('from the guess to the lamp: the answer after the guess, a picture shown again, a wrong and a right try, the solution, what to keep; a reload keeps it all', async () => {
    const d = await open('dark', ROUTE);
    const { page } = d;
    await d.title(LESSON.title);
    assert.equal(await page.locator('.d-after').count(), 0, 'the answer waits for the guess');
    await d.both('the opening');
    await page.getByTestId('desk-guess').locator('input[type=range]').fill('3');
    await page.getByTestId('guess-lock').click();
    await page.locator('.d-after').waitFor();
    assert.match(await page.locator('.d-page').innerText(), /cache hit/);
    assert.match(await page.getByTestId('desk-guess').innerText(), /3\.0/);
    await d.both('the answer to the guess');

    await d.next(LESSON.flow[0].title);
    assert.equal(await page.getByTestId('desk-missed').count(), 0, 'he had the answer already');
    await page.getByTestId('desk-picture').waitFor();
    await d.both('a step with its picture');

    await d.next('What a miss costs');
    assert.match(await page.getByTestId('desk-from').innerText(), /^From the last screen: The first read misses, the second hits$/);
    await page.getByTestId('desk-picture').waitFor();
    assert.equal(await lit(page), 1, 'the picture shown again asks nothing of him: Next is lit');
    await d.both('the last picture again');

    await d.next('Spot the misses');
    const turn = page.getByTestId('desk-turn');
    assert.equal(await page.getByTestId('turn-check').isDisabled(), true);
    for (const id of ['a', 'c']) await turn.locator(`[data-option="${id}"]`).click();
    await page.getByTestId('turn-check').click();
    assert.equal(await turn.getAttribute('data-state'), 'wrong');
    assert.equal(await page.getByTestId('turn-show').count(), 1, 'after a wrong try he may ask to be shown');
    await d.both('not yet');
    await page.getByTestId('turn-again').click();
    for (const id of ['b', 'd', 'g']) await turn.locator(`[data-option="${id}"]`).click();
    await page.getByTestId('turn-check').click();
    assert.equal(await turn.getAttribute('data-state'), 'right');
    await d.both('right');

    await d.next('The average follows the hit ratio');
    await d.next('What 99% buys the database');
    const fill = page.getByTestId('desk-turn');
    for (const wrong of ['9', '1.1']) {
      if (await page.getByTestId('turn-again').count()) await page.getByTestId('turn-again').click();
      await fill.locator('select').selectOption(wrong);
      await page.getByTestId('turn-check').click();
    }
    await page.getByTestId('turn-show').click();
    assert.equal(await fill.getAttribute('data-state'), 'shown');
    assert.equal(await fill.locator('select').inputValue(), '10');
    await d.both('the solution shown');

    await d.next('What to keep');
    assert.equal(await page.getByTestId('go-deeper').count(), 0, 'first he says it to himself');
    await page.getByTestId('keep-show').click();
    await page.getByTestId('go-deeper').waitFor();
    assert.equal(await page.locator('.d-keep li').count(), 3);
    await d.both('what to keep');
    await page.getByRole('button', { name: 'The same line, again' }).click();
    await page.getByTestId('desk-picture').waitFor();
    await d.both('more to read, with its picture');

    await page.reload();
    await d.title('What to keep');
    assert.equal(await page.locator('.d-keep li').count(), 3, 'opened, it stays open');
    await page.evaluate((h) => { location.hash = h; }, `${ROUTE}/4`);
    await d.title('Spot the misses');
    assert.equal(await page.getByTestId('desk-turn').getAttribute('data-state'), 'right');
    await page.evaluate((h) => { location.hash = h; }, `${ROUTE}/keep`);
    await d.title('What to keep');
    await page.getByTestId('desk-next').click();
    await page.waitForFunction(() => location.hash.startsWith('#/lamp/system-design/sd-cache-basics'));
    await d.end();
  });

  test('left half done on the page before this one, it opens where he was, with what he had answered; without a guess the answer stands on the next screen', async () => {
    const d = await open('light', ROUTE, { size: SIZES[1] });
    const { page } = d;
    // the draft as the page for lessons in steps wrote it
    const sigs = { guess: turnSig(LESSON.hook.guess), turn: turnSig(LESSON.flow.find((s) => s.id === 's-spot-misses').turn) };
    await page.evaluate(async (sig) => {
      const { setDraft } = await import('./app/store.js');
      setDraft('screens:system-design:sd-cache-basics', null);
      setDraft('flow:system-design:sd-cache-basics', { at: 3, place: 's-spot-misses', recap: false, guess: { v: 5, s: 'skipped', sig: sig.guess }, turns: { 's-spot-misses': { v: ['a', 'c'], s: 'idle', n: 1, sig: sig.turn } }, cells: {}, pics: {}, opened: {} });
    }, sigs);
    await page.evaluate(() => { location.hash = '#/'; });
    await page.evaluate((h) => { location.hash = h; }, ROUTE);
    await d.title('Spot the misses');
    assert.equal(await page.locator('[data-testid="desk-turn"] :is([aria-pressed="true"], [aria-checked="true"])').count(), 2, 'the two he had chosen');
    await page.evaluate((h) => { location.hash = h; }, `${ROUTE}/1`);
    await d.title(LESSON.title);
    assert.match(await page.getByTestId('desk-guess').getAttribute('data-state'), /skipped/);
    await d.end();
  });

  test('a note Diya added stands under its words; he answers its question, takes it out and puts it back', async () => {
    const d = await open('light', `${ROUTE}/2`);
    const { page } = d;
    await d.title(LESSON.flow[0].title);
    assert.ok(await page.getByTestId('desk-missed').isVisible(), 'he went past the guess: the answer stands here');
    await d.both('the answer he went past');
    await page.evaluate(async () => {
      const store = await import('./app/store.js');
      const block = document.querySelector('.d-read [data-block-id]:not([data-testid="desk-missed"] *)').dataset.blockId;
      const topic = 'sd-cache-basics';
      store.emit('bridge_applied', { doubt: null, topic, anchor: { topic, block }, block: { type: 'bridge', id: 'br-1-two-kinds', kind: 'analogy', title: 'A desk and a cellar', md: 'What lies on the desk is at hand. The rest is in the cellar.', anchor: { topic, beat: 'main', after_block: 0 }, from_doubt: null,
        verify: { id: 'q-br-1', kind: 'mcq', prompt_md: 'Which is the cache?', options: [{ id: 'a', md: 'The desk', correct: true }, { id: 'b', md: 'The cellar' }], explain_md: 'It is at hand.', kcs: [] } } });
    });
    const added = page.locator('[data-bridge="br-1-two-kinds"]');
    await added.waitFor();
    await d.both('a note Diya added');
    await added.locator('[data-option="b"], .d-option').last().click();
    await added.getByTestId('turn-check').click();
    assert.equal(await added.getByTestId('desk-turn').getAttribute('data-state'), 'wrong');
    await d.both('its question, not yet');
    await added.getByTestId('added-out').click();
    await page.getByTestId('added-back').waitFor();
    await d.both('taken out');
    await page.getByTestId('added-back').click();
    await added.getByTestId('added-out').waitFor();
    await d.end();
  });
});

test('an answer-first lesson: its answer, how it works beside its picture, its question', async () => {
  const topic = answerFirstLesson();
  const d = await open('dark', `#/c/system-design/t/${topic.id}`, { setup: (c) => serve(c, topic) });
  const { page } = d;
  await d.title(topic.title);
  await d.both('the answer');
  await d.next('How it works');
  await page.getByTestId('desk-picture').waitFor();
  await d.both('how it works');
  await d.next('A question');
  await page.getByTestId('desk-turn').locator('.d-option').first().click();
  await page.getByTestId('turn-check').click();
  assert.match(await page.getByTestId('desk-turn').getAttribute('data-state'), /right|wrong/);
  await d.both('its question');
  await d.next('What to keep');
  assert.match(await page.locator('.d-read').innerText(), /That is the whole lesson/);
  await d.both('the end');
  await d.end();
});
