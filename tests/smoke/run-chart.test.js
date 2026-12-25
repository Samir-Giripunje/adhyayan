// The chart of a run (app/core/run-chart.js) in the app's page: Python in the page hands it over only when the run went
// to its end, and a lesson screen draws it, keeps the run before behind it, and shows none after an error or a Stop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors } from './harness.js';
import { openDesk, LOOKS } from './desk-open.js';

const app = useApp();
const SALE = `import sys

def chart(spec):
    show = getattr(sys, "adhy_chart", None)
    if show:
        show(spec)

def run(n):
    print("sold", n)
    chart({"type": "line", "alt": f"Seats fall to {n}.", "x": {"label": "time", "unit": "min"}, "y": {"label": "free", "unit": "seats"},
           "series": [{"label": "free", "values": [100, 60, n]}]})
`;

test('Python in the page: the chart comes with a run that ends, and with no other', async () => {
  const { page, errors, close } = await openScreen(app, 'light', '#/');
  try {
    const got = await page.evaluate(async (sale) => {
      const py = await import('/app/py.js');
      const go = (code, stopOnOut) => new Promise((resolve) => {
        const run = py.startRun({ file: 'concert.py', code, given: [{ name: 'sale.py', code: sale }] }, (e) => {
          if (stopOnOut && e.type === 'out') run.stop();
          if (e.type === 'end') resolve({ how: e.how, chart: e.chart ?? null });
        });
      });
      return {
        ok: await go('import sale\nsale.run(0)\n'),
        crash: await go('import sale\nsale.run(0)\n1 / 0\n'),
        stopped: await go('import sale\nsale.run(0)\nwhile True:\n    pass\n', true),
        none: await go('print(1)\n'),
      };
    }, SALE);
    assert.equal(JSON.parse(got.ok.chart).alt, 'Seats fall to 0.');
    assert.deepEqual([got.crash, got.stopped.chart, got.none.chart], [{ how: 'error', chart: null }, null, null]);
    assertNoErrors(errors, 'the runs');
  } finally { await close(); }
});

test('a lesson screen draws the run, then the run before faint behind it, and none after a crash', async () => {
  const cell = { type: 'code_cell', id: 'cc-draw', lang: 'python', file: 'concert.py', code: 'import sale\n\nsale.run(40)\n', given: [{ name: 'sale.py', code: SALE, note_md: 'The sale.' }] };
  const topic = { id: 'py-running-python', title: 'A sale', screens: [{ id: 's-sale', title: 'The sale', blocks: [{ type: 'prose', md: 'Run it.' }, cell] }] };
  for (const look of LOOKS) {
    const got = await openDesk({ app, topic, look, theme: 'dark', size: { width: 1280, height: 800 } });
    const { page } = got;
    await got.go(1);
    const chart = page.locator('[data-testid=desk-run-chart]');
    const said = () => chart.locator('svg[role=img]').getAttribute('aria-label');
    const run = async (code, end = 'done') => {
      await page.evaluate((c) => document.querySelector('.d-text .CodeMirror').CodeMirror.setValue(c), code);
      await page.locator('.d-page[data-end]').waitFor({ state: 'detached' });
      await got.run(end);
    };
    await run('import sale\n\nsale.run(40)\n');
    await chart.locator('svg[role=img]').waitFor();
    assert.equal(await said(), 'Seats fall to 40.');
    assert.equal(await chart.locator('.dg-ghost-run').count(), 0);
    const [room, drawing] = await chart.evaluate((el) => [el.parentElement.clientWidth, el.querySelector('svg').getBoundingClientRect().width]);
    assert.ok(drawing > room * 0.85, `the drawing fills the result: ${drawing} of ${room}`);
    await run('import sale\n\nsale.run(5)\n');
    await chart.locator('.dg-ghost-run').waitFor();
    assert.equal(await said(), 'Seats fall to 5. The run before, drawn faintly behind it: Seats fall to 40.');
    assert.match(await chart.locator('figcaption').textContent(), /this run.*the run before/);
    assert.match(await page.locator('[data-testid=desk-printed]').textContent(), /sold 5/, 'the printed lines stay');
    await run('import sale\n\nsale.run(1)\n1 / 0\n', 'error');
    assert.equal(await chart.count(), 0);
    // the run before is the last one that had a chart
    await run('import sale\n\nsale.run(9)\n');
    await chart.locator('.dg-ghost-run').waitFor();
    assert.match(await said(), /9\..*behind it: Seats fall to 5\./);
    await got.both('the chart under the result');
    await got.end();
  }
});

test('the line draws itself once, and not at all with reduced motion', async () => {
  const cell = { type: 'code_cell', id: 'cc-draw', lang: 'python', file: 'concert.py', code: 'import sale\n\nsale.run(40)\n', given: [{ name: 'sale.py', code: SALE, note_md: 'The sale.' }] };
  const topic = { id: 'py-running-python', title: 'A sale', screens: [{ id: 's-sale', title: 'The sale', blocks: [{ type: 'prose', md: 'Run it.' }, cell] }] };
  for (const [motion, name] of [['no-preference', 'd-runchart-draw'], ['reduce', 'none']]) {
    const got = await openDesk({ app, topic, look: 'house', theme: 'light', motion });
    await got.go(1);
    await got.run('done');
    const line = got.page.locator('[data-testid=desk-run-chart] .dg-series:not(.dg-ghost-run)').first();
    await line.waitFor();
    assert.equal(await line.evaluate((el) => getComputedStyle(el).animationName), name, motion);
    await got.end();
  }
});
