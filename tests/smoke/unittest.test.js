// The unit test as a learner meets it: before the lessons it says what is still to do; once they are done it can be
// taken ahead of the plan. And what practice says after a miss: each option of a multi-answer question gets its
// sentence, and the summary counts the first go and the retry each on their own base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { answerFront, goOn, CHOICE } from './answer.js';
import { finishLesson } from './desk-open.js';
import { loadCourse } from '../core/course-fixtures.js';

const c = loadCourse(EMB);
const U = c.model.unitOrder[0];
const LESSONS = c.model.units[U].route;
const all = Object.fromEntries(Object.values(c.items).flat().map((x) => [x.id, x]));
const app = useApp();

const drawer = async (page) => {
  await page.getByTestId('view-outline').click();
  const fold = page.locator(`details[data-unit-fold="${U}"]`);
  if (await fold.count() && !(await fold.evaluate((e) => e.open))) await fold.locator('> summary').click();
  await page.locator(`.unit-block[data-unit="${U}"]`).getByTestId('unit-test-node').getByTestId('row-details').click();
  await page.getByTestId('topic-drawer').waitFor();
  return page.getByTestId('topic-drawer');
};

test('unit test before the lessons: it names what is still to do, each with its link', async () => {
  const { progress } = walkedProgress({ until: () => true });
  const s = await openWith(app, 'light', `#/c/${EMB}`, { ...progress, events: progress.events.slice(0, 1), seq: 1 });
  try {
    const d = await drawer(s.page);
    assert.match(await d.getByTestId('test-line').innerText(), /^Not open yet\./);
    assert.equal(await d.getByTestId('test-missing').locator('a').count(), LESSONS.length);
    assert.ok(!(await d.innerText()).includes('when your plan says'));
    await assertNoJargon(s.page, 'the unit test drawer');
    assertNoErrors(s.errors, 'the drawer before');
  } finally { await s.close(); }
});

test('unit test once every lesson is done: somebody ahead of the plan takes it now', async () => {
  const { progress } = walkedProgress({ until: (E) => LESSONS.every((id) => E.topics[id]?.practicedDay != null) });
  const s = await openWith(app, 'light', `#/c/${EMB}`, progress);
  try {
    const d = await drawer(s.page);
    await d.getByRole('button', { name: /^Take it now|^Take the test|^Start/ }).or(d.getByRole('link', { name: /^Take it now|^Take the test|^Start/ })).first().click();
    await s.page.getByTestId('paper-intro').or(s.page.getByTestId('test-runner')).or(s.page.getByTestId('revision')).first().waitFor();
    assertNoErrors(s.errors, 'taking it early');
  } finally { await s.close(); }
});

test('practice: every option of a multi-answer miss gets its sentence; first go and retry each count their own', { timeout: 180000 }, async () => {
  const s = await openScreen(app, 'light', `#/c/${EMB}/t/emb-features`);
  const { page } = s;
  try {
    await finishLesson(page, EMB, 'emb-features');
    await page.getByTestId('practise-first').click();
    await page.getByTestId('practice-runner').waitFor();
    let multis = 0, asked = 0, missed = 0;
    const go = async (miss) => {
      for (let n = 0; await page.locator('.d-page[data-item]').count(); n++) {
        assert.ok(n < 60, 'the practice never ended: missed questions kept coming back');
        // a missed question that comes back is not one of the first go; missed again, it must still let the practice end
        const again = /Once more/.test(await page.locator('.d-read').innerText());
        const desk = page.locator('.d-page');
        const item = all[await desk.getAttribute('data-item')];
        const choice = CHOICE.includes(item.kind); // only a choice is missed here
        if (miss && item.kind === 'multi') { // one that is wrong and one that is right
          for (const o of [item.options.find((x) => !x.correct), item.options.find((x) => x.correct)]) await desk.locator(`.d-options [data-option="${o.id}"]`).click();
          await page.getByTestId('runner-check').click();
          await page.getByTestId('verdict').waitFor();
          multis++;
          const said = await desk.locator('.d-options').innerText();
          for (const o of item.options) assert.ok(await desk.locator(`.d-options [data-option="${o.id}"]`).locator('xpath=..').innerText().then((t) => t.replace(/\s+/g, ' ').length > o.md.replace(/[`*]/g, '').length + 8), `a sentence on every option: ${said}`);
        } else await answerFront(page, all, () => !(miss && choice));
        if (miss && choice && !again) missed++;
        if (!again && !item.rubric) asked++; // a written answer is not marked
        await goOn(page);
      }
    };
    await go(true);
    assert.ok(multis >= 1, 'the set had a multi-answer question');
    const result = page.getByTestId('result');
    assert.match(await result.innerText(), /your first go/i);
    assert.equal(await result.getByTestId('score').innerText(), `${asked - missed} of ${asked} right`);
    await page.getByTestId('retry-missed').click();
    const first = missed;
    asked = 0; missed = 0;
    await go(false);
    // the retry holds what is still open: a miss put right when it came back is not asked again
    assert.ok(asked > 0 && asked <= first, `${asked} of ${first} misses asked again`);
    assert.equal(await page.getByTestId('result').getByTestId('score').innerText(), `${asked} of ${asked} right this time`);
    assertNoErrors(s.errors, 'practice and retry');
  } finally { await s.close(); }
});
