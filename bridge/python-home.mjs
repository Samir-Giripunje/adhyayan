// The Python that comes inside the app (python-build-standalone, pinned in tools/vendor-manifest.json "python"): its
// archive is carried by the installer and unpacked once into <home>/runtime/python-3.13/.
//
// Unpacked by our own code, never by `tar`: tar copies the "downloaded from the internet" mark from the archive onto
// every file, and macOS then refuses or asks. Into a side folder first, one test line, then renamed, so a folder named
// python-3.13 is always a whole one. A lock file keeps two starts from unpacking at once; what a crash leaves behind is
// swept at the next try; a newer build is unpacked beside the old one and swapped in when nothing runs.
//
//   <home>/runtime/python-3.13/                 the Python (bin/python3.13, or python.exe), adhy-runtime.json says which
//   <home>/runtime/.python-3.13.tmp-<pid>-<id>  being unpacked
//   <home>/runtime/.python-3.13.old-<id>        the build before, until it can be removed
//   <home>/runtime/.lock                        { pid, at }
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile, symlink, chmod, rename, rm, readdir, readFile, stat, statfs, open, link } from 'node:fs/promises';
import { gunzip } from 'node:zlib';
import { createHash, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join, posix, sep } from 'node:path';

export const RUNTIME = 'python-3.13';
export const MARKER = 'adhy-runtime.json';
export const NEEDED_BYTES = 300 * 1024 * 1024;
const LOCK_STALE_MS = 10 * 60e3;
const LOCK_WAIT_MS = 5 * 60e3;
const TEST_MS = 60e3;
const COMPILE_MS = 180e3;
const gunzipAsync = promisify(gunzip);

export class PythonError extends Error {
  constructor(code, message, detail = '') { super(message); this.code = code; this.detail = detail; }
}

export const targetName = (platform = process.platform, arch = process.arch) => `${platform}-${arch}`;
export const exeIn = (dir, platform = process.platform) => (platform === 'win32' ? join(dir, 'python.exe') : join(dir, 'bin', 'python3.13'));

// The environment every Python we start gets. Nothing of the learner's shell settings for Python (PYTHONHOME and
// PYTHONPATH would point this Python at another one's files), nothing of the app's own.
export function pythonEnv(extra = {}, base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!/^(PYTHON|ADHY_|ELECTRON_)/i.test(k) && k !== 'NODE_OPTIONS' && k !== '__PYVENV_LAUNCHER__') env[k] = v;
  return { ...env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONNOUSERSITE: '1', PYTHON_COLORS: '0', ...extra };
}

// ── the tar reader ───────────────────────────────────────────────────────────────────────────────────────────────────
// ustar with pax and GNU long names: what python-build-standalone writes.
const str = (b, from, len) => { const s = b.subarray(from, from + len); const z = s.indexOf(0); return s.subarray(0, z < 0 ? len : z).toString('utf8'); };
const num = (b, from, len) => {
  if (b[from] & 0x80) { let n = b[from] & 0x7f; for (let i = from + 1; i < from + len; i++) n = n * 256 + b[i]; return n; }
  const s = str(b, from, len).trim();
  return s ? parseInt(s, 8) : 0;
};
function paxFields(data) {
  const out = {};
  let at = 0;
  while (at < data.length) {
    const sp = data.indexOf(32, at);
    if (sp < 0) break;
    const len = parseInt(data.subarray(at, sp).toString(), 10);
    if (!len) break;
    const rec = data.subarray(sp + 1, at + len - 1).toString('utf8');
    const eq = rec.indexOf('=');
    out[rec.slice(0, eq)] = rec.slice(eq + 1);
    at += len;
  }
  return out;
}

export function* tarEntries(buf) {
  let at = 0, pax = {}, long = null, longLink = null;
  while (at + 512 <= buf.length) {
    const h = buf.subarray(at, at + 512);
    if (h.every((x) => x === 0)) return;
    const type = String.fromCharCode(h[156] || 48);
    const size = pax.size != null ? +pax.size : num(h, 124, 12);
    const data = buf.subarray(at + 512, at + 512 + size);
    if (data.length !== size) throw new PythonError('damaged', 'the Python archive is cut short');
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') { pax = paxFields(data); continue; }
    if (type === 'g') continue;
    if (type === 'L') { long = str(data, 0, data.length); continue; }
    if (type === 'K') { longLink = str(data, 0, data.length); continue; }
    const prefix = str(h, 257, 5) === 'ustar' ? str(h, 345, 155) : '';
    const name = pax.path ?? long ?? (prefix ? `${prefix}/${str(h, 0, 100)}` : str(h, 0, 100));
    const to = pax.linkpath ?? longLink ?? str(h, 157, 100);
    yield { name, type, mode: num(h, 100, 8), link: to, data };
    pax = {}; long = null; longLink = null;
  }
}

