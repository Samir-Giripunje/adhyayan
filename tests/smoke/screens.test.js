import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, readJson, THEMES } from './harness.js';
import { primaryTopicId, topicFiles, roadmapNodes } from '../../app/core/legacy.js';

const roadmap = readJson('topics/roadmap.json');
const topics = Object.fromEntries(topicFiles(roadmap).map((n) => { const t = readJson(`topics/${n.file}`); return [t.id, t]; }));
const topic = topics[primaryTopicId(roadmap, topics)];
const node = roadmapNodes(roadmap).find((n) => n.id === topic.id);

const SCREENS = [
  ['Today', '#/', async (page) => {
    await page.locator('.today-hero h1').waitFor();
    await page.locator('.quests .quest-list li').first().waitFor();
    assert.match(await page.locator('.evidence h3').innerText(), new RegExp(topic.title.slice(0, 12)));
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
  ['DPP sheet', '#/dpp', async (page) => {
    await page.locator('.sheet .sheet-q').first().waitFor();
  }],
  ['Proof check (locked)', `#/proof/${topic.id}/1`, async (page) => {
    assert.match(await page.locator('.empty h4').innerText(), /locked/);
  }],
  ...['doubts', 'mistakes', 'notes', 'bridges', 'progress'].map((tab) => [`Notebook ${tab}`, `#/notebook/${tab}`, async (page) => {
    assert.equal(await page.locator('.tabs a.on').getAttribute('href'), `#/notebook/${tab}`);
    await page.locator('.nb-body').waitFor();
  }]),
  ['Notebook contract', '#/notebook/contract', async (page) => {
    const table = page.locator('.contract-table').first();
    await table.locator('.ok-text').first().waitFor();
    assert.doesNotMatch(await table.innerText(), /errors/);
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

for (const theme of THEMES) {
  describe(`smoke · ${theme}`, () => {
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
