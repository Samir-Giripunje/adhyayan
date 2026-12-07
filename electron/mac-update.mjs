// The Mac app's own updater, for builds that are not code-signed (electron/updater.mjs decides when it runs).
//
// electron-updater installs a Mac update through Squirrel.Mac, which only accepts a signed app. Adhyayan's Mac builds are
// not signed, so this module does the Mac part itself, in plain steps:
//
// 1. The release's latest-mac.yml (read by electron-updater from GitHub, or by readFeed from ADHY_UPDATE_FEED) lists one
//    zip per architecture with its size and sha512. pickFile takes the one for this Mac (process.arch).
// 2. downloadFile streams it into <userData>/updates/<version>-<id>.zip.part with the app's own fetch: https only, on
//    github.com or GitHub's release-asset hosts (every redirect hop is checked), never more bytes than the size the yml
//    gives, and the size and sha512 must both match before the file is used. Integrity rests on https and that sha512:
//    there is no signature to check.
// 3. /usr/bin/ditto unpacks it into a fresh staging-<id>/ folder. The bundle in it must be a real folder (not a link)
//    that says CFBundleIdentifier app.adhyayan.desktop and CFBundleShortVersionString equal to the announced version,
//    newer than the running one, and its program (Contents/MacOS/<CFBundleExecutable>) must be a Mach-O file built for
//    this Mac's processor. com.apple.quarantine is removed from it if present. Only then is the update ready.
// 4. When the app quits, startSwap leaves a small detached /bin/sh helper (SWAP_SCRIPT; every path is an argument, none
//    is written into the script). It waits until the app's pid has exited (60 s at most, else it changes nothing) and
//    checks that the installed bundle is still the version that started it (another copy may have updated it already).
//    It first brings the new bundle next to the installed one (<name>.app.new-<pid>: if the updates folder is on
//    another disk, the slow copy happens while the installed app is still whole), then moves the installed bundle aside
//    to <name>.app.previous-<pid> and the new one into its place: two renames in one folder. When the last move fails
//    it puts the old bundle back. The previous bundle stays until the new version has started once (removeLeftovers at
//    start-up), so a version that cannot start leaves the old one on disk. It writes swap.log and a one-word
//    swap-result ("ok" or "failed") in the updates folder; the next start reads (and removes) the result and reports a
//    failure once. With relaunch it opens the app again (`open -n`, passing on the few ADHY_* settings).
//
// A copy that cannot replace itself never tries (selfUpdateBlock): not packaged, run from the disk image (/Volumes/),
// translocated by macOS (/AppTranslocation/), or in a folder this user cannot write. The page then offers the download
// page instead. Nothing here reads or writes the learner's files (~/Adhyayan) or anything in userData outside updates/.
//
// Pure functions first (tested in tests/core/app-update.test.js with fakes), then the parts that touch disk, network and
// processes, each with its dependencies passed in.
import { createHash, randomBytes } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { createWriteStream, accessSync, constants as FS } from 'node:fs';
import { mkdir, rm, rename, readdir, readFile, stat, lstat, open as openFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { join, dirname, basename } from 'node:path';

export const BUNDLE_ID = 'app.adhyayan.desktop';
// github.com serves the release download as a redirect to one of these.
export const RELEASE_HOSTS = new Set(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'github-releases.githubusercontent.com']);
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
export const MAX_FEED_BYTES = 64 * 1024;
export const SWAP_WAIT_S = 60;
// A download or feed read that receives nothing for this long is given up (the learner can try again).
export const IDLE_MS = 60_000;
// Settings a relaunch keeps (a test profile, a second profile, the test feed). Nothing else of the environment is passed.
export const RELAUNCH_ENV = ['HOME', 'ADHY_HOME', 'ADHY_UPDATE_FEED', 'ADHY_CATALOG', 'ADHY_ALLOW_LOCAL_HTTP'];

