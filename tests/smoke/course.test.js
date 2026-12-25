import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, assertNoJargon, readJson, THEMES, ROOT, isolateDesk } from './harness.js';
import { answerFront, goOn } from './answer.js';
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
        // the note stands right under the words it belongs to, on whichever screen of the lesson those are
        const under = async (topic, bridge) => {
          await page.goto(`${app.base}/index.html#/c/${EMB}/t/${topic}`);
          const note = page.locator(`[data-bridge="${bridge}"]`);
          for (let n = 0; n < 30; n++) {
            await page.locator(`.d-page[data-topic="${topic}"][data-ready]`).waitFor();
            if (await note.count()) return note.evaluate((el) => el.previousElementSibling?.dataset.blockId);
            const at = await page.locator('.d-page').getAttribute('data-stop');
            await page.getByTestId('desk-next').click();
            await page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.stop !== x, at);
          }
          return null;
        };
        assert.equal(await under('emb-cosine', 'br-1-by-id'), 'blk-emb-cosine-03');
        assert.equal(await under('emb-metrics', 'br-2-legacy'), 'blk-emb-metrics-04');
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

    test('One question of every kind is asked on the desk and marked right with its own answer', { timeout: 120000 }, async () => {
      const missing = PICKS.filter((p) => !p.item).map((p) => p.kind);
      assert.deepEqual(missing, [], 'every kind has a stocked public item');
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.evaluate(async ([rows, course]) => {
          const { html, render, useState } = await import('./app/lib.js');
          const { DeskRun } = await import('./app/views/desk/task.js');
          window.results = {};
          const Host = () => {
            const [at, go] = useState(0);
            const [answered, set] = useState({});
            return html`<${DeskRun} courseId=${course} title="One of each" queue=${rows} at=${at} go=${go} answered=${answered} onAnswered=${(r, res) => { window.results[r.key] = res; set((a) => ({ ...a, [r.key]: res })); }} onDone=${() => {}} runRef="smoke" testid="run" />`;
          };
          const root = document.getElementById('app');
          render(null, root);
          render(html`<${Host} />`, root);
        }, [PICKS.map(({ item }) => ({ key: item.id, item, topic: item.topic, ctx: 'set', seed: 1 })), EMB]);
        for (const [i, { kind, item }] of PICKS.entries()) {
          await s.page.locator(`.d-page[data-item="${item.id}"]`).waitFor();
          await answerFront(s.page, { [item.id]: item });
          const got = await s.page.evaluate((id) => window.results[id], item.id);
          if (item.class === 'judged') assert.equal(got.correct ?? null, null, `${kind}: a written answer is never marked`);
          else assert.equal(got.correct, true, `${kind}: ${item.id} graded correct with its key`);
          if (i + 1 < PICKS.length) await goOn(s.page);
        }
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('Each of the 18 generic visuals renders; its task is false at the start and reachable by one input (G6)', async () => {
      const samples = readJson('framework/visual-samples.json').samples;
      assert.deepEqual(Object.keys(samples).sort(), ['array', 'calc', 'compare', 'flow', 'graph', 'hash-ring', 'lanes', 'matrix', 'near-cells', 'plot', 'queue-sim', 'quorum-boxes', 'rows', 'shard-boxes', 'timeline', 'trace-table', 'tree']);
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.evaluate(async (all) => {
          const { html, render } = await import('./app/lib.js');
          const { WIDGETS } = await import('./app/widgets.js');
          const { evalPredicate } = await import('./app/core/predicate.js');
          window.met = {};
          const One = ({ kind, sample }) => html`<figure data-visual-kind=${kind}><${WIDGETS[kind].Component} params=${sample.params} onState=${(vars) => { (window.met[kind] ||= []).push(evalPredicate(sample.task.when, vars)); }} /></figure>`;
          const root = document.getElementById('app');
          render(null, root);
          render(html`<div>${Object.entries(all).map(([kind, sample]) => html`<${One} key=${kind} kind=${kind} sample=${sample} />`)}</div>`, root);
        }, samples);
        for (const [kind, sample] of Object.entries(samples)) {
          const fig = s.page.locator(`[data-visual-kind="${kind}"]`);
          await fig.scrollIntoViewIfNeeded();
          await s.page.waitForFunction((k) => window.met[k], kind);
          assert.ok(!(await s.page.evaluate((k) => window.met[k].includes(true), kind)), `${kind}: not met at the start`);
          if (kind === 'plot') await fig.locator('input[type=range]').evaluate((el) => { el.value = '0.14'; el.dispatchEvent(new Event('input', { bubbles: true })); });
          else if (kind === 'graph') await fig.locator(`g[aria-label="${sample.act}"]`).click();
          else await fig.getByRole(kind === 'compare' ? 'tab' : 'button', { name: sample.act, exact: kind !== 'tree' }).first().click();
          await s.page.waitForFunction((k) => window.met[k].includes(true), kind, { timeout: 3000 });
        }
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
