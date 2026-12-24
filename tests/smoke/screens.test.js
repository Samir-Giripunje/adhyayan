import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson, THEMES, isolateDesk } from './harness.js';
import { primaryTopicId, topicFiles } from '../../app/core/legacy.js';

const roadmap = readJson('topics/roadmap.json');
const topics = Object.fromEntries(topicFiles(roadmap).map((n) => { const t = readJson(`topics/${n.file}`); return [t.id, t]; }));
const topic = topics[primaryTopicId(roadmap, topics)];

const app = useApp();

const LEGACY = {
  format: 'strata.progress/1', created: 1763550000000, notes: {}, drafts: {},
  settings: { theme: 'system', plain: false, weeklyTarget: 4, clockOffsetDays: 0, tutor: 'claude-code', reducedMotion: false },
  events: [
    { id: 'ev-1', t: 1763550000000, type: 'answer', rules: 'strata-core@1', qid: 'q-cp1-cos', kind: 'numeric', ctx: 'checkpoint', correct: true, kcs: ['kc-dot-cosine'], topic: topic.id },
    { id: 'ev-2', t: 1763550001000, type: 'exercise_submit', rules: 'strata-core@1', ex: 'ex-cosine-faded', passed: true, est: 8, kcs: ['kc-dot-cosine'], topic: topic.id, results: [] },
  ],
};

for (const theme of THEMES) {
  describe(`progress import and the pages for builders · ${theme}`, () => {
    test('Strata progress imports into adhy.progress.v1 once, keeping the original key; its XP shows on the one chip', async () => {
      const context = await app.browser.newContext({ colorScheme: theme });
      await isolateDesk(context);
      await context.addInitScript((legacy) => { if (!localStorage.getItem('strata.progress.v1')) localStorage.setItem('strata.progress.v1', legacy); }, JSON.stringify(LEGACY));
      const page = await context.newPage();
      try {
        await page.goto(`${app.base}/index.html#/`);
        await page.getByTestId('streak-chip').waitFor();
        assert.match(await page.getByTestId('streak-chip').innerText(), /45 XP/);
        await page.reload();
        await page.getByTestId('streak-chip').waitFor();
        const stored = await page.evaluate(() => ({ adhy: JSON.parse(localStorage.getItem('adhy.progress.v1')), strata: localStorage.getItem('strata.progress.v1') }));
        assert.equal(stored.adhy.format, 'adhy.progress/1');
        assert.equal(stored.adhy.events.filter((e) => e.rules === 'strata-core@1').length, 2, 'the import does not duplicate on reload');
        assert.equal(stored.adhy.legacy.key, 'strata.progress.v1');
        assert.equal(stored.strata, JSON.stringify(LEGACY));
      } finally {
        await context.close();
      }
    });

    test('the pages for those who build the app stay behind ?dev=1; the old ones are gone for everyone', async () => {
      const off = await openScreen(app, theme, '#/dev/run');
      try {
        await off.page.getByText('Nothing here').waitFor();
        await off.page.getByTestId('you-btn').click();
        assert.equal(await off.page.getByTestId('dev-menu').count(), 0);
        assertNoErrors(off.errors);
      } finally { await off.close(); }
      const s = await openScreen(app, theme, '?dev=1#/dev/run');
      try {
        await s.page.getByTestId('devrun-engine').waitFor();
        await s.page.getByTestId('you-btn').click();
        assert.deepEqual(await s.page.getByTestId('dev-menu').locator('a').allInnerTexts(), ['Run Python', 'Lesson desk']);
        await s.page.keyboard.press('Escape');
        for (const old of ['#/notebook/contract', '#/queue', '#/new', '#/sketch/ml', '#/sheets']) {
          await s.page.evaluate((h) => { location.hash = h; }, old);
          await s.page.getByText('Nothing here').waitFor();
          await s.page.evaluate(() => { location.hash = '#/dev/run'; });
          await s.page.getByTestId('devrun-engine').waitFor();
        }
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