// An error whose message is meant for the learner (plain words); `code` is for the log and the tests.
export class UpdateError extends Error {
  constructor(code, message, detail = '') { super(message); this.code = code; this.detail = detail; }
}
const PLAIN = {
  network: 'The download didn’t finish. Check your internet connection and try again.',
  integrity: 'The download didn’t match the release, so it wasn’t used. Try again later.',
  prepare: 'The new version couldn’t be prepared. Try again, or get it from the download page.',
  space: 'There isn’t enough free space on this computer for the update.',
};

// ── Pure parts ─────────────────────────────────────────────────────────────────────────────────────────────────────

// latest-mac.yml as electron-builder writes it: version, files (url, sha512, size), path, sha512, releaseDate.
export function parseLatestMac(text) {
  const out = { version: null, files: [], releaseDate: null };
  let inFiles = false, cur = null;
  const val = (v) => v.trim().replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const top = /^([A-Za-z][\w]*):\s*(.*)$/.exec(raw);
    if (top) {
      inFiles = top[1] === 'files' && !top[2].trim();
      cur = null;
      if (top[1] === 'version') out.version = val(top[2]);
      if (top[1] === 'releaseDate') out.releaseDate = val(top[2]);
      continue;
    }
    if (!inFiles) continue;
    const item = /^\s+-\s+(\w+):\s*(.*)$/.exec(raw);
    const more = /^\s+(\w+):\s*(.*)$/.exec(raw);
    if (item) { cur = {}; out.files.push(cur); cur[item[1]] = val(item[2]); } else if (more && cur) cur[more[1]] = val(more[2]);
  }
  if (!/^\d+\.\d+\.\d+([-+][\w.-]+)?$/.test(out.version || '')) throw new UpdateError('bad_feed', 'The update information could not be read.', `version ${out.version}`);
  out.files = out.files.map((f) => ({ url: f.url, sha512: f.sha512, size: Number(f.size) }));
  for (const f of out.files) {
    if (!f.url || !/^[A-Za-z0-9+/]{86}==$/.test(f.sha512 || '') || !Number.isSafeInteger(f.size) || f.size <= 0) throw new UpdateError('bad_feed', 'The update information could not be read.', `file ${JSON.stringify(f)}`);
  }
  return out;
}

