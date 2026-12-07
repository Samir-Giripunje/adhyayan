// App updates, the parts that need no Electron and no network (electron/updater.mjs, electron/mac-update.mjs):
// reading latest-mac.yml, the zip for an arch, the hosts a download may come from, the size cap and the sha512 check
// (with a fake fetch), the checks on a staged bundle, when a copy cannot update itself, and the state machine with a
// fake check and a fake download. The swap helper itself runs for real in tests/core/app-update-swap.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import * as mac from '../../electron/mac-update.mjs';
import { createUpdater, feedRepo, releasesPage } from '../../electron/updater.mjs';
import { jargonHits } from '../../app/core/jargon.js';
import { tmp } from '../tmp.js';

const sha = (buf) => createHash('sha512').update(buf).digest('base64');
const ZIP = Buffer.from('pretend this is a zip of Adhyayan.app '.repeat(1000));
const yml = (v = '0.2.2', extra = '') => `version: ${v}
files:
  - url: Adhyayan-${v}-mac.zip
    sha512: ${sha(Buffer.from('intel'))}
    size: 5
  - url: Adhyayan-${v}-arm64-mac.zip
    sha512: ${sha(ZIP)}
    size: ${ZIP.length}
path: Adhyayan-${v}-mac.zip
sha512: ${sha(Buffer.from('intel'))}
releaseDate: '2026-12-07T15:07:52.508Z'
${extra}`;

// A fake fetch over a table of url → { status, body, headers }.
function fakeFetch(routes, seen = []) {
  return async (url, opts) => {
    seen.push({ url, redirect: opts?.redirect });
    const r = typeof routes === 'function' ? routes(url) : routes[url];
    if (!r) return new Response('no', { status: 404 });
    if (r.error) throw r.error;
    return new Response(r.body ?? null, { status: r.status || 200, headers: r.headers || {} });
  };
}

test('latest-mac.yml: version and files are read; anything malformed is refused', () => {
  const info = mac.parseLatestMac(yml());
  assert.equal(info.version, '0.2.2');
  assert.equal(info.releaseDate, '2026-12-07T15:07:52.508Z');
  assert.deepEqual(info.files.map((f) => [f.url, f.size]), [['Adhyayan-0.2.2-mac.zip', 5], ['Adhyayan-0.2.2-arm64-mac.zip', ZIP.length]]);
  assert.equal(info.files[1].sha512, sha(ZIP));
  // The real file from a build has the same shape.
  const real = mac.parseLatestMac(`version: 0.2.1\nfiles:\n  - url: Adhyayan-0.2.1-mac.zip\n    sha512: pRYJoPknJYYpocH9qOihT1dLj+Ss6ZRLdaeR3vf5TjC+y9ZiPfWwLumoWNTXaDuBi+NyXJY9VVxoBJ7WYRHAZA==\n    size: 127625240\npath: Adhyayan-0.2.1-mac.zip\n`);
  assert.equal(real.files[0].size, 127625240);
  for (const bad of ['version: banana\nfiles: []', yml().replace(/size: 5/, 'size: -1'), yml().replace(/sha512: [^\n]+\n    size: 5/, 'sha512: short\n    size: 5')]) {
    assert.throws(() => mac.parseLatestMac(bad), (e) => e instanceof mac.UpdateError && e.code === 'bad_feed');
  }
});

test('the zip for this Mac: arm64 and Intel each get their own, nothing else is guessed', () => {
  const { files } = mac.parseLatestMac(yml());
  assert.equal(mac.pickFile(files, 'arm64').url, 'Adhyayan-0.2.2-arm64-mac.zip');
  assert.equal(mac.pickFile(files, 'x64').url, 'Adhyayan-0.2.2-mac.zip');
  assert.equal(mac.pickFile(files, 'ia32'), null);
  assert.equal(mac.pickFile([{ url: 'Adhyayan-0.2.2-mac.zip' }], 'arm64'), null, 'an Intel-only release is not used on Apple silicon');
  assert.equal(mac.pickFile([{ url: 'Adhyayan-0.2.2.dmg' }], 'x64'), null);
  assert.equal(mac.pickFile([{ url: 'https://h/x/Adhyayan-0.2.2-universal-mac.zip' }], 'arm64').url, 'https://h/x/Adhyayan-0.2.2-universal-mac.zip');
});

