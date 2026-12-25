// What stands beside a later question must be drawn there, not only named: each kind of thing, in both looks, at the
// size of a laptop, wherever it ends up (under the question, under the words, or in the box over the desk).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS } from './desk-open.js';

const app = useApp();
const pick = (id) => ({ type: 'turn', id, form: 'pick', prompt_md: 'How many are there?', spec: { options: [{ id: 'a', md: 'One' }, { id: 'b', md: 'Six' }], answer: 'b' }, explain_md: 'x' });
const KINDS = {
  lanes: { block: { type: 'visual', id: 'v-lanes', widget: 'lanes', title: 'One answer, kept for 300 s', goal_md: '', alt: 'A clock with a copy kept from 09:42 to 09:47.', tasks: [], params: { from: '09:41', to: '09:49', clock: true, lanes: [{ label: 'Copy', bars: [{ from: '09:42', to: '09:47', label: 'kept: 300 s', tone: 'watch' }] }, { label: 'Laptop', moments: [{ at: '09:44', label: 'asks' }] }] } }, drawn: '.ln-bar' },
  rows: { block: { type: 'visual', id: 'v-rows', widget: 'rows', title: 'Events, soonest first', goal_md: '', alt: 'Three events in order, the soonest first.', tasks: [], params: { row_word: 'event', lists: [{ rows: [{ id: 'e1', cells: ['event 1'] }, { id: 'e2', cells: ['event 2'] }, { id: 'e3', cells: ['event 3'] }] }] } }, drawn: '.d-tool-stage li, .d-tool-stage tr, .rw-row' },
  chart: { block: { type: 'diagram', id: 'dg-gauges', kind: 'chart', title: 'The busiest second', alt: 'Link 28.8%, app 7.4%, database 0.7%, all under the 70% ceiling.', spec: { type: 'bar', x: { label: 'Gauge', categories: ['Link', 'App', 'Database'] }, y: { label: 'Share', unit: '%', min: 0, max: 100 }, series: [{ label: 'At 40,000 users', values: [28.8, 7.4, 0.7] }] } }, drawn: '.dg-bar' },
  paper: { block: { type: 'paper', form: 'card', title: 'The card', lines: [{ id: 'f1', label: 'F1', md: 'Anyone pastes text and gets a link' }, { id: 'f2', label: 'F2', md: 'Anyone with the link reads it' }] }, drawn: '.d-sheet' },
  shards: { block: { type: 'visual', id: 'v-boxes', widget: 'shard-boxes', title: 'Six accounts', alt: 'Six accounts in three boxes.', goal_md: 'Look.', tasks: [], params: { boxes: ['1', '2', '3'], chips: ['101', '102', '103', '104', '105', '106'], rules: [{ id: 'range', label: 'By range', holds: { 1: ['101', '102'], 2: ['103', '104'], 3: ['105', '106'] } }, { id: 'hash', label: 'By hash', holds: { 1: ['101', '104'], 2: ['102', '105'], 3: ['103', '106'] } }] } }, drawn: '.gv-shards, [class^=sb-]' },
};
const TOPIC = { format: 'screens', screens: Object.entries(KINDS).flatMap(([k, v]) => [
  { id: `s-${k}`, title: `The ${k}`, md: 'Look at it.', blocks: [v.block] },
  { id: `s-${k}-ask`, title: `Asked beside the ${k}`, md: 'A question about it.', beside: `s-${k}`, turn: pick(`tn-${k}`) },
]) };

for (const look of LOOKS) {
  test(`${look}: what stands beside a question is drawn`, async () => {
    const d = await openDesk({ app, topic: TOPIC, look, theme: 'dark', size: { width: 1280, height: 800 } });
    const { page } = d;
    const wrong = [];
    for (const [i, [kind, v]] of Object.entries(KINDS).entries()) {
      await d.go(2 * i + 2);
      await page.waitForTimeout(500);
      const earlier = page.getByTestId('desk-earlier');
      // (a sheet keeps the right side and the question goes under the words)
      const at = kind === 'paper' ? 'right' : await earlier.getAttribute('data-at');
      if (at === 'link') { await page.getByTestId('desk-earlier-open').click(); await page.getByTestId('desk-earlier-over').waitFor(); await page.waitForTimeout(400); }
      // drawn: at least one part of it that is wide and high enough to be seen, inside the window
      const seen = await page.evaluate(([place, q]) => [...document.querySelectorAll(place + ' :is(' + q + ')')].filter((e) => { const r = e.getBoundingClientRect(); let box = e.parentElement, shown = true; while (box && box !== document.body) { const s = getComputedStyle(box), b = box.getBoundingClientRect(); if (s.overflowY !== 'visible' && b.height < 8) shown = false; box = box.parentElement; } return shown && r.width > 4 && r.height > 4; }).length, [at === 'right' ? '.d-page .d-desk' : '[data-testid=desk-earlier]', v.drawn]);
      if (process.env.ADHY_SHOTS) { console.log(look, kind, at, seen); await page.screenshot({ path: `${process.env.ADHY_SHOTS}/${kind}-${look}.png` }); }
      if (!seen) wrong.push(`${kind} (${at}): nothing of it is drawn`);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual(d.errors, []);
    await d.close();
  });
}
