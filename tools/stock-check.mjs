#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { at, code, readJson, validator } from './node.mjs';
import { stockReport, lessonReport } from '../app/core/stock.js';
import { lessonCtx } from './inputs.mjs';
import { hasCheck, firstDiff, cellFile, variantsOf, withVariant, variantLines, cellRun, valuesOnly, practiceFile, programOf, onceIds } from '../app/core/cell.js';
import { screenBlocks } from '../app/core/screens.js';
import { givenOf } from '../app/core/given.js';
import { readChart } from '../app/core/run-chart.js';

// Each job runs as the app runs it (app/py-worker.js): the code is compiled under its file name with its source in
// linecache (a check that reads the learner's source back, to run it on other data, finds it here as in the app), in a
// namespace with __name__ "__main__" and __file__, with its given files beside it, and starting as a fresh program
// does: the worker's own code for that (logging's handlers and levels, given files) is run here too, so the two cannot
// drift apart. Jobs run in a temp folder (runPython), never in the repo.
const SHARED = /# <shared with tools\/stock-check[^\n]*\n([\s\S]*?)# <\/shared>/.exec(readFileSync(code('app', 'py-worker.js'), 'utf8'))[1];
const HARNESS = String.raw`
import json, sys, contextlib, io, linecache, logging, warnings, os, shutil, tempfile, importlib
`
+ SHARED + String.raw`
# One job as one run of the app's worker: the same things are put back after it (__adhy_run), so what one program did to
# logging, the warnings filters, the recursion limit, the error stream or its given files never reaches the next.
@contextlib.contextmanager
def fresh(j):
    logs = __adhy_log_state()
    depth = sys.getrecursionlimit()
    sys.setrecursionlimit(1000)
    with warnings.catch_warnings(), contextlib.redirect_stderr(io.StringIO()):
        try:
            with __AdhyShelf(j.get('given')) as shelf:
                yield shelf
        finally:
            __adhy_log_reset(logs)
            sys.setrecursionlimit(depth)

jobs = json.load(sys.stdin)
out = {}
# sys.adhy_chart, as the app gives it to a given file (app/core/run-chart.js): the last chart handed over is the run's.
def hook(got):
    def adhy_chart(spec):
        try:
            text = json.dumps(spec, allow_nan=False)
            got['chart'] = text if len(text) <= 200000 else '!it is too big to hand over: give it fewer points'
        except Exception as e:
            got['chart'] = '!' + str(e)[:200]
    return adhy_chart
def seed(src, f):
    linecache.cache[f] = (len(src), None, src.splitlines(True), f)
# the learner's file as the program, or, where a given program imports it, that program (__adhy_run)
def start(j, shelf, src, f, ns):
    if j.get('run'):
        shelf.learner(f, src)
        ns['__file__'] = j['run']
        exec(shelf.program(j['run']), ns)
        shelf.forget()
    else:
        seed(src, f)
        exec(compile(src, f, 'exec'), ns)
for j in jobs:
    f = j.get('file') or '<your code>'
    ns = {'__name__': '__main__', '__file__': f} if j['kind'] != 'derive' else {}
    got = {}
    sys.adhy_chart = hook(got)
    try:
        with fresh(j) as shelf, contextlib.redirect_stdout(io.StringIO()):
            if j['kind'] == 'cell':
                buf = io.StringIO()
                err = None
                try:
                    if j.get('prelude'):
                        exec(j['prelude'], ns)
                        shelf.lay()
                    with contextlib.redirect_stdout(buf):
                        start(j, shelf, j['code'], f, ns)
                except BaseException as e:
                    err = type(e).__name__
                res = []
                if err is None:
                    for t in j['tests']:
                        try:
                            with contextlib.redirect_stdout(io.StringIO()):
                                exec(t['code'], dict(ns))
                            res.append(True)
                        except BaseException:
                            res.append(False)
                out[j['id']] = {'stdout': buf.getvalue()[-6000:], 'raised': err, 'tests': res}
                if 'chart' in got and err is None:
                    out[j['id']]['chart'] = got['chart']
            elif j['kind'] == 'derive':
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    exec(j['code'], ns)
                printed = [l for l in buf.getvalue().strip().splitlines() if l.strip()]
                out[j['id']] = {'answer': ns['answer'] if 'answer' in ns else (printed[-1].strip() if printed else None)}
            else:
                start(j, shelf, j['setup'], f, ns)
                res = []
                for t in j['tests']:
                    try:
                        with contextlib.redirect_stdout(io.StringIO()):
                            exec(t['code'], dict(ns))
                        res.append(True)
                    except Exception:
                        res.append(False)
                out[j['id']] = {'tests': res}
    except Exception as e:
        out[j['id']] = {'error': type(e).__name__ + ': ' + str(e)[:200]}
print(json.dumps(out, default=str))
`;

