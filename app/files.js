// The learner's own files (report.py, tally.py) for the page. Behaviour only, no look.
//
// Two places, one set of functions:
//   disk     the desktop app and `npm start`: real files in ~/Adhyayan/python/reports/, through the local bridge
//            (bridge/files.mjs), where VS Code can open them too;
//   browser  the website, with no bridge: kept in this browser's storage (filesWhere().note says so).
// Which one is decided once. With a bridge, a failed request is a failure (the text stays on the page, to be saved
// again): the page never slides over to the browser's copy, or the two would drift apart.
//
// Every function returns a promise. Refusals throw a FileError ({ code, message }).
// `folder` is one a terminal can be opened in, below python/ (`reports` when left out); `name` is a path inside it.
//   listFiles({folder})               [{ name, bytes, mtime, hash }] the plain files at the top of the folder
//   listTree(folder)                  { folder, exists, entries: [{ path, kind:'file'|'folder', bytes, mtime, text,
//                                       closed }], more }   what is in it, for a file list and tabs
//   newFolder(path, {folder})         { made }
//   readFile(name, {folder})          { name, text, hash, mtime } | null
//   makeFile(name, starter, {again, folder})  { created, file, gone? }   once: never over a file that is there
//   saveFile(name, text, {base, folder})      { saved, hash } | { saved:false, changed:true, disk: file|null }
//   replaceFile(name, text, {base, folder})   as saveFile, keeping the present text first ("Copy into my file")
//   stashText(name, text, {folder})   { kept }                   put a text among the earlier versions
//   keepCopy(name, {folder})          { kept }                   call at each run, after saving
//   listVersions(name, {folder})      [{ id, at, bytes }], newest first
//   readVersion(name, id, {folder})   { id, text }
//   restoreVersion(name, id, {folder})  { name, text, hash, mtime } (the present text is kept first)
//   showFolder({folder})              true when the Finder was opened
//   watchFile(name, hash, onChange, {folder}) -> stop(); onChange(file|null) when something else changed the file
import { MAX_VERSIONS, MAX_FILE_BYTES, DEFAULT_FOLDER, FileError, folderList, pathList, fileKey } from './core/files.js';

export { FileError };
const STORE = 'adhy.files.v1';
export const BROWSER_NOTE = 'On the website your files are kept in this browser.';
const WATCH_MS = 3000;

let backend = null;
let connecting = null;

// Another builder of the page may want to say which store it is (a test, a preview).
export function useStore(b) { backend = b; connecting = null; }

async function findBridge() {
  let r;
  try { r = await fetch('tutor-bridge.json', { cache: 'no-store' }); }
  catch { throw new FileError('offline', 'the app could not be reached, so your files cannot be opened right now'); }
  if (!r.ok) return null;
  const b = await r.json().catch(() => null);
  return b?.url && b?.token ? b : null;
}

export function connectFiles() {
  if (backend) return Promise.resolve(backend);
  connecting ||= (async () => {
    const link = await findBridge();
    if (link) {
      const disk = diskStore(link);
      const info = await disk.info();
      if (info) return (backend = { ...disk, dir: info.dir });
    }
    return (backend = browserStore());
  })().finally(() => { connecting = null; });
  return connecting;
}

export async function filesWhere() {
  const b = await connectFiles();
  return b.kind === 'disk' ? { kind: 'disk', path: b.dir, note: null } : { kind: 'browser', path: null, note: BROWSER_NOTE };
}

const call = (op) => async (...args) => (await connectFiles())[op](...args);
export const listFiles = call('list');
export const readFile = call('read');
export const makeFile = call('make');
export const saveFile = call('save');
export const keepCopy = call('keep');
export const listTree = call('tree');
export const newFolder = call('newFolder');
export const stashText = call('stash');
export const listVersions = call('versions');
export const readVersion = call('version');
export const restoreVersion = call('restore');
export const showFolder = call('reveal');

export async function replaceFile(name, text, { base = null, folder } = {}) {
  const b = await connectFiles();
  await b.keep(name, { folder });
  return b.save(name, text, { base, folder });
}

// Looks when the window comes back to the front and every few seconds while it is shown.
export function watchFile(name, hash, onChange, { folder } = {}) {
  let known = hash ?? null;
  let stopped = false;
  let looking = false;
  const look = async () => {
    if (stopped || looking || document.visibilityState === 'hidden') return;
    looking = true;
    try {
      const f = await readFile(name, { folder });
      if (!stopped && (f?.hash ?? null) !== known) { known = f?.hash ?? null; onChange(f); }
    } catch { /* looked again in a moment */ } finally { looking = false; }
  };
  const timer = setInterval(look, WATCH_MS);
  window.addEventListener('focus', look);
  document.addEventListener('visibilitychange', look);
  const stop = () => { stopped = true; clearInterval(timer); window.removeEventListener('focus', look); document.removeEventListener('visibilitychange', look); };
  stop.saved = (h) => { known = h; }; // the page's own save is not a change from outside
  stop.look = look;
  return stop;
}

