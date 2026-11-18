import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson, THEMES, isolateDesk } from './harness.js';
import { primaryTopicId, topicFiles, roadmapNodes } from '../../app/core/legacy.js';

const roadmap = readJson('topics/roadmap.json');
const topics = Object.fromEntries(topicFiles(roadmap).map((n) => { const t = readJson(`topics/${n.file}`); return [t.id, t]; }));
const topic = topics[primaryTopicId(roadmap, topics)];
const node = roadmapNodes(roadmap).find((n) => n.id === topic.id);

const SCREENS = [
  ['Today', '#/', async (page) => {
    await page.locator('.today2-hero h1').waitFor();
    await page.locator('.plan-list .plan-item').first().waitFor();
    assert.match(await page.locator('.unit-strip h3').innerText(), /Meaning as vectors/);
  }],
  ['Map', '#/map', async (page) => {
    await page.locator('.rnode', { hasText: node.title }).click();
    assert.equal(await page.locator('.drawer h2').innerText(), node.title);
  }],
  ...['basics', 'intermediate', 'advanced'].map((layer) => [`Lesson ${layer}`, `#/t/${topic.id}/${layer}`, async (page) => {
    assert.equal(await page.locator('.topic-head h1').innerText(), topic.title);
    await page.locator('.beat').first().waitFor();
    assert.equal(await page.locator('.beat').count(), topic.layers[layer].beats.length);
    await page.locator(`#cp-${layer}`).waitFor({ state: 'attached' });
  }]),
  ['Hands-on', `#/t/${topic.id}/hands-on`, async (page) => {
    await page.locator('.lesson-main', { hasText: topic.hands_on.exercises[0].title }).waitFor();
  }],
  ['Interview', `#/t/${topic.id}/interview`, async (page) => {
    await page.locator('.lesson-main', { hasText: topic.interview.questions[0].prompt.slice(0, 20) }).waitFor();
  }],
  ['Real world', `#/t/${topic.id}/real-world`, async (page) => {
    await page.locator('.lesson-main', { hasText: topic.real_world.case_studies[0].title }).waitFor();
  }],
  ['Practice (Abhyas replaces the DPP)', '#/dpp', async (page) => {
    await page.getByTestId('abhyas').waitFor();
    assert.match(await page.locator('.mainnav a.on').innerText(), /Abhyas/);
  }],
  ['Legacy proof check route', `#/proof/${topic.id}/1`, async (page) => {
    assert.match(await page.locator('.empty h4').innerText(), /Proof checks moved/);
  }],
  ...['doubts', 'mistakes', 'notes', 'bridges', 'progress'].map((tab) => [`Notebook ${tab}`, `#/notebook/${tab}`, async (page) => {
    assert.equal(await page.locator('.tabs a.on').getAttribute('href'), `#/notebook/${tab}`);
    await page.locator('.nb-body').waitFor();
  }]),
  ['Notebook contract', '#/notebook/contract', async (page) => {
    const table = page.locator('.contract-table').first();
    await table.locator('.ok-text').first().waitFor();
    assert.doesNotMatch(await table.innerText(), /errors/);
    const n = readJson('courses/index.json').courses.length;
    await page.getByTestId('blocking-count').nth(n - 1).waitFor({ timeout: 30000 });
    const counts = await page.getByTestId('blocking-count').allInnerTexts();
    assert.equal(counts.length, n);
    assert.ok(counts.every((t) => t === '0 blocking'), counts.join(', '));
  }],
  ['Settings', '#/', async (page) => {
    await page.getByRole('button', { name: 'settings' }).click();
    await page.getByRole('dialog', { name: 'Settings' }).waitFor();
  }],
  ['Doubt window', `#/t/${topic.id}/basics`, async (page) => {
    await page.getByRole('button', { name: 'Raise a doubt' }).click();
    const panel = page.locator('aside.tutor');
    await panel.locator('.suggest .chip').first().click();
    assert.match(await panel.locator('.mock-tag').first().innerText(), /MOCK/);
  }],
];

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
  describe(`smoke · ${theme}`, () => {
    test('Strata progress imports into adhy.progress.v1 once, keeping the original key', async () => {
      const context = await app.browser.newContext({ colorScheme: theme });
      await isolateDesk(context);
      await context.addInitScript((legacy) => { if (!localStorage.getItem('strata.progress.v1')) localStorage.setItem('strata.progress.v1', legacy); }, JSON.stringify(LEGACY));
      const page = await context.newPage();
      try {
        await page.goto(`${app.base}/index.html#/`);
        await page.locator('.lv-pill').waitFor();
        assert.match(await page.locator('.lv-pill').innerText(), /45 XP/);
        await page.reload();
        await page.locator('.lv-pill').waitFor();
        const stored = await page.evaluate(() => ({ adhy: JSON.parse(localStorage.getItem('adhy.progress.v1')), strata: localStorage.getItem('strata.progress.v1') }));
        assert.equal(stored.adhy.format, 'adhy.progress/1');
        assert.equal(stored.adhy.events.filter((e) => e.rules === 'strata-core@1').length, 2, 'the import does not duplicate on reload');
        assert.equal(stored.adhy.legacy.key, 'strata.progress.v1');
        assert.equal(stored.strata, JSON.stringify(LEGACY));
      } finally {
        await context.close();
      }
    });

    for (const [name, hash, check] of SCREENS) {
      test(name, async () => {
        const s = await openScreen(app, theme, hash);
        try {
          await check(s.page);
          assertNoErrors(s.errors);
        } finally {
          await s.close();
        }
      });
    }
  });
}
