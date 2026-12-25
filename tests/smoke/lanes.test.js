// Lanes on the lesson desk, in both looks: stepping, switching sets, moving a time by keys and by pointer, what waits for
// the answer, standing beside a later screen, and that no letter is small and no name lies on another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const lanes = (id, params, tasks = [], extra = {}) => ({ type: 'visual', id: `v-${id}`, widget: 'lanes', title: 'On one clock', goal_md: 'Look.', alt: 'Lanes on one clock with bars and moments.', params, tasks, ...extra });
const lane = (label, bars = [], moments = []) => ({ label, bars, moments });
const STEPS = lanes('steps', {
  from: 0, to: 8, unit: 's', lanes: [lane('A'), lane('B')], steps: ['one', 'two'],
  sets: [{ label: 'Round robin', lanes: [lane('A', [{ from: 0, to: 0.02, label: '1', step: 1 }]), lane('B', [{ from: 1, to: 7, label: 'the export, 6 s', step: 2 }])], says: 'B holds it.' },
    { label: 'Least connections', lanes: [lane('A', [{ from: 0, to: 0.02, label: '1', step: 1 }, { from: 2, to: 2.02, label: '2', step: 2 }]), lane('B')] }],
}, [{ id: 't1', prompt: 'Walk it.', when: { all: [{ var: 'step', op: '>=', value: 2 }] }, aha_md: 'Walked.' }]);
const PROBE = lanes('probe', {
  from: 95, to: 150, unit: 's', lanes: [lane('Instance', [{ from: 95, to: 'probe', label: 'running' }], [{ at: 100, label: 'last renewal' }]), lane('Copy', [{ from: 95, to: 144, label: 'lists it' }], [{ at: 144, label: 'copies again' }])],
  spans: [{ from: 'probe', to: 144, label: 'still called for {length}' }], lines: [{ at: 130, label: 'dropped' }],
  probe: { label: 'crash at', lane: 'Instance', start: 107, from: 100, to: 110, every: 1, says: [{ from: 100, to: 105, md: 'Early.' }, { from: 105, to: 110, md: 'Late.' }] },
});
const WAITS = lanes('waits', { from: 0, to: 10, unit: 's', lanes: [lane('A', [{ from: 0, to: 6, label: 'kept' }, { from: 6, to: 10, label: 'the answer', opens: 'answered' }], [{ at: 3, label: 'reload', opens: 'answered' }])] });
const OWN = lanes('own', { from: 0, to: 80, unit: 'ms', sets: [{ label: 'six', lanes: [1, 2, 3, 4, 5, 6].map((n) => lane(`Connection ${n}`, [{ from: 0, to: 40, label: `${n}` }])) }, { label: 'one', lanes: [lane('One connection', [{ from: 0, to: 40, label: 'all' }])] }], lines: [{ at: 40, label: 'all in' }] }, [], { opens: 'answered' });
const TOPIC = {
  id: 'py-running-python', title: 'Lanes', status: 'drafted', size: 'small',
  screens: [
    { id: 's-steps', title: 'Stepped', blocks: [STEPS] },
    { id: 's-probe', title: 'Moved', md: 'Move the crash.', blocks: [PROBE] },
    { id: 's-beside', title: 'Beside', md: 'The same picture stands on.', beside: 's-probe', blocks: [] },
    { id: 's-waits', title: 'Waiting', blocks: [WAITS], guess: true, turn: { type: 'turn', id: 'tn-w', form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'This', correct: true }, { id: 'b', md: 'That' }] } } },
    { id: 's-own', title: 'Own lanes', blocks: [OWN], guess: true, turn: { type: 'turn', id: 'tn-o', form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'This', correct: true }, { id: 'b', md: 'That' }] } } },
  ],
};

// letters under 12 px, and names that lie on each other
const faults = (page) => page.evaluate(() => {
  const root = document.querySelector('.d-tool:not([hidden]) .ln');
  const texts = [...root.querySelectorAll('.ln-name, .ln-ticks span, .ln-bar span, .ln-after, .ln-label, .ln-headname, .ln-span span, .ln-grip, .ln-axis')];
  const small = texts.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent);
  const boxes = texts.filter((e) => e.textContent.trim()).map((e) => ({ t: e.textContent.trim(), r: e.getBoundingClientRect() }));
  const over = [];
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 3) over.push(`${a.t} / ${b.t}`);
  }));
  const stage = root.querySelector('.ln-stage');
  return { small, over, wide: stage.scrollWidth - stage.clientWidth };
});
const clean = async (page, what) => assert.deepEqual(await faults(page), { small: [], over: [], wide: 0 }, what);
const bars = (page) => page.locator('.d-tool:not([hidden]) .ln-bar').count();

