// The vendored libraries (tools/vendor.mjs, tools/vendor-manifest.json): pinned, hashed, idempotent, and the page and
// the Python worker load exactly the manifest's files, with the manifest's CDN URL as the fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readManifest, manifestProblems, checkVendor, syncVendor, localFor, sizes } from '../../tools/vendor.mjs';
import { vendorNotice, shouldOpen } from '../../bridge/start.mjs';
import { tmp } from '../tmp.js';

const at = (p) => new URL(`../../${p}`, import.meta.url);
const M = readManifest();
const sha = (b) => createHash('sha256').update(b).digest('hex');

test('the manifest pins every file: exact versions, known CDNs, a SHA-256 and a size each, safe relative paths', () => {
  assert.deepEqual(manifestProblems(M), []);
  assert.ok(M.files.length >= 30);
  const bad = { ...M, files: [{ path: '../x.js', url: 'https://unpkg.com/htm/preact/standalone.umd.js', sha256: 'zz', bytes: 0 }, { path: 'a.js', url: 'https://evil.example/a@1.0.0/a.js', sha256: 'a'.repeat(64), bytes: 1, committed: true }] };
  const problems = manifestProblems(bad).join('\n');
  for (const want of [/not a plain relative path/, /does not pin an exact version/, /no sha256/, /no size/, /committed must be/, /not on a known CDN/]) assert.match(problems, want);
});

test('what is committed: every small library (under about 1.6 MB in all, half a MB of it the terminal’s xterm.js); Pyodide is downloaded and gitignored', () => {
  const s = sizes(M);
  assert.ok(s.committed < 1.6e6, `committed ${s.committed} bytes`);
  assert.ok(M.files.filter((f) => !f.committed).every((f) => f.path.startsWith('pyodide-')), 'only Pyodide is left out');
  assert.match(readFileSync(at('.gitignore'), 'utf8'), /^app\/vendor\/pyodide-\*\/$/m);
  const r = checkVendor({ manifest: { ...M, files: M.files.filter((f) => f.committed) } });
  assert.deepEqual([...r.missing, ...r.bad].map((f) => f.path), [], 'every committed file is there and matches its hash');
});

test('checkVendor finds missing and changed files; syncVendor fetches only those, verifies the hash, and is idempotent', async () => {
  const dir = tmp('adhy-vendor-');
  const files = { 'lib-1.0.0/a.js': Buffer.from('console.log("a")\n'), 'lib-1.0.0/fonts/b.woff2': Buffer.from([0, 1, 2, 3]) };
  const manifest = { format: 'adhy.vendor/1', files: Object.entries(files).map(([path, buf]) => ({ path, url: `https://cdn.jsdelivr.net/npm/lib@1.0.0/${path.split('/').slice(1).join('/')}`, sha256: sha(buf), bytes: buf.length, committed: true })) };
  const served = new Map(manifest.files.map((f) => [f.url, files[f.path]]));
  const calls = [];
  const fetchImpl = async (url) => { calls.push(url); const b = served.get(url); return { ok: !!b, status: b ? 200 : 404, arrayBuffer: async () => b }; };
  assert.equal(checkVendor({ dir, manifest }).missing.length, 2);
  const first = await syncVendor({ dir, manifest, fetchImpl });
  assert.deepEqual([first.downloaded, first.kept, first.failed.length], [2, 0, 0]);
  assert.equal(readFileSync(join(dir, 'lib-1.0.0/a.js'), 'utf8'), 'console.log("a")\n');
  assert.equal(checkVendor({ dir, manifest }).complete, true);
  calls.length = 0;
  const second = await syncVendor({ dir, manifest, fetchImpl: async () => { throw new Error('no network on a second run'); } });
  assert.deepEqual([second.downloaded, second.kept, second.failed.length], [0, 2, 0], 'nothing is fetched when everything matches');
  // A changed file is caught and replaced; a CDN that serves something else is refused and nothing is written.
  writeFileSync(join(dir, 'lib-1.0.0/a.js'), 'console.log("tampered")\n');
  assert.deepEqual(checkVendor({ dir, manifest }).bad.map((f) => f.path), ['lib-1.0.0/a.js']);
  assert.equal(checkVendor({ dir, manifest, hash: false }).bad.length, 1, 'a different size shows even without hashing');
  served.set(manifest.files[0].url, Buffer.from('console.log("evil")\n'));
  const third = await syncVendor({ dir, manifest, fetchImpl });
  assert.equal(third.failed.length, 1);
  assert.match(third.failed[0].error, /does not match the pinned hash/);
  assert.equal(readFileSync(join(dir, 'lib-1.0.0/a.js'), 'utf8'), 'console.log("tampered")\n', 'the bad download was not written');
  served.set(manifest.files[0].url, files['lib-1.0.0/a.js']);
  assert.equal((await syncVendor({ dir, manifest, fetchImpl })).downloaded, 1);
  assert.equal(checkVendor({ dir, manifest }).complete, true);
  await assert.rejects(syncVendor({ dir, manifest: { ...manifest, files: [{ ...manifest.files[0], path: '../escape.js' }] }, fetchImpl }), /plain relative path/);
});

