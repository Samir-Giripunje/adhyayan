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

const TRACE = 'Traceback (most recent call last):\n' + Array.from({ length: 14 }, (_, i) => `  File "share.py", line ${i + 1}, in <module>\n    print(shares({"North": 1200, "South": 800, "East": 0}, "a long word to the edge"))`).join('\n') + '\nZeroDivisionError: division by zero';
const TRACED = { ...CHOICE, id: 'p-trace', prompt_md: 'On which line did Python stop?\n\nIt prints this:\n\n```error\n' + TRACE + '\n```' };
const BLOCKS = { ...CHOICE, id: 'p-blocks', prompt_md: 'Which loop stops with `RuntimeError`?', options: [{ id: 'a', md: '```python\nfor n in d:\n    del d[n]\n```', correct: true }, { id: 'b', md: '```python\nfor n in list(d):\n    del d[n]\n```' }] };
const PART = { ...CHOICE, id: 'p-part', prompt_md: 'Which line fills the gap?\n\n```python\ntotal = 0\nfor n in [1, 2]:\n    ???\n```' };

for (const look of LOOKS) {
  test(`a long traceback and blocks of code as choices, ${look}: nothing wraps, Check is in reach, no head on a choice`, async () => {
    const { page, errors, close } = await practice(look, SIZES[0], [[TRACED], [BLOCKS]]);
    const seen = () => page.evaluate(() => { const c = document.querySelector('[data-testid=runner-check]').getBoundingClientRect(), r = document.querySelector('.d-read').getBoundingClientRect(); return { in: c.bottom <= r.bottom + 1 && c.top >= r.top, wraps: [...document.querySelectorAll('.d-code[data-kind="error"] .d-l:first-child')].map((x) => getComputedStyle(x).whiteSpace) }; });
    assert.deepEqual(await seen(), { in: true, wraps: ['pre'] });
    await page.evaluate(() => window.__go(1));
    await page.locator('.d-page[data-item="p-blocks"]').waitFor();
    assert.equal(await page.locator('.d-option .code-bar').count(), 0);
    assert.equal(await page.locator('.d-option code').count(), 2);
    assert.equal(await page.locator('.d-page').evaluate((p) => p.querySelector('.d-scene')?.getClientRects().length || 0), look === 'code' ? 0 : 1, 'Code gives a question with nothing beside it the room');
    assert.deepEqual(errors, []);
    await close();
  });

  test(`a part of a program, ${look}: there to read, with no Run`, async () => {
    const { page, errors, close } = await practice(look, SIZES[0], [[PART]]);
    await page.locator('.d-desk[data-no-run] .CodeMirror').waitFor();
    assert.equal(await page.getByTestId('desk-run').count(), 0);
    assert.deepEqual(errors, []);
    await close();
  });
}

const scripts = ['A', 'B', 'C', 'D'];
const FOUR = { id: 'p-four', kind: 'multi', prompt_md: scripts.map((n) => `**Script ${n}**\n\n\`\`\`python\nprint("${n}")\nprint(x)\n\`\`\``).join('\n\n') + '\n\nWhich of them print before they stop?', solution_md: 'All.', hints: ['Read the first line.'],
  options: ['C', 'A', 'D', 'B'].map((n) => ({ id: n.toLowerCase(), md: `Script ${n}`, correct: true })) };
const SHORT = { id: 'p-short', kind: 'single', prompt_md: 'Which line catches it?\n\n```python\ntry:\n    {}["cake"]\n```', solution_md: 'The first.', hints: ['Which error?'],
  options: [{ id: 'a', md: '`except KeyError:`', correct: true }, { id: 'b', md: '`except ValueError:`' }] };

