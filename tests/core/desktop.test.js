// The desktop app's Node side, without Electron: the login-shell PATH and CLI lookup (bridge/cli-env.mjs), the
// content folder in each mode (bridge/paths.mjs: the installed app's library, the course repository checkout in
// development, the test fixtures), a packaged app that ships no courses, the static server's content folder
// and Content-Security-Policy, start() in packaged mode on random ports, stopping child process groups, the window
// state and leftover-process helpers (electron/*.mjs), and the tutor's "not installed" answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { parseEnv, mergePath, findCli, knownDirs, adoptLoginEnv, loginShellEnv } from '../../bridge/cli-env.mjs';
import { layout, REPO, contentSource, contentLine, TEST_CONTENT } from '../../bridge/paths.mjs';
import { collectCourse, packBytes, readPack } from '../../bridge/pack.mjs';
import { applyImport, ensureRoot } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';
import { CONTENT } from '../content.mjs';
import { staticServer, contentPolicy, inlineScriptHashes, anyFree, start } from '../../bridge/start.mjs';
import { listen } from '../../bridge/server.mjs';
import { stopChildren, unpacked } from '../../bridge/env.mjs';
import { claudeProvider } from '../../bridge/claude.mjs';
import { codexProvider } from '../../bridge/codex.mjs';
import { tutorStatus } from '../../app/core/tutor.js';
import { restoreBounds, visibleOn } from '../../electron/window-state.mjs';
import { descendants, reapDescendants } from '../../electron/processes.mjs';
import { tmp } from '../tmp.js';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const get = (port, path, headers = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, headers }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, text: t, headers: res.headers })); });
  req.on('error', reject);
  req.end();
});

test('login shell env: only the lines between the markers; PATH merged shell-first with no repeats; CLIs found on it', async () => {
  assert.deepEqual(parseEnv('Welcome to zsh!\n__ADHY_ENV_START__\nPATH=/a:/b\nMULTI=one\ntwo\nCODEX_HOME=/c\n__ADHY_ENV_END__\nbye'), { PATH: '/a:/b', MULTI: 'one\ntwo', CODEX_HOME: '/c' });
  assert.deepEqual(parseEnv('no markers here'), {});
  assert.equal(mergePath('/shell:/x', '/usr/bin:/x', ['/known', '/usr/bin']), ['/shell', '/x', '/usr/bin', '/known'].join(delimiter));
  const bin = tmp('adhy-bin-');
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho 1\n');
  chmodSync(join(bin, 'claude'), 0o755);
  writeFileSync(join(bin, 'codex'), 'not executable');
  assert.equal(findCli('claude', { path: `/nope${delimiter}${bin}` }), join(bin, 'claude'));
  assert.equal(findCli('codex', { path: bin }), null, 'a file that cannot be run is not the CLI');
  const home = tmp('adhy-fakehome-');
  for (const v of ['v18.2.0', 'v22.10.1', 'v20.1.0']) mkdirSync(join(home, '.nvm', 'versions', 'node', v, 'bin'), { recursive: true });
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  const dirs = knownDirs({ home, platform: 'darwin', env: {} });
  assert.equal(dirs[0], join(home, '.local', 'bin'));
  assert.deepEqual(dirs.filter((d) => d.includes('.nvm')).map((d) => d.split('/').at(-2)), ['v22.10.1', 'v20.1.0', 'v18.2.0'], 'newest Node first');
  // A Dock-launched app: launchd's short PATH, the shell adds the learner's folder, and only the listed keys are taken.
  const env = { PATH: '/usr/bin:/bin', SHELL: '/bin/zsh' };
  const r = await adoptLoginEnv({ env, home, platform: 'darwin', shellEnv: async () => ({ PATH: `${bin}:/usr/bin`, CODEX_HOME: '/x/codex', ANTHROPIC_API_KEY: 'sk-nope' }) });
  assert.equal(r.shell, true);
  assert.equal(r.claude, join(bin, 'claude'));
  assert.equal(env.PATH.split(delimiter)[0], bin);
  assert.equal(env.CODEX_HOME, '/x/codex');
  assert.equal(env.ANTHROPIC_API_KEY, undefined, 'an API key in the shell is never taken');
  // A shell that hangs is cut off; the known folders still apply.
  const slow = await loginShellEnv({ shell: '/bin/sh', timeoutMs: 50, env: { ...process.env, ENV: '' }, platform: 'linux' }).catch(() => 'threw');
  assert.equal(typeof slow, 'object');
  assert.deepEqual(await loginShellEnv({ platform: 'win32' }), {});
});

