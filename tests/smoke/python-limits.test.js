// Endless recursion ends in a readable RecursionError and never leaves Python dead (app/runner.js, app/py-worker.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk } from './harness.js';

const app = useApp();
const PLAIN = 'def f(n):\n    return f(n + 1)\nf(0)';
// these pass through Python's C code, and used to overflow the browser's stack and kill Python for good
const DEEP = [
  'class A:\n    def __repr__(self):\n        return f"A({self!r})"\nprint(A())',
  'class A:\n    def __init__(self):\n        A()\nA()',
  'class A:\n    @property\n    def x(self):\n        return 1\n    @x.setter\n    def x(self, v):\n        self.x = v\nA().x = 2',
  'a = []\nfor i in range(100000):\n    a = [a]\nprint(a)',
];

test('every endless recursion ends in RecursionError, and the next run works', async () => {
  const context = await app.browser.newContext();
  try {
    await isolateDesk(context);
    const page = await context.newPage();
    await page.goto(`${app.base}/index.html#/`);
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    const run = (code) => page.evaluate(async (c) => (await import('/app/runner.js')).runPython({ prelude: '', code: c, tests: [] }), code);
    const plain = await run(PLAIN);
    assert.equal(plain.error.type, 'RecursionError');
    assert.match(plain.error.traceback, /repeated 99\d more times/, "Python's own limit of about a thousand");
    for (const code of DEEP) {
      const r = await run(code);
      assert.equal(r.error.type, 'RecursionError', code);
      assert.equal((await run('print(2 + 2)')).stdout, '4\n');
    }
    const both = await page.evaluate(async (c) => {
      const { runPython } = await import('/app/runner.js');
      return (await Promise.all([runPython({ code: c, tests: [] }), runPython({ code: 'print("second")', tests: [] })])).map((r) => r.error?.type || r.stdout);
    }, DEEP[1]);
    assert.deepEqual(both, ['RecursionError', 'second\n'], 'a run waiting behind a crash is not lost');
  } finally { await context.close(); }
});
