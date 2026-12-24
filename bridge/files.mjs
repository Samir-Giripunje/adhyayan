// The learner's own files, as real files: <home>/python/reports/ (home is the app's ADHY_HOME), with earlier versions of
// each in <home>/python/versions/reports/<name>/. Served to the page by the bridge (/files…, bridge/server.mjs).
//
// What is promised:
//   - a file is written aside and renamed over, so a crash leaves the old text or the new, never half;
//   - make() writes a starter only where there is no file and never was one (a deleted file is brought back, not
//     started again, unless the page asks);
//   - save() names the text it was made from (`base`, a hash). If the file is something else now (VS Code saved it, a
//     program wrote it, it was deleted), nothing is written: the page is told, and what is on disk is kept among the
//     earlier versions there and then;
//   - nothing outside <home>/python/ is ever read or written: a folder is up to three plain names, a file in it a path
//     of plain names (app/core/files.js), and a link anywhere on the way is refused.
//
// A folder is one a terminal can be opened in (`reports` when none is named); `name` is a path inside it
// (serve.py, tests/test_x.py). Nothing here deletes a learner's file.
import { mkdirSync, readdirSync, lstatSync, realpathSync, readFileSync, renameSync, unlinkSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { MAX_VERSIONS, MAX_FILE_BYTES, MAX_PATH_PARTS, DEFAULT_FOLDER, FileError, folderList, pathList, validName, plainDir, closedDir, fileKey } from '../app/core/files.js';

export { FileError };
export const reportsDir = (home) => join(home, 'python', 'reports');
export const versionsDir = (home) => join(home, 'python', 'versions', 'reports');
// What a listing gives at most, and how many names of one folder it looks at.
export const TREE_MAX = 200;
const TREE_SCAN = 5000;

const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 32);
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const VERSION_ID = /^\d{8}-\d{9}-\d{3}-[0-9a-f]{32}$/;
const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${pad(d.getMilliseconds(), 3)}`; };

// The text of a file's bytes, or null when they are not UTF-8 (then the app will not write over it either).
const textOf = (bytes) => { try { return utf8.decode(bytes).replace(/^\uFEFF/, ''); } catch { return null; } };

export function createFiles({ home, now = Date.now, opener = () => {}, log = () => {} } = {}) {
  if (!home) throw new Error('createFiles needs a home folder');
  const dir = reportsDir(home);
  const vroot = join(home, 'python', 'versions');
  // What the app itself last wrote (by file key): a save over anything else keeps that other text first.
  const wrote = new Map();
  let seq = 0;

  function stat(path) {
    try { return lstatSync(path); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; }
  }
  const namesIn = (path) => { try { return readdirSync(path); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  // The name as it is on disk (report.py finds Report.py), or the name asked for when there is none.
  const onDisk = (at, name) => {
    const names = namesIn(at);
    return names.includes(name) ? name : names.find((n) => fileKey(n) === fileKey(name)) || name;
  };
  // Below <home>, one name at a time: each folder on the way must be a folder, never a link or a file. `make`: made if
  // needed. Answers the path, with the names as they are on disk.
  function walk(parts, { make = false } = {}) {
    mkdirSync(home, { recursive: true });
    let at = realpathSync(home);
    const real = [];
    for (const part of parts) {
      const name = onDisk(at, part);
      at = join(at, name);
      real.push(name);
      let st = stat(at);
      if (!st && make) {
        try { mkdirSync(at); } catch (e) { if (e.code !== 'EEXIST') throw e; }
        st = stat(at);
      }
      if (st && !st.isDirectory()) throw new FileError('not_a_folder', `${real.join('/')} is a link or a file, so the app leaves it alone`);
    }
    return { at, real };
  }

  // Where a file is: its folder's names, its own, and its path (the folder may not be there yet).
  function locate(name, folder, { make = false } = {}) {
    const top = folderList(folder);
    const inside = pathList(name);
    const { at, real } = walk(['python', ...top, ...inside.slice(0, -1)], { make });
    const leaf = onDisk(at, inside.at(-1));
    const rel = [...real.slice(1 + top.length), leaf].join('/');
    return { name: rel, dir: at, path: join(at, leaf), key: [...top, ...inside].map(fileKey) };
  }

  // { bytes, hash, mtime } or null when there is no file. A link or a folder under that name is refused.
  function load(name, folder) {
    const where = locate(name, folder);
    const st = stat(where.path);
    if (!st) return { ...where, file: null };
    if (!st.isFile()) throw new FileError('not_a_file', `${where.name} is not a plain file, so the app leaves it alone`);
    if (st.size > MAX_FILE_BYTES) throw new FileError('too_large', `${where.name} is larger than the app can open`);
    const bytes = readFileSync(where.path);
    return { ...where, file: { bytes, hash: hashOf(bytes), mtime: st.mtimeMs } };
  }

  const shown = (name, file) => {
    const text = textOf(file.bytes);
    if (text === null) throw new FileError('not_text', `${name} is not saved as UTF-8 text, so the app will not open or change it`);
    return { name, text, hash: file.hash, mtime: file.mtime };
  };

  function writeSafe(path, bytes) {
    const tmp = join(dirname(path), `.${process.pid}-${randomBytes(4).toString('hex')}.tmp`);
    const fd = openSync(tmp, 'wx');
    try {
      try { writeSync(fd, bytes, 0, bytes.length, 0); fsyncSync(fd); } finally { closeSync(fd); }
      for (let i = 0; ; i++) {
        // Windows refuses to rename over a file another program has open for a moment.
        try { renameSync(tmp, path); break; } catch (e) {
          if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        }
      }
    } catch (e) {
      try { unlinkSync(tmp); } catch { /* not made */ }
      throw e;
    }
    return hashOf(bytes);
  }

  // Earlier versions are kept by the file's whole place below python/, in small letters: one file, one history.
  const versionsOf = (key) => namesIn(join(vroot, ...key)).filter((n) => VERSION_ID.test(n)).sort().reverse();

  // A copy of these bytes among the earlier versions, unless the newest one is the same text already.
  function remember(key, bytes) {
    const hash = hashOf(bytes);
    const have = versionsOf(key);
    if (have[0]?.endsWith(hash)) return false;
    const to = walk(['python', 'versions', ...key], { make: true }).at;
    // The counter keeps two copies of the same millisecond in the order they were made.
    const id = `${stamp(now())}-${pad(seq++ % 1000, 3)}-${hash}`;
    const fd = openSync(join(to, id), 'w');
    try { writeSync(fd, bytes, 0, bytes.length, 0); fsyncSync(fd); } finally { closeSync(fd); }
    for (const old of versionsOf(key).slice(MAX_VERSIONS)) { try { unlinkSync(join(to, old)); } catch { /* gone */ } }
    return true;
  }

  const bytesOfText = (text, old = null) => {
    if (typeof text !== 'string') throw new FileError('bad_text', 'the text of a file must be a string');
    const bom = old && old.length >= 3 && old[0] === 0xef && old[1] === 0xbb && old[2] === 0xbf;
    const bytes = Buffer.from(bom ? `\uFEFF${text}` : text, 'utf8');
    if (bytes.length > MAX_FILE_BYTES) throw new FileError('too_large', 'that is more text than the app can keep in one file');
    return bytes;
  };

  // The plain files at the top of one folder, with their hashes.
  function list({ folder } = {}) {
    const { at } = walk(['python', ...folderList(folder)], { make: !folder || folder === DEFAULT_FOLDER });
    const out = [];
    for (const n of namesIn(at)) {
      if (!validName(n)) continue;
      const st = stat(join(at, n));
      if (st?.isFile()) out.push({ name: n, bytes: st.size, mtime: st.mtimeMs, hash: st.size > MAX_FILE_BYTES ? null : hashOf(readFileSync(join(at, n))) });
      if (out.length >= TREE_MAX) break;
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  // What is in a folder, for a file list: the files a learner can open (`text`), other files by name, and folders.
  // What tools make (.venv, __pycache__, *.egg-info, anything hidden) is named and never looked into. No file is read,
  // and at most TREE_MAX entries are given (`more` says that there is more), so a full folder costs little.
  function tree({ folder } = {}) {
    const top = folderList(folder);
    const { at } = walk(['python', ...top]);
    const exists = !!stat(at);
    const entries = [];
    let more = false;
    const queue = exists ? [{ at, rel: '', depth: 0 }] : [];
    while (queue.length) {
      const d = queue.shift();
      let found = [];
      try { found = readdirSync(d.at, { withFileTypes: true }); } catch { continue; }
      if (found.length > TREE_SCAN) { more = true; found = found.slice(0, TREE_SCAN); }
      found.sort((a, b) => a.name.localeCompare(b.name));
      for (const e of found) {
        if (e.name.startsWith('.') && !/^\.(venv|gitignore|env|pytest_cache)$/.test(e.name)) continue;
        if (entries.length >= TREE_MAX) { more = true; break; }
        const path = d.rel ? `${d.rel}/${e.name}` : e.name;
        if (e.isDirectory()) {
          const open = plainDir(e.name) && d.depth + 1 < MAX_PATH_PARTS;
          entries.push({ path, kind: 'folder', ...(open ? {} : { closed: true }) });
          if (open) queue.push({ at: join(d.at, e.name), rel: path, depth: d.depth + 1 });
        } else if (e.isFile()) {
          const st = stat(join(d.at, e.name));
          if (st) entries.push({ path, kind: 'file', bytes: st.size, mtime: st.mtimeMs, text: validName(e.name) && st.size <= MAX_FILE_BYTES });
        }
      }
      if (entries.length >= TREE_MAX && queue.length) { more = true; break; }
    }
    return { folder: top.join('/'), path: at, exists, entries, more };
  }

  // A new folder inside a folder (and the folder itself, if it was not there).
  function newFolder(path, { folder } = {}) {
    const inside = path ? pathList(path, { dir: true }) : [];
    const { real } = walk(['python', ...folderList(folder), ...inside], { make: true });
    return { made: real.slice(1).join('/') };
  }

  function read(name, { folder } = {}) {
    const { name: real, file } = load(name, folder);
    return file ? shown(real, file) : null;
  }

  // Makes the file from its starter, once. Answers { created, file } or, when there was a file and it is gone,
  // { created: false, file: null, gone: true } (bring it back from the versions, or ask again with `again`).
  function make(name, starter, { again = false, folder } = {}) {
    const found = load(name, folder);
    if (found.file) return { created: false, file: shown(found.name, found.file) };
    if (!again && versionsOf(found.key).length) return { created: false, file: null, gone: true };
    const bytes = bytesOfText(starter);
    const { name: real, path, key } = locate(name, folder, { make: true });
    // 'wx': if another program made it since the look above, it stays as it is.
    let fd;
    try { fd = openSync(path, 'wx'); } catch (e) { if (e.code !== 'EEXIST') throw e; return { created: false, file: read(real, { folder }) }; }
    try { writeSync(fd, bytes, 0, bytes.length, 0); fsyncSync(fd); } finally { closeSync(fd); }
    wrote.set(key.join('/'), hashOf(bytes));
    remember(key, bytes);
    return { created: true, file: read(real, { folder }) };
  }

  // `base`: the hash of the text the new one was made from (null: there was no file).
  function save(name, text, { base = null, folder } = {}) {
    const { name: real, path, key, file } = load(name, folder);
    const id = key.join('/');
    if (file) shown(real, file); // not UTF-8: refused before anything is written
    const bytes = bytesOfText(text, file?.bytes);
    if (file && file.hash === hashOf(bytes)) { wrote.set(id, file.hash); return { saved: true, hash: file.hash }; }
    if ((file?.hash ?? null) !== (base ?? null)) {
      if (file) remember(key, file.bytes);
      return { saved: false, changed: true, disk: file ? shown(real, file) : null };
    }
    if (file && wrote.get(id) !== file.hash) remember(key, file.bytes); // written by someone else
    if (!file) locate(name, folder, { make: true });
    const hash = writeSafe(path, bytes);
    wrote.set(id, hash);
    return { saved: true, hash };
  }

  // At each run: a copy of the file as it is, only when it changed since the last copy.
  function keep(name, { folder } = {}) {
    const { key, file } = load(name, folder);
    return { kept: file ? remember(key, file.bytes) : false };
  }

  // A text that is about to be put aside (the editor's, when the learner takes the other one) goes among the versions.
  function stash(name, text, { folder } = {}) {
    const { key } = locate(name, folder);
    return { kept: remember(key, bytesOfText(text)) };
  }

  function versions(name, { folder } = {}) {
    const { key } = locate(name, folder);
    return versionsOf(key).map((id) => {
      const at = new Date(+id.slice(0, 4), +id.slice(4, 6) - 1, +id.slice(6, 8), +id.slice(9, 11), +id.slice(11, 13), +id.slice(13, 15), +id.slice(15, 18)).getTime();
      return { id, at, bytes: stat(join(vroot, ...key, id))?.size ?? 0 };
    });
  }

  function versionBytes(name, id, folder) {
    const { key } = locate(name, folder);
    if (!VERSION_ID.test(String(id))) throw new FileError('no_version', 'there is no such earlier version');
    const path = join(walk(['python', 'versions', ...key]).at, id);
    if (!stat(path)?.isFile()) throw new FileError('no_version', 'there is no such earlier version');
    return readFileSync(path);
  }
  const version = (name, id, { folder } = {}) => ({ id, text: textOf(versionBytes(name, id, folder)) });

  // Puts an earlier version back. The present text is kept as a version first.
  function restore(name, id, { folder } = {}) {
    const bytes = versionBytes(name, id, folder);
    const { name: real, path, key, file } = load(name, folder);
    if (file) { shown(real, file); remember(key, file.bytes); }
    else locate(name, folder, { make: true });
    wrote.set(key.join('/'), writeSafe(path, bytes));
    return read(real, { folder });
  }

  // Show the folder in the Finder (in the desktop app, `opener` is shell.openPath).
  function reveal({ folder } = {}) {
    const { at } = walk(['python', ...folderList(folder)], { make: true });
    const shownAs = !folder || folder === DEFAULT_FOLDER ? dir : at;
    opener(shownAs);
    return { opened: shownAs };
  }

  log(`[files] the learner's own files are in ${dir}`);
  return { dir, list, tree, newFolder, read, make, save, keep, stash, versions, version, restore, reveal };
}