// The zip for this Mac: Adhyayan-<v>-arm64-mac.zip on Apple silicon, Adhyayan-<v>-mac.zip on Intel.
export function pickFile(files, arch) {
  const zips = (files || []).filter((f) => /\.zip$/i.test(f.url || ''));
  const name = (f) => decodeURIComponent(String(f.url).split(/[?#]/)[0].split('/').pop());
  if (arch === 'arm64') return zips.find((f) => /-arm64-mac\.zip$/i.test(name(f))) || zips.find((f) => /-universal-mac\.zip$/i.test(name(f))) || null;
  if (arch === 'x64') return zips.find((f) => /-mac\.zip$/i.test(name(f)) && !/-(arm64|universal)-mac\.zip$/i.test(name(f))) || zips.find((f) => /-universal-mac\.zip$/i.test(name(f))) || null;
  return null;
}

// Where a download may come from: https on GitHub's release hosts; with the test feed, only 127.0.0.1 or localhost.
export function allowedUrl(raw, { localFeed = false } = {}) {
  let u;
  try { u = new URL(String(raw)); } catch { return null; }
  if (u.username || u.password) return null;
  if (localFeed) return ['http:', 'https:'].includes(u.protocol) && LOCAL_HOSTS.has(u.hostname) ? u : null;
  return u.protocol === 'https:' && !u.port && RELEASE_HOSTS.has(u.hostname) ? u : null;
}

// ADHY_UPDATE_FEED, accepted only on this computer (http or https on 127.0.0.1 or localhost). Null otherwise.
export function localFeed(value) {
  if (!value) return null;
  const u = allowedUrl(value, { localFeed: true });
  if (!u) return null;
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  u.search = ''; u.hash = '';
  return u.href;
}

// A release file's download address on GitHub (what electron-updater's GitHub provider resolves to).
export const githubAsset = ({ owner, repo, tag, name }) => `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(String(name).replace(/ /g, '-'))}`;

// -1, 0 or 1. x.y.z numerically; a pre-release (1.2.0-beta.1) comes before its release.
export function compareVersions(a, b) {
  const parse = (v) => { const [core, pre = ''] = String(v).replace(/^v/, '').split(/\+/)[0].split(/-(.*)/s); return { n: core.split('.').map((x) => Number(x) || 0), pre }; };
  const A = parse(a), B = parse(b);
  for (let i = 0; i < 3; i++) if ((A.n[i] || 0) !== (B.n[i] || 0)) return (A.n[i] || 0) > (B.n[i] || 0) ? 1 : -1;
  if (A.pre === B.pre) return 0;
  if (!A.pre) return 1;
  if (!B.pre) return -1;
  // SemVer: dot-separated parts; numbers compare as numbers and come before words; fewer parts come first.
  const pa = A.pre.split('.'), pb = B.pre.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    if (pa[i] === pb[i]) continue;
    const na = /^\d+$/.test(pa[i]), nb = /^\d+$/.test(pb[i]);
    if (na && nb) return Number(pa[i]) > Number(pb[i]) ? 1 : -1;
    if (na !== nb) return na ? -1 : 1;
    return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

// /x/Adhyayan.app from /x/Adhyayan.app/Contents/MacOS/Adhyayan (null when the app is not in a bundle).
export function bundleOf(execPath) {
  const app = dirname(dirname(dirname(String(execPath || ''))));
  return /\.app$/i.test(app) && basename(dirname(String(execPath))) === 'MacOS' ? app : null;
}

// Why this copy cannot replace itself (plain words for the log), or null when it can.
export function selfUpdateBlock({ packaged, bundle, parentWritable, bundleWritable }) {
  if (!packaged) return 'not an installed app';
  if (!bundle) return 'not inside an .app bundle';
  if (bundle.startsWith('/Volumes/')) return 'running from the disk image';
  if (bundle.includes('/AppTranslocation/')) return 'macOS runs it from a temporary copy (App Translocation)';
  if (!parentWritable) return `the folder ${dirname(bundle)} cannot be written by this user`;
  if (!bundleWritable) return `${bundle} cannot be written by this user`;
  return null;
}

// The string values of an XML property list, by key.
export function plistKeys(xml) {
  const out = {};
  const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  for (const m of String(xml).matchAll(/<key>([^<]+)<\/key>\s*<string>([^<]*)<\/string>/g)) out[ent(m[1])] = ent(m[2]);
  return out;
}

// What is wrong with a staged bundle (for the log), or null when it is the announced, newer Adhyayan.
export function checkStaged({ keys, version, current }) {
  if (keys?.CFBundleIdentifier !== BUNDLE_ID) return `it is not Adhyayan (CFBundleIdentifier ${keys?.CFBundleIdentifier || 'missing'})`;
  if (keys.CFBundleShortVersionString !== version) return `it is version ${keys.CFBundleShortVersionString || 'unknown'}, not ${version}`;
  if (compareVersions(version, current) <= 0) return `${version} is not newer than ${current}`;
  return null;
}

// The processors a Mach-O program is built for, from its first bytes: ['arm64'], ['x64'], both for a universal file,
// [] when it is not a Mach-O program at all.
export function machArchs(buf) {
  const CPU = { 0x0100000c: 'arm64', 0x01000007: 'x64' };
  if (!buf || buf.length < 8) return [];
  const be = buf.readUInt32BE(0);
  if (be === 0xcffaedfe) return [CPU[buf.readUInt32LE(4)]].filter(Boolean); // 64-bit, little-endian (every current Mac)
  if (be === 0xcafebabe || be === 0xcafebabf) { // universal: a table of slices, big-endian
    const n = Math.min(buf.readUInt32BE(4), 8), size = be === 0xcafebabf ? 32 : 20;
    const out = [];
    for (let i = 0; i < n && 8 + i * size + 4 <= buf.length; i++) { const a = CPU[buf.readUInt32BE(8 + i * size)]; if (a) out.push(a); }
    return out;
  }
  return [];
}

// `open --env NAME=VALUE` pairs for a relaunch: only the settings in RELAUNCH_ENV that are set.
export const relaunchEnvArgs = (env = {}) => RELAUNCH_ENV.filter((k) => env[k]).flatMap((k) => ['--env', `${k}=${env[k]}`]);

export const plainError = (e) => (e instanceof UpdateError ? e.message : e?.code === 'ENOSPC' ? PLAIN.space : PLAIN.prepare);

// ── Network and disk ───────────────────────────────────────────────────────────────────────────────────────────────

// Follows redirects by hand so that every hop is checked against allowedUrl.
async function open(raw, { localFeed: local, fetchImpl, accept, signal }) {
  let url = allowedUrl(raw, { localFeed: local });
  if (!url) throw new UpdateError('bad_host', PLAIN.integrity, `refused ${raw}`);
  for (let hop = 0; hop <= 5; hop++) {
    let r;
    try { r = await fetchImpl(url.href, { redirect: 'manual', headers: { accept, 'user-agent': 'Adhyayan' }, signal }); } catch (e) { throw new UpdateError('network', PLAIN.network, `${url.host}: ${e?.cause?.code || e?.message || e}`); }
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const loc = r.headers.get('location');
      const next = loc && allowedUrl(new URL(loc, url).href, { localFeed: local });
      await r.body?.cancel?.().catch(() => {});
      if (!next) throw new UpdateError('bad_host', PLAIN.integrity, `refused the redirect from ${url.host} to ${loc}`);
      url = next;
      continue;
    }
    if (!r.ok) { await r.body?.cancel?.().catch(() => {}); throw new UpdateError('network', PLAIN.network, `${url.host} answered ${r.status}`); }
    return { r, url };
  }
  throw new UpdateError('network', PLAIN.network, 'too many redirects');
}

// Aborts (through `signal`) when `touch` has not been called for `ms`: a server that answers and then sends nothing
// must not leave a check or a download waiting for ever.
function watchdog(ms) {
  const ac = new AbortController();
  const w = { signal: ac.signal, fired: false, touch() { clearTimeout(w.timer); w.timer = setTimeout(() => { w.fired = true; ac.abort(); }, ms); w.timer.unref?.(); }, stop() { clearTimeout(w.timer); } };
  w.touch();
  return w;
}

// latest-mac.yml from the test feed, with each file's url made absolute (relative to the feed).
export async function readFeed(feed, { fetchImpl = fetch, idleMs = IDLE_MS } = {}) {
  const chunks = [];
  const idle = watchdog(idleMs);
  try {
    const { r } = await open(new URL('latest-mac.yml', feed).href, { localFeed: true, fetchImpl, accept: 'text/yaml, */*', signal: idle.signal });
    let n = 0;
    for await (const c of r.body) { idle.touch(); n += c.length; if (n > MAX_FEED_BYTES) throw new UpdateError('bad_feed', 'The update information could not be read.', 'latest-mac.yml is too large'); chunks.push(Buffer.from(c)); }
  } catch (e) {
    if (e instanceof UpdateError && !idle.fired) throw e;
    throw new UpdateError('network', PLAIN.network, idle.fired ? `nothing received for ${idleMs / 1000} s` : e?.message || String(e));
  } finally { idle.stop(); }
  const info = parseLatestMac(Buffer.concat(chunks).toString('utf8'));
  return { ...info, files: info.files.map((f) => ({ ...f, url: new URL(f.url, feed).href })) };
}

// Streams `url` into `dest`: never more than `size` bytes, then the size and the sha512 (base64) must match.
export async function downloadFile({ url, dest, size, sha512, localFeed: local = false, fetchImpl = fetch, onProgress = () => {}, idleMs = IDLE_MS }) {
  const idle = watchdog(idleMs);
  try { return await download({ url, dest, size, sha512, local, fetchImpl, onProgress, idle }); } catch (e) {
    if (idle.fired) throw new UpdateError('network', PLAIN.network, `nothing received for ${idleMs / 1000} s`);
    throw e;
  } finally { idle.stop(); }
}

async function download({ url, dest, size, sha512, local, fetchImpl, onProgress, idle }) {
  const { r, url: at } = await open(url, { localFeed: local, fetchImpl, accept: 'application/octet-stream', signal: idle.signal });
  idle.touch();
  const declared = Number(r.headers.get('content-length'));
  if (declared && declared > size) { await r.body?.cancel?.().catch(() => {}); throw new UpdateError('too_large', PLAIN.integrity, `${at.host} announced ${declared} bytes, the release says ${size}`); }
  const hash = createHash('sha512');
  let n = 0;
  try {
    await pipeline(r.body, async function* (src) {
      for await (const c of src) {
        idle.touch();
        n += c.length;
        if (n > size) throw new UpdateError('too_large', PLAIN.integrity, `more than the ${size} bytes the release says`);
        hash.update(c);
        onProgress(n, size);
        yield c;
      }
    }, createWriteStream(dest), { signal: idle.signal });
  } catch (e) {
    if (e instanceof UpdateError) throw e;
    if (e?.code === 'ENOSPC') throw new UpdateError('space', PLAIN.space, e.message);
    throw new UpdateError('network', PLAIN.network, e?.message || String(e));
  }
  if (n !== size) throw new UpdateError('short', PLAIN.network, `got ${n} of ${size} bytes`);
  if (hash.digest('base64') !== sha512) throw new UpdateError('sha512', PLAIN.integrity, 'sha512 does not match latest-mac.yml');
}

const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) => (e ? reject(Object.assign(e, { stderr })) : resolve(stdout))));
export const dittoUnpack = (zip, dir) => run('/usr/bin/ditto', ['-x', '-k', zip, dir]);
export const bundleKeys = async (app) => plistKeys(await run('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', join(app, 'Contents', 'Info.plist')]));
// Fails when there is no quarantine flag to remove; that is fine.
export const clearQuarantine = (app) => run('/usr/bin/xattr', ['-d', '-r', 'com.apple.quarantine', app]).catch(() => {});

