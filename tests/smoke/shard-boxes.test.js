// The shard boxes on the lesson desk, in both looks: the rules, the sliding chips, the questions, tasks and keyboard.
// SHOTS=<folder> also saves pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const block = JSON.parse(readFileSync(new URL('../fixtures/shard-boxes/same-accounts.json', import.meta.url), 'utf8'));
const turn = JSON.parse(readFileSync(new URL('../fixtures/shard-boxes/sort-turn.json', import.meta.url), 'utf8')); // the lesson's own question
const range = (n, from = 0) => Array.from({ length: n }, (_, i) => String(from + i));
const slots = { type: 'visual', id: 'v-slots', widget: 'shard-boxes', title: 'Twelve slots, and a fourth machine', goal_md: 'Let D join.', alt: 'Twelve slots on machines.', tasks: [{ id: 't', prompt: 'Let D join.', when: { all: [{ var: 'rule', op: '==', value: 'after' }] }, aha_md: 'One from each.' }],
  params: { boxes: ['A', 'B', 'C', 'D'], box_word: 'machine', chip_word: 'slot', count_moves: true, chips: range(12),
    rules: [{ id: 'before', label: 'Before', how: 'Three machines, four slots each.', without: ['D'], holds: { A: range(4), B: range(4, 4), C: range(4, 8) } }, { id: 'after', label: 'After D joins', how: 'D takes one slot from each.', holds: { A: range(3), B: range(3, 4), C: range(3, 8), D: ['3', '7', '11'] } }] } };
const sized = { type: 'visual', id: 'v-load', widget: 'shard-boxes', title: 'Harbour moves', goal_md: 'Pin Harbour.', alt: 'Merchants on shards.', tasks: [{ id: 't', prompt: 'Pin it.', when: { all: [{ var: 'over', op: '==', value: 0 }] }, aha_md: 'Inside.' }],
  params: { boxes: ['1', '2', '3', '4', '5'], chip_word: 'merchant', limit: 3500, unit: 'sales a second', count_moves: true,
    chips: [{ id: 'harbour', label: 'Harbour', size: 1800 }, { id: 'a', label: 'A to F', size: 2700 }, { id: 'g', label: 'G to L', size: 2600 }, { id: 'm', label: 'M to R', size: 2900 }, { id: 's', label: 'S to Z', size: 2400 }, { id: 'o', label: 'others', size: 2600 }],
    rules: [{ id: 'hashed', label: 'Hashed', holds: { 1: ['harbour', 'a'], 2: ['g'], 3: ['m'], 4: ['s'], 5: ['o'] } }, { id: 'pinned', label: 'Harbour pinned', holds: { 1: ['a'], 2: ['g'], 3: ['m'], 4: ['s', 'o'], 5: ['harbour'] } }] } };
const screen = (id, title, b) => ({ id, title, md: 'Now ten accounts, 101 to 110, under each rule, with **Harbour as account 105**. (The hash results are made up.) Switch between the three and watch where the accounts go, then sort the requests.', blocks: [b] });
const TOPIC = { id: 'py-running-python', title: 'Shard boxes', status: 'drafted', size: 'small', screens: [{ ...screen('s-same', 'Ten accounts under three rules', block), turn }, screen('s-slots', 'Twelve slots', slots), screen('s-load', 'Harbour moves', sized)] };

const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const where = (page) => page.getByTestId('sb-chip').evaluateAll((all) => Object.fromEntries(all.map((e) => [e.dataset.chip, e.dataset.box])));
const says = (page) => page.getByTestId('sb-says').innerText();
const tool = (page) => page.locator('.d-tool-stage:visible');
const cut = (page) => tool(page).evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]);
const rule = (page, id) => page.locator(`[data-testid=sb-rule][data-id=${id}]:visible`);
const q = (page, id) => page.locator(`[data-testid=sb-question][data-id=${id}]:visible`);