// A path inside the folder, or a throw: no absolute names, no "..", no drive letters.
function safe(name) {
  const clean = posix.normalize(name.replace(/\\/g, '/')).replace(/\/+$/, '');
  if (!clean || clean === '.') return '';
  if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean === '..' || clean.startsWith('../')) throw new PythonError('damaged', `the Python archive names a file outside its folder: ${name}`);
  return clean;
}

// Unpacks a .tar.gz into `dir` (which must not exist), leaving out its top folder.
export async function unpack(archive, dir) {
  const tar = await gunzipAsync(await readFile(archive));
  await mkdir(dir, { recursive: true });
  const made = new Set([dir]);
  const need = async (d) => { if (!made.has(d)) { await mkdir(d, { recursive: true }); made.add(d); } };
  const links = [];
  let pending = [];
  const flush = async () => { await Promise.all(pending); pending = []; };
  for (const e of tarEntries(tar)) {
    const rel = safe(e.name).split('/').slice(1).join('/');
    if (!rel) continue;
    const to = join(dir, ...rel.split('/'));
    if (e.type === '5') { await need(to); continue; }
    await need(dirname(to));
    if (e.type === '0' || e.type === '\0') {
      pending.push(writeFile(to, e.data).then(() => chmod(to, e.mode & 0o111 ? 0o755 : 0o644)));
      if (pending.length >= 32) await flush();
    } else if (e.type === '2' || e.type === '1') links.push({ to, rel, ...e });
  }
  await flush();
  // Links last, and only ones that stay inside: a symbolic link's target counts from its own folder, a hard link's
  // from the archive's top.
  for (const e of links) {
    if (e.type === '2') {
      if (e.link.startsWith('/')) throw new PythonError('damaged', `the Python archive has a link to ${e.link}`);
      safe(posix.join(posix.dirname(e.rel), e.link));
      await symlink(e.link, e.to);
    } else {
      await link(join(dir, ...safe(e.link).split('/').slice(1)), e.to);
    }
  }
}

// ── the runtime folder ───────────────────────────────────────────────────────────────────────────────────────────────
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

export function testLine(exe, { timeoutMs = TEST_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile(exe, ['-c', 'import sys, ssl, sqlite3, json; print("%d.%d.%d" % sys.version_info[:3])'], { env: pythonEnv(), timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      const v = String(stdout).trim();
      if (err || !/^3\.\d+\.\d+$/.test(v)) reject(new PythonError('blocked', 'Python was unpacked but this computer did not start it', String(stderr || err?.message || v).slice(-600)));
      else resolve(v);
    });
  });
}

// The archive carries the standard library as source only, and programs are told to write no .pyc files, so every run
// would compile it again (about a second). Compiled once, after Python is ready and without anyone waiting, in one
// process: with workers (-j), ending it at quit would leave them running.
export function compileLibrary(exe, dir, platform = process.platform) {
  const lib = platform === 'win32' ? join(dir, 'Lib') : join(dir, 'lib', 'python3.13');
  let child;
  const done = new Promise((resolve) => {
    child = execFile(exe, ['-m', 'compileall', '-q', '-x', '(site-packages|[\\/]test[\\/]|idlelib|tkinter|turtledemo|ensurepip)', lib],
      { env: pythonEnv(), timeout: COMPILE_MS, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err) => resolve(!err));
  });
  return { done, stop: () => child?.kill('SIGKILL') };
}

