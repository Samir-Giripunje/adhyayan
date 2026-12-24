// The rules for the learner's own files (report.py, tally.py), shared by the two places that keep them: real files under
// <home>/python/reports/ (bridge/files.mjs, the desktop app and npm start) and the browser's storage (app/files.js, the
// website). Pure.
export const MAX_VERSIONS = 50;
export const MAX_FILE_BYTES = 512 * 1024;
// One plain file name: no slashes, a known ending (or one of the few names that have none). The only hidden file is
// .gitignore, which lessons teach; .env and the rest stay closed.
const NAME = /^([a-z0-9_][a-z0-9_ -]{0,59}\.(py|txt|csv|json|md|toml|ini|cfg|yml|yaml|html|css|js|sql|log)|Dockerfile|Makefile|Procfile|\.gitignore)$/i;
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
export const validName = (name) => typeof name === 'string' && NAME.test(name) && !WINDOWS_DEVICE.test(name) && !/ \./.test(name);
// Report.py and report.py are one file on a Mac, so they are one file everywhere.
export const fileKey = (name) => String(name).toLowerCase();

// ── folders and paths ────────────────────────────────────────────────────────────────────────────────────────────────
// A folder is one the terminal may open, below <home>/python/: up to three plain names. `reports` when none is named.
export const DEFAULT_FOLDER = 'reports';
export const MAX_FOLDER_PARTS = 3;
export const MAX_PATH_PARTS = 5; // inside a folder: src/ticketkit/__init__.py is three
const PART = /^[A-Za-z0-9_][A-Za-z0-9 _.-]{0,39}$/;
// Folders that are shown by name and never opened: what tools make, not what a learner writes.
export const closedDir = (name) => /^\..*$|^(__pycache__|node_modules|venv)$|\.egg-info$/i.test(name);
export const plainDir = (p) => PART.test(p) && !/[ .]$/.test(p) && !closedDir(p) && !WINDOWS_DEVICE.test(p);

export class FileError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}
export const checkName = (name) => {
  if (!validName(name)) throw new FileError('bad_name', 'that is not a file name the app can use');
  return name;
};
// The folder's names. 'versions' is where the app keeps earlier versions, so it is never a learner's folder.
export function folderList(folder) {
  const f = folder == null || folder === '' ? DEFAULT_FOLDER : folder;
  const parts = typeof f === 'string' ? f.split('/') : [];
  if (!parts.length || parts.length > MAX_FOLDER_PARTS || !parts.every(plainDir) || fileKey(parts[0]) === 'versions') throw new FileError('bad_folder', 'that is not a folder the app can keep files in');
  return parts;
}
// A file (or, with `dir`, a folder) inside a folder: plain names, the last one a file name the app knows.
export function pathList(path, { dir = false } = {}) {
  const parts = typeof path === 'string' ? path.split('/') : [];
  const last = parts.length - 1;
  if (!parts.length || parts.length > MAX_PATH_PARTS || !parts.every((p, i) => (i === last && !dir ? validName(p) : plainDir(p)))) throw new FileError('bad_name', 'that is not a file name the app can use');
  return parts;
}
export const validPath = (path, opts) => { try { pathList(path, opts); return true; } catch { return false; } };

// A lesson's file, "dbwork/serve.py", as { folder, name }. The folder is the longest of `folders` (the screen's terminal
// folders) that the path begins with, else its first name. Throws a FileError for anything outside the learner's folder.
export function lessonPath(path, folders = []) {
  const p = typeof path === 'string' ? path : '';
  const under = folders.filter((f) => typeof f === 'string' && f && fileKey(p).startsWith(`${fileKey(f)}/`)).sort((a, b) => b.length - a.length)[0];
  const folder = under ? p.slice(0, under.length) : p.split('/')[0];
  const name = p.slice(folder.length + 1);
  folderList(folder || '-');
  pathList(name);
  return { folder, name };
}
// The terminal folders a screen names (its own and its blocks'), for lessonPath.
export const screenFolders = (screen) => [screen?.terminal?.folder, ...(screen?.blocks || []).map((b) => b?.terminal?.folder)].filter(Boolean);

// The files of a screen as tabs: { key, folder, name, code, open }. One that cannot be read is left out.
export function screenTabs(files, folders = []) {
  return (files || []).flatMap((f) => {
    try { const at = lessonPath(f.path, folders); return [{ key: fileKey(`${at.folder}/${at.name}`), ...at, code: f.code ?? null, open: !!f.open }]; } catch { return []; }
  });
}