test('rules, sliding chips, questions, tasks, keyboard and words, in both looks', { timeout: 120000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'dark', size: SIZES[0] });
  const { page } = d;
  await d.go(1);
  assert.equal((await where(page))['105'], '3');
  assert.match(await says(page), /Choose a question/);
  assert.equal(await page.getByTestId('sb-reset').isDisabled(), true);
  assert.equal(await page.locator('.sb-box[data-off]').count(), 1);
  await q(page, 'span').click();
  assert.equal(await says(page), 'Accounts 101 to 104: asks 2 of 5 shards (shard 1 and shard 2).');
  assert.equal(await page.locator('.sb-box[data-asked]').count(), 2);
  assert.equal(await page.locator('.sb-wire').count(), 2);
  assert.equal(await page.locator('.sb-chip.is-lit').count(), 4);
  await rule(page, 'hash').focus();
  await page.keyboard.press('Enter');
  assert.equal(await says(page), 'Accounts 101 to 104: asks 4 of 5 shards (shard 1, shard 2, shard 3 and shard 5).');
  assert.equal((await where(page))['101'], '3');
  await rule(page, 'directory').focus();
  await page.keyboard.press('Space');
  await page.getByTestId('desk-aha').filter({ hasText: '2 shards answer' }).waitFor();
  assert.equal(await page.locator('.sb-box[data-off]').count(), 0);
  await q(page, 'harbour').click();
  await page.getByTestId('desk-aha').filter({ hasText: 'Only the directory' }).waitFor();
  assert.match(await page.getByTestId('sb-placed').textContent(), /With a directory\. shard 1: 101, 106\..*shard 6: 105 \(Harbour\)\./);
  // a chip is a key: tab to it, press it, press it again
  const chip = page.locator('[data-testid=sb-chip][data-chip="107"]');
  assert.equal(await chip.getAttribute('aria-label'), 'account 107, on shard 4');
  await chip.focus();
  await page.keyboard.press('Enter');
  assert.equal(await says(page), 'Account 107 is on shard 4: 1 of 6 shards is asked.');
  await page.keyboard.press('Space');
  assert.match(await says(page), /Choose a question/);
  for (const look of LOOKS) {
    await d.look(look);
    await d.check(`directory, ${look}`);
    assert.equal((await where(page))['105'], '6', 'what was chosen stays when the look changes');
  }
  await page.getByTestId('sb-reset').click();
  assert.equal((await where(page))['105'], '3');
  await d.end();
});

test('the slide: chips move over time, and not at all with reduced motion', { timeout: 60000 }, async () => {
  for (const [motion, moving] of [['no-preference', true], ['reduce', false]]) {
    const d = await openDesk({ app, topic: TOPIC, look: 'code', theme: 'dark', motion });
    const { page } = d;
    await d.go(1);
    const x = () => page.locator('[data-testid=sb-chip][data-chip="101"]').evaluate((e) => e.getBoundingClientRect().x);
    const before = await x();
    await rule(page, 'hash').click();
    await page.waitForTimeout(250);
    const half = await x();
    await page.waitForTimeout(1500);
    const end = await x();
    assert.ok(end - before > 50, 'it moved');
    assert.equal(Math.abs(half - end) > 2, moving, `${motion}: ${before} ${half} ${end}`);
    await d.end();
  }
});

for (const size of [SIZES[1], { width: 1280, height: 800 }]) {
  for (const look of LOOKS) {
    for (const theme of ['dark', 'light']) {
      test(`nothing is cut off at ${size.width} by ${size.height}, ${look} ${theme}`, { timeout: 90000 }, async () => {
        const d = await openDesk({ app, topic: TOPIC, look, theme, size });
        const { page } = d;
        const name = `${look}-${theme}-${size.width}x${size.height}`;
        await d.go(1);
        await shot(page, `${name}-1-range`);
        await q(page, 'span').click();
        await rule(page, 'hash').click();
        await shot(page, `${name}-2-hash-asked`);
        await rule(page, 'directory').click();
        await q(page, 'harbour').click();
        await shot(page, `${name}-3-directory`);
        await d.check(`ten accounts, ${name}`);
        let over = await cut(page);
        assert.ok(over[0] <= 1 && over[1] <= 1, `ten accounts cut by ${over}`);
        await d.go(2);
        await rule(page, 'after').click();
        assert.equal(await page.getByTestId('sb-moved').filter({ visible: true }).innerText(), '3 of 12');
        await shot(page, `${name}-4-slots`);
        await d.check(`slots, ${name}`);
        over = await cut(page);
        assert.ok(over[0] <= 1 && over[1] <= 1, `slots cut by ${over}`);
        await d.go(3);
        assert.equal(await page.locator('.sb-box[data-over]:visible').count(), 1);
        await shot(page, `${name}-5-load`);
        await rule(page, 'pinned').click();
        await shot(page, `${name}-6-pinned`);
        await d.check(`load, ${name}`);
        await d.end();
      });
    }
  }
}