// ── the desktop app and npm start ──────────────────────────────────────────────────────────────────────────────────
function diskStore(link) {
  async function api(method, path, body, more = {}) {
    let r;
    try {
      r = await fetch(`${link.url}${path}`, { method, headers: { authorization: `Bearer ${link.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000), ...more });
    } catch { throw new FileError('offline', 'the app did not answer, so nothing was saved yet'); }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new FileError(json?.code || 'failed', json?.error || `the app answered ${r.status}`);
    return json;
  }
  const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString();
  return {
    kind: 'disk',
    info: () => api('GET', '/files'),
    list: async ({ folder } = {}) => (await api('GET', `/files?${q({ folder })}`)).files,
    tree: (folder) => api('GET', `/files/tree?${q({ folder })}`),
    newFolder: (name, { folder } = {}) => api('POST', '/files/folder', { name, folder }),
    read: async (name, { folder } = {}) => (await api('GET', `/files/read?${q({ name, folder })}`)).file,
    make: (name, text, { again = false, folder } = {}) => api('POST', '/files/make', { name, text, again, folder }),
    // keepalive: the request outlives a closing page (the desktop app closes its window before it stops the bridge)
    save: (name, text, { base = null, folder, keepalive = false } = {}) => api('POST', '/files/save', { name, text, base, folder }, keepalive ? { keepalive } : {}),
    keep: (name, { folder } = {}) => api('POST', '/files/keep', { name, folder }),
    stash: (name, text, { folder } = {}) => api('POST', '/files/stash', { name, text, folder }),
    versions: async (name, { folder } = {}) => (await api('GET', `/files/versions?${q({ name, folder })}`)).versions,
    version: (name, id, { folder } = {}) => api('GET', `/files/version?${q({ name, id, folder })}`),
    restore: async (name, id, { folder } = {}) => (await api('POST', '/files/restore', { name, id, folder })).file,
    reveal: async ({ folder } = {}) => !!(await api('POST', '/files/open', { folder })).opened,
  };
}

// ── the website ────────────────────────────────────────────────────────────────────────────────────────────────────
// The same rules as bridge/files.mjs, in one localStorage record: { files: { <key>: { name, text, mtime } },
// versions: { <key>: [{ id, at, text, hash }] newest first } }.
export function browserStore(storage = globalThis.localStorage) {
  const load = () => {
    let s = null;
    try { s = JSON.parse(storage.getItem(STORE)); } catch { /* damaged: see below */ }
    if (s && s.files && s.versions) return s;
    // A record that cannot be read is set aside, never written over.
    const raw = storage.getItem(STORE);
    if (raw) storage.setItem(`${STORE}.unreadable`, raw);
    return { files: {}, versions: {} };
  };
  // A full store drops the oldest earlier versions before it gives up; a file itself is never dropped.
  const store = (s) => {
    for (;;) {
      try { storage.setItem(STORE, JSON.stringify(s)); return; } catch {
        const longest = Object.values(s.versions).sort((a, b) => b.length - a.length)[0];
        if (!longest?.length) throw new FileError('full', 'this browser has no room left to save your file');
        longest.pop();
      }
    }
  };
  const hashOf = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  const sized = (text) => {
    if (typeof text !== 'string') throw new FileError('bad_text', 'the text of a file must be a string');
    if (new TextEncoder().encode(text).length > MAX_FILE_BYTES) throw new FileError('too_large', 'that is more text than the app can keep in one file');
    return text;
  };
  // A record's key: the path in small letters; a file outside `reports` carries its folder before a slash-colon.
  const keyOf = (name, folder) => {
    const top = folderList(folder).join('/');
    const path = pathList(name).join('/');
    return fileKey(top === DEFAULT_FOLDER ? path : `${top}:${path}`);
  };
  const get = async (s, name, folder) => {
    const f = s.files[keyOf(name, folder)];
    return f ? { name: f.name, text: f.text, hash: await hashOf(f.text), mtime: f.mtime } : null;
  };
  let seq = 0;
  const remember = async (s, k, text) => {
    const list = (s.versions[k] ||= []);
    const hash = await hashOf(text);
    if (list[0]?.hash === hash) return false;
    list.unshift({ id: `${Date.now()}-${seq++}`, at: Date.now(), text, hash });
    list.length = Math.min(list.length, MAX_VERSIONS);
    return true;
  };
  const put = (s, k, name, text) => { s.files[k] = { name: s.files[k]?.name || name, text, mtime: Date.now() }; };
  const wrote = new Map();
  // One change at a time, each on a fresh copy of the record.
  let queue = Promise.resolve();
  const alone = (f) => { const next = queue.then(f); queue = next.catch(() => {}); return next; };
  // The records of one folder: [path inside it, record].
  const inFolder = (s, folder) => {
    const top = folderList(folder).join('/');
    const pre = fileKey(top === DEFAULT_FOLDER ? '' : `${top}:`);
    return Object.entries(s.files).filter(([k]) => (pre ? k.startsWith(pre) : !k.includes(':'))).map(([k, f]) => [f.name, f, k]);
  };
  const size = (text) => new TextEncoder().encode(text).length;

  return {
    kind: 'browser',
    list: async ({ folder } = {}) => Promise.all(inFolder(load(), folder).filter(([n]) => !n.includes('/')).map(async ([, f]) => ({ name: f.name, bytes: size(f.text), mtime: f.mtime, hash: await hashOf(f.text) }))),
    tree: async (folder) => {
      const top = folderList(folder).join('/');
      const files = inFolder(load(), folder);
      const dirs = new Set(files.flatMap(([n]) => n.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
      const entries = [...[...dirs].map((path) => ({ path, kind: 'folder' })), ...files.map(([path, f]) => ({ path, kind: 'file', bytes: size(f.text), mtime: f.mtime, text: true }))];
      return { folder: top, exists: files.length > 0, entries: entries.sort((a, b) => a.path.localeCompare(b.path)), more: false };
    },
    newFolder: async (name, { folder } = {}) => ({ made: [...folderList(folder), ...(name ? pathList(name, { dir: true }) : [])].join('/') }),
    read: (name, { folder } = {}) => get(load(), name, folder),
    make: (name, starter, { again = false, folder } = {}) => alone(async () => {
      const s = load();
      const k = keyOf(name, folder);
      const have = await get(s, name, folder);
      if (have) return { created: false, file: have };
      if (!again && s.versions[k]?.length) return { created: false, file: null, gone: true };
      put(s, k, name, sized(starter));
      await remember(s, k, starter);
      wrote.set(k, await hashOf(starter));
      store(s);
      return { created: true, file: await get(s, name, folder) };
    }),
    save: (name, text, { base = null, folder } = {}) => alone(async () => {
      const s = load();
      const k = keyOf(name, folder);
      const have = await get(s, name, folder);
      sized(text);
      const hash = await hashOf(text);
      if (have?.hash === hash) { wrote.set(k, hash); return { saved: true, hash }; }
      if ((have?.hash ?? null) !== (base ?? null)) {
        if (have && await remember(s, k, have.text)) store(s);
        return { saved: false, changed: true, disk: have };
      }
      if (have && wrote.get(k) !== have.hash) await remember(s, k, have.text);
      put(s, k, name, text);
      store(s);
      wrote.set(k, hash);
      return { saved: true, hash };
    }),
    keep: (name, { folder } = {}) => alone(async () => {
      const s = load();
      const have = await get(s, name, folder);
      const kept = have ? await remember(s, keyOf(name, folder), have.text) : false;
      if (kept) store(s);
      return { kept };
    }),
    stash: (name, text, { folder } = {}) => alone(async () => {
      const s = load();
      const kept = await remember(s, keyOf(name, folder), sized(text));
      if (kept) store(s);
      return { kept };
    }),
    versions: async (name, { folder } = {}) => (load().versions[keyOf(name, folder)] || []).map((v) => ({ id: v.id, at: v.at, bytes: size(v.text) })),
    version: async (name, id, { folder } = {}) => {
      const v = (load().versions[keyOf(name, folder)] || []).find((x) => x.id === id);
      if (!v) throw new FileError('no_version', 'there is no such earlier version');
      return { id, text: v.text };
    },
    restore: (name, id, { folder } = {}) => alone(async () => {
      const s = load();
      const k = keyOf(name, folder);
      const v = (s.versions[k] || []).find((x) => x.id === id);
      if (!v) throw new FileError('no_version', 'there is no such earlier version');
      const have = await get(s, name, folder);
      if (have) await remember(s, k, have.text);
      put(s, k, name, v.text);
      store(s);
      wrote.set(k, v.hash);
      return get(s, name, folder);
    }),
    reveal: async () => false,
  };
}

// What the House reads them through: the text of one of his files, or null. Nothing is made up and nothing is made: a
// file that is not there, or cannot be read just now, leaves the laptop quiet.
export async function ownFile(name) {
  try { return (await readFile(name))?.text ?? null; } catch { return null; }
}
