import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, readJson, resize, ROOT, THEMES } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { answer, startPaper } from './answer.js';
import { unitReady } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';
import { CONTENT } from '../content.mjs';

const app = useApp();
const all = {};
for (const t of readdirSync(`${CONTENT}atlas/topics`)) for (const f of ['items.json', 'sealed/A.json', 'sealed/B.json']) if (existsSync(`${CONTENT}atlas/topics/${t}/${f}`)) for (const x of readJson(`atlas/topics/${t}/${f}`)) all[x.id] = x;
const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];

export async function check(page, where) {
  for (const vp of VIEWPORTS) {
    await resize(page, vp);
    await assertNoJargon(page, `${where} @${vp.width}`);
    await assertLayout(page, `${where} @${vp.width}`);
    const primaries = await primaryButtons(page);
    assert.ok(primaries.length <= 1, `${where} @${vp.width}: ${primaries.length} primary buttons: ${primaries.join(' | ')}`);
  }
  await page.setViewportSize(VIEWPORTS[0]);
}

export async function answerAll(page, { wrongTopic } = {}) {
  let n = 0;
  while (await page.getByTestId('runner-card').count()) {
    const card = page.locator('[data-testid="runner-card"] .item-card');
    const item = all[await card.getAttribute('data-item')];
    if (wrongTopic && item.topic === wrongTopic && item.options) await card.locator(`.opt-btn[data-option="${item.options.find((o) => !o.correct).id}"]`).first().click();
    else await answer(page, card, item);
    const checkBtn = page.getByTestId('runner-check');
    if (await checkBtn.count()) { await checkBtn.click(); await page.getByTestId('runner-next').click(); }
    else if (await page.getByTestId('runner-next').count()) await page.getByTestId('runner-next').click(); // a code task grades itself
    else if (await page.getByTestId('test-next').count()) await page.getByTestId('test-next').click();
    else break;
    n++;
  }
  return n;
}

const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
const COURSES = readJson('courses/index.json').courses;
const META = /^\d+ lessons? · about \d+ h(?: of lessons)?$/;
const liveEvents = (page) => page.evaluate(async () => (await import('./app/store.js')).getState().events.length);

async function exploreCards(page) {
  await page.getByTestId('explore').waitFor();
  await page.locator('[data-testid="explore-card"]').first().waitFor();
  await page.waitForFunction(() => !document.querySelector('.explore-card.loading'));
  return page.locator('[data-testid="explore-card"]');
}

