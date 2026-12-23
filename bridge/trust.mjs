// Has this copy of the app shown anything from a course that is not official? Held by the desktop app's main process
// (the page cannot reach it), read by the terminal's door (electron/terminal.mjs): once the answer is yes, a terminal
// needs the learner's own yes in a system dialog, because a script hidden in such a course could type into one.
//
// It does not try to tell a harmless course from a harmful one. It only knows what is official: a file is, when its
// bytes are the bytes an official course (or problem list) brought from the app's own catalogue. Everything else the
// app serves from the content folders counts against it: a course file opened by hand, a course built here, a file
// changed on disk. The few files the app writes itself hold only ids, dates and numbers, and pass when that is all they
// hold. The answer never goes back to no: not when the course is removed, and (with `remember`) not on the next start,
// since what such a page saved (notes, drafts) is still there.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { collectCourse, sha256 } from './pack.mjs';
import { readRegistry, REGISTRY } from './install.mjs';
import { officialCourse } from './python.mjs';
import { CONTENT_DIRS } from './paths.mjs';
import { DEFAULT_CATALOG } from './catalog.mjs';

// Written by the app, never brought by a course: allowed when every string in them is a bare id, date or number.
const BOOKKEEPING = /^(courses\/(index|index\.local|catalogue)\.json|sheets\/index\.json|courses\/[a-z0-9-]+\/reanchor\.json)$/;
// The app's own list of building jobs (its words are about courses, and what they build is checked where it lands).
const APP_STATE = /^desk\/(queue|worker)\.json$/;
const BARE = /^[A-Za-z0-9._:+\/-]{0,200}$/;
const bare = (x) => {
  if (typeof x === 'string') return BARE.test(x);
  if (x === null || typeof x !== 'object') return true;
  return Object.entries(x).every(([k, v]) => BARE.test(k) && bare(v));
};

export const contentFolder = (rel) => CONTENT_DIRS.includes(String(rel).split('/')[0].toLowerCase());

export function createTrust({ root, home, trustContent = false, remembered = null, remember = () => {}, log = () => {} }) {
  let seen = remembered && typeof remembered === 'object' ? { kind: String(remembered.kind), what: String(remembered.what), before: true } : null;
  const listeners = new Set();
  let known = null;

  const stamp = (file) => { try { const s = statSync(file); return `${s.ino}:${s.mtimeMs}:${s.size}`; } catch { return '-'; } };
  const catalogFile = join(home, 'cache', 'catalog.json');

  // path → the checksums it may have. Read again whenever the list of installed courses or the catalogue changes.
  function official() {
    const key = `${stamp(join(root, REGISTRY))} ${stamp(catalogFile)}`;
    if (known?.key === key) return known.files;
    const files = new Map();
    const add = (path, sum) => { if (!files.has(path)) files.set(path, new Set()); files.get(path).add(sum); };
    const reg = readRegistry(root);
    for (const [id, r] of Object.entries(reg.courses)) {
      if (!officialCourse({ root, home, course: id })) continue;
      if (r.files) { for (const [path, sum] of Object.entries(r.files)) add(path, sum); continue; }
      // Installed before the app noted each file: the folder as it is now must add up to the course that came.
      try {
        const { manifest } = collectCourse(root, id);
        if (manifest.content_sha256 === r.content_sha256) for (const f of manifest.files) add(f.path, f.sha256);
      } catch (e) { log(`[trust] ${id}: ${e.message}`); }
    }
    for (const [id, sum] of Object.entries(reg.lists || {})) add(`sheets/${id}.json`, sum);
    try { // problem lists saved before the app noted them
      const cache = JSON.parse(readFileSync(catalogFile, 'utf8'));
      if (cache.url === DEFAULT_CATALOG) for (const l of cache.catalog.lists || []) add(`sheets/${l.id}.json`, l.sha256);
    } catch { /* no catalogue read yet */ }
    known = { key, files };
    return files;
  }

  function note(kind, what) {
    if (trustContent || (seen && !seen.before)) return;
    const first = !seen;
    seen = { kind, what: String(what).slice(0, 120) };
    if (!first) return;
    log(`[trust] not from the app's catalogue (${kind}: ${seen.what}): a terminal now needs a yes`);
    try { remember({ kind, what: seen.what, at: new Date().toISOString() }); } catch (e) { log(`[trust] could not note it: ${e.message}`); }
    for (const f of listeners) f();
  }

  return {
    note,
    // `rel`: a file under a content folder, with forward slashes; `data`: the very bytes about to be served.
    content(rel, data) {
      if (trustContent || (seen && !seen.before)) return;
      if (APP_STATE.test(rel)) return;
      try {
        if (BOOKKEEPING.test(rel) && bare(JSON.parse(data.toString('utf8')))) return;
        if (official().get(rel)?.has(sha256(data))) return;
      } catch (e) { log(`[trust] ${rel}: ${e.message}`); }
      note('content', rel);
    },
    exposed: () => (seen ? { ...seen } : null),
    onExpose(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}
