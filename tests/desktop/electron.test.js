// The desktop app, launched for real with Playwright's Electron driver: the main process (electron/main.mjs) in
// packaged mode (ADHY_PACKAGED=1, course content copied into the temp home's library/) over a temp ADHY_HOME, so
// nothing touches ~/Adhyayan or the real app settings. One launch covers: the window loads the app, sandboxed, under
// the CSP (Ajv and Pyodide still work, nothing is blocked); the first-run welcome; importing the browser version's copy
// writes progress files into the temp home; the bridge's /health answers (detection only: no prompt is ever sent);
// links that leave the app open in the default browser (stubbed here), never in the window; opening a .adhy course file
// with the app shows its preview and installs it; export, remove and import through the app's bridge; a second launch
// focuses the first; quitting leaves no process behind.
//
// ADHY_APP=dist/mac-arm64/Adhyayan.app runs the same checks against a built app (npm run dist), installed-style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import electronPath from 'electron';
import { walkedProgress } from '../smoke/state.js';
import { descendants, processTable } from '../../electron/processes.mjs';
import { collectCourse, packBytes } from '../../bridge/pack.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BUILT = process.env.ADHY_APP ? resolve(ROOT, process.env.ADHY_APP) : null;
const EXE = BUILT ? join(BUILT, 'Contents', 'MacOS', 'Adhyayan') : electronPath;
const ARGS = BUILT ? [] : [ROOT];
const SHOTS = process.env.ADHY_SHOTS || join(tmpdir(), 'adhy-desktop-shots');
const WAIT = 60000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, what, ms = WAIT) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); } };

