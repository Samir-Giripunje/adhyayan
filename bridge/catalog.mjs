// The course catalogue (schemas/catalog.json, adhy.catalog/1): the list of courses the app offers to get and update,
// published by the course repository (Samir-Giripunje/adhyayan-courses) on GitHub Pages next to the course files and
// problem lists it lists. Two sides live here:
//
//   building (tools/publish.mjs): per-lesson fingerprints, the "what's new" line, and the revision rule;
//   reading (the bridge, bridge/packs.mjs): fetch, validate, cache for offline use, and when to check again.
//
// Two files, both published next to each other: catalog.json is what the app reads, and only that (no per-lesson
// fingerprints: they grow with every lesson and only the build uses them); build-state.json (schemas/build-state.json,
// adhy.build-state/1) is state for the next build: per course its revision, content checksum and lesson index.
//
// The revision rule. A catalogue entry's `version` is its revision, and it is what the app compares to decide
// "Update available". It must never go down, and it must go up whenever the course's content changes, even when the
// author forgot to bump course.json's version. The build reads the catalogue that is live now (CI fetches it from
// Pages) and, per course:
//   - not in the live catalogue (first publish): revision = course.json version;
//   - same content checksum (pack.json content_sha256) as the live entry: revision, published date and what's new
//     are carried over unchanged (rebuilding with a newer app, which only changes the file's generator note, is not
//     an update);
//   - different checksum: revision = max(live revision + 1, course.json version), published = the build's date, and
//     what's new is computed against the course's previous lesson index (previousIndex): the live build-state.json
//     entry when it describes the same revision and content as the live catalogue entry (the two files are cached
//     separately, so one can briefly be older than the other); else the live entry's own lesson_index (catalogues
//     built before build-state.json existed); else none, and the line says only "Updated", never a guessed count.
// A course dropped from published.json is kept in `retired` with its last revision, so bringing it back continues
// from there. Nothing is committed back to the repository: the live site is the state. CI refuses to build when the
// live catalogue or the live build state cannot be read for any reason other than "not there yet" (404), so a network
// blip can never restart revisions from course.json's version or produce wrong counts.
//
// The reading side checks once when the app opens and at most once a day after that (any number of screens may ask;
// the bridge answers from its cache in between), keeps the last good catalogue in <home>/cache/catalog.json for
// offline use with the response's ETag and Last-Modified, sends those back on the next read (If-None-Match,
// If-Modified-Since) so an unchanged catalogue costs a 304 and no download, accepts https only (plain http to
// 127.0.0.1 only when the caller allows it: tests), and resolves every relative url against the catalogue's own
// address. Downloads are checked against the catalogue's sha256 before they
// are opened (bridge/remote.mjs downloadPack), and the course file is then checked file by file (bridge/pack.mjs).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PackError, ID, sha256, writtenOf } from './pack.mjs';
import { imageAssets } from '../app/core/diagram.js';
import { checkUrl, fetchBytes } from './remote.mjs';

export const CATALOG_FORMAT = 'adhy.catalog/1';
export const BUILD_STATE_FORMAT = 'adhy.build-state/1';
export const DEFAULT_CATALOG = 'https://samir-giripunje.github.io/adhyayan-courses/catalog.json';
export const MAX_CATALOG = 4 * 1024 * 1024;
export const DAY = 24 * 3600e3;
// After a failed check, how long before an ordinary request tries the network again (Check now always does).
export const RETRY_MS = 5 * 60e3;

// ── Building ─────────────────────────────────────────────────────────────────────────────────────────────────────

// topic id → { sha: 16 hex of its files' checksums, written } for a course file that has been read (readPack).
export function lessonIndex(pack) {
  const out = {};
  for (const t of [...pack.manifest.topics].sort()) {
    const pre = `atlas/topics/${t}/`;
    const lines = pack.manifest.files.filter((f) => f.path.startsWith(pre)).map((f) => `${f.sha256}  ${f.path.slice(pre.length)}`);
    // a picture the lesson shows is part of the lesson: a new drawing counts as an improved lesson (none: as before)
    const sha = Object.fromEntries(pack.manifest.files.map((f) => [f.path, f.sha256]));
    for (const a of imageAssets(pack.json.get(`${pre}topic.json`) || {})) if (sha[a]) lines.push(`${sha[a]}  ../../${a}`);
    out[t] = { sha: sha256(lines.join('\n')).slice(0, 16), written: writtenOf(pack.json.get(`${pre}topic.json`)) };
  }
  return out;
}

