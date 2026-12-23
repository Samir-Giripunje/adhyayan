#!/usr/bin/env node
// npm run vendor: puts every third-party library the page loads into app/vendor/, at the exact versions pinned in
// tools/vendor-manifest.json, and checks each file against its SHA-256 there. Idempotent: a file that is already there
// with the right hash is not downloaded again, so a second run makes no network request at all.
//
//   node tools/vendor.mjs            download what is missing or wrong, verify everything
//   node tools/vendor.mjs --check    verify only, no network; exits 1 if a file is missing or does not match
//   node tools/vendor.mjs --python darwin-arm64,darwin-x64   also which Python archives (default: this computer's; none)
//   node tools/vendor.mjs --pin      maintainers only, after changing a URL: download and record new hashes
//
// The small files (Preact, marked, DOMPurify, KaTeX with its fonts, CodeMirror, Ajv: about 1 MB) are committed, so a
// fresh clone works offline. Pyodide (about 13 MB, only needed for the Python exercises) is gitignored and downloaded by
// this script. When a file is missing the page falls back to the same URL on the CDN (index.html, app/py-worker.js).
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, statSync, rmSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MANIFEST = fileURLToPath(new URL('./vendor-manifest.json', import.meta.url));
export const VENDOR = fileURLToPath(new URL('../app/vendor/', import.meta.url));
const SHA = /^[0-9a-f]{64}$/;
// Only exact versions: a URL must name its version (htm@3.1.1, /12.0.2/, /v0.27.7/), never "latest" or a range.
const PINNED = /(@\d+\.\d+\.\d+\/|\/v?\d+\.\d+\.\d+\/)/;

// The Python inside the app: one archive per system, in vendor-python/<platform>-<arch>/cpython.tar.gz, outside app/
// so that the page never serves it and each installer can take only its own (electron/builder.config.cjs).
export const PYTHON_DIR = fileURLToPath(new URL('../vendor-python/', import.meta.url));
export const pythonArchive = (target, dir = PYTHON_DIR) => join(dir, target, 'cpython.tar.gz');
const PYTHON_URL = /^https:\/\/github\.com\/astral-sh\/python-build-standalone\/releases\/download\/\d{8}\//;

export function pythonProblems(m) {
  const out = [];
  if (!m.python) return out;
  if (!/^3\.13\.\d+$/.test(m.python.version || '')) out.push('python: no exact version');
  for (const [t, f] of Object.entries(m.python.targets || {})) {
    if (!/^(darwin|win32|linux)-(arm64|x64)$/.test(t)) out.push(`python ${t}: not a system`);
    if (!PYTHON_URL.test(f.url || '') || !f.url.includes(`/${m.python.release}/`)) out.push(`python ${t}: url is not a pinned python-build-standalone release`);
    if (!SHA.test(f.sha256 || '')) out.push(`python ${t}: no sha256`);
    if (!Number.isInteger(f.bytes) || f.bytes <= 0) out.push(`python ${t}: no size`);
  }
  return out;
}

