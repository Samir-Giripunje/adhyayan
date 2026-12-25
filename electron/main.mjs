// Adhyayan's desktop app (Electron main process).
//
// It runs the same two servers as `npm start`, in this process: the static server for the app and the local bridge
// (tutor, lessons, course builds and changes, progress files). Both listen on 127.0.0.1 only, on free ports (the app's
// port from last time first, so the page keeps its origin and its localStorage; never one of the ports below, which
// belong to other servers on this machine). One window loads http://127.0.0.1:<port>/, so the page, its
// localStorage, the bridge token hand-off (tutor-bridge.json, same-origin only) and the bridge's Origin and Host checks
// work exactly as in the browser.
//
// The page is sandboxed: context isolation on, no Node, no remote module, a Content-Security-Policy on every response
// (bridge/start.mjs contentPolicy), and a small preload (electron/preload.cjs: Open folder, first-run facts, app
// updates). Links that leave the app open in the default browser. Quitting stops the bridge, every process it started
// and its timers before the app exits; then a downloaded Mac update is handed to its install helper
// (electron/updater.mjs, electron/mac-update.mjs).
//
// Course files (.adhy) open with the app: the installer registers the file type (electron/builder.config.cjs); macOS
// sends `open-file` (also before the app is ready, when a double-click launches it), Windows and Linux pass the path
// on the command line (first launch, or to the running app through `second-instance`). The file is read and checked by
// the bridge's Library (bridge/packs.mjs stageFile) and the window opens its preview (#/library/open/<id>); nothing
// is installed until the learner confirms. Dropping a .adhy onto the window is handled by the page itself.
//
// Courses: the installed app ships none. It reads the course catalogue (bridge/catalog.mjs) and installs what the
// learner gets into <home>/library. `npm run desktop` uses the same content folder as `npm start` (bridge/paths.mjs:
// the ../adhyayan-courses checkout when it is there, else <home>/library); the log says which.
//
// Run it with `npm run desktop` (this working tree, writing where `npm start` writes) or build it with `npm run dist`.
// ADHY_HOME moves the learner's folder (and, when set, the app's own settings folder with it); ADHY_PACKAGED=1 runs the
// working tree as if installed (courses in <home>/library), for tests. ADHY_CATALOG points the app at another course
// catalogue (tests and local previews), ADHY_ALLOW_LOCAL_HTTP=1 lets that be plain http on 127.0.0.1.
import { app, BrowserWindow, Menu, shell, ipcMain, nativeTheme, session, dialog, screen } from 'electron';
import { appendFileSync, mkdirSync, statSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adoptLoginEnv } from '../bridge/cli-env.mjs';
import { adhyHome } from '../bridge/paths.mjs';
import { readState, writeState, restoreBounds, trackWindow } from './window-state.mjs';
import { reapDescendants } from './processes.mjs';
import { setupUpdates } from './updater.mjs';
import { setupTerminals } from './terminal.mjs';
import { consentBox } from '../bridge/consent.mjs';

export const RESERVED_PORTS = new Set([5432, 8000, 8031, 8080, 8090, 8741, 8765, 8766]);
const HERE = fileURLToPath(new URL('.', import.meta.url));
const PACKAGED = app.isPackaged || process.env.ADHY_PACKAGED === '1';
const DEV = !app.isPackaged;
const BG = { dark: '#08121a', light: '#bccdd3' };

app.setName('Adhyayan');
// A test (or a second profile) with its own ADHY_HOME also gets its own Electron settings folder, so nothing touches
// the real one: window size, the app's localStorage and the single-instance lock all live there.
if (process.env.ADHY_HOME) app.setPath('userData', join(process.env.ADHY_HOME, '.desktop'));

const logFile = () => join(app.getPath('userData'), 'logs', 'main.log');
function log(...a) {
  const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(line);
  try {
    const f = logFile();
    mkdirSync(join(f, '..'), { recursive: true });
    try { if (statSync(f).size > 1e6) renameSync(f, `${f}.1`); } catch { /* no log yet */ }
    appendFileSync(f, `${new Date().toISOString()} ${line}\n`);
  } catch { /* logging is best effort */ }
}

let win = null;
let server = null;
let tracker = null;
let lookup = null;
let appOrigin = null;
let shutdown = null;
let starting = null;
let quitNow = false;
let updates = null;
let terminals = null;

// Course files to open once the bridge is up (a double-click can launch the app with one).
const pendingFiles = [];
const courseFiles = (argv) => argv.slice(1).filter((a) => /\.adhy$/i.test(a) && !a.startsWith('-') && existsSync(a));
app.on('open-file', (e, path) => { e.preventDefault(); openCourseFile(path); });
pendingFiles.push(...courseFiles(process.argv));

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', (_e, argv) => {
    log('[desktop] opened again: showing this window');
    if (!win || win.isDestroyed()) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    for (const f of courseFiles(argv)) openCourseFile(f);
  });
  app.whenReady().then(boot).catch((e) => { log(`[desktop] could not start: ${e?.stack || e}`); dialog.showErrorBox('Adhyayan could not start', String(e?.message || e)); quitNow = true; app.exit(1); });
}

