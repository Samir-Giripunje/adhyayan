import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, readJson, ROOT } from './harness.js';
import { answer } from './answer.js';

const app = useApp();
const SD = 'system-design';
const U0 = readJson(`courses/${SD}/units/sd-u0-request-path.json`);
const ROUTE = readJson(`courses/${SD}/course.json`).committed_route.topics;
const U0_ROUTE = U0.topics.map((t) => t.id).filter((t) => ROUTE.includes(t));
const FAIL = U0_ROUTE.at(-1);
const all = {};
for (const t of readdirSync(`${ROOT}atlas/topics`).filter((x) => x.startsWith('sd-'))) {
  for (const f of ['items.json', 'placement.json', 'sealed/A.json', 'sealed/B.json']) if (existsSync(`${ROOT}atlas/topics/${t}/${f}`)) for (const x of readJson(`atlas/topics/${t}/${f}`)) all[x.id] = x;
}
const events = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || '{"events":[]}').events);
const check = (card) => card.locator(':scope > .q-actions').getByRole('button', { name: 'Check', exact: true });
const log = [];
const note = (m) => log.push(m);

async function wrong(scope, item) {
  if (['single', 'multi', 'case', 'assert_reason', 'pattern_id'].includes(item.kind)) return scope.locator(`.opts .opt-btn[data-option="${item.options.find((o) => !o.correct).id}"]`).first().click();
  if (['numeric', 'estimate', 'predict_output'].includes(item.kind)) return scope.locator('.num-in').first().fill('-999');
}

async function studyLesson(page, topic) {
  await page.goto(`${app.base}/index.html#/c/${SD}/t/${topic}`);
  await page.locator('.beat').first().waitFor();
  const beats = page.locator('.beat');
  for (let i = 0; i < await beats.count(); i++) {
    const beat = beats.nth(i);
    if (await beat.locator('.beat-done').count()) continue;
    const qs = beat.locator('.q[data-qid]');
    for (let j = 0; j < await qs.count(); j++) {
      const q = qs.nth(j);
      if (await q.locator('.verdict').count()) continue;
      const opt = q.locator('.opt-btn');
      if (await opt.count()) await opt.first().click();
      else if (await q.locator('.num-in').count()) await q.locator('.num-in').fill('1');
      const btn = q.getByRole('button', { name: /^(Check|Lock in prediction)$/ });
      if (await btn.count() && await btn.isEnabled()) await btn.click();
    }
    const done = beat.getByTestId('beat-done');
    if (await done.count()) await done.click();
    await beat.locator('.beat-done').waitFor();
  }
  const slots = page.locator('#exit-ticket .cp-q');
  for (let i = 0; i < await slots.count(); i++) {
    const card = slots.nth(i).locator('.item-card').first();
    if (await card.locator('.verdict').count()) continue;
    await answer(page, card, all[await card.getAttribute('data-item')]);
    await check(card).click();
  }
  await page.locator('#exit-ticket .cp-foot.ok').waitFor();
}

async function runSet(page) {
  await page.goto(`${app.base}/index.html#/practice`);
  await page.getByTestId('start-set').click();
  await page.getByTestId('set-runner').waitFor();
  const cards = page.locator('.set-row .item-card');
  const n = await cards.count();
  for (let i = 0; i < n; i++) {
    const card = cards.nth(i);
    if (!await card.isVisible()) continue;
    await answer(page, card, all[await card.getAttribute('data-item')]);
    await check(card).click();
    await card.locator('.verdict').waitFor();
    const cel = page.locator('.big-celebrate');
    if (await cel.count()) await cel.locator('.btn.primary').click();
  }
  await page.getByTestId('submit-set').click();
  await page.locator('.set-foot .ok-text').waitFor();
  return n;
}

async function nextDay(page) {
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).settings.clock_offset_days || 0);
  await page.getByRole('button', { name: 'settings' }).click();
  await page.getByRole('button', { name: '+1 day' }).click();
  await page.keyboard.press('Escape');
  await page.waitForFunction((b) => (JSON.parse(localStorage.getItem('adhy.progress.v1')).settings.clock_offset_days || 0) === b + 1, before);
}