for (const theme of THEMES) {
  describe(`v2 screens · ${theme}`, () => {
    test('first visit: one box, “What do you want to learn?”, example chips, Make my course', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.getByTestId('home-first').waitFor();
        assert.equal(await s.page.locator('h1').innerText(), 'What do you want to learn?');
        assert.equal(await s.page.locator('.mainnav').count(), 0, 'no nav bar');
        assert.match((await s.page.getByTestId('streak-chip').innerText()).replace(/\s+/g, ' '), /🔥 0 days · 0 XP/);
        assert.equal(await s.page.getByTestId('make-course').isDisabled(), true);
        assert.deepEqual(await s.page.locator('.examples .course-chip').evaluateAll((els) => els.map((e) => e.dataset.course)), COURSES, 'a chip per course that exists');
        await s.page.locator('.examples .idea-chip', { hasText: 'SQL' }).click();
        assert.equal(await s.page.getByTestId('goal-input').inputValue(), 'SQL', 'an idea chip fills the box');
        assert.equal(await s.page.getByTestId('make-course').isDisabled(), false);
        const cards = await exploreCards(s.page);
        assert.deepEqual(await cards.evaluateAll((els) => els.map((e) => e.dataset.course)), COURSES, 'every course is a sample card');
        for (let i = 0; i < COURSES.length; i++) {
          const card = cards.nth(i);
          assert.ok((await card.locator('.ec-title').innerText()).length > 0);
          assert.match(await card.locator('.ec-goal').innerText(), /^By the end, you can .+\.$/);
          const levels = await card.locator('.ec-levels li').allInnerTexts();
          assert.equal(levels[0], 'Basics');
          assert.ok(levels.every((l) => ['Basics', 'Core', 'Advanced', 'Interview'].includes(l)), levels.join(' '));
          assert.match(await card.getByTestId('explore-meta').innerText(), META);
          assert.match(await card.locator('.ec-first').innerText(), /^First lesson\s+\S/);
          await card.getByTestId('sample-lesson').waitFor();
        }
        assert.ok((await cards.locator('.ec-levels li').allInnerTexts()).includes('Interview'), 'the interview course ends at Interview');
        const box = await s.page.getByTestId('goal-input').boundingBox();
        const first = await cards.first().boundingBox();
        assert.ok(first.y > box.y + box.height, 'the cards sit below the box');
        await check(s.page, 'first-visit Home');
        await s.page.locator('.examples .course-chip[data-course="system-design"]').click();
        await s.page.locator('[data-testid="preview"][data-course="system-design"]').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('preview: path, first lesson, one rounded estimate, time and aim pickers, Start course; an unknown goal gets a plain build page', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.getByTestId('goal-input').fill('System design for interviews');
        await s.page.getByTestId('make-course').click();
        await s.page.getByTestId('preview').waitFor();
        assert.deepEqual(await s.page.locator('.lp-step b').allInnerTexts(), ['Basics', 'Core', 'Advanced', 'Interview']);
        const est = s.page.getByTestId('estimate');
        assert.match(await est.innerText(), /^About \d+ weeks at 90 min a day, 5 days a week$/);
        await s.page.getByRole('button', { name: '2 h' }).click();
        assert.match(await est.innerText(), /^About \d+ weeks at 2 h a day/);
        const before = await est.innerText();
        await s.page.getByRole('button', { name: 'Interview', exact: true }).click();
        assert.notEqual(await est.innerText(), before, 'aiming for interview adds the extra cases');
        await check(s.page, 'Preview');
        await s.page.goto(`${app.base}/index.html#/`);
        await s.page.getByTestId('goal-input').fill('Rust for embedded devices');
        await s.page.getByTestId('make-course').click();
        await s.page.getByTestId('build').waitFor();
        await check(s.page, 'Build');
        await s.page.goto(`${app.base}/index.html#/preview/ml`);
        await s.page.getByTestId('not-ready').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('returning Home: one Continue card with “Next: …”, other courses, Learn something new', async () => {
      const s = await openWith(app, theme, '#/', practiced().progress);
      try {
        await s.page.getByTestId('continue-card').waitFor();
        assert.match(await s.page.getByTestId('next-line').innerText(), /^Next: .+|^Done for today/);
        assert.match(await s.page.locator('.continue-card').innerText(), /Topic \d+ of \d+/);
        await s.page.locator('.learn-new [data-testid="goal-input"]').waitFor();
        const cards = await exploreCards(s.page);
        assert.deepEqual(await cards.evaluateAll((els) => els.map((e) => e.dataset.course)), COURSES.filter((id) => id !== EMB), 'a started course is not offered again');
        assert.ok((await cards.first().boundingBox()).y > (await s.page.locator('.learn-new').boundingBox()).y, 'Explore sits under Learn something new');
        await check(s.page, 'returning Home');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('a sample card opens its preview with Start course and the same estimate; once started, it moves to your courses', async () => {
      const s = await openScreen(app, theme, '#/');
      const { page } = s;
      try {
        const card = (await exploreCards(page)).and(page.locator('[data-course="system-design"]'));
        const meta = await card.getByTestId('explore-meta').innerText();
        await card.click();
        await page.locator('[data-testid="preview"][data-course="system-design"]').waitFor();
        await page.getByTestId('start-course').waitFor();
        const hours = /about (\d+) h(?: of lessons)?$/.exec(meta)[1];
        assert.equal(/^(\d+) h$/.exec(await page.getByTestId('estimate-hours').innerText())[1], hours, 'the card and the preview give the same hours');
        await page.getByRole('button', { name: '1 h', exact: true }).click();
        assert.equal(/^(\d+) h$/.exec(await page.getByTestId('estimate-hours').innerText())[1], hours, 'the time per day changes the weeks, not the hours');
        await page.getByTestId('start-course').click();
        await page.getByTestId('path').waitFor();
        await page.goto(`${app.base}/index.html#/`);
        await page.locator('[data-testid="continue-card"][data-course="system-design"]').waitFor();
        const left = await exploreCards(page);
        assert.deepEqual(await left.evaluateAll((els) => els.map((e) => e.dataset.course)), COURSES.filter((id) => id !== 'system-design'));
        await page.goto(`${app.base}/index.html#/preview/system-design`);
        await page.locator('.cta-row .btn.primary', { hasText: 'Continue' }).waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('a sample lesson is read-only: the quick check works, nothing is recorded, and the course does not start', async () => {
      const s = await openScreen(app, theme, '#/');
      const { page } = s;
      try {
        const card = (await exploreCards(page)).and(page.locator(`[data-course="${EMB}"]`));
        const first = (await card.locator('.ec-first b').innerText()).trim();
        await card.getByTestId('sample-lesson').click();
        await page.getByTestId('sample-lesson-page').waitFor();
        assert.equal(await page.locator('h1').innerText(), first);
        await page.getByTestId('sample-note').waitFor();
        assert.equal(await page.getByRole('button', { name: 'Ask a question' }).count(), 0);
        assert.equal(await page.getByTestId('lesson-practice').count(), 0, 'no practice from a sample');
        const q = page.locator('.ls.check .q').first();
        await q.locator('.opt-btn').first().click();
        await q.getByRole('button', { name: 'Check', exact: true }).click();
        await page.locator('.ls.check .q.is-right, .ls.check .q.is-wrong').first().waitFor();
        await page.getByTestId('go-deeper').locator('summary').first().click();
        await check(page, 'Sample lesson');
        assert.equal(await liveEvents(page), 0, 'a sample records nothing');
        await page.getByTestId('sample-see-course').click();
        await page.locator(`[data-testid="preview"][data-course="${EMB}"]`).waitFor();
        await page.getByTestId('start-course').waitFor();
        await page.goto(`${app.base}/index.html#/`);
        await page.getByTestId('home-first').waitFor();
        assert.equal(await (await exploreCards(page)).count(), COURSES.length, 'still a first visit');
        assert.equal(await liveEvents(page), 0);
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || '{"events":[]}'));
        assert.equal(saved.events.length, 0);
        assert.notEqual(saved.settings?.course, EMB, 'a sample does not pick the course');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('course path: ticks, the current topic, unit tests as nodes, later levels folded; one Next', async () => {
      const s = await openWith(app, theme, `#/c/${EMB}`, practiced().progress);
      try {
        await s.page.getByTestId('path').waitFor();
        assert.deepEqual((await s.page.locator('.level-name .ln').allTextContents()).map((x) => x.replace(/^✓ /, '')), ['Basics', 'Core', 'Advanced']);
        assert.ok(await s.page.locator('.topic-node.done').count() >= 1);
        assert.equal(await s.page.locator('.topic-node.current').count(), 1);
        assert.ok(await s.page.getByTestId('unit-test-node').count() >= 1);
        assert.equal(await s.page.getByTestId('continue').count(), 1, 'one Continue');
        await s.page.getByTestId('course-tools').click();
        await s.page.getByTestId('practice-anything').click();
        await s.page.locator('.pick-topics a').first().waitFor();
        await s.page.keyboard.press('Escape');
        await check(s.page, 'Path');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('lesson → practice runner → result: answer, example, how it works, one check, Go deeper; one question at a time; score, takeaway, Next', async () => {
      const s = await openScreen(app, theme, `#/c/${EMB}/t/emb-keyword-gap`);
      const { page } = s;
      try {
        await page.getByTestId('lesson').waitFor();
        const ORDER = ['EXAMPLE', 'HOW IT WORKS', 'QUICK CHECK'];
        const heads = (await page.locator('.ls-h').allInnerTexts()).map((h) => h.toUpperCase());
        assert.ok(heads.length >= 2 && heads.every((h, i) => ORDER.includes(h) && (i === 0 || ORDER.indexOf(h) > ORDER.indexOf(heads[i - 1]))), heads.join(' / '));
        assert.equal(await page.locator('.lesson-col > [data-beat] .q-kind', { hasText: 'Guess first' }).count(), 0, 'no guess-first gate above the answer');
        await page.getByTestId('go-deeper').locator('summary').first().click();
        await page.locator('.deeper-item summary').first().click();
        await check(page, 'Lesson');
        assert.match(await page.getByTestId('lesson-practice').innerText(), /^Practice this lesson · \d+ problems?$/);
        await page.getByTestId('lesson-practice').click();
        await page.getByTestId('practice-runner').waitFor();
        assert.match(await page.getByTestId('runner-count').innerText(), /^1 of \d+$/);
        await page.locator('.dots').first().waitFor();
        await check(page, 'Runner');
        const n = await answerAll(page);
        assert.ok(n >= 3);
        await page.getByTestId('result').waitFor();
        assert.match(await page.getByTestId('score').innerText(), /^\d+ of \d+ right$/);
        await page.getByTestId('result-next').waitFor();
        await page.getByTestId('more-problems').waitFor();
        await check(page, 'Practice result');
        await page.getByTestId('xp-toast').waitFor();
        assert.match(await page.getByTestId('xp-toast').innerText(), /^\+\d+ XP/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('unit test: no hints, Flag question replaces Ask Diya, Next → Hand in; result: lesson by lesson, the missed questions again, then Next plans the fix-up', async () => {
      const { progress } = walkedProgress({ until: (E, d, m) => unitReady(m, E, 'emb-u1-meaning') != null, offset: (d, m, E) => nextStudyDay(unitReady(m, E, 'emb-u1-meaning'), m.budget.study) });
      const s = await openWith(app, theme, `#/test/start/${encodeURIComponent('unit:emb-u1-meaning')}`, progress);
      const { page } = s;
      try {
        await check(page, 'Test start');
        await startPaper(page);
        assert.equal(await page.getByRole('button', { name: 'Ask a question' }).count(), 0);
        assert.equal(await page.getByRole('button', { name: /Hint/ }).count(), 0, 'no hints in a test');
        await page.getByTestId('flag-fab').click();
        await page.getByTestId('flag-form').locator('.chip').first().click();
        await page.getByTestId('flag-save').click();
        await check(page, 'Test');
        await answerAll(page, { wrongTopic: 'emb-model' });
        await page.getByTestId('submit-test').click();
        await page.getByTestId('result').waitFor({ timeout: 20000 });
        const moment = page.getByTestId('unit-moment');
        if (await moment.count()) await moment.click();
        assert.equal(await page.locator('[data-testid="result-lesson"][data-group="back"]').getAttribute('data-topic'), 'emb-model');
        await check(page, 'Test result');
        // left by the top bar, the result is still the next thing: the fix-up it promises enters the plan from it
        const result = await page.evaluate(() => location.hash);
        await page.evaluate(() => { location.hash = '#/'; });
        await page.getByTestId('next-line').waitFor();
        assert.match(await page.getByTestId('next-line').innerText(), /See your test result/);
        await page.evaluate((h) => { location.hash = h; }, result);
        await page.getByTestId('retry-missed').click();
        await page.getByTestId('review-pass').waitFor();
        await answerAll(page, { wrongTopic: 'emb-model' });
        await page.getByTestId('result').waitFor();
        await page.getByTestId('result-next').click();
        await page.waitForFunction(() => /#\/(practice\/repair|review|c\/|practice|check)/.test(location.hash));
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'analysis.done' && e.attempt.startsWith('unit-')));
        const events = await page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events);
        for (const t of ['paper.flag', 'paper.submitted', 'review.pass', 'analysis.done']) assert.ok(events.some((e) => e.type === t), t);
        assert.ok(events.find((e) => e.type === 'analysis.done' && e.attempt.startsWith('unit-')).actions.some((a) => a.target === 'emb-model'), 'a fix-up for the missed topic is planned');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('You: My courses, Library, Progress, Notes and doubts, Problem list, Settings (tutor picker, time per day, theme)', async () => {
      const s = await openWith(app, theme, '#/', practiced().progress);
      const { page } = s;
      try {
        await page.getByTestId('you-btn').click();
        assert.deepEqual(await page.locator('.you-pop > a').allInnerTexts(), ['My courses', 'Explore courses', 'Library', 'Progress', 'Notes and doubts', 'Problem list', 'Settings']);
        await page.locator('.you-pop a', { hasText: 'Progress' }).click();
        for (const tab of ['courses', 'progress', 'notes', 'problems', 'settings']) {
          await page.goto(`${app.base}/index.html#/you/${tab}`);
          await page.getByTestId(`you-${tab}`).waitFor();
          await check(page, `You · ${tab}`);
        }
        await page.getByTestId('tutor-settings').waitFor();
        await page.getByTestId('daily-time').getByRole('button', { name: '2 h' }).click();
        await page.waitForFunction((id) => JSON.parse(localStorage.getItem('adhy.progress.v1')).settings.budgets?.[id]?.daily_min === 120, EMB);
        await page.locator('.settings-v2').getByRole('button', { name: 'Dark' }).click();
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('the doubt window keeps the tutor’s status chip inside it and never covers the lesson', async () => {
      const s = await openScreen(app, theme, '#/c/system-design/t/sd-dns');
      try {
        await s.page.getByTestId('lesson').waitFor();
        assert.equal(await s.page.locator('.topbar [data-testid="tutor-chip"]').count(), 0);
        await s.page.getByRole('button', { name: 'Ask a question' }).click();
        await s.page.locator('aside.tutor [data-testid="tutor-chip"]').waitFor();
        await assertNoJargon(s.page, 'Doubt window');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