const fence = (md) => /```python\n([\s\S]*?)```/.exec(md || '')?.[1] || '';

export function pythonJobs(items, heldOut) {
  const jobs = [];
  const walk = (x) => {
    if (x.derivation?.code) jobs.push({ kind: 'derive', id: `derive:${x.id}`, item: x, code: x.derivation.code });
    for (const p of x.parts || []) walk(p);
    if (['code', 'debug'].includes(x.kind)) {
      const tests = [...(x.tests?.visible || []), ...(heldOut[x.id] || [])];
      // under the item's file name, as the app runs the learner's code (practiceFile): the reference, then the starter
      const given = givenOf(x);
      jobs.push({ kind: 'tests', id: `ref:${x.id}`, item: x, setup: fence(x.solution_md), tests, file: practiceFile(x), given, run: programOf(x) });
      jobs.push({ kind: 'tests', id: `starter:${x.id}`, item: x, setup: x.code, tests: x.tests?.visible || [], file: practiceFile(x), given, run: programOf(x) });
    }
  };
  items.forEach(walk);
  return jobs;
}

// A flow or screen lesson's code cells (app/core/cell.js), run with real Python before a learner sees them: a cell with a check
// runs its solution, which must print check.output and pass the tests, and its starter, which must not already pass;
// a cell with no check runs its starter, which must end with the exception it names in `raises`, or run cleanly.
// A cell with variants also runs the solution and the starter on each variant: the solution must run cleanly and print
// something other than it prints for the data shown (else typing in the answer would pass), and the starter must not
// pass on the shown data and every variant. Tests marked every_variant run on every variant too, with `ref` holding
// the names the solution left on the same data (app/core/cell.js cellRun): the solution must pass them everywhere.
// cell → what only a step with `once` waits for: the solution (where the change is undone again) need not pass it
const onceOf = (topic) => new Map((topic?.screens || []).flatMap((s) => (s?.blocks || []).filter((b) => b?.type === 'code_cell').map((c) => [c, onceIds(s.blocks)])));
const cellsOf = (topic) => [
  ...(Array.isArray(topic?.flow) ? topic.flow.map((s) => s?.block) : []),
  ...(Array.isArray(topic?.screens) ? screenBlocks(topic).map((x) => x.block) : []),
].filter((c) => c?.type === 'code_cell');
export function lessonCellJobs(topic) {
  const jobs = [];
  const once = onceOf(topic);
  for (const c of cellsOf(topic)) {
    // a >>> cell has no program, and an endless one is never finished: there is nothing to run
    if (c.lang !== 'python' || typeof c.code !== 'string' || c.prompt === true || c.endless === true) continue;
    const job = (id, run) => jobs.push({ kind: 'cell', id, item: c, once: once.get(c), code: run.code, prelude: run.prelude || '', tests: run.tests, file: cellFile(c), given: givenOf(c), run: programOf(c) });
    if (!c.readonly && hasCheck(c)) {
      const sol = typeof c.solution === 'string' ? c.solution : null;
      if (sol) job(`cell-solution:${c.id}`, cellRun(c, sol));
      job(`cell-starter:${c.id}`, cellRun(c, c.code));
      variantsOf(c).forEach((v, k) => {
        const vs = sol && cellRun(c, sol, v), vc = cellRun(c, c.code, v);
        if (vs?.code != null) job(`cell-variant:${c.id}:${k + 1}`, vs);
        if (vc.code != null) job(`cell-starter-variant:${c.id}:${k + 1}`, vc);
      });
    } else job(`cell-run:${c.id}`, { code: c.code, tests: [] });
  }
  return jobs;
}

