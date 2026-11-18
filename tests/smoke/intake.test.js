import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson, THEMES } from './harness.js';
import { answer } from './answer.js';

const app = useApp();
const events = async (page, pred = '() => true') => { await page.waitForFunction((src) => { const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'); return p && new Function('evs', `return (${src})(evs)`)(p.events); }, pred); return page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events); };
const SKETCHES = ['embeddings-semantic-search', 'ml', 'dsa', 'system-design'];
const probeItems = { ...Object.fromEntries(readJson('atlas/topics/emb-pooling/placement.json').map((x) => [x.id, x])), ...Object.fromEntries(readJson('atlas/topics/emb-model/items.json').map((x) => [x.id, x])) };

for (const theme of THEMES) {
  describe(`intake, fork, sketch and placement · ${theme}`, () => {
    test('“ML” parses chips, shows 4 fork cards, and its sketch carries the gate forecast naming its constraint', async () => {
      const s = await openScreen(app, theme, '#/new');
      try {
        await s.page.getByTestId('goal-box').fill('ML for a job, 2 hours a day');
        await s.page.getByTestId('intake-match').waitFor();
        assert.match(await s.page.getByTestId('intake-match').innerText(), /Machine Learning/);
        assert.match(await s.page.locator('.parsed-line').innerText(), /target ← “for a job”.*daily ← “2 hours a day”/s);
        assert.equal(await s.page.getByTestId('chip-budget').locator('.seg-btn.on').innerText(), '120 min');
        await s.page.getByTestId('intake-go').click();
        await s.page.getByTestId('fork-cards').waitFor();
        assert.equal(await s.page.locator('.fork-card').count(), 4);
        assert.match(await s.page.locator('.fork-card').first().innerText(), /Applied ML engineer[\s\S]*default/);
        await s.page.getByTestId('fork-choose').click();
        await s.page.getByTestId('sketch-forecast').waitFor();
        assert.match(await s.page.getByTestId('sketch-forecast-label').innerText(), /model estimate.*101 seeded runs/s);
        assert.match(await s.page.getByTestId('sketch-binding').innerText(), /(time|tests|reviews) binds?/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('all four sketches load with a forecast naming its constraint; a depth edit is a diff; a new goal shows the architect command', async () => {
      const s = await openScreen(app, theme, '#/new');
      try {
        for (const id of SKETCHES) {
          await s.page.goto(`${app.base}/index.html#/sketch/${id}`);
          await s.page.locator(`[data-sketch="${id}"]`).getByTestId('sketch-forecast').waitFor();
          assert.match(await s.page.getByTestId('sketch-binding').innerText(), /(time|tests|reviews|ceiling|guard).*bind/, id);
          assert.match(await s.page.getByTestId('sketch-forecast-label').innerText(), /model estimate/, id);
          assert.ok(await s.page.locator('.outcomes li').count() >= 3, `${id} outcomes`);
        }
        const before = Number(await s.page.getByTestId('route-count').innerText());
        await s.page.getByTestId('sketch-depth').getByRole('button', { name: 'Survey' }).click();
        await s.page.getByTestId('learner-diff').waitFor();
        assert.ok(Number(await s.page.getByTestId('route-count').innerText()) < before, 'Survey drops recommended topics');
        assert.match(await s.page.getByTestId('sketch-forecast-label').innerText(), /estimate \(§14 arithmetic\)/);
        await s.page.goto(`${app.base}/index.html#/new`);
        await s.page.getByTestId('goal-box').fill('Rust async programming');
        await s.page.getByTestId('intake-go').click();
        await s.page.getByTestId('new-goal').waitFor();
        assert.match(await s.page.getByTestId('architect-cmd').innerText(), /^node tools\/adhy\.mjs architect --goal "Rust async programming" --id rust-async-programming --level some --target curious --depth working --daily 60 --days mon,tue,thu,sat$/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('System design: the critic’s structural findings are diffs to accept or reject; adopt; placement serves the stocked probe pool', async () => {
      const s = await openScreen(app, theme, '#/c/system-design');
      try {
        await s.page.goto(`${app.base}/index.html#/sketch/system-design`);
        await s.page.getByTestId('critic-diffs').waitFor();
        const diffs = s.page.locator('.critic-card .diff-card');
        assert.equal(await diffs.count(), 4);
        assert.match(await s.page.getByTestId('critic-diffs').innerText(), /5 KC wording fixes[\s\S]*2 findings need an architect re-run/);
        await diffs.nth(0).getByTestId('diff-accept').click();
        await diffs.nth(1).getByTestId('diff-reject').click();
        await diffs.nth(0).locator('.chip.on', { hasText: 'accepted' }).waitFor();
        await s.page.getByTestId('adopt').click();
        await s.page.getByTestId('go-placement').waitFor();
        const evs = await events(s.page, '(evs) => evs.some((e) => e.type === "adopt")');
        assert.deepEqual(evs.filter((e) => e.type === 'plan.diff').map((e) => e.status), ['accepted', 'rejected']);
        const adopt = evs.find((e) => e.type === 'adopt');
        assert.equal(adopt.course, 'system-design');
        assert.deepEqual(adopt.diffs, ['system-design-critic-f1']);
        await s.page.getByTestId('go-placement').click();
        await s.page.getByTestId('placement').waitFor();
        const probeItem = await s.page.locator('.placement-page .item-card').getAttribute('data-item');
        assert.match(probeItem, /^sd-[a-z0-9-]+\/placement-\d+$/, 'the first item comes from the generated probe pool (step 10)');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Embeddings placement walks probed topics only, one item at a time, and claims a topic with its ancestors', async () => {
      const s = await openScreen(app, theme, '#/placement/embeddings-semantic-search');
      try {
        const served = [];
        for (let i = 0; i < 2; i++) {
          await s.page.getByTestId('placement').waitFor();
          assert.match(await s.page.getByTestId('probe-topic').innerText(), /Pooling and token limits/);
          const card = s.page.locator('.item-card').first();
          const id = await card.getAttribute('data-item');
          served.push(id);
          await answer(s.page, card, probeItems[id]);
          await s.page.locator('.seg-btn', { hasText: 'Sure' }).click();
          await s.page.getByTestId('placement-next').click();
        }
        await s.page.getByTestId('placement-done').waitFor();
        assert.deepEqual(served.sort(), ['emb-pooling/placement-1', 'emb-pooling/placement-2']);
        const claims = await s.page.getByTestId('claims').innerText();
        assert.match(claims, /Pooling and token limits/);
        assert.match(claims, /What an embedding model is/);
        await s.page.getByTestId('placement-save').click();
        await s.page.getByTestId('placement-saved').waitFor();
        const evs = await events(s.page, '(evs) => evs.some((e) => e.type === "placement.result")');
        const results = evs.filter((e) => e.type === 'placement.result');
        assert.ok(results.some((e) => e.topic === 'emb-pooling' && e.result === 'claimed'));
        assert.ok(results.length >= 3, 'claims include ancestors');
        assert.ok(evs.filter((e) => e.type === 'graded' && e.ctx === 'placement').every((e) => e.topic === 'emb-pooling'), 'only probed topics are served');
        await s.page.goto(`${app.base}/index.html#/c/embeddings-semantic-search`);
        await s.page.locator('.ev-claimed').first().waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
