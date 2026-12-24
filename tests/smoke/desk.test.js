// The lesson desk in a real browser, with the real editor and Python in the browser, in both looks: every part is
// drawn, every word can be read, and the page holds with long programs and long messages. It must stay under a minute.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp } from './harness.js';
import { guard, saidIn } from './desk-guard.js';
import { openDesk as open, LOOKS, PLAIN, SIZES } from './desk-open.js';

const app = useApp();
const TOPIC = JSON.parse(readFileSync(new URL('../fixtures/desk/topic.json', import.meta.url), 'utf8'));
const openDesk = (look, theme, size, motion) => open({ app, topic: TOPIC, look, theme, size, motion });

// One browser page walks through every state, and in each one through both looks.
async function walk(theme, size) {
  const d = await openDesk('house', theme, size);
  const { page } = d;
  const both = async (state) => {
    const said = {};
    for (const look of LOOKS) {
      await d.look(look);
      await d.check(`${state}, ${look}, ${theme}, ${size.width}`);
      said[look] = await page.evaluate(saidIn);
    }
    if (said.house !== said.code) d.wrong.push(`${state}: the looks say different things:\n    ${said.house}\n    ${said.code}`);
  };
  await d.go(3);
  await both('a table and an unknown block');
  await d.go(1);
  await both('before the run');
  await page.locator('.d-option').first().click();
  await both('a guess is made');
  await page.evaluate(() => { const cm = document.querySelector('.CodeMirror').CodeMirror; cm.replaceRange('P', { line: 1, ch: 0 }, { line: 1, ch: 1 }); });
  await d.run();
  await both('an error the lesson asked for');
  assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'next', 'the lesson says leave it: Next is the move, not Run');
  await d.go(1, 'right');
  await d.run('done');
  await both('it ran to the end');
  const box = await page.evaluate(() => { const cm = document.querySelector('.CodeMirror').CodeMirror; const i = cm.getScrollInfo(); return { top: i.top, off: Math.abs(i.clientHeight - cm.getWrapperElement().clientHeight) }; });
  assert.ok(box.top === 0 && box.off < 2, `a program that fits is never scrolled, and the editor knows its own height: ${JSON.stringify(box)}`);
  await d.go(1, 'bracket');
  await d.run();
  await both('Python cannot read it');
  assert.equal(await page.locator('.d-steps [data-done], .is-ran').count(), 0, 'nothing ran: no line lit, no step ticked');
  await d.go(1, 'deep');
  await d.run();
  await both('60 lines and a message of 30');
  await page.getByTestId('desk-more-trace').click();
  await both('the message unfolded');
  await d.go(1, 'wrap');
  await d.run();
  await both('long lines');
  await d.go(4);
  await both('words of every kind');
  await d.go(5);
  await both('a picture with steps');
  await page.getByTestId('desk-step').click();
  await page.waitForTimeout(80);
  await both('a picture one step on');
  await d.go(6);
  await both('a picture, and a program behind its tab');
  for (let i = 0; i < 12 && await page.getByTestId('desk-step').isEnabled(); i++) await page.getByTestId('desk-step').click();
  await both('the picture is seen, and the tab of the program is lit');
  assert.equal(await page.locator('.d-tab[data-lit]').innerText().then((t) => t.split(/\s/)[0]), 'ask.py', 'the next move is behind that tab');
  await page.getByTestId('desk-tab-file').click();
  await d.run('done');
  await both('that program ran');
  await d.go(8);
  await both('what it should print, before the run');
  await d.run('done');
  await page.waitForFunction(() => document.querySelector('.d-page').dataset.move === 'edit');
  await both('one line is different');
  await page.getByTestId('desk-hint').click();
  await both('a hint is open');
  await d.go(9);
  await both('a tool, and something to try');
  assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'try');
  await page.getByTestId('desk-handle').fill('4');
  await page.getByTestId('desk-aha').waitFor();
  await both('it is tried, and the next one is there');
  await page.getByTestId('desk-handle').fill('1');
  await page.waitForFunction(() => document.querySelector('.d-page').dataset.move === 'next');
  await both('everything is tried');
  await d.go(10);
  await both('a question that has the desk');
  await page.getByTestId('desk-pad').locator('textarea').fill('0.2 / 1000\n2,100 × 0.0002');
  await page.locator('.d-pad-sum').last().click();
  assert.equal(await page.getByTestId('typed-number').inputValue(), '0.42', 'a sum on the pad can be the answer');
  await both('worked out on the pad');
  await page.getByTestId('turn-check').click();
  await page.getByTestId('desk-after').waitFor();
  await both('answered, and what comes after');
  await d.end();
}
// The four walk side by side: each has its own page and its own Python.
describe('the lesson desk', { concurrency: true }, () => {
test('both looks draw every part and hold: at 1280 by night', { timeout: 60000 }, () => walk('dark', SIZES[0]));
test('both looks draw every part and hold: at 1440 by day', { timeout: 60000 }, () => walk('light', SIZES[1]));

test('a loop: Stop by key and by keyboard, a switch in the middle, no old mark after an edit', { timeout: 60000 }, async () => {
  const d = await openDesk('house', 'dark', SIZES[0], 'no-preference'); // with the steps shown one by one
  const { page } = d;
  const now = () => page.evaluate(() => { const cm = document.querySelector('.CodeMirror').CodeMirror; const p = document.querySelector('.d-page'); return { text: cm.getValue(), undo: cm.historySize().undo, at: cm.getCursor().ch, running: p.hasAttribute('data-running'), marks: p.querySelectorAll('.is-ran, .is-now, .d-loop, .d-word, .d-slip, .d-bead').length }; });
  await d.go(2);
  const key = () => page.getByTestId('desk-run').evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
  const runAt = await key();
  await page.keyboard.press('Meta+Enter');
  await page.locator('.d-loop-say').waitFor();
  await page.evaluate(() => { const cm = document.querySelector('.CodeMirror').CodeMirror; cm.focus(); cm.setCursor({ line: 1, ch: 17 }); });
  assert.deepEqual(await key(), runAt, 'Stop stands where Run was');
  const before = await now();
  for (const look of ['code', 'house']) {
    await d.look(look);
    await d.check(`a loop, ${look}`);
    const after = await now();
    assert.deepEqual([after.text, after.undo, after.at, after.running], [before.text, before.undo, before.at, true], 'text, undo, cursor and run stay');
  }
  await page.evaluate(() => document.querySelector('.CodeMirror').CodeMirror.focus());
  await page.keyboard.type('  # typed while it runs');
  let s = await now();
  assert.equal(s.text, 'while True:\n    print("Tick")  # typed while it runs', 'no letter is lost');
  assert.equal(s.marks, 0, 'another text has no marks of the old run');
  assert.equal(s.running, true);
  await page.keyboard.press('Meta+.');
  await page.waitForFunction(() => !document.querySelector('.d-page').hasAttribute('data-running'), null, { timeout: 2000 });
  await page.keyboard.press('Meta+Enter');
  await page.waitForFunction(() => document.querySelector('.d-page').hasAttribute('data-running'));
  await page.getByTestId('desk-run').click();
  await page.waitForFunction(() => document.querySelector('.d-page').dataset.end === 'stopped', null, { timeout: 2000 });
  s = await now();
  assert.equal(s.running, false);
  for (const look of LOOKS) { await d.look(look); await d.check(`stopped, ${look}`); }
  await d.end();
});

test('in a course that is on its way here, a unit that says "page": "desk" has its lessons here and the others keep the page they had', { timeout: 60000 }, async () => {
  const d = await openDesk('house', 'light');
  const { page } = d;
  const open = (flag) => page.evaluate(async (f) => {
    const store = await import('./app/store.js');
    const { courses } = store.getContent();
    const id = courses.ids[0];
    const c = courses.courses[id];
    const { unit } = c.course.placements['py-running-python'];
    store.replaceCourses({ ...courses, courses: { ...courses.courses, [id]: { ...c, units: { ...c.units, [unit]: { ...c.units?.[unit], page: f }, 'another-unit': { page: 'desk' } } } } });
    location.hash = '#/home';
    await new Promise((r) => { setTimeout(r, 150); });
    location.hash = `#/c/${id}/t/py-running-python`;
    return id;
  }, flag);
  const id = await open('desk');
  await page.locator('.d-page[data-ready]').waitFor();
  await page.getByTestId('desk-next').click();
  await page.waitForFunction((x) => location.hash.startsWith(`#/c/${x}/t/py-running-python/`), id);
  await page.locator('.d-page').waitFor();
  await open(undefined);
  await page.locator('.d-page').waitFor({ state: 'detached' });
  await page.locator('h1').first().waitFor();
  await d.end();
});

test('the guard bites: a part one look has forgotten is found', { timeout: 60000 }, async () => {
  const d = await openDesk('code', 'dark');
  const { page } = d;
  await d.go(3);
  // takes every rule with this name out of one look's sheet, as if nobody had written it
  const forget = (name) => page.evaluate((n) => {
    const sheets = [];
    const open = (s) => { sheets.push(s); for (const r of s.cssRules) if (r.styleSheet) open(r.styleSheet); };
    [...document.styleSheets].forEach(open);
    let gone = 0;
    const cut = (rules, owner) => { for (let i = rules.length - 1; i >= 0; i--) { const r = rules[i]; if (r.selectorText?.includes(n)) { owner.deleteRule(i); gone++; } else if (r.cssRules) cut(r.cssRules, r); } };
    for (const s of sheets) if (/looks\/code\/(desk|lesson)\.css/.test(s.href || '')) cut(s.cssRules, s);
    return gone;
  }, name);
  const found = () => page.evaluate(guard, { plain: PLAIN });
  assert.deepEqual(await found(), []);
  assert.ok(await forget('.d-table') > 0);
  assert.deepEqual(await found(), ['.d-table is not drawn']);
  assert.ok(await forget('.d-unknown') > 0);
  assert.deepEqual((await found()).sort(), ['.d-table is not drawn', '.d-unknown is not drawn']);
  // a new kind of block that nobody has drawn in either look
  await page.evaluate(() => { document.querySelector('.d-table').insertAdjacentHTML('afterend', '<div class="d-block d-brand-new">Words</div>'); });
  assert.ok((await found()).includes('.d-brand-new is not drawn'));
  await d.close();
});
});