function judgeCell(job, r, all) {
  const c = job.item;
  // a chart the app could not draw: the learner would see none, so the author is told here
  const chart = r.chart != null ? readChart(r.chart).problem : null;
  if (chart) return `${job.id}: the chart the program hands over: ${chart}`;
  const [kind, , k] = job.id.split(':');
  const main = all[`cell-solution:${c.id}`];
  const values = valuesOnly(c);
  const expected = c.check?.output ?? (main && !main.raised && !values ? main.stdout : null);
  if (kind === 'cell-solution') {
    if (r.raised) return `${job.id}: the solution raises ${r.raised}`;
    const d = c.check?.output != null ? firstDiff(c.check.output, r.stdout) : null;
    if (d) return `${job.id}: the solution prints ${JSON.stringify(d.got)} on line ${d.line}, but check.output says ${JSON.stringify(d.expected)}`;
    const bad = r.tests.map((ok, i) => (ok || job.once?.has(c.check.tests[i].id) ? null : c.check.tests[i].id)).filter(Boolean);
    return bad.length ? `${job.id}: the solution fails test ${bad.join(', ')}` : null;
  }
  if (kind === 'cell-variant') {
    if (r.raised) return `${job.id}: the solution raises ${r.raised} on variant ${k} (${variantLines(variantsOf(c)[k - 1]).join('; ')})`;
    const failing = r.tests.map((ok, i) => (ok || job.once?.has(job.tests[i]?.id) ? null : job.tests[i]?.id)).filter(Boolean);
    if (failing.length) return `${job.id}: on variant ${k} the solution fails test ${failing.join(', ')}`;
    if (!values && main && !main.raised && !firstDiff(main.stdout, r.stdout)) return `${job.id}: on variant ${k} the solution prints the same as on the data shown, so typing in the answer would pass: change the values so the output changes`;
    return null;
  }
  if (kind === 'cell-starter-variant') return null;
  if (kind === 'cell-starter') {
    const ok = (x, exp, tests = true) => x && !x.raised && (exp == null || !firstDiff(exp, x.stdout)) && (!tests || x.tests.every(Boolean));
    const vs = variantsOf(c).map((_, i) => [all[`cell-starter-variant:${c.id}:${i + 1}`], all[`cell-variant:${c.id}:${i + 1}`]]);
    const passes = ok(r, expected) && vs.every(([st, so]) => so && !so.raised && ok(st, values ? null : so.stdout, values));
    return passes ? `${job.id}: the starter already passes the check: there is nothing for the learner to do` : null;
  }
  if (c.raises) return r.raised === c.raises ? null : `${job.id}: the code should end with ${c.raises} (raises), but it ${r.raised ? `raises ${r.raised}` : 'runs cleanly'}`;
  return r.raised ? `${job.id}: the code raises ${r.raised}; a cell that is meant to fail names the exception in raises` : null;
}

// all: every job's result by id (a cell's variants are judged against its solution's run on the data shown).
export function judge(job, r, all = {}) {
  const x = job.item;
  if (!r || r.error) return `${job.id}: ${r?.error || 'no result'}`;
  if (job.kind === 'cell') return judgeCell(job, r, all);
  if (job.kind === 'derive') {
    const a = r.answer, key = x.answer;
    if (x.kind === 'trace') return sameCells(a, key.cells) ? null : `${job.id}: derivation gives ${JSON.stringify(a)}, key ${JSON.stringify(key.cells)}`;
    if (typeof key.value === 'number') return Number.isFinite(Number(a)) && Math.abs(Number(a) - key.value) <= (key.tolerance || 0) + 1e-9 * Math.max(1, Math.abs(key.value)) ? null : `${job.id}: derivation gives ${a}, key ${key.value} ± ${key.tolerance}`;
    return String(a).trim() === String(key.value).trim() ? null : `${job.id}: derivation gives ${JSON.stringify(a)}, key ${JSON.stringify(key.value)}`;
  }
  if (job.id.startsWith('ref:')) return r.tests.every(Boolean) && r.tests.length ? null : `${job.id}: reference fails ${r.tests.filter((t) => !t).length} of ${r.tests.length} tests`;
  return r.tests.some((t) => !t) ? null : `${job.id}: starter passes every visible test`;
}