test('allowed hosts: https on GitHub and its release-asset hosts; the test feed only on this computer', () => {
  for (const ok of ['https://github.com/o/r/releases/download/v1/a.zip', 'https://objects.githubusercontent.com/x', 'https://release-assets.githubusercontent.com/x']) assert.ok(mac.allowedUrl(ok), ok);
  for (const no of ['http://github.com/o/r/a.zip', 'https://github.com.evil.com/a.zip', 'https://evil.com/a.zip', 'https://user:pw@github.com/a.zip', 'https://github.com:8443/a.zip', 'http://127.0.0.1:9/a.zip', 'file:///etc/passwd', 'not a url']) assert.equal(mac.allowedUrl(no), null, no);
  assert.ok(mac.allowedUrl('http://127.0.0.1:9/a.zip', { localFeed: true }));
  assert.ok(mac.allowedUrl('http://localhost:9/a.zip', { localFeed: true }));
  assert.equal(mac.allowedUrl('https://github.com/a.zip', { localFeed: true }), null, 'the test feed never mixes with GitHub');
  assert.equal(mac.allowedUrl('http://192.168.1.4/a.zip', { localFeed: true }), null);
  assert.equal(mac.localFeed('http://127.0.0.1:4321'), 'http://127.0.0.1:4321/');
  assert.equal(mac.localFeed('http://example.com/'), null);
  assert.equal(mac.localFeed(''), null);
  assert.equal(mac.githubAsset({ owner: 'Samir-Giripunje', repo: 'adhyayan', tag: 'v0.2.2', name: 'Adhyayan-0.2.2-arm64-mac.zip' }), 'https://github.com/Samir-Giripunje/adhyayan/releases/download/v0.2.2/Adhyayan-0.2.2-arm64-mac.zip');
});

