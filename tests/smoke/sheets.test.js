import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, THEMES } from './harness.js';

const app = useApp();
const stored = (page, pred) => page.waitForFunction((src) => { const p = JSON.parse(localStorage.getItem('adhy.progress.v1') || 'null'); return p && new Function('evs', `return (${src})(evs)`)(p.events); }, pred.toString()).then(() => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events));

async function logAttempt(page, key, { pattern, complexity, outcome }) {
  const row = page.locator(`.prob-row[data-key="${key}"]`);
  await row.getByTestId('start').click();
  const lock = row.getByTestId('lock-pattern');
  assert.equal(await lock.isDisabled(), true, 'cannot open the problem before naming the pattern');
  await row.getByTestId('name-pattern').selectOption(pattern);
  await row.locator('.seg-btn', { hasText: complexity }).first().click();
  await lock.click();
  await row.getByTestId('done-solving').click();
  if (outcome) await row.getByTestId('outcome').locator('.seg-btn', { hasText: outcome }).click();
  await row.getByTestId('minutes').fill('14');
  await row.getByTestId('save-attempt').click();
  await row.getByTestId('attempt-done').waitFor();
  return row;
}

for (const theme of THEMES) {
  describe(`sheets and tracker · ${theme}`, () => {
    test('two lists merge by key; the pattern is named before coding, then revealed with the next revisit date; revisits hide it again; XP never moves', async () => {
      const s = await openScreen(app, theme, '#/you/problems');
      try {
        await s.page.getByTestId('problems').waitFor();
        assert.equal(await s.page.getByTestId('records').innerText(), '35');
        const two = s.page.locator('.prob-row[data-key="lc:two-sum"]');
        assert.deepEqual(await two.locator('.list-chip').allInnerTexts(), ['Blind 75', 'NeetCode 150']);
        assert.match(await two.getByTestId('pattern-label').innerText(), /pattern hidden until you name it/);
        const xpOf = async () => /([\d,]+) XP/.exec(await s.page.getByTestId('streak-chip').innerText())[1];
        const xpBefore = await xpOf();
        const row = await logAttempt(s.page, 'lc:3sum', { pattern: 'two-pointers', complexity: 'O(n²)' });
        assert.match(await row.getByTestId('revealed-pattern').innerText(), /Two pointers/);
        assert.match(await row.getByTestId('attempt-done').innerText(), /✓ recognised/);
        assert.match(await row.getByTestId('revisit-date').innerText(), /Next revisit: \w{3} \d+ \w{3}/);
        const evs = await stored(s.page, (e) => e.some((x) => x.type === 'bank.attempt'));
        const ev = evs.find((x) => x.type === 'bank.attempt');
        assert.deepEqual(ev.predicted, { pattern: 'two-pointers', complexity: 'O(n²)' });
        assert.equal(ev.evidence, 'self-reported');
        await row.getByRole('button', { name: 'Close' }).click();
        assert.match(await row.getByTestId('pattern-label').innerText(), /Two pointers/, 'first learning shows the label once named');
        assert.match(await row.getByTestId('row-revisit').innerText(), /revisit/);
        await logAttempt(s.page, 'lc:coin-change', { pattern: 'greedy', complexity: 'O(n)', outcome: 'Gave up' });
        await s.page.getByTestId('tab-patterns').click();
        const stats = await s.page.getByTestId('pattern-stats').innerText();
        assert.match(stats, /Two pointers\s+1\s+100%/);
        assert.match(stats, /1-D dynamic programming\s+1\s+0%/);
        assert.equal(await xpOf(), xpBefore, 'self-reports pay no XP');
        await s.page.evaluate(async () => { const m = await import('./app/store.js'); m.setSetting('clock_offset_days', (m.getState().settings.clock_offset_days || 0) + 2); });
        await s.page.goto(`${app.base}/index.html#/you/problems/revisits`);
        await s.page.getByTestId('revisits').waitFor();
        const due = s.page.locator('.prob-row[data-key="lc:coin-change"]');
        assert.match(await due.getByTestId('pattern-label').innerText(), /pattern hidden \(revisit\)/, 'a revisit hides the label again');
        await due.getByTestId('start').click();
        assert.match(await due.getByTestId('attempt-panel').innerText(), /This is a revisit: the pattern label stays hidden/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
