// Everything beside the lessons that stands on the desk, in both looks: every kind of question answered right and wrong,
// a program with its cases, a written answer, the end of a practice, and the unit test from its first page to its result.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, WAIT_MS } from './harness.js';
import { openWith, testDay, EMB } from './state.js';
import { typeCode } from './answer.js';
import { guarded, onTheDesk, SIZES, LOOKS } from './desk-open.js';
import { loadCourse } from '../core/course-fixtures.js';
import { leftRows, normBigO } from '../../app/core/items.js';

const c = loadCourse(EMB);
const UNIT = 'emb-u1-meaning';
const app = useApp();
const all = Object.fromEntries([...Object.values(c.items).flat(), ...Object.values(c.sealed).flatMap((s) => [...s.A, ...s.B])].map((x) => [x.id, x]));
const reference = (item) => /```python\n([\s\S]*?)```/.exec(item.solution_md)[1];

// One of each kind, from the unit's own questions.
const KINDS = [...new Map(c.model.units[UNIT].route.flatMap((t) => c.items[t]).map((x) => [x.kind, x])).values()];

async function open(theme, size, progress) {
  const d = guarded(await openWith(app, theme, `#/c/${EMB}`, progress, { viewport: size }));
  d.page.setDefaultTimeout(8000);
  await d.page.emulateMedia({ reducedMotion: 'reduce' });
  await onTheDesk(d.page, EMB, UNIT);
  d.go = (hash) => d.page.evaluate((h) => { location.hash = h; }, hash);
  return d;
}

// The walk, and what the guard found on the way, also when the walk breaks off.
const walk = (go) => async () => {
  let d;
  try { await go((x) => (d = x)); } catch (e) {
    if (!d) throw e;
    if (process.env.SHOT) await d.page.screenshot({ path: `${process.env.SHOT}-${Date.now()}.png` });
    const at = await d.page.evaluate(() => { const p = document.querySelector('.d-page'); return `${p?.dataset.kind || ''} ${p?.dataset.item || location.hash}`; }).catch(() => '?');
    throw new Error(`${at}: ${e.message.split('\n').slice(0, 3).join(' ')}\n  ${[...d.errors, ...d.wrong].join('\n  ')}`);
  }
  await d.end();
};

async function answer(scope, item, right) {
  const list = scope.locator('.d-options').first();
  if (['single', 'multi', 'assert_reason', 'pattern_id', 'case'].includes(item.kind)) {
    const pick = right ? item.options.filter((o) => o.correct) : [item.options.find((o) => !o.correct)];
    for (const o of pick) await list.locator(`[data-option="${o.id}"]`).click();
    return;
  }
  switch (item.kind) {
    case 'numeric': case 'estimate': case 'predict_output': return scope.locator('.d-blank').first().fill(right ? String(item.answer.value) : '12345');
    case 'complexity': for (const k of ['time', 'space']) {
      const s = scope.locator(`select[aria-label="${k}"]`);
      const values = await s.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
      await s.selectOption(values.find((v) => (normBigO(v) === normBigO(item.answer[k])) === right));
    } return;
    case 'match': for (const [i, l] of leftRows(item).entries()) { const s = scope.locator('select').nth(i); if (right) await s.selectOption(item.answer.rows[l.id]); else await s.selectOption({ index: 1 }); } return;
    case 'trace': for (const [k, v] of Object.entries(item.answer.cells)) await scope.locator(`[data-blank="${k}"]`).fill(right ? String(v) : '0.123'); return;
    case 'passage': for (const [i, p] of item.parts.entries()) await answer(scope.locator('.d-parts > li').nth(i), p, right); return;
    default: // an order: as it lies
  }
}

