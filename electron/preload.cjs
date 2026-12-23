// The desktop app's only bridge from the page to the app: Open folder (shell.openPath in the main process, for the two
// folders the main process knows; the page never names a path), a few facts for the first-run welcome, and app updates
// (electron/updater.mjs: the state, Check, Download, Restart to update, the download page, and a listener for state
// changes). The page runs sandboxed with context isolation and no Node; only plain objects cross; everything else goes
// through the same local HTTP bridge as `npm start`.
const { contextBridge, ipcRenderer } = require('electron');

const update = (action) => ipcRenderer.invoke('adhy:update', action);
const plain = (s) => (s && typeof s === 'object' ? JSON.parse(JSON.stringify(s)) : null);

contextBridge.exposeInMainWorld('adhyDesktop', {
  desktop: true,
  platform: process.platform,
  openFolder: (what) => ipcRenderer.invoke('adhy:open-folder', what === 'backups' ? 'backups' : 'me'),
  info: () => ipcRenderer.invoke('adhy:info'),
  pythonKey: () => ipcRenderer.invoke('adhy:python-key'),
  welcomed: () => ipcRenderer.invoke('adhy:welcomed'),
  // The terminals (electron/terminal.mjs): `call` sends one named act; `on` hears their output and state.
  terminal: {
    call: (act, args) => ipcRenderer.invoke('adhy:term', String(act), plain(args) || {}),
    on: (cb) => {
      if (typeof cb !== 'function') return () => {};
      const h = (_e, ev) => cb(plain(ev));
      ipcRenderer.on('adhy:term-event', h);
      return () => ipcRenderer.removeListener('adhy:term-event', h);
    },
  },
  update: {
    state: () => update('state').then(plain),
    check: () => update('check').then(plain),
    download: () => update('download').then(plain),
    restart: () => update('restart').then(plain),
    openPage: () => update('open-page').then(plain),
    onState: (cb) => {
      if (typeof cb !== 'function') return () => {};
      const h = (_e, s) => cb(plain(s));
      ipcRenderer.on('adhy:update-state', h);
      return () => ipcRenderer.removeListener('adhy:update-state', h);
    },
  },
});
