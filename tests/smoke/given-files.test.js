// Given files (app/core/given.js) in the app: in a lesson cell and in a code task they stand above the editor, folded,
// read only; the learner's program finds them when it runs, and nothing of them stays for the next run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const SHOP = { name: 'shop.py', code: 'seen = []\n\n\ndef price(name):\n    seen.append(name)\n    return {"tea": 30}[name]\n', note_md: 'The shop\'s own code.' };
const PRICES = { name: 'prices.csv', code: 'item,price\nrice,62\n', note_md: 'The shop list.' };
const CODE = 'import shop\nprint(shop.price("tea"), len(shop.seen), open("prices.csv").readlines()[1].strip())\nshop.price("salt")';
const serve = (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (route) => {
  const t = demoTopic(flowLesson());
  const walk = (o) => { if (o && typeof o === 'object') { if (o.id === 'cc-backup') Object.assign(o, { code: CODE, given: [SHOP, PRICES] }); Object.values(o).forEach(walk); } };
  walk(t);
  return route.fulfill({ json: t });
});

test('a lesson cell shows its given files, folded and read only, and the program runs with them, fresh each time', async () => {
  const s = await openScreen(app, 'light', ROUTE, { old: true, setup: serve, viewport: { width: 1440, height: 900 } });
  const { page } = s;
  try {
    await page.locator('[data-testid="lesson"][data-flow]').waitFor();
    await page.getByTestId('guess-skip').first().click();
    await page.getByTestId('flow-continue').click();
    const cell = page.locator('[data-testid="code-cell"][data-cell="cc-backup"]');
    const files = cell.getByTestId('given-file');
    assert.deepEqual(await files.evaluateAll((els) => els.map((e) => e.dataset.given)), ['shop.py', 'prices.csv']);
    assert.match(await cell.getByTestId('given-files').innerText(), /shop\.py\s*· 6 lines · read only[\s\S]*The shop's own code\./);
    assert.equal(await cell.locator('.given pre').count(), 0, 'folded at first');
    assert.match(await cell.getByTestId('yours-heading').innerText(), /The program · main\.py/);
    await files.first().getByTestId('given-toggle').click();
    await cell.locator('.given pre').waitFor();
    assert.equal((await cell.locator('.given pre').innerText()).trimEnd(), SHOP.code.trimEnd());
    assert.ok(await cell.locator('.given pre .cm-keyword').count() > 0, 'coloured as code');
    assert.equal(await cell.locator('.given .CodeMirror, .given textarea, .given [contenteditable="true"]').count(), 0, 'nothing to type in');
    await files.first().getByTestId('given-toggle').click();
    assert.equal(await cell.locator('.given pre').count(), 0, 'folds again');
    for (const run of [1, 2]) {
      await cell.getByTestId('cell-run').click();
      await cell.getByTestId('cell-traceback').waitFor({ timeout: 90000 });
      await page.waitForFunction(() => document.querySelector('[data-cell="cc-backup"] [data-testid="cell-output"]:not([data-state="starting"])'));
      assert.match(await cell.getByTestId('cell-stdout').innerText(), /^30 1 rice,62/, `run ${run}`);
      const tb = await cell.getByTestId('cell-traceback').innerText();
      assert.match(tb, /File "main\.py", line 3[\s\S]*File "shop\.py", line 6, in price[\s\S]*KeyError: 'salt'/, tb);
      assert.doesNotMatch(tb, /adhy-given|\/tmp/);
    }
    const next = await page.evaluate(async () => (await import('/app/runner.js')).runPython({ code: 'import os\nprint(os.path.exists("prices.csv"))\nimport shop', tests: [] }));
    assert.equal(next.stdout, 'False\n');
    assert.equal(next.error.type, 'ModuleNotFoundError');
    await page.getByTestId('flow-show-all').click();
    await cell.locator('.given pre').first().waitFor();
    assert.equal(await cell.locator('.given pre').count(), 2, 'the whole lesson: every file open');
    assert.match(await page.getByTestId('lesson').innerText(), /item,price/);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('a code task shows its given files above the editor and runs with them', async () => {
  const { progress, c } = walkedProgress({ until: (E) => E.topics['emb-cosine']?.studiedDay != null });
  const setup = (context) => context.route('**/atlas/topics/emb-cosine/items.json', async (route) => {
    const items = await (await route.fetch()).json();
    for (const x of items) if (x.class === 'code') x.given = [SHOP];
    return route.fulfill({ json: items });
  });
  const s = await openWith(app, 'dark', `#/c/${EMB}/u/${c.model.info['emb-cosine'].unit}/lab`, progress, { setup });
  try {
    const card = s.page.getByTestId('lab-code').first();
    await card.locator('.CodeMirror').waitFor({ timeout: WAIT_MS });
    const file = await card.getByTestId('given-file').boundingBox(), editor = await card.locator('.CodeMirror').boundingBox();
    assert.ok(file.y + file.height <= editor.y, 'the given file stands above the editor');
    assert.match(await card.getByTestId('yours-heading').innerText(), /Your code[\s\S]*you change this one/);
    await card.locator('.CodeMirror').evaluate((el) => el.CodeMirror.setValue('import shop\nprint("price", shop.price("tea"))'));
    await card.getByTestId('code-run').click();
    await card.getByTestId('code-result').waitFor({ timeout: 120000 });
    assert.match(await card.getByTestId('cell-stdout').innerText(), /price 30/);
    assert.deepEqual(s.errors, []);
  } finally { await s.close(); }
});

test('a package: the given program imports the learner’s file in its folder, a mistake shows as that program’s traceback, and the tests read the module anew', async () => {
  const s = await openScreen(app, 'light', '#/');
  try {
    const got = await s.page.evaluate(async () => {
      const { runPython } = await import('./app/runner.js');
      const given = [{ name: 'stall/money.py', code: 'def label(paise):\n    return f"{paise / 100:.2f}"\n' }, { name: 'till.py', code: 'from stall.receipt import total\n\nprint(total([1250, 2000]))\n' }];
      const tests = [{ id: 'sum', code: 'from stall.receipt import total\nassert total([100, 5]) == "1.05"\n' }];
      const run = (code) => runPython({ prelude: '', code, tests, file: 'stall/receipt.py', given, run: 'till.py' });
      const good = 'from .money import label\n\n\ndef total(order):\n    return label(sum(order))\n';
      return [await run(good), await run('from money import label\n'), await run('def total(order):\n    return str(1 / 0)\n'), await run(good.replace('sum(order)', '0'))];
    });
    assert.deepEqual([got[0].error, got[0].stdout, got[0].tests.map((t) => t.passed)], [null, '32.50\n', [true]]);
    assert.equal(got[1].error.type, 'ModuleNotFoundError');
    assert.equal(got[2].error.type, 'ZeroDivisionError');
    assert.equal(got[2].error.line, 2, 'the line in the learner’s own file');
    assert.match(got[2].error.traceback, /File "till.py"[\s\S]*File "stall\/receipt.py", line 2/);
    assert.deepEqual(got[3].tests.map((t) => t.passed), [false], 'the module of the last run is not the one tested');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
