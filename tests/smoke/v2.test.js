import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, readJson, ROOT, THEMES } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { answer } from './answer.js';
import { unitReady } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';

const app = useApp();
const all = {};
for (const t of readdirSync(`${ROOT}atlas/topics`)) for (const f of ['items.json', 'sealed/A.json', 'sealed/B.json']) if (existsSync(`${ROOT}atlas/topics/${t}/${f}`)) for (const x of readJson(`atlas/topics/${t}/${f}`)) all[x.id] = x;
const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];

export async function check(page, where) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(150);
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
    else if (await page.getByTestId('test-next').count()) await page.getByTestId('test-next').click();
    else break;
    n++;
  }
  return n;
}

const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });

for (const theme of THEMES) {
  describe(`v2 screens · ${theme}`, () => {
    test('first visit: one box, “What do you want to learn?”, example chips, Make my course', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.getByTestId('home-first').waitFor();
        assert.equal(await s.page.locator('h1').innerText(), 'What do you want to learn?');
        assert.equal(await s.page.locator('.mainnav').count(), 0, 'no nav bar');
        assert.match((await s.page.getByTestId('streak-chip').innerText()).replace(/\s+/g, ' '), /🔥 0 · 0 XP/);
        assert.equal(await s.page.getByTestId('make-course').isDisabled(), true);
        await s.page.locator('.examples .chip').first().click();
        assert.ok((await s.page.getByTestId('goal-input').inputValue()).length > 0, 'a chip fills the box');
        await check(s.page, 'first-visit Home');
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
        await check(s.page, 'returning Home');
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
        assert.match(await page.getByTestId('lesson-practice').innerText(), /^Practice · \d+ problems?$/);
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

    test('unit test: no hints, Flag question replaces Raise a doubt, Next → Submit test; result: score, one takeaway, Retry missed, then Next plans the fix-up', async () => {
      const { progress } = walkedProgress({ until: (E, d, m) => unitReady(m, E, 'emb-u1-meaning') != null, offset: (d, m, E) => nextStudyDay(unitReady(m, E, 'emb-u1-meaning'), m.budget.study) });
      const s = await openWith(app, theme, `#/test/start/${encodeURIComponent('unit:emb-u1-meaning')}`, progress);
      const { page } = s;
      try {
        await page.getByTestId('test-runner').waitFor();
        assert.equal(await page.getByRole('button', { name: 'Raise a doubt' }).count(), 0);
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
        assert.match(await page.getByTestId('takeaway').innerText(), /^Shaky on .+\. A short fix-up comes next\.$/);
        await check(page, 'Test result');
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

    test('You: My courses, Progress, Notes and doubts, Problem list, Settings (tutor picker, time per day, theme)', async () => {
      const s = await openWith(app, theme, '#/', practiced().progress);
      const { page } = s;
      try {
        await page.getByTestId('you-btn').click();
        assert.deepEqual(await page.locator('.you-pop > a').allInnerTexts(), ['My courses', 'Progress', 'Notes and doubts', 'Problem list', 'Settings']);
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
        await s.page.getByRole('button', { name: 'Raise a doubt' }).click();
        await s.page.locator('aside.tutor [data-testid="tutor-chip"]').waitFor();
        await assertNoJargon(s.page, 'Doubt window');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
