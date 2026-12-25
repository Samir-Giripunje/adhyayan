// Python on this computer (bridge/python-home.mjs, python-run.mjs, python.mjs and the /py/* routes). The unpacking is
// tried with a tiny archive built here; running needs the real one (npm run vendor) and is skipped, saying so, where it
// is not there. ADHY_PY_REQUIRE=1 (CI) makes that a failure.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { spawnSync, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, realpathSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from 'node:http';
import { createPythonHome, findArchive, unpack, pythonEnv, exeIn, MARKER } from '../../bridge/python-home.mjs';
import { createPyService, safeName } from '../../bridge/python-run.mjs';
import { promptJob, loadLines } from '../../app/core/prompt-load.js';
import { officialCourse, createPython } from '../../bridge/python.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
import { DEFAULT_CATALOG } from '../../bridge/catalog.mjs';
import { readManifest, pythonProblems } from '../../tools/vendor.mjs';
import { tmp } from '../tmp.js';

const CODE = fileURLToPath(new URL('../../', import.meta.url));
const unix = process.platform !== 'win32';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── a tiny archive ───────────────────────────────────────────────────────────────────────────────────────────────────
function tarOf(entries) {
  const blocks = [];
  for (const { name, data = '', type = '0', mode = 0o644, link = '' } of entries) {
    const body = Buffer.from(data);
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write(mode.toString(8).padStart(7, '0'), 100);
    h.write(body.length.toString(8).padStart(11, '0'), 124);
    h.write(type, 156);
    h.write(link, 157);
    h.write('ustar', 257);
    h.fill(32, 148, 156);
    h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
function fakeArchive(say = '3.13.18', more = []) {
  const dir = tmp('adhy-arch-');
  const file = join(dir, 'cpython.tar.gz');
  const buf = tarOf([{ name: 'python/', type: '5' }, { name: 'python/bin/python3.13', data: `#!/bin/sh\necho ${say}\n`, mode: 0o755 }, { name: 'python/bin/python3', type: '2', link: 'python3.13' }, ...more]);
  writeFileSync(file, buf);
  return { file, pin: { sha256: sha(buf), release: say } };
}

test('the vendor manifest pins the Python of each system: release URL, sum and size', () => {
  const m = readManifest();
  assert.deepEqual(pythonProblems(m), []);
  assert.deepEqual(Object.keys(m.python.targets), ['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64']);
  const bad = pythonProblems({ python: { version: '3', release: '1', targets: { 'sparc-x': { url: 'https://evil/x', sha256: 'no', bytes: 0 } } } });
  assert.equal(bad.length, 5, bad.join('\n'));
});

test('unpacking refuses names and links that leave the folder', async () => {
  for (const entry of [{ name: 'python/../../evil' }, { name: '/etc/evil' }, { name: 'python/bin/x', type: '2', link: '../../../etc/passwd' }, { name: 'python/bin/y', type: '2', link: '/etc/passwd' }]) {
    const { file } = fakeArchive('3.13.18', [entry]);
    const to = join(tmp('adhy-unpack-'), 'out');
    await assert.rejects(unpack(file, to), /outside its folder|link to/, entry.name);
  }
  assert.equal(existsSync('/etc/evil'), false);
});

describe('the runtime folder', { skip: !unix && 'the fake python is a shell script' }, () => {
  const make = (home, a, extra = {}) => createPythonHome({ home, pin: a.pin, archive: a.file, ...extra });

  test('two starts at the same time unpack once; the folder is whole; a second launch only looks', async () => {
    const home = tmp('adhy-rt-');
    const a = fakeArchive();
    const logs = [];
    const one = make(home, a, { log: (l) => logs.push(l) }), two = make(home, a, { log: (l) => logs.push(l) });
    assert.equal(one.state().state, 'idle');
    const [x, y] = await Promise.all([one.prepare(), two.prepare(), one.prepare()]);
    assert.equal(x.version, '3.13.18');
    assert.equal(y.exe, x.exe);
    assert.equal(logs.filter((l) => /unpacked/.test(l)).length, 1, logs.join('\n'));
    assert.deepEqual(readdirSync(join(home, 'runtime')), ['python-3.13']);
    assert.equal(realpathSync(join(x.dir, 'bin', 'python3')), realpathSync(x.exe));
    const again = make(home, a, { log: (l) => logs.push(l) });
    assert.equal(again.ready(), true);
    await again.prepare();
    assert.equal(logs.filter((l) => /unpacked/.test(l)).length, 1);
  });

  test('what a crash left is swept, a lock of a gone process is taken, a newer build replaces the old one only when nothing runs', async () => {
    const home = tmp('adhy-rt-');
    const rt = join(home, 'runtime');
    mkdirSync(join(rt, '.python-3.13.tmp-999999-abcd', 'bin'), { recursive: true });
    writeFileSync(join(rt, '.lock'), JSON.stringify({ pid: 999999, at: Date.now() }));
    const old = fakeArchive('3.13.18');
    await make(home, old).prepare();
    assert.deepEqual(readdirSync(rt), ['python-3.13']);
    const newer = fakeArchive('3.13.19');
    let busy = true;
    const h = make(home, newer, { busy: () => busy });
    assert.equal((await h.prepare()).version, '3.13.18', 'a program runs: the old build stays');
    busy = false;
    assert.equal((await h.prepare()).version, '3.13.19');
    assert.equal(JSON.parse(readFileSync(join(rt, 'python-3.13', MARKER), 'utf8')).sha256, newer.pin.sha256);
    assert.deepEqual(readdirSync(rt), ['python-3.13']);
  });

  // The note of which build is here is written again once the library is compiled, while the app is in use. Read halfway,
  // it said there was no Python, and a newer build was swapped in under the learner's running program.
  test('the note of the build here is whole at every moment, also while it is written again', async () => {
    const a = fakeArchive();
    for (let round = 0; round < 10; round++) {
      const home = tmp('adhy-rt-');
      let compiled;
      const h = make(home, a, { compile: () => ({ done: new Promise((r) => { compiled = r; }), stop() {} }) });
      await h.prepare();
      compiled(true); // the library is done while the app is in use: the note is written again now
      const note = join(h.dir, MARKER);
      // many reads between two turns of the loop: the file system's threads write meanwhile
      for (let turns = 0, seen = {}; !seen.compiled; turns++) {
        assert.ok(turns < 1000, 'the note is written again');
        for (let i = 0; i < 500 && !seen.compiled; i++) {
          const text = readFileSync(note, 'utf8');
          try { seen = JSON.parse(text); } catch { assert.fail(`round ${round}: the note was read as ${JSON.stringify(text)}`); }
        }
        await new Promise((r) => setImmediate(r));
      }
    }
  });

  test('too little room, a damaged archive, a Python the computer will not start: said plainly, nothing half-done stays', async () => {
    const a = fakeArchive();
    const cases = [
      [{ freeBytes: async () => 10e6 }, /300 MB/],
      [{}, /damaged/, { ...a, pin: { sha256: 'a'.repeat(64) } }],
      [{ test: async () => { throw Object.assign(new Error('Killed: 9'), {}); } }, /could not be set up/],
    ];
    for (const [extra, want, use = a] of cases) {
      const home = tmp('adhy-rt-');
      const h = make(home, use, extra);
      await assert.rejects(h.prepare());
      assert.equal(h.state().state, 'error');
      assert.match(h.state().message, want);
      assert.deepEqual(readdirSync(join(home, 'runtime')), []);
    }
  });
});

test('the environment of a program: nothing of the shell’s Python settings or the app’s own', () => {
  const env = pythonEnv({ X: '1' }, { PATH: '/bin', PYTHONHOME: '/x', PYTHONPATH: '/y', PYTHONUTF8: '1', ADHY_HOME: '/z', ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '-r x', HOME: '/h' });
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'PATH', 'PYTHONDONTWRITEBYTECODE', 'PYTHONIOENCODING', 'PYTHONNOUSERSITE', 'PYTHONUNBUFFERED', 'PYTHON_COLORS', 'X']);
});