const everyKind = (theme, size, right) => walk(async (hold) => {
  const { progress } = testDay();
  const d = hold(await open(theme, size, progress));
  const { page } = d;
  const queue = KINDS.map((item) => ({ key: item.id, item, topic: item.topic, ctx: 'set', seed: 1 }));
  // the run itself, with a queue of our own in the place of the app
  await page.evaluate(async ([rows, course]) => {
    const { html, render, useState } = await import('./app/lib.js');
    const { DeskRun } = await import('./app/views/desk/task.js');
    const Host = () => {
      const [at, go] = useState(0);
      const [answered, set] = useState({});
      return html`<${DeskRun} courseId=${course} title="Practice · Meaning" queue=${rows} at=${at} go=${go} answered=${answered} onAnswered=${(r, res) => set((a) => ({ ...a, [r.key]: res }))} onDone=${() => {}} runRef="smoke" testid="run" />`;
    };
    const root = document.getElementById('app');
    render(null, root);
    render(html`<${Host} />`, root);
  }, [queue, EMB]);
  // the page brings the key that lights up into view by itself; where the words run longer in the other look, he scrolls
  const atKey = () => page.locator('.d-read .d-key[data-lit]').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  let now = LOOKS[1];
  const turns = async (where) => { await d.check(`${where}, ${now}`); now = LOOKS.find((l) => l !== now); await d.look(now); await atKey(); await d.check(`${where}, ${now}`); };
  for (const [i, { item }] of queue.entries()) {
    const where = `${item.kind}${right ? '' : ', wrong'}`;
    await page.locator(`.d-page[data-item="${item.id}"]`).waitFor();
    now = LOOKS[1]; // (the look both() ends in)
    await d.both(`${where}, open`);
    if (['code', 'debug'].includes(item.kind)) {
      await page.locator('.d-page .CodeMirror').waitFor();
      await typeCode(page.locator('.d-page'), right ? reference(item) : 'print("not this")\n');
      await page.getByTestId('desk-run').click();
      await page.waitForFunction(() => { const p = document.querySelector('.d-page'); return p.dataset.end && !p.hasAttribute('data-running') && !document.querySelector('[data-testid=desk-sentence]')?.textContent.includes('…'); }, null, { timeout: 90000 });
      await page.waitForTimeout(300);
    } else if (item.rubric) {
      await page.getByTestId('written-text').fill('It turns words into numbers, so that two texts can be compared by what they mean.');
      await page.getByTestId('written-compare').click();
      await page.getByTestId('written-tick').first().check();
      await atKey(); // he reads the good answer first, and gets there
      await turns(`${where}, beside the points`);
      await page.getByTestId('written-done').click();
    } else {
      await answer(page, item, right);
      if (item.kind === 'multi') await atKey(); // the first tick brought it into view, the second was made further up
      await page.waitForTimeout(60);
      await turns(`${where}, answered`);
      await page.getByTestId('runner-check').click();
      await page.getByTestId('verdict').waitFor();
      if (item.kind !== 'order') assert.equal(await page.getByTestId('verdict').getAttribute('data-is'), right ? 'ok' : 'wait', `${where}: the verdict`);
    }
    await d.both(`${where}, looked at`);
    if (i + 1 < queue.length) await page.getByTestId('runner-next').click();
  }
});

const theTest = (theme, size) => walk(async (hold) => {
  const { progress } = testDay();
  const d = hold(await open(theme, size, progress));
  const { page } = d;
  await d.go(`#/test/start/${encodeURIComponent(`unit:${UNIT}`)}`);
  await page.getByTestId('paper-intro').or(page.getByTestId('revision-done')).first().waitFor();
  if (await page.getByTestId('revision-done').count()) await page.getByTestId('revision-done').click();
  await page.getByTestId('paper-intro').waitFor();
  await d.both('the first page');
  await page.getByTestId('start-paper').click();
  await page.getByTestId('test-next').waitFor();
  let n = 0;
  const drawn = new Set();
  for (; await page.getByTestId('test-next').count(); n++) {
    assert.ok(n < 60, 'the test never ended');
    const id = await page.locator('.d-page').getAttribute('data-item');
    const item = all[id];
    const first = !drawn.has(item.kind);
    drawn.add(item.kind);
    if (first) await d.both(`${item.kind} in the test`);
    if (n === 0) { // a note, and nothing chosen
      await page.getByTestId('flag-fab').click();
      await d.both('a note on a question');
    } else if (item.class === 'code') {
      await page.locator('.d-page .CodeMirror').waitFor();
      await typeCode(page.locator('.d-page'), reference(item)); // written, never run
    } else await answer(page, item, n % 3 !== 0);
    if (first) await d.both(`${item.kind} in the test, answered`);
    await page.getByTestId('test-next').click();
    await page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.item !== x || !document.querySelector('[data-testid=test-next]'), id);
  }
  await page.getByTestId('submit-test').waitFor();
  await d.both('the look over it all');
  assert.match(await page.locator('.d-read').innerText(), /empty/i, 'the empty one is named');
  await page.getByTestId('submit-test').click();
  await page.getByTestId('result').waitFor({ timeout: 90000 });
  await page.locator('.d-page [data-testid="desk-see"]').first().waitFor({ timeout: WAIT_MS });
  await d.both('the result');
  for (const see of await page.getByTestId('desk-see').all()) if (await see.isVisible()) await see.click();
  await d.both('the result, every answer open');
});