test('index.html loads every script from app/vendor, in order, each followed by its CDN fallback from the manifest', () => {
  const html = readFileSync(at('index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>\s*<script>vendorOr\(function \(\) \{ return ([^;]+); \}, '([^']+)'\);<\/script>/g)];
  assert.equal(scripts.length, 9);
  for (const [, src, , cdn] of scripts) {
    assert.ok(src.startsWith('app/vendor/'), src);
    const f = M.files.find((x) => `app/vendor/${x.path}` === src);
    assert.ok(f, `${src} is in the manifest`);
    assert.equal(cdn, f.url, `${src} falls back to the same pinned file`);
    assert.ok(f.committed, `${src} is committed`);
  }
  assert.doesNotMatch(html.replace(/vendorOr\([^)]*\)[^<]*/g, '').replace(/\['app\/vendor[^\]]*\]/g, ''), /<script src="https?:/, 'no script tag points at a CDN directly');
  for (const css of ['katex-0.16.11/katex.min.css', 'codemirror-5.65.18/codemirror.min.css']) {
    const f = M.files.find((x) => x.path === css);
    assert.ok(html.includes(`['app/vendor/${css}', '${f.url}']`), `${css} has its fallback`);
    assert.ok(readFileSync(at('app/css/index.css'), 'utf8').includes(`@import url('../vendor/${css}') layer(vendor);`));
  }
  // KaTeX's stylesheet asks for its fonts next to itself: every woff2 it names is vendored.
  const katexCss = M.files.find((x) => x.path === 'katex-0.16.11/katex.min.css');
  const local = localFor(katexCss.url);
  if (existsSync(local)) for (const m of readFileSync(local, 'utf8').matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)) assert.ok(M.files.some((x) => x.path === `katex-0.16.11/${m[1]}`), m[1]);
});

test('the Python worker uses the vendored Pyodide core files and the same pinned CDN folder as its fallback', () => {
  const src = readFileSync(at('app/py-worker.js'), 'utf8');
  const local = /const LOCAL = new URL\('([^']+)'/.exec(src)[1];
  const cdn = /const CDN = '([^']+)'/.exec(src)[1];
  const core = JSON.parse(/const CORE = (\[[^\]]+\])/.exec(src)[1].replace(/'/g, '"'));
  for (const f of core) {
    const entry = M.files.find((x) => x.path === `${local.replace(/^vendor\//, '')}${f}`);
    assert.ok(entry, `${f} is in the manifest`);
    assert.equal(entry.url, cdn + f);
  }
  // the one package: sqlite3, in the manifest like the core files, and fetched by no other route
  const wheel = /const SQLITE = '([^']+)'/.exec(src)[1];
  const entry = M.files.find((x) => x.path === `${local.replace(/^vendor\//, '')}${wheel}`);
  assert.ok(entry, `${wheel} is in the manifest`);
  assert.equal(entry.url, cdn + wheel);
  assert.doesNotMatch(src, /micropip|loadPackagesFromImports/, 'no other package can be asked for');
});

test('npm start: says once when app/vendor is incomplete; opens the browser unless --no-open or CI', async () => {
  const notice = await vendorNotice();
  const complete = checkVendor({ hash: false }).complete;
  if (complete) assert.equal(notice, null);
  else assert.match(notice, /npm run vendor/);
  assert.equal(shouldOpen(['node', 'start.mjs'], {}), true);
  assert.equal(shouldOpen(['node', 'start.mjs', '--no-open'], {}), false);
  assert.equal(shouldOpen(['node', 'start.mjs'], { CI: 'true' }), false);
});