test('file names: plain ones only', () => {
  for (const ok of ['report.py', 'prices.csv', 'stall/money.py', 'रिपोर्ट.py']) assert.equal(safeName(ok), true, ok);
  for (const no of ['../x.py', '/etc/passwd', 'a/b/c.py', '.hidden.py', 'a\\b.py', 'x/..', '', 'a. ', 'con:x']) assert.equal(safeName(no), false, no);
});

// ── running ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const archive = findArchive({ code: CODE });
if (!archive && process.env.ADHY_PY_REQUIRE === '1') test('the real Python is here', () => assert.fail('run npm run vendor first'));

describe('with the real Python', { skip: !archive && 'no vendor-python archive here (npm run vendor)', concurrency: false }, () => {
  const home = tmp('adhy-pyrun-');
  const m = readManifest().python;
  const runtime = createPythonHome({ home, pin: { ...m.targets[`${process.platform}-${process.arch}`], release: m.release }, archive });
  const service = createPyService({ home, code: CODE, python: runtime, longMs: 700, checkMs: 3000, stopMs: 1500 });
  let exe = null;
  after(() => service.close());

  // One run: every event, with what to do on the way.
  const run = (spec, on = () => {}) => new Promise((resolve, reject) => {
    const events = [];
    let handle = null;
    const pending = [];
    const emit = (batch) => {
      for (const e of batch) {
        events.push(e);
        if (handle) on(e, handle, events); else pending.push(e);
        if (e.type === 'end') { clearTimeout(limit); resolve({ events, end: e, out: (stream) => events.filter((x) => x.type === 'out' && (!stream || x.stream === stream)).map((x) => x.text).join('') }); }
      }
    };
    const limit = setTimeout(() => reject(new Error(`no end: ${JSON.stringify(events.slice(-5))}`)), 30000);
    service.run(spec, emit).then((h) => { handle = h; for (const e of pending.splice(0)) on(e, h, events); }, reject);
  });
  const of = (r, type) => r.events.filter((e) => e.type === type);
  // What plain `python3 report.py` says, for the same program in a folder of the same shape.
  const plain = (code, given = [], input = '') => {
    const dir = realpathSync(tmp('adhy-plain-'));
    writeFileSync(join(dir, 'report.py'), code);
    for (const g of given) writeFileSync(join(dir, g.name), g.code);
    const r = spawnSync(exe, ['report.py'], { cwd: dir, input, encoding: 'utf8', env: pythonEnv(), timeout: 20000 });
    const unwin = (t) => t.replace(/\r\n/g, '\n');
    return { stdout: unwin(r.stdout), stderr: unwin(r.stderr).split(`${dir}/`).join('').split(`${dir}\\`).join('') };
  };

  test('it unpacks and starts', async () => {
    exe = (await runtime.prepare()).exe;
    assert.match(execFileSync(exe, ['-c', 'print(6*7)'], { encoding: 'utf8' }), /42/);
  });

  test('a module in a package runs from the folder above it, with a program to start and without one; no path leaves the folder', async () => {
    const file = 'stall/receipt.py';
    const code = 'from .money import label\ndef receipt():\n    return label(2)\nif __name__ == "__main__":\n    print("alone", receipt())\n';
    const given = [{ name: 'stall/money.py', code: 'def label(p):\n    return f"Rs {p}"\n' }];
    const started = await run({ file, code, given: [...given, { name: 'till.py', code: 'from stall.receipt import receipt\nprint(receipt())\n' }], starter: 'till.py' });
    assert.deepEqual([started.end.how, started.out()], ['done', 'Rs 2\n'], JSON.stringify(started.end));
    const alone = await run({ file, code, given });
    assert.deepEqual([alone.end.how, alone.out()], ['done', 'alone Rs 2\n'], JSON.stringify(alone.end));
    for (const bad of ['../x.py', 'stall/../x.py', 'stall/../../x.py', '/tmp/x.py', 'a/b/c.py', 'stall\\x.py', '.stall/x.py', 'stall/.x.py', 'stall /x.py']) {
      await assert.rejects(() => service.run({ file: bad, code: '1\n' }, () => {}), (e) => e.code === 'bad_request', bad);
      await assert.rejects(() => service.check({ file: bad, code: '1\n', tests: [] }), (e) => e.code === 'bad_request', bad);
    }
  });

  test('lines, printed text with its line, names', async () => {
    const code = 'mon = 450\ndef show(x):\n    print("Rs", x)\nshow(mon)\nbig = list(range(100000))\n';
    const r = await run({ file: 'report.py', code });
    assert.equal(r.end.how, 'done');
    assert.deepEqual(r.end.ran, [1, 2, 3, 4, 5]);
    assert.equal(r.end.lines, 1);
    assert.deepEqual(of(r, 'line').map((e) => [e.n, e.round]), [[1, 1], [2, 1], [4, 1], [3, 1], [5, 1]]);
    assert.deepEqual(of(r, 'out').map((e) => [e.text, e.stream, e.line, e.from]), [['Rs 450\n', 'o', 3, 4]]);
    const names = of(r, 'names').at(-1);
    assert.equal(names.values.mon.repr, '450');
    assert.equal(names.values.big.type, 'list');
    assert.ok(names.values.big.repr.length <= 80);
    assert.deepEqual(Object.keys(names.values).sort(), ['big', 'mon']);
  });

  test('the debugger never steps into the app’s own files, at the end of the program or into a print', async () => {
    const step = async (code, keys) => {
      const r = await run({ file: 'report.py', code }, (e, h) => { if (e.type === 'wait') h.send(keys.shift() ?? 'c'); });
      assert.equal(r.end.how, 'done');
      assert.doesNotMatch(r.out(), /sitecustomize|helper-[0-9a-f]{8}/);
      return r.out();
    };
    await step('breakpoint()\na = 1\nb = 2\n', ['n', 's', 's', 's', 's', 's', 's']);
    const out = await step('def late(n):\n    print("late", n)\n    return n * 2\nbreakpoint()\nx = late(3)\nprint(x)\n', ['s', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's']);
    assert.match(out, /report\.py\(2\)late\(\)/); // his own function is still stepped into
    assert.match(out, /late 3/);
  });

  test('errors are exactly what python3 report.py prints', async () => {
    for (const code of ['a = [1]\ndef g():\n    return a + "x"\nprint("first")\ng()\n', 'Print("hi")\n', 'import nothing_here\n', 'x = 1\nraise SystemExit("bye")\n']) {
      const r = await run({ file: 'report.py', code });
      const p = plain(code);
      if (code.includes('SystemExit')) { assert.equal(r.end.how, 'done'); assert.equal(r.out('e'), p.stderr); continue; }
      assert.equal(r.end.how, 'error', code);
      assert.equal(r.end.error.traceback, p.stderr, code);
      assert.equal(r.out('o'), p.stdout);
    }
    const r = await run({ file: 'report.py', code: 'a = 1\nb = a + "x"\n' });
    assert.deepEqual([r.end.error.type, r.end.error.line, r.end.error.col, r.end.error.endCol, r.end.ran], ['TypeError', 2, 4, 11, [1, 2]]);
  });

  test('a file Python cannot read has run nothing', async () => {
    const r = await run({ file: 'report.py', code: 'x = 1\nprint(x)\nboxes = (x // 12\n' });
    assert.equal(r.end.how, 'error');
    assert.deepEqual(r.end.ran, []);
    assert.equal(r.end.error.unread, true);
    assert.equal(r.end.error.line, 3);
    assert.equal(of(r, 'line').length, 0);
  });

  test('__name__, the folder on the path, a file named like a module of ours, and the recursion limit are untouched', async () => {
    const code = 'import json, sys\nprint(__name__, json.WHO, sys.argv)\n';
    const given = [{ name: 'json.py', code: 'WHO = "his"\n' }];
    assert.equal((await run({ file: 'report.py', code, given })).out(), "__main__ his ['report.py']\n");
    const deep = 'import sys\ndef f(n):\n    print(n)\n    f(n + 1)\ntry:\n    f(1)\nexcept RecursionError:\n    print("stopped", sys.getrecursionlimit())\n';
    const r = await run({ file: 'report.py', code: deep });
    assert.equal(r.out('o'), plain(deep).stdout);
    assert.equal(r.end.partial, true, 'near the limit the line events step aside');
    const endless = 'def f(n):\n    return f(n + 1)\nf(1)\n';
    assert.equal((await run({ file: 'report.py', code: endless })).end.error.traceback, plain(endless).stderr);
  });

  test('a given program started in its place', async () => {
    const r = await run({ file: 'tally.py', code: 'def add(a, b):\n    print("adding")\n    return a + b\n', given: [{ name: 'main.py', code: 'from tally import add\nprint(add(2, 3))\n' }], starter: 'main.py' });
    assert.equal(r.out('o'), 'adding\n5\n');
    assert.deepEqual(r.end.ran, [1, 2, 3]);
    assert.equal(of(r, 'out')[0].line, 2);
  });

  test('input(): wait after the question, then the answer goes in', async () => {
    const code = 'name = input("Your name? ")\nprint("Hello", name)\n';
    const r = await run({ file: 'report.py', code }, (e, h) => { if (e.type === 'wait') h.send('Ravi ₹'); });
    assert.equal(r.out('o'), 'Your name? Hello Ravi ₹\n');
    const i = r.events.findIndex((e) => e.type === 'wait');
    assert.equal(r.events[i].prompt, 'Your name? ');
    assert.ok(r.events.slice(0, i).some((e) => e.type === 'out' && e.text === 'Your name? '), 'the question is shown before the typing place');
    assert.equal(r.end.how, 'done');
  });

  test('a program that ends while held loses nothing: it waits for more(), and only then is over', async () => {
    let pauses = 0, before = 0;
    const r = await run({ file: 'report.py', code: 'for i in range(6000):\n    print(i)\n' }, (e, h, events) => {
      if (e.type !== 'pause') return;
      pauses += 1;
      // long after Python has ended by itself
      setTimeout(() => { before = events.filter((x) => x.type === 'end').length; h.more(); }, 2500);
    });
    assert.deepEqual([pauses, before, r.end.how, r.end.lines], [1, 0, 'done', 6000]);
    assert.ok(r.out('o').endsWith('\n5999\n'));
    let stoppedAt = 0;
    const s = await run({ file: 'report.py', code: 'for i in range(6000):\n    print(i)\n' }, (e, h) => { if (e.type === 'pause') setTimeout(() => { stoppedAt = Date.now(); h.stop(); }, 600); });
    assert.deepEqual([s.end.how, s.end.why], ['stopped', 'user']);
    assert.ok(stoppedAt && Date.now() - stoppedAt < 1000);
  });

  test('a flood: held at 5,000 lines, more() gives the next 5,000, Stop ends it at once', async () => {
    let pauses = 0, stoppedAt = 0;
    const r = await run({ file: 'report.py', code: 'n = 0\nwhile True:\n    n += 1\n    print(n)\n' }, (e, h, events) => {
      if (e.type !== 'pause') return;
      pauses += 1;
      if (pauses === 1) {
        const lines = events.filter((x) => x.type === 'out').map((x) => x.text).join('').split('\n').length - 1;
        assert.equal(lines, 5000);
        setTimeout(() => h.more(), 900);
      } else { stoppedAt = Date.now(); h.stop(); }
    });
    assert.equal(pauses, 2);
    assert.equal(r.end.how, 'stopped');
    assert.ok(Date.now() - stoppedAt < 2500);
    assert.equal(r.out('o').split('\n').length - 1, 10000);
    // Windows cannot send an interrupt to a program: Stop ends it at once, with nothing said
    if (unix) assert.match(r.end.error.traceback, /KeyboardInterrupt/);
    if (unix) assert.doesNotMatch(r.end.error.traceback, /sitecustomize/);
  });

  test('a long run says so once and is never ended by itself; samples carry the line; Stop ends it', async () => {
    const r = await run({ file: 'report.py', code: 'total = 0\nwhile True:\n    total += 1\n' }, (e, h) => { if (e.type === 'long') setTimeout(() => h.stop(), 200); });
    assert.equal(of(r, 'long').length, 1);
    assert.equal(r.end.how, 'stopped');
    const lines = of(r, 'line');
    assert.ok(lines.length > 2000 && lines.length < 2100, String(lines.length));
    assert.ok([2, 3].includes(lines.at(-1).n));
    assert.deepEqual(r.end.ran, [1, 2, 3]);
    assert.ok(of(r, 'names').length <= 201);
  });

  test('a program that will not be interrupted is ended with all it started', async () => {
    const code = 'import subprocess, sys, signal, time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\nc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])\nprint(c.pid)\ntime.sleep(60)\n';
    let kid = 0;
    const r = await run({ file: 'report.py', code }, (e, h) => { if (e.type === 'out' && !kid && /\d/.test(e.text)) { kid = +e.text; h.stop(); } });
    assert.equal(r.end.how, 'stopped');
    await sleep(300);
    assert.throws(() => process.kill(kid, 0), 'the program it started is gone too');
  });

  test('a second run ends the first', async () => {
    const first = run({ file: 'report.py', code: 'import time\nprint("a")\ntime.sleep(60)\n' });
    await sleep(600);
    const second = await run({ file: 'report.py', code: 'print("b")\n' });
    assert.equal((await first).end.how, 'stopped');
    assert.equal(second.out(), 'b\n');
    assert.equal(service.running(), false);
  });

  test('his own file is never written over; a missing one is made', async () => {
    const mine = join(home, 'python', 'reports', 'report.py');
    await run({ file: 'report.py', code: 'print("made")\n', where: 'mine' });
    assert.equal(readFileSync(mine, 'utf8'), 'print("made")\n');
    writeFileSync(mine, 'print("his own")\n');
    const r = await run({ file: 'report.py', code: 'print("the lesson’s")\n', where: 'mine', given: [{ name: 'prices.txt', code: '1\n' }] });
    assert.equal(r.out(), 'his own\n');
    assert.equal(readFileSync(mine, 'utf8'), 'print("his own")\n');
    assert.ok(!existsSync(join(home, 'python', 'reports', '__pycache__')));
  });

  test('check: the folder as it was before the run, his answers typed again, an end after its time', async () => {
    const dir = join(home, 'python', 'reports');
    const code = 'n = int(open("count.txt").read())\nopen("count.txt", "w").write(str(n + 1))\nname = input("? ")\nprint(n, name)\n';
    writeFileSync(join(dir, 'count.txt'), '1');
    writeFileSync(join(dir, 'report.py'), code);
    await run({ file: 'report.py', code, where: 'mine' }, (e, h) => { if (e.type === 'wait') h.send('Ravi'); });
    assert.equal(readFileSync(join(dir, 'count.txt'), 'utf8'), '2');
    const r = await service.check({ file: 'report.py', code, tests: [{ id: 't', code: 'assert n == 1 and name == "Ravi", "again"' }], typed: ['Ravi'] });
    assert.deepEqual(r.tests, [{ id: 't', passed: true }], JSON.stringify(r));
    assert.equal(r.stdout, '? 1 Ravi\n');
    assert.equal(readFileSync(join(dir, 'count.txt'), 'utf8'), '2', 'the check never touches his folder');
    const slow = await service.check({ file: 'x.py', code: 'while True:\n    pass\n', tests: [] });
    assert.equal(slow.error.type, 'Timeout');
    const bad = await service.check({ file: 'x.py', code: '1/0\n', tests: [] });
    assert.deepEqual([bad.error.type, bad.error.line], ['ZeroDivisionError', 1]);
    assert.doesNotMatch(bad.error.traceback, /adhy-py/);
  });

  test('the >>> prompt: input() waits for its answer, and Stop ends the question', async () => {
    const events = [];
    const p = await service.prompt((batch) => events.push(...batch));
    let seen = 0;
    const next = async () => { for (let i = 0; i < 300; i++) { const w = events.filter((e) => e.type === 'wait'); if (w.length > seen) return w[seen++]; await sleep(20); } return null; };
    const said = () => events.filter((e) => e.type === 'out').map((e) => e.text).join('');
    await next();
    p.send('n = input("Minutes? ")');
    assert.deepEqual(await next(), { type: 'wait', prompt: 'Minutes? ', asks: true });
    assert.match(said(), /Minutes\? $/);
    p.send('480'); assert.equal((await next()).prompt, '>>> ');
    p.send('int(n) + 1'); await next();
    assert.match(said(), /481/);
    p.send('input()'); assert.equal((await next()).asks, true);
    p.stop(); assert.equal((await next()).prompt, '>>> ');
    assert.match(said(), /KeyboardInterrupt/);
    p.close();
  });

  test('the >>> prompt takes the screen’s hidden load: given files and program names, and input() does not wait', async () => {
    const events = [];
    const p = await service.prompt((batch) => events.push(...batch));
    const said = () => events.filter((e) => e.type === 'out').map((e) => e.text).join('');
    const until = async (re) => { for (let i = 0; i < 300 && !re.test(said()); i++) await sleep(20); assert.match(said(), re); };
    // longer than one line may be (the bridge cuts a line at 20,000 characters)
    const big = `TEA = 30\n# ${'x'.repeat(17000)}\n`;
    const job = promptJob({ file: 'main.py', given: [{ name: 'shop.py', code: big }] }, 'import shop\ntotal = shop.TEA * 2\nname = input()');
    for (const line of loadLines(job)) { assert.ok(line.length < 20000); p.send(line); }
    await until(/adhy-loaded:stopped/);
    assert.ok(!events.some((e) => e.asks), 'nothing asked the learner for input');
    p.send('total, shop.TEA'); await until(/\(60, 30\)/);
    p.close();
  });

  test('the >>> prompt: sums echo, a block, errors, Stop, close', async () => {
    const events = [];
    const waits = [];
    const p = await service.prompt((batch) => events.push(...batch));
    const next = async () => { const before = waits.length; for (let i = 0; i < 300; i++) { const w = events.filter((e) => e.type === 'wait'); if (w.length > before) { waits.push(w.at(-1)); return w.at(-1).prompt; } if (events.some((e) => e.type === 'end')) return 'end'; await sleep(20); } return 'none'; };
    const said = () => events.filter((e) => e.type === 'out').map((e) => e.text).join('');
    assert.equal(await next(), '>>> ');
    p.send('450 + 510');
    assert.equal(await next(), '>>> ');
    assert.match(said(), /960/);
    p.send('for i in range(2):'); assert.equal(await next(), '... ');
    p.send('    print(i)'); assert.equal(await next(), '... ');
    p.send(''); assert.equal(await next(), '>>> ');
    assert.match(said(), /0\n1\n/);
    p.send('prnt(1)'); await next();
    assert.match(said(), /NameError: name 'prnt' is not defined/);
    p.send('while True: pass'); assert.equal(await next(), '... ');
    p.send(''); await sleep(400);
    p.stop();
    await next();
    if (unix) assert.match(said(), /KeyboardInterrupt/);
    p.close();
    await sleep(200);
    assert.equal(events.at(-1).type, 'end');
    assert.equal(service.running(), false);
  });

  test('his file runs in ITS folder: the module and the data beside it are found, and its .venv is used', async () => {
    const dir = join(home, 'python', 'dbwork');
    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(join(dir, 'rides.py'), 'FARE = 40\n');
    writeFileSync(join(dir, 'log.db'), 'rows');
    const code = 'import rides, os, sys\nprint(rides.FARE, open("log.db").read(), os.path.basename(os.getcwd()), sys.prefix != sys.base_prefix)\n';
    writeFileSync(join(dir, 'serve.py'), code);
    const r = await run({ file: 'serve.py', folder: 'dbwork', code: 'not used: the file is there\n', where: 'mine' });
    assert.equal(r.out(), '40 rows dbwork False\n', r.out('e'));
    writeFileSync(join(dir, 'tests', 'test_x.py'), 'import os\nprint(os.path.basename(os.getcwd()))\n');
    assert.equal((await run({ file: 'tests/test_x.py', folder: 'dbwork', where: 'mine' })).out(), 'dbwork\n');

    // a .venv made with the app's Python, with something installed in it
    execFileSync(exe, ['-m', 'venv', '--without-pip', join(dir, '.venv')]);
    const lib = join(dir, '.venv', unix ? 'lib' : 'Lib');
    const site = unix ? join(lib, readdirSync(lib)[0], 'site-packages') : join(lib, 'site-packages');
    writeFileSync(join(site, 'installed_here.py'), 'WHAT = "from the venv"\n');
    writeFileSync(join(dir, 'serve.py'), 'import installed_here, rides, sys\nprint(installed_here.WHAT, rides.FARE, sys.prefix.endswith(".venv"))\n');
    const v = await run({ file: 'serve.py', folder: 'dbwork', where: 'mine' });
    assert.equal(v.out(), 'from the venv 40 True\n', v.out('e'));
    assert.equal(v.events[0].python, '.venv');
    const checked = await service.check({ file: 'serve.py', folder: 'dbwork', where: 'mine', code: 'import installed_here\n', tests: [{ id: 't', code: 'import installed_here' }] });
    assert.equal(checked.tests[0].passed, true, JSON.stringify(checked));
    // one that cannot work is left alone, and the run says so
    writeFileSync(join(dir, '.venv', 'pyvenv.cfg'), 'home = /nowhere\n');
    writeFileSync(join(dir, 'serve.py'), 'print(1)\n');
    const broken = await run({ file: 'serve.py', folder: 'dbwork', where: 'mine' });
    assert.equal(broken.out(), '1\n');
    assert.match(broken.events[0].note, /Make it again/);
    // no way out, and no link
    for (const [file, folder] of [['../x.py', 'dbwork'], ['serve.py', '..'], ['serve.py', 'versions']]) await assert.rejects(() => service.run({ file, folder, where: 'mine' }, () => {}), (e) => e.code === 'bad_request' || e.code === 'bad_folder', `${folder} ${file}`);
    symlinkSync(tmp('adhy-elsewhere-'), join(dir, 'linked'));
    await assert.rejects(() => service.run({ file: 'linked/x.py', folder: 'dbwork', where: 'mine' }, () => {}), (e) => e.code === 'bad_request');
  });

  test('close ends what runs, and a next start ends what a killed app left', async () => {
    const svc = createPyService({ home, code: CODE, python: runtime });
    let pid = 0;
    await new Promise((done) => svc.run({ file: 'report.py', code: 'import os, time\nprint(os.getpid())\ntime.sleep(60)\n' }, (b) => { for (const e of b) if (e.type === 'out') { pid = +e.text; done(); } }));
    const note = JSON.parse(readFileSync(join(home, 'runtime', 'running.json'), 'utf8'));
    assert.deepEqual(note.map((n) => n.pid), [pid]);
    // as after a killed app: its owner is gone
    writeFileSync(join(home, 'runtime', 'running.json'), JSON.stringify([{ pid, owner: 999999 }]));
    const next = createPyService({ home, code: CODE, python: runtime });
    await next.swept();
    await sleep(200);
    assert.throws(() => process.kill(pid, 0));
    next.close();
    svc.close();
  });

  test('a chart of the run: handed over by a given file, it comes with the end of a run that went to its end', async () => {
    const given = [{ name: 'sale.py', code: 'import sys\n\ndef chart(spec):\n    show = getattr(sys, "adhy_chart", None)\n    if show:\n        show(spec)\n' }];
    const go = async (code, on) => (await run({ file: 'concert.py', code, given }, on)).end;
    const ok = await go('import sale\nsale.chart({"a": [1, 2.5, (3, True, None)], "s": "é\\n"})\nsale.chart({"n": 2})\nprint("done")\n');
    assert.deepEqual([ok.how, JSON.parse(ok.chart)], ['done', { n: 2 }], 'the last call is the chart');
    const all = await go('import sale\nsale.chart({"a": [1, 2.5, (3, True, None)], "s": "é\\n"})\n');
    assert.deepEqual(JSON.parse(all.chart), { a: [1, 2.5, [3, true, null]], s: 'é\n' });
    assert.match((await go('import sale\nsale.chart({"n": float("inf")})\n')).chart, /^!a number is not finite/);
    assert.match((await go('import sale\nsale.chart({1, 2})\n')).chart, /^!Object of type set/);
    const crash = await go('import sale\nsale.chart({"n": 1})\n1 / 0\n');
    assert.deepEqual([crash.how, 'chart' in crash], ['error', false]);
    const left = await go('import sale, sys\nsale.chart({"n": 1})\nsys.exit(1)\n');
    assert.equal('chart' in left, false);
    const stopped = await go('import sale\nsale.chart({"n": 1})\nprint("on")\nwhile True:\n    pass\n', (e, handle) => { if (e.type === 'out') handle.stop(); });
    assert.deepEqual([stopped.how, 'chart' in stopped], ['stopped', false]);
  });
});