// What changed between two lesson indexes, in the learner's terms: a lesson is "added" when it is written now and was
// not before (new, or written since), "improved" when it was written and its files changed, "removed" when it was
// written and is now gone or unwritten. Lessons that are still to be written do not count.
export function lessonChanges(before = {}, after = {}) {
  let added = 0, improved = 0, removed = 0;
  for (const [t, now] of Object.entries(after)) {
    const was = before[t];
    if (now.written && !was?.written) added++;
    else if (now.written && was?.written && now.sha !== was.sha) improved++;
  }
  for (const [t, was] of Object.entries(before)) if (was.written && !after[t]?.written) removed++;
  return { added, improved, removed };
}

const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
export function whatsNewLine(c) {
  if (c.first) return 'New course';
  const parts = [];
  if (c.added) parts.push(n(c.added, 'new lesson'));
  if (c.improved) parts.push(`${c.improved} improved`);
  if (c.removed) parts.push(`${c.removed} removed`);
  if (!parts.length) return 'Small fixes';
  return parts.join(', ').replace(/^./, (x) => x.toUpperCase());
}

// The what's-new line when the previous lesson index is not known: generic, with no counts claimed.
export const UPDATED = 'Updated';

// The lesson index a course's next revision is compared against. `entry`: the live catalogue's entry (or null);
// `state`: the live build-state.json (or null). The state's entry counts only when it describes the same revision and
// content as the catalogue entry; otherwise the entry's own lesson_index (old catalogues); otherwise null (unknown).
export function previousIndex(entry, state) {
  if (!entry) return null;
  const s = state?.courses && Object.hasOwn(state.courses, entry.id) ? state.courses[entry.id] : null;
  if (s && s.revision === entry.version && s.content_sha256 === entry.content_sha256) return s.lesson_index;
  return entry.lesson_index || null;
}

// The catalogue fields that depend on the live catalogue: version, published, whats_new, changes. `prev`: the live
// entry for this course (or null), with `lesson_index` set to previousIndex's answer (missing or null: not known);
// `retired`: its last revision if it was published once and dropped (or null); `built`: { course_version,
// content_sha256, lesson_index }; `today`: YYYY-MM-DD.
export function nextRevision(prev, built, { today, retired = null } = {}) {
  if (prev && prev.content_sha256 === built.content_sha256) {
    return { version: prev.version, published: prev.published, whats_new: prev.whats_new, changes: prev.changes };
  }
  if (!prev) {
    const changes = { first: true, added: 0, improved: 0, removed: 0 };
    const version = retired ? Math.max(retired + 1, built.course_version) : built.course_version;
    return { version, published: today, whats_new: whatsNewLine(changes), changes };
  }
  const version = Math.max(prev.version + 1, built.course_version);
  if (!prev.lesson_index) return { version, published: today, whats_new: UPDATED, changes: { first: false, added: 0, improved: 0, removed: 0 } };
  const changes = { first: false, ...lessonChanges(prev.lesson_index, built.lesson_index || {}) };
  return { version, published: today, whats_new: whatsNewLine(changes), changes };
}

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────────

// A catalogue from `url`, validated, every url made absolute against the address it was finally read from and checked
// to be https (or loopback http when allowed). Entries with a bad id or url are dropped, duplicates keep the first; a
// lesson_index (catalogues built before build-state.json) is dropped too.
export async function fetchCatalog(url, opts = {}) {
  return (await readCatalog(url, opts)).catalog;
}

// fetchCatalog with validators: { catalog, validators } or, when `validators` were sent and the server says the copy
// is current (304), { notModified: true, validators }.
export async function readCatalog(url, { validate, allowLocalHttp = false, fetchImpl, validators = null } = {}) {
  const got = await fetchBytes(url, { allowLocalHttp, max: MAX_CATALOG, fetchImpl, accept: 'application/json', validators });
  if (got.notModified) return { notModified: true, validators: got.validators };
  const { buf, url: at } = got;
  let cat;
  try { cat = JSON.parse(buf.toString('utf8')); } catch { throw new PackError('bad_catalog', 'the course catalogue is not JSON'); }
  const errors = validate('catalog', cat);
  if (errors.length) throw new PackError('bad_catalog', 'the course catalogue is not in a format this app reads', errors.slice(0, 20));
  const abs = (u) => { try { return checkUrl(new URL(u, at).href, { allowLocalHttp }).href; } catch { return null; } };
  const keep = (list) => {
    const seen = new Set();
    return (list || []).filter((x) => ID.test(x.id) && !seen.has(x.id) && seen.add(x.id)).map((x) => ({ ...x, url: abs(x.url) })).filter((x) => x.url);
  };
  return { catalog: { format: cat.format, title: cat.title, generated: cat.generated, app: cat.app || null, courses: keep(cat.courses).map(withoutIndex), lists: keep(cat.lists) }, validators: got.validators };
}
const withoutIndex = ({ lesson_index: _, ...x }) => x;

