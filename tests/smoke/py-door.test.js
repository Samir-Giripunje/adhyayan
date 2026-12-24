// The door to Python (app/py.js on Pyodide): events, errors, the trace changing nothing, stop, flood, the time limit and
// the >>> prompt, in the real app's page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';

const app = useApp();
let context;
let page;
const errors = [];

async function open() {
  if (page) return;
  context = await app.browser.newContext();
  await isolateDesk(context);
  page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS * 2);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${app.base}/index.html#/`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  await page.evaluate(async () => {
    const py = await import('/app/py.js');
    window.py = py;
    // runs one program to its end; `act(run, event)` may stop it
    window.go = (req, act) => new Promise((resolve) => {
      const events = [];
      let run = null;
      run = py.startRun({ file: 'report.py', ...req }, (e) => {
        events.push(e);
        act?.(run, e, events);
        if (e.type === 'end') resolve({ end: e, events, out: events.filter((x) => x.type === 'out').map((x) => x.text).join(''), lines: events.filter((x) => x.type === 'line').map((x) => x.n) });
      });
    });
  });
}
after(async () => { await context?.close().catch(() => {}); });

const go = async (req) => { await open(); return page.evaluate((r) => window.go(r), req); };

test('a run tells its lines, its output with the line that wrote it, and the names', async () => {
  await open();
  const r = await go({ code: 'total = 450\ntotal = total + 510\nprint("Total", total)\n' });
  assert.equal(r.end.how, 'done');
  assert.equal(r.events[0].type, 'start');
  assert.deepEqual(r.lines, [1, 2, 3]);
  assert.equal(r.out, 'Total 960\n');
  assert.deepEqual(r.events.filter((e) => e.type === 'out').map((e) => [e.line, e.stream]), [[3, 'o']]);
  const names = r.events.filter((e) => e.type === 'names');
  assert.deepEqual(names.map((e) => [e.at, e.values.total.repr]), [[1, '450'], [2, '960']]);
  assert.deepEqual([r.end.ran, r.end.lines], [[1, 2, 3], 1]);
});

test('a print inside a function names the line of the print and the line that led there', async () => {
  await open();
  const r = await go({ code: 'def show(x):\n    print(x)\n\nshow(1)\n' });
  assert.deepEqual(r.events.filter((e) => e.type === 'out').map((e) => [e.line, e.from]), [[2, 4]]);
});

test('an error: which line, what ran, and a file Python cannot read ran nothing', async () => {
  await open();
  const bad = await go({ code: 'print(1)\nx = 1 / 0\nprint(3)\n' });
  assert.equal(bad.end.how, 'error');
  assert.deepEqual([bad.end.error.type, bad.end.error.line, bad.end.ran], ['ZeroDivisionError', 2, [1, 2]]);
  assert.match(bad.end.error.traceback, /^Traceback \(most recent call last\):\n  File "report\.py", line 2, in <module>\n/);
  const syn = await go({ code: 'boxes = 3\nboxes = (parts // 12\nprint(boxes)\n' });
  assert.equal(syn.end.how, 'error');
  assert.deepEqual([syn.end.error.unread, syn.end.error.line, syn.end.ran, syn.lines], [true, 2, [], []]);
  const words = await page.evaluate(async (e) => (await import('/app/core/result.js')).sentence(e, { code: 'print(1)\nx = 1 / 0\nprint(3)\n' }), bad.end);
  assert.equal(words, 'Python stopped at line 2. Line 1 ran; line 3 never did.');
});

test('the trace changes nothing: the same output, the same error, the same depth as without it', async () => {
  await open();
  const programs = [
    'n = 0\ndef f():\n    global n\n    n += 1\n    f()\ntry:\n    f()\nexcept RecursionError as e:\n    print(e, n)\n',
    'def f(k):\n    print(k)\n    f(k + 1)\nf(0)\n',
    'def f(n):\n    return f(n + 1)\nf(0)\n',
    'import sys\nclass A:\n    def __repr__(self):\n        print("repr!")\n        return "A"\na = A()\nxs = [a] * 3\nprint(sys.getrecursionlimit())\n',
    'for i in range(3):\n    print(i, end="")\n',
  ];
  for (const code of programs) {
    const traced = await go({ code });
    const plain = await page.evaluate(async (c) => (await import('/app/runner.js')).runPython({ prelude: '', code: c, tests: [], file: 'report.py' }), code);
    assert.equal(traced.out, plain.stdout.length >= 6000 ? traced.out : plain.stdout, code);
    assert.equal(traced.end.error?.traceback ?? null, plain.error?.traceback ?? null, code);
    assert.equal(traced.end.error?.type ?? null, plain.error?.type ?? null, code);
  }
});

test('a recursion that overflows the browser ends in RecursionError with its line, and the next run works', async () => {
  for (const code of ['class A:\n    def __repr__(self):\n        return f"A({self!r})"\nprint(A())\n', 'class A:\n    def __init__(self):\n        A()\nA()\n']) {
    const r = await go({ code });
    assert.equal(r.end.error.type, 'RecursionError', code);
    assert.ok(r.end.error.line, code);
    assert.equal((await go({ code: 'print(2 + 2)' })).out, '4\n');
  }
});

