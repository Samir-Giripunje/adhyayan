// The charts of the lessons on a real screen: each value on its bar, limits with their names, letters that can be read
// and nothing on anything, in both looks; a bar and a chart that wait for the guess.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS } from './desk-open.js';

const app = useApp();
const chart = (id, spec, more = {}) => ({ type: 'diagram', id: `dg-${id}`, kind: 'chart', title: `Chart ${id}`, alt: 'A chart of a few values, described here.', spec, ...more });
const two = (series, more = {}) => ({ type: 'bar', x: { label: 'Plan', categories: ['12 servers', '13 servers'] }, y: { label: 'Share', unit: '%', min: 0, max: 120 }, series, ...more });
const BLOCKS = {
  limits: chart('limits', two([{ label: 'At the peak', values: [75, 69] }, { label: 'One lost', values: [100.3, 75] }], { markers: [{ y: 100, label: 'a server\'s limit' }, { y: 70, label: 'ceiling: 70%' }] })),
  before: chart('before', two([{ label: 'Before', values: [60, 90], before: true }, { label: 'After', values: [60, 5] }])),
  stacked: chart('stacked', { type: 'bar', stacked: true, lying: true, total: 43.8, rest: 'Left for three days', x: { label: 'Month', categories: ['So far'] }, y: { label: 'Bad minutes', unit: 'min', min: 0 }, series: [{ label: 'Release', values: [12] }, { label: 'Cards', values: [8] }, { label: 'Restart', values: [3.8] }], markers: [{ y: 23.8, label: 'spent: 23.8' }] }),
  ladder: chart('ladder', { type: 'bar', lying: true, scale: 'log', x: { label: 'What you do', categories: ['Memory: one value', 'Datacenter round trip', 'California to Netherlands'] }, y: { label: 'Figure', unit: 'ns', min: 10, max: 1e9 }, series: [{ label: 'Figure', values: [100, 500000, 150000000] }] }),
};
const turn = { type: 'turn', id: 'tn-g', form: 'pick', prompt_md: 'Which is under?', spec: { options: [{ id: 'a', md: 'twelve', why_md: 'No.', correct: false }, { id: 'b', md: 'thirteen', why_md: 'Yes.', correct: true }] } };
const wait = chart('wait', two([{ label: 'One lost', values: [82, 75] }], { annotations: [{ series: 0, x: 1, opens: 'answered' }] }));
const TOPIC = { title: 'Charts', screens: [
  ...Object.entries(BLOCKS).map(([id, block]) => ({ id: `s-${id}`, kind: 'explain', title: id, md: 'Words beside the chart.', blocks: [block] })),
  { id: 's-wait', kind: 'explain', title: 'wait', md: 'Guess first.', guess: true, turn, blocks: [wait] },
] };

// the letters of the drawing: their smallest size, and those that lie on each other or outside it
const letters = (page) => page.evaluate(() => {
  const svg = document.querySelector('.d-picture svg.dg-chart');
  const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
  const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim());
  const boxes = texts.map((t) => [t.textContent, t.getBoundingClientRect()]);
  const whole = svg.getBoundingClientRect();
  const bad = [];
  boxes.forEach(([a, r], i) => {
    if (r.left < whole.left - 1 || r.right > whole.right + 1) bad.push(`${a} outside`);
    for (const [b, q] of boxes.slice(i + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1.5 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 3) bad.push(`${a} on ${b}`);
  });
  return { min: Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize) * scale)), bad, texts: texts.map((t) => t.textContent) };
});

for (const look of LOOKS) {
  test(`charts on the desk, ${look}: values on bars, nothing on anything, letters of 12 px or more`, async () => {
    const d = await openDesk({ app, topic: TOPIC, look, theme: 'light', size: { width: 1280, height: 800 } });
    for (const [k, id] of Object.keys(BLOCKS).entries()) {
      await d.go(k + 1);
      const got = await letters(d.page);
      assert.deepEqual(got.bad, [], id);
      assert.ok(got.min >= 11.9, `${id}: ${got.min}`);
      const want = { limits: ['100.3%', 'ceiling: 70%'], before: ['was 90%', '5%'], stacked: ['of 43.8', '20', 'spent: 23.8'], ladder: ['100 ns', '0.5 ms', '150 ms'] }[id];
      for (const t of want) assert.ok(got.texts.some((x) => x.replace(/\s+/g, '') === t.replace(/\s+/g, '')), `${id} says ${t}: ${got.texts}`);
    }
    await d.go(5);
    assert.equal(await d.page.locator('.d-picture .dg-asleep').count(), 1);
    assert.ok(!(await letters(d.page)).texts.includes('75%'));
    await d.page.locator('.d-page button', { hasText: 'twelve' }).first().click();
    await d.page.locator('.d-page button', { hasText: 'See the answer' }).click();
    await d.page.waitForFunction(() => !document.querySelector('.d-picture .dg-asleep'));
    assert.ok((await letters(d.page)).texts.includes('75%'));
    await d.end();
  });
}
