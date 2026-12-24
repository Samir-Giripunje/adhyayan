import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson, ROOT, asWritten } from './harness.js';
import { answer, startPaper } from './answer.js';
import { CONTENT } from '../content.mjs';
import { finishLesson } from './desk-open.js';

const app = useApp();
const SD = 'system-design';
const U0 = readJson(`courses/${SD}/units/sd-u0-request-path.json`);
const ROUTE = readJson(`courses/${SD}/course.json`).committed_route.topics;
const U0_ROUTE = U0.topics.map((t) => t.id).filter((t) => ROUTE.includes(t));
const FAIL = U0_ROUTE.at(-1);
const all = {};
for (const t of readdirSync(`${CONTENT}atlas/topics`).filter((x) => x.startsWith('sd-'))) {
  for (const f of ['items.json', 'placement.json', 'sealed/A.json', 'sealed/B.json']) if (existsSync(`${CONTENT}atlas/topics/${t}/${f}`)) for (const x of readJson(`atlas/topics/${t}/${f}`)) all[x.id] = x;
}
const events = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || '{"events":[]}').events);
const log = [];
const note = (m) => log.push(m);
const CHOICE = ['single', 'multi', 'case', 'assert_reason', 'pattern_id'];

async function wrong(scope, item) {
  if (CHOICE.includes(item.kind)) return scope.locator(`.opts .opt-btn[data-option="${item.options.find((o) => !o.correct).id}"]`).first().click();
  if (['numeric', 'estimate', 'predict_output'].includes(item.kind)) return scope.locator('.num-in').first().fill('-999');
  return answer(scope.page(), scope, item);
}

async function answerAll(page, { fail = () => false } = {}) {
  let n = 0;
  while (await page.getByTestId('runner-card').count()) {
    const card = page.locator('[data-testid="runner-card"] .item-card');
    const item = all[await card.getAttribute('data-item')];
    if (fail(item)) await wrong(card, item); else await answer(page, card, item);
    if (await page.getByTestId('runner-check').count()) { await page.getByTestId('runner-check').click(); await page.getByTestId('runner-next').click(); }
    else if (await page.getByTestId('runner-next').count()) await page.getByTestId('runner-next').click(); // a code task grades itself
    else if (await page.getByTestId('test-next').count()) await page.getByTestId('test-next').click();
    else return n + 1;
    n++;
  }
  return n;
}

const SCREENS = ['desk', 'finished', 'practice-runner', 'check-runner', 'recall-runner', 'fixup', 'fixup-runner', 'revision', 'result', 'lab', 'test-runner', 'tryit', 'project', 'path', 'home'];
const screen = async (page) => {
  // a page change with a view transition swaps the DOM a frame later (app/motion.js marks it on <html>)
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-route-pending'));
  await page.waitForFunction((ids) => ids.some((id) => document.querySelector(`[data-testid="${id}"]`)), SCREENS);
  for (const id of SCREENS) if (await page.getByTestId(id).count()) return id;
  return null;
};

// "Leave it for later" goes on to the next thing by itself. That can be a weekly test with no questions yet, which is
// written down only once its page has looked for them: going home before that finds the same test there again, for ever.
const settled = (page) => page.waitForFunction((ids) => document.querySelector('h1')?.textContent === 'Not ready yet' || ids.some((id) => document.querySelector(`[data-testid="${id}"]`)), SCREENS.filter((id) => id !== 'project'));

async function nextDay(page) {
  await page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('clock_offset_days', (m.getState().settings.clock_offset_days || 0) + 1); m.flush(); });
}

