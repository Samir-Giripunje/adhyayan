// Practice code and debug items in the Referee's Python (tools/stock-check.mjs) run the way the app runs them
// (app/py-worker.js): under the item's own file name (`file`, else "<your code>"), with the source in linecache and
// __file__ set, so a check that reads the learner's source back and reruns it on other data (the pilot's "works for
// any number of seconds" tests) really runs there; and in a temp folder, so code that writes files never writes into
// the folder the command was started from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pythonJobs, runPython, judge } from '../../tools/stock-check.mjs';
import { practiceFile, PRACTICE_FILE } from '../../app/core/cell.js';
import { itemIssues } from '../../app/core/stock.js';
import { validator, code, readJson } from '../../tools/node.mjs';
import { CONTENT, REPO } from '../content.mjs';

// The pilot's multi-data check (py-whole-division set-4), reading the learner's source from linecache by `who`.
const multi = (who) => `import io, contextlib, linecache, re
_src = ''.join(linecache.getlines(${who}))
def _run(src, data):
    lines = src.split('\\n')
    for name, val in data:
        for i, line in enumerate(lines):
            if re.match(r'^' + name + r'\\s*=(?!=)', line):
                lines[i] = name + ' = ' + repr(val)
                break
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec('\\n'.join(lines), {'__name__': '__main__'})
    return buf.getvalue()
REF = 'seconds = 4000\\nminutes = seconds // 60\\nleft = seconds % 60\\nprint(minutes, "min", left, "s")'
if _src:
    for data in [[('seconds', 59)], [('seconds', 3600)]]:
        got, want = _run(_src, data), _run(REF, data)
        assert got == want, 'With ' + repr(data) + ' your script prints ' + repr(got.strip()) + '; expected ' + repr(want.strip())`;
const GOOD = 'seconds = 4000\nminutes = seconds // 60\nleft = seconds % 60\nprint(minutes, "min", left, "s")';
// The broken variant: the parts are right for 4000, but the print line types in the answer.
const TYPED = 'seconds = 4000\nminutes = seconds // 60\nleft = seconds % 60\nprint(66, "min", 40, "s")';
const STARTER = 'seconds = 4000\nminutes = 0\nleft = 0\nprint(minutes, "min", left, "s")';
const item = (solution, { file, who = `'${PRACTICE_FILE}'` } = {}) => ({
  id: 'py-timer/set-4', kind: 'code', class: 'code', topic: 'py-timer', ...(file ? { file } : {}),
  code: STARTER, solution_md: `\`\`\`python\n${solution}\n\`\`\``,
  tests: { visible: [
    { id: 't1', name: 'full minutes and seconds left', code: 'assert minutes == seconds // 60\nassert left == seconds % 60' },
    { id: 't2', name: 'works for any number of seconds', code: multi(who) },
  ], held_out_ref: 'held-out.json#py-timer/set-4' },
});
const failures = (it) => {
  const jobs = pythonJobs([it], {});
  const res = runPython(jobs);
  return jobs.map((j) => judge(j, res[j.id], res)).filter(Boolean);
};

test('stock-check runs a practice check the way the app does: a solution that types in the answer now fails the multi-data test', () => {
  assert.deepEqual(failures(item(GOOD)), [], 'the real solution passes; the starter fails a visible test');
  // the broken variant: before, the harness ran the solution without its source in linecache, so the multi-data test
  // found no source and passed (the job below shows that by reading a file name the code does not run under); now it
  // runs on the other data and fails
  assert.deepEqual(failures(item(TYPED)), ['ref:py-timer/set-4: reference fails 1 of 2 tests']);
  assert.deepEqual(failures(item(TYPED, { who: "'some-other-name.py'" })), [], 'with no source to read the check passes trivially: what the old harness did');
  // with its own file, the item's code runs under it, and a test reads it back through __file__
  assert.deepEqual(failures(item(GOOD, { file: 'timer.py', who: '__file__' })), []);
  assert.deepEqual(failures(item(TYPED, { file: 'timer.py', who: '__file__' })), ['ref:py-timer/set-4: reference fails 1 of 2 tests']);
});

test('the file a practice item runs under: its own `file` for code and debug items, else "<your code>"; a test that reads the other name is flagged', () => {
  assert.equal(practiceFile({ kind: 'code' }), '<your code>');
  assert.equal(practiceFile({ kind: 'debug', file: 'invoice.py' }), 'invoice.py');
  assert.equal(practiceFile({ kind: 'code', file: 'Invoice.PY' }), '<your code>', 'not a plain file name');
  assert.equal(practiceFile({ kind: 'single', file: 'invoice.py' }), '<your code>');
  const jobs = pythonJobs([item(GOOD, { file: 'timer.py' })], {});
  assert.deepEqual(jobs.map((j) => [j.id, j.file]), [['ref:py-timer/set-4', 'timer.py'], ['starter:py-timer/set-4', 'timer.py']]);

  // the schema takes `file` on an item; the item gate keeps it to code and debug items, and flags a check that reads
  // "<your code>" when the code runs under another name (it would pass without running)
  const real = readJson(join(CONTENT, 'atlas', 'topics', 'emb-cosine', 'items.json')).find((x) => x.kind === 'code');
  const v = validator();
  assert.deepEqual(v('items', [{ ...real, file: 'cosine.py' }]), []);
  assert.ok(v('items', [{ ...real, file: 'cosine sim.py' }]).length > 0, 'a file name with a space is refused');
  const profiles = readJson(code('framework', 'profiles.json'));
  assert.deepEqual(itemIssues({ ...real, file: 'cosine.py' }, profiles), []);
  const mcq = readJson(join(CONTENT, 'atlas', 'topics', 'emb-cosine', 'items.json')).find((x) => x.kind === 'single');
  assert.deepEqual(itemIssues({ ...mcq, file: 'cosine.py' }, profiles), [`${mcq.id}: file is for code and debug items (the name their code runs under), not single`]);
  const reads = { ...real, file: 'cosine.py', tests: { ...real.tests, visible: [...real.tests.visible, { id: 't9', name: 'any data', code: multi("'<your code>'") }] } };
  assert.deepEqual(itemIssues(reads, profiles), [`${real.id}: test t9 reads "<your code>", but this item runs as cosine.py: read linecache.getlines(__file__)`]);
});