const stateFile = (name) => join(app.getPath('userData'), name);
const sameOrigin = (url) => { try { return !!appOrigin && new URL(url).origin === appOrigin; } catch { return false; } };
const openOutside = (url) => { try { const u = new URL(url); if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.href); } catch { /* not a URL */ } };

const SPLASH = (dark) => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Adhyayan</title><style>html,body{height:100%;margin:0;background:${dark ? BG.dark : BG.light};color:${dark ? '#c9cdd8' : '#4a4f5c'};font:15px -apple-system,system-ui,sans-serif;display:grid;place-items:center}</style><p>Opening Adhyayan…</p>`)}`;

function createWindow() {
  const saved = readState(stateFile('window-state.json'));
  const b = restoreBounds(saved, screen.getAllDisplays().map((d) => d.workArea));
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 720, minHeight: 520,
    show: false,
    title: 'Adhyayan',
    backgroundColor: nativeTheme.shouldUseDarkColors ? BG.dark : BG.light,
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: true,
      devTools: DEV,
    },
  });
  if (b.maximized) win.maximize();
  if (b.fullscreen) win.setFullScreen(true);
  tracker = trackWindow(win, stateFile('window-state.json'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  if (server) win.loadURL(server.url); else win.loadURL(SPLASH(nativeTheme.shouldUseDarkColors));
  return win;
}

// Reads a course file through the bridge and shows its preview in the window.
async function openCourseFile(path) {
  if (!server?.packs) { pendingFiles.push(path); return; }
  let hash;
  try {
    hash = `#/library/open/${(await server.packs.stageFile(path)).id}`;
    log(`[desktop] opened a course file: ${path}`);
  } catch (e) {
    log(`[desktop] could not open ${path}: ${e?.message || e}`);
    dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, { type: 'warning', message: 'This course file could not be opened', detail: String(e?.message || e) });
    return;
  }
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (sameOrigin(win.webContents.getURL()) && !win.webContents.isLoading()) win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`).catch(() => win.loadURL(server.url + hash));
  else win.loadURL(server.url + hash);
}

function menu() {
  const mac = process.platform === 'darwin';
  const help = { role: 'help', submenu: [
    { label: 'Open my progress folder', click: () => server && shell.openPath(server.me?.paths?.me || server.home) },
    ...(PACKAGED && server?.where?.library ? [{ label: 'Open the course library folder', click: () => shell.openPath(server.where.library) }] : []),
    { label: 'Open the log', click: () => shell.openPath(logFile()) },
  ] };
  return Menu.buildFromTemplate([
    ...(mac ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [...(DEV ? [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' }] : []), { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    help,
  ]);
}

function harden() {
  const ses = session.defaultSession;
  // The page needs no permission except writing to the clipboard (Copy path).
  const allowed = new Set(['clipboard-sanitized-write', 'screen-wake-lock']);
  ses.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  ses.on('will-download', (_e, item) => item.setSaveDialogOptions({ defaultPath: join(app.getPath('downloads'), item.getFilename()) }));
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
    contents.on('will-navigate', (e, url) => { if (!sameOrigin(url)) { e.preventDefault(); openOutside(url); } });
    contents.on('will-redirect', (e, url) => { if (!sameOrigin(url)) e.preventDefault(); });
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });
  const fromApp = (e) => sameOrigin(e.senderFrame?.url || '');
  ipcMain.handle('adhy:open-folder', async (e, what) => {
    if (!fromApp(e) || !server?.me) return false;
    const dir = what === 'backups' ? server.me.paths.backups : server.me.paths.me;
    mkdirSync(dir, { recursive: true });
    return (await shell.openPath(dir)) === '';
  });
  ipcMain.handle('adhy:info', (e) => (fromApp(e) ? { version: app.getVersion(), packaged: PACKAGED, firstRun: !readState(stateFile('desktop.json'))?.welcomed, home: server?.home || null, me: server?.me?.paths?.me || null, library: server?.where?.library || null, cli: lookup && { claude: lookup.claude, codex: lookup.codex, shell: lookup.shell } } : null));
  // The key for running Python on this computer: to this window only, never over HTTP (bridge/server.mjs /py/*).
  ipcMain.handle('adhy:python-key', (e) => (fromApp(e) ? server?.python?.key || null : null));
  // App updates (electron/updater.mjs): state | check | download | restart | open-page. Off until set up.
  ipcMain.handle('adhy:update', async (e, action) => {
    if (!fromApp(e)) return null;
    if (!['state', 'check', 'download', 'restart', 'open-page'].includes(action)) return null;
    return updates ? updates.act(action) : { status: 'off', current: app.getVersion() };
  });
  ipcMain.handle('adhy:welcomed', (e) => { if (fromApp(e)) writeState(stateFile('desktop.json'), { ...(readState(stateFile('desktop.json')) || {}), welcomed: new Date().toISOString() }); return true; });
}

async function boot() {
  nativeTheme.themeSource = 'system';
  nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? BG.dark : BG.light); });
  app.setAboutPanelOptions({ applicationName: 'Adhyayan', applicationVersion: app.getVersion(), credits: 'A local-first study platform. Your progress stays on this computer.' });
  harden();
  Menu.setApplicationMenu(menu());
  createWindow();

  // Finder and the Dock start apps with a short PATH: take the login shell's, so the tutor finds `claude` and `codex`.
  lookup = await adoptLoginEnv({ timeoutMs: 6000 });
  if (shutdown) return; // quit before start-up finished: start nothing
  log(`[desktop] ${app.getVersion()}${PACKAGED ? ' (installed)' : ' (working tree)'} · PATH from the login shell: ${lookup.shell ? `yes (${lookup.ms} ms)` : 'no, known folders only'} · claude: ${lookup.claude || 'not found'} · codex: ${lookup.codex || 'not found'}`);

  const { start } = await import('../bridge/start.mjs');
  if (shutdown) return;
  const prefs = readState(stateFile('desktop.json')) || {};
  starting = start({
    home: adhyHome(),
    packaged: PACKAGED,
    ports: { app: prefs.port || null, bridge: null, avoid: RESERVED_PORTS },
    node: { execPath: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } },
    opener: (p) => { shell.openPath(p); },
    csp: true,
    pythonKeyInPage: false,
    version: app.getVersion(),
    // What the app has shown outlives a restart, because what a page saved does (bridge/trust.mjs).
    exposure: { remembered: prefs.foreignCourse || null, remember: (x) => writeState(stateFile('desktop.json'), { ...(readState(stateFile('desktop.json')) || {}), foreignCourse: x }) },
    // The one question before anything runs on this computer (bridge/consent.mjs): a dialog of the system.
    ask: async (why) => {
      if (!win || win.isDestroyed()) return null;
      const r = await dialog.showMessageBox(win, consentBox(why));
      return { yes: r.response === 1, remember: r.checkboxChecked === true };
    },
    log: (m) => log(m),
  });
  server = await starting;
  if (shutdown) return; // stopAll waits for this start, then stops it
  appOrigin = new URL(server.url).origin;
  terminals = setupTerminals({ app, ipcMain, getWindow: () => win, sameOrigin, server, home: server.where.home, code: server.where.code, log });
  if (prefs.port !== server.port) writeState(stateFile('desktop.json'), { ...(readState(stateFile('desktop.json')) || {}), port: server.port });
  log(`[desktop] app ${server.url} · bridge ${server.bridgeUrl} · progress in ${server.me?.paths?.me} · courses in ${server.where.content} (${server.where.source})`);
  Menu.setApplicationMenu(menu());
  if (win && !win.isDestroyed()) win.loadURL(server.url);
  for (const f of pendingFiles.splice(0)) openCourseFile(f);
  setupUpdates({ app, shell, log, getWindow: () => win }).then((u) => { updates = u; log(`[desktop] updates: ${u.enabled ? `on (${u.mode})` : `off (${u.reason})`}`); }, (e) => log(`[desktop] updates: off (${e?.message || e})`));
}

// Quitting, in this order: the window closes first, while the bridge still runs, so the page's last changes reach the
// progress files (it sends them as it unloads); then the bridge stops (workers get a few seconds to finish the job in
// hand) and anything still left under this process is stopped; then a Mac update that is ready is handed to its install
// helper (started last, so the clean-up above never stops it); then the app exits. Runs once; a second Quit while it
// runs waits for the same one.
function closeWindows(ms = 3000) {
  const open = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
  return Promise.all(open.map((w) => new Promise((resolve) => {
    const t = setTimeout(() => { if (!w.isDestroyed()) w.destroy(); resolve(); }, ms);
    w.once('closed', () => { clearTimeout(t); resolve(); });
    tracker?.save();
    w.close();
  })));
}

async function stopAll() {
  const t0 = Date.now();
  await closeWindows();
  await starting?.then((s) => { server = s; }, () => {});
  try { await terminals?.closeAll(); } catch (e) { log(`[desktop] closing the terminals: ${e?.message || e}`); }
  try { await server?.stop({ graceMs: 5000 }); } catch (e) { log(`[desktop] stopping the bridge: ${e?.message || e}`); }
  const keep = app.getAppMetrics().map((m) => m.pid);
  const reaped = await reapDescendants({ keep });
  log(`[desktop] stopped in ${Date.now() - t0} ms${reaped.length ? `; also stopped ${reaped.length} leftover process(es): ${reaped.map((r) => `${r.name} (${r.pid})`).join(', ')}` : ''}`);
}

app.on('before-quit', (e) => {
  if (quitNow) return;
  e.preventDefault();
  shutdown ||= stopAll().catch((err) => log(`[desktop] ${err?.stack || err}`)).finally(() => {
    try { updates?.onQuit(); } catch (err) { log(`[update] could not start the install: ${err?.message || err}`); }
    quitNow = true;
    app.quit();
  });
});
app.on('will-quit', () => log('[desktop] will-quit'));
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (app.isReady() && (!win || win.isDestroyed())) createWindow(); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.quit());