describe('step 11 · the vertical slice through the v2 flow · light', () => {
  test('“what do you want to learn” → preview → Start → placement → Continue, day after day: lesson, practice, recall → unit test → result → Retry missed → Next plans the fix-up', async () => {
    // (the topics the learner shows they know are written here: an unwritten one is not asked about)
    const s = await openScreen(app, 'light', '#/', { setup: asWritten(/^sd-(estimation|storage)/) });
    const { page } = s;
    try {
      // The walk starts on a Wednesday whatever today is. Started early in the week, the placement claims turn three
      // days old on the course's weekly slot (Friday) and a weekly recall test falls due before the unit test; the
      // fixture has no questions for it, so its page says "Not ready yet" and the walk can never reach the unit test.
      // The weekday is the learner's (a day runs from 4 in the morning, app/core/cal.js), not the calendar's: weekday 2.
      await page.evaluate(async () => { const m = await import('./app/store.js'); const c = await import('./app/core/cal.js'); m.setSetting('clock_offset_days', (2 - c.weekday(m.todayIndex()) + 7) % 7); m.flush(); });
      await page.reload();
      await page.getByTestId('goal-input').fill('System design for interviews');
      await page.getByTestId('make-course').click();
      await page.getByTestId('preview').waitFor();
      await page.getByTestId('start-course').click();
      await page.getByTestId('path').waitFor();
      note('adopted System design from the preview (90 min × Mon–Fri, critic edits resolved)');

      await page.getByTestId('course-tools').click();
      await page.getByRole('menuitem', { name: /^Know some of this already\?/ }).click();
      await page.getByTestId('placement').waitFor();
      const probed = [];
      while (await page.getByTestId('placement').count()) {
        const card = page.locator('.placement-page .item-card');
        const item = all[await card.getAttribute('data-item')];
        assert.equal(item.use, 'placement', 'placement serves the generated probe pool first');
        probed.push(item.topic);
        if (item.topic.startsWith('sd-estimation') || item.topic.startsWith('sd-storage')) await answer(page, card, item); else await wrong(card, item);
        const step = await page.getByTestId('runner-count').innerText();
        await page.getByTestId('placement-next').click();
        await page.waitForFunction((at) => !document.querySelector('[data-testid="placement"]') || document.querySelector('[data-testid="runner-count"]')?.textContent !== at, step);
      }
      await page.getByTestId('placement-done').waitFor();
      const claims = await page.getByTestId('claims').innerText();
      assert.match(claims, /back-of-the-envelope|estimat/i);
      await page.getByTestId('placement-save').click();
      await page.getByTestId('placement-saved').waitFor();
      note(`placement probed ${new Set(probed).size} topics with ${probed.length} items; skipping: ${claims.replace(/\s+/g, ' ').trim()}`);

      let tested = false;
      for (let day = 0; day < 14 && !tested; day++) {
        const lines = [];
        for (let step = 0; step < 14; step++) {
          await page.goto(`${app.base}/index.html#/`);
          await page.getByTestId('continue-card').waitFor();
          const line = await page.getByTestId('next-line').innerText();
          lines.push(line);
          if (/Unit test/.test(line)) { tested = true; break; }
          if (!/^Next: /.test(line) || /Hands-on/.test(line)) break;
          await page.getByTestId('continue').click();
          let id = await screen(page);
          if (id === 'revision') { tested = true; break; }
          if (id === 'project') { note('the unit’s project offered after its lessons (left for later)'); await page.getByTestId('project-later').click(); await page.getByTestId('project').waitFor({ state: 'detached' }); await settled(page); continue; }
          if (id === 'tryit') { note(`hands-on task offered after its lesson: ${await page.getByTestId('activity-page').getAttribute('data-section')} (skipped for now)`); await page.getByTestId('tryit-skip').click(); id = await screen(page); }
          if (id === 'desk') {
            const { topic } = await page.locator('.d-page').evaluate((el) => ({ topic: el.dataset.topic }));
            await finishLesson(page, SD, topic);
            await page.getByTestId('practise-first').or(page.getByTestId('continue')).first().click();
            await page.getByTestId('finished').waitFor({ state: 'detached' });
            id = await screen(page);
          }
          if (id === 'fixup') { await page.getByTestId('fixup-start').click(); id = await screen(page); }
          if (/runner/.test(id)) { await answerAll(page); id = await screen(page); }
          if (id === 'result') { const moment = page.getByTestId('unit-moment'); if (await moment.count()) await moment.click(); }
        }
        note(`day ${day}: ${lines.join(' | ')}`);
        if (!tested) await nextDay(page);
      }
      assert.ok(tested, `the unit-1 test fell due: ${log.join('\n')}`);
      const ev = await events(page);
      for (const t of U0_ROUTE) assert.ok(ev.some((e) => e.type === 'graded' && e.topic === t && e.ctx === 'set'), `${t} practised in a set`);

      await page.goto(`${app.base}/index.html#/`);
      await page.getByTestId('continue').click();
      if (await screen(page) === 'revision') { await assertNoJargon(page, 'Recap'); await page.getByTestId('revision-done').click(); }
      await startPaper(page);
      const n = Number((await page.getByTestId('runner-count').innerText()).split(' of ')[1]);
      await answerAll(page, { fail: (item) => item.topic === FAIL });
      note(`unit test: ${n} items; ${FAIL} answered wrong on purpose`);
      await page.getByTestId('submit-test').click();
      await page.getByTestId('result').waitFor({ timeout: 20000 });
      const moment = page.getByTestId('unit-moment');
      if (await moment.count()) await moment.click();
      note(`result: ${await page.getByTestId('score').innerText()} · ${await page.getByTestId('takeaway').innerText()}`);
      assert.equal(await page.locator(`[data-testid="result-lesson"][data-topic="${FAIL}"]`).getAttribute('data-group'), 'back');
      await page.getByTestId('retry-missed').click();
      await page.getByTestId('review-pass').waitFor();
      await answerAll(page, { fail: (item) => CHOICE.includes(item.kind) || ['numeric', 'estimate', 'predict_output'].includes(item.kind) });
      await page.getByTestId('result').waitFor();
      await page.getByTestId('result-next').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'analysis.done' && e.attempt.startsWith('unit-')));
      await page.waitForFunction(() => !/^#\/(analysis|next)\//.test(location.hash)); // sent on, and arrived
      const proven = await page.evaluate(async (ids) => { const m = await import('./app/store.js'); return ids.filter((t) => m.getDerived().E.topics[t]?.fullProofDay != null); }, U0_ROUTE);
      assert.equal(proven.length, U0_ROUTE.length - 1, `proven: ${proven.join(', ')}`);
      assert.ok(!proven.includes(FAIL));
      const done = (await events(page)).find((e) => e.type === 'analysis.done' && e.attempt.startsWith('unit-'));
      assert.ok(done.actions.some((a) => a.kind === 'repair' && a.target === FAIL), JSON.stringify(done.actions));
      await page.goto(`${app.base}/index.html#/c/${SD}`);
      await page.getByTestId('path').waitFor();
      assert.ok(await page.locator('.topic-node.done').count() >= U0_ROUTE.length, 'the unit’s topics are ticked on the path');
      const fix = await page.evaluate(async (course) => { const l = await import('./app/learner.js'); return l.nextFor(course).plan.items.filter((x) => x.kind === 'repair').map((x) => x.action.target); }, SD);
      assert.ok(fix.length >= 1 && fix.every((t) => t === FAIL), `the fix-up is on the plan: ${fix.join(', ')}`);
      await page.goto(`${app.base}/index.html#/`);
      await page.getByTestId('continue-card').waitFor();
      note(`Home after the result: ${await page.getByTestId('next-line').innerText()}`);
      note(`after the result: fix-up planned for ${FAIL}`);
      assertNoErrors(s.errors);
      console.log(`\n# step-11 walk (v2 flow)\n${log.join('\n')}`);
    } finally { await s.close(); }
  });
});
