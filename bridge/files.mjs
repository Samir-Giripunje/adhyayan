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
//   - nothing outside the folder is ever read or written: one plain name per request (app/core/files.js), no links.
import { mkdirSync, readdirSync, lstatSync, realpathSync, readFileSync, renameSync, unlinkSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { MAX_VERSIONS, MAX_FILE_BYTES, FileError, checkName, validName, fileKey } from '../app/core/files.js';

export { FileError };
export const reportsDir = (home) => join(home, 'python', 'reports');
export const versionsDir = (home) => join(home, 'python', 'versions', 'reports');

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
  const vdir = versionsDir(home);
  // What the app itself last wrote (by file key): a save over anything else keeps that other text first.
  const wrote = new Map();
  let seq = 0;

  // The folder, made if needed. A link anywhere from <home> down to it is refused: it could lead anywhere.
  function folder(path) {
    mkdirSync(path, { recursive: true });
    const inside = join(realpathSync(home), path.slice(home.length + 1));
    if (realpathSync(path) !== inside) throw new FileError('not_a_folder', `${path} is a link, so the app leaves it alone`);
    return path;
  }

  // The name as it is on disk (report.py finds Report.py), or the name asked for when there is none.
  function onDisk(name) {
    const names = readdirSync(folder(dir));
    if (names.includes(name)) return name;
    return names.find((n) => fileKey(n) === fileKey(name)) || name;
  }

  function stat(path) {
    try { return lstatSync(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }

  // { bytes, hash, mtime } or null when there is no file. A link or a folder under that name is refused.
  function load(name) {
    const real = onDisk(checkName(name));
    const path = join(dir, real);
    const st = stat(path);
    if (!st) return { name: real, path, file: null };
    if (!st.isFile()) throw new FileError('not_a_file', `${real} is not a plain file, so the app leaves it alone`);
    if (st.size > MAX_FILE_BYTES) throw new FileError('too_large', `${real} is larger than the app can open`);
    const bytes = readFileSync(path);
    return { name: real, path, file: { bytes, hash: hashOf(bytes), mtime: st.mtimeMs } };
  }

  const shown = (name, file) => {
    const text = textOf(file.bytes);
    if (text === null) throw new FileError('not_text', `${name} is not saved as UTF-8 text, so the app will not open or change it`);
    return { name, text, hash: file.hash, mtime: file.mtime };
  };

  function writeSafe(path, bytes) {
    const tmp = join(dir, `.${process.pid}-${randomBytes(4).toString('hex')}.tmp`);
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

  const versionsOf = (name) => {
    let names = [];
    try { names = readdirSync(join(vdir, fileKey(name))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return names.filter((n) => VERSION_ID.test(n)).sort().reverse();
  };

  // A copy of these bytes among the earlier versions, unless the newest one is the same text already.
  function remember(name, bytes) {
    const hash = hashOf(bytes);
    const have = versionsOf(name);
    if (have[0]?.endsWith(hash)) return false;
    const to = folder(join(vdir, fileKey(name)));
    // The counter keeps two copies of the same millisecond in the order they were made.
    const id = `${stamp(now())}-${pad(seq++ % 1000, 3)}-${hash}`;
    const fd = openSync(join(to, id), 'w');
    try { writeSync(fd, bytes, 0, bytes.length, 0); fsyncSync(fd); } finally { closeSync(fd); }
    for (const old of versionsOf(name).slice(MAX_VERSIONS)) { try { unlinkSync(join(to, old)); } catch { /* gone */ } }
    return true;
  }

  const bytesOfText = (text, old = null) => {
    if (typeof text !== 'string') throw new FileError('bad_text', 'the text of a file must be a string');
    const bom = old && old.length >= 3 && old[0] === 0xef && old[1] === 0xbb && old[2] === 0xbf;
    const bytes = Buffer.from(bom ? `\uFEFF${text}` : text, 'utf8');
    if (bytes.length > MAX_FILE_BYTES) throw new FileError('too_large', 'that is more text than the app can keep in one file');
    return bytes;
  };

  function list() {
    const out = [];
    for (const n of readdirSync(folder(dir))) {
      if (!validName(n)) continue;
      const st = stat(join(dir, n));
      if (st?.isFile()) out.push({ name: n, bytes: st.size, mtime: st.mtimeMs, hash: st.size > MAX_FILE_BYTES ? null : hashOf(readFileSync(join(dir, n))) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  function read(name) {
    const { name: real, file } = load(name);
    return file ? shown(real, file) : null;
  }

  // Makes the file from its starter, once. Answers { created, file } or, when there was a file and it is gone,
  // { created: false, file: null, gone: true } (bring it back from the versions, or ask again with `again`).
  function make(name, starter, { again = false } = {}) {
    const { name: real, path, file } = load(name);
    if (file) return { created: false, file: shown(real, file) };
    if (!again && versionsOf(real).length) return { created: false, file: null, gone: true };
    const bytes = bytesOfText(starter);
    // 'wx': if another program made it since the look above, it stays as it is.
    let fd;
    try { fd = openSync(path, 'wx'); } catch (e) { if (e.code !== 'EEXIST') throw e; return { created: false, file: read(real) }; }
    try { writeSync(fd, bytes, 0, bytes.length, 0); fsyncSync(fd); } finally { closeSync(fd); }
    wrote.set(fileKey(real), hashOf(bytes));
    remember(real, bytes);
    return { created: true, file: read(real) };
  }

  // `base`: the hash of the text the new one was made from (null: there was no file).
  function save(name, text, { base = null } = {}) {
    const { name: real, path, file } = load(name);
    if (file) shown(real, file); // not UTF-8: refused before anything is written
    const bytes = bytesOfText(text, file?.bytes);
    if (file && file.hash === hashOf(bytes)) { wrote.set(fileKey(real), file.hash); return { saved: true, hash: file.hash }; }
    if ((file?.hash ?? null) !== (base ?? null)) {
      if (file) remember(real, file.bytes);
      return { saved: false, changed: true, disk: file ? shown(real, file) : null };
    }
    if (file && wrote.get(fileKey(real)) !== file.hash) remember(real, file.bytes); // written by someone else
    const hash = writeSafe(path, bytes);
    wrote.set(fileKey(real), hash);
    return { saved: true, hash };
  }

  // At each run: a copy of the file as it is, only when it changed since the last copy.
  function keep(name) {
    const { name: real, file } = load(name);
    return { kept: file ? remember(real, file.bytes) : false };
  }

  function versions(name) {
    checkName(name);
    return versionsOf(onDisk(name)).map((id) => {
      const at = new Date(+id.slice(0, 4), +id.slice(4, 6) - 1, +id.slice(6, 8), +id.slice(9, 11), +id.slice(11, 13), +id.slice(13, 15), +id.slice(15, 18)).getTime();
      return { id, at, bytes: stat(join(vdir, fileKey(name), id))?.size ?? 0 };
    });
  }

  function versionBytes(name, id) {
    checkName(name);
    if (!VERSION_ID.test(String(id))) throw new FileError('no_version', 'there is no such earlier version');
    const path = join(folder(join(vdir, fileKey(name))), id);
    if (!stat(path)?.isFile()) throw new FileError('no_version', 'there is no such earlier version');
    return readFileSync(path);
  }
  const version = (name, id) => ({ id, text: textOf(versionBytes(name, id)) });

  // Puts an earlier version back. The present text is kept as a version first.
  function restore(name, id) {
    const bytes = versionBytes(name, id);
    const { name: real, path, file } = load(name);
    if (file) { shown(real, file); remember(real, file.bytes); }
    wrote.set(fileKey(real), writeSafe(path, bytes));
    return read(real);
  }

  // Show the folder in the Finder (in the desktop app, `opener` is shell.openPath).
  function reveal() {
    folder(dir);
    opener(dir);
    return { opened: dir };
  }

  log(`[files] the learner's own files are in ${dir}`);
  return { dir, list, read, make, save, keep, versions, version, restore, reveal };
}
