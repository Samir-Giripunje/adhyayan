// The desktop app, launched for real with Playwright's Electron driver: the main process (electron/main.mjs) in
// packaged mode (ADHY_PACKAGED=1: an empty library in the temp home, the app ships no courses) over a temp ADHY_HOME,
// so nothing touches ~/Adhyayan or the real app settings, and a course catalogue built by `adhy publish` on a local
// server (ADHY_CATALOG, ADHY_ALLOW_LOCAL_HTTP). One launch covers: the window loads the app, sandboxed, under the CSP
// (Ajv and Pyodide still work, nothing is blocked); the first-run welcome leads to Explore courses; Get → Start; an
// update published without a course.json bump, then Update; a progress file restored in Settings lands in the temp
// home; the bridge's /health answers (detection only: no prompt is ever sent); links that leave the app open in the
// default browser (stubbed here), never in the window; opening a .adhy course file with the app shows its preview and
// installs it; a second launch focuses the first; quitting leaves no process behind.
//
// ADHY_APP=dist/mac-arm64/Adhyayan.app runs the same checks against a built app (npm run dist), installed-style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browserEnv } from '../tmp-browser.js';
import { _electron as electron } from 'playwright';
import electronPath from 'electron';
import { walkedProgress } from '../smoke/state.js';
import { descendants, processTable } from '../../electron/processes.mjs';
import { collectCourse, packBytes } from '../../bridge/pack.mjs';
import { CONTENT } from '../content.mjs';
import { tmp } from '../tmp.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BUILT = process.env.ADHY_APP ? resolve(ROOT, process.env.ADHY_APP) : null;
const EXE = BUILT ? join(BUILT, 'Contents', 'MacOS', 'Adhyayan') : electronPath;
const ARGS = BUILT ? [] : [ROOT];
const SHOTS = process.env.ADHY_SHOTS || tmp('adhy-desktop-shots-');
const WAIT = 60000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };

