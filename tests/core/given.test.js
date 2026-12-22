// Given files beside a code cell or a code item (app/core/given.js): what the author may write, and what a run finds.
// The app's harness (app/py-worker.js) is run here with a real python3.12 when there is one (Pyodide 0.27 is 3.12),
// and the authoring checks (tools/stock-check.mjs) with whatever python they use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { code, validator } from '../../tools/node.mjs';
import { lessonCellJobs, pythonJobs, judge, runPython } from '../../tools/stock-check.mjs';
import { givenIssues, givenOf } from '../../app/core/given.js';
import { cellIssues, cellText, cellWords } from '../../app/core/cell.js';
import { itemIssues } from '../../app/core/stock.js';

const note = 'A stand-in for the library.';
const PRICES = { name: 'prices.csv', code: 'item,price\ntea,30\nrice,62', note_md: 'The shop list.' };
const SHOP = { name: 'shop.py', code: 'asked = []\n\ndef price(name):\n    asked.append(name)\n    if name == "salt":\n        raise KeyError(name)\n    return {"tea": 30, "rice": 62}[name]', note_md: note };
const CELL = {
  type: 'code_cell', id: 'cc-shop', lang: 'python', file: 'till.py', given: [SHOP, PRICES],
  code: 'import shop\n\ndef total(a, b):\n    return 0\n\nprint(total("tea", "rice"))',
  check: { output: '92', tests: [{ id: 'sums', name: 'adds the two prices', code: 'assert total("tea", "tea") == 60' }] },
  solution: 'import shop\n\ndef total(a, b):\n    return shop.price(a) + shop.price(b)\n\nprint(total("tea", "rice"))',
};

const failures = (cell) => { const jobs = lessonCellJobs({ screens: [{ blocks: [cell] }] }); const r = runPython(jobs); return jobs.map((j) => judge(j, r[j.id], r)).filter(Boolean); };

