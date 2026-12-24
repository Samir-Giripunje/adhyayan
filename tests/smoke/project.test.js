// A unit's project: the learner writes their answer, it is kept, the good answer stays closed until then, and Finish
// is remembered. The fixture's capstone gets a title, a good answer and a checklist on the way to the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, readJson, asWritten, THEMES } from './harness.js';
import { guarded, SIZES } from './desk-open.js';

const C = 'embeddings-semantic-search';
const U = 'emb-u3-scale';
const unit = readJson(`courses/${C}/units/${U}.json`);
const CAPSTONE = { ...unit.capstone, title: 'Plan the search', answer_md: 'Start from the number of vectors.\n\n1. Then size the index:\n\n   ```python\n   size = 4 * 768\n   ```\n\n```mermaid\nflowchart TD\n  A["Query"] --> B["Index"]\n```\n', checklist: ['You said how many vectors there are.', 'You named one thing you gave up.'] };
const setup = (context) => context.route(new RegExp(`/courses/${C}/units/${U}\\.json$`), (r) => r.fulfill({ json: { ...unit, capstone: CAPSTONE } }));

const app = useApp();

for (const theme of THEMES) {
  test(`project (${theme}): write, keep across a reload, compare, finish`, async () => {
    const d = guarded(await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup, viewport: SIZES[theme === 'dark' ? 0 : 1] }));
    const { page } = d;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('project').waitFor();
    assert.equal(await page.locator('.d-read h1').innerText(), 'Plan the search');
    assert.equal(await page.getByTestId('project-compare-open').count(), 0, 'the good answer starts closed');
    assert.equal(await page.getByTestId('project-compare').isDisabled(), true, 'nothing written yet');
    await assertNoJargon(page, 'the project');
    await d.both('the project');

    const answer = `one line\n    indented  twice\n${'A longer thought about sizes. '.repeat(12)}`;
    await page.getByTestId('project-answer').fill(answer);
    await d.both('written');
    await page.waitForTimeout(600);
    await page.reload();
    await page.getByTestId('project-answer').waitFor();
    assert.equal(await page.getByTestId('project-answer').inputValue(), answer, 'kept, spacing and all');

    await page.getByTestId('project-compare').click();
    const good = page.getByTestId('project-compare-open');
    await good.waitFor();
    assert.equal(await good.locator('pre').count(), 1, 'an indented code fence is a code block');
    await good.locator('svg [data-n], svg .dg-node, svg rect').first().waitFor();
    assert.match(await good.locator('svg').first().textContent(), /Query[\s\S]*Index/, 'the drawing is drawn');
    assert.equal(await page.getByTestId('project-answer').inputValue(), answer, 'his own stays beside it');
    await page.getByTestId('project-checklist').locator('input').first().check();
    await d.both('beside the good answer');

    await page.getByTestId('project-finish').click();
    await page.getByTestId('project-done').waitFor();
    assert.equal(await page.getByTestId('project-last').count(), 0, 'no closing_md, no last page');
    await d.both('finished');
    await page.reload();
    await page.getByTestId('project-room').waitFor();
    await page.getByTestId('desk-side-answer').click();
    assert.equal(await page.getByTestId('project-checklist').locator('input').first().isChecked(), true);
    await d.both('opened again');
    await d.end();
  });

  test(`project (${theme}): the unit page says which lessons are needed and which only help`, async () => {
    // (the unit page is a developer page)
    // one of the lessons it uses is only recommended here
    const course = readJson(`courses/${C}/course.json`);
    const { placements } = course;
    placements['emb-pitfalls'] = { ...placements['emb-pitfalls'], tier: 'recommended' };
    const both = async (context) => { await setup(context); await context.route(new RegExp(`/courses/${C}/course\\.json$`), (r) => r.fulfill({ json: course })); };
    const { page, errors, close } = await openScreen(app, theme, `?dev=1#/c/${C}/u/${U}`, { setup: both });
    try {
      const titles = (ids) => ids.map((id) => readJson(`atlas/topics/${id}/topic.json`).title).sort();
      const needed = CAPSTONE.uses.filter((id) => placements[id].tier === 'must');
      const helps = CAPSTONE.uses.filter((id) => !needed.includes(id));
      await page.locator('.unit-side [data-testid^="project-"]').first().waitFor();
      for (const [testid, ids] of [['project-uses', needed], ['project-helps', helps]]) {
        assert.deepEqual((await page.getByTestId(testid).locator('a').allInnerTexts()).sort(), titles(ids), testid);
      }
      assert.ok(!(await page.locator('.unit-side').innerText()).includes('must topics'));
      assertNoErrors(errors, 'the unit page');
    } finally { await close(); }
  });

  test(`project (${theme}): it can be left for later, or done on paper and finished with a look at the good answer`, async () => {
    const { page, errors, close } = await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup });
    try {
      await page.getByTestId('project-later').click();
      await page.waitForFunction(() => !location.hash.includes('/project') && !location.hash.startsWith('#/next'));
      await page.evaluate((h) => { location.hash = h; }, `#/c/${C}/u/${U}/project`);
      await page.getByTestId('project-peek').click();
      await page.getByTestId('project-finish').click();
      await page.getByTestId('project-done').waitFor();
      assertNoErrors(errors, 'leaving and finishing');
    } finally { await close(); }
  });
}

