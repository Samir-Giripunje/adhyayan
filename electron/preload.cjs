// The desktop app's only bridge from the page to the app: Open folder (shell.openPath in the main process, for the two
// folders the main process knows; the page never names a path) and a few facts for the first-run welcome. The page runs
// sandboxed with context isolation and no Node; everything else goes through the same local HTTP bridge as `npm start`.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('adhyDesktop', {
  desktop: true,
  platform: process.platform,
  openFolder: (what) => ipcRenderer.invoke('adhy:open-folder', what === 'backups' ? 'backups' : 'me'),
  info: () => ipcRenderer.invoke('adhy:info'),
  welcomed: () => ipcRenderer.invoke('adhy:welcomed'),
});
