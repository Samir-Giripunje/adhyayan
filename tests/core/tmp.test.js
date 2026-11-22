// tests/tmp.js, tmp-guard.js and tmp-reaper.js: the tests' temp folders live under one run folder that goes when the run ends, a killed run's folder is
// swept once it is stale, and nothing outside an adhy-test-<pid>-<hex> folder in the OS temp folder is ever removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, existsSync, symlinkSync, utimesSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { tmp, scratch, RUN, OWNER, RUN_NAME, isRunPath, runFolderOf, removeRunPath, sweepStale, pruneCache, CDN_CACHE } from '../tmp.js';

const HELPER = fileURLToPath(new URL('../tmp.js', import.meta.url));
const REAPER = fileURLToPath(new URL('../tmp-reaper.js', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOURS = 3600e3;

test('tmp(): every folder is inside this run\'s adhy-test-<pid>-<hex> folder in the OS temp folder', () => {
  assert.match(RUN.split(/[\\/]/).at(-1), RUN_NAME);
  assert.equal(dirname(RUN), tmpdir());
  const d = tmp('adhy-probe-');
  assert.ok(d.startsWith(scratch()) && scratch().startsWith(RUN), d);
  assert.equal(runFolderOf(d), RUN);
  // Under `npm test` the runner owns the folder and this file has its own <run>/<pid>/ in it.
  if (!OWNER) assert.equal(scratch(), join(RUN, String(process.pid)));
});

test('the removal guard: only paths inside an adhy-test-<pid>-<hex> folder directly in the temp folder', () => {
  const base = tmp('adhy-base-');
  const run = join(base, 'adhy-test-123-0123abcd');
  for (const ok of [run, join(run, 'x'), join(run, 'a', 'b')]) assert.ok(isRunPath(ok, base), ok);
  for (const bad of [
    base, join(base, 'adhy-smoke-cdn'), join(base, 'adhy-test-'), join(base, 'adhy-test-abc-0123abcd'), join(base, 'adhy-test-123-0123ABCD'),
    join(base, 'adhy-test-123-0123abcd9'), join(base, 'adhy-root-123'), join(base, 'other', 'adhy-test-123-0123abcd'),
    join(run, '..'), join(run, '..', '..', 'x'), `${run}/../adhy-root-1`, 'adhy-test-123-0123abcd', '', null, undefined, 42,
    join(dirname(base), 'adhy-test-123-0123abcd'), '/adhy-test-123-0123abcd', join(process.cwd(), 'adhy-test-123-0123abcd'),
  ]) {
    assert.equal(isRunPath(bad, base), false, String(bad));
    assert.throws(() => removeRunPath(bad, base), /refuses/, String(bad));
  }
  // The real temp folder by default: a look-alike in the repo or the home folder is refused.
  assert.equal(isRunPath(join(process.cwd(), 'adhy-test-1-0123abcd', 'x')), false);
  assert.ok(isRunPath(join(tmpdir(), 'adhy-test-1-0123abcd', 'x')));
});

test('removeRunPath removes the folder, not what links inside it point to, and refuses a run folder that is a link', () => {
  const base = tmp('adhy-base-');
  const outside = tmp('adhy-outside-');
  writeFileSync(join(outside, 'keep.txt'), 'keep');
  const run = join(base, 'adhy-test-7-deadbeef');
  mkdirSync(join(run, 'root'), { recursive: true });
  symlinkSync(outside, join(run, 'root', 'framework'));
  assert.equal(removeRunPath(run, base), true);
  assert.equal(existsSync(run), false);
  assert.ok(existsSync(join(outside, 'keep.txt')), 'the link target is untouched');
  assert.equal(removeRunPath(run, base), false, 'nothing left to remove');

  const linked = join(base, 'adhy-test-8-deadbeef');
  symlinkSync(outside, linked);
  assert.throws(() => removeRunPath(join(linked, 'keep.txt'), base), /not a plain folder/);
  assert.throws(() => removeRunPath(linked, base), /not a plain folder/);
  assert.ok(existsSync(join(outside, 'keep.txt')));
});

test('sweepStale removes run folders older than six hours and nothing else', () => {
  const base = tmp('adhy-base-');
  const now = Date.now();
  const mk = (name, ageH) => { const p = join(base, name); mkdirSync(join(p, 'x'), { recursive: true }); const t = new Date(now - ageH * HOURS); utimesSync(p, t, t); return p; };
  const stale = mk('adhy-test-11-aaaaaaaa', 7);
  const fresh = mk('adhy-test-12-bbbbbbbb', 1);
  const mine = mk('adhy-test-13-cccccccc', 9);
  const lookalike = mk('adhy-test-old-dddddddd', 30);
  const other = mk('adhy-root-abc', 30);
  const cdn = mk('adhy-smoke-cdn', 30);
  writeFileSync(join(base, 'adhy-test-14-eeeeeeee'), 'a file, not a folder');
  assert.deepEqual(sweepStale({ base, now, keep: mine }), [stale]);
  assert.deepEqual(readdirSync(base).sort(), ['adhy-root-abc', 'adhy-smoke-cdn', 'adhy-test-12-bbbbbbbb', 'adhy-test-13-cccccccc', 'adhy-test-14-eeeeeeee', 'adhy-test-old-dddddddd']);
  for (const p of [fresh, mine, lookalike, other, cdn]) assert.ok(existsSync(join(p, 'x')), p);
});

// A process that loads tests/tmp.js, makes a folder, prints the run folder and its own folder, then waits or exits.
function child(env, wait) {
  const code = `const T = await import(${JSON.stringify(HELPER)}); const d = T.tmp('adhy-child-'); console.log(JSON.stringify({ run: T.RUN, dir: d, owner: T.OWNER })); ${wait ? 'setInterval(() => {}, 1000);' : ''}`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const first = new Promise((resolve) => { let out = ''; p.stdout.on('data', (c) => { out += c; if (out.includes('\n')) resolve(JSON.parse(out)); }); });
  const exited = new Promise((resolve) => p.on('exit', (code, signal) => resolve({ code, signal })));
  return { p, first, exited };
}
const without = (k) => { const e = { ...process.env }; delete e[k]; return e; };

test('a process that owns its run folder removes it at exit, and on SIGINT and SIGTERM', async () => {
  const c = child(without('ADHY_TEST_TMP'), false);
  const info = await c.first;
  assert.equal(info.owner, true);
  assert.equal((await c.exited).code, 0);
  assert.equal(existsSync(info.run), false, 'gone at exit');
  for (const sig of ['SIGINT', 'SIGTERM']) {
    const k = child(without('ADHY_TEST_TMP'), true);
    const i = await k.first;
    assert.ok(existsSync(i.dir));
    k.p.kill(sig);
    assert.equal((await k.exited).signal, sig, 'it still ends by the signal');
    assert.equal(existsSync(i.run), false, `gone on ${sig}`);
  }
});

test('a process that joins a run (ADHY_TEST_TMP) removes only its own folder', async () => {
  const c = child({ ...process.env, ADHY_TEST_TMP: RUN }, false);
  const info = await c.first;
  assert.equal(info.owner, false);
  assert.equal(info.run, RUN);
  assert.ok(info.dir.startsWith(join(RUN, '')));
  await c.exited;
  assert.equal(existsSync(dirname(info.dir)), false, 'its <run>/<pid>/ is gone');
  assert.ok(existsSync(RUN), 'the run folder stays for the others');
  // An ADHY_TEST_TMP that is not a run folder in the temp folder is ignored: the process makes its own.
  const odd = child({ ...process.env, ADHY_TEST_TMP: process.cwd() }, false);
  const o = await odd.first;
  assert.equal(o.owner, true);
  assert.notEqual(o.run, process.cwd());
  await odd.exited;
  assert.equal(existsSync(o.run), false);
  assert.ok(existsSync(process.cwd()));
});

test('the reaper removes the run folder once its owner is killed outright (SIGKILL runs no handler)', async () => {
  const k = child(without('ADHY_TEST_TMP'), true);
  const i = await k.first;
  assert.ok(existsSync(i.dir));
  k.p.kill('SIGKILL');
  await k.exited;
  for (const end = Date.now() + 10000; existsSync(i.run) && Date.now() < end;) await sleep(100);
  assert.equal(existsSync(i.run), false);
});

test('a test file that outlives its run\'s owner removes the run folder at exit', async () => {
  const gone = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => gone.on('exit', r));
  const run = join(tmpdir(), `adhy-test-${gone.pid}-${randomBytes(4).toString('hex')}`);
  mkdirSync(join(run, 'other'), { recursive: true });
  const c = child({ ...process.env, ADHY_TEST_TMP: run, ADHY_TEST_TMP_OWNER: String(gone.pid) }, false);
  const info = await c.first;
  assert.equal(info.owner, false);
  await c.exited;
  assert.equal(existsSync(run), false);
});

test('the reaper refuses a folder the guard does not allow', async () => {
  const p = spawn(process.execPath, [REAPER, String(process.pid), process.cwd(), tmpdir()], { stdio: 'ignore' });
  assert.equal(await new Promise((r) => p.on('exit', r)), 2);
  assert.ok(existsSync(join(process.cwd(), 'package.json')));
});

test('the CDN cache is kept but bounded: unused entries, the oldest over the size cap, and stale half-written files go', () => {
  assert.equal(CDN_CACHE, join(tmpdir(), 'adhy-smoke-cdn'));
  const dir = tmp('adhy-cdn-');
  const now = Date.now();
  const put = (hash, bytes, ageH) => {
    const t = new Date(now - ageH * HOURS);
    writeFileSync(join(dir, hash), Buffer.alloc(bytes));
    writeFileSync(join(dir, `${hash}.json`), '{}');
    utimesSync(join(dir, hash), t, t);
  };
  const h = (c) => c.repeat(32);
  put(h('a'), 100, 24 * 40); // unused for 40 days
  put(h('b'), 600, 48);
  put(h('c'), 600, 2);
  put(h('d'), 100, 1);
  writeFileSync(join(dir, `${h('e')}.json`), '{}'); // metadata without a body
  writeFileSync(join(dir, `${h('f')}.123.tmp`), 'x');
  utimesSync(join(dir, `${h('f')}.123.tmp`), new Date(now - 2 * HOURS), new Date(now - 2 * HOURS));
  writeFileSync(join(dir, `${h('f')}.124.tmp.json`), 'x'); // being written now
  writeFileSync(join(dir, 'notes.txt'), 'not a cache file');
  const r = pruneCache(dir, { maxBytes: 1000, now });
  assert.deepEqual(readdirSync(dir).sort(), [h('c'), `${h('c')}.json`, h('d'), `${h('d')}.json`, `${h('f')}.124.tmp.json`, 'notes.txt'].sort());
  assert.ok(r.bytes <= 1000, String(r.bytes));
});
