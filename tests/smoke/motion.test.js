// The kit pass: motion and the new components. Page changes use the View Transitions API (app/motion.js), lists
// rise in once, answers settle with a tick, Diya reacts, overlays and popovers animate, loading shows a skeleton —
// and all of it stops under reduced motion and in plain mode, and never runs inside a test or check run.
// Also the keyboard paths of the new kit parts: Menu, Switch, RadioCards, Popover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const practiced = () => walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null }).progress;

// Count view transitions and note which pseudo-elements animate once each one is ready.
const spyTransitions = (ctx) => ctx.addInitScript(() => {
  window.__vt = { calls: 0, pseudo: [] };
  const orig = Document.prototype.startViewTransition;
  if (!orig) return;
  Document.prototype.startViewTransition = function (cb) {
    window.__vt.calls++;
    const t = orig.call(this, cb);
    t.finished.catch(() => {}).finally(() => { window.__vt.done = (window.__vt.done || 0) + 1; });
    t.ready.then(() => { window.__vt.pseudo.push(...document.getAnimations().map((a) => a.effect?.pseudoElement).filter((p) => p && p.startsWith('::view-transition'))); }).catch(() => {});
    return t;
  };
});
const vt = (page) => page.evaluate(() => window.__vt);
const anims = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].reduce((n, el) => n + el.getAnimations({ subtree: true }).length, 0), sel);