test('stepping and switching sets, in both looks', { timeout: 90000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'dark', size: SIZES[0] });
  const { page } = d;
  await d.go(1);
  assert.equal(await bars(page), 0);
  assert.equal(await page.getByTestId('ln-back').isDisabled(), true);
  await page.getByTestId('ln-next').click();
  assert.equal(await bars(page), 1);
  assert.equal(await page.getByTestId('ln-said').innerText(), 'one');
  await page.getByTestId('ln-next').focus();
  await page.keyboard.press('Enter');
  assert.equal(await bars(page), 2);
  assert.equal(await page.getByTestId('ln-said').innerText(), 'two B holds it.');
  await page.getByTestId('desk-aha').filter({ hasText: 'Walked.' }).waitFor();
  const set = page.getByTestId('ln-set');
  await set.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await set.nth(1).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByTestId('ln-said').innerText(), 'two');
  await page.locator('.ln-words summary').click();
  assert.match(await page.locator('.ln-words ul').innerText(), /A: 1, from 0 s to 0\.02 s/);
  for (const look of LOOKS) { await d.look(look); await clean(page, look); await d.check(`stepped, ${look}`); }
  await d.end();
});

test('moving the crash by keys and by pointer, and the same picture beside the next screen', { timeout: 90000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'code', theme: 'light', size: SIZES[1] });
  const { page } = d;
  await d.go(2);
  const grip = page.getByTestId('ln-probe'), span = page.locator('.ln-span span'), said = page.getByTestId('ln-said');
  assert.equal(await grip.getAttribute('aria-valuetext'), '107 s');
  assert.equal(await span.innerText(), 'still called for 37 s');
  assert.equal(await said.innerText(), 'Late.');
  await grip.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  assert.equal(await grip.getAttribute('aria-valuenow'), '104');
  assert.equal(await said.innerText(), 'Early.');
  assert.equal(await span.innerText(), 'still called for 40 s');
  await page.keyboard.press('End');
  assert.equal(await grip.getAttribute('aria-valuenow'), '110');
  const box = await page.locator('.ln-plot').boundingBox();
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  assert.equal(await grip.getAttribute('aria-valuenow'), '100', 'a click before the stretch stops at its start');
  for (const look of LOOKS) { await d.look(look); await clean(page, look); await d.check(`moved, ${look}`); }
  await d.go(3);
  assert.equal(await page.getByTestId('desk-from').count(), 1);
  assert.equal(await page.getByTestId('ln-probe').getAttribute('aria-valuenow'), '107');
  await clean(page, 'beside');
  await d.end();
});

test('what waits for the answer stays back until the guess is made', { timeout: 90000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'house', theme: 'light', size: SIZES[0] });
  const { page } = d;
  await d.go(4);
  assert.equal(await bars(page), 1);
  assert.doesNotMatch(await page.getByTestId('lanes').innerText(), /reload|the answer/);
  await page.getByText('This', { exact: true }).click();
  await page.getByTestId('guess-lock').click();
  await page.locator('.d-tool .ln-bar').nth(1).waitFor();
  assert.equal(await bars(page), 2);
  assert.match(await page.getByTestId('lanes').innerText(), /reload/);
  await clean(page, 'opened');
  await d.end();
});

test('a picture that waited fills its room, and versions may have lanes of their own', { timeout: 90000 }, async () => {
  const d = await openDesk({ app, topic: TOPIC, look: 'code', theme: 'dark', size: SIZES[0] });
  const { page } = d;
  await d.go(5);
  assert.equal(await page.getByTestId('lanes').count(), 0);
  await page.getByText('This', { exact: true }).click();
  await page.getByTestId('guess-lock').click();
  await page.getByTestId('lanes').waitFor();
  const tall = () => page.locator('.ln-stage').evaluate((e) => e.scrollHeight - e.clientHeight);
  assert.equal(await bars(page), 6);
  assert.equal(await tall(), 0);
  await page.getByTestId('ln-set').nth(1).click();
  assert.deepEqual(await page.locator('.ln-name').allInnerTexts(), ['One connection']);
  assert.equal(await tall(), 0);
  await clean(page, 'one lane');
  await d.end();
});
