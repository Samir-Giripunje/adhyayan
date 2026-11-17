import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, readJson, THEMES } from './harness.js';
import { answer } from './answer.js';
import { walkedProgress, openWith } from './state.js';
import { unitReady } from '../../app/core/obligations.js';
import { nextStudyDay } from '../../app/core/cal.js';

const app = useApp();
const U1 = ['emb-keyword-gap', 'emb-features', 'emb-cosine', 'emb-model', 'emb-search'];
const sealed = Object.fromEntries(U1.flatMap((t) => ['A', 'B', 'transfer'].flatMap((f) => readJson(`atlas/topics/${t}/sealed/${f}.json`))).map((x) => [x.id, x]));

async function wrong(page, scope, item) {
  const bad = (item.options || []).find((o) => !o.correct);
  if (bad) return scope.locator(`.opts .opt-btn[data-option="${bad.id}"]`).first().click();
  return scope.locator('.num-in').first().fill('-999');
}

for (const theme of THEMES) {
  describe(`exam hall and analysis · ${theme}`, () => {
    test('S-exam / F9: the unit test runs in the exam hall — palette, sections, mark for review, “Flag this question” (no tutor payload carries an item); 1.4 fails → review pass → causes → ≤ 3 actions → Today plans the repair', async () => {
      const { progress } = walkedProgress({ until: (E, d, m) => unitReady(m, E, 'emb-u1-meaning') != null, offset: (d, m, E) => nextStudyDay(unitReady(m, E, 'emb-u1-meaning'), m.budget.study) });
      const s = await openWith(app, theme, '#/', progress);
      try {
        const paperItem = s.page.locator('.plan-item.k-paper', { hasText: 'Unit test' });
        await paperItem.waitFor();
        assert.match(await paperItem.locator('.pi-why').innerText(), /every route topic of Meaning as vectors is Practiced/);
        await paperItem.getByRole('link', { name: 'Enter the hall' }).click();
        await s.page.getByTestId('exam-hall').waitFor();
        assert.equal(await s.page.getByRole('button', { name: 'Raise a doubt' }).count(), 0, 'the doubt button is replaced during a test');
        await s.page.getByTestId('flag-fab').click();
        await s.page.getByTestId('flag-form').locator('.chip', { hasText: 'unclear' }).click();
        await s.page.getByTestId('flag-save').click();
        const pal = s.page.locator('.palette .pal');
        const n = await pal.count();
        assert.equal(n, 20, 'U1: 12 MCQs + 8 predicts');
        for (let i = 0; i < n; i++) {
          await pal.nth(i).click();
          const q = s.page.locator('.hall-q');
          const id = await q.getAttribute('data-item');
          const item = sealed[id];
          if (item.topic === 'emb-model') await wrong(s.page, q, item); else await answer(s.page, q.locator('.item-card'), item);
          if (i === 3) await q.getByRole('button', { name: /Mark for review/ }).click();
        }
        const palClasses = await pal.evaluateAll((els) => els.map((e) => e.className));
        assert.equal(palClasses.filter((c) => /pal-am/.test(c)).length, 1, palClasses.join(' / '));
        const transport = await s.page.evaluate(() => JSON.stringify(window.__adhyTransport || []));
        for (const id of Object.keys(sealed)) assert.ok(!transport.includes(id), 'no item id in any tutor payload');
        await s.page.getByTestId('submit-paper').click();
        await s.page.getByTestId('confirm-submit').click();
        await s.page.getByTestId('analysis').waitFor();
        const cel = s.page.locator('.big-celebrate');
        await cel.waitFor({ timeout: 3000 }).catch(() => {});
        if (await cel.count()) { assert.match(await cel.innerText(), /Proven/i); await cel.locator('.btn.primary').click(); }
        while (await s.page.getByTestId('review-pass').count()) {
          const card = s.page.getByTestId('review-pass').locator('.item-card').first();
          const id = await card.getAttribute('data-item');
          await wrong(s.page, card, sealed[id]);
          await card.locator(':scope > .q-actions').getByRole('button', { name: 'Check', exact: true }).click();
          await s.page.waitForFunction((prev) => document.querySelector('[data-testid="review-pass"] .item-card')?.getAttribute('data-item') !== prev, id);
        }
        const table = await s.page.locator('.an-table').innerText();
        assert.equal((table.match(/→ Proven/g) || []).length, 4, 'the unit test proves 4');
        assert.match(table, /not proven: retest after repair/);
        assert.match(await s.page.getByTestId('causes').innerText(), /concept gap · suggested/);
        await s.page.getByTestId('causes').locator('.cause-chips').first().locator('.chip', { hasText: /^concept gap/ }).click();
        assert.match(await s.page.locator('.card', { hasText: 'Your flags, now doubts' }).innerText(), /unclear/);
        const actions = await s.page.getByTestId('actions').innerText();
        assert.match(actions, /repair · 1\.4/);
        assert.ok((actions.match(/\n\d? ?(repair|pacing|drill|review)\b/g) || []).length <= 3);
        await s.page.getByTestId('finish-analysis').click();
        await s.page.goto(`${s.page.url().split('#')[0]}#/`);
        await s.page.locator('.plan-item.k-repair').first().waitFor();
        assert.match(await s.page.locator('.plan-item.k-repair .pi-why').first().innerText(), /contract not passed/);
        assertNoErrors(s.errors);
        await s.page.waitForFunction(() => { const evs = JSON.parse(localStorage.getItem('adhy.progress.v1')).events; return ['paper.flag', 'review.pass', 'analysis.confirm'].every((t) => evs.some((e) => e.type === t)) && evs.filter((e) => e.type === 'analysis.done').length >= 2; });
        const events = await s.page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events);
        for (const t of ['paper.created', 'paper.started', 'paper.submitted', 'paper.flag', 'review.pass', 'analysis.confirm']) assert.ok(events.some((e) => e.type === t), `${t}: ${events.length} events, last ${events.slice(-8).map((e) => `${e.type}@${e.dev}`).join(',')}`);
        assert.ok(!events.some((e) => e.type === 'doubt' && JSON.stringify(e).includes('emb-model/test')), 'no doubt was sent during the paper');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