test('a real login shell answers with its PATH (the probe the desktop app runs at start-up)', { skip: process.platform === 'win32' }, async () => {
  const got = await loginShellEnv({ shell: '/bin/sh', timeoutMs: 8000 });
  assert.ok(got.PATH && got.PATH.includes('/usr/bin'), JSON.stringify(got).slice(0, 200));
});

test('paths: the installed app uses <home>/library; development uses the ../adhyayan-courses checkout when it is there, else the library; tests use the fixtures', () => {
  const pkg = layout('/tmp/h', { packaged: true });
  assert.equal(pkg.code, REPO, 'code still comes from the app');
  assert.equal(pkg.content, '/tmp/h/library');
  assert.equal(pkg.library, '/tmp/h/library');
  assert.equal(pkg.desk, '/tmp/h/library/desk');
  assert.equal(pkg.courses, '/tmp/h/library/courses');
  assert.equal(pkg.tutor, '/tmp/h/library/desk/tutor');
  assert.equal(pkg.me, '/tmp/h/me');
  // Development: a sibling checkout of the course repository wins, so lessons written in dev land in it.
  const parent = tmp('adhy-dev-');
  const code = join(parent, 'adhyayan');
  mkdirSync(code, { recursive: true });
  const noHome = () => { throw new Error('the library was not needed'); };
  assert.deepEqual(contentSource({ code, env: {}, home: '/tmp/h' }), { root: '/tmp/h/library', why: 'library' }, 'no checkout: the library');
  mkdirSync(join(parent, 'adhyayan-courses', 'courses'), { recursive: true });
  assert.deepEqual(contentSource({ code, env: {}, home: noHome }), { root: join(parent, 'adhyayan-courses'), why: 'checkout' });
  const dev = layout('/tmp/h', { code, env: {} });
  assert.equal(dev.content, join(parent, 'adhyayan-courses'));
  assert.equal(dev.desk, join(parent, 'adhyayan-courses', 'desk'), 'the generation queue sits with the content');
  assert.equal(dev.library, null);
  assert.match(contentLine({ root: dev.content, why: dev.source }), /course repository checkout/);
  // --content and ADHY_CONTENT come first; under node --test the fixtures, never the checkout or ~/Adhyayan.
  assert.equal(contentSource({ code, env: { ADHY_CONTENT: '/tmp/c' }, home: noHome }).root, '/tmp/c');
  assert.equal(contentSource({ code, content: '/tmp/o', env: { ADHY_CONTENT: '/tmp/c' }, home: noHome }).root, '/tmp/o');
  assert.deepEqual(contentSource({ code, env: { NODE_TEST_CONTEXT: 'child' }, home: noHome }), { root: join(code, 'tests', 'fixtures', 'content'), why: 'tests' });
  assert.equal(contentSource({ env: process.env }).root, TEST_CONTENT, 'this test process reads the fixtures');
  assert.equal(join(TEST_CONTENT, '/'), CONTENT);
  assert.equal(contentSource({ code, packaged: true, env: { ADHY_CONTENT: '/tmp/c' }, home: '/tmp/h' }).root, '/tmp/h/library', 'the installed app always uses its library');
});

test('the packaged app ships no courses: the build files list no course content, and a first run starts with an empty library', async () => {
  const cfg = readFileSync(join(REPO, 'electron', 'builder.config.cjs'), 'utf8');
  const files = cfg.slice(cfg.indexOf('files: ['), cfg.indexOf('],', cfg.indexOf('files: [')));
  for (const d of ['courses', 'atlas', 'sheets', 'packs', 'tests']) assert.doesNotMatch(files, new RegExp(`'${d}/`), `${d}/ is not shipped`);
  assert.match(files, /'framework\/\*\*'/, 'the engine configuration ships');
  for (const d of ['courses', 'atlas', 'sheets']) assert.equal(existsSync(join(REPO, d)), false, `no ${d}/ in the app repository`);
  const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
  for (const k of ['dist', 'dist:mac', 'dist:win', 'dist:linux']) assert.doesNotMatch(pkg.scripts[k], /builtins/);
  const home = tmp('adhy-first-');
  const providers = { claude: { detect: async () => ({ connected: false, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const s = await start({ home, packaged: true, ports: { avoid: new Set([5432, 8741, 8765]) }, providers, log: () => {}, version: 'test' });
  try {
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'library', 'courses', 'index.json'), 'utf8')).courses, []);
    assert.deepEqual(readdirSync(join(home, 'library', 'atlas', 'topics')), []);
    assert.equal(existsSync(join(home, 'library', 'framework')), false, 'framework/ is read from the app, not copied');
    assert.deepEqual(s.packs.list().courses, []);
  } finally { await s.stop({ graceMs: 500 }); }
});