const sameCells = (a, b) => a && Object.keys(b).length === Object.keys(a).length && Object.entries(b).every(([k, v]) => String(a[k]) === String(v));

// The harness runs in a new empty folder, removed afterwards: code that writes files (open("ra1.txt", "w") in a
// files lesson) writes them there, never into the folder the command was started from. Under the tests, the folder is
// inside the test run's own temp folder (tests/tmp.js).
export function runPython(jobs) {
  if (!jobs.length) return {};
  const base = process.env.ADHY_TEST_TMP && existsSync(process.env.ADHY_TEST_TMP) ? process.env.ADHY_TEST_TMP : tmpdir();
  const cwd = mkdtempSync(join(base, 'adhy-py-'));
  try {
    // ADHY_PYTHON picks the interpreter, e.g. a python3.12 to match the app's Pyodide; python3 otherwise.
    const r = spawnSync(process.env.ADHY_PYTHON || 'python3', ['-I', '-c', HARNESS], { cwd, input: JSON.stringify(jobs.map(({ item, ...j }) => j)), encoding: 'utf8', timeout: 120e3 });
    if (r.status !== 0) throw new Error(`python harness failed: ${(r.stderr || r.error?.message || '').slice(0, 500)}`);
    return JSON.parse(r.stdout);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

export function loadTopicDir(dir) {
  const read = (f, d) => (existsSync(join(dir, f)) ? readJson(join(dir, f)) : d);
  const sealedDir = join(dir, 'sealed');
  const sealed = existsSync(sealedDir) ? Object.fromEntries(readdirSync(sealedDir).filter((f) => f.endsWith('.json')).map((f) => [f.replace('.json', ''), readJson(join(sealedDir, f))])) : {};
  return { topic: read('topic.json', null), items: read('items.json', []), sealed, heldOut: read('held-out.json', {}) };
}

export function checkTopicDir(dir) {
  const { topic, items, sealed, heldOut } = loadTopicDir(dir);
  const v = validator();
  const profiles = readJson(code('framework', 'profiles.json'));
  const schema = [...v('topic', topic).map((e) => `topic.json ${e}`), ...v('items', items).map((e) => `items.json ${e}`),
    ...Object.entries(sealed).flatMap(([f, x]) => v('items', x).map((e) => `sealed/${f}.json ${e}`))];
  const all = [...items, ...Object.values(sealed).flat()];
  const jobs = [...pythonJobs(all, heldOut), ...lessonCellJobs(topic)];
  const results = runPython(jobs);
  const python = jobs.map((j) => judge(j, results[j.id], results)).filter(Boolean);
  const stock = stockReport(topic, items, sealed, profiles);
  // the diagram gate (G6) needs the course: terms a later lesson introduces, the diagram schema, image files
  const lesson = lessonReport(topic, lessonCtx(topic.id));
  const failed = [...stock, ...lesson].filter((c) => !c.ok);
  return { topic: topic.id, schema, stock, lesson, python: { ran: jobs.length, failures: python }, ok: !schema.length && !python.length && !failed.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirs = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  let bad = 0;
  for (const d of dirs) {
    const r = checkTopicDir(resolve(d));
    if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 2)); continue; }
    console.log(`stock-check · ${r.topic} · ${r.ok ? 'OK' : 'FAIL'}`);
    for (const e of r.schema.slice(0, 15)) console.log(`  ✗ schema ${e}`);
    for (const c of [...r.stock, ...r.lesson]) console.log(`  ${c.note ? '·' : c.ok ? '✓' : '✗'} ${c.id.padEnd(15)} ${c.detail}${c.note ? '  (note, not a failure)' : ''}`);
    console.log(`  ${r.python.failures.length ? '✗' : '✓'} python         ${r.python.ran} derivation, test and code-cell runs${r.python.failures.length ? `\n      ${r.python.failures.join('\n      ')}` : ', all reproduce'}`);
    if (!r.ok) bad++;
  }
  process.exitCode = bad ? 1 : 0;
}