// Fetches the archives of `targets` that are missing or wrong, each checked against its pinned sum.
export async function syncPython({ targets = [`${process.platform}-${process.arch}`], dir = PYTHON_DIR, manifest = readManifest(), fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const problems = pythonProblems(manifest);
  if (problems.length) throw new Error(`the vendor manifest has problems:\n  ${problems.join('\n  ')}`);
  const failed = [];
  let kept = 0, downloaded = 0;
  for (const t of targets) {
    const f = manifest.python?.targets?.[t];
    if (!f) { log(`  none  Python for ${t} is not pinned: the app uses the Python in the browser there`); continue; }
    const file = pythonArchive(t, dir);
    if (existsSync(file) && sha256(readFileSync(file)) === f.sha256) { kept += 1; continue; }
    try {
      const buf = await download(f, fetchImpl);
      const got = sha256(buf);
      if (got !== f.sha256 || buf.length !== f.bytes) throw new Error(`Python for ${t}: the download does not match the pinned sum (got ${got}, ${buf.length} bytes)`);
      put(file, buf);
      downloaded += 1;
      log(`  got   Python ${manifest.python.version} for ${t} (${kb(buf.length)})`);
    } catch (e) { failed.push({ path: t, error: String(e.message || e) }); log(`  FAIL  Python for ${t}: ${e.message || e}`); }
  }
  return { kept, downloaded, failed };
}

export function readManifest(file = MANIFEST) {
  const m = JSON.parse(readFileSync(file, 'utf8'));
  if (m.format !== 'adhy.vendor/1' || !Array.isArray(m.files)) throw new Error(`${file}: not an adhy.vendor/1 manifest`);
  return m;
}

// Problems with the manifest itself: every entry has a safe relative path, a pinned https URL, a hash and a size.
export function manifestProblems(m) {
  const out = [];
  const seen = new Set();
  for (const f of m.files) {
    const p = String(f.path || '');
    if (!p || p.startsWith('/') || p.split(/[\\/]/).some((s) => s === '..' || s === '' || s === '.')) out.push(`${p || '(no path)'}: not a plain relative path`);
    if (seen.has(p)) out.push(`${p}: listed twice`);
    seen.add(p);
    if (!/^https:\/\/(unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//.test(f.url || '')) out.push(`${p}: url is not on a known CDN`);
    else if (!PINNED.test(f.url)) out.push(`${p}: url does not pin an exact version`);
    if (!SHA.test(f.sha256 || '')) out.push(`${p}: no sha256`);
    if (!Number.isInteger(f.bytes) || f.bytes <= 0) out.push(`${p}: no size`);
    if (typeof f.committed !== 'boolean') out.push(`${p}: committed must be true or false`);
  }
  return out;
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function inside(dir, rel) {
  const root = resolve(dir);
  const file = resolve(root, rel);
  if (!file.startsWith(root + sep)) throw new Error(`${rel}: outside ${root}`);
  return file;
}

// Which files are there and right. `hash: false` checks sizes only (what `npm start` does on every launch).
export function checkVendor({ dir = VENDOR, manifest = readManifest(), hash = true } = {}) {
  const missing = [], bad = [], ok = [];
  for (const f of manifest.files) {
    const file = inside(dir, f.path);
    if (!existsSync(file)) { missing.push(f); continue; }
    const st = statSync(file);
    if (st.size !== f.bytes || (hash && sha256(readFileSync(file)) !== f.sha256)) bad.push(f); else ok.push(f);
  }
  return { ok, missing, bad, complete: !missing.length && !bad.length };
}

async function download(f, fetchImpl) {
  const r = await fetchImpl(f.url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${f.url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// Writes a verified file atomically: temp file next to it, then rename.
function put(file, buf) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, buf);
  renameSync(tmp, file);
}

export async function syncVendor({ dir = VENDOR, manifest = readManifest(), fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const problems = manifestProblems(manifest);
  if (problems.length) throw new Error(`the vendor manifest has problems:\n  ${problems.join('\n  ')}`);
  const { ok, missing, bad } = checkVendor({ dir, manifest });
  const todo = [...missing, ...bad];
  const failed = [];
  let downloaded = 0;
  for (const f of todo) {
    try {
      const buf = await download(f, fetchImpl);
      const got = sha256(buf);
      if (got !== f.sha256 || buf.length !== f.bytes) throw new Error(`${f.path}: the download does not match the pinned hash (got ${got}, ${buf.length} bytes)`);
      put(inside(dir, f.path), buf);
      downloaded += 1;
      log(`  got   ${f.path} (${kb(buf.length)})`);
    } catch (e) { failed.push({ path: f.path, error: String(e.message || e) }); log(`  FAIL  ${f.path}: ${e.message || e}`); }
  }
  return { kept: ok.length, downloaded, failed };
}

// Maintainers: re-download every file and record its hash and size (after changing a version in the manifest).
export async function pinVendor({ dir = VENDOR, file = MANIFEST, fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const m = JSON.parse(readFileSync(file, 'utf8'));
  for (const f of m.files) {
    const buf = await download(f, fetchImpl);
    f.sha256 = sha256(buf);
    f.bytes = buf.length;
    put(inside(dir, f.path), buf);
    log(`  pin   ${f.path} ${f.sha256.slice(0, 12)}… ${kb(buf.length)}`);
  }
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  return m;
}

// The local copy of a CDN URL, if the manifest lists it (the smoke tests serve these instead of the network).
export function localFor(url, { dir = VENDOR, manifest = readManifest() } = {}) {
  const f = manifest.files.find((x) => x.url === url);
  return f ? inside(dir, f.path) : null;
}

export const kb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1024).toFixed(0)} KB`);

export function sizes(manifest = readManifest()) {
  const sum = (xs) => xs.reduce((a, f) => a + f.bytes, 0);
  return { committed: sum(manifest.files.filter((f) => f.committed)), downloaded: sum(manifest.files.filter((f) => !f.committed)) };
}

if (!process.versions.electron && process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const log = (s) => console.log(s);
  if (args.includes('--pin')) {
    await pinVendor({ log });
    console.log('Pinned. Review the manifest diff before committing it.');
    process.exit(0);
  }
  const manifest = readManifest();
  const s = sizes(manifest);
  if (args.includes('--check')) {
    const problems = manifestProblems(manifest);
    const r = checkVendor({ manifest });
    for (const p of problems) console.log(`  manifest: ${p}`);
    for (const f of r.missing) console.log(`  missing  ${f.path}`);
    for (const f of r.bad) console.log(`  CHANGED  ${f.path} (does not match its pinned hash)`);
    console.log(r.complete && !problems.length ? `app/vendor is complete: ${r.ok.length} files, ${kb(s.committed)} committed + ${kb(s.downloaded)} downloaded.` : `app/vendor is incomplete. Run: npm run vendor`);
    process.exit(r.complete && !problems.length ? 0 : 1);
  }
  console.log(`Vendoring ${manifest.files.length} files into app/vendor/ …`);
  const r = await syncVendor({ manifest, log });
  const at = args.indexOf('--python');
  const targets = at < 0 ? undefined : args[at + 1] === 'none' ? [] : String(args[at + 1] || '').split(',').filter(Boolean);
  const py = await syncPython({ targets, manifest, log });
  r.failed.push(...py.failed);
  for (const f of r.failed) if (!/^(darwin|win32|linux)-/.test(f.path)) rmSync(`${inside(VENDOR, f.path)}.${process.pid}.tmp`, { force: true });
  if (r.failed.length) { console.log(`\n${r.failed.length} file(s) failed. The page will load those from the CDN until this succeeds.`); process.exit(1); }
  console.log(`Done: ${r.downloaded} downloaded, ${r.kept} already there and verified. ${kb(s.committed)} committed + ${kb(s.downloaded)} downloaded (Pyodide).`);
}
