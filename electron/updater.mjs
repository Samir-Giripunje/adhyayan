// App updates from GitHub Releases, off unless a release feed is configured.
//
// A feed is configured when the build had a `publish` entry (electron/builder.config.cjs: GitHub Releases of
// Samir-Giripunje/adhyayan by default, ADHY_RELEASE_REPO to change it), and electron-builder wrote
// resources/app-update.yml into the app. Without that file, or in development, nothing is loaded, nothing is checked
// and nothing can fail: the state is `off` and the page shows nothing.
//
// One state object, sent to the window on every change ('adhy:update-state') and read with the 'adhy:update' call:
//   { status: 'off'|'idle'|'checking'|'available'|'downloading'|'ready'|'error', current, version?, percent?,
//     message?, manual?, notice? }
// `manual: true` means this copy cannot update itself (see electron/mac-update.mjs selfUpdateBlock): the page offers the
// release page instead. `notice: true` marks an error the learner should see (it followed their own action, or a swap
// that failed); an error from a background check only shows in Settings. The page's actions: state, check, download,
// restart, open-page (electron/preload.cjs window.adhyDesktop.update).
//
// Checks: at start-up, then every 6 hours, and on `check`. electron-updater's checkForUpdates() learns the version and
// the file list on every platform (autoDownload off). Then:
// - Windows and Linux: electron-updater downloads (percent from its progress events) and installs on quit
//   (autoInstallOnAppQuit); `restart` is quitAndInstall().
// - Mac: the builds are not code-signed, and electron-updater's Mac installer (Squirrel.Mac) only installs into a signed
//   app, so the Mac app updates itself with electron/mac-update.mjs: it downloads the zip for this Mac, checks its size
//   and sha512 against latest-mac.yml (integrity rests on https and that sha512; there is no signature), unpacks and
//   checks the new app, and swaps it in when the app quits; `restart` quits and opens the new version. Still unsigned:
//   the first launch of a downloaded copy needs right-click → Open, an update installed this way does not.
//
// ADHY_UPDATE_FEED=http://127.0.0.1:<port>/ (Mac, tests only): latest-mac.yml and the zip come from that local server
// instead of GitHub. Only 127.0.0.1 or localhost is accepted.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as mac from './mac-update.mjs';

export const CHECK_EVERY_MS = 6 * 3600e3;
const CHECK_FAILED = 'Couldn’t check for updates. Check your internet connection and try again.';
const DOWNLOAD_FAILED = 'The download didn’t finish. Check your internet connection and try again.';
const swapFailed = (current) => `The update couldn’t be installed, so you still have version ${current}. Get the new version from the download page.`;

export function feedFile({ resourcesPath = process.resourcesPath } = {}) {
  const f = resourcesPath ? join(resourcesPath, 'app-update.yml') : null;
  return f && existsSync(f) ? f : null;
}

// owner and repo of the feed in app-update.yml (provider: github).
export function feedRepo(file) {
  try {
    const y = readFileSync(file, 'utf8');
    const owner = /^owner:\s*(\S+)/m.exec(y)?.[1], repo = /^repo:\s*(\S+)/m.exec(y)?.[1];
    return owner && repo ? { owner, repo } : null;
  } catch { return null; }
}

// The release page for the feed in app-update.yml.
export function releasesPage(file) {
  const r = feedRepo(file);
  return r ? `https://github.com/${r.owner}/${r.repo}/releases/latest` : null;
}