// ── who may ask ──────────────────────────────────────────────────────────────────────────────────────────────────────
test('only a course from the built-in catalogue may use this computer’s Python', () => {
  const root = tmp('adhy-lib-'), home = tmp('adhy-home-');
  const reg = (courses) => writeFileSync(join(root, '.courses.json'), JSON.stringify({ format: 'adhy.installed/1', courses }));
  reg({ python: { source: 'catalogue', official: true, sha256: 'a' }, byfile: { source: 'file', official: true, sha256: 'b' }, other: { source: 'catalogue', sha256: 'c' }, older: { source: 'catalogue', sha256: 'd' } });
  mkdirSync(join(home, 'cache'), { recursive: true });
  writeFileSync(join(home, 'cache', 'catalog.json'), JSON.stringify({ url: DEFAULT_CATALOG, catalog: { courses: [{ id: 'older', sha256: 'd' }] } }));
  const ok = (course) => officialCourse({ root, home, course });
  assert.deepEqual(['python', 'byfile', 'other', 'older', 'nothing', '../x', undefined].map(ok), [true, false, false, true, false, false, false]);
  writeFileSync(join(home, 'cache', 'catalog.json'), JSON.stringify({ url: 'https://evil.example/catalog.json', catalog: { courses: [{ id: 'older', sha256: 'd' }] } }));
  assert.equal(ok('older'), false);
});