// The app's harness (app/py-worker.js), as Pyodide runs it, with a CPython of the same version.
const PY312 = [process.env.ADHY_PYTHON, 'python3.12'].filter(Boolean).find((p) => /^Python 3\.12\./.test(spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout || ''));
const HARNESS = /const HARNESS = `([\s\S]*?)`;/.exec(readFileSync(code('app', 'py-worker.js'), 'utf8'))[1];
const appRun = (src, file, tests = []) => {
  const call = `\nprint(__adhy_run("", ${JSON.stringify(src)}, ${JSON.stringify(JSON.stringify(tests))}, ${JSON.stringify(file)}))\n`;
  const r = spawnSync(PY312, ['-I', '-c', HARNESS + call], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test('the app runs a practice item under its file: the traceback names invoice.py, and the multi-data check judges as stock-check does', { skip: PY312 ? false : 'no python3.12 on this machine (set ADHY_PYTHON)' }, () => {
  const r = appRun('def total(rows):\n    return sum(rows)\n\nprint(total(["1200", "850"]))', 'invoice.py');
  assert.equal(r.error.type, 'TypeError');
  assert.match(r.error.traceback, /File "invoice\.py", line 4, in <module>[\s\S]*File "invoice\.py", line 2, in total/);
  assert.doesNotMatch(r.error.traceback, /<your code>/);
  const tests = item(GOOD, { file: 'timer.py', who: '__file__' }).tests.visible;
  assert.deepEqual(appRun(GOOD, 'timer.py', tests).tests.map((t) => t.passed), [true, true]);
  const typed = appRun(TYPED, 'timer.py', tests).tests;
  assert.deepEqual(typed.map((t) => t.passed), [true, false]);
  assert.match(typed[1].message, /With \[\('seconds', 59\)\] your script prints '66 min 40 s'; expected '0 min 59 s'/);
  // the default name, as before
  assert.deepEqual(appRun(TYPED, '<your code>', item(TYPED).tests.visible).tests.map((t) => t.passed), [true, false]);
});

test('stock-check runs Python in a temp folder: code that writes a file never writes into the folder it was started from', () => {
  const before = existsSync(join(REPO, 'ra1.txt')) || existsSync(join(process.cwd(), 'ra1.txt'));
  const res = runPython([
    { kind: 'tests', id: 'w', file: 'files.py', setup: 'with open("ra1.txt", "w") as f:\n    f.write("Ada\\nGrace\\n")', tests: [{ id: 'a', code: 'assert open("ra1.txt").read() == "Ada\\nGrace\\n"' }] },
    { kind: 'derive', id: 'cwd', code: 'import os\nanswer = os.path.realpath(os.getcwd())' },
  ]);
  assert.deepEqual(res.w, { tests: [true] }, 'the code wrote its file and read it back');
  const where = res.cwd.answer;
  assert.notEqual(where, realpathSync(REPO));
  assert.notEqual(where, realpathSync(process.cwd()));
  assert.equal(existsSync(where), false, 'the folder it ran in is removed afterwards');
  if (!before) {
    assert.equal(existsSync(join(REPO, 'ra1.txt')), false, 'nothing written into the repo');
    assert.equal(existsSync(join(process.cwd(), 'ra1.txt')), false, 'nothing written into the working folder');
  }
});

test('stock-check runs sqlite3 code with the same plan words the app prints (app/py-worker.js, SQLite in Pyodide)', () => {
  const setup = 'import sqlite3\ndb = sqlite3.connect(":memory:")\ndb.execute("CREATE TABLE t (a INTEGER, b INTEGER)")\ndef plan():\n    return [r[-1] for r in db.execute("EXPLAIN QUERY PLAN SELECT b FROM t WHERE a = 1")]\nbefore = plan()\ndb.execute("CREATE INDEX t_a ON t (a)")';
  const res = runPython([{ kind: 'tests', id: 's', file: 'plan.py', setup, tests: [{ id: 'a', code: 'assert before == ["SCAN t"]\nassert plan() == ["SEARCH t USING INDEX t_a (a=?)"]' }] }]);
  assert.deepEqual(res.s, { tests: [true] });
});