test('desktop app: loads sandboxed, saves progress to ADHY_HOME, answers /health, keeps links out, opens a course file, exports and imports, one instance, quits clean', { timeout: 240000 }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'adhy-desktop-home-'));
  const env = { ...process.env, ADHY_HOME: home, ...(BUILT ? {} : { ADHY_PACKAGED: '1' }) };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: EXE, args: ARGS, env, timeout: WAIT });
  const mainPid = app.process().pid;
  const seen = new Set();
  const watch = setInterval(() => { for (const p of descendants(mainPid)) seen.add(p); }, 250);
  let quit = false;
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(WAIT);
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    // The page asks for a few optional files (a course's run report, the generation queue) that a fresh library does not
    // have: those 404s are expected. A missing code or library file is not.
    const missing = [];
    page.on('response', (r) => { if (r.status() === 404) missing.push(new URL(r.url()).pathname); });
    page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text()) || (m.type() === 'error' && !/status of 404/.test(m.text()))) problems.push(`console ${m.type()}: ${m.text()}`); });
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//);
    const origin = new URL(page.url()).origin;
    const port = +new URL(origin).port;
    assert.ok(![5432, 8000, 8031, 8080, 8090, 8741, 8765].includes(port), `port ${port} is not a reserved one`);

    // The window loads the app; the first-run welcome says where the progress is and how the tutor is doing.
    await page.locator('.topbar .brand').waitFor();
    const welcome = page.getByTestId('desktop-welcome');
    await welcome.waitFor();
    assert.equal(await page.getByTestId('welcome-folder').textContent(), join(home, 'me'));
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `welcome${BUILT ? '-built' : ''}.png`) });

    // Sandboxed: no Node in the page, only the preload's few calls.
    const scope = await page.evaluate(() => ({ require: typeof require, process: typeof process, keys: Object.keys(window.adhyDesktop || {}).sort() }));
    assert.deepEqual(scope, { require: 'undefined', process: 'undefined', keys: ['desktop', 'info', 'openFolder', 'platform', 'welcomed'] });
    const prefs = await app.evaluate(({ BrowserWindow }) => { const p = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(); return { contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration, sandbox: p.sandbox, webviewTag: p.webviewTag }; });
    assert.deepEqual(prefs, { contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false });

    // Under the CSP, Ajv still compiles and Pyodide still runs (both evaluate code; the CSP allows that, no CDN).
    assert.equal(await page.evaluate(() => { const A = window.ajv2020.default || window.ajv2020; return new A().compile({ type: 'number' })(7); }), true);
    const py = await page.evaluate(() => new Promise((done) => {
      const w = new Worker('app/py-worker.js');
      w.onmessage = (e) => { if (e.data.type === 'ready') w.postMessage({ id: 1, code: 'print(6 * 7)', tests: [] }); else { done(e.data.result || e.data); w.terminate(); } };
    }));
    assert.equal(py.stdout, '42\n', JSON.stringify(py));

    // The bridge answers /health with the token the page reads from its own origin.
    const health = await page.evaluate(async () => {
      const b = await (await fetch('tutor-bridge.json', { cache: 'no-store' })).json();
      const r = await fetch(`${b.url}/health`, { headers: { authorization: `Bearer ${b.token}` } });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(health.status, 200);
    assert.deepEqual(Object.keys(health.body.providers).sort(), ['claude', 'codex']);
    for (const [id, p] of Object.entries(health.body.providers)) t.diagnostic(`${id}: ${p.connected ? 'connected' : p.installed === false ? 'not installed' : 'not connected'}${p.version ? ` ${p.version}` : ''}${p.bin ? ` (${p.bin})` : ''}`);

    // "Import progress from the browser version": the browser's "Save a copy" file lands in the temp home's files.
    const { progress } = walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
    await page.getByTestId('import-browser-file').setInputFiles({ name: 'adhyayan-progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(progress)) });
    await until(() => existsSync(join(home, 'me', 'progress.json')) && existsSync(join(home, 'me', 'events')) && readdirSync(join(home, 'me', 'events')).length > 0, 'progress files in ADHY_HOME');
    const lines = readdirSync(join(home, 'me', 'events')).flatMap((f) => readFileSync(join(home, 'me', 'events', f), 'utf8').trim().split('\n'));
    await until(() => readdirSync(join(home, 'me', 'events')).flatMap((f) => readFileSync(join(home, 'me', 'events', f), 'utf8').trim().split('\n')).length >= progress.events.length, 'every imported event saved');
    assert.ok(lines.length > 0);
    assert.ok(existsSync(join(home, 'library', 'courses', 'index.json')), 'course content copied into the temp home');
    await page.getByTestId('welcome-start').click();
    await welcome.waitFor({ state: 'detached' });
    await page.screenshot({ path: join(SHOTS, `home${BUILT ? '-built' : ''}.png`) });
    assert.ok(JSON.parse(readFileSync(join(home, '.desktop', 'desktop.json'), 'utf8')).welcomed, 'the welcome shows once');

    // Links that leave the app open in the default browser (stubbed), and the window stays on the app.
    await app.evaluate(({ shell }) => { globalThis.__opened = []; shell.openExternal = async (u) => { globalThis.__opened.push(u); }; });
    await page.evaluate(() => { const a = document.createElement('a'); a.href = 'https://example.com/source'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'x'; document.body.append(a); a.click(); a.remove(); });
    await page.evaluate(() => { location.href = 'https://example.org/away'; });
    await page.evaluate(() => window.open('https://example.net/popup'));
    const opened = await until(async () => { const o = await app.evaluate(() => globalThis.__opened); return o.length >= 3 && o; }, 'links handed to the browser', 10000);
    assert.deepEqual([...opened].sort(), ['https://example.com/source', 'https://example.net/popup', 'https://example.org/away']);
    assert.equal(new URL(page.url()).origin, origin, 'the window never left the app');
    assert.equal(app.windows().length, 1, 'no second window opened');

    // Opening a course file with the app (macOS sends open-file; a double-click or `open -a`): its preview shows in the
    // window, and Update installs it into the temp home's library.
    const src = mkdtempSync(join(tmpdir(), 'adhy-desktop-src-'));
    cpSync(join(ROOT, 'framework'), join(src, 'framework'), { recursive: true });
    cpSync(join(ROOT, 'courses', 'python-decorators'), join(src, 'courses', 'python-decorators'), { recursive: true });
    const pdCourse = JSON.parse(readFileSync(join(src, 'courses', 'python-decorators', 'course.json'), 'utf8'));
    for (const t of Object.keys(pdCourse.placements)) cpSync(join(ROOT, 'atlas', 'topics', t), join(src, 'atlas', 'topics', t), { recursive: true });
    writeFileSync(join(src, 'courses', 'python-decorators', 'course.json'), JSON.stringify({ ...pdCourse, version: 2, committed_route: { ...pdCourse.committed_route, version: 2 } }, null, 2));
    writeFileSync(join(src, 'courses', 'index.json'), JSON.stringify({ courses: ['python-decorators'] }));
    const packFile = join(src, 'python-decorators-v2.adhy');
    writeFileSync(packFile, packBytes(collectCourse(src, 'python-decorators')));
    await app.evaluate(({ app: a }, f) => { a.emit('open-file', { preventDefault() {} }, f); }, packFile);
    await page.waitForURL(/#\/library\/open\/imp-[a-f0-9]{16}$/);
    const preview = page.getByTestId('import-preview');
    await preview.waitFor();
    assert.equal(await preview.getAttribute('data-action'), 'update', 'version 1 came with the app; this is version 2');
    await page.screenshot({ path: join(SHOTS, `open-file${BUILT ? '-built' : ''}.png`) });
    await page.getByTestId('confirm-import').click();
    await page.getByTestId('library-note').filter({ hasText: 'is updated to version 2' }).waitFor();
    assert.equal(JSON.parse(readFileSync(join(home, 'library', 'courses', 'python-decorators', 'course.json'), 'utf8')).version, 2);
    // Export, remove, import again, through the app's own bridge (export runs `adhy pack export` with the app's Node).
    const round = await page.evaluate(async () => {
      const b = await (await fetch('tutor-bridge.json', { cache: 'no-store' })).json();
      const auth = { authorization: `Bearer ${b.token}` };
      const ex = await fetch(`${b.url}/library/export?course=embeddings-semantic-search`, { headers: auth });
      const bytes = await ex.arrayBuffer();
      const rm = await fetch(`${b.url}/library/remove`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ course: 'embeddings-semantic-search' }) });
      const gone = (await (await fetch(`${b.url}/library`, { headers: auth })).json()).courses.some((c) => c.id === 'embeddings-semantic-search');
      const st = await (await fetch(`${b.url}/library/import`, { method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: bytes })).json();
      const ap = await fetch(`${b.url}/library/apply`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ id: st.id }) });
      return { export: ex.status, name: ex.headers.get('content-disposition'), size: bytes.byteLength, remove: rm.status, gone, action: st.preview?.action, apply: ap.status };
    });
    assert.deepEqual({ ...round, size: round.size > 10000 }, { export: 200, name: 'attachment; filename="embeddings-semantic-search-v1.adhy"', size: true, remove: 200, gone: false, action: 'install', apply: 200 });
    assert.ok(existsSync(join(home, 'library', 'courses', 'embeddings-semantic-search', 'course.json')), 'back in the library');
    t.diagnostic(`export → remove → import in the app: ${round.size} bytes`);

    // A second launch with the same settings folder hands over to this one and exits.
    const second = spawn(EXE, ARGS, { env, stdio: 'ignore' });
    const code = await new Promise((r) => second.once('exit', r));
    assert.equal(code, 0);
    assert.equal(app.windows().length, 1);

    assert.deepEqual(problems, [], 'no page errors and nothing blocked by the CSP');
    t.diagnostic(`optional files not there: ${[...new Set(missing)].join(', ') || 'none'}`);
    assert.deepEqual(missing.filter((p) => /^\/(app|index\.html|topic-schema|schemas)\b|\.js$|\.css$|\.wasm$/.test(p)), [], 'no code file is missing');

    // Quit while the bridge is busy detecting the CLIs (child processes in flight): nothing may outlive the app.
    await page.evaluate(async () => { const b = await (await fetch('tutor-bridge.json', { cache: 'no-store' })).json(); fetch(`${b.url}/health?refresh=1`, { headers: { authorization: `Bearer ${b.token}` } }).catch(() => {}); });
    await new Promise((r) => setTimeout(r, 400));
    for (const p of descendants(mainPid)) seen.add(p);
    const exited = new Promise((r) => app.process().once('exit', r));
    await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 10); }).catch(() => {});
    await exited;
    quit = true;
    clearInterval(watch);
    await until(() => [...seen].every((p) => !alive(p)), `every process the app started exits (${[...seen].join(', ')})`, 8000);
    assert.equal(processTable().filter((r) => r.ppid === mainPid).length, 0, 'nothing reparented away from the app is left either');
    assert.equal(alive(mainPid), false);
    const log = readFileSync(join(home, '.desktop', 'logs', 'main.log'), 'utf8');
    assert.match(log, /stopped in \d+ ms/);
    assert.match(log, /claude: (\/|not found)/);
    t.diagnostic(log.split('\n').find((l) => l.includes('PATH from the login shell'))?.replace(/^\S+ /, '') || '');
    t.diagnostic(`screenshots in ${SHOTS}`);
  } finally {
    clearInterval(watch);
    if (!quit) await app.close().catch(() => {});
  }
});