test('static server: course folders from the content folder, code from the code folder; the desktop CSP allows only this app and its bridge', async () => {
  const content = tmp('adhy-content-');
  mkdirSync(join(content, 'courses'), { recursive: true });
  writeFileSync(join(content, 'courses', 'index.json'), '{"courses":["only-here"]}');
  mkdirSync(join(content, 'desk'), { recursive: true });
  writeFileSync(join(content, 'desk', 'queue.json'), '{"jobs":[]}');
  const policy = ({ hashes }) => contentPolicy({ bridgeUrl: 'http://127.0.0.1:9', hashes });
  const app = staticServer({ root: REPO, content, bridgeInfo: () => null, csp: policy });
  const port = await listen(app, 0);
  try {
    assert.deepEqual(JSON.parse((await get(port, '/courses/index.json')).text), { courses: ['only-here'] });
    assert.equal((await get(port, '/desk/queue.json')).status, 200);
    assert.equal((await get(port, '/atlas/topics/x/topic.json')).status, 404, 'no fallback to the bundle for content');
    const page = await get(port, '/index.html');
    assert.equal(page.status, 200);
    const csp = page.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /connect-src 'self' http:\/\/127\.0\.0\.1:9;/);
    assert.match(csp, /object-src 'none'/);
    assert.doesNotMatch(csp, /https:|cdn|unpkg|jsdelivr|cdnjs/i, 'no CDN at runtime');
    for (const h of inlineScriptHashes(readFileSync(join(REPO, 'index.html'), 'utf8'))) assert.ok(csp.includes(h), 'every inline script of index.html is allowed by its hash');
    assert.equal((await get(port, '/%E0%A4%A')).status, 400, 'a malformed address is refused, not a crash');
  } finally { app.closeAllConnections(); await new Promise((r) => app.close(r)); }
  const plain = staticServer({ root: REPO, bridgeInfo: () => null });
  const p2 = await listen(plain, 0);
  try { assert.equal((await get(p2, '/index.html')).headers['content-security-policy'], undefined, 'npm start sends no CSP, as before'); } finally { plain.closeAllConnections(); await new Promise((r) => plain.close(r)); }
});

test('ports: the desktop app never takes a reserved port, and takes its last one again when free', async () => {
  const { createServer } = await import('node:http');
  const a = createServer();
  const p = await anyFree(a, { avoid: new Set([5432, 8741, 8765]) });
  assert.ok(p > 0 && ![5432, 8741, 8765].includes(p));
  await new Promise((r) => a.close(r));
  const b = createServer();
  assert.equal(await anyFree(b, { prefer: p, avoid: new Set() }), p, 'the same origin as last time');
  const c = createServer();
  const q = await anyFree(c, { prefer: p, avoid: new Set() });
  assert.notEqual(q, p, 'taken: another free port');
  await Promise.all([b, c].map((s) => new Promise((r) => s.close(r))));
});

