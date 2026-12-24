// Programs of the older lessons on the lesson page, with the real editor and Python in the browser: grey lines, hints one
// at a time, a program that only fits the figures shown, the solution, given files, the error stream, and everything
// back after a reload. (The parts themselves, in both looks: desk.test.js.)
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { demoTopic, CELL_FIX } from '../../app/core/demo-lesson.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const ID = 'sd-cache-basics';
const PY = 30000;
const DEMO = demoTopic(flowLesson());
const SHOP = { name: 'shop.py', code: 'seen = []\n\n\ndef price(name):\n    seen.append(name)\n    return {"tea": 30}[name]\n', note_md: 'The shop\'s own code.' };
const PRICES = { name: 'prices.csv', code: 'item,price\nrice,62\n', note_md: 'The shop list.' };
const withCell = (patch) => { const t = structuredClone(DEMO); Object.assign(t.flow[0].block, patch); return t; };

// at: the number of the screen. 1 is the opening, then the steps.
async function open(at, topic = DEMO, theme = 'dark') {
  const d = guarded(await openScreen(app, theme, `#/c/system-design/t/${ID}/${at}`, { viewport: SIZES[0], look: 'house', setup: (c) => c.route(`**/atlas/topics/${ID}/topic.json`, (r) => r.fulfill({ json: topic })) }));
  const { page } = d;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.d-page[data-ready]').waitFor();
  d.text = () => page.evaluate(() => document.querySelector('.d-page .CodeMirror').CodeMirror.getValue());
  d.line = (n, text) => page.evaluate(([k, t]) => { const cm = document.querySelector('.d-page .CodeMirror').CodeMirror; cm.replaceRange(t, { line: k, ch: 0 }, { line: k, ch: cm.getLine(k).length }, '+input'); }, [n, text]);
  d.run = async (end = 'done') => {
    await page.getByTestId('desk-run').click();
    await page.waitForFunction((e) => { const p = document.querySelector('.d-page'); return !p.hasAttribute('data-running') && p.dataset.end === e; }, end, { timeout: PY })
      .catch(async () => assert.fail(`the run did not end with “${end}”: ${await page.getByTestId('desk-result').innerText()} | ${JSON.stringify(await page.evaluate(() => ({ ...document.querySelector('.d-page').dataset })))} | ${d.errors.join(' | ')}`));
  };
  d.says = (re) => page.waitForFunction(([s, f]) => new RegExp(s, f).test(document.querySelector('[data-testid="desk-sentence"]')?.innerText || ''), [re.source, re.flags], { timeout: 20000 }).catch(async () => assert.match(await page.getByTestId('desk-sentence').innerText(), re));
  return d;
}