async function takeLock(dir, { waitMs = LOCK_WAIT_MS, now = Date.now } = {}) {
  const file = join(dir, '.lock');
  const until = now() + waitMs;
  for (;;) {
    try {
      const f = await open(file, 'wx');
      await f.writeFile(JSON.stringify({ pid: process.pid, at: now() }));
      await f.close();
      return () => rm(file, { force: true });
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const held = readJson(file);
    const age = await stat(file).then((s) => now() - s.mtimeMs, () => 0);
    // a lock of a process that is gone, or far older than an unpack takes, is left over from a crash
    if ((held && !alive(held.pid)) || age > LOCK_STALE_MS) { await rm(file, { force: true }); continue; }
    if (now() > until) throw new PythonError('busy', 'another window of the app is still setting Python up');
    await sleep(150);
  }
}

// What a crash left behind: half-unpacked folders of processes that are gone, and builds that were swapped out.
export async function sweep(runtime) {
  for (const name of await readdir(runtime).catch(() => [])) {
    const tmp = /^\.python-3\.13\.tmp-(\d+)-/.exec(name);
    if ((tmp && !alive(+tmp[1])) || name.startsWith(`.${RUNTIME}.old-`)) await rm(join(runtime, name), { recursive: true, force: true }).catch(() => {});
  }
}

export async function sha256File(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

// Where the installer put the archive (beside app.asar), else where `npm run vendor` put it in a working tree.
export function findArchive({ code, resources = process.resourcesPath, platform = process.platform, arch = process.arch, exists = existsSync } = {}) {
  const places = [resources && join(resources, 'python-runtime', 'cpython.tar.gz'), code && join(code, 'vendor-python', targetName(platform, arch), 'cpython.tar.gz')];
  return places.find((p) => p && !p.includes(`app.asar${sep}`) && exists(p)) || null;
}

// The door to the unpacked Python: state() for the page, prepare() to unpack (once; later calls only look), exe().
export function createPythonHome({ home, pin, archive, platform = process.platform, log = () => {}, busy = () => false, freeBytes = null, test = testLine, compile = compileLibrary }) {
  const runtime = join(home, 'runtime');
  const dir = join(runtime, RUNTIME);
  let state = { state: 'idle', version: null, message: '' };
  let inflight = null;

  const current = () => {
    const m = readJson(join(dir, MARKER));
    return m && existsSync(exeIn(dir, platform)) ? m : null;
  };
  let compiling = null;
  const ready = (m) => {
    state = { state: 'ready', version: m.version, message: `Python ${m.version} on this computer` };
    const exe = exeIn(dir, platform);
    if (!m.compiled && !compiling) {
      compiling = compile(exe, dir, platform);
      compiling.done.then(async (ok) => {
        if (!ok || current()?.sha256 !== m.sha256) return;
        // Whole or not at all: read halfway it would say there is no Python here, and a newer build would be swapped in
        // under a program that is running.
        const next = join(dir, `${MARKER}.${process.pid}.tmp`);
        await writeFile(next, `${JSON.stringify({ ...m, compiled: true }, null, 2)}\n`);
        await rename(next, join(dir, MARKER)).catch(() => rm(next, { force: true }));
      }).catch(() => {});
    }
    return { exe, dir, version: m.version };
  };

  async function build() {
    if (!pin || !archive) {
      const had = current();
      if (had) return ready(had);
      throw new PythonError('no_archive', 'this copy of the app carries no Python for this computer');
    }
    const had = current();
    if (had && had.sha256 === pin.sha256) return ready(had);
    // an older build stays in use while a program runs; the swap waits for a quiet moment
    if (had && busy()) return ready(had);
    state = { state: 'loading', version: null, message: 'Setting up Python. This happens once.' };
    await mkdir(runtime, { recursive: true });
    const release = await takeLock(runtime);
    try {
      const now = current(); // another start may have done it while we waited
      if (now && now.sha256 === pin.sha256) return ready(now);
      await sweep(runtime);
      const free = freeBytes ? await freeBytes() : await statfs(runtime).then((s) => s.bavail * s.bsize, () => Infinity);
      if (free < NEEDED_BYTES) throw new PythonError('disk_full', `Python needs ${Math.round(NEEDED_BYTES / 1048576)} MB of free space, and this computer has ${Math.round(free / 1048576)} MB`);
      const sum = await sha256File(archive);
      if (sum !== pin.sha256) throw new PythonError('damaged', 'the Python inside the app is damaged; install the app again', sum);
      const id = randomBytes(4).toString('hex');
      const side = join(runtime, `.${RUNTIME}.tmp-${process.pid}-${id}`);
      const t0 = Date.now();
      try {
        await unpack(archive, side);
        const version = await test(exeIn(side, platform));
        await writeFile(join(side, MARKER), `${JSON.stringify({ version, release: pin.release, sha256: pin.sha256 }, null, 2)}\n`);
        if (existsSync(dir)) await rename(dir, join(runtime, `.${RUNTIME}.old-${id}`));
        await rename(side, dir);
        log(`[python] unpacked ${version} into ${dir} in ${Date.now() - t0} ms`);
      } finally { await rm(side, { recursive: true, force: true }).catch(() => {}); }
      await sweep(runtime);
      return ready(current());
    } finally { await release(); }
  }

  return {
    runtime,
    dir,
    state: () => state,
    ready: () => { const m = current(); return !!m && (!pin || m.sha256 === pin.sha256); },
    close() { compiling?.stop(); },
    compiled: () => compiling?.done || Promise.resolve(true),
    prepare() {
      inflight ||= build().catch((e) => {
        state = { state: 'error', version: null, message: e instanceof PythonError ? `${e.message}.` : 'Python could not be set up on this computer.' };
        log(`[python] not set up: ${e.message}${e.detail ? ` (${e.detail})` : ''}`);
        throw e;
      }).finally(() => { inflight = null; });
      return inflight;
    },
  };
}
