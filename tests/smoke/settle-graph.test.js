// A page that measures itself comes to rest at every size (the state chart with a question that froze it), and the graph
// tool is walked with the mouse and the keys, in both looks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readJson, useApp } from './harness.js';
import { openDesk } from './desk-open.js';

const app = useApp();
const TOPIC = {
  ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: JSON.parse(readFileSync(new URL('../fixtures/desk/settle-graph.json', import.meta.url))).screens,
};
const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: the page does not answer`)), ms).unref())]);
// how often the page changes in half a second, once it has had time to lay itself out
const changes = (page) => page.evaluate(() => new Promise((done) => setTimeout(() => {
  let n = 0;
  const o = new MutationObserver((m) => { n += m.filter((x) => !(x.target.nodeType === 1 ? x.target : x.target.parentElement)?.closest('.d-guide')).length; });
  o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  setTimeout(() => { o.disconnect(); done(n); }, 500);
}, 300)));

for (const look of ['code', 'house']) {
  test(`${look}: a chart drawn left to right with a question comes to rest at every size`, { timeout: 120000 }, async () => {
    const d = await within(openDesk({ app, topic: TOPIC, look, theme: 'dark', size: { width: 1280, height: 800 } }), 40000, 'open');
    const { page } = d;
    await within(d.go(1), 15000, 'the screen');
    const sizes = [[1280, 800], [1366, 768], [1440, 900], ...[720, 740, 760, 780, 790, 800, 810, 820, 840, 860].map((h) => [1280, h])];
    for (const [width, height] of sizes) {
      await within(page.setViewportSize({ width, height }), 6000, `${width}x${height}`);
      assert.equal(await within(changes(page), 6000, `${width}x${height}`), 0, `${width}x${height}: the page keeps changing`);
    }
    await d.end();
  });

  test(`${look}: the graph is walked by mouse and keys`, { timeout: 90000 }, async () => {
    const d = await openDesk({ app, topic: TOPIC, look, theme: 'dark', size: { width: 1280, height: 800 } });
    const { page } = d;
    await d.go(2);
    const node = (id) => page.locator(`.d-walk-node[data-node="${id}"]`);
    const is = (id) => node(id).getAttribute('data-is');
    await node('nia').click();
    assert.deepEqual([await is('nia'), await is('omar'), await is('lena'), await is('raj')], ['here', 'next', 'next', null]);
    await node('omar').focus();
    await page.keyboard.press('Enter');
    await node('raj').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.d-walk-edge[data-is="walked"]').count(), 2);
    assert.match(await page.locator('.d-walk-says').innerText(), /On Raj\. Its arrows lead to Nia and Asha Rao\./);
    await d.both('walked');
    await node('asha').click();
    await page.getByTestId('desk-aha').waitFor();
    // every name is read at 12 px or more, and no arrow runs over one
    const seen = await page.evaluate(() => {
      const svg = document.querySelector('.d-walk svg'), k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      const boxes = [...svg.querySelectorAll('.d-walk-name')].map((t) => t.getBoundingClientRect());
      const over = [...svg.querySelectorAll('.d-walk-edge path')].flatMap((p) => Array.from({ length: 50 }, (_, i) => p.getPointAtLength((p.getTotalLength() * i) / 49).matrixTransform(p.getScreenCTM()))).filter((q) => boxes.some((b) => q.x > b.left && q.x < b.right && q.y > b.top && q.y < b.bottom)).length;
      return { size: Math.min(...[...svg.querySelectorAll('.d-walk-name')].map((t) => parseFloat(getComputedStyle(t).fontSize) * k)), over, wide: svg.getBoundingClientRect().width / document.querySelector('.d-walk').getBoundingClientRect().width };
    });
    assert.ok(seen.size >= 12 && seen.over === 0 && seen.wide > 0.85, JSON.stringify(seen));
    await page.getByTestId('desk-walk-again').click();
    assert.equal(await page.locator('.d-walk-node[data-is="here"]').count(), 0);
    await d.end();
  });
}
