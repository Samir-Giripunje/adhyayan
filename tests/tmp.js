// Temporary folders for the tests. Every one lives under ONE folder per test run, <os temp>/adhy-test-<pid>-<8 hex>/,
// and nothing else is ever created in the OS temp folder (except the smoke tests' CDN cache, below).
//
// - The process that loads this file first owns the run folder: `npm test` loads it into each `node --test` runner
//   with --test-global-setup, so all of that runner's test files (separate processes) share one folder; a test file
//   run on its own owns its folder itself. The folder's path goes to every child in ADHY_TEST_TMP (children get
//   process.env); the fake CLI, workers and builds also get TMPDIR inside it (childTmpEnv), and so does Playwright
//   (tests/tmp-browser.js).
// - A test-file process puts its folders in <run>/<pid>/ and removes that at exit (and the whole run folder, if the
//   owner is already gone). The owner removes the run folder at exit and on SIGINT, SIGTERM and SIGHUP.
// - Children can still be writing for a moment after the owner has gone, and SIGKILL runs no handler at all: the
//   owner starts a small detached reaper (tests/tmp-reaper.js) that removes the folder once the owner has ended,
//   however it ended.
// - Anything left anyway (a reboot, a killed reaper) is swept by the next owner: adhy-test-* folders older than six
//   hours. Every removal goes through tests/tmp-guard.js: only paths inside an adhy-test-<pid>-<hex> folder directly
//   in the OS temp folder.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RUN_PREFIX, RUN_NAME, isRunPath, removeRunPath, sweepStale, alive } from './tmp-guard.js';

export { RUN_PREFIX, RUN_NAME, STALE_MS, isRunPath, runFolderOf, removeRunPath, sweepStale } from './tmp-guard.js';

// The OS temp folder as it was when this loaded (a test may point TMPDIR elsewhere for a while: useFakeEnv).
const BASE = tmpdir();
export const OS_TMP = BASE;
const inherited = process.env.ADHY_TEST_TMP;
const joined = !!inherited && RUN_NAME.test(basename(inherited)) && isRunPath(inherited, BASE) && existsSync(inherited);
export const OWNER = !joined;
export const RUN = joined ? resolve(inherited) : join(BASE, `${RUN_PREFIX}${process.pid}-${randomBytes(4).toString('hex')}`);
const ownerPid = joined ? Number(process.env.ADHY_TEST_TMP_OWNER) || 0 : process.pid;
if (OWNER) {
  sweepStale({ base: BASE, keep: RUN });
  mkdirSync(RUN, { recursive: true });
  process.env.ADHY_TEST_TMP = RUN;
  process.env.ADHY_TEST_TMP_OWNER = String(process.pid);
  try {
    const reaper = fileURLToPath(new URL('./tmp-reaper.js', import.meta.url));
    spawn(process.execPath, [reaper, String(process.pid), RUN, BASE], { detached: true, stdio: 'ignore', env: { PATH: process.env.PATH || '' } }).unref();
  } catch { /* the exit and signal handlers and the sweep still apply */ }
}

// This process's folder: the run folder for its owner, <run>/<pid>/ for a test file that joined a run.
const MINE = OWNER ? RUN : join(RUN, String(process.pid));
let made = OWNER;
export function scratch() {
  if (!made) { mkdirSync(MINE, { recursive: true }); made = true; }
  return MINE;
}

// A new empty folder for one test: <run>/[<pid>/]<prefix>XXXXXX.
export const tmp = (prefix = 'adhy-') => mkdtempSync(join(scratch(), prefix));

// For a child process the tests spawn (fake CLI, worker, build): its own os.tmpdir() inside the run folder, so
// anything it puts in "the temp folder" goes with the run. Not for Electron or a browser: their lock sockets live in
// the temp folder and a long path would not fit (tests/tmp-browser.js).
export const childTmpEnv = () => ({ ADHY_TEST_TMP: RUN, TMPDIR: scratch() });

function cleanup() {
  try {
    if (made) removeRunPath(MINE, BASE);
    // A test file outliving its run's owner (the runner was interrupted) takes the run folder with it.
    if (!OWNER && ownerPid && !alive(ownerPid)) removeRunPath(RUN, BASE);
  } catch { /* best effort at exit */ }
}
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(sig, () => {
    cleanup();
    // Nobody else handles it: end the way the signal would have.
    if (process.listenerCount(sig) === 0) process.kill(process.pid, sig);
  });
}

// The smoke tests' CDN cache (tests/smoke/harness.js) is the one thing kept between runs, outside the run folder.
// It is bounded: entries not used for maxAgeMs go, then the oldest until it is under maxBytes, and half-written files
// (<hash>.<pid>.tmp[.json]) older than an hour.
export const CDN_CACHE = join(BASE, 'adhy-smoke-cdn');
const CACHE_FILE = /^([0-9a-f]{32})(\.json|\.\d+\.tmp(\.json)?)?$/;
export function pruneCache(dir = CDN_CACHE, { maxAgeMs = 30 * 24 * 3600e3, maxBytes = 256 * 1024 * 1024, now = Date.now() } = {}) {
  let names = [];
  try { names = readdirSync(dir); } catch { return { removed: 0, bytes: 0 }; }
  const entries = new Map();
  let removed = 0;
  const drop = (f) => { try { rmSync(join(dir, f), { force: true }); removed += 1; } catch { /* in use */ } };
  for (const f of names) {
    const m = CACHE_FILE.exec(f);
    if (!m) continue;
    let st;
    try { st = statSync(join(dir, f)); } catch { continue; }
    if (!st.isFile()) continue;
    if (/\.tmp/.test(f)) { if (now - st.mtimeMs > 3600e3) drop(f); continue; }
    const e = entries.get(m[1]) || { files: [], bytes: 0, used: 0 };
    e.files.push(f);
    e.bytes += st.size;
    if (!m[2]) e.used = st.mtimeMs;
    entries.set(m[1], e);
  }
  let bytes = 0;
  const live = [];
  for (const e of entries.values()) {
    if (now - e.used > maxAgeMs) e.files.forEach(drop);
    else { live.push(e); bytes += e.bytes; }
  }
  for (const e of live.sort((a, b) => a.used - b.used)) {
    if (bytes <= maxBytes) break;
    e.files.forEach(drop);
    bytes -= e.bytes;
  }
  return { removed, bytes };
}