// What is wrong with the staged bundle on disk (for the log), or null: it must be a real folder, and its program a
// Mach-O file for this Mac's processor. (A release whose zip was built wrongly must not replace a working app.)
export async function bundleProblem(staged, { keys, arch }) {
  const s = await lstat(staged);
  if (!s.isDirectory()) return 'the app in the zip is a link, not a folder';
  const name = keys?.CFBundleExecutable;
  if (!name || /[/\\]/.test(name)) return `it names no program (CFBundleExecutable ${name || 'missing'})`;
  const exe = join(staged, 'Contents', 'MacOS', name);
  let st;
  try { st = await lstat(exe); } catch { return `its program Contents/MacOS/${name} is missing`; }
  if (!st.isFile()) return `its program Contents/MacOS/${name} is not a file`;
  const fh = await openFile(exe, 'r');
  let head;
  try { head = Buffer.alloc(Math.min(st.size, 512)); await fh.read(head, 0, head.length, 0); } finally { await fh.close(); }
  const archs = machArchs(head);
  return archs.includes(arch) ? null : `its program is built for ${archs.join(', ') || 'no Mac processor'}, not ${arch}`;
}

// Removes a folder tree with /bin/rm. Inside Electron, Node's fs sees an app bundle's app.asar as a folder and cannot
// delete through it, so fs.rm on a bundle fails (Electron's asar support); /bin/rm does not have that problem.
export const removeTree = (p) => run('/bin/rm', ['-rf', '--', p]).then(() => true, () => false);