// The state machine, with everything that touches the world passed in (tests/core/app-update.test.js):
// check() → { version, files } or null; prepare(info, onProgress(fraction)) (Mac) or native.download(onProgress) and
// native.install() (Windows, Linux); restartMac() quits so that onQuit installs and relaunches; manual: this copy
// cannot update itself.
export function createUpdater({ current, platform = process.platform, check, prepare = null, native = null, manual = false, initial = null, onChange = () => {}, log = () => {} }) {
  let state = initial ? { ...initial, current } : { status: 'idle', current };
  let info = null;
  let staged = null;
  let busy = null; // the check or download in progress
  const isMac = platform === 'darwin';
  const set = (next) => { state = { ...next, current }; onChange({ ...state }); return state; };

  async function runCheck({ user = false } = {}) {
    if (busy || state.status === 'ready' || state.status === 'downloading') return state;
    const before = state;
    set({ status: 'checking', ...(user ? { notice: true } : {}) });
    busy = (async () => {
      try {
        const i = await check();
        if (!i || mac.compareVersions(i.version, current) <= 0) { info = null; return set({ status: 'idle' }); }
        info = i;
        log(`[update] ${i.version} is available${manual ? ' (this copy cannot update itself: the page offers the download page)' : ''}`);
        return set({ status: 'available', version: i.version, ...(manual ? { manual: true } : {}) });
      } catch (e) {
        log(`[update] check failed: ${e?.detail || e?.message || e}`);
        // A background check that fails while an update is already known keeps showing it.
        if (!user && before.status === 'available') return set(before);
        return set({ status: 'error', message: CHECK_FAILED, ...(user ? { notice: true } : {}) });
      } finally { busy = null; }
    })();
    return busy;
  }

  async function runDownload() {
    if (busy || state.status !== 'available' || state.manual || !info) return state;
    const version = info.version;
    let last = -1;
    const progress = (frac) => { const p = Math.max(0, Math.min(100, Math.floor(frac * 100))); if (p !== last) { last = p; set({ status: 'downloading', version, percent: p, notice: true }); } };
    progress(0);
    busy = (async () => {
      try {
        if (isMac) staged = await prepare(info, (n, total) => progress(total ? n / total : 0));
        else await native.download((frac) => progress(frac));
        return set({ status: 'ready', version, notice: true });
      } catch (e) {
        log(`[update] download failed: ${e?.code ? `${e.code}: ` : ''}${e?.detail || e?.message || e}`);
        return set({ status: 'error', version, message: isMac ? mac.plainError(e) : DOWNLOAD_FAILED, notice: true });
      } finally { busy = null; }
    })();
    return busy;
  }

  return {
    get state() { return { ...state }; },
    get staged() { return staged; },
    check: runCheck,
    download: runDownload,
    // True when the restart was handed on (Mac: the caller quits; elsewhere quitAndInstall).
    restart() {
      if (state.status !== 'ready') return false;
      if (!isMac) native.install();
      return true;
    },
  };
}