test('desktop app: a Quit during start-up (while the login shell is still asked for its PATH) starts nothing and leaves nothing', { timeout: 120000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), 'adhy-desktop-early-'));
  const env = { ...process.env, ADHY_HOME: home, ...(BUILT ? {} : { ADHY_PACKAGED: '1' }) };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: EXE, args: ARGS, env, timeout: WAIT });
  const mainPid = app.process().pid;
  const seen = new Set(descendants(mainPid));
  const exited = new Promise((r) => app.process().once('exit', r));
  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 10); }).catch(() => {});
  await exited;
  await until(() => [...seen].every((p) => !alive(p)), 'every process it started exits', 8000);
  const log = readFileSync(join(home, '.desktop', 'logs', 'main.log'), 'utf8');
  const lines = log.trim().split('\n');
  const quitAt = lines.findIndex((l) => l.includes('will-quit'));
  assert.ok(quitAt >= 0, log);
  assert.ok(!lines.slice(quitAt).some((l) => /\[desktop\] app http|\[library\]/.test(l)), `nothing started after the quit:\n${log}`);
});

test('npm start is unchanged: still a plain node server, and the desktop scripts sit beside it', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.start, 'node bridge/start.mjs');
  assert.equal(pkg.scripts.desktop, 'electron .');
  writeFileSync(join(mkdtempSync(join(tmpdir(), 'adhy-x-')), 'ok'), '1');
});