for (const look of LOOKS) {
  test(`four programs and a short one that cannot run, ${look}: names in their order, no links, no empty pane`, async () => {
    const { page, errors, close } = await practice(look, SIZES[0], [[FOUR], [SHORT]]);
    await page.locator('.d-option').first().waitFor();
    assert.deepEqual(await page.locator('.d-option').allInnerTexts(), scripts.map((n) => `Script ${n}`));
    assert.equal(await page.getByTestId('desk-over').count(), 0);
    await page.evaluate(() => window.__go(1));
    await page.locator('.d-page[data-item="p-short"] .CodeMirror').waitFor();
    await page.waitForTimeout(600);
    const at = await page.evaluate(() => { const b = (s) => document.querySelector(s)?.getBoundingClientRect(); return { code: b('.d-desk .d-text'), rest: b('.d-desk .d-scene-rest'), desk: b('.d-desk'), run: !!document.querySelector('[data-testid=desk-run]') }; });
    assert.equal(at.run, false);
    assert.ok(at.code.height < 160, `the program is as high as its lines (${at.code.height})`);
    assert.ok(at.rest?.height > at.desk.height * 0.6, 'the look has the rest of the desk');
    assert.deepEqual(errors, []);
    await close();
  });
}

const LEAD = { id: 'p-lead', kind: 'single', prompt_md: 'A script loops over days, and for each day an inner loop goes through the hours of that day. The inner loop runs `break` on hour 9 of day 1. What happens next?', solution_md: 'The first.', hints: ['Which loop?'],
  options: [{ id: 'a', md: 'The outer loop goes on', correct: true }, { id: 'b', md: 'Both loops end' }] };
const TESTS = { id: 'p-tests', kind: 'single', prompt_md: 'How many tests does pytest collect from this file?\n\n`test_bikes.py`:\n\n```python\ndef test_price():\n    pass\n\n\ndef check_late():\n    pass\n```', solution_md: 'One.', hints: ['Which names?'],
  options: [{ id: 'a', md: '1', correct: true }, { id: 'b', md: '2' }] };
const TWO = { id: 'p-two', kind: 'predict_output', prompt_md: 'You run `python3 use.py`. What does it print?\n\n```python bench.py\nprint("bench")\n\n\nprint("done")\n```\n\n```python use.py\nimport bench\n```', answer: 'bench', solution_md: 'Both lines.', hints: ['Import runs it.'] };

for (const look of LOOKS) {
  test(`a question with no heading, a file of tests, two files, ${look}`, async () => {
    const { page, errors, close } = await practice(look, SIZES[1], [[LEAD], [TESTS], [TWO]]);
    await page.locator('.d-lead').waitFor();
    assert.equal(await page.locator('.d-lead[data-place="guess"]').count(), 1, 'the guide stands by the first words');
    const sizes = await page.evaluate(() => [getComputedStyle(document.querySelector('.d-lead p')).fontSize, getComputedStyle(document.querySelector('.d-option')).fontSize].map(parseFloat));
    assert.ok(sizes[0] > sizes[1], `the first words lead (${sizes})`);
    assert.equal(await page.locator('.d-ways[data-held]').count(), 0, 'no ground behind the row where nothing passes under it');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.d-ways')).backgroundColor), 'rgba(0, 0, 0, 0)');
    await page.evaluate(() => window.__go(1));
    await page.locator('.d-page[data-item="p-tests"] .CodeMirror').waitFor();
    assert.match(await page.locator('.d-desk').innerText(), /test_bikes\.py/);
    assert.equal(await page.getByTestId('desk-run').count(), 0);
    await page.evaluate(() => window.__go(2));
    await page.locator('.d-page[data-item="p-two"] .d-pieces .d-code').first().waitFor();
    const two = await page.evaluate(() => [...document.querySelectorAll('.d-pieces .d-code')].map((c) => ({ name: c.querySelector('.d-code-name').textContent, width: c.querySelector('pre').getBoundingClientRect().width, lines: c.querySelectorAll('.d-l').length })));
    assert.deepEqual(two.map((c) => c.name), ['bench.py', 'use.py']);
    assert.equal(two[0].width, two[1].width, 'two files are drawn as equals');
    assert.equal(two[0].lines, 4, 'the blank lines of a program stay');
    assert.deepEqual(errors, []);
    await close();
  });
}
