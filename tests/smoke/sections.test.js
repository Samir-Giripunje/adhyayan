import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson } from './harness.js';
import { guarded } from './desk-open.js';
import { sdSections, SD } from '../core/section-fixtures.js';
import { itemId } from '../../app/core/sections.js';

const app = useApp();
const S = sdSections();
const LIST = [S.bank, S.mocks, S.cases, S.projects];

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

const right = (q) => q.options.filter((o) => o.correct).map((o) => o.id);
const BY_STEM = S.bank.questions.map((q) => [q.stem_md.replace(/`/g, ''), { id: itemId(S.bank, q), key: right(q) }]);

// Answers the question in front, right or with one that is wrong; says which question it was.
async function answer(page, { wrong = false } = {}) {
  const text = await page.locator('.d-page .d-read').innerText();
  const [, q] = BY_STEM.find(([stem]) => text.includes(stem.slice(0, 40)));
  for (const o of wrong ? ['abcd'.split('').find((x) => !q.key.includes(x))] : q.key) await page.locator(`.d-page [data-option="${o}"]`).click();
  return q.id;
}
const eventsOf = (page) => page.evaluate(async () => { const m = await import('./app/store.js'); m.flush(); return JSON.parse(localStorage.getItem('adhy.progress.v1')).events; });

test('S-sections: every kind has its page; a paper is a test with a clock, then its result, then the missed one again', async () => {
  const s = guarded(await openScreen(app, 'dark', `#/preview/${SD}`, { setup: withSections, viewport: { width: 1440, height: 900 } }));
  const { page } = s;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
  const go = (h) => page.evaluate((x) => { location.hash = x; }, h);
  const list = page.getByTestId('course-section');
  await list.first().waitFor();
  assert.deepEqual(await list.evaluateAll((els) => els.map((e) => e.dataset.kind)), ['question-bank', 'mock-exam', 'case-study'], 'projects with nothing written are not shown');

  await page.locator(`[data-section="${S.cases.id}"] a`).click();
  await page.locator(`.d-page[data-section="${S.cases.id}"]`).waitFor();
  assert.ok(await page.getByTestId('activity-tick').isVisible(), 'the only case stands open');
  await s.both('a case');
  await page.getByTestId('activity-tick').locator('input').check();
  await page.locator('.d-page[data-done]').waitFor();
  await s.both('a case, done');

  await go(`#/c/${SD}/a/${S.mocks.id}`);
  await page.getByTestId('mock-row').first().waitFor();
  assert.match(await page.getByTestId('mock-row').first().innerText(), /Mock 1[\s\S]*5 questions in 8 minutes, with a clock/);
  await s.both('mock papers');

  await go(`#/c/${SD}/a/${S.bank.id}`);
  const rows = page.getByTestId('paper-row');
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  assert.match(await rows.nth(0).innerText(), /Phone screen questions\s+3 questions, about 5 minutes\. 1 answer to check\. From Example Co/);
  assert.match(await rows.nth(1).innerText(), /From your file “notes\.pdf”/);
  await assertNoJargon(page, 'papers');
  await s.both('papers');

  await rows.nth(0).getByTestId('paper-test').click();
  await page.getByTestId('test-runner').waitFor();
  assert.match(await page.locator('.d-bar').innerText(), /about 5 min left/);
  assert.equal(await page.getByTestId('desk-hint').count(), 0, 'no hints in a test');
  await s.both('a paper with a clock');
  const first = await answer(page, { wrong: true });
  await page.getByTestId('test-next').click();
  await answer(page);
  await page.getByTestId('test-next').click();
  await answer(page);
  await page.getByTestId('test-next').click();
  await page.getByTestId('submit-test').waitFor();
  await s.both('a paper, before it is handed in');
  await assertNoJargon(page, 'paper as a test');
  await page.getByTestId('submit-test').click();
  await page.getByTestId('bank-result').waitFor();
  assert.equal(await page.locator('.d-read h1').innerText(), '2 of 3 right');
  assert.match(await page.getByTestId('bank-result').innerText(), /Most worth another look/);
  assert.match(await page.getByTestId('bank-flag-note').innerText(), /1 answer in this paper is marked “Check this answer”/);
  assert.deepEqual(await page.getByTestId('desk-answered').evaluateAll((els) => els.map((e) => e.dataset.is)), ['ne', 'ok', 'ok']);
  await page.getByTestId('desk-see').first().click();
  await s.both('the result of a paper');
  const paper = (await eventsOf(page)).filter((e) => e.type === 'activity.paper');
  assert.deepEqual(paper.map((e) => [e.mode, e.correct, e.total]), [['test', 2, 3]]);
  assert.equal((await eventsOf(page)).filter((e) => e.type === 'graded').length, 0, 'a paper does not touch lesson grading or review cards');

  await page.getByTestId('retry-missed').click();
  await page.getByTestId('bank-runner').waitFor();
  assert.equal(await answer(page), first, 'only the missed one comes again');
  await page.getByTestId('runner-check').click();
  await page.getByTestId('verdict').waitFor();
  await page.getByTestId('runner-next').click();
  await page.getByTestId('bank-result').waitFor();
  assert.equal(await page.locator('.d-read h1').innerText(), '1 of 1 right');
  await go(`#/c/${SD}/a/${S.bank.id}`);
  assert.match(await rows.nth(0).innerText(), /Last time: 1 of 1/);
  await s.end();
});

test('S-sections: practise a paper question by question, open a mock, and see "Asked before" on a lesson', async () => {
  const s = guarded(await openScreen(app, 'light', `#/preview/${SD}`, { setup: withSections }));
  const { page } = s;
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
  const go = (h) => page.evaluate((x) => { location.hash = x; }, h);
  await go(`#/bank/${SD}/${S.bank.id}/round-1/practice`);
  await page.getByTestId('bank-runner').waitFor();
  for (let i = 0; i < 3; i++) {
    const marked = /Check this answer/.test(await page.locator('.d-page').innerText());
    const id = await answer(page);
    assert.equal(marked, id === itemId(S.bank, S.bank.questions[2]), 'only the disputed key is marked');
    await page.getByTestId('runner-check').click();
    await page.getByTestId('verdict').waitFor();
    await page.getByTestId('runner-next').click();
  }
  await page.getByTestId('bank-result').waitFor();
  assert.equal(await page.locator('.d-read h1').innerText(), '3 of 3 right');
  assert.match(await page.getByTestId('bank-result').innerText(), /Everything was right/);
  await go(`#/c/${SD}/a/${S.mocks.id}`);
  await page.getByTestId('paper-test').first().click();
  await page.getByTestId('test-runner').waitFor();
  assert.equal(await page.locator('.d-numbers li').count(), 5); // no lesson done yet, so only the bank's questions
  await go(`#/c/${SD}/t/${S.topics[1]}/end`);
  await page.getByTestId('keep-show').or(page.getByTestId('asked-before')).first().waitFor();
  if (await page.getByTestId('keep-show').count()) await page.getByTestId('keep-show').click();
  const asked = page.getByTestId('asked-before');
  await asked.waitFor();
  assert.equal(await asked.locator('li').count(), 2);
  assert.match(await asked.getByTestId('asked-practice').innerText(), /^Practise these 2/);
  await assertNoJargon(page, 'lesson with Asked before');
  await s.both('questions asked before');
  await asked.getByTestId('asked-practice').click();
  await page.getByTestId('bank-runner').waitFor();
  assert.match(await page.locator('.d-count').innerText(), /^1 of 2/);
  await s.end();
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
    const checks = page.getByTestId('done-check');
    await checks.first().waitFor();
    assert.equal(await checks.count(), 2);
    const d = guarded(s);
    await d.both('a build task');
    await checks.nth(0).check();
    assert.equal(await page.locator('.d-page[data-done]').count(), 0);
    await checks.nth(1).check();
    await page.locator('.d-page[data-done]').waitFor();
    await d.both('a build task, done');
    assert.deepEqual(d.wrong, []);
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