export const writable = (p) => { try { accessSync(p, FS.W_OK); return true; } catch { return false; } };

// Downloads, verifies and stages `info`'s zip for `arch` under `dir`. Resolves { staged, stage, version } or throws an
// UpdateError; whatever it wrote is removed on failure.
export async function prepareUpdate({ info, arch, current, dir, localFeed: local = false, fetchImpl = fetch, unpack = dittoUnpack, readKeys = bundleKeys, unquarantine = clearQuarantine, checkBundle = bundleProblem, onProgress = () => {}, log = () => {} }) {
  const file = pickFile(info.files, arch);
  if (!file) throw new UpdateError('no_file', 'This release has no download for this Mac. Get it from the download page.', `no zip for ${arch}`);
  if (compareVersions(info.version, current) <= 0) throw new UpdateError('not_newer', PLAIN.prepare, `${info.version} is not newer than ${current}`);
  await mkdir(dir, { recursive: true });
  const id = randomBytes(4).toString('hex');
  const zip = join(dir, `${info.version}-${id}.zip`);
  const part = `${zip}.part`;
  log(`[update] downloading ${file.url} (${file.size} bytes)`);
  try {
    await downloadFile({ url: file.url, dest: part, size: file.size, sha512: file.sha512, localFeed: local, fetchImpl, onProgress });
    await rename(part, zip);
  } catch (e) { await rm(part, { force: true }); throw e; }
  const stage = join(dir, `staging-${id}`);
  try {
    await mkdir(stage);
    try { await unpack(zip, stage); } catch (e) { throw new UpdateError(e?.code === 'ENOSPC' || /space/i.test(e?.stderr || '') ? 'space' : 'unpack', /space/i.test(e?.stderr || '') ? PLAIN.space : PLAIN.prepare, `ditto: ${e?.stderr || e?.message || e}`); }
    const apps = (await readdir(stage)).filter((n) => /\.app$/i.test(n));
    if (apps.length !== 1) throw new UpdateError('bundle', PLAIN.prepare, `the zip holds ${apps.length} apps`);
    const staged = join(stage, apps[0]);
    let keys;
    try { keys = await readKeys(staged); } catch (e) { throw new UpdateError('bundle', PLAIN.prepare, `Info.plist: ${e?.stderr || e?.message || e}`); }
    const problem = checkStaged({ keys, version: info.version, current }) || await checkBundle(staged, { keys, arch });
    if (problem) throw new UpdateError('bundle', PLAIN.prepare, `the downloaded app was refused: ${problem}`);
    await unquarantine(staged);
    log(`[update] ${info.version} is ready in ${stage}`);
    return { staged, stage, version: info.version };
  } catch (e) {
    await removeTree(stage);
    throw e;
  } finally {
    await rm(zip, { force: true });
  }
}

