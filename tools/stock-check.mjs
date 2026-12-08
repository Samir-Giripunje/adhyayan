#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { at, code, readJson, validator } from './node.mjs';
import { stockReport, lessonReport } from '../app/core/stock.js';
import { lessonCtx } from './inputs.mjs';
import { hasCheck, firstDiff, cellFile } from '../app/core/cell.js';

const HARNESS = String.raw`
import json, sys, contextlib, io
jobs = json.load(sys.stdin)
out = {}
for j in jobs:
    ns = {}
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            if j['kind'] == 'cell':
                buf = io.StringIO()
                err = None
                try:
                    with contextlib.redirect_stdout(buf):
                        exec(compile(j['code'], j['file'], 'exec'), ns)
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
            elif j['kind'] == 'derive':
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    exec(j['code'], ns)
                printed = [l for l in buf.getvalue().strip().splitlines() if l.strip()]
                out[j['id']] = {'answer': ns['answer'] if 'answer' in ns else (printed[-1].strip() if printed else None)}
            else:
                exec(j['setup'], ns)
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
      jobs.push({ kind: 'tests', id: `ref:${x.id}`, item: x, setup: fence(x.solution_md), tests });
      jobs.push({ kind: 'tests', id: `starter:${x.id}`, item: x, setup: x.code, tests: x.tests?.visible || [] });
    }
  };
  items.forEach(walk);
  return jobs;
}

// A flow lesson's code cells (app/core/cell.js), run with real Python before a learner sees them: a cell with a check
// runs its solution, which must print check.output and pass the tests, and its starter, which must not already pass;
// a cell with no check runs its starter, which must end with the exception it names in `raises`, or run cleanly.
export function lessonCellJobs(topic) {
  const jobs = [];
  for (const s of Array.isArray(topic?.flow) ? topic.flow : []) {
    const c = s?.block;
    if (c?.type !== 'code_cell' || c.lang !== 'python' || typeof c.code !== 'string') continue;
    const tests = c.readonly ? [] : c.check?.tests || [];
    if (!c.readonly && hasCheck(c)) {
      if (typeof c.solution === 'string') jobs.push({ kind: 'cell', id: `cell-solution:${c.id}`, item: c, code: c.solution, tests, file: cellFile(c) });
      jobs.push({ kind: 'cell', id: `cell-starter:${c.id}`, item: c, code: c.code, tests, file: cellFile(c) });
    } else jobs.push({ kind: 'cell', id: `cell-run:${c.id}`, item: c, code: c.code, tests: [], file: cellFile(c) });
  }
  return jobs;
}

function judgeCell(job, r) {
  const c = job.item;
  const passes = () => !r.raised && (c.check?.output == null || !firstDiff(c.check.output, r.stdout)) && r.tests.every(Boolean);
  if (job.id.startsWith('cell-solution:')) {
    if (r.raised) return `${job.id}: the solution raises ${r.raised}`;
    const d = c.check?.output != null ? firstDiff(c.check.output, r.stdout) : null;
    if (d) return `${job.id}: the solution prints ${JSON.stringify(d.got)} on line ${d.line}, but check.output says ${JSON.stringify(d.expected)}`;
    const bad = r.tests.map((ok, i) => (ok ? null : c.check.tests[i].id)).filter(Boolean);
    return bad.length ? `${job.id}: the solution fails test ${bad.join(', ')}` : null;
  }
  if (job.id.startsWith('cell-starter:')) return passes() ? `${job.id}: the starter already passes the check: there is nothing for the learner to do` : null;
  if (c.raises) return r.raised === c.raises ? null : `${job.id}: the code should end with ${c.raises} (raises), but it ${r.raised ? `raises ${r.raised}` : 'runs cleanly'}`;
  return r.raised ? `${job.id}: the code raises ${r.raised}; a cell that is meant to fail names the exception in raises` : null;
}

export function judge(job, r) {
  const x = job.item;
  if (!r || r.error) return `${job.id}: ${r?.error || 'no result'}`;
  if (job.kind === 'cell') return judgeCell(job, r);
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

export function runPython(jobs) {
  if (!jobs.length) return {};
  // ADHY_PYTHON picks the interpreter, e.g. a python3.12 to match the app's Pyodide; python3 otherwise.
  const r = spawnSync(process.env.ADHY_PYTHON || 'python3', ['-I', '-c', HARNESS], { input: JSON.stringify(jobs.map(({ item, ...j }) => j)), encoding: 'utf8', timeout: 120e3 });
  if (r.status !== 0) throw new Error(`python harness failed: ${r.stderr.slice(0, 500)}`);
  return JSON.parse(r.stdout);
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
  const python = jobs.map((j) => judge(j, results[j.id])).filter(Boolean);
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
    for (const c of [...r.stock, ...r.lesson]) console.log(`  ${c.ok ? '✓' : '✗'} ${c.id.padEnd(15)} ${c.detail}`);
    console.log(`  ${r.python.failures.length ? '✗' : '✓'} python         ${r.python.ran} derivation, test and code-cell runs${r.python.failures.length ? `\n      ${r.python.failures.join('\n      ')}` : ', all reproduce'}`);
    if (!r.ok) bad++;
  }
  process.exitCode = bad ? 1 : 0;
}
