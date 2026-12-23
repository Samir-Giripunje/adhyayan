// The lesson desk in a real browser, with the real editor and Python in the browser, in both looks: every part is
// drawn, every word can be read, and the page holds with long programs and long messages. It must stay under a minute.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp, openScreen } from './harness.js';
import { guard, saidIn } from './desk-guard.js';

const app = useApp();
const TOPIC = JSON.parse(readFileSync(new URL('../fixtures/desk/topic.json', import.meta.url), 'utf8'));
const LOOKS = ['house', 'code'];
// Parts that only hold others, or only mark a place: nothing to draw.
const PLAIN = ['d-page', 'd-run', 'd-ground', 'd-surface', 'd-where-name', 'd-back', 'd-option', 'd-onward', 'd-rows', 'd-long', 'd-block', 'd-niche-edge', 'd-niche-face', 'd-beside', 'd-spot', 'd-editor', 'd-loop', 'd-prose', 'd-small', 'd-scene', 'd-count', 'd-sun', 'd-soft', 'd-guide', 'd-text', 'd-program', 'd-result', 'd-command', 'd-loop-tip', 'd-loop-arc', 'd-loop-down', 'd-seam',
  'd-way-place', 'd-options', 'd-reply', 'd-step', 'd-step-back', 'd-slip-word']; // a word Python does not know gets the plain colour: a name has it already

const SIZES = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }];

async function openDesk(look, theme, size = SIZES[0], motion = 'reduce') {
  const got = await openScreen(app, theme, '?dev=1#/dev/run', { viewport: size });
  const { page } = got;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: motion });
  await page.evaluate(async ([topic, id]) => {
    const store = await import('./app/store.js');
    const { courses } = store.getContent();
    // the small lesson stands in the first course of the test content, in the place of that course's first lesson
    const id0 = courses.ids[0];
    const c = courses.courses[id0];
    const [first, place] = Object.entries(c.course.placements)[0];
    const own = { ...c, course: { ...c.course, placements: { ...c.course.placements, 'py-running-python': place } } };
    store.replaceCourses({ ...courses, courses: { ...courses.courses, [id0]: own }, atlas: { ...courses.atlas, topics: { ...courses.atlas.topics, 'py-running-python': { ...courses.atlas.topics[first], sections: undefined, parts: undefined, recall: [], ...topic } } } });
    store.setSetting('look', id);
  }, [TOPIC, look]);
  // to a screen of the small lesson, with one of the programs of app/views/desk/trials.js in it
  got.go = async (at, trial = '') => {
    await page.evaluate((h) => { location.hash = h; }, `#/dev/desk/${at}/${trial}`);
    await page.waitForFunction((t) => document.querySelector('.d-read h1')?.textContent === t, TOPIC.screens[at - 1].title, { timeout: 6000 })
      .catch(() => { throw new Error(`screen ${at} does not open: ${got.errors.join(' | ') || 'no fault said'}`); });
    await page.waitForFunction((cell) => document.querySelector('.d-page[data-ready]') && (!cell || document.querySelector('.d-page .CodeMirror')), TOPIC.screens[at - 1].blocks.some((b) => b.type === 'code_cell'));
  };
  got.run = async (end = 'error') => {
    await page.keyboard.press('Meta+Enter');
    await page.waitForFunction((e) => document.querySelector('.d-page').dataset.end === e, end);
    await page.waitForTimeout(60);
  };
  got.look = async (id) => {
    await page.getByTestId(`look-${id}`).click();
    await page.waitForFunction((l) => document.documentElement.dataset.look === l && !('turning' in document.documentElement.dataset), id);
    await page.waitForTimeout(60);
  };
  got.check = async (where) => {
    const found = await page.evaluate(guard, { plain: PLAIN });
    got.wrong.push(...found.map((x) => `${where}: ${x}`));
  };
  // everything the guard found on the way, said in one go
  got.wrong = [];
  got.end = async () => {
    assert.deepEqual(got.wrong, [], `\n  ${got.wrong.join('\n  ')}`);
    assert.deepEqual(got.errors, []);
    await got.close();
  };
  return got;
}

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

test('a unit that says "page": "desk" has its lessons here, every other unit keeps the page it had', { timeout: 60000 }, async () => {
  const d = await openDesk('house', 'light');
  const { page } = d;
  const open = (flag) => page.evaluate(async (f) => {
    const store = await import('./app/store.js');
    const { courses } = store.getContent();
    const id = courses.ids[0];
    const c = courses.courses[id];
    const { unit } = c.course.placements['py-running-python'];
    store.replaceCourses({ ...courses, courses: { ...courses.courses, [id]: { ...c, units: { ...c.units, [unit]: { ...c.units?.[unit], page: f } } } } });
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
  assert.deepEqual(await found(), ['.d-table is not drawn', '.d-unknown is not drawn']);
  // a new kind of block that nobody has drawn in either look
  await page.evaluate(() => { document.querySelector('.d-table').insertAdjacentHTML('afterend', '<div class="d-block d-brand-new">Words</div>'); });
  assert.ok((await found()).includes('.d-brand-new is not drawn'));
  await d.close();
});
});
