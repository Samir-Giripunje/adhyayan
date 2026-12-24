// The page of the whole course, in both looks: every unit with its steps, the small drawing that leads to a unit, finding a
// lesson, the panel that tells about a step, the course tools; and Diya (hidden in plain mode).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, readJson, scrollSettled, asWritten } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null }).progress;
const worn = (p, look) => ({ ...p, settings: { ...p.settings, look } });
const PATH = `#/c/${EMB}`;
const NOW = 'emb-cosine';
const focusBack = (page, key) => page.waitForFunction((k) => document.activeElement?.getAttribute('data-node-key') === k, key, { timeout: 3000 });
const step = (page, key) => page.locator(`[data-testid="step"][data-step="${key}"]`);
const about = (page, key) => page.locator(`[data-testid="row-details"][data-node-key="${key}"]`);
const course = readJson(`courses/${EMB}/course.json`);
const units = course.stages.flatMap((s) => s.units);

for (const look of ['house', 'code']) {
  for (const theme of ['dark', 'light']) {
    describe(`the whole course · ${look} · ${theme}`, () => {
      test('every stage and unit stands there with its steps; what is done, where he stands and what comes are told apart; one lit key', async () => {
        const s = await openWith(app, theme, PATH, worn(practiced(), look), { viewport: { width: 1280, height: 720 } });
        const { page } = s;
        try {
          await page.getByTestId('path').waitFor();
          assert.equal(await page.locator('h1').innerText(), course.title);
          assert.equal(await page.locator('.pg-floor').count(), course.stages.length);
          assert.deepEqual(await page.getByTestId('course-unit').evaluateAll((els) => els.map((e) => e.dataset.unit)), units);
          assert.equal(await step(page, 'lesson:emb-features').getAttribute('data-is'), 'done');
          assert.equal(await page.locator('[data-testid="step"][data-is="here"]').count(), 1, 'he stands at one step');
          assert.equal(await page.locator('[data-kind="test"]').count(), units.length, 'every unit has its test');
          assert.equal(await page.locator('.pg-plan [data-unit]').count(), units.length, 'the small drawing has every unit');
          assert.deepEqual(await primaryButtons(page), ['Continue']);
          await assertNoJargon(page, 'the whole course');
          await assertLayout(page, 'the whole course @1280');
          // the small drawing leads to a unit, and says which one he looks at
          const last = units.at(-1);
          await page.locator(`.pg-plan [data-unit="${last}"]`).click();
          await scrollSettled(page, `[data-testid="course-unit"][data-unit="${last}"]`);
          const box = await page.locator(`[data-testid="course-unit"][data-unit="${last}"]`).boundingBox();
          assert.ok(box.y < 720, 'the unit is in sight');
          await page.getByTestId('find-current').click();
          await scrollSettled(page, '[data-testid="course-unit"][data-is="here"]');
          const here = await page.locator('[data-testid="course-unit"][data-is="here"]').boundingBox();
          assert.ok(here.y >= 0 && here.y < 400, `where he is comes back (${here.y})`);
          assertNoErrors(s.errors);
        } finally { await s.close(); }
      });
    });
  }
}

