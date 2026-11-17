import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, readJson, THEMES, ROOT } from './harness.js';
import { normBigO, leftRows } from '../../app/core/items.js';
import { rng, shuffle } from '../../app/core/util.js';

const EMB = 'embeddings-semantic-search';
const ids = readJson('courses/index.json').courses;
const emb = readJson(`courses/${EMB}/course.json`);
const topicOf = (id) => readJson(`atlas/topics/${id}/topic.json`);
const itemsOf = (id) => (existsSync(`${ROOT}atlas/topics/${id}/items.json`) ? readJson(`atlas/topics/${id}/items.json`) : []);
const sd = ids.includes('system-design') ? readJson('courses/system-design/course.json') : null;
const sdStub = sd && Object.keys(sd.placements).find((t) => topicOf(t).status === 'stub');
const profiles = readJson('framework/profiles.json');
const atlasItems = Object.fromEntries(ids.flatMap((c) => Object.keys(readJson(`courses/${c}/course.json`).placements)).map((t) => [t, itemsOf(t)]));
const PICKS = Object.keys(profiles.kinds).map((kind) => {
  const all = Object.values(atlasItems).flat().filter((x) => x.seal === 'public').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { kind, item: all.find((x) => x.kind === kind && x.use === 'set') || all.find((x) => x.kind === kind) };
});
const blocksOf = (t) => t.parts.flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id)));

async function answer(page, scope, item) {
  const correct = (item.options || []).map((o, i) => [o, i]).filter(([o]) => o.correct);
  switch (item.kind) {
    case 'single': case 'pattern_id': case 'case': case 'assert_reason': case 'multi':
      for (const [o] of correct) await scope.locator(`.opts .opt-btn[data-option="${o.id}"]`).first().click();
      return;
    case 'numeric': case 'estimate': case 'predict_output':
      return scope.locator('.num-in').first().fill(String(item.answer.value));
    case 'complexity':
      for (const k of ['time', 'space']) {
        const sel = scope.locator(`select[aria-label="${k} complexity"]`);
        const values = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value));
        await sel.selectOption(values.find((v) => normBigO(v) === normBigO(item.answer[k])));
      }
      return;
    case 'order': {
      let cur = shuffle(item.options.map((o) => o.id), rng(item.id));
      if (cur.every((id, i) => id === item.answer.sequence[i])) cur = cur.slice(1).concat(cur[0]);
      for (let i = 0; i < cur.length; i++) {
        for (let j = cur.indexOf(item.answer.sequence[i]); j > i; j--) {
          await scope.locator('.order-list li').nth(j).getByRole('button', { name: 'move up' }).click();
          [cur[j - 1], cur[j]] = [cur[j], cur[j - 1]];
        }
      }
      return;
    }
    case 'match':
      for (const l of leftRows(item)) await scope.locator(`select[aria-label="match for row ${l.id}"]`).selectOption(item.answer.rows[l.id]);
      return;
    case 'trace':
      for (const [k, v] of Object.entries(item.answer.cells)) await scope.locator(`input[aria-label="cell ${k}"]`).fill(String(v));
      return;
    case 'passage':
      for (const [i, p] of item.parts.entries()) await answer(page, scope.locator('.ppart').nth(i), p);
      return;
    case 'code': case 'debug': {
      const ref = /```python\n([\s\S]*?)```/.exec(item.solution_md)[1];
      await scope.locator('.CodeMirror').waitFor();
      await scope.evaluate((el, code) => el.querySelector('.CodeMirror').CodeMirror.setValue(code), ref);
      await scope.getByRole('button', { name: 'Submit (adds held-out tests)' }).click();
      await scope.locator('.test-out .test-row').first().waitFor({ timeout: 120000 });
      return;
    }
    case 'design': case 'explain':
      return scope.locator('textarea').fill(item.rubric.criteria.map((c) => `${c.text}.`).join(' '));
    default: throw new Error(item.kind);
  }
}

const app = useApp();