test('versions compare numerically, a pre-release before its release', () => {
  assert.equal(mac.compareVersions('0.2.10', '0.2.9'), 1);
  assert.equal(mac.compareVersions('0.2.1', '0.2.1'), 0);
  assert.equal(mac.compareVersions('v1.0.0', '0.9.9'), 1);
  assert.equal(mac.compareVersions('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(mac.compareVersions('0.2.1', '0.2.99'), -1);
  assert.equal(mac.compareVersions('1.0.0-beta.10', '1.0.0-beta.9'), 1, 'pre-release numbers compare as numbers');
  assert.equal(mac.compareVersions('1.0.0-beta', '1.0.0-beta.1'), -1);
  assert.equal(mac.compareVersions('1.0.0-1', '1.0.0-alpha'), -1, 'a number comes before a word');
  assert.equal(mac.compareVersions('1.0.0-rc.1', '1.0.0-beta.2'), 1);
});

test('download: streams to the file, follows only allowed redirects, caps the size, checks size and sha512', async () => {
  const dir = tmp('adhy-upd-dl-');
  const dest = join(dir, 'a.zip.part');
  const url = 'https://github.com/o/r/releases/download/v0.2.2/Adhyayan-0.2.2-arm64-mac.zip';
  const asset = 'https://release-assets.githubusercontent.com/abc';
  const seen = [];
  const progress = [];
  await mac.downloadFile({ url, dest, size: ZIP.length, sha512: sha(ZIP), fetchImpl: fakeFetch({ [url]: { status: 302, headers: { location: asset } }, [asset]: { body: ZIP } }, seen), onProgress: (n, t) => progress.push(n / t) });
  assert.deepEqual(readFileSync(dest), ZIP);
  assert.deepEqual(seen.map((s) => [s.url, s.redirect]), [[url, 'manual'], [asset, 'manual']]);
  assert.equal(progress.at(-1), 1);

  const fail = async (routes, opts = {}) => { try { await mac.downloadFile({ url, dest, size: ZIP.length, sha512: sha(ZIP), fetchImpl: fakeFetch(routes), ...opts }); } catch (e) { return e; } assert.fail('expected a failure'); };
  assert.equal((await fail({ [url]: { status: 302, headers: { location: 'https://evil.example/x' } } })).code, 'bad_host');
  assert.equal((await fail({}, { url: 'https://evil.example/x.zip' })).code, 'bad_host');
  assert.equal((await fail({ [url]: { body: Buffer.concat([ZIP, Buffer.from('more')]) } })).code, 'too_large', 'more bytes than the yml says: stopped');
  assert.equal((await fail({ [url]: { body: ZIP, headers: { 'content-length': String(ZIP.length + 1) } } })).code, 'too_large');
  assert.equal((await fail({ [url]: { body: ZIP.subarray(1) } })).code, 'short');
  assert.equal((await fail({ [url]: { body: Buffer.from(ZIP).fill(65, 0, 1) } })).code, 'sha512');
  assert.equal((await fail({ [url]: { status: 500 } })).code, 'network');
  assert.equal((await fail({ [url]: { error: new TypeError('fetch failed') } })).code, 'network');
  for (const e of [await fail({ [url]: { body: ZIP.subarray(1) } }), await fail({ [url]: { status: 302, headers: { location: 'https://evil.example/x' } } })]) assert.deepEqual(jargonHits(e.message), [], e.message);
});

test('the test feed: latest-mac.yml and its files from 127.0.0.1, urls relative to the feed', async () => {
  const feed = 'http://127.0.0.1:4555/';
  const info = await mac.readFeed(feed, { fetchImpl: fakeFetch({ [`${feed}latest-mac.yml`]: { body: yml() } }) });
  assert.equal(info.version, '0.2.2');
  assert.equal(mac.pickFile(info.files, 'arm64').url, `${feed}Adhyayan-0.2.2-arm64-mac.zip`);
  await assert.rejects(mac.readFeed(feed, { fetchImpl: fakeFetch({ [`${feed}latest-mac.yml`]: { body: 'x'.repeat(mac.MAX_FEED_BYTES + 1) } }) }), (e) => e.code === 'bad_feed');
});

test('a staged bundle must be Adhyayan, the announced version, and newer', () => {
  const keys = mac.plistKeys('<plist><dict><key>CFBundleIdentifier</key>\n\t<string>app.adhyayan.desktop</string><key>CFBundleShortVersionString</key><string>0.2.2</string><key>LSMinimumSystemVersion</key><string>12.0</string></dict></plist>');
  assert.deepEqual([keys.CFBundleIdentifier, keys.CFBundleShortVersionString], ['app.adhyayan.desktop', '0.2.2']);
  assert.equal(mac.checkStaged({ keys, version: '0.2.2', current: '0.2.1' }), null);
  assert.match(mac.checkStaged({ keys: { ...keys, CFBundleIdentifier: 'com.evil.app' }, version: '0.2.2', current: '0.2.1' }), /not Adhyayan/);
  assert.match(mac.checkStaged({ keys, version: '0.2.3', current: '0.2.1' }), /not 0\.2\.3/);
  assert.match(mac.checkStaged({ keys, version: '0.2.2', current: '0.2.2' }), /not newer/);
  assert.match(mac.checkStaged({ keys: {}, version: '0.2.2', current: '0.2.1' }), /missing/);
});

test('a copy that cannot replace itself never tries: not installed, disk image, translocated, folder not writable', () => {
  const ok = { packaged: true, bundle: '/Applications/Adhyayan.app', parentWritable: true, bundleWritable: true };
  assert.equal(mac.selfUpdateBlock(ok), null);
  assert.match(mac.selfUpdateBlock({ ...ok, packaged: false }), /not an installed app/);
  assert.match(mac.selfUpdateBlock({ ...ok, bundle: null }), /bundle/);
  assert.match(mac.selfUpdateBlock({ ...ok, bundle: '/Volumes/Adhyayan 0.2.1/Adhyayan.app' }), /disk image/);
  assert.match(mac.selfUpdateBlock({ ...ok, bundle: '/private/var/folders/x/T/AppTranslocation/ABC/d/Adhyayan.app' }), /Translocation/);
  assert.match(mac.selfUpdateBlock({ ...ok, parentWritable: false }), /cannot be written/);
  assert.match(mac.selfUpdateBlock({ ...ok, bundleWritable: false }), /cannot be written/);
  assert.equal(mac.bundleOf('/Applications/Adhyayan.app/Contents/MacOS/Adhyayan'), '/Applications/Adhyayan.app');
  assert.equal(mac.bundleOf('/usr/local/bin/electron'), null);
  assert.deepEqual(mac.relaunchEnvArgs({ ADHY_HOME: '/t/h', PATH: '/bin', SECRET: 'x' }), ['--env', 'ADHY_HOME=/t/h']);
});

test('prepare: download, unpack, check and stage; any failure leaves nothing behind', async () => {
  const dir = tmp('adhy-upd-prep-');
  const feed = 'http://127.0.0.1:4555/';
  const info = { version: '0.2.2', files: mac.parseLatestMac(yml()).files.map((f) => ({ ...f, url: feed + f.url })) };
  const fetchImpl = fakeFetch({ [`${feed}Adhyayan-0.2.2-arm64-mac.zip`]: { body: ZIP } });
  const unpacked = [];
  const unpack = async (zip, stage) => { unpacked.push(readFileSync(zip)); mkdirSync(join(stage, 'Adhyayan.app', 'Contents'), { recursive: true }); };
  const readKeys = async () => ({ CFBundleIdentifier: 'app.adhyayan.desktop', CFBundleShortVersionString: '0.2.2' });
  const cleared = [];
  const checked = [];
  const checkBundle = async (staged, x) => { checked.push([staged.endsWith('/Adhyayan.app'), x.arch]); return null; };
  const r = await mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir, localFeed: true, fetchImpl, unpack, readKeys, checkBundle, unquarantine: async (p) => cleared.push(p) });
  assert.deepEqual(checked, [[true, 'arm64']]);
  assert.deepEqual(unpacked, [ZIP]);
  assert.ok(existsSync(r.staged) && r.staged.endsWith('/Adhyayan.app') && r.stage.includes('staging-'));
  assert.deepEqual(cleared, [r.staged]);
  assert.deepEqual(readdirSync(dir), [readdirSync(dir).find((n) => n.startsWith('staging-'))], 'the zip is gone once unpacked');

  const dir2 = tmp('adhy-upd-prep-');
  await assert.rejects(mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir: dir2, localFeed: true, fetchImpl, unpack, readKeys: async () => ({ CFBundleIdentifier: 'app.adhyayan.desktop', CFBundleShortVersionString: '0.2.0' }), unquarantine: async () => {} }), (e) => e.code === 'bundle');
  assert.deepEqual(readdirSync(dir2), [], 'a refused bundle is removed with its staging folder');
  await assert.rejects(mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir: dir2, localFeed: true, fetchImpl, unpack, readKeys }), (e) => e.code === 'bundle' && /names no program/.test(e.detail), 'the real check: this bundle names no program');
  assert.deepEqual(readdirSync(dir2), [], 'a bundle without its program is removed with its staging folder');
  await assert.rejects(mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir: dir2, localFeed: true, fetchImpl: fakeFetch({}), unpack, readKeys }), (e) => e.code === 'network');
  assert.deepEqual(readdirSync(dir2), [], 'a failed download leaves no .part');
  await assert.rejects(mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir: dir2, localFeed: true, fetchImpl, unpack: async () => { throw Object.assign(new Error('ditto'), { stderr: 'No space left on device' }); }, readKeys }), (e) => e.code === 'space' && /free space/.test(e.message));
  assert.deepEqual(readdirSync(dir2), []);
  await assert.rejects(mac.prepareUpdate({ info, arch: 'ia32', current: '0.2.1', dir: dir2, localFeed: true, fetchImpl, unpack, readKeys }), (e) => e.code === 'no_file');
  await assert.rejects(mac.prepareUpdate({ info, arch: 'arm64', current: '0.2.1', dir: dir2, fetchImpl, unpack, readKeys }), (e) => e.code === 'bad_host', 'without the test feed, 127.0.0.1 is refused');
});