const toTheEnd = (theme, size) => walk(async (hold) => {
  const { progress } = testDay();
  const d = hold(await open(theme, size, progress));
  const { page } = d;
  await d.go(`#/practice/topic/${EMB}/emb-keyword-gap`);
  await page.getByTestId('runner-next').waitFor();
  for (let i = 0; await page.getByTestId('runner-next').count(); i++) {
    assert.ok(i < 60, 'the practice never ended');
    const item = all[await page.locator('.d-page').getAttribute('data-item')];
    if (await page.getByTestId('runner-check').count()) {
      await answer(page, item, i !== 1);
      await page.getByTestId('runner-check').click();
      await page.getByTestId('verdict').waitFor();
    }
    await page.getByTestId('runner-next').click();
    await page.waitForTimeout(120);
  }
  await page.getByTestId('score').waitFor();
  await d.both('the end of a practice');
  for (const see of await page.getByTestId('desk-see').all()) if (await see.isVisible()) await see.click();
  await d.both('the end of a practice, every answer open');
});

describe('practice and the unit test on the desk', { concurrency: 2 }, () => {
  test('every kind of task answered right: at 1280 by night', { timeout: 170000 }, everyKind('dark', SIZES[0], true));
  test('every kind of task answered wrong: at 1440 by day', { timeout: 170000 }, everyKind('light', SIZES[1], false));
  test('the unit test, from the first page to the result: at 1280 by day', { timeout: 170000 }, theTest('light', SIZES[0]));
  test('the unit test, from the first page to the result: at 1440 by night', { timeout: 170000 }, theTest('dark', SIZES[1]));
  test('what his own file printed in a lesson stands on home', { timeout: 120000 }, async () => {
    const { progress } = testDay();
    const d = await open('dark', SIZES[1], progress);
    const { page } = d;
    // a lesson of one screen, whose program is a file of his own
    await page.evaluate(async (topicId) => {
      const store = await import('./app/store.js');
      const { courses } = store.getContent();
      const { topics } = courses.atlas;
      const screens = [{ id: 's-own', title: 'Your own file', blocks: [{ type: 'text', md: 'Run it.' }, { type: 'code_cell', id: 'cc-own', lang: 'python', file: 'report.py', mine: true, code: 'mon = 450\nprint("Total:", mon + 510)\n' }] }];
      store.replaceCourses({ ...courses, atlas: { ...courses.atlas, topics: { ...topics, [topicId]: { ...topics[topicId], sections: undefined, parts: undefined, screens } } } });
      store.setSetting('look', 'code');
    }, c.model.units[UNIT].route[0]);
    await d.go(`#/c/${EMB}/t/${c.model.units[UNIT].route[0]}/1`);
    await page.locator('.d-page[data-ready] .CodeMirror').waitFor();
    await page.getByTestId('desk-run').click();
    await page.locator('.d-page[data-end="done"]').waitFor({ timeout: 60000 });
    await d.go('#/');
    const out = page.locator('.pg-file[data-file="report.py"] .pg-file-out[data-is="printed"]');
    await out.waitFor();
    assert.match(await out.innerText(), /Total: 960/);
    assert.deepEqual(await page.locator('.pg-names dt').allInnerTexts(), ['mon']);
    await d.end();
  });
  test('a practice to its end', { timeout: 120000 }, toTheEnd('dark', SIZES[1]));
});