test('start() in packaged mode: an empty library, progress saved in the temp home, the bridge answers /health, stop() closes both servers', async () => {
  const home = tmp('adhy-desk-home-');
  const providers = { claude: { detect: async () => ({ connected: false, installed: false, reason: 'not installed', models: [] }) }, codex: { detect: async () => ({ connected: true, installed: true, login: 'ChatGPT login', version: '0.170.0', models: [] }) } };
  const s = await start({ home, packaged: true, ports: { avoid: new Set([5432, 8741, 8765]) }, providers, csp: true, log: () => {}, version: 'test' });
  try {
    assert.ok(existsSync(join(home, 'library', 'courses', 'index.json')));
    assert.equal(s.where.content, join(home, 'library'));
    assert.equal(s.where.source, 'library');
    const origin = `http://127.0.0.1:${s.port}`;
    const info = JSON.parse((await get(s.port, '/tutor-bridge.json', { 'sec-fetch-site': 'same-origin' })).text);
    const auth = { origin, authorization: `Bearer ${info.token}` };
    const bp = new URL(s.bridgeUrl).port;
    const h = JSON.parse((await get(bp, '/health', auth)).text);
    assert.equal(h.providers.claude.installed, false);
    assert.equal(h.providers.codex.connected, true);
    const snap = JSON.parse((await get(bp, '/me/progress', auth)).text);
    assert.equal(snap.empty, true);
    const body = JSON.stringify({ device: 'desk-1', base: 0, epoch: snap.epoch, events: [{ id: 'e1', t: 1, type: 'x' }] });
    const w = await new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: bp, path: '/me/progress', method: 'POST', headers: { ...auth, 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject);
      req.end(body);
    });
    assert.equal(w, 200);
    assert.ok(existsSync(join(home, 'me', 'events', 'desk-1.jsonl')), 'progress lands in the temp home');
    assert.match((await get(s.port, '/')).headers['content-security-policy'], new RegExp(`connect-src 'self' http://127\\.0\\.0\\.1:${bp}`));
  } finally { await s.stop({ graceMs: 1000 }); }
  await assert.rejects(get(s.port, '/'), 'the app server is closed');
});