test('a staged bundle must be a real folder whose program is built for this Mac', async () => {
  const head = (magic, cpu) => { const b = Buffer.alloc(32); b.writeUInt32BE(magic, 0); b.writeUInt32LE(cpu, 4); return b; };
  const ARM = head(0xcffaedfe, 0x0100000c), INTEL = head(0xcffaedfe, 0x01000007);
  const fat = Buffer.alloc(64); fat.writeUInt32BE(0xcafebabe, 0); fat.writeUInt32BE(2, 4); fat.writeUInt32BE(0x01000007, 8); fat.writeUInt32BE(0x0100000c, 28);
  assert.deepEqual(mac.machArchs(ARM), ['arm64']);
  assert.deepEqual(mac.machArchs(INTEL), ['x64']);
  assert.deepEqual(mac.machArchs(fat), ['x64', 'arm64']);
  assert.deepEqual(mac.machArchs(Buffer.from('#!/bin/sh\necho hi\n')), []);
  assert.deepEqual(mac.machArchs(Buffer.alloc(2)), []);

  const dir = tmp('adhy-upd-bundle-');
  const app = join(dir, 'Adhyayan.app');
  mkdirSync(join(app, 'Contents', 'MacOS'), { recursive: true });
  const keys = { CFBundleExecutable: 'Adhyayan' };
  assert.match(await mac.bundleProblem(app, { keys, arch: 'arm64' }), /is missing/);
  writeFileSync(join(app, 'Contents', 'MacOS', 'Adhyayan'), ARM);
  assert.equal(await mac.bundleProblem(app, { keys, arch: 'arm64' }), null);
  assert.match(await mac.bundleProblem(app, { keys, arch: 'x64' }), /built for arm64, not x64/, 'an Apple-silicon build under the Intel name is refused');
  writeFileSync(join(app, 'Contents', 'MacOS', 'Adhyayan'), '#!/bin/sh\n');
  assert.match(await mac.bundleProblem(app, { keys, arch: 'arm64' }), /no Mac processor/);
  assert.match(await mac.bundleProblem(app, { keys: {}, arch: 'arm64' }), /names no program/);
  assert.match(await mac.bundleProblem(app, { keys: { CFBundleExecutable: '../x' }, arch: 'arm64' }), /names no program/);
  symlinkSync(app, join(dir, 'Link.app'));
  assert.match(await mac.bundleProblem(join(dir, 'Link.app'), { keys, arch: 'arm64' }), /a link, not a folder/);
});

