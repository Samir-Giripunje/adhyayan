// The quorum boxes on the lesson desk, in both looks: choosing, hearing, the board, the tasks, the keyboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const when = (...c) => ({ all: c.map(([v, op, value]) => ({ var: v, op, value })) });
const tool = (params, tasks) => ({ type: 'visual', id: `v-${params.copies.length}`, widget: 'quorum-boxes', title: 'Copies of Nia’s page', goal_md: 'Tap to change.', alt: 'Copies of a page number with keys to tap.', params, tasks });
const TOPIC = {
  id: 'py-running-python', title: 'Quorum boxes', status: 'drafted', size: 'small',
  screens: [
    { id: 's-three', title: 'Three copies', blocks: [tool({ copies: ['A', 'B', 'C'], old: '40', new: '72', saved: ['A', 'B'], asked: ['A'], hears_label: 'The tablet hears' }, [
      { id: 't1', prompt: 'Make it hear only 40 with one asked.', when: when(['asked', '==', 1], ['hears_old', '==', 1], ['hears_new', '==', 0]), aha_md: 'Found a miss.' },
      { id: 't2', prompt: 'Try all nine with two and two.', when: when(['saved', '==', 2], ['asked', '==', 2], ['tried', '>=', 9]), aha_md: 'Nine of nine.' },
    ])] },
    { id: 's-five', title: 'Five copies', blocks: [tool({ copies: ['Mumbai', 'Delhi', 'Pune', 'Chennai', 'Kochi'], old: '1,040', new: '1,072' }, [])] },
  ],
};

const open = (look, theme, size) => openDesk({ app, topic: TOPIC, look, theme, size });
const hears = (page) => page.locator('.qb-answer-v').innerText();
const lines = (page) => page.getByTestId('qb-line').evaluateAll((all) => all.map((e) => [e.querySelector('.qb-pair').textContent, e.querySelector('.qb-count').textContent, e.querySelector('.qb-verdict').textContent].join(' | ')));
const values = (page) => page.getByTestId('qb-copy').evaluateAll((all) => all.map((e) => `${e.querySelector('.qb-name').textContent} ${e.querySelector('.qb-value').textContent} ${e.querySelector('.qb-age').textContent}`));

test('choosing, hearing, the board and the tasks, by pointer and by keyboard, in both looks', { timeout: 90000 }, async () => {
  const d = await open('house', 'dark', SIZES[0]);
  const { page } = d;
  await d.go(1);
  const save = (c) => page.locator(`[data-testid=qb-save][data-id=${c}]`);
  const ask = (c) => page.locator(`[data-testid=qb-ask][data-id=${c}]`);
  assert.deepEqual(await values(page), ['A 72 new', 'B 72 new', 'C 40 old']);
  assert.equal(await hears(page), 'only 72');
  assert.deepEqual(await lines(page), ['save on 2, asked 1 | 1 of 9 | no “only 40” yet']);
  assert.equal(await page.getByTestId('qb-reset').isDisabled(), true);
  assert.equal(await save('A').getAttribute('aria-pressed'), 'true');
  assert.equal(await save('A').getAttribute('aria-label'), 'The save got to: A');
  assert.equal(await ask('C').getAttribute('aria-label'), 'The read asks: C');
  assert.equal(await page.getByTestId('qb-hears').getAttribute('aria-live'), 'polite');
  // nobody asked: said quietly, and not a try
  await ask('A').click();
  assert.equal(await hears(page), 'Nobody was asked.');
  assert.equal((await lines(page)).length, 1);
  // the copy without the save is asked, by keyboard: Space and Enter both work
  await ask('C').focus();
  await page.keyboard.press('Space');
  assert.equal(await hears(page), 'only 40');
  assert.equal(await ask('C').getAttribute('aria-pressed'), 'true');
  await page.getByTestId('desk-aha').filter({ hasText: 'Found a miss.' }).waitFor();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await hears(page), '72 and 40');
  await page.keyboard.press('Enter');
  assert.equal(await hears(page), 'only 40');
  assert.deepEqual(await lines(page), ['save on 2, asked 1 | 2 of 9 | only 40 in 1', 'save on 2, asked 2 | 1 of 9 | no “only 40” yet']);
  // all nine of two and two
  const state = { save: ['A', 'B'], ask: ['C'] };
  const set = async (which, want) => {
    const key = which === 'save' ? save : ask;
    for (const c of want) if (!state[which].includes(c)) { await key(c).click(); state[which].push(c); }
    for (const c of [...state[which]]) if (!want.includes(c)) { await key(c).click(); state[which].splice(state[which].indexOf(c), 1); }
  };
  const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C']];
  for (const s of pairs) for (const a of pairs) { await set('save', s); await set('ask', a); }
  assert.ok((await lines(page)).includes('save on 2, asked 2 | 9 of 9 | never only 40'), (await lines(page)).join('\n'));
  await page.getByTestId('desk-aha').filter({ hasText: 'Nine of nine.' }).waitFor();
  assert.doesNotMatch(await page.getByTestId('quorum-boxes').innerText(), /overlap|safe|R \+ W/i, 'the tool states no rule');
  for (const look of LOOKS) {
    await d.look(look);
    await d.check(`nine tried, ${look}`);
    assert.equal(await page.locator('.qb-copy[data-got]').count(), 2, 'what was tapped stays when the look changes');
  }
  await page.getByTestId('qb-reset').click();
  assert.deepEqual(await lines(page), ['save on 2, asked 1 | 1 of 9 | no “only 40” yet']);
  assert.equal(await hears(page), 'only 72');
  await d.end();
});

for (const [look, theme] of [['house', 'light'], ['code', 'dark']]) {
  test(`five copies with long names hold at 1280 by 720, ${look} ${theme}`, { timeout: 60000 }, async () => {
    const d = await open(look, theme, SIZES[0]);
    const { page } = d;
    await d.go(2);
    assert.equal(await hears(page), 'Nobody was asked.');
    await page.locator('[data-testid=qb-ask][data-id=Kochi]').click();
    assert.equal(await hears(page), 'only 1,040');
    assert.deepEqual(await lines(page), ['save on 0, asked 1 | 1 of 5 | only 1,040 in 1']);
    await d.check(`five copies, ${look}`);
    const wide = await page.locator('.d-tool-stage').evaluate((e) => e.scrollWidth - e.clientWidth);
    assert.ok(wide <= 1, `cut off at the side by ${wide}px`);
    await d.end();
  });
}
