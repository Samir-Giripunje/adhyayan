// Where things stand on the desk, in both looks: what a screen without a program is about stands on the right, and the
// words name it; where there is nothing to look at Code shows the learner's own file
// if this screen or the one before works in it, and the lesson's screens otherwise; a notice covers nothing in use.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const T = JSON.parse(readFileSync(new URL('../fixtures/desk/topic.json', import.meta.url), 'utf8'));
const TOPIC = { ...T, screens: [T.screens[2], T.screens[3], { id: 's-words', title: 'Only words', md: 'There is nothing to look at here. Not even `open("/Users/you/Adhyayan/python/reports/pathlab/data/days.txt", encoding="utf-8")`, long as it is.', blocks: [] },
  { id: 's-ask', title: 'A question about a request with a title that is far longer than the key it stands on', md: 'One line is asked.', turn: { type: 'turn', form: 'choice', prompt_md: 'Which is faster?', options: [{ id: 'a', md: 'Memory' }, { id: 'b', md: 'Disk' }], answer: 'a', why_md: 'Memory is near.' }, blocks: [] },
  { id: 's-mine', title: 'Your own', md: 'Your file.', blocks: [{ type: 'code_cell', id: 'mine', file: 'report.py', mine: true, code: 'mon = 45' }] }, { id: 's-after', title: 'Words again', md: 'What it did.', blocks: [] }] };