// A course repository checkout (copies of fixture courses), a site built from it with the app's own publish tool, and a
// local server for it whose files can be swapped for a newer build.
function checkout(ids) {
  const root = tmp('adhy-desktop-courses-');
  const ix = rj(join(CONTENT, 'courses', 'index.json'));
  wj(join(root, 'courses', 'index.json'), { courses: ids, sections: Object.fromEntries(ids.filter((id) => ix.sections?.[id]).map((id) => [id, ix.sections[id]])), practice: ids.filter((id) => ix.practice?.includes(id)), migrated: ids.filter((id) => ix.migrated?.includes(id)), forecast: ids.filter((id) => ix.forecast?.includes(id)), findings: {}, probe_pools: Object.fromEntries(ids.filter((id) => ix.probe_pools?.[id]).map((id) => [id, ix.probe_pools[id]])) });
  for (const id of ids) {
    cpSync(join(CONTENT, 'courses', id), join(root, 'courses', id), { recursive: true });
    for (const t of Object.keys(rj(join(CONTENT, 'courses', id, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  }
  wj(join(root, 'published.json'), { title: 'Adhyayan courses', courses: ids, lists: [] });
  return root;
}
const publish = (root, previous = null) => {
  const out = join(tmp('adhy-desktop-site-'), 'site');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'publish.mjs'), '--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z', ...(previous ? ['--previous', join(previous, 'catalog.json')] : [])], { stdio: 'pipe' });
  return out;
};
async function catalogServer(site) {
  let dir = site;
  const server = createServer((req, res) => {
    const f = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''));
    if (!f.startsWith(dir) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/catalog.json`, swap: (d) => { dir = d; }, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

const until = async (f, what, ms = WAIT) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); } };

test('desktop app: loads sandboxed with no courses, Explore → Get → Start, an update and Update, saves progress to ADHY_HOME, answers /health, keeps links out, opens a course file, one instance, quits clean', { timeout: 240000 }, async (t) => {
  const home = tmp('adhy-desktop-home-');
  const repo = checkout(['python-decorators', 'embeddings-semantic-search']);
  const site1 = publish(repo);
  const cat = await catalogServer(site1);
  t.after(() => cat.close());
  const env = browserEnv({ ...process.env, ADHY_HOME: home, ADHY_CATALOG: cat.url, ADHY_ALLOW_LOCAL_HTTP: '1', ...(BUILT ? {} : { ADHY_PACKAGED: '1' }) });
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
    await page.locator('.topbar .brand').waitFor({ state: 'attached' });
    const welcome = page.getByTestId('desktop-welcome');
    await welcome.waitFor();
    assert.equal(await page.getByTestId('welcome-folder').textContent(), join(home, 'me'));
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `welcome${BUILT ? '-built' : ''}.png`) });

    // Sandboxed: no Node in the page, only the preload's few calls.
    const scope = await page.evaluate(() => ({ require: typeof require, process: typeof process, keys: Object.keys(window.adhyDesktop || {}).sort() }));
    assert.deepEqual(scope, { require: 'undefined', process: 'undefined', keys: ['desktop', 'info', 'openFolder', 'platform', 'pythonKey', 'terminal', 'update', 'welcomed'] });
    const prefs = await app.evaluate(({ BrowserWindow }) => { const p = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(); return { contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration, sandbox: p.sandbox, webviewTag: p.webviewTag }; });
    assert.deepEqual(prefs, { contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false });

    // Under the CSP, Ajv still compiles and Pyodide still runs (both evaluate code; the CSP allows that, no CDN).
    assert.equal(await page.evaluate(() => { const A = window.ajv2020.default || window.ajv2020; return new A().compile({ type: 'number' })(7); }), true);
    const py = await page.evaluate(() => new Promise((done) => {
      const w = new Worker('app/py-worker.js');
      w.onmessage = (e) => { if (e.data.type === 'ready') w.postMessage({ id: 1, code: 'import sqlite3\nprint(sqlite3.connect(":memory:").execute("select 6 * 7").fetchone()[0])', tests: [] }); else { done(e.data.result || e.data); w.terminate(); } };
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

    // No courses yet: the welcome leads to Explore courses. Get → progress → Start.
    assert.deepEqual(rj(join(home, 'library', 'courses', 'index.json')).courses, [], 'the app ships no courses');
    assert.doesNotMatch(await welcome.innerText(), /import/i);
    await page.getByTestId('welcome-explore').click();
    await welcome.waitFor({ state: 'detached' });
    await page.waitForURL(/#\/explore$/);
    assert.ok(JSON.parse(readFileSync(join(home, '.desktop', 'desktop.json'), 'utf8')).welcomed, 'the welcome shows once');
    const pd = page.locator('[data-testid="cat-card"][data-course="python-decorators"]');
    await pd.getByTestId('cat-get').click();
    await pd.getByTestId('cat-start').waitFor();
    assert.equal(rj(join(home, 'library', '.courses.json')).courses['python-decorators'].revision, 1);
    await page.screenshot({ path: join(SHOTS, `explore${BUILT ? '-built' : ''}.png`) });
    await pd.getByTestId('cat-start').click();
    await page.getByTestId('preview').waitFor();
    // The author improves a lesson without bumping course.json; the catalogue publishes revision 2; Update.
    const placed = Object.keys(rj(join(repo, 'courses', 'python-decorators', 'course.json')).placements);
    const lesson = placed.find((x) => rj(join(repo, 'atlas', 'topics', x, 'topic.json')).status !== 'stub');
    const tp = join(repo, 'atlas', 'topics', lesson, 'topic.json');
    wj(tp, { ...rj(tp), title: `${rj(tp).title}, revised` });
    cat.swap(publish(repo, site1));
    await page.evaluate(() => { location.hash = '#/library'; });
    await page.getByTestId('check-updates').click();
    const row = page.locator('[data-testid="installed-course"][data-course="python-decorators"]');
    await row.getByTestId('update-course').click();
    await page.getByTestId('progress-kept').waitFor();
    await page.getByTestId('confirm-update').click();
    await page.getByTestId('library-note').filter({ hasText: 'is up to date' }).waitFor();
    assert.equal(rj(join(home, 'library', '.courses.json')).courses['python-decorators'].revision, 2);
    assert.match(rj(join(home, 'library', 'atlas', 'topics', lesson, 'topic.json')).title, /, revised$/);
    await page.screenshot({ path: join(SHOTS, `updated${BUILT ? '-built' : ''}.png`) });

    // Settings → Back up my progress → Restore from a file: the browser's "Save a copy" lands in the temp home's files.
    const { progress } = walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
    await page.evaluate(() => { location.hash = '#/you/settings'; });
    await page.getByTestId('restore-file').setInputFiles({ name: 'adhyayan-progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(progress)) });
    await until(() => existsSync(join(home, 'me', 'progress.json')) && existsSync(join(home, 'me', 'events')) && readdirSync(join(home, 'me', 'events')).length > 0, 'progress files in ADHY_HOME');
    await until(() => readdirSync(join(home, 'me', 'events')).flatMap((f) => readFileSync(join(home, 'me', 'events', f), 'utf8').trim().split('\n')).length >= progress.events.length, 'every restored event saved');
    await page.screenshot({ path: join(SHOTS, `home${BUILT ? '-built' : ''}.png`) });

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
    // window, and Install puts it into the temp home's library.
    const src = checkout(['embeddings-semantic-search']);
    const packFile = join(src, 'embeddings-semantic-search-v1.adhy');
    writeFileSync(packFile, packBytes(collectCourse(src, 'embeddings-semantic-search')));
    await app.evaluate(({ app: a }, f) => { a.emit('open-file', { preventDefault() {} }, f); }, packFile);
    await page.waitForURL(/#\/library\/open\/imp-[a-f0-9]{16}$/);
    const preview = page.getByTestId('course-preview');
    await preview.waitFor();
    assert.equal(await preview.getAttribute('data-action'), 'install');
    await page.screenshot({ path: join(SHOTS, `open-file${BUILT ? '-built' : ''}.png`) });
    await page.getByTestId('confirm-install').click();
    await page.getByTestId('library-note').filter({ hasText: 'is installed' }).waitFor();
    assert.ok(existsSync(join(home, 'library', 'courses', 'embeddings-semantic-search', 'course.json')), 'installed in the library');
    // Through the app's own bridge: there is no export any more; remove, then Get from the catalogue again.
    const round = await page.evaluate(async () => {
      const b = await (await fetch('tutor-bridge.json', { cache: 'no-store' })).json();
      const auth = { authorization: `Bearer ${b.token}` };
      const post = (p, body) => fetch(`${b.url}${p}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const ex = await fetch(`${b.url}/library/export?course=embeddings-semantic-search`, { headers: auth });
      const rm = await post('/library/remove', { course: 'embeddings-semantic-search' });
      const gone = !(await (await fetch(`${b.url}/library`, { headers: auth })).json()).courses.some((c) => c.id === 'embeddings-semantic-search');
      const st = await (await post('/library/get', { course: 'embeddings-semantic-search', url: '' })).json();
      const ap = await post('/library/apply', { id: st.id });
      return { export: ex.status, remove: rm.status, gone, action: st.preview?.action, apply: ap.status };
    });
    assert.deepEqual(round, { export: 404, remove: 200, gone: true, action: 'install', apply: 200 });
    assert.equal(rj(join(home, 'library', '.courses.json')).courses['embeddings-semantic-search'].source, 'catalogue');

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
    assert.ok(log.includes(`[content] courses in ${join(home, 'library')} (downloaded courses)`), 'the log says where courses are');
    assert.match(log, /claude: (\/|not found)/);
    t.diagnostic(log.split('\n').find((l) => l.includes('PATH from the login shell'))?.replace(/^\S+ /, '') || '');
    t.diagnostic(`screenshots in ${SHOTS}`);
  } finally {
    clearInterval(watch);
    if (!quit) await app.close().catch(() => {});
  }
});

test('desktop app: a Quit during start-up (while the login shell is still asked for its PATH) starts nothing and leaves nothing', { timeout: 120000 }, async () => {
  const home = tmp('adhy-desktop-early-');
  const env = browserEnv({ ...process.env, ADHY_HOME: home, ...(BUILT ? {} : { ADHY_PACKAGED: '1' }) });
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
  writeFileSync(join(tmp('adhy-x-'), 'ok'), '1');
});