// At start-up: staging folders, zips and partial downloads from before go. swap.log stays (trimmed when large).
export async function cleanUpdates(dir) {
  let names = [];
  try { names = await readdir(dir); } catch { return []; }
  const gone = names.filter((n) => /^staging-|\.zip(\.part)?$/.test(n));
  for (const n of gone) await removeTree(join(dir, n));
  try { if ((await stat(join(dir, 'swap.log'))).size > 256 * 1024) await rename(join(dir, 'swap.log'), join(dir, 'swap.log.1')); } catch { /* no log yet */ }
  return gone;
}

// At start-up, next to the running bundle: the previous version a swap kept until this one had started, and anything
// a helper that was interrupted left there. (This copy is running, so it is the one that works.)
export async function removeLeftovers(bundle) {
  const dir = dirname(bundle), name = basename(bundle);
  let names = [];
  try { names = await readdir(dir); } catch { return []; }
  const gone = names.filter((n) => n.startsWith(`${name}.previous-`) || n.startsWith(`${name}.new-`));
  const removed = [];
  for (const n of gone) if (await removeTree(join(dir, n))) removed.push(n);
  return removed;
}

// What the last swap helper reported ('ok', 'failed' or null), read once: the file is removed.
export async function takeSwapResult(dir) {
  const f = join(dir, 'swap-result');
  try { const v = (await readFile(f, 'utf8')).trim(); await rm(f, { force: true }); return v === 'ok' || v === 'failed' ? v : null; } catch { return null; }
}

