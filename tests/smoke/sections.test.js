import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, THEMES, readJson } from './harness.js';
import { guarded } from './desk-open.js';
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
      assert.deepEqual(await sections.evaluateAll((els) => els.map((e) => e.dataset.kind)), ['question-bank', 'mock-exam', 'case-study'], 'projects with nothing written are not shown');
      assert.deepEqual(await page.locator('.cs-title').allTextContents(), LIST.filter((x) => x !== S.projects).map((x) => `◆${x.title}`));
      const rows = page.getByTestId('paper-row');
      assert.equal(await rows.count(), 2);
      assert.match((await rows.nth(0).innerText()).replace(/\n+/g, '\n'), /Phone screen questions\n3 questions · about 5 min\nFrom Example Co · 2025 · source · 1 answer to check/);
      assert.equal(await rows.nth(0).getByTestId('source-link').getAttribute('href'), 'https://example.com/interviews');
      assert.match(await rows.nth(1).getByTestId('paper-source').innerText(), /From your file “notes\.pdf”/);
      assert.equal(await page.getByTestId('mock-row').count(), 2);
      assert.match((await page.getByTestId('mock-row').first().innerText()).replace(/\n+/g, '\n'), /Mock 1\n5 questions · 8 min, timed/);
      assert.equal(await page.getByTestId('case').count(), 1);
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
      const paper = events.filter((e) => e.type === 'activity.paper');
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
    assert.equal(await page.getByTestId('runner-count').innerText(), '1 of 5'); // no lesson done yet, so only the bank's questions
    await page.evaluate(([c, t]) => { location.hash = `#/c/${c}/t/${t}/end`; }, [SD, S.topics[1]]);
    await page.getByTestId('keep-show').or(page.getByTestId('asked-before')).first().waitFor();
    if (await page.getByTestId('keep-show').count()) await page.getByTestId('keep-show').click();
    const asked = page.getByTestId('asked-before');
    await asked.waitFor();
    assert.equal(await asked.locator('li').count(), 2);
    assert.match(await asked.getByTestId('asked-practice').innerText(), /^Practise these 2/);
    await assertNoJargon(page, 'lesson with Asked before');
    const d = guarded(s);
    await d.both('questions asked before');
    assert.deepEqual(d.wrong, []);
    await asked.getByTestId('asked-practice').click();
    await page.getByTestId('bank-runner').waitFor();
    assert.equal(await page.getByTestId('runner-count').innerText(), '1 of 2');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-activities: activities render where they are anchored (after a lesson, a unit, a stage); a build task is ticked done', async () => {
  const course = readJson(`courses/${SD}/course.json`);
  const unit = course.placements[S.topics[0]].unit;
  const stage = course.stages[0];
  const build = { schema: 'adhy.section/1', id: `${SD}-build`, course: SD, kind: 'build-task', title: 'Build a tiny address book', blurb: 'A short task: use what you just learned on your own, then tick each check.', after: `topic:${S.topics[0]}`, origin: 'learner', created: '2026-11-19', status: 'ready', task: { brief_md: 'Write down three hosts and their addresses, then look one up.', steps: ['List three hosts', 'Look one up by hand'], done_when: ['You found the address', 'You can say which part is the network'], topics: [S.topics[0]], minutes: 15 } };
  const list = [build, { ...S.cases, after: `unit:${unit}` }, { ...S.mocks, after: `stage:${stage.id}` }, S.bank];
  const setup = async (context) => {
    await context.route('**/courses/index.json', async (route) => { const r = await route.fetch(); const idx = await r.json(); await route.fulfill({ response: r, json: { ...idx, sections: { ...(idx.sections || {}), [SD]: list.map((x) => x.id) } } }); });
    await context.route(`**/courses/${SD}/sections/*.json`, (route) => { const id = decodeURIComponent(route.request().url().split('/').pop().replace(/\.json$/, '')); const x = list.find((y) => y.id === id); return x ? route.fulfill({ json: x }) : route.fulfill({ status: 404, body: '' }); });
  };
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup });
  const { page } = s;
  try {
    await page.getByTestId('start-course').click();
    await page.getByTestId('path').waitFor();
    const rows = (u) => page.locator(`.unit-block[data-unit="${u}"] .topic-list > li`).evaluateAll((els) => els.map((e) => e.dataset.topic || e.dataset.section || e.dataset.testid));
    const first = await rows(unit);
    assert.equal(first[first.indexOf(S.topics[0]) + 1], build.id, 'the build task sits right after its lesson');
    assert.deepEqual(first.slice(first.indexOf('unit-test-node')).slice(0, 2), ['unit-test-node', S.cases.id], 'the unit activity follows the unit test');
    const last = [...stage.units].reverse()[0];
    assert.ok((await rows(last)).includes(S.mocks.id), 'the stage activity follows the stage’s last unit');
    assert.deepEqual(await page.getByTestId('course-section').evaluateAll((els) => els.map((e) => e.dataset.section)), [S.bank.id], 'only end-anchored activities are in the end block');
    const node = page.locator(`[data-testid="activity-node"][data-section="${build.id}"]`);
    assert.equal(await node.getAttribute('data-state'), 'todo');
    assert.match(await node.innerText(), /about 15 min/);
    await assertNoJargon(page, 'path with anchored activities');
    await node.locator('a').click();
    await page.getByTestId('activity-page').waitFor();
    await page.getByTestId('build-task').waitFor();
    const checks = page.getByTestId('done-check');
    assert.equal(await checks.count(), 2);
    await checks.nth(0).check();
    assert.equal(await page.getByTestId('activity-done').count(), 0);
    await checks.nth(1).check();
    await page.getByTestId('activity-done').waitFor();
    await assertNoJargon(page, 'build task');
    const events = await page.evaluate(async () => { const m = await import('./app/store.js'); m.flush(); return JSON.parse(localStorage.getItem('adhy.progress.v1')).events; });
    assert.deepEqual(events.filter((e) => e.type === 'activity.mark').map((e) => [e.activity, e.part, e.check, e.on]), [[build.id, 'task', 0, true], [build.id, 'task', 1, true]]);
    assert.equal(events.filter((e) => e.type === 'graded' || e.type === 'study.encounter').length, 0, 'a build task never touches grading');
    await page.evaluate((c) => { location.hash = `#/c/${c}`; }, SD);
    await page.getByTestId('path').waitFor();
    assert.equal(await page.locator(`[data-testid="activity-node"][data-section="${build.id}"]`).getAttribute('data-state'), 'done');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
