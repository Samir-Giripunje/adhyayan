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

// The parts themselves, on a page of their own: draw(kit, html) runs in the page.
const mount = (page, draw) => page.evaluate(async (fn) => {
  const lib = await import('./app/lib.js');
  const kit = await import('./app/views/kit.js');
  const root = document.getElementById('app');
  lib.render(null, root);
  lib.render((0, eval)(`(${fn})`)(kit, lib), root);
}, String(draw));

test('the toast springs', async () => {
  const g = await openScreen(app, 'light', '#/');
  try {
    await mount(g.page, ({ Toast }, { html }) => html`<div class="toasts"><${Toast} tone="xp" title="+20 XP">Practice done</${Toast}></div>`);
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
    const p = page.locator('.d-read [data-block-id] p').first();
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

test('skeletons shimmer and stop under reduced motion; a definition closes with Escape and gives the focus back', async () => {
  const s = await openScreen(app, 'dark', '#/');
  const { page } = s;
  try {
    await mount(page, ({ Loading, SkeletonText, Popover }, { html, useState }) => {
      const One = () => {
        const [at, set] = useState(null);
        return html`<div><${Loading}><${SkeletonText} lines=${3} /></${Loading}>
          <button type="button" onClick=${(e) => set(e.currentTarget)}>Show a definition</button>
          ${at && html`<${Popover} anchor=${at} returnTo=${at} label="Embedding" onClose=${() => set(null)}><p>A list of numbers.</p></${Popover}>`}</div>`;
      };
      return html`<${One} />`;
    });
    await page.locator('.skel').first().waitFor();
    assert.ok(await page.locator('[role="status"][aria-busy="true"]').count() >= 1, 'skeletons say they are loading');
    assert.ok(await anims(page, '.skel') > 0, 'skeletons shimmer');
    await page.getByRole('button', { name: 'Show a definition' }).click();
    await page.getByRole('dialog', { name: 'Embedding' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Embedding' }).waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Show a definition', 'focus returns to what opened it');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await anims(page, '.skel'), 0);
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