test('where Python is not switched on, the app keeps the browser’s', () => {
  const py = createPython({ home: tmp('adhy-h-'), code: CODE, root: tmp('adhy-r-'), platform: 'linux', arch: 'x64', env: {} });
  assert.equal(py.enabled, false);
  py.close();
});

test('the bridge: no website, no program without the key, and no unofficial course can start Python', async () => {
  const origin = 'http://127.0.0.1:5999';
  const calls = [];
  const python = {
    enabled: true, key: 'k'.repeat(32), official: (c) => c === 'python',
    home: { state: () => ({ state: 'ready', version: '3.13.18', message: '' }), ready: () => true, prepare: async () => { calls.push('prepare'); } },
    service: { check: async () => { calls.push('check'); return { tests: [], stdout: '', error: null }; }, run: async (b, emit) => { calls.push('run'); emit([{ type: 'start' }, { type: 'end', how: 'done' }]); return { id: 'i', end() {} }; }, prompt: async () => { calls.push('prompt'); return { id: 'j', end() {} }; }, get: () => null },
  };
  const server = createBridge({ providers: {}, token: 't'.repeat(32), origins: [origin], python });
  const port = await listen(server, 0);
  const ask = (path, { headers = {}, body = { course: 'python' }, method = 'POST', host } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { ...(host ? { host } : {}), origin, authorization: `Bearer ${'t'.repeat(32)}`, 'x-adhy-python': python.key, 'content-type': 'application/json', ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(method === 'POST' ? JSON.stringify(body) : undefined);
  });
  try {
    for (const path of ['/py/run', '/py/check', '/py/prompt', '/py/prepare']) {
      assert.equal((await ask(path, { headers: { origin: 'https://evil.example' } })).status, 403, path);
      assert.equal((await ask(path, { headers: { origin: 'null' } })).status, 403, path);
      assert.equal((await ask(path, { host: 'evil.example' })).status, 403, path);
      assert.equal((await ask(path, { headers: { authorization: 'Bearer nope' } })).status, 401, path);
      assert.equal((await ask(path, { headers: { 'x-adhy-python': '' } })).status, 403, path);
      assert.equal((await ask(path, { headers: { 'x-adhy-python': 't'.repeat(32) } })).status, 403, path);
      assert.equal((await ask(path, { body: { course: 'by-file' } })).status, 403, path);
      assert.equal((await ask(path, { body: {} })).status, 403, path);
    }
    assert.deepEqual(calls, [], 'nothing was started');
    const state = JSON.parse((await ask('/py/state?course=by-file', { method: 'GET' })).text);
    assert.equal(state.kind, 'none');
    assert.equal(JSON.parse((await ask('/py/state?course=python', { method: 'GET' })).text).kind, 'real');
    const ran = await ask('/py/run');
    assert.match(ran.text, /event: events\ndata: \[\{"type":"start"\}/);
    assert.equal((await ask('/py/check')).status, 200);
    assert.deepEqual(calls, ['run', 'check']);
    const preflight = await ask('/py/run', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
    assert.equal(preflight.status, 403);
  } finally { server.close(); server.closeAllConnections(); }
});

// The web's Python is written inside a script, and this computer's tests may have no Pyodide to start it with.
test('the worker of the web\'s Python is a script that can be read', async () => {
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, ['--check', new URL('../../app/py-worker.js', import.meta.url).pathname], { stdio: 'pipe' });
});
