// The unit's page shows the lessons beside the way and the unit's opening. A table beside a picture takes a tab. Words
// too long to leave the question in sight put it under the drawing. A chart written into a text is drawn or said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen, asWritten, assertLayout } from './harness.js';
import { guarded } from './desk-open.js';

const app = useApp();
const LOOKS = ['house', 'code'];
const drawing = {
  type: 'diagram', id: 'dg-shop', kind: 'architecture', title: 'The sheet', alt: 'The phone sends the order to the server, which saves it in the database.',
  spec: { nodes: [{ id: 'p', type: 'user', label: 'Phone' }, { id: 's', type: 'server', label: 'Server' }, { id: 'd', type: 'db', label: 'Database' }], edges: [{ from: 'p', to: 's', label: 'order' }, { from: 's', to: 'd', label: 'save' }] },
};
// a sheet of many boxes: pressed into what a question under it would leave, its arrows would run through them
const sheet = {
  type: 'diagram', id: 'dg-big', kind: 'architecture', title: 'The big sheet', alt: 'The phone orders from the server, which keeps the photo, charges the card and saves the order. A helper reads new orders, fetches the photo, prints a ticket and sends a text.',
  spec: { nodes: ['Phone', 'Server', 'Photos', 'Card', 'Database', 'Helper', 'Printer', 'Texts'].map((label) => ({ id: label, type: 'service', label })), edges: [['Phone', 'Server'], ['Server', 'Photos'], ['Server', 'Card'], ['Server', 'Database'], ['Helper', 'Database'], ['Helper', 'Photos'], ['Helper', 'Printer'], ['Helper', 'Texts']].map(([from, to]) => ({ from, to, label: 'ask' })) },
};
const long = Array.from({ length: 9 }, (_, i) => `Paragraph ${i + 1}: the shop takes orders for cakes, keeps a photo of each and prints a ticket for the baker before dawn.`).join('\n\n');
const table = { type: 'compare', title: 'What the team wrote', columns: ['Part', 'If it stops'], rows: [['Server', 'no orders'], ['Database', 'no orders'], ['Phone', 'one customer']] };
const pick = (id) => ({ type: 'turn', id, form: 'pick', prompt_md: 'What do you do first?', spec: { options: [{ id: 'a', md: 'Ask who saves the order', correct: true }, { id: 'b', md: 'Buy a second server' }, { id: 'c', md: 'Wait for the weekend' }] } });
const TOPIC = {
  ...readJson('atlas/topics/sd-dns/topic.json'), format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: [
    { id: 's-table', title: 'Picture and table', md: 'Read the sheet and the notes.', blocks: [drawing, table], turn: pick('tn-table') },
    { id: 's-long', title: 'A long case', md: long, blocks: [drawing], turn: pick('tn-long') },
    { id: 's-short', title: 'A short case', md: 'The shop takes orders.', blocks: [drawing], turn: pick('tn-short') },
    { id: 's-big', title: 'A big sheet', md: long, blocks: [sheet], turn: pick('tn-big') },
    { id: 's-charts', title: 'Charts in words', md: 'Both ways:\n\n```mermaid\nflowchart LR\n  A[Reader] <--> B[Cache]\n```\n\nAnd in turn:\n\n```mermaid\nsequenceDiagram\n  Worker->>Queue: take a job\n```' },
  ],
};
const open = async (stop, look, viewport) => guarded(await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/${stop}`, { viewport, look, setup: (c) => c.route(`**/atlas/topics/${TOPIC.id}/topic.json`, (r) => r.fulfill({ json: TOPIC })) }));
const inView = (loc) => loc.evaluate((e) => { const b = e.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; });

for (const look of LOOKS) {
  test(`${look}: the unit's page offers the lessons beside the way, and says where the unit starts until it is begun`, async () => {
    const UNIT = 'sd-u0-request-path';
    const file = readJson(`courses/system-design/units/${UNIT}.json`);
    // one extra lesson has the course's line, as some units of the full course give theirs
    const lined = { ...file, topics: file.topics.map((t) => (t.id === 'sd-client-server' ? { ...t, line: 'Who asks, and who answers.' } : t)) };
    const setup = async (c) => { await asWritten()(c); await c.route(`**/courses/system-design/units/${UNIT}.json`, (r) => r.fulfill({ json: lined })); };
    const s = await openScreen(app, 'dark', `#/c/system-design/u/${UNIT}`, { viewport: { width: 1280, height: 800 }, look, setup });
    const { page } = s;
    await page.locator('.lk-lamps li[data-kind="extra"]').first().waitFor();
    const rows = await page.locator('.lk-lamps li').evaluateAll((els) => els.map((e) => ({ kind: e.dataset.kind, mark: e.dataset.mark, id: e.querySelector('[data-row]').dataset.row, note: e.querySelector('.lk-note')?.textContent })));
    const extras = rows.filter((r) => r.kind === 'extra');
    assert.deepEqual(extras.map((r) => r.id), ['extra:sd-client-server', 'extra:sd-tcp-udp', 'extra:sd-https-tls']);
    assert.deepEqual([...new Set(extras.map((r) => `${r.mark} ${r.note}`))], ['· Extra, if you like']);
    assert.equal(rows[0].id, 'extra:sd-client-server', 'each stands where the unit has it');
    assert.equal(rows[rows.findIndex((r) => r.id === 'extra:sd-tcp-udp') - 1].id, 'lesson:sd-ip-addresses');
    assert.deepEqual(rows.filter((r) => r.kind === 'lesson').map((r) => r.mark).slice(0, 2), ['1', '2'], 'the numbers of the way are as before');
    assert.match(await page.getByTestId('unit-opening').innerText(), new RegExp(file.bench.description.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await assertLayout(page, `unit, ${look}`);
    // an extra row has a note and the course's line at once: neither may print over the other or over the title
    const clashes = await page.locator('.lk-lamps li[data-kind="extra"] .lk-row').evaluateAll((els) => els.flatMap((e) => {
      // line by line: the box around a title that wraps also covers what follows it on its last line
      const parts = [...e.querySelectorAll('.lk-text > *')].map((x) => [x.textContent, [...x.getClientRects()].filter((b) => b.width > 1 && b.height > 1)]);
      const over = (p, q) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1;
      return parts.flatMap(([a, ps], i) => parts.slice(i + 1).filter(([, qs]) => ps.some((p) => qs.some((q) => over(p, q)))).map(([b]) => `${a} / ${b}`));
    }));
    assert.deepEqual(clashes, []);
    await page.locator('[data-row="extra:sd-client-server"]').click();
    await page.waitForFunction(() => location.hash.includes('/t/sd-client-server'));
    assert.deepEqual(s.errors.filter((e) => !/status of 404/.test(e)), []);
    await s.close();
  });

  test(`${look}: a table beside a picture takes a tab of its own, and the words keep the question`, async () => {
    const d = await open(1, look, { width: 1440, height: 900 });
    const { page } = d;
    await page.locator('.d-read .d-question').waitFor();
    assert.equal(await page.locator('.d-read table').count(), 0);
    await page.getByRole('tab', { name: 'What the team wrote' }).click();
    await page.getByTestId('desk-table').locator('table').waitFor();
    assert.deepEqual(d.errors, []);
    await d.close();
  });

  test(`${look}: under long words the question stands under the drawing, both in sight; under short ones it stays`, async () => {
    const d = await open(2, look, { width: 1280, height: 800 });
    const { page } = d;
    const under = page.getByTestId('desk-under-picture');
    await under.locator('.d-question').waitFor();
    assert.equal(await page.locator('.d-read .d-question').count(), 0);
    assert.ok(await inView(under.locator('.d-question').getByText('What do you do first?')));
    assert.ok(await inView(page.locator('.d-desk svg').first()));
    await d.check(`question under the drawing, ${look}`);
    await page.evaluate((id) => { location.hash = `#/c/system-design/t/${id}/3`; }, TOPIC.id);
    await page.locator('.d-read .d-question').waitFor();
    assert.equal(await under.count(), 0);
    assert.deepEqual(d.errors, []);
    await d.close();
  });

  test(`${look}: a sheet that a question under it would cramp keeps its height, and the words scroll with the question`, async () => {
    const d = await open(4, look, { width: 1280, height: 800 });
    const { page } = d;
    await page.locator('.d-read .d-question').waitFor();
    await page.locator('.d-desk svg.dg-svg').waitFor();
    assert.equal(await page.getByTestId('desk-under-picture').count(), 0);
    assert.ok(await page.locator('.d-read').evaluate((e) => e.scrollHeight > e.clientHeight), 'the words and the question scroll');
    assert.deepEqual(d.errors, []);
    await d.close();
  });

  test(`${look}: a chart written into a lesson is drawn, or said in sentences, never shown as its source`, async () => {
    const d = await open(5, look, { width: 1280, height: 800 });
    const { page } = d;
    await page.locator('.d-read').getByText('Worker → Queue: take a job').waitFor();
    assert.equal(await page.locator('.d-read .d-drawing svg').count(), 1, 'the two-way chart is drawn');
    assert.doesNotMatch(await page.locator('.d-read').innerText(), /sequenceDiagram|flowchart|<-->|->>/);
    assert.deepEqual(d.errors, []);
    await d.close();
  });
}
