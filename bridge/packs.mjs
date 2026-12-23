// The Library on the bridge: the courses on this computer, the course catalogue (Get and Update, bridge/catalog.mjs),
// problem lists from the catalogue, removing a course, and installing a course file from Settings → Advanced (or one
// the desktop app was asked to open). bridge/server.mjs routes /library… here behind the same token, Origin and Host
// checks as every other endpoint; no request names a path on disk.
//
// Getting or updating a course is two steps, like a course file: the file is downloaded (https, checked against the
// catalogue's sha256), read and checked in full (bridge/pack.mjs readPack) and kept in memory under a random id with a
// preview of what installing would do (bridge/install.mjs planImport); nothing is written until the page confirms
// (apply). A new course is confirmed by the page at once (Get means get); an update shows its preview first.
// Staged files expire after 30 minutes.
//
// The catalogue's revision decides an update: a revision above the installed one with different content is an update
// even when course.json kept its version (the install is then forced, and the revision is recorded in .courses.json).
//
// A content folder that is a course repository checkout (it has published.json: development with
// ../adhyayan-courses next to the app) is a working copy: the catalogue never overwrites it, and Remove is refused
// there (use git).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readPack, PackError, PACK_LIMITS, ID, sha256 } from './pack.mjs';
import { planImport, applyImport, removeCourse, listInstalled, ensureRoot, sweepStaging, readRegistry, REGISTRY } from './install.mjs';
import { downloadPack, fetchBytes } from './remote.mjs';
import { createCatalogReader, courseState, DEFAULT_CATALOG } from './catalog.mjs';

const TTL = 30 * 60e3;
const STAGED = /^imp-[a-f0-9]{16}$/;
const MAX_LIST = 4 * 1024 * 1024;

const readJson = (p, fallback = null) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; } };
function writeAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

export const isWorkingCopy = (root) => existsSync(join(root, 'published.json'));

