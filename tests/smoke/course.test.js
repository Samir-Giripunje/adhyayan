import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson, THEMES, ROOT, isolateDesk } from './harness.js';
import { answer } from './answer.js';
import { guarded } from './desk-open.js';
import { CONTENT } from '../content.mjs';

const EMB = 'embeddings-semantic-search';
const ids = readJson('courses/index.json').courses;
const topicOf = (id) => readJson(`atlas/topics/${id}/topic.json`);
const itemsOf = (id) => (existsSync(`${CONTENT}atlas/topics/${id}/items.json`) ? readJson(`atlas/topics/${id}/items.json`) : []);
const sd = ids.includes('system-design') ? readJson('courses/system-design/course.json') : null;
const sdStub = sd && Object.keys(sd.placements).find((t) => topicOf(t).status === 'stub');
const profiles = readJson('framework/profiles.json');
const atlasItems = Object.fromEntries(ids.flatMap((c) => Object.keys(readJson(`courses/${c}/course.json`).placements)).map((t) => [t, itemsOf(t)]));
const PICKS = Object.keys(profiles.kinds).map((kind) => {
  const all = Object.values(atlasItems).flat().filter((x) => x.seal === 'public').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { kind, item: all.find((x) => x.kind === kind && x.use === 'set') || all.find((x) => x.kind === kind) };
});

const app = useApp();

for (const theme of THEMES) {
  describe(`lessons and item kinds · ${theme}`, () => {
    test('Bridges anchor to block ids: one patched by id, one migrated from a Strata layer anchor (F8)', async () => {
      const bridge = (id, anchor, extra = {}) => ({ type: 'bridge', id, kind: 'zoom-in', title: `Bridge ${id}`, md: 'A patch.', anchor, from_doubt: 'd1', verify: { id: `q-${id}`, kind: 'mcq', difficulty: 1, kcs: ['kc-x'], prompt_md: 'Ok?', options: [{ id: 'a', md: 'yes', correct: true, why_md: 'y' }, { id: 'b', md: 'no', why_md: 'n' }] }, provenance: { mocked: true }, ...extra });
      const progress = { format: 'adhy.progress/1', device: 'dev-test', seq: 2, created: 1, notes: {}, drafts: {}, cards: {}, settings: { theme: 'system', plain: false, clock_offset_days: 0, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false },
        events: [
          { v: 1, id: 'e1', dev: 'dev-test', seq: 1, ts: 1, day: '2026-11-17', t: 1, type: 'bridge_applied', rules: 'strata-core@1', block: bridge('br-1-by-id', { topic: 'emb-cosine', layer: 'emb-cosine-p1', beat: 'b-cosine', after_block: 2 }), anchor: { topic: 'emb-cosine', block: 'blk-emb-cosine-03' }, doubt: 'd1', topic: 'emb-cosine' },
          { v: 1, id: 'e2', dev: 'dev-test', seq: 2, ts: 2, day: '2026-11-17', t: 2, type: 'bridge_applied', rules: 'strata-core@1', block: bridge('br-2-legacy', { topic: 'embeddings', layer: 'intermediate', beat: 'b-metrics', after_block: 3 }), doubt: 'd2', topic: 'embeddings' },
        ] };
      const context = await app.browser.newContext({ colorScheme: theme });
      await isolateDesk(context);
      await context.addInitScript((p) => localStorage.setItem('adhy.progress.v1', p), JSON.stringify(progress));
      const page = await context.newPage();
      try {
        await page.goto(`${app.base}/index.html#/c/${EMB}/t/emb-cosine`);
        await page.locator('[data-bridge="br-1-by-id"]').waitFor({ state: 'attached' });
        assert.equal(await page.locator('[data-bridge="br-1-by-id"]').evaluate((el) => el.previousElementSibling?.dataset.blockId), 'blk-emb-cosine-03');
        await page.goto(`${app.base}/index.html#/c/${EMB}/t/emb-metrics`);
        await page.locator('[data-bridge="br-2-legacy"]').waitFor({ state: 'attached' });
        assert.equal(await page.locator('[data-bridge="br-2-legacy"]').evaluate((el) => el.previousElementSibling?.dataset.blockId), 'blk-emb-metrics-04');
      } finally { await context.close(); }
    });

    test('An unwritten System design lesson says so in plain words, never fakes a lesson', { skip: !sdStub }, async () => {
      const s = await openScreen(app, theme, `#/c/system-design/t/${sdStub}`);
      try {
        await s.page.getByTestId('lesson-not-ready').waitFor();
        assert.match(await s.page.getByTestId('lesson-not-ready').innerText(), /This lesson isn’t written yet/);
        await assertNoJargon(s.page, 'Unwritten lesson');
        const d = guarded(s);
        await d.both('an unwritten lesson');
        assert.deepEqual(d.wrong, []);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('One item of every kind renders and grades; an unregistered kind is refused (G0)', async () => {
      const missing = PICKS.filter((p) => !p.item).map((p) => p.kind);
      assert.deepEqual(missing, [], 'every kind has a stocked public item');
      const s = await openScreen(app, theme, '?dev=1#/kinds');
      try {
        for (const { kind, item } of PICKS) {
          const card = s.page.locator(`[data-kind-slot="${kind}"] .item-card`).first();
          await card.waitFor();
          assert.equal(await card.getAttribute('data-item'), item.id);
          await answer(s.page, card, item);
          await card.getByRole('button', { name: /^(Check|Submit for judging)$/ }).click();
          if (item.class === 'judged') {
            await card.locator('.rubric-out').waitFor();
            assert.match(await card.locator('.verdict').innerText(), /never counts toward proof/);
          } else assert.match(await card.getAttribute('class'), /is-right/, `${kind}: ${item.id} graded correct with its key`);
        }
        assert.match(await s.page.locator('[data-kind-slot="unregistered"]').innerText(), /rejected by G0/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Each of the 12 generic visuals renders; its task is false at the start and reachable by one input (G6)', async () => {
      const samples = readJson('framework/visual-samples.json').samples;
      assert.deepEqual(Object.keys(samples).sort(), ['array', 'calc', 'compare', 'flow', 'graph', 'hash-ring', 'matrix', 'plot', 'queue-sim', 'timeline', 'trace-table', 'tree']);
      const s = await openScreen(app, theme, '?dev=1#/kinds');
      try {
        for (const [kind, sample] of Object.entries(samples)) {
          const fig = s.page.locator(`[data-visual-kind="${kind}"]`);
          await fig.scrollIntoViewIfNeeded();
          assert.equal(await fig.getAttribute('data-true-at-start'), 'false', kind);
          assert.equal(await fig.locator('.vtasks li.done').count(), 0, kind);
          if (kind === 'plot') await fig.locator('input[type=range]').evaluate((el) => { el.value = '0.14'; el.dispatchEvent(new Event('input', { bubbles: true })); });
          else if (kind === 'graph') await fig.locator(`g[aria-label="${sample.act}"]`).click();
          else await fig.getByRole(kind === 'compare' ? 'tab' : 'button', { name: sample.act, exact: kind !== 'tree' }).first().click();
          await fig.locator('.vtasks li.done').waitFor({ timeout: 3000 });
        }
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