test('find a lesson: only the units and lessons with the word stay; nothing found is said; an empty field brings all back', async () => {
  const s = await openWith(app, 'dark', PATH, practiced());
  const { page } = s;
  try {
    const find = page.getByTestId('find-lesson');
    await find.fill('cosine');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="step"]').length < 6);
    assert.ok(await step(page, `lesson:${NOW}`).isVisible());
    assert.equal(await step(page, 'lesson:emb-features').count(), 0);
    await find.fill('zebra crossing');
    await page.getByText('No lesson of this course has “zebra crossing” in its name.').waitFor();
    await find.fill('');
    await step(page, 'lesson:emb-features').waitFor();
    assert.equal(await page.getByTestId('course-unit').count(), units.length);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('the panel of a step: what it holds, its state in words, its way in, no Done key; Escape and Close give the focus back', async () => {
  const s = await openWith(app, 'dark', PATH, practiced(), { viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await about(page, `lesson:${NOW}`).click();
    const panel = page.getByTestId('topic-drawer');
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-node'), `lesson:${NOW}`);
    assert.equal(await panel.getAttribute('role'), 'dialog');
    assert.equal(await page.getByTestId('drawer-state').innerText(), 'You are here');
    assert.doesNotMatch(await panel.innerText(), /\bkc-[a-z0-9-]+/, 'never an idea id');
    assert.doesNotMatch(await panel.innerText(), /What you learnt|In one line/, 'what it concludes is not said before it is read');
    assert.equal(await panel.getByRole('button', { name: /^Done$|mark .*done/i }).count(), 0, 'done is checked, never ticked by hand');
    assert.equal((await panel.getByTestId('drawer-open').innerText()).trim(), 'Continue lesson');
    await assertNoJargon(page, 'the panel of a step');
    await page.getByTestId('drawer-close').click();
    await panel.waitFor({ state: 'detached' });
    await focusBack(page, `lesson:${NOW}`);

    const T = `test:${units[0]}`;
    await about(page, T).click();
    await panel.waitFor();
    assert.match(await panel.innerText(), /Test yourself on this unit[\s\S]*Still to do/);
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    await focusBack(page, T);
    // a test that is not ready is told about, not opened, from its name too; and its address opens the same panel
    await step(page, 'test').first().locator('.pg-stepname').click();
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-node'), T);
    await page.evaluate((h) => { location.hash = h; }, `${PATH}/u/${units[0]}`);
    await page.locator('[data-row="test"]').click();
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-node'), T, 'the page of the unit tells the same');
    await page.goto(`${app.base}/index.html${PATH}/path/${T}`);
    await page.reload();
    await panel.waitFor();
    assert.equal(await panel.getAttribute('data-node'), T);
    await page.goto(`${app.base}/index.html${PATH}/path/test:gone`);
    await page.reload();
    await page.getByTestId('path').waitFor();
    assert.equal(await panel.count(), 0, 'a step that is no more opens nothing');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('the panel’s key opens the lesson; Ask Diya opens the tutor about this lesson', async () => {
  const s = await openWith(app, 'light', PATH, practiced(), { viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await about(page, 'lesson:emb-features').click();
    await page.getByTestId('drawer-ask').click();
    const tutor = page.locator('aside.tutor');
    await tutor.waitFor();
    assert.equal(await page.getByTestId('topic-drawer').count(), 0, 'the panel hands over to the tutor');
    assert.match(await tutor.getByTestId('tutor-sees').innerText(), /Describing things with numbers/);
    await page.keyboard.press('Escape');
    await tutor.waitFor({ state: 'detached' });
    await about(page, 'lesson:emb-features').click();
    await page.getByTestId('drawer-open').click();
    await page.locator('.d-page[data-topic="emb-features"]').waitFor();
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('the course tools: practise a lesson he has read, tell what he studied elsewhere, go to the box that changes the course', async () => {
  const s = await openWith(app, 'light', PATH, practiced(), { viewport: { width: 1280, height: 720 } });
  const { page } = s;
  try {
    await page.getByTestId('course-tools').click();
    await page.getByTestId('practice-anything').click();
    const list = page.locator('.any-units a');
    await list.first().waitFor();
    assert.ok((await list.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).includes(`#/practice/topic/${EMB}/emb-features`));
    await page.keyboard.press('Escape');
    await page.getByTestId('course-tools').click();
    await page.getByText('Studied this elsewhere?').click();
    await page.getByTestId('log-studied').locator('textarea').fill('a video on cosine similarity');
    await page.getByTestId('log-match').click();
    await page.getByTestId('log-confirm').click();
    await page.getByText(/^Added \d+ topics? to your practice\./).waitFor();
    await page.keyboard.press('Escape');
    await page.getByTestId('course-tools').click();
    await page.getByTestId('tools-change').click();
    await scrollSettled(page, '[data-testid="change-box"]');
    const box = await page.getByTestId('change-box').boundingBox();
    assert.ok(box.y > 0 && box.y < 720, 'the change box is in sight');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('a course of 30 units: all of them there, in both looks, with no sideways scroll', async () => {
  const walked = walkedProgress({ course: 'system-design', learner: {}, until: (E) => Object.values(E.topics).some((t) => t.practicedDay != null) }).progress;
  // The walk never presses Start course: add the adopt event the preview would emit, so the course page shows.
  const e0 = walked.events[0];
  const sdc = readJson('courses/system-design/course.json');
  const sd = { ...walked, events: [{ ...e0, id: 'smoke-adopt-sd', type: 'adopt', course: 'system-design', depth: sdc.goal.depth, budget: sdc.budget, sittings: 1, route_version: sdc.committed_route?.version ?? 1, diffs: [], ts: e0.ts - 1, t: (e0.t ?? e0.ts) - 1, seq: 0 }, ...walked.events] };
  for (const look of ['house', 'code']) {
    const s = await openWith(app, 'dark', '#/c/system-design', worn(sd, look), { viewport: { width: 1440, height: 900 }, setup: asWritten() });
    try {
      await s.page.getByTestId('path').waitFor();
      const n = await s.page.getByTestId('course-unit').count();
      assert.ok(n >= 10, `${n} units`);
      assert.equal(await s.page.locator('.pg-plan [data-unit]').count(), n);
      await assertNoJargon(s.page, `System design, whole · ${look}`);
      await assertLayout(s.page, `System design, whole · ${look}`);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  }
});

test('Diya: beside the lesson and in the doubt window; plain mode has the plain "Ask a question" and no Diya', async () => {
  const p = practiced();
  const at = async (progress, theme) => { const s = await openWith(app, theme, `${PATH}/t/emb-cosine`, progress); await s.page.locator('.d-page[data-ready]').waitFor(); return s; };
  const s = await at(p, 'dark');
  try {
    const ask = s.page.getByTestId('ask-diya');
    assert.equal((await ask.innerText()).trim(), 'Ask Diya');
    assert.match(await ask.getAttribute('aria-label'), /ask a question/i);
    assert.ok(await s.page.locator('.d-guide').evaluate((el) => el.children.length > 0), 'she stands on the page');
    await ask.click();
    await s.page.locator('aside.tutor .tutor-head svg.diya').waitFor();
    assert.equal(await s.page.locator('aside.tutor .tutor-head svg.diya').getAttribute('data-state'), 'off', 'not connected: an unlit wick');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
  const q = await at({ ...p, settings: { ...p.settings, plain: true } }, 'light');
  try {
    const ask = q.page.getByTestId('ask-diya');
    assert.equal((await ask.innerText()).trim(), 'Ask a question');
    assert.equal(await q.page.locator('.d-guide').evaluate((el) => el.children.length), 0);
    await ask.click();
    await q.page.locator('aside.tutor').waitFor();
    assert.equal(await q.page.locator('svg.diya').count(), 0, 'no Diya anywhere in plain mode');
    assert.equal(await q.page.locator('aside.tutor').getAttribute('aria-label'), 'Ask a question');
    assertNoErrors(q.errors);
  } finally { await q.close(); }
});
