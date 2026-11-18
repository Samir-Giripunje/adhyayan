import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, THEMES } from './harness.js';
import { sdSections, SD } from '../core/section-fixtures.js';
import { itemId } from '../../app/core/sections.js';

const app = useApp();
const S = sdSections();
const LIST = [S.bank, S.mocks, S.cases, S.projects];
const KEY = Object.fromEntries(S.bank.questions.map((q) => [itemId(S.bank, q), q.options.filter((o) => o.correct).map((o) => o.id)]));

async function withSections(context) {
  await context.route('**/courses/index.json', async (route) => {
    const r = await route.fetch();
    const idx = await r.json();
    await route.fulfill({ response: r, json: { ...idx, sections: { ...(idx.sections || {}), [SD]: LIST.map((s) => s.id) } } });
  });
  await context.route(`**/courses/${SD}/sections/*.json`, (route) => {
    const id = decodeURIComponent(route.request().url().split('/').pop().replace(/\.json$/, ''));
    const s = LIST.find((x) => x.id === id);
    return s ? route.fulfill({ json: s }) : route.fulfill({ status: 404, body: '' });
  });
}

async function answer(page, { wrong = [] } = {}) {
  const card = page.locator('[data-testid="runner-card"] .item-card');
  const id = await card.getAttribute('data-item');
  const key = KEY[id];
  const pick = wrong.includes(id) ? ['abcd'.split('').find((x) => !key.includes(x))] : key;
  for (const o of pick) await card.locator(`.opt-btn[data-option="${o}"]`).click();
  return id;
}