test('stopChildren stops a whole process group (a child and the process it started), SIGKILL after the grace', async () => {
  // The process that was started ignores SIGTERM and says its pid once it does, so no signal can come too early.
  const stubborn = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log(process.pid);";
  // both ignore SIGTERM; or the leader obeys it and leaves the other behind
  for (const leader of ["process.on('SIGTERM', () => {}); ", '']) {
    const script = `${leader}require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(stubborn)}], { stdio: ['ignore', 'inherit', 'ignore'] }); setInterval(() => {}, 1000);`;
    const c = spawn(process.execPath, ['-e', script], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const grand = await new Promise((r) => c.stdout.once('data', (d) => r(+String(d).trim())));
    assert.ok(alive(c.pid) && alive(grand));
    const t0 = Date.now();
    await stopChildren([c], { graceMs: 300, killWaitMs: 2000 });
    for (let i = 0; i < 20 && alive(grand); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(alive(c.pid), false);
    assert.equal(alive(grand), false, 'the grandchild in the same group is gone too');
    assert.ok(Date.now() - t0 < 4000);
  }
  await stopChildren([], {});
});

test('leftover processes: the tree under the app, Electron’s own helpers spared', async () => {
  const table = [{ pid: 10, ppid: 1 }, { pid: 11, ppid: 10 }, { pid: 12, ppid: 11 }, { pid: 13, ppid: 10 }, { pid: 20, ppid: 1 }];
  assert.deepEqual(descendants(10, table), [11, 13, 12]);
  const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 100));
  const reaped = await reapDescendants({ keep: [helper.pid], waitMs: 1000 });
  assert.ok(reaped.some((r) => r.pid === c.pid));
  assert.ok(!reaped.some((r) => r.pid === helper.pid));
  for (let i = 0; i < 20 && alive(c.pid); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(alive(c.pid), false);
  assert.equal(alive(helper.pid), true);
  helper.kill();
});

test('window state: saved bounds come back when still on a screen, else the default size centred', () => {
  const screens = [{ x: 0, y: 0, width: 1512, height: 944 }];
  assert.deepEqual(restoreBounds({ x: 100, y: 80, width: 1000, height: 700, maximized: true }, screens), { x: 100, y: 80, width: 1000, height: 700, maximized: true, fullscreen: false });
  const off = restoreBounds({ x: 4000, y: 80, width: 1000, height: 700 }, screens);
  assert.equal(off.x, Math.round((1512 - 1280) / 2), 'a window on a screen that is gone comes back centred');
  assert.equal(restoreBounds(null, screens).width, 1280);
  assert.equal(restoreBounds({ x: 0, y: 0, width: 10, height: 10 }, screens).width, 720, 'never smaller than the minimum');
  assert.equal(visibleOn({ x: -2000, y: 0, width: 800, height: 600 }, [...screens, { x: -1920, y: 0, width: 1920, height: 1080 }]), true, 'a second screen counts');
});

test('tutor: a CLI that is not installed says so (no process started), and the page says what to do', async () => {
  const c = await claudeProvider({ executable: null }).detect();
  assert.equal(c.installed, false);
  assert.equal(c.connected, false);
  assert.match(c.reason, /not installed/);
  const x = await codexProvider({ bin: null }).detect();
  assert.equal(x.installed, false);
  assert.match(x.reason, /not installed/);
  const st = tutorStatus({ bridge: { url: 'x' }, health: { providers: { claude: c, codex: x } }, settings: { tutor: { provider: 'claude' } } });
  assert.equal(st.chip, 'Claude not installed');
  assert.match(st.reason, /Settings → AI tutor says how to install it/);
  assert.equal(unpacked('/A/Adhyayan.app/Contents/Resources/app.asar/node_modules/x/claude'), '/A/Adhyayan.app/Contents/Resources/app.asar.unpacked/node_modules/x/claude');
  assert.equal(unpacked('/repo/node_modules/x/claude'), '/repo/node_modules/x/claude');
});

test('desktop files: the window is sandboxed, the preload exposes only its few calls, the build ships no CLI binaries, runs vendor first, and opens .adhy files', () => {
  const main = readFileSync(join(REPO, 'electron', 'main.mjs'), 'utf8');
  for (const s of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'webviewTag: false', 'setWindowOpenHandler', "'will-navigate'", 'requestSingleInstanceLock', 'nativeTheme.themeSource', 'RESERVED_PORTS']) assert.ok(main.includes(s), s);
  assert.doesNotMatch(main, /enableRemoteModule|nodeIntegration: true|contextIsolation: false|sandbox: false/);
  const preload = readFileSync(join(REPO, 'electron', 'preload.cjs'), 'utf8');
  assert.deepEqual([...preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map((m) => m[1]), ['adhy:update', 'adhy:open-folder', 'adhy:info', 'adhy:python-key', 'adhy:welcomed', 'adhy:term']);
  // Two listeners, each on one fixed channel (app update state, the terminals' output), handing the page a plain copy, never the event.
  assert.deepEqual([...preload.matchAll(/ipcRenderer\.(on|removeListener)\('([^']+)'/g)].map((m) => `${m[1]} ${m[2]}`), ['on adhy:term-event', 'removeListener adhy:term-event', 'on adhy:update-state', 'removeListener adhy:update-state']);
  assert.match(preload, /const h = \(_e, s\) => cb\(plain\(s\)\);/);
  assert.doesNotMatch(preload.replace(/ipcRenderer\.(on|removeListener)\('adhy:(update-state|term-event)', h\)/g, ''), /ipcRenderer\.(on|once|send|sendSync|postMessage|removeListener)|:\s*ipcRenderer\b|require\('(?!electron')/, 'no raw ipcRenderer handed to the page, and no other module');
  for (const s of ["ipcMain.handle('adhy:update'", 'updates?.onQuit()']) assert.ok(main.includes(s), s);
  const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.dist, /^npm run vendor -- --python [a-z0-9,-]+ && electron-builder /);
  for (const s of ["app.on('open-file'", "'second-instance'", 'stageFile(']) assert.ok(main.includes(s), s);
  assert.equal(pkg.main, 'electron/main.mjs');
  for (const d of ['electron', 'electron-builder']) assert.match(pkg.devDependencies[d], /^\d+\.\d+\.\d+$/, `${d} pinned`);
  assert.match(pkg.dependencies['electron-updater'], /^\d+\.\d+\.\d+$/);
  const cfg = readFileSync(join(REPO, 'electron', 'builder.config.cjs'), 'utf8');
  for (const s of ["'!node_modules/@anthropic-ai/claude-agent-sdk-*/**'", "'!node_modules/@openai/codex-darwin-*/**'", "identity: null", "target: 'dmg'", "target: 'nsis'", "target: 'AppImage'", "ext: 'adhy'"]) assert.ok(cfg.includes(s), s);
  for (const line of ['dist/', 'packs/']) assert.ok(readFileSync(join(REPO, '.gitignore'), 'utf8').split('\n').includes(line), line);
});

test('cleanup of temp folders made here never touches the real ~/Adhyayan', () => {
  assert.ok(process.env.NODE_TEST_CONTEXT);
  rmSync(tmp('adhy-x-'), { recursive: true, force: true });
});

test('packaged write paths: change uploads and records, build and lesson state go to <home>/library/desk, never the repo; tools get ADHY_ROOT', async () => {
  const { statSync } = await import('node:fs');
  const home = tmp('adhy-desk-writes-');
  // A stand-in for `node tools/adhy.mjs …` (start's `node.execPath`): records its arguments and ADHY_ROOT, then fails,
  // so nothing is written by a real tool and no AI is called.
  const calls = join(home, 'calls.jsonl');
  const fake = join(home, 'fake-node.sh');
  writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "{\\"root\\":\\"$ADHY_ROOT\\",\\"run\\":\\"$ELECTRON_RUN_AS_NODE\\",\\"args\\":\\"$*\\"}" >> '${calls}'\nexit 3\n`);
  chmodSync(fake, 0o755);
  const repoDesk = ['build.json', 'change.json', 'lessons.json'].map((f) => join(REPO, 'desk', f));
  const before = repoDesk.map((f) => (existsSync(f) ? statSync(f).mtimeMs : null));
  const providers = { claude: { detect: async () => ({ connected: false, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  // A course got from the catalogue earlier (the app ships none).
  const lib = join(home, 'library');
  ensureRoot(lib, REPO);
  applyImport(lib, readPack(packBytes(collectCourse(CONTENT, 'python-decorators')), { validate: validator() }), { code: REPO, source: 'catalogue', revision: 1 });
  const s = await start({ home, packaged: true, ports: { avoid: new Set([5432, 8741, 8765]) }, providers, node: { execPath: fake, env: { ELECTRON_RUN_AS_NODE: '1' } }, log: () => {}, version: 'test' });
  const course = JSON.parse(readFileSync(join(lib, 'courses', 'index.json'), 'utf8')).courses[0];
  const origin = `http://127.0.0.1:${s.port}`;
  const info = JSON.parse((await get(s.port, '/tutor-bridge.json', { 'sec-fetch-site': 'same-origin' })).text);
  const bp = new URL(s.bridgeUrl).port;
  const post = (path, body) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: bp, path, method: 'POST', headers: { origin, authorization: `Bearer ${info.token}`, 'content-type': 'application/json' } }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, body: t })); });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
  try {
    assert.equal((await post('/change', { course, text: 'skip one', files: [{ name: 'notes.txt', type: 'text/plain', data: Buffer.from('my notes').toString('base64') }] })).status, 202);
    assert.equal((await post('/build', { goal: 'Basic statistics for data work' })).status, 202);
    const stub = Object.keys(JSON.parse(readFileSync(join(lib, 'courses', course, 'course.json'), 'utf8')).placements)[0];
    await post('/lessons', { course, topics: [stub] });
    for (let i = 0; i < 60 && !(existsSync(join(lib, 'desk', 'change.json')) && JSON.parse(readFileSync(join(lib, 'desk', 'change.json'), 'utf8')).state === 'failed'); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(JSON.parse(readFileSync(join(lib, 'desk', 'change.json'), 'utf8')).state, 'failed', 'the change ran (and failed) against the library');
    const up = readdirSync(join(lib, 'desk', 'uploads', course));
    assert.ok(up.some((d) => /^request-\d+\.json$/.test(d)), 'the change request is stored in the library');
    assert.ok(existsSync(join(lib, 'desk', 'build.json')));
    const runs = readFileSync(calls, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(runs.length >= 2);
    for (const r of runs) { assert.equal(r.root, lib, 'tools read and write the library'); assert.equal(r.run, '1'); assert.match(r.args, /tools\/adhy\.mjs (change|architect|generate)/); }
    assert.ok(runs.every((r) => r.args.startsWith(join(REPO, 'tools', 'adhy.mjs'))), 'the tool itself comes from the app’s code folder');
  } finally { await s.stop({ graceMs: 1000 }); }
  assert.deepEqual(repoDesk.map((f) => (existsSync(f) ? statSync(f).mtimeMs : null)), before, 'nothing in the repo’s desk/ was written');
});
