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
//   listFiles()                       [{ name, bytes, mtime, hash }]
//   readFile(name)                    { name, text, hash, mtime } | null
//   makeFile(name, starter, {again})  { created, file, gone? }   once: never over a file that is there
//   saveFile(name, text, {base})      { saved, hash } | { saved:false, changed:true, disk: file|null }
//   replaceFile(name, text, {base})   as saveFile, keeping the present text first ("Copy into my file")
//   keepCopy(name)                    { kept }                   call at each run, after saving
//   listVersions(name)                [{ id, at, bytes }], newest first
//   readVersion(name, id)             { id, text }
//   restoreVersion(name, id)          { name, text, hash, mtime } (the present text is kept first)
//   showFolder()                      true when the Finder was opened
//   watchFile(name, hash, onChange)   -> stop(); onChange(file|null) when something else changed the file
import { MAX_VERSIONS, MAX_FILE_BYTES, FileError, checkName, fileKey } from './core/files.js';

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
export const listVersions = call('versions');
export const readVersion = call('version');
export const restoreVersion = call('restore');
export const showFolder = call('reveal');

export async function replaceFile(name, text, { base = null } = {}) {
  const b = await connectFiles();
  await b.keep(name);
  return b.save(name, text, { base });
}

// Looks when the window comes back to the front and every few seconds while it is shown.
export function watchFile(name, hash, onChange) {
  let known = hash ?? null;
  let stopped = false;
  let looking = false;
  const look = async () => {
    if (stopped || looking || document.visibilityState === 'hidden') return;
    looking = true;
    try {
      const f = await readFile(name);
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
  async function api(method, path, body) {
    let r;
    try {
      r = await fetch(`${link.url}${path}`, { method, headers: { authorization: `Bearer ${link.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
    } catch { throw new FileError('offline', 'the app did not answer, so nothing was saved yet'); }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new FileError(json?.code || 'failed', json?.error || `the app answered ${r.status}`);
    return json;
  }
  const q = (o) => new URLSearchParams(o).toString();
  return {
    kind: 'disk',
    info: () => api('GET', '/files'),
    list: async () => (await api('GET', '/files')).files,
    read: async (name) => (await api('GET', `/files/read?${q({ name: checkName(name) })}`)).file,
    make: (name, text, { again = false } = {}) => api('POST', '/files/make', { name, text, again }),
    save: (name, text, { base = null } = {}) => api('POST', '/files/save', { name, text, base }),
    keep: (name) => api('POST', '/files/keep', { name }),
    versions: async (name) => (await api('GET', `/files/versions?${q({ name })}`)).versions,
    version: (name, id) => api('GET', `/files/version?${q({ name, id })}`),
    restore: async (name, id) => (await api('POST', '/files/restore', { name, id })).file,
    reveal: async () => !!(await api('POST', '/files/open', {})).opened,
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
  const get = async (s, name) => {
    const f = s.files[fileKey(checkName(name))];
    return f ? { name: f.name, text: f.text, hash: await hashOf(f.text), mtime: f.mtime } : null;
  };
  let seq = 0;
  const remember = async (s, name, text) => {
    const list = (s.versions[fileKey(name)] ||= []);
    const hash = await hashOf(text);
    if (list[0]?.hash === hash) return false;
    list.unshift({ id: `${Date.now()}-${seq++}`, at: Date.now(), text, hash });
    list.length = Math.min(list.length, MAX_VERSIONS);
    return true;
  };
  const put = (s, name, text) => {
    const k = fileKey(name);
    s.files[k] = { name: s.files[k]?.name || name, text, mtime: Date.now() };
  };
  const wrote = new Map();
  // One change at a time, each on a fresh copy of the record.
  let queue = Promise.resolve();
  const alone = (f) => { const next = queue.then(f); queue = next.catch(() => {}); return next; };

  return {
    kind: 'browser',
    list: async () => Promise.all(Object.values(load().files).map(async (f) => ({ name: f.name, bytes: new TextEncoder().encode(f.text).length, mtime: f.mtime, hash: await hashOf(f.text) }))),
    read: (name) => get(load(), name),
    make: (name, starter, { again = false } = {}) => alone(async () => {
      const s = load();
      const have = await get(s, name);
      if (have) return { created: false, file: have };
      if (!again && s.versions[fileKey(name)]?.length) return { created: false, file: null, gone: true };
      put(s, name, sized(starter));
      await remember(s, name, starter);
      wrote.set(fileKey(name), await hashOf(starter));
      store(s);
      return { created: true, file: await get(s, name) };
    }),
    save: (name, text, { base = null } = {}) => alone(async () => {
      const s = load();
      const have = await get(s, name);
      sized(text);
      const hash = await hashOf(text);
      if (have?.hash === hash) { wrote.set(fileKey(name), hash); return { saved: true, hash }; }
      if ((have?.hash ?? null) !== (base ?? null)) {
        if (have && await remember(s, name, have.text)) store(s);
        return { saved: false, changed: true, disk: have };
      }
      if (have && wrote.get(fileKey(name)) !== have.hash) await remember(s, name, have.text);
      put(s, name, text);
      store(s);
      wrote.set(fileKey(name), hash);
      return { saved: true, hash };
    }),
    keep: (name) => alone(async () => {
      const s = load();
      const have = await get(s, name);
      const kept = have ? await remember(s, name, have.text) : false;
      if (kept) store(s);
      return { kept };
    }),
    versions: async (name) => (load().versions[fileKey(checkName(name))] || []).map((v) => ({ id: v.id, at: v.at, bytes: new TextEncoder().encode(v.text).length })),
    version: async (name, id) => {
      const v = (load().versions[fileKey(checkName(name))] || []).find((x) => x.id === id);
      if (!v) throw new FileError('no_version', 'there is no such earlier version');
      return { id, text: v.text };
    },
    restore: (name, id) => alone(async () => {
      const s = load();
      const v = (s.versions[fileKey(checkName(name))] || []).find((x) => x.id === id);
      if (!v) throw new FileError('no_version', 'there is no such earlier version');
      const have = await get(s, name);
      if (have) await remember(s, name, have.text);
      put(s, name, v.text);
      store(s);
      wrote.set(fileKey(name), v.hash);
      return get(s, name);
    }),
    reveal: async () => false,
  };
}

// What the House reads them through: the text of one of his files, or null. Nothing is made up and nothing is made: a
// file that is not there, or cannot be read just now, leaves the laptop quiet.
export async function ownFile(name) {
  try { return (await readFile(name))?.text ?? null; } catch { return null; }
}