test('a server that answers and then sends nothing does not leave the download waiting for ever', async () => {
  const dir = tmp('adhy-upd-idle-');
  const url = 'https://github.com/o/r/releases/download/v0.2.2/Adhyayan-0.2.2-arm64-mac.zip';
  const stalled = async (u, { signal }) => new Response(new ReadableStream({
    start(c) { c.enqueue(new Uint8Array([1, 2, 3])); signal.addEventListener('abort', () => c.error(signal.reason)); },
  }), { status: 200 });
  const t0 = Date.now();
  await assert.rejects(mac.downloadFile({ url, dest: join(dir, 'a.part'), size: 100, sha512: sha(ZIP), fetchImpl: stalled, idleMs: 150 }), (e) => e.code === 'network' && /nothing received/.test(e.detail) && jargonHits(e.message).length === 0);
  assert.ok(Date.now() - t0 < 5000);
  const silent = (u, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  await assert.rejects(mac.downloadFile({ url, dest: join(dir, 'b.part'), size: 100, sha512: sha(ZIP), fetchImpl: silent, idleMs: 150 }), (e) => e.code === 'network' && /nothing received/.test(e.detail));
  await assert.rejects(mac.readFeed('http://127.0.0.1:4555/', { fetchImpl: stalled, idleMs: 150 }), (e) => e.code === 'network' && /nothing received/.test(e.detail));
});

test('start-up clean-up removes staging folders and partial files, keeps the log; the swap result is read once', async () => {
  const dir = tmp('adhy-upd-clean-');
  mkdirSync(join(dir, 'staging-abc', 'Adhyayan.app'), { recursive: true });
  for (const f of ['0.2.2-abc.zip.part', '0.2.2-abc.zip', 'swap.log']) writeFileSync(join(dir, f), 'x');
  writeFileSync(join(dir, 'swap-result'), 'failed\n');
  assert.equal((await mac.cleanUpdates(dir)).length, 3);
  assert.deepEqual(readdirSync(dir).sort(), ['swap-result', 'swap.log']);
  assert.equal(await mac.takeSwapResult(dir), 'failed');
  assert.equal(await mac.takeSwapResult(dir), null);
  assert.deepEqual(await mac.cleanUpdates(join(dir, 'none')), []);
});

test('the feed owner and repo come from app-update.yml', () => {
  const f = join(tmp('adhy-upd-feed-'), 'app-update.yml');
  writeFileSync(f, 'owner: Samir-Giripunje\nrepo: adhyayan\nprovider: github\n');
  assert.deepEqual(feedRepo(f), { owner: 'Samir-Giripunje', repo: 'adhyayan' });
  assert.equal(releasesPage(f), 'https://github.com/Samir-Giripunje/adhyayan/releases/latest');
});

// The state machine, Mac flavour, with a fake check and a fake prepare.
function machine({ version = '0.2.2', prepare, manual = false, initial = null, check } = {}) {
  const seen = [];
  const u = createUpdater({ current: '0.2.1', platform: 'darwin', manual, initial, check: check || (async () => ({ version, files: [] })), prepare: prepare || (async (_i, onProgress) => { onProgress(43, 100); onProgress(100, 100); return { staged: '/s/Adhyayan.app', stage: '/s', version }; }), onChange: (s) => seen.push(s) });
  return { u, seen, statuses: () => seen.map((s) => s.status + (s.percent != null ? `:${s.percent}` : '')) };
}

test('state machine: check → available → download with percent → ready; restart only when ready', async () => {
  let prepared = 0;
  const { u, seen, statuses } = machine({ prepare: async (_i, onProgress) => { prepared++; onProgress(43, 100); await new Promise((r) => setTimeout(r, 5)); onProgress(100, 100); return { staged: '/s/Adhyayan.app', stage: '/s', version: '0.2.2' }; } });
  assert.equal(u.state.status, 'idle');
  assert.equal(u.restart(), false);
  await u.check();
  assert.deepEqual(u.state, { status: 'available', version: '0.2.2', current: '0.2.1' });
  const a = u.download();
  const b = await u.download();
  assert.equal(b.status, 'downloading', 'a second download while one runs does nothing');
  assert.equal((await a).status, 'ready');
  assert.equal(prepared, 1);
  assert.deepEqual(statuses(), ['checking', 'available', 'downloading:0', 'downloading:43', 'downloading:100', 'ready']);
  assert.equal(u.staged.staged, '/s/Adhyayan.app');
  assert.equal((await u.check()).status, 'ready', 'a check never undoes a ready update');
  assert.equal(u.restart(), true);
  assert.ok(seen.every((s) => s.current === '0.2.1'));
});

test('state machine: up to date, errors in plain words, a failed download can be tried again', async () => {
  const same = machine({ version: '0.2.1' });
  await same.u.check();
  assert.equal(same.u.state.status, 'idle');

  let n = 0;
  const flaky = machine({ prepare: async () => { if (n++ === 0) throw new mac.UpdateError('sha512', 'The download didn’t match the release, so it wasn’t used. Try again later.'); return { staged: '/s/A.app', stage: '/s', version: '0.2.2' }; } });
  await flaky.u.check();
  await flaky.u.download();
  assert.equal(flaky.u.state.status, 'error');
  assert.equal(flaky.u.state.notice, true, 'the learner started it: the page shows it');
  assert.match(flaky.u.state.message, /didn’t match/);
  await flaky.u.check();
  await flaky.u.download();
  assert.equal(flaky.u.state.status, 'ready', 'the next check can try again');

  const disk = machine({ prepare: async () => { throw Object.assign(new Error('write'), { code: 'ENOSPC' }); } });
  await disk.u.check();
  await disk.u.download();
  assert.match(disk.u.state.message, /free space/);

  const offline = machine({ check: async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); } });
  await offline.u.check();
  assert.equal(offline.u.state.status, 'error');
  assert.equal(offline.u.state.notice, undefined, 'a background check that fails stays out of the way');
  await offline.u.check({ user: true });
  assert.equal(offline.u.state.notice, true);
  for (const m of [flaky, disk, offline]) for (const s of m.seen) if (s.message) assert.deepEqual(jargonHits(s.message), [], s.message);
});

