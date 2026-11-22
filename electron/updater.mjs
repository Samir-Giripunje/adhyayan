// Updates from GitHub Releases (electron-updater), off unless a release feed is configured.
//
// A feed is configured when the build had a `publish` entry (electron/builder.config.cjs: GitHub Releases of
// Samir-Giripunje/adhyayan by default, ADHY_RELEASE_REPO to change it), and electron-builder wrote
// resources/app-update.yml into the app. Without that file, or in development, nothing is loaded, nothing is checked
// and nothing can fail.
//
// The builds are not code-signed, and macOS only installs an update into a signed app, so on a Mac the app only says a
// new version is out and opens its release page. On Windows and Linux it downloads the update when the learner agrees,
// and installs it on the next quit.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function feedFile({ resourcesPath = process.resourcesPath } = {}) {
  const f = resourcesPath ? join(resourcesPath, 'app-update.yml') : null;
  return f && existsSync(f) ? f : null;
}

// The release page for the feed in app-update.yml (provider: github, owner, repo).
export function releasesPage(file) {
  try {
    const y = readFileSync(file, 'utf8');
    const owner = /^owner:\s*(\S+)/m.exec(y)?.[1], repo = /^repo:\s*(\S+)/m.exec(y)?.[1];
    return owner && repo ? `https://github.com/${owner}/${repo}/releases/latest` : null;
  } catch { return null; }
}

export async function setupUpdates({ app, dialog, shell, log = () => {}, getWindow = () => null, platform = process.platform, releasesUrl = null } = {}) {
  if (!app.isPackaged) return { enabled: false, reason: 'development build' };
  const feed = feedFile();
  if (!feed) return { enabled: false, reason: 'no release feed configured' };
  releasesUrl ||= releasesPage(feed);
  try {
    const mod = await import('electron-updater');
    const autoUpdater = mod.autoUpdater || mod.default?.autoUpdater;
    autoUpdater.logger = { info: (m) => log(`[update] ${m}`), warn: (m) => log(`[update] ${m}`), error: (m) => log(`[update] ${m}`), debug: () => {} };
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = platform !== 'darwin';
    autoUpdater.on('error', (e) => log(`[update] ${e?.message || e}`));
    autoUpdater.on('update-available', async (info) => {
      const win = getWindow();
      const mac = platform === 'darwin';
      const r = await dialog.showMessageBox(win, {
        type: 'info',
        buttons: [mac ? 'Open the download page' : 'Download', 'Later'],
        defaultId: 0,
        cancelId: 1,
        message: `Adhyayan ${info.version} is available`,
        detail: mac ? 'Download the new version and drag it into Applications, over this one. Your progress stays where it is.' : 'It downloads in the background and is installed the next time you quit Adhyayan. Your progress stays where it is.',
      });
      if (r.response !== 0) return;
      if (mac) { if (releasesUrl) shell.openExternal(releasesUrl); return; }
      autoUpdater.downloadUpdate().catch((e) => log(`[update] download failed: ${e?.message || e}`));
    });
    autoUpdater.on('update-downloaded', () => log('[update] downloaded; it is installed when Adhyayan quits'));
    autoUpdater.checkForUpdates().catch((e) => log(`[update] check failed: ${e?.message || e}`));
    return { enabled: true };
  } catch (e) {
    log(`[update] off: ${e?.message || e}`);
    return { enabled: false, reason: String(e?.message || e) };
  }
}