for (const theme of THEMES) {
  test(`S-sections (${theme}): every section kind renders at the end of the path; a paper plays as a timed test with a result, then Retry missed`, async () => {
    const s = await openScreen(app, theme, `#/preview/${SD}`, { setup: withSections, viewport: { width: 1440, height: 1000 } });
    const { page } = s;
    try {
      await page.getByTestId('start-course').click();
      await page.getByTestId('path').waitFor();
      const sections = page.getByTestId('course-section');
      await sections.first().waitFor();
      assert.deepEqual(await sections.evaluateAll((els) => els.map((e) => e.dataset.kind)), ['question-bank', 'mock-exam', 'case-study', 'projects']);
      assert.deepEqual(await page.locator('.cs-title').allTextContents(), LIST.map((x) => `◆${x.title}`));
      const rows = page.getByTestId('paper-row');
      assert.equal(await rows.count(), 2);
      assert.match((await rows.nth(0).innerText()).replace(/\n+/g, '\n'), /Phone screen questions\n3 questions · about 5 min\nFrom Example Co · 2025 · source · 1 answer to check/);
      assert.equal(await rows.nth(0).getByTestId('source-link').getAttribute('href'), 'https://example.com/interviews');
      assert.match(await rows.nth(1).getByTestId('paper-source').innerText(), /From your file “notes\.pdf”/);
      assert.equal(await page.getByTestId('mock-row').count(), 2);
      assert.match((await page.getByTestId('mock-row').first().innerText()).replace(/\n+/g, '\n'), /Mock 1\n6 questions · 9 min, timed/);
      assert.equal(await page.getByTestId('case').count(), 1);
      const projects = page.locator('[data-kind="projects"] [data-testid="lesson-state"]');
      assert.equal(await projects.getAttribute('data-state'), 'none');
      assert.equal((await projects.innerText()).replace(/\s+/g, ' ').trim(), 'Not written yet Generate');
      assert.deepEqual(await primaryButtons(page), ['Continue'], 'sections add no primary button');
      await assertNoJargon(page, 'path with sections');
      await assertLayout(page, 'path with sections');

      await rows.nth(0).getByTestId('paper-test').click();
      await page.getByTestId('bank-test').waitFor();
      assert.match(await page.getByTestId('test-note').innerText(), /No hints in a test\. About 5 min left\./);
      assert.equal(await page.getByRole('button', { name: 'Hint' }).count(), 0);
      assert.ok(await page.getByTestId('flag-fab').isVisible());
      const first = await answer(page, { wrong: [itemId(S.bank, S.bank.questions[0])] });
      await page.getByTestId('test-next').click();
      await answer(page);
      await page.getByTestId('test-next').click();
      await answer(page);
      await assertNoJargon(page, 'paper as a test');
      await page.getByTestId('submit-test').click();
      await page.getByTestId('bank-result').waitFor();
      assert.equal(await page.getByTestId('score').innerText(), '2 of 3 right');
      assert.match(await page.getByTestId('takeaway').innerText(), /^Shaky on /);
      assert.match(await page.getByTestId('bank-revisit').innerText(), /Lessons to revisit/);
      assert.match(await page.getByTestId('bank-flag-note').innerText(), /1 answer in this paper is marked “Check this answer”/);
      assert.deepEqual(await primaryButtons(page), ['Retry missed']);
      await assertNoJargon(page, 'paper result');
      const events = await page.evaluate(async () => { const m = await import('./app/store.js'); m.flush(); return JSON.parse(localStorage.getItem('adhy.progress.v1')).events; });
      const paper = events.filter((e) => e.type === 'bank.paper');
      assert.equal(paper.length, 1);
      assert.deepEqual([paper[0].mode, paper[0].correct, paper[0].total], ['test', 2, 3]);
      assert.equal(events.filter((e) => e.type === 'graded').length, 0, 'a paper does not touch lesson grading or review cards');
      await page.getByTestId('retry-missed').click();
      await page.getByTestId('bank-runner').waitFor();
      assert.equal(await page.getByTestId('runner-count').innerText(), '1 of 1');
      assert.equal(await page.locator('[data-testid="runner-card"] .item-card').getAttribute('data-item'), first);
      await answer(page);
      await page.getByTestId('runner-check').click();
      await page.getByTestId('runner-next').click();
      await page.getByTestId('bank-result').waitFor();
      assert.equal(await page.getByTestId('score').innerText(), '1 of 1 right');
      await page.getByTestId('bank-back').click();
      await page.getByTestId('path').waitFor();
      assert.match(await page.getByTestId('paper-last').first().innerText(), /last time 1 of 1/);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-sections: practice a paper question by question, open a mock, and see "Asked before" on a lesson', async () => {
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: withSections });
  const { page } = s;
  try {
    await page.getByTestId('start-course').click();
    await page.getByTestId('path').waitFor();
    await page.getByTestId('paper-row').nth(0).getByTestId('paper-practice').click();
    await page.getByTestId('bank-runner').waitFor();
    for (let i = 0; i < 3; i++) {
      const id = await page.locator('[data-testid="runner-card"] .item-card').getAttribute('data-item');
      const label = await page.locator('.rc-meta').innerText();
      assert.equal(/Check this answer/.test(label), id === itemId(S.bank, S.bank.questions[2]), 'only the disputed key is marked');
      await answer(page);
      await page.getByTestId('runner-check').click();
      await page.getByTestId('verdict').waitFor();
      await page.getByTestId('runner-next').click();
    }
    await page.getByTestId('bank-result').waitFor();
    assert.equal(await page.getByTestId('score').innerText(), '3 of 3 right');
    assert.match(await page.getByTestId('takeaway').innerText(), /^Full marks/);
    await page.evaluate((c) => { location.hash = `#/c/${c}`; }, SD);
    await page.getByTestId('mock-start').first().click();
    await page.getByTestId('bank-test').waitFor();
    assert.equal(await page.getByTestId('runner-count').innerText(), '1 of 6');
    await page.evaluate(([c, t]) => { location.hash = `#/c/${c}/t/${t}`; }, [SD, S.topics[1]]);
    const asked = page.getByTestId('asked-before');
    await asked.waitFor();
    assert.equal(await asked.locator('li').count(), 2);
    assert.match(await asked.getByTestId('asked-practice').innerText(), /^Practise these 2/);
    await assertNoJargon(page, 'lesson with Asked before');
    await asked.getByTestId('asked-practice').click();
    await page.getByTestId('bank-runner').waitFor();
    assert.equal(await page.getByTestId('runner-count').innerText(), '1 of 2');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