test('state machine: a copy that cannot update itself offers the page and never downloads; a failed swap is reported once', async () => {
  let prepared = 0;
  const m = machine({ manual: true, prepare: async () => { prepared++; } });
  await m.u.check();
  assert.deepEqual(m.u.state, { status: 'available', version: '0.2.2', manual: true, current: '0.2.1' });
  await m.u.download();
  assert.equal(prepared, 0);
  assert.equal(m.u.state.status, 'available');

  const failed = machine({ initial: { status: 'error', message: 'The update couldn’t be installed, so you still have version 0.2.1. Get the new version from the download page.', manual: true, notice: true } });
  assert.equal(failed.u.state.status, 'error');
  assert.equal(failed.u.state.manual, true);
  assert.deepEqual(jargonHits(failed.u.state.message), []);
});

test('state machine on Windows and Linux: electron-updater downloads, restart is quitAndInstall', async () => {
  const calls = [];
  const u = createUpdater({ current: '0.2.1', platform: 'win32', check: async () => ({ version: '0.2.2', files: [] }), native: { download: async (p) => { p(0.5); calls.push('download'); }, install: () => calls.push('install') } });
  await u.check();
  await u.download();
  assert.equal(u.state.status, 'ready');
  assert.equal(u.restart(), true);
  assert.deepEqual(calls, ['download', 'install']);
});