test('page change: Home → a course card cross-fades into the preview and its title morphs; reduced motion switches at once', async () => {
  const s = await openScreen(app, 'light', '#/', { setup: spyTransitions });
  const { page } = s;
  try {
    assert.equal(await page.evaluate(() => typeof document.startViewTransition), 'function', 'this Chromium has the API');
    const card = page.getByTestId('explore-card').first();
    const id = await card.getAttribute('data-course');
    await card.getByTestId('explore-open').click();
    await page.locator(`[data-testid="preview"][data-course="${id}"]`).waitFor();
    await page.waitForFunction(() => window.__vt.pseudo.length > 0);
    const v = await vt(page);
    assert.equal(v.calls, 1, 'one view transition for one route change');
    assert.ok(v.pseudo.includes('::view-transition-new(root)'), 'the page cross-fades');
    assert.ok(v.pseudo.some((p) => p.includes('(vt-hero)')), `the course title morphs (${v.pseudo.join(', ')})`);
    await page.waitForFunction(() => window.__vt.done === window.__vt.calls); // the transition has finished
    assert.equal(await page.evaluate(() => document.querySelectorAll('[style*="view-transition-name"]').length), 0, 'names are cleared after the change');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { location.hash = '#/'; });
    await page.getByTestId('home-first').waitFor();
    assert.equal((await vt(page)).calls, 1, 'no transition under reduced motion');
    assert.equal(await anims(page, '.explore-card'), 0, 'no list motion under reduced motion');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('never inside a run: going into recall or a practice set switches at once; plain mode has no page motion', async () => {
  const s = await openWith(app, 'light', `#/c/${EMB}`, practiced(), {});
  const { page } = s;
  try {
    await spyTransitions(page.context());
    await page.reload();
    await page.getByTestId('path').waitFor();
    await page.evaluate(() => { location.hash = '#/review'; });
    await page.getByTestId('path').waitFor({ state: 'detached' }); // the route has changed (a transition would have started by now)
    assert.equal((await vt(page)).calls, 0, 'into recall (a run): no transition');
    await page.evaluate(() => { location.hash = '#/you/progress'; });
    await page.getByTestId('you').waitFor();
    assert.equal((await vt(page)).calls, 0, 'out of a run: no transition either');
    await page.evaluate(() => { location.hash = '#/you/settings'; });
    await page.getByTestId('settings').waitFor();
    assert.equal((await vt(page)).calls, 1, 'between two ordinary pages: one transition');
    await page.getByTestId('plain-switch').getByRole('switch', { name: 'Plain mode' }).check();
    await page.waitForFunction(() => document.body.classList.contains('plain-mode'));
    await page.evaluate(() => { location.hash = '#/you/courses'; });
    await page.getByTestId('you-courses').waitFor();
    assert.equal((await vt(page)).calls, 1, 'plain mode: no transition');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('lists rise in once: catalogue cards, outline rows and map nodes animate on first render, then never replay', async () => {
  const s = await openScreen(app, 'light', '#/');
  const { page } = s;
  try {
    await page.getByTestId('explore-card').first().waitFor();
    assert.ok(await anims(page, '.explore-grid.enter-on .enter-item') > 0, 'catalogue cards rise in');
    const delays = await page.locator('.explore-grid .enter-item').evaluateAll((els) => els.map((e) => getComputedStyle(e).animationDelay));
    assert.ok(delays.every((d) => parseFloat(d) <= 0.24 + 1e-6), `a short stagger, capped (${delays.join(' ')})`);
    await page.locator('.explore-grid.enter-on').waitFor({ state: 'detached', timeout: 900 }).catch(() => {}); // it goes after 700 ms; the old fixed wait was 900
    assert.equal(await page.locator('.explore-grid.enter-on').count(), 0, 'the enter class is gone, so re-renders do not replay it');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
  for (const view of ['outline', 'map']) {
    const p = await openWith(app, 'light', `#/c/${EMB}`, practiced(), { view, viewport: { width: 1440, height: 900 } });
    try {
      await p.page.getByTestId(view === 'map' ? 'course-map' : 'course-outline').waitFor();
      assert.ok(await anims(p.page, '.enter-on .enter-item') > 0, `${view}: items rise in`);
      await p.page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await anims(p.page, '.enter-item'), 0, `${view}: nothing moves under reduced motion`);
      assertNoErrors(p.errors);
    } finally { await p.close(); }
  }
});

// The lesson quick check's question and which option is right, from the lesson file itself.
async function checkOf(topic) {
  const { lessonLayout } = await import('../../app/core/lesson.js');
  const L = lessonLayout(readJson(`atlas/topics/${topic}/topic.json`));
  const q = (L.check.block || L.check).question;
  return { q, right: q.options.findIndex((o) => o.correct) };
}
async function freshCheck(page) {
  const q = page.locator('.ls.check .q').first();
  await q.waitFor();
  const again = q.getByRole('button', { name: /^(Re-attempt|Try again)$/ });
  if (await again.count()) await again.click();
  return q;
}

test('feedback: a right answer settles with a tick and Diya is pleased; a miss nudges once; segments fill; the toast springs', async () => {
  const s = await openWith(app, 'light', `#/c/${EMB}/t/emb-model`, practiced(), {});
  const { page } = s;
  try {
    const { right } = await checkOf('emb-model');
    let q = await freshCheck(page);
    await q.locator('.opt-btn').nth(right).click();
    await q.getByRole('button', { name: 'Check', exact: true }).click();
    await page.locator('.ls.check .q.is-right.is-fresh').waitFor();
    assert.ok(await anims(page, '.ls.check .q.is-fresh .opt.right .opt-mark') > 0, 'the right option settles with a tick');
    assert.equal(await page.locator('.ls.check .opt.right .tick-draw').count(), 1);
    await page.locator('.sb-ask svg.diya[data-state="pleased"]').waitFor({ timeout: 2000 });
    await page.locator('.sb-ask svg.diya[data-state="idle"]').waitFor({ timeout: 5000 });

    const miss = await checkOf('emb-keyword-gap');
    await page.evaluate((h) => { location.hash = h; }, `#/c/${EMB}/t/emb-keyword-gap`);
    await page.locator('[data-testid="lesson"][data-topic="emb-keyword-gap"]').waitFor();
    q = await freshCheck(page);
    await q.locator('.opt-btn').nth(miss.right === 0 ? 1 : 0).click();
    await q.getByRole('button', { name: 'Check', exact: true }).click();
    await page.locator('.ls.check .q.is-wrong.is-fresh').waitFor();
    const nudge = await page.locator('.ls.check .q.is-fresh .verdict.bad').evaluate((el) => el.getAnimations().map((a) => a.animationName));
    assert.deepEqual(nudge, ['nudge'], '“Not yet” is one soft nudge, never a shake loop');
    assert.equal(await page.locator('.ls.check .verdict.bad').evaluate((el) => getComputedStyle(el).animationIterationCount), '1');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
  const g = await openScreen(app, 'light', '?dev=1#/dev/kit');
  try {
    await g.page.getByTestId('style-guide').waitFor();
    await g.page.locator('#sg-motion').getByRole('button', { name: 'Next step' }).click();
    assert.ok(await anims(g.page, '#sg-motion .progress-segs') > 0, 'a progress segment fills smoothly');
    await g.page.getByRole('button', { name: 'Show a toast' }).click();
    const t = await g.page.locator('.toasts .toast').last().evaluate((el) => ({ n: el.getAnimations().length, name: getComputedStyle(el).animationName, ease: getComputedStyle(el).animationTimingFunction }));
    assert.ok(t.n === 1 && t.name === 'toast-in' && /^linear\(/.test(t.ease), `the toast springs in (${JSON.stringify(t)})`);
    assertNoErrors(g.errors);
  } finally { await g.close(); }
});

test('Menu: Course tools opens from the keyboard, arrows move, Escape closes and returns focus', async () => {
  const s = await openWith(app, 'light', `#/c/${EMB}`, practiced(), {});
  const { page } = s;
  try {
    const btn = page.getByTestId('course-tools');
    await btn.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menu', { name: 'Course tools' }).waitFor();
    assert.equal(await btn.getAttribute('aria-expanded'), 'true');
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitem');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim().startsWith('Practice anything')), true, 'focus on the first item');
    await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement?.textContent), /^Problem list/);
    await page.keyboard.press('End');
    assert.match(await page.evaluate(() => document.activeElement?.textContent), /^Change this course/);
    await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement?.textContent), /^Practice anything/, 'wraps around');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('menu').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), 'course-tools', 'focus back on the button');
    await btn.click();
    await page.getByRole('menu').waitFor();
    assert.ok(await anims(page, '.menu-pop') > 0, 'the menu enters with motion');
    await page.mouse.click(5, 300);
    assert.equal(await page.getByRole('menu').count(), 0, 'a click outside closes it');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('Switch and RadioCards: Space toggles a switch; arrows pick a provider; both read their state', async () => {
  const s = await openWith(app, 'light', '#/you/settings', practiced(), {});
  const { page } = s;
  try {
    const sw = page.getByTestId('handson-switch').first().getByRole('switch');
    assert.equal(await sw.isChecked(), true);
    await sw.focus();
    await page.keyboard.press('Space');
    assert.equal(await sw.isChecked(), false);
    assert.equal(await sw.getAttribute('aria-checked'), 'false');
    await page.keyboard.press('Space');
    assert.equal(await sw.isChecked(), true);
    const group = page.getByRole('radiogroup', { name: 'Tutor provider' });
    const checked = group.locator('[aria-checked="true"]');
    const first = await checked.getAttribute('data-testid');
    await checked.focus();
    await page.keyboard.press('ArrowRight');
    const now = await group.locator('[aria-checked="true"]').getAttribute('data-testid');
    assert.notEqual(now, first, 'the arrow key picked the next provider');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-checked')), 'true', 'focus moved with the choice');
    assert.equal(await group.locator('[tabindex="0"]').count(), 1, 'one tab stop in the group');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('Popover: selecting lesson text shows the toolbar; Escape closes it', async () => {
  const s = await openWith(app, 'light', `#/c/${EMB}/t/emb-cosine`, practiced(), {});
  const { page } = s;
  try {
    const p = page.locator('.lesson-col .ls.answer p').first();
    await p.waitFor();
    await p.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
    await p.dispatchEvent('mouseup');
    const bar = page.getByRole('toolbar', { name: 'Selected text' });
    await bar.waitFor();
    assert.ok(await anims(page, '.sel-toolbar') > 0, 'it pops in');
    await bar.getByRole('button', { name: /Ask tutor/ }).waitFor();
    await page.keyboard.press('Escape');
    await bar.waitFor({ state: 'detached', timeout: 1000 }).catch(() => {});
    assert.equal(await bar.count(), 0);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('style guide: the new components are there; skeletons shimmer, and stop under reduced motion', async () => {
  const s = await openScreen(app, 'dark', '?dev=1#/dev/kit');
  const { page } = s;
  try {
    await page.getByTestId('style-guide').waitFor();
    for (const id of ['switch', 'menu', 'empty']) await page.locator(`#sg-${id}`).waitFor();
    assert.ok(await page.getByRole('switch').count() >= 2);
    assert.ok(await page.locator('#sg-empty [role="status"][aria-busy="true"]').count() >= 1, 'skeletons say they are loading');
    assert.ok(await anims(page, '#sg-empty .skel') > 0, 'skeletons shimmer');
    await page.getByRole('button', { name: 'Show a definition' }).click();
    await page.getByRole('dialog', { name: 'Embedding' }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog', { name: 'Embedding' }).count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Show a definition', 'focus returns to what opened it');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await anims(page, '#sg-empty .skel'), 0);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('overlays: the topic drawer enters and leaves with motion and its backdrop fades; none under reduced motion', async () => {
  const s = await openWith(app, 'light', `#/c/${EMB}`, practiced(), { viewport: { width: 1280, height: 900 } });
  const { page } = s;
  try {
    await page.getByTestId('row-details').first().click();
    await page.getByTestId('topic-drawer').waitFor();
    assert.ok(await anims(page, '.ov-drawer') > 0, 'the drawer slides in');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByTestId('drawer-wrap').getAttribute('data-state'), 'closing', 'the exit plays before it goes');
    await page.getByTestId('drawer-wrap').waitFor({ state: 'detached' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('row-details').first().click();
    await page.getByTestId('topic-drawer').waitFor();
    assert.equal(await anims(page, '.ov'), 0, 'no motion under reduced motion');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
