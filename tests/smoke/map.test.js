// Lamplight phase 2: the course map, the Map / Outline switch, the shared topic drawer, Find current, keyboard
// paths, and Diya (hidden in plain mode). These contexts pass `view: null`, so the page shows its real default.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, assertNoJargon, assertLayout, primaryButtons, readJson, resize, scrollSettled, THEMES, asWritten } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null }).progress;
const PATH = `#/c/${EMB}`;
const CURRENT = 'lesson:emb-cosine';
const focusBack = (page, key) => page.waitForFunction((k) => document.activeElement?.getAttribute('data-node-key') === k, key, { timeout: 3000 });
const focusedKey = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-node-key') || document.activeElement?.className || null);
const viewSaved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.ui.v1') || '{}').pathView || null);

for (const theme of THEMES) {
  describe(`course map · ${theme}`, () => {
    test('desktop opens on the map: a spine of levels and units, lessons as nodes, the current one lit, a legend; plain words, one primary, no sideways scroll', async () => {
      const s = await openWith(app, theme, PATH, practiced(), { view: null, viewport: { width: 1440, height: 900 } });
      const { page } = s;
      try {
        await page.getByTestId('course-map').waitFor();
        assert.equal(await page.getByTestId('path').getAttribute('data-view'), 'map');
        assert.equal(await page.getByTestId('view-map').getAttribute('aria-pressed'), 'true');
        assert.deepEqual(await page.locator('.cm-level .cm-ln').allTextContents(), ['Basics', 'Core', 'Advanced']);
        assert.equal(await page.locator('[data-testid="map-node"][data-shape="current"]').count(), 1, 'one current node');
        assert.equal(await page.locator(`[data-node-key="${CURRENT}"]`).getAttribute('data-shape'), 'current');
        assert.ok(await page.locator('[data-testid="map-node"][data-shape="done"]').count() >= 1, 'done nodes show');
        assert.ok(await page.locator('[data-testid="map-node"][data-type="test"]').count() >= 1, 'unit tests are their own nodes');
        assert.match(await page.locator('.cmap-legend').innerText(), /Not started[\s\S]*You are here[\s\S]*Done[\s\S]*Due for recall[\s\S]*Skipped/);
        await assertNoJargon(page, 'Map');
        await assertLayout(page, 'Map @1440');
        assert.ok((await primaryButtons(page)).length <= 1);
        await resize(page, { width: 390, height: 844 });
        await assertLayout(page, 'Map @390');
        await assertNoJargon(page, 'Map @390');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}

test('the Map / Outline switch: a phone starts on the outline; the choice is remembered after a reload', async () => {
  const phone = await openWith(app, 'dark', PATH, practiced(), { view: null, viewport: { width: 390, height: 844 } });
  try {
    await phone.page.getByTestId('course-outline').waitFor();
    assert.equal(await phone.page.getByTestId('path').getAttribute('data-view'), 'outline');
    assert.equal(await phone.page.getByTestId('course-map').count(), 0);
    assertNoErrors(phone.errors);
  } finally { await phone.close(); }
  const s = await openWith(app, 'light', PATH, practiced(), { view: null });
  const { page } = s;
  try {
    await page.getByTestId('course-map').waitFor();
    await page.getByTestId('view-outline').click();
    await page.getByTestId('course-outline').waitFor();
    assert.equal(await page.getByTestId('view-outline').getAttribute('aria-pressed'), 'true');
    assert.equal(await viewSaved(page), 'outline');
    await page.reload();
    await page.getByTestId('course-outline').waitFor();
    assert.equal(await page.getByTestId('course-map').count(), 0, 'still the outline after a reload');
    await page.getByTestId('view-map').click();
    await page.getByTestId('course-map').waitFor();
    await page.reload();
    await page.getByTestId('course-map').waitFor();
    assert.equal(await viewSaved(page), 'map');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('the topic drawer opens from a map node and from an outline row: the same drawer, with what it covers, state in words, sources, and no Done button', async () => {
  const s = await openWith(app, 'dark', PATH, practiced(), { view: null, viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await page.getByTestId('course-map').waitFor();
    await page.locator(`[data-node-key="${CURRENT}"]`).click();
    const drawer = page.getByTestId('topic-drawer');
    await drawer.waitFor();
    assert.equal(await drawer.getAttribute('data-node'), CURRENT);
    assert.equal(await drawer.getAttribute('role'), 'dialog');
    assert.equal(await page.getByTestId('drawer-state').innerText(), 'You are here');
    assert.doesNotMatch(await drawer.innerText(), /\bkc-[a-z0-9-]+/, 'never an idea id');
    assert.equal(await drawer.locator('.td-teaser').count(), 0, 'what it concludes is not said before it is read');
    assert.doesNotMatch(await drawer.innerText(), /What you learnt/);
    assert.equal(await drawer.getByText('Where this comes from').count() + await drawer.locator('.td-links').count(), 0, 'no sources section');
    assert.equal(await drawer.getByRole('button', { name: /^Done$|mark .*done/i }).count(), 0, 'done is checked, never ticked by hand');
    assert.equal(await drawer.getByTestId('drawer-open').innerText().then((t) => t.trim()), 'Continue lesson');
    await assertNoJargon(page, 'Topic drawer');
    await page.getByTestId('drawer-close').click();
    await drawer.waitFor({ state: 'detached' });
    await focusBack(page, CURRENT); // closing gives focus back to the node

    await page.getByTestId('view-outline').click();
    await page.getByTestId('course-outline').waitFor();
    const row = page.locator(`li.topic-node[data-topic="emb-cosine"]`);
    await row.locator('.row-meta').click();
    await drawer.waitFor();
    assert.equal(await drawer.getAttribute('data-node'), CURRENT, 'a click on the row opens the same drawer');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    await page.locator('[data-testid="row-details"][data-node-key="test:test-emb-u1-meaning"]').click();
    await drawer.waitFor();
    assert.equal(await drawer.locator('.type-tag').first().innerText(), 'Unit test');
    assert.match(await drawer.innerText(), /Still to do/i); // no lesson is done: the list of what is left is what it covers
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    await focusBack(page, 'test:test-emb-u1-meaning'); // focus returns to the outline row button
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('the drawer’s Open goes to the lesson; Ask Diya opens the tutor with this topic as context', async () => {
  const s = await openWith(app, 'light', PATH, practiced(), { view: null, viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await page.getByTestId('course-map').waitFor();
    await page.locator('[data-node-key="lesson:emb-features"]').click();
    await page.getByTestId('drawer-ask').click();
    const panel = page.locator('aside.tutor');
    await panel.waitFor();
    assert.equal(await page.getByTestId('topic-drawer').count(), 0, 'the drawer hands over to the tutor');
    assert.match(await panel.getByTestId('tutor-sees').innerText(), /Describing things with numbers/);
    assert.match(await panel.locator('.tutor-head h4').innerText(), /What is unclear\?/);
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    await page.locator('[data-node-key="lesson:emb-features"]').click();
    await page.getByTestId('drawer-open').click();
    await page.locator('.d-page[data-topic="emb-features"]').waitFor();
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('keyboard: arrows walk the nodes, Enter opens the drawer, Escape closes it and focus returns; Find current and zoom', async () => {
  const s = await openWith(app, 'dark', PATH, practiced(), { view: null, viewport: { width: 1280, height: 720 } });
  const { page } = s;
  try {
    await page.getByTestId('course-map').waitFor();
    await page.locator('[data-node-key="lesson:emb-keyword-search"], [data-testid="map-node"]').first().focus();
    const first = await focusedKey(page);
    await page.keyboard.press('ArrowDown');
    const second = await focusedKey(page);
    assert.notEqual(second, first, 'ArrowDown moves to the next node');
    await page.keyboard.press('ArrowUp');
    assert.equal(await focusedKey(page), first);
    await page.keyboard.press('Enter');
    await page.getByTestId('topic-drawer').waitFor();
    await page.keyboard.press('Escape');
    await page.getByTestId('topic-drawer').waitFor({ state: 'detached' });
    await focusBack(page, first); // focus is back on the node

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByTestId('find-current').click();
    await page.waitForFunction((k) => document.activeElement?.getAttribute('data-node-key') === k, CURRENT);
    await scrollSettled(page, `[data-node-key="${CURRENT}"]`); // it scrolls there smoothly; read its place once it stops
    const box = await page.locator(`[data-node-key="${CURRENT}"]`).boundingBox();
    assert.ok(box && box.y > 0 && box.y + box.height < 720, 'the current node is on screen');

    assert.equal(await page.getByTestId('zoom-level').innerText(), '100%');
    await page.getByTestId('zoom-out').click();
    assert.equal(await page.getByTestId('zoom-level').innerText(), '90%');
    await page.getByTestId('zoom-in').click();
    await page.getByTestId('zoom-in').click();
    assert.equal(await page.getByTestId('zoom-level').innerText(), '115%');
    await page.getByTestId('zoom-fit').click();
    assert.match(await page.getByTestId('zoom-level').innerText(), /^\d+%$/);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('a big course (System design) folds far-away units into summary nodes that open on click', async () => {
  const walked = walkedProgress({ course: 'system-design', learner: {}, until: (E) => Object.values(E.topics).some((t) => t.practicedDay != null) }).progress;
  // The walk never presses Start course: add the adopt event the preview would emit, so the course page shows.
  const e0 = walked.events[0];
  const course = readJson('courses/system-design/course.json');
  const sd = { ...walked, events: [{ ...e0, id: 'smoke-adopt-sd', type: 'adopt', course: 'system-design', depth: course.goal.depth, budget: course.budget, sittings: 1, route_version: course.committed_route?.version ?? 1, diffs: [], ts: e0.ts - 1, t: (e0.t ?? e0.ts) - 1, seq: 0 }, ...walked.events] };
  const s = await openWith(app, 'dark', '#/c/system-design', sd, { view: null, viewport: { width: 1440, height: 900 }, setup: asWritten() });
  const { page } = s;
  try {
    const path = page.getByTestId('path');
    await path.waitFor();
    await page.getByTestId('course-map').waitFor();
    const folded = page.locator('[data-testid="map-unit"][aria-expanded="false"]');
    const n = await folded.count();
    assert.ok(n >= 10, `far-away units fold (${n} folded)`);
    const id = await folded.first().getAttribute('data-unit');
    await folded.first().click();
    await page.locator(`[data-unit-block="${id}"] [data-testid="map-node"]`).first().waitFor();
    assert.equal(await folded.count(), n - 1);
    await assertNoJargon(page, 'System design map');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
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
