// Given files (app/core/given.js) in a code task of the hands-on page. (In a lesson: desk-program.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, WAIT_MS } from './harness.js';
import { walkedProgress, openWith, EMB } from './state.js';

const app = useApp();
const SHOP = { name: 'shop.py', code: 'seen = []\n\n\ndef price(name):\n    seen.append(name)\n    return {"tea": 30}[name]\n', note_md: 'The shop\'s own code.' };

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
