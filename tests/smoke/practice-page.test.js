// A practice question on the desk, in both looks: a long program beside it can be read and run, code on a choice stays
// in its box and breaks at spaces, a count is one count, and a link opened too early leads somewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';
import { LOOKS } from './desk-open.js';

const app = useApp();
const SIZES = [{ width: 1280, height: 800 }, { width: 1440, height: 900 }];
const LONG = Array.from({ length: 30 }, (_, i) => `price_${i + 1} = ${i + 1}`).join('\n') + '\nprint(price_1)';
const PROGRAM = { id: 'p-long', kind: 'predict_output', prompt_md: 'The till runs this.\n\n```python\n' + LONG + '\n```\n\nWhat does it print?', answer: '1', solution_md: 'It prints 1.', hints: ['Read the last line.'] };
const CHOICE = { id: 'p-choice', kind: 'single', prompt_md: 'Staff start the program from different folders. Which line finds the file from every folder?', solution_md: 'The first.', hints: ['Where does a path start?'],
  options: [{ id: 'a', md: '`open(Path(__file__).parent / "rates" / "zones.txt", encoding="utf-8")`', correct: true },
    { id: 'b', md: '`open("/Users/you/Documents/parcels/rates/zones.txt", encoding="utf-8")`' }, { id: 'c', md: '`open(Path("rates") / "zones.txt", encoding="utf-8")`' }] };

// rows: [item, again]
async function practice(look, size, rows) {
  const got = await openScreen(app, 'dark', '?dev=1#/dev/run', { viewport: size, look });
  const { page } = got;
  await page.evaluate(async (rows) => {
    const { html, render, useState } = await import('./app/lib.js');
    const { DeskRun } = await import('./app/views/desk/task.js');
    const { courses } = (await import('./app/store.js')).getContent();
    const courseId = courses.ids[0], topic = Object.keys(courses.courses[courseId].course.placements)[0];
    const queue = rows.map(([item, again]) => ({ key: again ? `${item.id}:again` : item.id, item, again, topic, ctx: 'set', seed: 1 }));
    const Host = () => {
      const [at, go] = useState(0);
      window.__go = go;
      return html`<${DeskRun} courseId=${courseId} title="Practice" queue=${queue} at=${at} go=${go} answered=${{}} onAnswered=${() => {}} onDone=${() => {}} runRef="t" testid="run" />`;
    };
    const root = document.getElementById('app');
    render(null, root);
    render(html`<${Host} />`, root);
  }, rows);
  await page.locator('.d-page[data-item]').waitFor();
  return got;
}

for (const look of LOOKS) for (const size of SIZES) {
  test(`a long program beside a question, ${look} ${size.width}: it takes the room, Run stands above it and stays there`, async () => {
    const { page, errors, close } = await practice(look, size, [[PROGRAM]]);
    await page.locator('.d-desk[data-long]').waitFor({ timeout: 6000 });
    const at = () => page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { run: b('[data-testid=desk-run]'), code: b('.d-desk .CodeMirror'), desk: b('.d-desk') }; });
    const before = await at();
    assert.ok(before.run.bottom <= before.code.top + 2, 'Run is above the program');
    assert.ok(before.code.height > before.desk.height * 0.55, `the program has most of the desk before a run (${before.code.height} of ${before.desk.height})`);
    await page.evaluate(() => { document.querySelector('.d-page').dataset.end = 'ok'; });
    const after = await at();
    assert.deepEqual([after.run.x, after.run.y], [before.run.x, before.run.y], 'the button does not move from under the pointer');
    assert.ok(after.desk.bottom - after.code.bottom > 150, 'what it printed has room after a run');
    assert.deepEqual(errors, []);
    await close();
  });

  test(`code on a choice, ${look} ${size.width}: inside its box, and a short piece is not broken`, async () => {
    const { page, errors, close } = await practice(look, size, [[CHOICE]]);
    await page.locator('.d-option code').first().waitFor();
    const found = await page.evaluate(() => [...document.querySelectorAll('.d-option')].flatMap((o) => {
      const box = o.getBoundingClientRect(), code = o.querySelector('code'), text = code.textContent, wrong = [];
      const nodes = []; const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(), from = 0; n; from += n.length, n = walk.nextNode()) nodes.push([n, from]);
      const point = (i) => { const [n, from] = nodes.findLast(([, f]) => f <= i); return [n, i - from]; };
      if ([...code.getClientRects()].some((r) => r.right > box.right + 1)) wrong.push(`out of its box: ${text}`);
      for (const m of text.matchAll(/\S+/g)) {
        if (m[0].length > 36) continue;
        const r = document.createRange(); r.setStart(...point(m.index)); r.setEnd(...point(m.index + m[0].length - 1)); r.setEnd(r.endContainer, r.endOffset + 1);
        if (new Set([...r.getClientRects()].map((x) => Math.round(x.top / 8))).size > 1) wrong.push(`broken: ${m[0]}`);
      }
      return wrong;
    }));
    assert.deepEqual(found, []);
    assert.deepEqual(errors, []);
    await close();
  });
}

test('a question asked once more is not counted or listed twice, and the last page counts as a person would', async () => {
  const { page, errors, close } = await practice('code', SIZES[0], [[CHOICE], [PROGRAM], [CHOICE, true]]);
  await page.evaluate(() => window.__go(1));
  await page.locator('.d-page[data-item="p-long"]').waitFor();
  assert.match(await page.locator('.d-page').innerText(), /2 of 2/);
  assert.doesNotMatch(await page.locator('.d-page').innerText(), /3 tasks|of 3/);
  const said = await page.evaluate(async () => { const { allAnswered } = await import('./app/views/desk/paper.js'); return [allAnswered(1), allAnswered(2), allAnswered(3)]; });
  assert.deepEqual(said, ['The question is answered.', 'Both questions are answered.', 'All three questions are answered.']);
  assert.deepEqual(errors, []);
  await close();
});

test('a test result or a revision opened before any course was chosen leads somewhere', async () => {
  const { page, errors, close } = await openScreen(app, 'dark', '#/', {});
  for (const hash of ['#/revision/u1', '#/analysis/none', '#/test/none']) {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForTimeout(600);
    assert.ok((await page.locator('#app').innerText()).trim().length > 40, `${hash} is not a blank page`);
  }
  assert.deepEqual(errors, []);
  await close();
});
