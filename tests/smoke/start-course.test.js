import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson, THEMES } from './harness.js';
import { answer } from './answer.js';
import { guarded } from './desk-open.js';

const app = useApp();
const events = async (page, pred = '() => true') => { await page.waitForFunction((src) => { const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'); return p && new Function('evs', `return (${src})(evs)`)(p.events); }, pred); return page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events); };
const probeItems = { ...Object.fromEntries(readJson('atlas/topics/emb-pooling/placement.json').map((x) => [x.id, x])), ...Object.fromEntries(readJson('atlas/topics/emb-model/items.json').map((x) => [x.id, x])) };

for (const theme of THEMES) {
  describe(`starting a course, and placement · ${theme}`, () => {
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
