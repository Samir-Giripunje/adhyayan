import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson, THEMES } from './harness.js';
import { answer } from './answer.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const itemsOf = (t) => Object.fromEntries(readJson(`atlas/topics/${t}/items.json`).map((x) => [x.id, x]));
const stored = (page, pred) => page.waitForFunction((src) => { const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'); return p && new Function('evs', `return (${src})(evs)`)(p.events); }, pred.toString()).then(() => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events));
const check = (card) => card.locator(':scope > .q-actions').getByRole('button', { name: 'Check', exact: true });

async function studyLesson(page, topicId) {
  await page.goto(`${app.base}/index.html#/c/${EMB}/t/${topicId}`);
  await page.locator('.beat').first().waitFor();
  const beats = page.locator('.beat');
  for (let i = 0; i < await beats.count(); i++) {
    const beat = beats.nth(i);
    const checks = beat.locator('.q[data-qid]');
    for (let j = 0; j < await checks.count(); j++) {
      const q = checks.nth(j);
      if (await q.locator('.verdict').count()) continue;
      const opt = q.locator('.opt-btn');
      if (await opt.count()) await opt.first().click();
      else if (await q.locator('.num-in').count()) await q.locator('.num-in').fill('1');
      const btn = q.getByRole('button', { name: /^(Check|Lock in prediction)$/ });
      if (await btn.count() && await btn.isEnabled()) await btn.click();
    }
    const done = beat.getByTestId('beat-done');
    if (await done.count()) await done.click();
    await beat.locator('.beat-done').waitFor();
  }
  const items = itemsOf(topicId);
  const slots = page.locator('#exit-ticket .cp-q');
  for (let i = 0; i < await slots.count(); i++) {
    const card = slots.nth(i).locator('.item-card').first();
    const item = items[await card.getAttribute('data-item')];
    await answer(page, card, item);
    await check(card).click();
  }
  await page.locator('#exit-ticket .cp-foot.ok').waitFor();
}

for (const theme of THEMES) {
  describe(`day plan and Abhyas · ${theme}`, () => {
    test('Today: one plan for the day’s budget, a why on every line, the pace line and hands-on time; a budget chip rebuilds it within D_day', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        const items = s.page.locator('.plan-list .plan-item');
        await items.first().waitFor();
        assert.ok(await items.count() >= 3);
        for (let i = 0; i < await items.count(); i++) assert.match(await items.nth(i).locator('.pi-why').innerText(), /^WHY\s+\S/i);
        assert.match(await s.page.getByTestId('pace').innerText(), /topics a study day.*(time|tests|reviews|ceiling|guard) binds?\).*kept from new topics for hands-on/s);
        assert.match(await s.page.getByTestId('pace-source').innerText(), /model estimate: the sim gate's forecast, median of 101 runs/);
        assert.match(await s.page.locator('.plan-total').innerText(), /of 60 min planned/);
        await s.page.locator('.budget-chips .chip', { hasText: /^30$/ }).click();
        await s.page.locator('.plan-total', { hasText: 'of 30 min planned' }).waitFor();
        const total = Number((await s.page.locator('.plan-total b').innerText()).trim());
        assert.ok(total <= 30, `plan total ${total} ≤ 30`);
        assert.match(await s.page.locator('.plan-item.k-learn .pi-why').first().innerText(), /first topic|next must topic/);
        const events = (await stored(s.page, (evs) => evs.some((e) => e.type === 'budget.change') && evs.filter((e) => e.type === 'plan.day').length >= 2)).map((e) => e.type);
        assert.ok(events.includes('budget.change') && events.filter((t) => t === 'plan.day').length >= 2, 'budget.change rebuilds the plan');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Lesson → beats encountered → exit ticket → a Session Set from Abhyas makes 1.1 Practiced; Today marks the lesson done', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await studyLesson(s.page, 'emb-keyword-gap');
        await s.page.goto(`${app.base}/index.html#/practice`);
        await s.page.getByTestId('start-set').click();
        await s.page.getByTestId('set-runner').waitFor();
        const items = itemsOf('emb-keyword-gap');
        const cards = s.page.locator('.set-row .item-card');
        assert.ok(await cards.count() >= 3);
        for (let i = 0; i < await cards.count(); i++) {
          const card = cards.nth(i);
          const item = items[await card.getAttribute('data-item')];
          await answer(s.page, card, item);
          await check(card).click();
          await card.locator('.verdict').waitFor();
        }
        const cel = s.page.locator('.big-celebrate');
        if (await cel.count()) { assert.match(await cel.innerText(), /Practiced/i); await cel.locator('.btn.primary').click(); }
        await s.page.getByTestId('submit-set').click();
        await s.page.locator('.set-foot .ok-text').waitFor();
        await s.page.goto(`${app.base}/index.html#/`);
        await s.page.locator('.plan-item.k-learn.done').first().waitFor();
        assert.match(await s.page.locator('.ev-strip li').first().innerText(), /Practiced/);
        const evs = await stored(s.page, (e) => e.some((x) => x.type === 'set.submitted'));
        const types = new Set(evs.map((e) => e.type));
        for (const t of ['lesson.beat', 'study.encounter', 'graded', 'set.frozen', 'set.submitted', 'plan.day']) assert.ok(types.has(t), t);
        assert.ok(evs.some((e) => e.type === 'graded' && e.ctx === 'exit' && e.slot === 1));
        if (theme === 'light') assert.match(await s.page.locator('.receipts').innerText(), /Practiced: Why keyword search misses meaning/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Abhyas: ladder pips, scope chips, Forge serves unseen stock or says "queued", and "Log what I studied" records a claim', async () => {
      const { progress } = walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
      const s = await openWith(app, theme, '#/practice', progress);
      try {
        await s.page.getByTestId('abhyas').waitFor();
        assert.ok(await s.page.locator('.ladder-table tbody tr').count() >= 2);
        await s.page.locator('.rung-pips').first().waitFor();
        for (const l of ['Session', 'Today', 'Unit', 'Pick']) await s.page.getByRole('tab', { name: l }).click();
        await s.page.getByTestId('forge-open').click();
        await s.page.getByTestId('forge-go').click();
        assert.match(await s.page.getByTestId('forge-result').innerText(), /unseen items from stock|served from stock|No unseen items at this level; queued/);
        await s.page.getByRole('button', { name: 'close' }).click();
        await s.page.getByRole('button', { name: 'Log what I studied' }).click();
        await s.page.locator('[data-testid="log-studied"] textarea').fill('watched a lecture on HNSW graphs and efSearch');
        await s.page.getByTestId('log-match').click();
        await s.page.getByTestId('log-confirm').click();
        const claim = (await stored(s.page, (e) => e.some((x) => x.type === 'study.claim'))).find((e) => e.type === 'study.claim');
        assert.ok(claim.topics.includes('emb-hnsw'));
        assert.equal(claim.source, 'external');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('A long absence defers reviews: "Review n more" re-plans reviews; welcome-back allows one test offer', async () => {
      const { progress } = walkedProgress({ until: (E) => E.topics['emb-search']?.practicedDay != null, offset: 13 });
      const s = await openWith(app, theme, '#/', progress);
      try {
        await s.page.locator('.plan-list .plan-item').first().waitFor();
        assert.match(await s.page.locator('.plan-notes').innerText(), /Welcome back/);
        assert.ok(await s.page.locator('.plan-item.k-paper').count() <= 1, 'one test offer');
        const more = s.page.getByTestId('review-more');
        if (await more.count()) {
          const before = Number((await s.page.locator('.plan-item.k-review .pi-min').innerText()).replace(/[^\d.]/g, ''));
          await more.click();
          await s.page.waitForFunction((b) => Number(document.querySelector('.plan-item.k-review .pi-min')?.innerText.replace(/[^\d.]/g, '')) > b, before);
        }
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