// The cached copy: { url, checked, catalog, etag?, last_modified? } (copies from before conditional reads have no
// validators, and are then read in full the next time).
function readCache(file) {
  try { const c = JSON.parse(readFileSync(file, 'utf8')); return c && c.url && c.catalog && Array.isArray(c.catalog.courses) ? c : null; } catch { return null; }
}
const str = (x) => (typeof x === 'string' && x && x.length <= 200 ? x : null);
function validatorsOf(c) {
  const etag = str(c?.etag), last = str(c?.last_modified);
  return etag || last ? { ...(etag ? { etag } : {}), ...(last ? { last_modified: last } : {}) } : null;
}
function writeCache(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data)}\n`);
  renameSync(tmp, file);
}

// The bridge's catalogue reader. `home`: the learner's folder (the cache goes in <home>/cache/catalog.json).
// `getValidate`: async () => validator. `defaultUrl`: ADHY_CATALOG or the published address.
export function createCatalogReader({ home, getValidate, allowLocalHttp = false, fetchImpl, now = () => Date.now(), log = () => {}, defaultUrl = process.env.ADHY_CATALOG || DEFAULT_CATALOG } = {}) {
  const cacheFile = join(home, 'cache', 'catalog.json');
  const checked = new Map(); // url → time of the last successful check in this launch
  const failed = new Map(); // url → time of the last failed check in this launch
  let inflight = null;

  const urlOf = (url) => String(url || '').trim() || defaultUrl;
  const fromCache = (c, extra = {}) => ({ ...c.catalog, courses: c.catalog.courses.map(withoutIndex), url: c.url, checked: c.checked, from: 'cache', ...extra });

  async function read(url, { force = false } = {}) {
    const u = urlOf(url);
    checkUrl(u, { allowLocalHttp });
    const cache = readCache(cacheFile);
    const cached = cache?.url === u ? cache : null;
    const t = now();
    const fresh = checked.has(u) && cached && t - Date.parse(cached.checked) < DAY;
    if (!force && fresh) return fromCache(cached);
    if (!force && failed.has(u) && t - failed.get(u) < RETRY_MS) {
      if (cached) return fromCache(cached, { stale: true });
      throw new PackError('offline', 'The course catalogue could not be reached.');
    }
    if (inflight?.url === u) return inflight.p;
    const p = (async () => {
      try {
        // Validators only from a readable copy of this very address; anything else reads in full.
        const sent = cached ? validatorsOf(cached) : null;
        const got = await readCatalog(u, { validate: await getValidate(), allowLocalHttp, fetchImpl, validators: sent });
        const at = new Date(now()).toISOString();
        if (got.notModified) {
          const keep = { ...sent, ...(got.validators || {}) };
          writeCache(cacheFile, { url: u, checked: at, catalog: cached.catalog, ...keep });
          checked.set(u, now());
          failed.delete(u);
          log(`[catalogue] read ${u}: 304 not modified, kept the cached copy (${cached.catalog.courses.length} course(s))`);
          return { ...fromCache({ ...cached, checked: at }), from: 'network', notModified: true };
        }
        const cat = got.catalog;
        writeCache(cacheFile, { url: u, checked: at, catalog: cat, ...(got.validators || {}) });
        checked.set(u, now());
        failed.delete(u);
        log(`[catalogue] read ${u}: ${cat.courses.length} course(s)${got.validators?.etag ? ` (ETag ${got.validators.etag})` : ''}`);
        return { ...cat, url: u, checked: at, from: 'network' };
      } catch (e) {
        failed.set(u, now());
        if (e?.code === 'bad_catalog') log(`[catalogue] ${u}: ${e.message}`);
        if (cached) return fromCache(cached, { stale: true, error: e.message });
        throw new PackError(e?.code === 'bad_catalog' ? 'bad_catalog' : 'offline', e?.code === 'bad_catalog' ? e.message : 'The course catalogue could not be reached.', [e?.message || String(e)]);
      } finally { inflight = null; }
    })();
    inflight = { url: u, p };
    return p;
  }

  // The catalogue as last read, without the network (Get and Update use the entry the learner was shown).
  function cachedFor(url) {
    const u = urlOf(url);
    const c = readCache(cacheFile);
    return c?.url === u ? fromCache(c) : null;
  }

  return { read, cachedFor, urlOf, cacheFile, defaultUrl };
}

// One catalogue course against what is installed. `installed`: listInstalled's row (or undefined). `workingCopy`: the
// content folder is a course repository checkout, which the catalogue never overwrites.
export function courseState(entry, installed, { workingCopy = false } = {}) {
  if (!installed) return 'get';
  if (workingCopy) return 'here';
  const rev = installed.revision ?? installed.version;
  const differs = !installed.content_sha256 || installed.content_sha256 !== entry.content_sha256;
  return entry.version > rev && differs ? 'update' : 'current';
}