test('given files: what an author may write', () => {
  assert.deepEqual(givenIssues([SHOP, PRICES]), []);
  assert.deepEqual(givenIssues(undefined), []);
  const bad = (g, re, o) => assert.match(givenIssues(g, o).join('; '), re);
  bad([], /1 to 3 files/);
  bad([SHOP, PRICES, { ...PRICES, name: 'a.txt' }, { ...PRICES, name: 'b.txt' }], /1 to 3 files/);
  for (const name of ['random.py', 'csv.py', 'sys.py', 'test.py', 'js.py']) bad([{ ...SHOP, name }], /a module of Python's own/);
  bad([{ ...SHOP, name: 'main.py' }], /the learner's own program/);
  bad([{ ...SHOP, name: 'till.py' }], /runs under this name/, { file: 'till.py' });
  for (const name of ['Shop.py', 'my shop.py', 'shop.sh', '../shop.py', 'a/b/shop.py', 'Stall/shop.py', '_x.py']) bad([{ ...SHOP, name }], /plain file name/);
  bad([SHOP, SHOP], /two given files/);
  bad([{ ...SHOP, note_md: '' }], /note_md is one sentence/);
  bad([{ ...SHOP, note_md: 'word '.repeat(31) }], /31 words/);
  bad([{ ...SHOP, code: '  ' }], /no code/);
  bad([{ ...SHOP, code: 'x = 1\n'.repeat(121) }], /121 lines/);
  bad([{ ...SHOP, code: `x = "${'a'.repeat(6001)}"` }], /at most 6000/);
  bad([{ ...SHOP, md: 'x' }], /unknown key/);
  assert.deepEqual(givenIssues([{ ...PRICES, name: 'csv.csv' }]), [], 'a data file may share a module\'s name');
});

test('given files: the cell, item and schema checks know them', () => {
  assert.deepEqual(cellIssues(CELL), []);
  assert.match(cellIssues({ ...CELL, given: [{ ...SHOP, name: 'till.py' }] }).join(), /till\.py: the learner's own program/);
  assert.match(cellText(CELL), /Given file shop\.py[\s\S]*def price\(name\)[\s\S]*Given file prices\.csv/, 'the tutor and critic read them');
  assert.ok(cellWords(CELL) > cellWords({ ...CELL, given: undefined }), 'the notes are words the learner reads');
  const v = validator();
  const topic = { schema: 'adhy.topic/2', screens: [{ blocks: [CELL] }] };
  const errs = (x) => v('topic', x).filter((e) => /given/.test(e));
  assert.deepEqual(errs(topic), []);
  const item = { kind: 'code', given: [SHOP], id: 'x/set-1', file: 'till.py' };
  const p = { kinds: { code: { renderer: 'code', class: 'code', min_rung: 1 }, single: { renderer: 'choice', class: 'mcq', min_rung: 1 } } };
  assert.deepEqual(itemIssues(item, p).filter((m) => /given/.test(m)), []);
  assert.match(itemIssues({ ...item, kind: 'single' }, p).join(), /given files are for code and debug items/);
  assert.match(itemIssues({ ...item, given: [{ ...SHOP, name: 'os.py' }] }, p).join(), /module of Python's own/);
  assert.equal(givenOf({}).length, 0);
});

test('the authoring checks run cells and code items with their given files', () => {
  assert.deepEqual(failures(CELL), []);
  assert.match(failures({ ...CELL, solution: CELL.code.replace('return 0', 'return shop.price(a)') }).join(), /cell-solution.*check\.output/);
  assert.match(failures({ ...CELL, code: CELL.solution, solution: `${CELL.solution}\n` }).join(), /starter already passes/);
  assert.match(failures({ ...CELL, given: undefined }).join(), /ModuleNotFoundError/, 'without the file the solution cannot import it');
  // data files are there to open, and what one program writes into a given file is gone for the next run
  const reads = { type: 'code_cell', id: 'cc-r', lang: 'python', readonly: true, given: [PRICES], code: 'with open("prices.csv") as f:\n    assert f.read().count("\\n") == 3\nopen("prices.csv", "w").write("x")\nopen("new.txt", "w").write("x")' };
  const again = { ...reads, id: 'cc-r2', code: 'import os\nassert os.listdir() == ["prices.csv"], os.listdir()\nassert open("prices.csv").readline() == "item,price\\n"' };
  const jobs = lessonCellJobs({ screens: [{ blocks: [reads, again, { ...reads, id: 'cc-r3', given: undefined, code: 'open("prices.csv")', raises: 'FileNotFoundError' }] }] });
  const r = runPython(jobs);
  assert.deepEqual(jobs.map((j) => judge(j, r[j.id], r)).filter(Boolean), []);
  // a module's state does not stay: a test on the reference solution's run does not see the learner's calls
  const counts = {
    ...CELL, id: 'cc-count', given: [SHOP], locked: [1], code: 'data = "tea"\nimport shop\nshop.price(data)',
    check: { tests: [{ id: 'once', name: 'asks once', every_variant: true, code: 'assert shop.asked == [data] and ref.seen == 1' }], variants: [{ lines: { 1: 'data = "rice"' } }, { lines: { 1: 'data = "tea" ' } }] },
    solution: 'data = "tea"\nimport shop\nshop.price(data)\nseen = len(shop.asked)',
  };
  assert.deepEqual(failures(counts).filter((m) => /solution|variant/.test(m)), []);
  // a code item: the reference passes its tests and the starter does not
  const item = { id: 't/set-1', kind: 'code', given: [SHOP], code: 'import shop\ndef cost():\n    pass', solution_md: '```python\nimport shop\ndef cost():\n    return shop.price("tea")\n```', tests: { visible: [{ id: 'v', code: 'assert cost() == 30' }] } };
  const ij = pythonJobs([item], {});
  const ir = runPython(ij);
  assert.deepEqual(ij.map((j) => judge(j, ir[j.id], ir)).filter(Boolean), []);
});

// The app's worker, several runs in one Python as in the browser.
const PY312 = [process.env.ADHY_PYTHON, 'python3.12'].filter(Boolean).find((p) => /^Python 3\.12\./.test(spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout || ''));
const HARNESS = /const HARNESS = `([\s\S]*?)`;/.exec(readFileSync(code('app', 'py-worker.js'), 'utf8'))[1];
function worker(runs) {
  const call = `\nimport json as _j\nprint(_j.dumps([_j.loads(__adhy_run(r.get("prelude", ""), r["code"], _j.dumps(r.get("tests", [])), "main.py", 1000, _j.dumps(r.get("given", [])))) for r in _j.loads(${JSON.stringify(JSON.stringify(runs))})] + [sorted(n for n in sys.modules if n in ("shop", "broken")), os.getcwd(), sys.path]))\n`;
  const r = spawnSync(PY312, ['-I', '-c', HARNESS + call], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('the app\'s Python: a given file is there, loaded anew each time, named in a traceback, and gone afterwards', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const uses = { code: 'import shop\nshop.price("tea")\nprint(len(shop.asked), open("prices.csv").readline().strip())\nopen("prices.csv", "w").write("gone")', given: [SHOP, PRICES] };
  const [a, b, c, d, e, modules, cwd, path] = worker([
    uses, uses,
    { code: 'import shop\nshop.price("salt")', given: [SHOP] },
    { code: 'import broken', given: [{ name: 'broken.py', code: 'def f(:\n    pass' }] },
    { code: 'import os\nprint(os.path.exists("prices.csv"))\nimport shop' },
  ]);
  assert.equal(a.stdout, '1 item,price\n');
  assert.equal(b.stdout, '1 item,price\n', 'the module and the file are fresh again');
  assert.equal(c.error.line, 2);
  assert.equal(c.error.traceback, ['Traceback (most recent call last):', '  File "main.py", line 2, in <module>', '    shop.price("salt")', '  File "shop.py", line 6, in price', '    raise KeyError(name)', "KeyError: 'salt'", ''].join('\n'));
  assert.equal(d.error.type, 'SyntaxError');
  assert.match(d.error.traceback, /File "broken\.py", line 1\n\s+def f\(:/);
  assert.doesNotMatch(d.error.traceback + d.error.message, /adhy-given|importlib/);
  assert.equal(e.stdout, 'False\n');
  assert.equal(e.error.type, 'ModuleNotFoundError', 'nothing remains for the next cell');
  assert.deepEqual(modules, []);
  assert.doesNotMatch(cwd + path.join(), /adhy-given/);
});

test('the app\'s Python: what the reference solution did to a given module is not the learner\'s; tests see the learner\'s', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const prelude = 'import shop\nshop.price("rice")';
  const [r] = worker([{ prelude, code: 'import shop\nshop.price("tea")', given: [SHOP], tests: [{ id: 't', code: 'import shop\nassert shop.asked == ["tea"], shop.asked' }] }]);
  assert.deepEqual(r.tests, [{ id: 't', passed: true }]);
});