// Wires the updater into the app. Resolves { enabled, reason?, act(action), onQuit() }.
export async function setupUpdates({ app, shell, log = () => {}, getWindow = () => null, platform = process.platform, arch = process.arch, env = process.env, execPath = process.execPath, pid = process.pid, resourcesPath = process.resourcesPath, fetchImpl = globalThis.fetch } = {}) {
  const current = app.getVersion();
  const off = (reason) => ({ enabled: false, reason, act: async () => ({ status: 'off', current }), onQuit: () => {} });
  if (!app.isPackaged) return off('development build');
  const feed = feedFile({ resourcesPath });
  if (!feed) return off('no release feed configured');
  const releasesUrl = releasesPage(feed);
  const repo = feedRepo(feed);
  const isMac = platform === 'darwin';
  const send = (s) => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('adhy:update-state', s); };
  const dir = join(app.getPath('userData'), 'updates');

  const testFeed = isMac ? mac.localFeed(env.ADHY_UPDATE_FEED) : null;
  if (env.ADHY_UPDATE_FEED && !testFeed) log(`[update] ADHY_UPDATE_FEED ignored: only http://127.0.0.1 or localhost on a Mac (${env.ADHY_UPDATE_FEED})`);

  let autoUpdater = null;
  if (!testFeed) {
    try {
      const mod = await import('electron-updater');
      autoUpdater = mod.autoUpdater || mod.default?.autoUpdater;
      autoUpdater.logger = { info: (m) => log(`[update] ${m}`), warn: (m) => log(`[update] ${m}`), error: (m) => log(`[update] ${m}`), debug: () => {} };
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = !isMac;
      autoUpdater.on('error', (e) => log(`[update] ${e?.message || e}`));
    } catch (e) {
      log(`[update] off: ${e?.message || e}`);
      return off(String(e?.message || e));
    }
  }

  // The Mac's own installer: can this copy replace itself, and did the last swap work?
  let manual = false;
  let initial = null;
  const bundle = isMac ? mac.bundleOf(execPath) : null;
  if (isMac) {
    const block = mac.selfUpdateBlock({ packaged: app.isPackaged, bundle, parentWritable: !!bundle && mac.writable(join(bundle, '..')), bundleWritable: !!bundle && mac.writable(bundle) });
    if (block) { manual = true; log(`[update] this copy cannot update itself: ${block}`); }
    const gone = await mac.cleanUpdates(dir);
    if (bundle && !block) gone.push(...await mac.removeLeftovers(bundle));
    if (gone.length) log(`[update] removed ${gone.length} leftover update file(s)`);
    const last = await mac.takeSwapResult(dir);
    if (last === 'failed') { initial = { status: 'error', message: swapFailed(current), manual: true, notice: true }; log(`[update] the last update could not be installed (see ${join(dir, 'swap.log')})`); }
    if (last === 'ok') log(`[update] updated to ${current}`);
  }

  const check = async () => {
    if (testFeed) return mac.readFeed(testFeed, { fetchImpl });
    const r = await autoUpdater.checkForUpdates();
    const i = r?.updateInfo;
    // electron-updater decides whether this copy may have the release (newer, staged roll-out, minimum system).
    if (!i || r.isUpdateAvailable === false) return null;
    if (!isMac) return { version: i.version, files: i.files || [] };
    const tag = i.tag || `v${i.version}`;
    return { version: i.version, files: (i.files || []).map((f) => ({ ...f, url: /^https:/.test(f.url) ? f.url : mac.githubAsset({ ...repo, tag, name: f.url }) })) };
  };
  const native = isMac ? null : {
    download: (onProgress) => {
      const h = (p) => onProgress((p?.percent || 0) / 100);
      autoUpdater.on('download-progress', h);
      return autoUpdater.downloadUpdate().finally(() => autoUpdater.removeListener('download-progress', h));
    },
    install: () => autoUpdater.quitAndInstall(),
  };
  const prepare = (info, onProgress) => mac.prepareUpdate({ info, arch, current, dir, localFeed: !!testFeed, fetchImpl, onProgress, log });
  const u = createUpdater({ current, platform, check, prepare, native, manual, initial, onChange: send, log });

  let relaunch = false;
  let installed = false;
  const act = async (action) => {
    if (action === 'check') u.check({ user: true });
    else if (action === 'download') u.download();
    else if (action === 'restart') { if (u.restart() && isMac) { relaunch = true; setTimeout(() => app.quit(), 0); } }
    else if (action === 'open-page') { if (releasesUrl) shell.openExternal(releasesUrl); }
    return u.state;
  };
  // Called once the app has stopped everything and is about to exit: hand a ready Mac update to the swap helper.
  const onQuit = () => {
    if (!isMac || installed || u.state.status !== 'ready' || !u.staged) return;
    installed = true;
    const helper = mac.startSwap({ pid, bundle, staged: u.staged.staged, stage: u.staged.stage, dir, expect: current, relaunch, env });
    log(`[update] installing ${u.staged.version} after quitting (helper pid ${helper}${relaunch ? ', then opening it' : ''}; log in ${join(dir, 'swap.log')})`);
  };

  send(u.state);
  if (!initial) u.check();
  const timer = setInterval(() => u.check(), CHECK_EVERY_MS);
  timer.unref?.();
  return { enabled: true, mode: testFeed ? `test feed ${testFeed}` : isMac ? 'mac' : 'electron-updater', act, onQuit };
}