for (const theme of THEMES) {
  describe(`course layer · ${theme}`, () => {
    test('Courses lists every course, including the architect-built System design skeleton', async () => {
      const s = await openScreen(app, theme, '#/c');
      try {
        for (const id of ids) await s.page.locator(`.course-card[data-course="${id}"]`).waitFor();
        assert.ok(ids.includes(EMB) && ids.includes('system-design'), 'both courses are in courses/index.json');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Embeddings map shows 3 units and 17 topics; a chip opens its why drawer; the three zooms work', async () => {
      const s = await openScreen(app, theme, `#/c/${EMB}`);
      try {
        await s.page.locator('.unit-card').first().waitFor();
        assert.equal(await s.page.locator('.unit-card').count(), 3);
        assert.equal(await s.page.locator('.topic-chip').count(), 17);
        assert.equal(await s.page.locator('.topic-chip.tier-must').count(), 14);
        await s.page.locator('.topic-chip[data-topic="emb-cosine"]').click();
        assert.equal(await s.page.locator('.why-drawer h2').innerText(), 'Dot product and cosine');
        assert.match(await s.page.locator('.why-box').innerText(), /Must: o1/);
        await s.page.getByRole('button', { name: 'close' }).click();
        await s.page.getByRole('tab', { name: 'Topics' }).click();
        assert.equal(await s.page.locator('.topic-table tbody tr').count(), 17);
        await s.page.getByRole('tab', { name: 'Stages' }).click();
        assert.equal(await s.page.locator('.unit-card').count(), 3);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('System design map shows every stage, unit and topic of the compiled skeleton', { skip: !sd }, async () => {
      const s = await openScreen(app, theme, '#/c/system-design');
      try {
        await s.page.locator('.stage-band').first().waitFor();
        assert.equal(await s.page.locator('.stage-band').count(), sd.stages.length);
        assert.equal(await s.page.locator('.unit-card').count(), sd.stages.flatMap((x) => x.units).length);
        assert.equal(await s.page.locator('.topic-chip').count(), Object.keys(sd.placements).length);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Unit 1 page: concept map, bench, capstone, topics with the halfway check, test paper and Lab', async () => {
      const s = await openScreen(app, theme, `#/c/${EMB}/u/emb-u1-meaning`);
      try {
        await s.page.locator('.concept-map svg').waitFor();
        assert.equal(await s.page.locator('.cm-node').count(), 5);
        assert.equal(await s.page.locator('.ut-row').count(), 5);
        assert.match(await s.page.locator('.halfway-row').innerText(), /1\.1, 1\.2, 1\.3/);
        assert.match(await s.page.locator('.test-card').innerText(), /26 min/);
        assert.equal(await s.page.locator('.lab-list li').count(), 3);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Lesson: parts rail, every block id in order, exit ticket, recap and Go deeper', async () => {
      const t = topicOf('emb-cosine');
      const s = await openScreen(app, theme, `#/c/${EMB}/t/emb-cosine`);
      try {
        await s.page.locator('.lesson2 .beat').first().waitFor();
        assert.equal(await s.page.locator('.lesson-main section.part').count(), t.parts.length);
        assert.equal(await s.page.locator('.parts-rail ol').first().locator('li').count(), t.parts[0].beats.length);
        assert.deepEqual(await s.page.locator('[data-block-id]').evaluateAll((els) => els.map((e) => e.dataset.blockId)), blocksOf(t));
        assert.equal(await s.page.locator('#exit-ticket .item-card').count(), t.exit_ticket.length);
        await s.page.locator('#recap').waitFor();
        await s.page.locator('#go-deeper').waitFor();
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Bridges anchor to block ids: one patched by id, one migrated from a Strata layer anchor (F8)', async () => {
      const bridge = (id, anchor, extra = {}) => ({ type: 'bridge', id, kind: 'zoom-in', title: `Bridge ${id}`, md: 'A patch.', anchor, from_doubt: 'd1', verify: { id: `q-${id}`, kind: 'mcq', difficulty: 1, kcs: ['kc-x'], prompt_md: 'Ok?', options: [{ id: 'a', md: 'yes', correct: true, why_md: 'y' }, { id: 'b', md: 'no', why_md: 'n' }] }, provenance: { mocked: true }, ...extra });
      const progress = { format: 'adhy.progress/1', device: 'dev-test', seq: 2, created: 1, notes: {}, drafts: {}, cards: {}, settings: { theme: 'system', plain: false, clock_offset_days: 0, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false },
        events: [
          { v: 1, id: 'e1', dev: 'dev-test', seq: 1, ts: 1, day: '2026-11-17', t: 1, type: 'bridge_applied', rules: 'strata-core@1', block: bridge('br-1-by-id', { topic: 'emb-cosine', layer: 'emb-cosine-p1', beat: 'b-cosine', after_block: 2 }), anchor: { topic: 'emb-cosine', block: 'blk-emb-cosine-03' }, doubt: 'd1', topic: 'emb-cosine' },
          { v: 1, id: 'e2', dev: 'dev-test', seq: 2, ts: 2, day: '2026-11-17', t: 2, type: 'bridge_applied', rules: 'strata-core@1', block: bridge('br-2-legacy', { topic: 'embeddings', layer: 'intermediate', beat: 'b-metrics', after_block: 3 }), doubt: 'd2', topic: 'embeddings' },
        ] };
      const context = await app.browser.newContext({ colorScheme: theme });
      await context.addInitScript((p) => localStorage.setItem('adhy.progress.v1', p), JSON.stringify(progress));
      const page = await context.newPage();
      try {
        await page.goto(`${app.base}/index.html#/c/${EMB}/t/emb-cosine`);
        await page.locator('[data-bridge="br-1-by-id"]').waitFor();
        assert.equal(await page.locator('[data-bridge="br-1-by-id"]').evaluate((el) => el.previousElementSibling?.dataset.blockId), 'blk-emb-cosine-03');
        await page.goto(`${app.base}/index.html#/c/${EMB}/t/emb-metrics`);
        await page.locator('[data-bridge="br-2-legacy"]').waitFor();
        assert.equal(await page.locator('[data-bridge="br-2-legacy"]').evaluate((el) => el.previousElementSibling?.dataset.blockId), 'blk-emb-metrics-04');
      } finally { await context.close(); }
    });

    test('An unstocked System design topic says it is queued, never fakes a lesson', { skip: !sdStub }, async () => {
      const s = await openScreen(app, theme, `#/c/system-design/t/${sdStub}`);
      try {
        assert.match(await s.page.locator('.queued').innerText(), /Not stocked yet: queued until your agent is connected\. Run \/adhy-work/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('One item of every kind renders and grades; an unregistered kind is refused (G0)', async () => {
      const missing = PICKS.filter((p) => !p.item).map((p) => p.kind);
      assert.deepEqual(missing, [], 'every kind has a stocked public item');
      const s = await openScreen(app, theme, '#/kinds');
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

    test('Each of the 10 generic visuals renders; its task is false at the start and reachable by one input (G6)', async () => {
      const samples = readJson('framework/visual-samples.json').samples;
      assert.deepEqual(Object.keys(samples).sort(), ['array', 'calc', 'compare', 'flow', 'graph', 'matrix', 'plot', 'timeline', 'trace-table', 'tree']);
      const s = await openScreen(app, theme, '#/kinds');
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
