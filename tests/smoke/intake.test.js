import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson, THEMES } from './harness.js';
import { answer } from './answer.js';
import { guarded } from './desk-open.js';

const app = useApp();
const events = async (page, pred = '() => true') => { await page.waitForFunction((src) => { const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'); return p && new Function('evs', `return (${src})(evs)`)(p.events); }, pred); return page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events); };
const SKETCHES = ['embeddings-semantic-search', 'ml', 'dsa', 'system-design'];
const probeItems = { ...Object.fromEntries(readJson('atlas/topics/emb-pooling/placement.json').map((x) => [x.id, x])), ...Object.fromEntries(readJson('atlas/topics/emb-model/items.json').map((x) => [x.id, x])) };

for (const theme of THEMES) {
  describe(`intake, fork, sketch and placement · ${theme}`, () => {
    test('“ML” parses chips, shows 4 fork cards, and its sketch carries the gate forecast naming its constraint', async () => {
      const s = await openScreen(app, theme, '?dev=1#/new');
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
      const s = await openScreen(app, theme, '?dev=1#/new');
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

    test('System design: Start course resolves the critic’s edits without showing them, adopts, and the path offers the quick placement check on the probe pool', async () => {
      const s = await openScreen(app, theme, '#/preview/system-design');
      try {
        await s.page.getByTestId('preview').waitFor();
        assert.equal(await s.page.getByText(/critic|accept|reject/i).count(), 0, 'critic edits are never shown');
        await s.page.getByTestId('start-course').click();
        await s.page.getByTestId('path').waitFor();
        const evs = await events(s.page, '(evs) => evs.some((e) => e.type === "adopt")');
        assert.deepEqual(evs.filter((e) => e.type === 'plan.diff').map((e) => e.status), ['rejected', 'rejected', 'rejected', 'rejected'], 'resolved by default: the compiled route stands');
        const adopt = evs.find((e) => e.type === 'adopt');
        assert.equal(adopt.course, 'system-design');
        assert.deepEqual(adopt.diffs, []);
        await s.page.getByTestId('course-tools').click();
        await s.page.getByRole('menuitem', { name: /^Know some of this already\?/ }).click();
        await s.page.getByTestId('placement').waitFor();
        const probeItem = await s.page.locator('.d-page[data-item]').getAttribute('data-item');
        assert.match(probeItem, /^sd-[a-z0-9-]+\/placement-\d+$/, 'the first item comes from the generated probe pool (step 10)');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Embeddings placement walks probed topics only, one item at a time, and claims a topic with its ancestors', async () => {
      const s = guarded(await openScreen(app, theme, '#/placement/embeddings-semantic-search'));
      try {
        const served = [];
        for (let i = 0; i < 2; i++) {
          await s.page.getByTestId('placement').waitFor();
          await assertNoJargon(s.page, 'Placement');
          const card = s.page.locator('.d-page[data-item]');
          const id = await card.getAttribute('data-item');
          served.push(id);
          await answer(card, probeItems[id]);
          await s.page.getByTestId('sure-sure').click();
          if (!i) await s.both('a question, answered');
          await s.page.getByTestId('placement-next').click();
        }
        await s.page.getByTestId('placement-done').waitFor();
        await assertNoJargon(s.page, 'Placement result');
        await s.both('what he may skip');
        assert.deepEqual(s.wrong, []);
        assert.deepEqual(served.sort(), ['emb-pooling/placement-1', 'emb-pooling/placement-2']);
        const claims = (await s.page.getByTestId('claim').allInnerTexts()).join('\n');
        assert.match(claims, /Pooling and token limits/);
        assert.match(claims, /What an embedding model is/);
        await s.page.getByTestId('placement-save').click();
        const evs = await events(s.page, '(evs) => evs.some((e) => e.type === "placement.result")');
        const results = evs.filter((e) => e.type === 'placement.result');
        assert.ok(results.some((e) => e.topic === 'emb-pooling' && e.result === 'claimed'));
        assert.ok(results.length >= 3, 'claims include ancestors');
        assert.ok(evs.filter((e) => e.type === 'graded' && e.ctx === 'placement').every((e) => e.topic === 'emb-pooling'), 'only probed topics are served');
        await s.page.goto(`${app.base}/index.html#/c/embeddings-semantic-search`);
        await s.page.getByTestId('path').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
