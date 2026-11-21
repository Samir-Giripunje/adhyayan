// The installed desktop app's writable course library (<home>/library, bridge/paths.mjs).
//
// The app bundle is read-only, but generating a lesson, building a course or applying a change rewrites course files
// (atlas/topics/<id>/topic.json, courses/<id>/…) and the generation queue lives next to them (desk/). So on first run
// the built-in library (courses/, atlas/, framework/, sheets/) is copied out of the bundle, and every launch after an
// update brings the copy up to date without losing the learner's own work:
//   - a file that is not in the copy yet is copied;
//   - a file the learner's generating never touched (its hash is still the one recorded when it was copied) is
//     replaced by the new built-in version;
//   - a file that changed since it was copied (a lesson written, a course changed) is kept as it is;
//   - courses/index.json and sheets/index.json, which list the courses and lists, are merged: built-in entries are
//     added, the learner's own stay.
// .library.json records the hash of every file as copied and a fingerprint of the bundle (file names, sizes and the
// app version), so a launch with nothing new costs a directory walk and no copying.
// A built-in course the learner removed in the Library (recorded in .courses.json, bridge/install.mjs) is not brought
// back: its folder, the topics only it uses and its index entries are skipped. The Library offers it again from the
// course file the app ships (packs/<id>-v<n>.adhy).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LIBRARY_DIRS } from './paths.mjs';

export const LIBRARY_FORMAT = 'adhy.library/1';
export const MERGED = new Set(['courses/index.json', 'sheets/index.json']);
const hash = (buf) => createHash('sha256').update(buf).digest('hex');

function walk(root, dir, out) {
  let names;
  try { names = readdirSync(join(root, dir), { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    if (d.name.startsWith('.')) continue;
    const rel = dir ? `${dir}/${d.name}` : d.name;
    if (d.isDirectory()) walk(root, rel, out);
    else if (d.isFile()) out.push(rel);
  }
  return out;
}

export function libraryFiles(code, dirs = LIBRARY_DIRS) {
  return dirs.flatMap((d) => walk(code, d, [])).sort();
}

// The learner's copy wins for plain values; lists are joined (theirs first); objects merge key by key.
export function mergeIndex(mine, builtIn) {
  if (Array.isArray(mine) && Array.isArray(builtIn)) return [...mine, ...builtIn.filter((x) => !mine.some((y) => JSON.stringify(y) === JSON.stringify(x)))];
  if (mine && builtIn && typeof mine === 'object' && typeof builtIn === 'object' && !Array.isArray(mine) && !Array.isArray(builtIn)) {
    const out = { ...builtIn, ...mine };
    for (const k of Object.keys(builtIn)) if (k in mine) out[k] = mergeIndex(mine[k], builtIn[k]);
    return out;
  }
  return mine === undefined ? builtIn : mine;
}

function writeAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

// The built-in courses the learner removed, and the files to skip because of them.
function removedSkips(code, to) {
  let removed = [];
  try { removed = Object.keys(JSON.parse(readFileSync(join(to, '.courses.json'), 'utf8')).removed || {}); } catch { /* none */ }
  if (!removed.length) return { removed, skip: () => false };
  const placed = (id) => { try { return Object.keys(JSON.parse(readFileSync(join(code, 'courses', id, 'course.json'), 'utf8')).placements || {}); } catch { return []; } };
  let all = [];
  try { all = JSON.parse(readFileSync(join(code, 'courses', 'index.json'), 'utf8')).courses || []; } catch { /* none */ }
  const keep = new Set(all.filter((id) => !removed.includes(id)).flatMap(placed));
  const topics = new Set(removed.flatMap(placed).filter((t) => !keep.has(t)));
  return { removed, skip: (rel) => removed.some((id) => rel.startsWith(`courses/${id}/`)) || (/^atlas\/topics\/([^/]+)\//.test(rel) && topics.has(rel.split('/')[2])) };
}

// A built-in courses/index.json without the given courses.
export function withoutCourses(index, ids) {
  if (!ids.length || !index || typeof index !== 'object') return index;
  const out = { ...index, courses: (index.courses || []).filter((x) => !ids.includes(x)) };
  for (const [k, v] of Object.entries(index)) {
    if (k === 'courses') continue;
    if (Array.isArray(v)) out[k] = v.filter((x) => !ids.includes(x));
    else if (v && typeof v === 'object') out[k] = Object.fromEntries(Object.entries(v).filter(([id]) => !ids.includes(id)));
  }
  return out;
}

// Brings `to` (the library) up to date with the built-in library in `code`. Returns what it did.
export function syncLibrary({ code, to, version = '0', log = () => {}, dirs = LIBRARY_DIRS } = {}) {
  const t0 = Date.now();
  const { removed, skip } = removedSkips(code, to);
  const files = libraryFiles(code, dirs).filter((f) => !skip(f));
  const fingerprint = hash(`${LIBRARY_FORMAT}\n${version}\n${files.map((f) => `${f}:${statSync(join(code, f)).size}`).join('\n')}`);
  const seedFile = join(to, '.library.json');
  let seed = null;
  try { seed = JSON.parse(readFileSync(seedFile, 'utf8')); } catch { /* first run */ }
  const out = { to, copied: 0, updated: 0, merged: 0, kept: 0, unchanged: 0, first: !seed, skipped: false, ms: 0 };
  if (seed?.fingerprint === fingerprint && existsSync(join(to, 'courses', 'index.json'))) { out.skipped = true; out.ms = Date.now() - t0; return out; }
  const had = seed?.files || {};
  const next = {};
  for (const rel of files) {
    const src = join(code, rel);
    const dst = join(to, ...rel.split('/'));
    let buf = readFileSync(src);
    if (rel === 'courses/index.json' && removed.length) { try { buf = Buffer.from(`${JSON.stringify(withoutCourses(JSON.parse(buf.toString('utf8')), removed), null, 2)}\n`); } catch { /* copy as is */ } }
    const h = hash(buf);
    if (!existsSync(dst)) { writeAtomic(dst, buf); next[rel] = h; out.copied++; continue; }
    const cur = hash(readFileSync(dst));
    if (cur === h) { next[rel] = h; out.unchanged++; continue; }
    if (MERGED.has(rel)) {
      let merged;
      try { merged = mergeIndex(JSON.parse(readFileSync(dst, 'utf8')), JSON.parse(buf.toString('utf8'))); } catch { merged = null; }
      if (merged) { const text = `${JSON.stringify(merged, null, 2)}\n`; writeAtomic(dst, text); next[rel] = hash(text); out.merged++; continue; }
    }
    if (had[rel] && had[rel] === cur) { writeAtomic(dst, buf); next[rel] = h; out.updated++; continue; }
    next[rel] = had[rel] || null; // the learner's version stays; remember what we last copied
    out.kept++;
  }
  // Files this app no longer ships, but an earlier one copied, are left alone: a course may still point at them.
  for (const [rel, h] of Object.entries(had)) if (!(rel in next)) next[rel] = h;
  writeAtomic(seedFile, `${JSON.stringify({ format: LIBRARY_FORMAT, version, fingerprint, synced: new Date().toISOString(), files: next }, null, 1)}\n`);
  out.ms = Date.now() - t0;
  log(`[library] ${out.first ? 'built-in courses copied to' : 'built-in courses brought up to date in'} ${to}: ${out.copied} new, ${out.updated} updated, ${out.merged} merged, ${out.kept} kept (changed here), ${out.ms} ms`);
  return out;
}
