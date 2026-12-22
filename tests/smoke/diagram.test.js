import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, assertLayout, resize, THEMES } from './harness.js';

const app = useApp();
const DNS = '#/sample/system-design/sd-dns';
const TLS = '#/sample/system-design/sd-https-tls';

async function toDiagram(page) {
  const card = page.locator('#ls-how [data-testid="diagram"]');
  await card.waitFor();
  await card.scrollIntoViewIfNeeded();
  return card;
}
const fits = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="diagram"]')].map((c) => {
  const stage = c.querySelector('.dg-stage').getBoundingClientRect(), svg = c.querySelector('svg.dg-svg')?.getBoundingClientRect(), card = c.getBoundingClientRect();
  return { svg: svg ? svg.right <= stage.right + 1 && svg.left >= stage.left - 1 : true, card: card.right <= innerWidth + 1, scroll: c.querySelector('.dg-stage').scrollWidth <= c.querySelector('.dg-stage').clientWidth + 1 };
}));

for (const theme of THEMES) {
  describe(`lesson diagrams · ${theme}`, () => {
    test('a diagram lesson renders the card with its text version, and nothing overflows at 1440 or 390 px', async () => {
      const s = await openScreen(app, theme, DNS);
      try {
        const card = await toDiagram(s.page);
        assert.equal(await card.getAttribute('data-kind'), 'sequence');
        assert.match(await card.locator('.dg-title').innerText(), /One lookup of wikipedia\.org/);
        assert.match(await card.locator('svg.dg-svg').getAttribute('aria-label'), /resolver/);
        assert.equal(await s.page.locator('#ls-how pre').count(), 0, 'no text diagram in a code box');
        await card.locator('.dg-text summary').click();
        assert.ok((await card.locator('.dg-text li').count()) >= 8, 'the generated step list');
        for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
          await resize(s.page, vp);
          await assertLayout(s.page, `diagram lesson @${vp.width}`);
          await assertNoJargon(s.page, `diagram lesson @${vp.width}`);
          for (const f of await fits(s.page)) assert.deepEqual(f, { svg: true, card: true, scroll: true }, `@${vp.width}: the diagram fits its card, no sideways scroll`);
        }
        assert.equal(await card.locator('svg.dg-svg').evaluate((e) => e.classList.contains('dg-compact')), true, 'compact type on a phone');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}

describe('lesson diagrams · interaction', () => {
  const theme = THEMES[THEMES.length - 1];
  test('Play steps works from the keyboard: Enter starts, arrows step, Escape shows all', async () => {
    const s = await openScreen(app, theme, DNS);
    try {
      const card = await toDiagram(s.page);
      await card.getByTestId('dg-play').focus();
      await s.page.keyboard.press('Enter');
      const bar = card.getByTestId('dg-playbar');
      await bar.waitFor();
      assert.match(await bar.innerText(), /step 1 of 9/i);
      assert.equal(await card.locator('.dg-item.is-lit[data-key="m:0"]').count(), 1, 'the first message is lit');
      await card.locator('.dg-stage').focus();
      await s.page.keyboard.press('ArrowRight');
      await s.page.keyboard.press('ArrowRight');
      assert.match(await bar.innerText(), /step 3 of 9/i);
      assert.equal(await card.locator('.dg-item.is-lit[data-key="m:2"]').count(), 1);
      assert.equal(await s.page.locator('#ls-how li.is-step-lit').innerText().then((t) => /root server/.test(t)), true, 'its lesson-text step lights too');
      await card.getByTestId('dg-next').click();
      assert.match(await bar.innerText(), /step 4 of 9/i);
      await s.page.keyboard.press('Escape');
      await bar.waitFor({ state: 'detached' });
      assert.equal(await card.locator('svg.dg-dim').count(), 0, 'all shown again');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('hovering or focusing a numbered step in the text lights the matching diagram elements, and back', async () => {
    const s = await openScreen(app, theme, TLS);
    try {
      const card = await toDiagram(s.page);
      const li = s.page.locator('#ls-how li[data-step="2"]');
      await li.hover();
      await s.page.waitForFunction(() => document.querySelector('#ls-how svg.dg-dim'));
      assert.deepEqual(await card.locator('.dg-item.is-lit').evaluateAll((els) => els.map((e) => e.dataset.key)), ['m:1']);
      await s.page.mouse.move(0, 0);
      await s.page.waitForFunction(() => !document.querySelector('#ls-how svg.dg-dim'));
      await s.page.locator('#ls-how li[data-step="3"]').focus();
      assert.deepEqual(await card.locator('.dg-item.is-lit').evaluateAll((els) => els.map((e) => e.dataset.key)), ['m:2', 'm:3']);
      await s.page.evaluate(() => document.activeElement.blur());
      await card.locator('.dg-item[data-key="m:0"]').hover();
      assert.equal(await s.page.locator('#ls-how li[data-step="1"]').evaluate((e) => e.classList.contains('is-step-lit')), true, 'pointing at the diagram lights the text step');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('zoom opens a full-screen view and closes back to the button', async () => {
    const s = await openScreen(app, theme, DNS, { viewport: { width: 390, height: 844 } });
    try {
      const card = await toDiagram(s.page);
      await card.getByTestId('dg-zoom').click();
      const body = s.page.getByTestId('dg-zoom-body');
      await body.waitFor();
      assert.equal(await s.page.locator('.dg-zoom svg.dg-svg').count(), 1);
      await s.page.keyboard.press('Escape');
      await body.waitFor({ state: 'detached' });
      assert.equal(await s.page.evaluate(() => document.activeElement?.dataset.testid), 'dg-zoom', 'focus goes back to the zoom button');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('reduced motion: the enter animation and highlight transitions are off', async () => {
    const s = await openScreen(app, theme, DNS);
    try {
      const card = await toDiagram(s.page);
      await s.page.waitForFunction(() => document.querySelector('#ls-how .dg-card.dg-in'));
      assert.equal(await card.locator('.dg-item').first().evaluate((e) => getComputedStyle(e).animationName), 'dg-in', 'with motion allowed the parts rise in');
      await s.page.emulateMedia({ reducedMotion: 'reduce' });
      await card.getByTestId('dg-play').click();
      const r = await card.evaluate((c) => {
        const cs = getComputedStyle(c.querySelector('.dg-item'));
        return { anim: cs.animationName, trans: cs.transitionDuration, running: c.getAnimations({ subtree: true }).length };
      });
      assert.deepEqual(r, { anim: 'none', trans: '0s', running: 0 });
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test('the style guide shows every diagram kind', async () => {
    const s = await openScreen(app, theme, '?dev=1#/dev/kit');
    try {
      await s.page.locator('#sg-diagram').scrollIntoViewIfNeeded();
      assert.deepEqual(await s.page.locator('#sg-diagram [data-testid="sg-diagram"]').evaluateAll((els) => els.map((e) => e.dataset.kind)), ['flow', 'architecture', 'sequence', 'chart', 'memory', 'image']);
      assert.equal(await s.page.locator('#sg-diagram [data-testid="compare-visual"]').count(), 1);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
});

test('the names of a sequence are never under the step bar, and stay in the window while the messages are read', async () => {
  const s = await openScreen(app, THEMES[0], DNS);
  try {
    await resize(s.page, { width: 1440, height: 500 });
    const card = await toDiagram(s.page);
    await card.getByTestId('dg-play').click();
    await card.getByTestId('dg-playbar').waitFor();
    // the parts come in one after another: judged once they have
    await card.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    const top = await card.evaluate((e) => e.getBoundingClientRect().top + scrollY);
    const look = () => card.evaluate((e) => {
      const bar = e.querySelector('.dg-play').getBoundingClientRect();
      const names = [...e.querySelectorAll('.dg-heads .dg-label')].map((n) => n.getBoundingClientRect());
      return { names: names.length, under: names.filter((r) => r.bottom > bar.top && r.top < bar.bottom).length, top: names[0].top, pale: [...e.querySelectorAll('svg.dg-svg .dg-part')].filter((p) => getComputedStyle(p).opacity !== '1').length };
    });
    // as the picture comes into view from below, and then far enough down that its first names have scrolled past
    for (const off of [420, 360, 300, 200, 100, -150]) {
      await s.page.evaluate((y) => scrollTo(0, y), top - off);
      await s.page.waitForTimeout(400);
      const now = await look();
      assert.ok(now.names >= 2, 'every party is named');
      assert.equal(now.under, 0, `card top at ${off}: no name under the bar`);
      if (off < 0) assert.ok(now.top >= 58 && now.top < 130, `the names stay under the top bar (${now.top})`);
      assert.equal(now.pale, 0, 'who takes part is readable whoever is speaking');
    }
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('a picture with steps of any kind never has the step bar over its first lines, at any step, on either laptop width', async () => {
  const s = await openScreen(app, THEMES[0], '?dev=1#/dev/kit');
  try {
    const cards = s.page.locator('#sg-diagram .dg-card');
    await cards.first().waitFor();
    const kinds = new Set();
    for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1280, height: 480 }]) {
      await resize(s.page, vp);
      for (let c = 0; c < await cards.count(); c++) {
        const card = cards.nth(c);
        if (!(await card.getByTestId('dg-play').count())) continue;
        await card.getByTestId('dg-play').click();
        await card.getByTestId('dg-playbar').waitFor();
        kinds.add(await card.getAttribute('data-kind'));
        for (let step = 0; step < 4; step++) {
          const top = await card.evaluate((e) => e.getBoundingClientRect().top + scrollY);
          for (const off of [vp.height - 200, vp.height - 340, vp.height / 2, 90]) {
            await s.page.evaluate((y) => scrollTo(0, y), top - off);
            await s.page.waitForTimeout(80);
            const over = await card.evaluate((e) => { const b = e.querySelector('.dg-play').getBoundingClientRect(), st = e.querySelector('.dg-stage').getBoundingClientRect(); return st.top < 58 ? 0 : Math.min(b.bottom, st.top + 112, st.bottom) - Math.max(b.top, st.top); });
            assert.ok(over <= 0.5, `${await card.getAttribute('data-kind')} step ${step + 1} at ${vp.width}×${vp.height}, ${off}: the bar lies ${over}px over the top of the picture`);
          }
          const next = card.getByTestId('dg-next');
          if (!(await next.isEnabled())) break;
          await next.click();
        }
        await card.locator('[data-testid="dg-playbar"] button').last().click();
      }
    }
    assert.ok(kinds.has('memory') && kinds.has('sequence'), [...kinds].join());
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