// ── The swap helper ────────────────────────────────────────────────────────────────────────────────────────────────

// $1 pid · $2 bundle · $3 staged bundle · $4 staging folder · $5 log file · $6 result file · $7 relaunch (1 or 0) ·
// $8 seconds to wait · $9 the version the installed bundle must still have · the rest: arguments for /usr/bin/open
// (--env NAME=VALUE pairs).
export const SWAP_SCRIPT = `
pid="$1"; app="$2"; staged="$3"; stage="$4"; log="$5"; result="$6"; relaunch="$7"; wait="$8"; expect="$9"
shift 9
note() { printf '%s %s\\n' "$(/bin/date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$log"; }
again() { if [ "$relaunch" = 1 ]; then /usr/bin/open -n "$@" "$app" || note "could not open $app again"; fi; }
note "waiting for Adhyayan (pid $pid) to quit before installing $staged"
n=0
while /bin/kill -0 "$pid" 2>/dev/null; do
  n=$((n + 1))
  if [ "$n" -gt $((wait * 10)) ]; then note "gave up: pid $pid still runs after $wait s; nothing was changed"; exit 1; fi
  /bin/sleep 0.1
done
have="$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist" 2>/dev/null)"
if [ -n "$expect" ] && [ -n "$have" ] && [ "$have" != "$expect" ]; then
  note "gave up: $app is now version $have, not $expect (another copy updated it); nothing was changed"
  again "$@"
  exit 1
fi
old="$app.previous-$pid"; new="$app.new-$pid"
/bin/rm -rf "$old" "$new"
if ! /bin/mv "$staged" "$new"; then
  /bin/rm -rf "$new"
  note "failed: could not bring the new version next to $app; nothing was changed"
  printf 'failed\\n' > "$result"
  again "$@"
  exit 1
fi
if ! /bin/mv "$app" "$old"; then
  /bin/rm -rf "$new"
  note "failed: could not move $app aside; nothing was changed"
  printf 'failed\\n' > "$result"
  again "$@"
  exit 1
fi
if /bin/mv "$new" "$app"; then
  /bin/rm -rf "$stage"
  note "installed $app (the old version stays at $old until the new one has started)"
  printf 'ok\\n' > "$result"
  again "$@"
  exit 0
fi
note "failed: could not move the new version into place; putting the old one back"
if [ -e "$app" ]; then /bin/rm -rf "$app"; fi
if /bin/mv "$old" "$app"; then note "the old version is back at $app"; else note "failed: the old version is still at $old"; fi
/bin/rm -rf "$new"
printf 'failed\\n' > "$result"
again "$@"
exit 1
`;

// Leaves the helper running on its own (detached, no stdio) and returns its pid.
export function startSwap({ pid, bundle, staged, stage, dir, expect = '', relaunch = false, env = {}, waitSecs = SWAP_WAIT_S, spawnImpl = spawn }) {
  const args = [String(pid), bundle, staged, stage, join(dir, 'swap.log'), join(dir, 'swap-result'), relaunch ? '1' : '0', String(waitSecs), String(expect || ''), ...relaunchEnvArgs(env)];
  const child = spawnImpl('/bin/sh', ['-c', SWAP_SCRIPT, 'adhyayan-update', ...args], { detached: true, stdio: 'ignore' });
  child.unref?.();
  return child.pid;
}