test('sqlite3 is there for a program that names it', async () => {
  const r = await go({ code: 'import sqlite3\ndb = sqlite3.connect(":memory:")\nprint(db.execute("select 1 + 1").fetchone()[0])\n' });
  assert.deepEqual([r.end.how, r.out], ['done', '2\n']);
});

test('given files and a given program that imports his file', async () => {
  await open();
  const r = await go({ file: 'money.py', code: 'def total(a):\n    return sum(a)\n', given: [{ name: 'main.py', code: 'from money import total\nprint(total([1, 2]))\n' }], starter: 'main.py' });
  assert.equal(r.out, '3\n');
  assert.deepEqual(r.events.filter((e) => e.type === 'out').map((e) => e.line), [null]);
  assert.ok(r.lines.includes(2), 'his lines inside the function are told');
});

test('a loop goes on telling samples, and Stop keeps what was printed', async () => {
  await open();
  const r = await page.evaluate(() => window.go({ code: 'print("Tick")\nwhile True:\n    pass\n' }, (run, e) => { if (e.type === 'line' && e.round > 2000) run.stop(); }));
  assert.deepEqual([r.end.how, r.end.why, r.out], ['stopped', 'user', 'Tick\n']);
  assert.deepEqual(r.end.ran, [1, 2, 3].filter((n) => r.end.ran.includes(n)));
  assert.ok(r.events.filter((e) => e.type === 'line').length < 2100, 'samples after the first 2,000');
});

test('a long loop lets the line hook go after a second and still tells the lines reached later', async () => {
  const r = await go({ code: 'n = 0\nfor i in range(1500000):\n    n += 1\nprint(n)\n' });
  assert.deepEqual([r.end.how, r.out, r.end.ran], ['done', '1500000\n', [1, 2, 3, 4]]);
});

test('five thousand lines end a flood, a finite one too, and say so', async () => {
  await open();
  const r = await go({ code: 'while True:\n    print("Tick")\n' });
  assert.deepEqual([r.end.how, r.end.why, r.end.lines], ['stopped', 'flood', 5000]);
  assert.equal(r.out.split('\n').length - 1, 5000);
  const under = await go({ code: 'for i in range(4999):\n    print(i)\n' });
  assert.deepEqual([under.end.how, under.end.lines], ['done', 4999]);
});

test('a run that does not end is stopped after 8 seconds, and the next one runs', async () => {
  await open();
  const r = await go({ code: 'while True:\n    pass\n' });
  assert.deepEqual([r.end.how, r.end.why, r.end.error.type], ['stopped', 'time', 'Timeout']);
  assert.ok(r.end.seconds >= 7 && r.end.seconds < 12, String(r.end.seconds));
  assert.equal((await go({ code: 'print(2)' })).out, '2\n');
});

test('a second run ends the first; input() says it cannot wait, and typed answers reach a check', async () => {
  await open();
  const [first, second] = await page.evaluate(() => Promise.all([window.go({ code: 'while True:\n    pass' }), new Promise((r) => setTimeout(r, 0)).then(() => window.go({ code: 'print(1)' }))]));
  assert.deepEqual([first.end.how, first.end.why, second.end.how], ['stopped', 'replaced', 'done']);
  const asks = await go({ code: 'name = input("Name? ")\nprint(name)' });
  assert.deepEqual([asks.end.error.type, asks.end.error.needsInput, asks.out], ['EOFError', true, 'Name? ']);
  const typed = await go({ code: 'name = input("Name? ")\nprint("Hi", name)', typed: ['Ravi'] });
  assert.equal(typed.out, 'Name? Hi Ravi\n');
  const checked = await page.evaluate(() => window.py.check({ file: 'report.py', code: 'name = input("Name? ")\nprint("Hi", name)', tests: [{ id: 't', code: 'assert name == "Ravi"' }], typed: ['Ravi'] }));
  assert.deepEqual([checked.tests[0].passed, checked.stdout], [true, 'Name? Hi Ravi\n']);
});

test('the >>> prompt: several lines, errors as Python prints them, and Stop starts again', async () => {
  await open();
  const seen = await page.evaluate(() => new Promise((resolve) => {
    const log = [];
    const script = ['450 + 510', 'for i in range(2):', '    print(i)', '', 'print(', ')', '1/0', 'x = 5', 'x', 'while True: pass', ''];
    let p = null;
    p = window.py.openPrompt((e) => {
      log.push(e);
      if (e.type === 'wait') {
        if (script.length) { const line = script.shift(); p.send(line); if (line === '' && !script.length) setTimeout(() => p.stop(), 500); }
        else { p.close(); resolve(log); }
      }
    });
  }));
  const out = seen.filter((e) => e.type === 'out').map((e) => e.text).join('');
  assert.match(out, /^960\n0\n1\n/);
  assert.match(out, /ZeroDivisionError: division by zero\n/);
  assert.match(out, /File "<stdin>", line 1/);
  assert.match(out, /5\n$/);
  assert.deepEqual(seen.filter((e) => e.type === 'wait').map((e) => e.prompt).slice(0, 5), ['>>> ', '>>> ', '... ', '... ', '>>> ']);
  assert.ok(seen.some((e) => e.type === 'reset' && e.why === 'user'));
});

test('no page errors', () => assert.deepEqual(errors, []));
