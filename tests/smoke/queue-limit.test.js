// The queue's two bounds on the lesson desk, in both looks: the limit's line, what is refused, the workers held back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const release = { profile: [{ until: 60, rate: 300 }], arrivals: 8, job_s: 0.5, horizon: 1500, peak_word: 'the minute' };
const tool = (id, params, tasks = []) => ({ type: 'visual', id, widget: 'queue-sim', title: 'Release night', goal_md: 'Move a handle.', alt: 'Jobs waiting over time.', params, tasks });
const TOPIC = {
  id: 'py-running-python', title: 'Queue bounds', status: 'drafted', size: 'small',
  screens: [
    { id: 's-cap', title: 'The next step', blocks: [tool('v-cap', { ...release, workers: { value: 15, min: 5, max: 40 }, cap: 30 },
      [{ id: 't1', prompt: 'Set 30 workers.', when: { all: [{ var: 'held', op: '==', value: 30 }] }, aha_md: 'Same line.' }])] },
    { id: 's-limit', title: 'The bound', blocks: [tool('v-limit', { ...release, workers: 15, limit: { value: 18000, min: 6000, max: 18000, step: 12000 } })] },
    { id: 's-many', title: 'Very many', blocks: [tool('v-many', { ...release, workers: { value: 300, min: 30, max: 300, step: 30 }, cap: 30 })] },
  ],
};

test('a cap and a limit on the desk, in both looks, at both sizes', { timeout: 120000 }, async () => {
  for (const size of SIZES) {
    const d = await openDesk({ app, topic: TOPIC, look: LOOKS[0], theme: 'dark', size });
    const { page } = d;
    const sum = () => page.locator('.d-tool-sum').innerText();
    const read = (label) => page.locator('.d-tool').innerText().then((t) => t.replace(/\s+/g, ' ').match(new RegExp(`${label} ([\\d,.]+ (?:s|jobs|a second)|none)`))?.[1]);
    const slide = async (to) => { await page.getByRole('slider').first().focus(); await page.keyboard.press(to); };
    await d.go(1);
    const line = () => page.locator('.d-tool svg path').evaluateAll((all) => all.map((e) => e.getAttribute('d')).join(''));
    assert.equal(await page.locator('.d-crew-row i[data-held]').count(), 0);
    const before = await line();
    for (let i = 0; i < 15; i++) await slide('ArrowRight');
    assert.equal(await sum(), '30 workers could start 60 a second; the next step takes 30');
    assert.equal(await page.locator('.d-crew-row i[data-held]').count(), 15);
    assert.match(await page.getByTestId('desk-crew').innerText(), /15 workers can work · 15 held back by the next step/);
    await page.getByTestId('desk-aha').filter({ hasText: 'Same line.' }).waitFor();
    assert.ok(before && (await line()).length, 'the line is drawn');
    await d.both(`cap ${size.width}`);
    await d.go(2);
    assert.equal(await read('Refused: the queue was full'), 'none');
    await slide('Home');
    assert.equal(await read('Refused: the queue was full'), '10,200 jobs');
    assert.equal(await read('let in during the minute'), '200 s');
    assert.match(await page.locator('.d-graph-roof').textContent(), /full at 6,000/);
    assert.ok((await page.locator('.d-roof-full').getAttribute('d')).startsWith('M'));
    await d.both(`limit ${size.width}`);
    await d.go(3);
    assert.equal(await page.locator('.d-crew-bar').count(), 1);
    await d.both(`bar ${size.width}`);
    assert.deepEqual(d.errors, []);
    await d.end();
  }
});