describe('programs of the older lessons', { concurrency: true }, () => {
  test('a program to mend: grey lines, wrong, hints, only right for the figures shown, the solution, right, and all of it back after a reload', { timeout: 120000 }, async () => {
    const d = await open(4);
    const { page } = d;
    await page.getByTestId('desk-run').waitFor();
    assert.equal(await d.text(), CELL_FIX.code);
    await d.line(0, 'amounts = [1, 2]');
    assert.equal(await d.text(), CELL_FIX.code, 'a grey line cannot be changed');
    assert.equal(await page.getByTestId('desk-solution').count(), 0);
    await d.run();
    await page.waitForFunction(() => document.querySelector('.d-page').dataset.move === 'edit');
    await d.both('not yet');
    assert.match(await page.getByTestId('desk-result').innerText(), /Before: \[1200, 850, 430, 2150\][\s\S]*Before: \[1200, 850, 2150, 990\]/, 'what was asked for beside what came');
    const hints = () => page.locator('[data-testid="desk-help"] li').count();
    await page.getByTestId('desk-hint').click();
    assert.equal(await hints(), 1);
    await page.getByTestId('desk-hint').click();
    assert.equal(await hints(), 2);
    assert.equal(await page.getByTestId('desk-hint').count(), 0);
    await d.line(1, 'original = [1200, 850, 430, 2150]');
    await d.run();
    await d.says(/values|figures|numbers/i);
    assert.match(await page.getByTestId('desk-result').innerText(), /amounts = \[300, 430, 75\]/, 'the figures it was tried with');
    await d.both('right for the figures shown only');
    await page.getByTestId('desk-solution').click();
    assert.match(await page.getByTestId('desk-help').innerText(), /original = amounts\.copy\(\)/);
    await d.both('the solution is open');
    await d.line(1, 'original = amounts.copy()');
    await d.run();
    await d.says(/The change log is right now/);
    await page.waitForFunction(() => document.querySelector('.d-page').dataset.move === 'next');
    await d.both('right');
    await page.waitForTimeout(600); // his program is kept a moment after he typed
    await page.reload();
    await page.locator('.d-page[data-ready] .CodeMirror').waitFor();
    assert.equal(await d.text(), CELL_FIX.solution, 'his program is kept');
    assert.equal(await hints(), 2, 'open hints stay open');
    assert.equal(await page.locator('.d-page').getAttribute('data-move'), 'next', 'and the screen stays done');
    await d.end();
  });

  test('given files have their tabs, cannot be changed, and lie fresh beside every run; the error names their line', { timeout: 120000 }, async () => {
    const d = await open(2, withCell({ code: 'import shop\nprint(shop.price("tea"), len(shop.seen), open("prices.csv").readlines()[1].strip())\nshop.price("salt")', given: [SHOP, PRICES] }), 'light');
    const { page } = d;
    await page.getByTestId('desk-tab-given-shop.py').click();
    assert.match(await page.getByTestId('desk-tab-file').innerText(), /^main\.py/, 'a program without a name of its own is main.py');
    const given = page.locator('.d-given');
    await given.waitFor();
    assert.match(await given.innerText(), /The shop's own code\.[\s\S]*def price\(name\):/);
    assert.ok(await given.locator('.cm-keyword').count() > 0, 'coloured as code');
    assert.equal(await given.locator('.CodeMirror, textarea, [contenteditable="true"]').count(), 0, 'nothing to type in');
    await d.both('a given program');
    await page.getByTestId('desk-tab-given-prices.csv').click();
    await page.waitForFunction(() => /item,price/.test(document.querySelector('.d-given')?.innerText));
    await page.getByTestId('desk-tab-file').click();
    for (const run of [1, 2]) {
      await d.run('given'); // it stops as the lesson means it to
      const said = await page.getByTestId('desk-result').innerText();
      if (process.env.PICS) await page.screenshot({ path: `${process.env.PICS}/given.png` });
      assert.match(said, /30 1 rice,62/, `run ${run}`);
      assert.match(said, /line 3[\s\S]*File "shop\.py", line 6, in price[\s\S]*KeyError: 'salt'/, said);
      assert.doesNotMatch(said, /adhy-given|\/tmp/);
    }
    await d.both('an error inside a given file');
    await d.end();
  });

  test('warnings and logging show in the order written, the same on every run', { timeout: 120000 }, async () => {
    const code = ['import logging, re, sys, warnings', 'logging.basicConfig(stream=sys.stdout, format="%(levelname)s %(message)s")', 'print("one")', 'logging.warning("two")', 'warnings.warn("three")', 'print(re.findall("\\d+", "a4"))', 'sys.stderr.write("five\\n")'].join('\n');
    const d = await open(2, withCell({ code }));
    const { page } = d;
    for (const run of [1, 2]) {
      await d.run();
      const text = await page.getByTestId('desk-printed').innerText();
      const at = ['one', 'WARNING two', 'UserWarning: three', "['4']", 'five'].map((x) => text.indexOf(x));
      assert.ok(at.every((x) => x >= 0), `run ${run}: all of it shows:\n${text}`);
      assert.deepEqual([...at].sort((a, b) => a - b), at, `run ${run}: in the order written:\n${text}`);
      const aside = (await page.locator('.d-printed [data-err]').allInnerTexts()).join('\n');
      assert.match(aside, /UserWarning: three[\s\S]*five/);
      assert.doesNotMatch(aside, /WARNING two|\bone\b/, 'what went to standard output is not set apart');
    }
    await d.both('the error stream');
    await d.end();
  });

  test('a function to write: what does not hold yet is said in the lesson\'s own words; an error the lesson asked for is no fault', { timeout: 120000 }, async () => {
    const d = await open(5, DEMO, 'light');
    const { page } = d;
    await d.line(2, '    figures.append(late); return figures');
    await d.run();
    await d.says(/also changed amounts/);
    await d.both('one check holds, one does not');
    await d.line(2, '    return figures + [late]');
    await d.run();
    await d.says(/a function you can reuse/);
    await page.getByTestId('desk-next').click();
    await page.waitForFunction((t) => document.querySelector('.d-read h1')?.textContent === t, 'Read an error from the bottom');
    await page.locator('.d-page[data-ready] .CodeMirror').waitFor();
    await d.run('given');
    assert.match(await page.getByTestId('desk-trace-end').innerText(), /^NameError: name 'totl' is not defined\. Did you mean: 'total'\?$/);
    await page.waitForFunction(() => document.querySelector('.d-page').dataset.move === 'next'); // it was meant to stop: on he goes
    await d.both('an error to read');
    await d.end();
  });
});