// A project with `closing_md` has a last page: after it is finished and the answer seen, and findable again.
const CLOSING = '**You can stop here.**\n\nKeep one program alive.\n';
const closing = (context) => context.route(new RegExp(`/courses/${C}/units/${U}\\.json$`), (r) => r.fulfill({ json: { ...unit, capstone: { ...CAPSTONE, closing_md: CLOSING } } }));

for (const theme of THEMES) {
  test(`project (${theme}): the last page follows the finish, and can be found again`, async () => {
    const { page, errors, close } = await openScreen(app, theme, `#/c/${C}/u/${U}/project/last`, { setup: closing });
    try {
      await page.getByTestId('project').waitFor();
      assert.ok(!page.url().endsWith('/last'), 'too early: the project instead');
      await page.getByTestId('project-answer').fill('my plan');
      await page.getByTestId('project-compare').click();
      await page.getByTestId('project-finish').click();
      await page.getByTestId('project-last').click();
      const last = page.getByTestId('project-last-page');
      await last.waitFor();
      assert.equal(await last.locator('.d-read h1').innerText(), 'You can stop here.');
      assert.match(await last.locator('.d-read').innerText(), /Keep one program alive\./);
      assert.equal(await last.locator('.d-read input, .d-read textarea').count(), 0, 'nothing to answer');
      await assertLayout(page, 'the last page');
      await last.getByRole('link', { name: 'Back to your project' }).click();
      await page.getByTestId('project-last').click();
      await last.waitFor();
      await page.reload();
      await last.waitFor();
      assertNoErrors(errors, 'the last page');
    } finally { await close(); }
  });
}

test('project: one that was finished long ago without a look at the good answer: the last page waits for that look', async () => {
  const { page, errors, close } = await openScreen(app, THEMES[0], `#/c/${C}/u/${U}/project`, { setup: closing });
  try {
    await page.getByTestId('project').waitFor();
    await page.evaluate(async ([course, unit]) => { (await import('./app/store.js')).emit('project.finish', { course, unit, title: 'Plan the search' }); }, [C, U]);
    await page.getByTestId('project-room').waitFor();
    assert.equal(await page.getByTestId('project-last').count(), 0);
    await page.getByTestId('project-peek').click();
    await page.getByTestId('project-last').click();
    await page.getByTestId('project-last-page').waitFor();
    assertNoErrors(errors, 'the answer first');
  } finally { await close(); }
});

// Somebody who opens a later unit while the plan is still at Lesson 1: Next goes on from where they are.
test('project: ahead of the plan, Next is the lesson after this unit, with the plan beside it', async () => {
  // the fixture's later lessons are drafts here, so there is a lesson after this unit to go on to
  const earlier = 'emb-u2-retrieval';
  const other = readJson(`courses/${C}/units/${earlier}.json`);
  const ahead = async (context) => { await asWritten()(context); await context.route(new RegExp(`/courses/${C}/units/${earlier}\\.json$`), (r) => r.fulfill({ json: { ...other, capstone: CAPSTONE } })); };
  const { page, errors, close } = await openScreen(app, THEMES[0], `#/c/${C}/u/${earlier}/project`, { setup: ahead });
  try {
    await page.getByTestId('project-peek').click();
    await page.getByTestId('project-finish').click();
    await page.getByTestId('project-done').waitFor();
    const next = await page.getByTestId('project-next').innerText();
    const plan = await page.getByTestId('project-plan').innerText();
    assert.match(next, /^Next: Lesson \d+ · /);
    assert.match(plan, /^Earlier and not done yet: Lesson 1 · /);
    assert.ok(Number(next.match(/Lesson (\d+)/)[1]) > 1);
    assertNoErrors(errors, 'jumped ahead');
  } finally { await close(); }
});