// the guide stands on no word and on nothing to press
const under = (page) => page.evaluate(() => {
  const g = document.querySelector('.d-guide'); if (!g?.getClientRects().length || !g.hasAttribute('data-here')) return [];
  const b = g.getBoundingClientRect(), hits = [], range = document.createRange();
  const over = (r) => r.width > 1 && r.left < b.right - 3 && r.right > b.left + 3 && r.top < b.bottom - 3 && r.bottom > b.top + 5;
  const walk = document.createTreeWalker(document.querySelector('.d-page'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (!n.data.trim() || n.parentElement.closest('.d-guide, .d-scene, [hidden]')) continue; range.selectNodeContents(n); if ([...range.getClientRects()].some(over)) hits.push(n.data.trim().slice(0, 30)); }
  for (const el of document.querySelectorAll('.d-page :is(button, a[href], input)')) if (over(el.getBoundingClientRect())) hits.push(el.className);
  return hits;
});
const OWN = '# My week\nmon = 45\nprint("Monday:", mon)\n';

async function walk(theme, size) {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme, size, before: (page) => page.evaluate(async (t) => (await import('./app/files.js')).saveFile('report.py', t, { folder: 'reports' }), OWN) });
  const { page } = d;
  const board = page.getByTestId('desk-board');
  await d.go(1);
  for (const look of LOOKS) {
    await d.look(look);
    assert.equal(await board.locator('table').count(), 1, `${look}: the table stands on the right`);
    assert.equal(await page.locator('.d-read table').count(), 0, `${look}: and nowhere else`);
    await d.check(`a table, ${look}`);
  }
  await d.go(2);
  for (const look of LOOKS) {
    await d.look(look);
    assert.deepEqual([await board.locator('.d-piece').count(), await board.locator('table').count()], [2, 2], `${look}: the two tables that follow each other, and the worked example`);
    assert.match(await page.locator('.d-read').innerText(), /Without a program\.[\s\S]*If you use spreadsheets/, `${look}: the words stay on the left`);
    assert.equal(await page.getByTestId('desk-over').count(), 2, 'each thing is named among the words');
    await page.getByTestId('desk-over').last().click();
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid=desk-board]').getBoundingClientRect(); const p = [...document.querySelectorAll('.d-piece')].at(-1).getBoundingClientRect(); return p.top < b.bottom - 60 && p.bottom > b.top + 60; });
    await d.check(`two things, ${look}`);
  }
  await d.go(3);
  assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'next');
  await d.look('code');
  await page.locator('.d-lines-of').waitFor();
  assert.equal(await page.locator('.d-file-now').count(), 0, 'his file has nothing to do with this screen');
  await d.check('nothing to look at, code');
  await d.go(6);
  await page.locator('.d-file-now').waitFor();
  assert.match(await page.locator('.d-file-now').innerText(), /report\.py[\s\S]*mon = 45/);
  await d.check('after a screen that works in it, code');
  await d.look('house');
  assert.equal(await page.locator('.d-file-now').count(), 0);
  await d.check('nothing to look at, house');
  await d.go(3);
  for (const look of LOOKS) {
    await d.look(look);
    const m = await page.evaluate(() => { const c = document.querySelector('.d-read p code'), key = document.querySelector('.d-foot .d-key'), w = key.querySelector('span'), k = key.getBoundingClientRect(), t = w.getBoundingClientRect(), f = key.parentElement.getBoundingClientRect(); return { code: c.getBoundingClientRect().right - document.querySelector('.d-read p').getBoundingClientRect().right, whole: w.scrollWidth <= w.clientWidth + 1 && w.textContent.includes('far longer than the key it stands on'), inKey: t.top >= k.top && t.bottom <= k.bottom, inFoot: k.top >= f.top && k.bottom <= f.bottom && k.left >= f.left && k.right <= f.right, lines: Math.round(t.height / parseFloat(getComputedStyle(w).lineHeight)) }; });
    assert.ok(m.code <= 1, `${look}: long code stays in the column of the words (${m.code})`);
    assert.ok(m.whole && m.inKey && m.inFoot && m.lines >= 2, `${look}: the way on says its whole name, on as many lines as it needs (${JSON.stringify(m)})`);
  }
  await d.go(4);
  for (const look of LOOKS) { await d.look(look); await page.waitForTimeout(700); assert.deepEqual(await under(page), [], `${look}: the guide covers nothing`); }
  // no room anywhere by her move (all above the foot is taken): she goes to the way on, never across an edge
  for (const look of ['house']) { // (Code has no guide: its bead stands in the program's margin)
    await d.look(look);
    await page.evaluate(() => {
      const taken = document.createElement('button');
      taken.id = 'taken';
      taken.style.cssText = `position:fixed;left:0;top:0;width:100vw;height:${document.querySelector('.d-foot').getBoundingClientRect().top - 2}px;opacity:0;pointer-events:none`;
      document.querySelector('.d-page').append(taken);
      document.querySelector('.d-read').dispatchEvent(new Event('scroll'));
    });
    await page.waitForTimeout(900);
    const at = await page.evaluate(() => {
      const g = document.querySelector('.d-guide').getBoundingClientRect(), n = document.querySelector('[data-testid=desk-next]').getBoundingClientRect();
      const across = [...document.querySelectorAll('.d-surface')].some((x) => { const r = x.getBoundingClientRect(); return g.top < r.bottom && g.bottom > r.top && ((g.left < r.right - 2 && g.right > r.right + 2) || (g.left < r.left - 2 && g.right > r.left + 2)); });
      return { beside: g.right <= n.left + 6 && g.left >= n.left - 80 && g.bottom > n.top && g.top < n.bottom, across };
    });
    assert.deepEqual(at, { beside: true, across: false }, `${look}: beside the way on, whole`);
    await page.evaluate(() => { document.getElementById('taken').remove(); document.querySelector('.d-read').dispatchEvent(new Event('scroll')); });
  }
  await d.look(LOOKS.at(-1));
  assert.match(await page.locator('.d-named').innerText(), /question/i);
  await d.go(3);

  // a notice: in free room of the bar, on nothing that is pressed or read, the lesson's name included
  await page.evaluate(async () => (await import('./app/store.js')).emit('project.finish', { course: 'x', unit: 'y', title: 'z' }));
  await page.getByTestId('xp-toast').waitFor();
  const lies = () => page.evaluate(() => {
    const t = document.querySelector('.toast').getBoundingClientRect();
    return [...document.querySelectorAll('.d-page :is(a, button, [role=radio], .d-count, .CodeMirror, .d-where-name, .d-where-no)')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; }).map((x) => x.className || x.textContent);
  });
  assert.equal(await page.locator('.toasts[data-in-bar]').count(), 1);
  assert.deepEqual(await lies(), []);
  await page.getByTestId('xp-toast').waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-noticed]').count(), 0, 'the name is back');
  await d.end();
}

describe('where things stand on the desk', { concurrency: true }, () => {
  test('at 1280 by night', { timeout: 60000 }, () => walk('dark', SIZES[0]));
  test('at 1440 by day', { timeout: 60000 }, () => walk('light', SIZES[1]));
});
