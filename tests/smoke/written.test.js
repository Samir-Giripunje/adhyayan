// A written answer in a practice set and on a quick check: write, reload, compare, tick, the friendly line; "I'm stuck"
// shows the good answer; nothing it does is a score.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, useApp, WAIT_MS } from './harness.js';
import { walkedProgress, openWith } from './state.js';

const app = useApp();
const events = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events);

// A practice set, frozen by hand on the fixture's two written tasks, on top of a walked history.
function withSet(ids) {
  const { progress, c } = walkedProgress({ until: (E) => E.topics['emb-search']?.studiedDay != null });
  const items = ids.map((id) => c.items[id.split('/')[0]].find((x) => x.id === id));
  const last = progress.events.at(-1);
  const manifest = { id: 'written-set', created: '2026-11-23T09:00:00.000Z', scope: { mode: 'session', topics: [{ id: 'emb-features', version: 1, kcs: c.model.info['emb-features'].kcs, c_t: 1 }] }, minutes: 5, seed: 'w', items: items.map((x) => ({ item: x.id, version: x.version, hash: 'h', slot: 'current', reason: 'test' })), pending_coverage: [], rungs_at_start: { 'emb-features': 2 }, status: 'open' };
  const ev = { v: 1, id: 'smoke-written', dev: last.dev, seq: last.seq + 1, ts: last.ts + 1, day: last.day, type: 'set.frozen', manifest };
  return { progress: { ...progress, seq: progress.seq + 1, events: [...progress.events, ev] }, items };
}

for (const theme of THEMES) {
  test(`written answer (${theme}): text survives a reload, the points are ticked, missed ones are named, "stuck" shows the answer`, async () => {
    const { progress, items: [first, second] } = withSet(['emb-features/set-11', 'emb-search/set-9']);
    const s = await openWith(app, theme, '#/practice/written-set', progress);
    const card = s.page.locator('.d-page');
    await card.getByTestId('written-text').waitFor({ timeout: WAIT_MS });
    assert.equal(await card.getByTestId('written-compare').isDisabled(), true, 'nothing written yet');
    assert.equal(await card.getByTestId('written-good').count(), 0);
    await card.getByTestId('written-text').fill('It depends on which features we describe them by.');
    await s.page.reload();
    await card.getByTestId('written-text').waitFor({ timeout: WAIT_MS });
    assert.match(await card.getByTestId('written-text').inputValue(), /which features/, 'the text survives a reload');
    await card.getByTestId('written-compare').click();
    await card.getByTestId('written-good').waitFor();
    assert.match(await card.getByTestId('written-mine').innerText(), /which features/);
    assert.doesNotMatch(await card.getByTestId('written-good').innerText(), /model answer:/i);
    assert.deepEqual(await card.getByTestId('written-good').evaluate((box) => {
      (box.querySelector('.md') || box).insertAdjacentHTML('beforeend', '<ol data-probe><li>first</li></ol>');
      const ol = box.querySelector('ol[data-probe]'), got = [getComputedStyle(ol.firstChild).listStyleType, parseFloat(getComputedStyle(ol).paddingLeft) > 0];
      ol.remove();
      return got;
    }), ['decimal', true], 'a numbered list in the good answer keeps its numbers');
    assert.equal(await card.getByTestId('written-tick').count(), first.rubric.criteria.length);
    await card.getByTestId('written-tick').nth(1).check();
    await s.page.reload();
    await card.getByTestId('written-good').waitFor({ timeout: WAIT_MS });
    assert.equal(await card.getByTestId('written-tick').nth(1).isChecked(), true, 'ticks survive a reload');
    await card.getByTestId('written-done').click();
    const note = await card.getByTestId('written-note').innerText();
    assert.match(note, /Take with you what was missing/);
    assert.match(note, /comes back/, 'the point marked as essential was missed');
    assert.doesNotMatch(note, /%|score|wrong/i);
    await s.page.getByTestId('runner-next').click();
    await card.getByTestId('written-stuck').click();
    await card.getByTestId('written-good').waitFor();
    assert.equal(await card.getByTestId('written-tick').count(), 0);
    await s.page.getByTestId('runner-next').click();
    await s.page.getByTestId('result').waitFor({ timeout: WAIT_MS });
    await s.page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'set.submitted' && e.set === 'written-set'), null, { timeout: WAIT_MS });
    const log = await events(s.page);
    assert.deepEqual(log.filter((e) => e.type === 'written.checked' && e.ref === 'written-set').map((e) => [e.item, e.stuck, e.done]), [[first.id, false, false], [second.id, true, false]]);
    assert.equal(log.filter((e) => e.type === 'graded' && e.ref === 'written-set').length, 0, 'nothing is graded');
    assert.deepEqual(s.errors, []);
    await s.close();
  });

  test(`written answer on a quick check (${theme}): the same screen, recorded as neither right nor wrong`, async () => {
    // the fixture's exit tickets are all marked questions: serve emb-model's first one as a written question
    const { progress, c } = walkedProgress({ until: (E) => E.topics['emb-model']?.studiedDay != null });
    const id = c.model.info['emb-model'].exit[0];
    const rubric = c.items['emb-search'].find((x) => x.class === 'judged').rubric;
    const s = await openWith(app, theme, '#/', { ...progress, events: progress.events.filter((e) => !(e.ctx === 'exit' && e.topic === 'emb-model')) });
    await s.page.route('**/atlas/topics/emb-model/items.json', async (route) => {
      const list = await (await route.fetch()).json();
      await route.fulfill({ json: list.map((x) => (x.id === id ? { ...x, kind: 'explain', class: 'judged', options: undefined, answer: undefined, rubric, solution_md: 'Model answer: "Because of the features."' } : x)) });
    });
    await s.page.goto(`${app.base}/index.html#/check/embeddings-semantic-search/emb-model`);
    await s.page.reload();
    const card = s.page.locator('.d-page');
    for (let i = 0; i < 8; i++) {
      await card.waitFor({ timeout: WAIT_MS });
      if (await card.getByTestId('written-text').count()) break;
      const at = await card.getAttribute('data-item');
      await card.locator('.d-options .d-option, .d-blank').first().waitFor();
      if (await card.locator('.d-options').count()) await card.locator('.d-options .d-option').first().click(); else await card.locator('.d-blank').first().fill('1');
      await s.page.getByTestId('runner-check').click();
      await s.page.getByTestId('runner-next').click();
      await s.page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.item !== x, at);
    }
    await card.getByTestId('written-text').fill('A first try.');
    await card.getByTestId('written-compare').click();
    await card.getByTestId('written-done').click();
    assert.doesNotMatch(await card.getByTestId('written-note').innerText(), /comes back/, 'a quick check brings nothing back');
    await s.page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.some((e) => e.type === 'graded' && e.cls === 'judged'), null, { timeout: WAIT_MS });
    const g = (await events(s.page)).filter((e) => e.type === 'graded' && e.cls === 'judged');
    assert.equal(g.at(-1).correct, null);
    assert.deepEqual(s.errors, []);
    await s.close();
  });
}