export function createPacks({ root, code, home = null, log = () => {}, allowLocalHttp = false, validate = null, packaged = false, now = () => new Date(), catalog = null, fetchImpl, onForeign = () => {} } = {}) {
  const staged = new Map();
  let v = validate;
  const getValidate = async () => (v ||= (await import('../tools/node.mjs')).validator());
  const workingCopy = isWorkingCopy(root);
  const reader = catalog || createCatalogReader({ home: home || root, getValidate, allowLocalHttp, fetchImpl, log });
  ensureRoot(root, code);
  const swept = sweepStaging(root);
  if (swept) log(`[library] removed ${swept} unfinished install folder(s)`);

  const expire = () => { const t = Date.now(); for (const [id, s] of staged) if (t - s.at > TTL) staged.delete(id); };
  const installedRow = (id) => listInstalled(root).find((c) => c.id === id) || null;

  // The preview of a staged file; for a catalogue download the revision decides between update and same.
  function planFor(s) {
    const p = planImport(root, s.pack);
    if (!s.catalog) return p;
    const inst = installedRow(p.course);
    const out = { ...p, version: s.catalog.revision, whats_new: s.catalog.whats_new };
    if (!inst || p.action === 'install') return out;
    const rev = inst.revision ?? inst.version;
    return { ...out, from: rev, action: s.catalog.revision > rev && inst.content_sha256 !== s.pack.manifest.content_sha256 ? 'update' : 'same' };
  }

  async function stage(buf, source, extra = {}) {
    expire();
    // Its title and lessons are about to be shown: anything but the app's own catalogue counts (bridge/trust.mjs).
    if (extra.official !== true) onForeign(source === 'file' ? 'file' : 'catalogue', 'a course file', sha256(buf));
    const pack = readPack(buf, { validate: await getValidate() });
    const id = `imp-${randomBytes(8).toString('hex')}`;
    const s = { pack, source, at: Date.now(), ...extra };
    staged.set(id, s);
    const preview = planFor(s);
    log(`[library] read ${pack.manifest.course} v${pack.manifest.version} (${source}): ${preview.action}`);
    return { id, preview };
  }
  const get = (id) => {
    expire();
    if (!STAGED.test(String(id || '')) || !staged.has(id)) throw new PackError('expired', 'that course is no longer waiting to be installed; try again');
    return staged.get(id);
  };

  async function catalogFor(url, { refresh = true } = {}) {
    return reader.cachedFor(url) || (refresh ? reader.read(url) : null);
  }
  // After a download failed with `err`: when the file is gone (404) or is not the one the list describes (checksum),
  // the list read again from the network may name another file. Returns that entry, or null when there is nothing
  // new to try (another kind of failure, the list could not be read, or it still names the same file).
  async function freshEntry(err, url, pick, old) {
    if (!(err instanceof PackError) || !(err.status === 404 || err.code === 'bad_checksum')) return null;
    let entry;
    try { entry = pick(await reader.read(url, { force: true })); } catch { return null; }
    return entry && (entry.url !== old.url || entry.sha256 !== old.sha256) ? entry : null;
  }

  function listState(entry) {
    const file = join(root, 'sheets', `${entry.id}.json`);
    const listed = (readJson(join(root, 'sheets', 'index.json'), {})?.sheets || []).includes(entry.id);
    if (!listed || !existsSync(file)) return 'get';
    if (workingCopy) return 'here';
    return sha256(readFileSync(file)) === entry.sha256 ? 'current' : 'update';
  }

  return {
    root,
    workingCopy,
    reader,
    // A course file from Settings → Advanced → Install from a file.
    async stageBytes(buf, source = 'file') { return stage(buf, source); },
    // A course file the desktop app was asked to open (double-click in the file manager).
    async stageFile(path) {
      const st = statSync(path);
      if (!st.isFile()) throw new PackError('not_a_file', 'that is not a file');
      if (st.size > PACK_LIMITS.maxPack) throw new PackError('too_large', 'the file is too large');
      return stage(readFileSync(path), 'file');
    },
    preview(id) { const s = get(id); return { id, preview: planFor(s) }; },
    cancel(id) { staged.delete(id); return { ok: true }; },
    apply(id, { force = false } = {}) {
      const s = get(id);
      const plan = planFor(s);
      // A catalogue update whose course.json kept (or lowered) its version: the revision said update, so it is forced.
      const forced = force || (!!s.catalog && plan.action === 'update' && ['same', 'older'].includes(planImport(root, s.pack).action));
      const r = applyImport(root, s.pack, { force: forced, code, source: s.source, revision: s.catalog?.revision ?? null, official: s.official === true, now });
      staged.delete(id);
      const out = s.catalog ? { ...r, version: s.catalog.revision, from: plan.from, action: plan.action === 'update' ? 'update' : r.action } : r;
      log(`[library] ${r.changed ? (out.action === 'install' ? 'installed' : out.action === 'update' ? `updated ${out.from} → ${out.version}` : `replaced with v${out.version}`) : 'already installed:'} ${r.course}${r.reanchored ? ` · ${r.reanchored} patch anchor(s) moved` : ''}${r.kept.length ? ` · kept ${r.kept.length} lesson(s) written here` : ''}`);
      return out;
    },
    remove(course) {
      if (!ID.test(String(course || ''))) throw new PackError('bad_course', 'which course?');
      if (workingCopy) throw new PackError('working_copy', 'this folder is the course repository checkout; remove a course there with git');
      const r = removeCourse(root, course);
      log(`[library] removed ${course} (${r.topics} topic folder(s))`);
      return r;
    },
    list() {
      return { packaged, workingCopy, courses: listInstalled(root) };
    },

    // The catalogue with each course's state on this computer: get, update, current, or here (a working copy).
    // When it cannot be read and nothing is cached, the answer says so ({ ok: false, reason }) instead of failing: the
    // page shows a plain line with Try again.
    async catalog(url, { force = false } = {}) {
      let cat;
      try { cat = await reader.read(url, { force }); } catch (e) {
        if (!(e instanceof PackError)) throw e;
        return { ok: false, reason: e.code, error: e.message, url: reader.urlOf(url), defaultUrl: reader.defaultUrl, workingCopy, courses: [], lists: [], updates: 0 };
      }
      if (cat.url !== DEFAULT_CATALOG && (cat.courses.length || cat.lists?.length)) onForeign('catalogue', 'another catalogue address', cat.url);
      const mine = Object.fromEntries(listInstalled(root).map((c) => [c.id, c]));
      const courses = cat.courses.map((e) => ({ ...e, state: courseState(e, mine[e.id], { workingCopy }), installed: mine[e.id] ? { version: mine[e.id].version, revision: mine[e.id].revision ?? mine[e.id].version } : null }));
      const lists = (cat.lists || []).map((l) => ({ ...l, state: listState(l) }));
      return {
        ok: true, url: cat.url, defaultUrl: reader.defaultUrl, title: cat.title, generated: cat.generated, checked: cat.checked, from: cat.from, notModified: !!cat.notModified,
        stale: !!cat.stale, error: cat.error || null, workingCopy, courses, lists, updates: courses.filter((c) => c.state === 'update').length,
      };
    },
    // Get or update one course from the catalogue: download, check, stage. Returns { id, preview, entry }.
    async get(course, url) {
      if (!ID.test(String(course || ''))) throw new PackError('bad_course', 'which course?');
      if (workingCopy) throw new PackError('working_copy', 'this folder is the course repository checkout; courses here change through git, not the catalogue');
      let cat = await catalogFor(url);
      let entry = cat?.courses.find((c) => c.id === course);
      if (!entry) { cat = await reader.read(url, { force: true }); entry = cat.courses.find((c) => c.id === course); }
      if (!entry) throw new PackError('not_in_catalog', `“${course}” is not in the course catalogue`);
      // The list kept on this computer can be up to a day old, and a newer publish may have replaced the file it names.
      // Gone (404) or changed (checksum): read the list again and, when it now names another file, get that one.
      let buf;
      try { buf = await downloadPack(entry.url, entry.sha256, { allowLocalHttp, fetchImpl }); } catch (e) {
        const fresh = await freshEntry(e, url, (c) => c.courses.find((x) => x.id === course), entry);
        if (!fresh) throw e;
        entry = fresh;
        buf = await downloadPack(entry.url, entry.sha256, { allowLocalHttp, fetchImpl });
      }
      // From the address built into the app, over https, and right by its sum: what may run on this computer's Python.
      const official = reader.urlOf(url) === DEFAULT_CATALOG && entry.url.startsWith('https://');
      const r = await stage(buf, 'catalogue', { catalog: { revision: entry.version, whats_new: entry.whats_new }, official });
      if (staged.get(r.id).pack.manifest.course !== course) { staged.delete(r.id); throw new PackError('mismatch', `the catalogue's file for “${course}” holds another course; nothing was installed`); }
      return { ...r, entry: { id: entry.id, title: entry.title, version: entry.version, whats_new: entry.whats_new } };
    },
    // Get or update one problem list from the catalogue (link-only records; your attempts live in me/, untouched).
    async getList(list, url) {
      if (!ID.test(String(list || ''))) throw new PackError('bad_list', 'which problem list?');
      if (workingCopy) throw new PackError('working_copy', 'this folder is the course repository checkout; problem lists here change through git');
      const cat = await catalogFor(url);
      let entry = cat?.lists?.find((l) => l.id === list);
      if (!entry) throw new PackError('not_in_catalog', `“${list}” is not in the course catalogue`);
      const fetchList = async (e) => {
        const { buf: got } = await fetchBytes(e.url, { allowLocalHttp, max: MAX_LIST, fetchImpl, accept: 'application/json' });
        if (sha256(got) !== e.sha256) throw new PackError('bad_checksum', 'the downloaded list does not match the checksum in the catalogue; nothing was saved');
        return got;
      };
      let buf;
      try { buf = await fetchList(entry); } catch (e) {
        const fresh = await freshEntry(e, url, (c) => (c.lists || []).find((x) => x.id === list), entry);
        if (!fresh) throw e;
        entry = fresh;
        buf = await fetchList(entry);
      }
      let sheet;
      try { sheet = JSON.parse(buf.toString('utf8')); } catch { throw new PackError('bad_json', 'the problem list is not valid JSON'); }
      const errors = (await getValidate())('sheet', sheet);
      if (errors.length) throw new PackError('schema', 'the problem list is not in a format this app reads', errors.slice(0, 20));
      if (sheet.id !== list) throw new PackError('mismatch', `the file is the list “${sheet.id}”, not “${list}”`);
      const official = reader.urlOf(url) === DEFAULT_CATALOG && entry.url.startsWith('https://');
      if (official) { // noted before the file is there, so it is never served unknown
        const reg = readRegistry(root);
        reg.lists = { ...(reg.lists || {}), [list]: sha256(buf) };
        writeAtomic(join(root, REGISTRY), `${JSON.stringify(reg, null, 2)}\n`);
      } else onForeign('catalogue', 'a problem list from another address', sha256(buf));
      writeAtomic(join(root, 'sheets', `${list}.json`), buf);
      const ix = readJson(join(root, 'sheets', 'index.json'), {}) || {};
      ix.sheets = [...new Set([...(ix.sheets || []), list])];
      writeAtomic(join(root, 'sheets', 'index.json'), `${JSON.stringify(ix, null, 2)}\n`);
      log(`[library] problem list ${list} saved`);
      return { id: list, title: sheet.title, problems: (sheet.problems || []).length };
    },
  };
}