describe('step 11 · live vertical slice on System design (interview-focused) · light', () => {
  test('adopt → placement on the stocked probe pool → Today-driven lessons and sets → unit-1 test → analysis changes Today', async () => {
    const s = await openScreen(app, 'light', `#/sketch/${SD}`);
    const { page } = s;
    try {
      await page.getByTestId('adopt').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || '{"events":[]}').events.some((e) => e.type === 'adopt'));
      note('adopted System design (interview core, Working, 90 min × Mon–Fri)');

      await page.goto(`${app.base}/index.html#/placement/${SD}`);
      await page.getByTestId('placement').waitFor();
      const probed = [];
      while (await page.getByTestId('placement').count()) {
        const card = page.locator('.placement-page .item-card');
        const item = all[await card.getAttribute('data-item')];
        assert.equal(item.use, 'placement', 'placement serves the generated probe pool first');
        probed.push(item.topic);
        if (item.topic.startsWith('sd-estimation') || item.topic.startsWith('sd-storage')) await answer(page, card, item); else await wrong(card, item);
        await page.getByTestId('placement-next').click();
        await page.waitForTimeout(50);
      }
      await page.getByTestId('placement-done').waitFor();
      const claims = await page.getByTestId('claims').innerText();
      assert.match(claims, /back-of-the-envelope|estimat/i);
      await page.getByTestId('placement-save').click();
      await page.getByTestId('placement-saved').waitFor();
      note(`placement probed ${new Set(probed).size} topics with ${probed.length} items; claimed: ${claims.replace(/\s+/g, ' ').trim()}`);

      let tested = null;
      for (let day = 0; day < 12 && !tested; day++) {
        await page.goto(`${app.base}/index.html#/`);
        await page.locator('.plan-item').first().waitFor();
        const items = await page.locator('.plan-item').evaluateAll((els) => els.map((e) => ({ cls: e.className, text: e.innerText.replace(/\s+/g, ' ').slice(0, 160), href: e.querySelector('a[href^="#/"]')?.getAttribute('href') || null })));
        note(`day ${day}: ${items.map((x) => x.text.split(' why')[0]).join(' | ')}`);
        const paper = items.find((x) => /k-paper/.test(x.cls) && /Unit test/.test(x.text) && !/done/.test(x.cls));
        if (paper) { tested = paper; break; }
        for (const it of items.filter((x) => /k-learn/.test(x.cls) && !/done/.test(x.cls))) {
          const topic = /\/t\/([a-z0-9-]+)/.exec(it.href || '')?.[1];
          if (topic) { await studyLesson(page, topic); note(`  studied ${topic}`); }
        }
        if (items.some((x) => /k-set/.test(x.cls) && !/done/.test(x.cls)) || items.some((x) => /k-learn/.test(x.cls))) {
          const n = await runSet(page).catch(() => 0);
          if (n) note(`  Session Set: ${n} items`);
        }
        await nextDay(page);
      }
      assert.ok(tested, `the unit-1 test fell due: ${log.join('\n')}`);
      const ev = await events(page);
      for (const t of U0_ROUTE) assert.ok(ev.some((e) => e.type === 'graded' && e.topic === t && e.ctx === 'set'), `${t} practiced in a Session Set`);

      await page.locator('.plan-item.k-paper', { hasText: 'Unit test' }).getByRole('link', { name: 'Enter the hall' }).click();
      await page.getByTestId('exam-hall').waitFor();
      const pal = page.locator('.palette .pal');
      const n = await pal.count();
      for (let i = 0; i < n; i++) {
        await pal.nth(i).click();
        const q = page.locator('.hall-q');
        const item = all[await q.getAttribute('data-item')];
        if (item.topic === FAIL) await wrong(q, item); else await answer(page, q.locator('.item-card'), item);
      }
      note(`unit test: ${n} items; ${FAIL} answered wrong on purpose`);
      await page.getByTestId('submit-paper').click();
      await page.getByTestId('confirm-submit').click();
      await page.getByTestId('analysis').waitFor();
      const cel = page.locator('.big-celebrate');
      await cel.waitFor({ timeout: 3000 }).catch(() => {});
      if (await cel.count()) await cel.locator('.btn.primary').click();
      while (await page.getByTestId('review-pass').count()) {
        const card = page.getByTestId('review-pass').locator('.item-card').first();
        const id = await card.getAttribute('data-item');
        if (['single', 'multi', 'case', 'assert_reason', 'pattern_id', 'numeric', 'estimate', 'predict_output'].includes(all[id].kind)) await wrong(card, all[id]); else await answer(page, card, all[id]);
        await check(card).click();
        await page.waitForFunction((prev) => document.querySelector('[data-testid="review-pass"] .item-card')?.getAttribute('data-item') !== prev, id);
      }
      const table = await page.locator('.an-table').innerText();
      note(`analysis: ${table.replace(/\s+/g, ' ').slice(0, 400)}`);
      assert.equal((table.match(/→ Proven/g) || []).length, U0_ROUTE.length - 1);
      assert.match(table, /not proven: retest after repair/);
      await page.getByTestId('finish-analysis').click();
      await page.goto(`${app.base}/index.html#/`);
      await page.locator('.plan-item.k-repair').first().waitFor();
      note(`Today after the analysis: ${(await page.locator('.plan-item').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').split(' why')[0]).join(' | ')}`);
      assertNoErrors(s.errors);
      console.log(`\n# step-11 walk\n${log.join('\n')}`);
    } finally { await s.close(); }
  });
});
