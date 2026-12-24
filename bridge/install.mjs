// Installing, updating and removing course files (.adhy) in a content folder (bridge/paths.mjs: the repo for
// `npm start`, <home>/library in the installed app, or ADHY_CONTENT). The pack has already been read and checked
// (bridge/pack.mjs readPack); nothing here trusts it further than that.
//
// Rules for a course id that is already installed:
//   - newer version: an update. The learner's progress (me/, keyed by course and topic ids) is untouched. The course's
//     local-only files stay: change requests (changes/), uploads, build records. A lesson the learner had written here
//     (status past "stub") is kept when the new version only has it as a stub. Lesson patches anchored to a block
//     the new lesson no longer has are re-anchored: reanchor.json maps every vanished block to the nearest one that
//     survives (same beat and position, else the closest earlier block), and the lesson page applies it (app/core/
//     migrate.js reanchorBlock). Topics the new version dropped stop showing; their files stay on disk.
//   - same version: nothing to do (unless forced).
//   - older version: refused unless forced.
// A topic id another installed course also uses, with different content, is refused with the course's name: topic
// ids are global (atlas/topics/<id>) and the learner's progress is keyed by them, so renaming one would cut it off
// from that progress, and overwriting would change the other course. Identical topics are simply shared.
//
// Writing: everything goes into a staging folder inside the content folder first (same disk, so renames are atomic),
// then each folder is swapped in with a rename (the old one moved aside), and rolled back if any rename fails;
// courses/index.json is written last, atomically. .courses.json records what was installed from where, with the
// catalogue revision and the content checksum (bridge/catalog.mjs compares those to offer an update).
//
// Pictures (atlas/assets/…, bridge/pack.mjs) are shared by name across courses like topics: each one in the file is
// swapped in with the folders. One another installed course shows, with different bytes, is refused like a topic.
// Removing a course removes the pictures only its lessons showed. A file made before pictures travelled has none, and
// installs exactly as before.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PackError, filesUnder, readIndexFile, sha256, ruleFor, writtenOf, assetsOf, ASSET } from './pack.mjs';
import { lessonBeats } from '../app/core/lesson.js';
import { cellSig } from '../app/core/cell.js';

export const REGISTRY = '.courses.json';
// Kept from the installed course folder on an update: never in a course file, so the new version cannot bring them.
const LOCAL_ONLY = [/^changes\//, /^uploads\//, /^runs\//, /^findings\//, /^reanchor\.json$/];

function writeAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}
const readJson = (p, fallback = null) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; } };
const writeJson = (p, x) => writeAtomic(p, `${JSON.stringify(x, null, 2)}\n`);

export function readRegistry(root) {
  const r = readJson(join(root, REGISTRY), null);
  return { format: 'adhy.installed/1', courses: {}, removed: {}, ...(r && typeof r === 'object' ? r : {}) };
}
const writeRegistry = (root, r) => writeJson(join(root, REGISTRY), r);

// A content folder needs the folders courses live in, a course list and a problem-list list. A fresh library has no courses: they come from
// the course catalogue (bridge/catalog.mjs). framework/ is engine configuration and is read from the code folder.
// A folder other than the code folder also gets an empty sketch list for the goal box (courses/catalogue.json).
export function ensureRoot(root, code) {
  mkdirSync(join(root, 'courses'), { recursive: true });
  mkdirSync(join(root, 'atlas', 'topics'), { recursive: true });
  const other = code && join(root, '.') !== join(code, '.');
  if (!existsSync(join(root, 'courses', 'index.json'))) writeJson(join(root, 'courses', 'index.json'), { courses: [] });
  if (!existsSync(join(root, 'sheets', 'index.json'))) writeJson(join(root, 'sheets', 'index.json'), { sheets: [] });
  if (other && !existsSync(join(root, 'courses', 'catalogue.json'))) writeJson(join(root, 'courses', 'catalogue.json'), { sketches: [] });
}

export const installedIds = (root) => (readIndexFile(root).courses || []).filter((id) => existsSync(join(root, 'courses', id, 'course.json')));
const placementsOf = (root, id) => Object.keys(readJson(join(root, 'courses', id, 'course.json'), {})?.placements || {});

// topic id → the installed courses (other than `except`) that place it.
export function topicOwners(root, except = null) {
  const owners = new Map();
  for (const id of installedIds(root)) {
    if (id === except) continue;
    for (const t of placementsOf(root, id)) owners.set(t, [...(owners.get(t) || []), id]);
  }
  return owners;
}

// picture path → the installed courses (other than `except`) whose lessons show it.
export function assetOwners(root, except = null) {
  const owners = new Map();
  for (const id of installedIds(root)) {
    if (id === except) continue;
    for (const a of assetsOf(placementsOf(root, id).map((t) => readJson(join(root, 'atlas', 'topics', t, 'topic.json'))))) owners.set(a, [...(owners.get(a) || []), id]);
  }
  return owners;
}
const packAssets = (pack) => pack.manifest.files.filter((f) => ruleFor(f.path, pack.manifest.course, new Set(pack.manifest.topics)) === ASSET);
const fileOf = (root, path) => join(root, ...path.split('/'));
const localSha = (file) => { try { return sha256(readFileSync(file)); } catch { return null; } };

const topicRel = (t) => `atlas/topics/${t}/`;
function localDigest(root, t, course, topics) {
  const dir = join(root, 'atlas', 'topics', t);
  if (!existsSync(dir)) return null;
  return sha256(filesUnder(dir, '').filter((rel) => ruleFor(`${topicRel(t)}${rel}`, course, topics) !== undefined).map((rel) => `${sha256(readFileSync(join(dir, rel)))}  ${rel}`).join('\n'));
}
function packDigest(pack, t) {
  const pre = topicRel(t);
  return sha256(pack.manifest.files.filter((f) => f.path.startsWith(pre)).map((f) => `${f.sha256}  ${f.path.slice(pre.length)}`).join('\n'));
}
const titleOf = (topic, t) => topic?.title || t;

// What importing `pack` into `root` would do, without writing anything.
export function planImport(root, pack) {
  const m = pack.manifest;
  const id = m.course;
  const cdir = join(root, 'courses', id);
  const old = readJson(join(cdir, 'course.json'));
  const listed = (readIndexFile(root).courses || []).includes(id);
  const installed = !!old && listed;
  const action = !installed ? 'install' : m.version > old.version ? 'update' : m.version === old.version ? 'same' : 'older';
  const topics = new Set(m.topics);
  const incoming = (t) => pack.json.get(`atlas/topics/${t}/topic.json`);
  const local = (t) => readJson(join(root, 'atlas', 'topics', t, 'topic.json'));
  const oldTopics = installed ? Object.keys(old.placements || {}) : [];
  const owners = topicOwners(root, id);
  const conflicts = [];
  const kept = [];
  const lessons = { added: [], changed: [], removed: [] };
  for (const t of m.topics) {
    const mine = localDigest(root, t, id, topics);
    const same = mine === packDigest(pack, t);
    if (mine && !same && owners.has(t)) conflicts.push({ topic: t, title: titleOf(incoming(t), t), courses: owners.get(t) });
    if (!installed) continue;
    if (!oldTopics.includes(t)) lessons.added.push({ id: t, title: titleOf(incoming(t), t) });
    else if (!same) {
      if (writtenOf(local(t)) && !writtenOf(incoming(t)) && !owners.has(t)) kept.push({ id: t, title: titleOf(local(t), t) });
      else lessons.changed.push({ id: t, title: titleOf(incoming(t), t) });
    }
  }
  for (const t of oldTopics) if (!topics.has(t)) lessons.removed.push({ id: t, title: titleOf(local(t), t) });
  const assets = packAssets(pack);
  const assetConflicts = [];
  if (assets.length) {
    const shared = assetOwners(root, id);
    for (const f of assets) {
      const mine = localSha(fileOf(root, f.path));
      if (mine && mine !== f.sha256 && shared.has(f.path)) assetConflicts.push({ asset: f.path, courses: shared.get(f.path) });
    }
  }
  return {
    course: id, title: m.title, version: m.version, from: installed ? old.version : null, action,
    lessons, kept, conflicts, asset_conflicts: assetConflicts, assets: assets.length, topics: m.topics.length, written: m.lessons.written, files: m.files.length, size: m.size,
    summary: m.summary || '', sha256: pack.sha256, left_out: m.left_out || {},
  };
}

// Old block id → new block id, for the blocks of `before` that `after` no longer has (same beat and position, else the
// nearest earlier block that survives, else the first block).
export function blockMap(before, after) {
  const order = (t) => lessonBeats(t || {}).flatMap((b) => b.blocks.map((x, i) => ({ id: x.id, beat: b.id, i })));
  const was = order(before), now = order(after);
  const ids = new Set(now.map((x) => x.id));
  const byBeat = {};
  for (const x of now) (byBeat[x.beat] ||= []).push(x.id);
  const out = {};
  if (!now.length) return out;
  was.forEach((x, k) => {
    if (ids.has(x.id)) return;
    const same = byBeat[x.beat];
    if (same) { out[x.id] = same[Math.min(x.i, same.length - 1)]; return; }
    for (let j = k - 1; j >= 0; j--) if (ids.has(was[j].id)) { out[x.id] = was[j].id; return; }
    out[x.id] = now[0].id;
  });
  return out;
}

// A code cell whose starter is the same but whose check changed: the signatures the learner's saved code may carry, so
// that the lesson page gives the code back instead of the starter (app/views/screens.js restoreScreens).
export function carriedCells(prev, before, after) {
  const cells = (t) => new Map((t.screens || []).flatMap((s) => s.blocks || []).filter((b) => b.type === 'code_cell' && b.id).map((b) => [b.id, b]));
  const was = cells(before), out = {};
  for (const [id, b] of cells(after)) {
    const old = was.get(id);
    if (!old || old.code !== b.code || b.readonly) continue;
    const sigs = [...new Set([...(prev?.[id] || []), cellSig(old)])].filter((x) => x !== cellSig(b));
    if (sigs.length) out[id] = sigs;
  }
  return out;
}

function nextReanchor(prev, course, from, to, maps, topicsAfter, carried) {
  const blocks = { ...(prev?.blocks || {}) };
  for (const [t, map] of Object.entries(maps)) {
    const cur = { ...(blocks[t] || {}) };
    for (const [k, v] of Object.entries(cur)) if (map[v]) cur[k] = map[v]; // an earlier target that vanished too
    Object.assign(cur, map);
    for (const k of Object.keys(cur)) if (topicsAfter[t] && !topicsAfter[t].has(cur[k])) delete cur[k];
    if (Object.keys(cur).length) blocks[t] = cur; else delete blocks[t];
  }
  const cells = { ...(prev?.cells || {}) };
  for (const [t, c] of Object.entries(carried)) if (Object.keys(c).length) cells[t] = c; else delete cells[t];
  return { schema: 'adhy.reanchor/1', course, updates: [...(prev?.updates || []), { from, to }], blocks, ...(Object.keys(cells).length ? { cells } : {}) };
}

const swapIn = (moves, from, to, trash) => {
  if (existsSync(to)) { mkdirSync(dirname(trash), { recursive: true }); renameSync(to, trash); moves.push([trash, to]); }
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
  moves.push([to, null]);
};
function rollback(moves) {
  for (const [a, b] of moves.reverse()) {
    try { if (b === null) rmSync(a, { recursive: true, force: true }); else renameSync(a, b); } catch { /* best effort */ }
  }
}

function registerIndex(root, id, entry, { reanchor }) {
  const index = readIndexFile(root);
  const toggle = (key, on) => { const list = (index[key] || []).filter((x) => x !== id); if (on) list.push(id); if (list.length || index[key]) index[key] = list; };
  index.courses = [...new Set([...(index.courses || []), id])];
  index.sections = { ...(index.sections || {}) };
  if (entry.sections.length) index.sections[id] = entry.sections; else delete index.sections[id];
  toggle('practice', entry.practice);
  toggle('forecast', entry.forecast);
  toggle('migrated', entry.migrated);
  toggle('reanchor', reanchor);
  if (entry.findings != null || index.findings?.[id] != null) { index.findings = { ...(index.findings || {}) }; if (entry.findings != null) index.findings[id] = entry.findings; else delete index.findings[id]; }
  if (entry.probe_pools.length || index.probe_pools?.[id]) { index.probe_pools = { ...(index.probe_pools || {}) }; if (entry.probe_pools.length) index.probe_pools[id] = entry.probe_pools; else delete index.probe_pools[id]; }
  writeJson(join(root, 'courses', 'index.json'), index);
}

function unregisterIndex(root, id) {
  const index = readIndexFile(root);
  index.courses = (index.courses || []).filter((x) => x !== id);
  for (const k of ['practice', 'forecast', 'migrated', 'reanchor']) if (Array.isArray(index[k])) index[k] = index[k].filter((x) => x !== id);
  for (const k of ['sections', 'findings', 'probe_pools']) if (index[k] && typeof index[k] === 'object') { const { [id]: _, ...rest } = index[k]; index[k] = rest; }
  writeJson(join(root, 'courses', 'index.json'), index);
}

// Installs or updates. `force`: also take the same or an older version. `source`: where the file came from (shown in
// the Library). Returns what was done (plan + reanchored).
export function applyImport(root, pack, { force = false, code = null, source = 'file', revision = null, official = false, now = () => new Date() } = {}) {
  ensureRoot(root, code);
  const plan = planImport(root, pack);
  if (plan.conflicts.length) {
    const c = plan.conflicts[0];
    throw new PackError('topic_conflict', `“${plan.title}” has a lesson (“${c.title}”, id ${c.topic}) that the installed course “${c.courses.join('”, “')}” also uses, with different content. Remove that course first, or ask for a version of this course with its own lesson ids.`, plan.conflicts.map((x) => `${x.topic}: also in ${x.courses.join(', ')}`));
  }
  if (plan.asset_conflicts.length) {
    const c = plan.asset_conflicts[0];
    throw new PackError('topic_conflict', `“${plan.title}” has a picture (${c.asset}) that the installed course “${c.courses.join('”, “')}” also shows, with different content. Remove that course first, or ask for a version of this course with its own picture names.`, plan.asset_conflicts.map((x) => `${x.asset}: also in ${x.courses.join(', ')}`));
  }
  if (plan.action === 'same' && !force) return { ...plan, changed: false };
  if (plan.action === 'older' && !force) throw new PackError('older', `version ${plan.version} is older than the installed version ${plan.from}; nothing was changed`);
  const id = plan.course;
  const cdir = join(root, 'courses', id);
  const stage = mkdtempSync(join(root, '.adhy-import-'));
  const trash = mkdtempSync(join(root, '.adhy-old-'));
  const moves = [];
  try {
    const keep = new Set(plan.kept.map((k) => k.id));
    const write = (rel, data) => { const p = join(stage, ...rel.split('/')); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
    for (const [path, data] of pack.files) {
      const m = /^atlas\/topics\/([^/]+)\//.exec(path);
      if (m && keep.has(m[1])) continue;
      write(path, data);
    }
    // The installed course's local-only files come along.
    if (existsSync(cdir)) {
      for (const rel of filesUnder(cdir, '')) {
        if (!LOCAL_ONLY.some((re) => re.test(rel)) || pack.files.has(`courses/${id}/${rel}`)) continue;
        if (rel === 'reanchor.json') continue;
        write(`courses/${id}/${rel}`, readFileSync(join(cdir, rel)));
      }
    }
    // Lesson patches on blocks the new lessons no longer have: map them to the nearest surviving block.
    let reanchor = existsSync(join(cdir, 'reanchor.json')) ? readJson(join(cdir, 'reanchor.json')) : null;
    if (plan.action !== 'install') {
      const maps = {}, after = {}, carried = {};
      for (const c of plan.lessons.changed) {
        const before = readJson(join(root, 'atlas', 'topics', c.id, 'topic.json'));
        const next = pack.json.get(`atlas/topics/${c.id}/topic.json`);
        const map = blockMap(before, next);
        carried[c.id] = carriedCells(reanchor?.cells?.[c.id], before, next);
        after[c.id] = new Set(lessonBeats(next).flatMap((b) => b.blocks.map((x) => x.id)));
        if (Object.keys(map).length || reanchor?.blocks?.[c.id]) maps[c.id] = map;
      }
      if (Object.keys(maps).length || Object.values(carried).some((x) => Object.keys(x).length) || reanchor) reanchor = nextReanchor(reanchor, id, plan.from, plan.version, maps, after, carried);
    }
    if (reanchor && (Object.keys(reanchor.blocks).length || reanchor.cells)) write(`courses/${id}/reanchor.json`, `${JSON.stringify(reanchor, null, 2)}\n`);
    else reanchor = null;
    // Swap the folders in.
    swapIn(moves, join(stage, 'courses', id), cdir, join(trash, 'course'));
    for (const t of pack.manifest.topics) {
      if (keep.has(t)) continue;
      swapIn(moves, join(stage, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), join(trash, 'topics', t));
    }
    for (const f of packAssets(pack)) swapIn(moves, fileOf(stage, f.path), fileOf(root, f.path), fileOf(trash, f.path));
    registerIndex(root, id, pack.manifest.index, { reanchor: !!reanchor });
    const reg = readRegistry(root);
    reg.courses[id] = { version: plan.version, ...(revision != null ? { revision } : {}), sha256: pack.sha256, content_sha256: pack.manifest.content_sha256, source, ...(official ? { official: true, files: Object.fromEntries(pack.manifest.files.map((x) => [x.path, x.sha256])) } : {}), installed: now().toISOString() };
    delete reg.removed[id];
    writeRegistry(root, reg);
    return { ...plan, changed: true, reanchored: reanchor ? Object.values(reanchor.blocks).reduce((a, m) => a + Object.keys(m).length, 0) : 0 };
  } catch (e) {
    rollback(moves);
    throw e;
  } finally {
    rmSync(stage, { recursive: true, force: true });
    rmSync(trash, { recursive: true, force: true });
  }
}

// Removes an installed course: its folder and the topics no other installed course uses. The learner's progress
// stays in me/ and shows again if the course is installed again.
export function removeCourse(root, id) {
  if (!installedIds(root).includes(id)) throw new PackError('not_installed', `“${id}” is not installed`);
  const owners = topicOwners(root, id);
  const only = placementsOf(root, id).filter((t) => !owners.has(t));
  const shared = assetOwners(root, id);
  const pictures = assetsOf(placementsOf(root, id).map((t) => readJson(join(root, 'atlas', 'topics', t, 'topic.json')))).filter((a) => !shared.has(a) && existsSync(fileOf(root, a)));
  const trash = mkdtempSync(join(root, '.adhy-old-'));
  try {
    unregisterIndex(root, id);
    renameSync(join(root, 'courses', id), join(trash, 'course'));
    mkdirSync(join(trash, 'topics'), { recursive: true });
    for (const t of only) { const d = join(root, 'atlas', 'topics', t); if (existsSync(d)) renameSync(d, join(trash, 'topics', t)); }
    for (const a of pictures) { const to = fileOf(trash, a); mkdirSync(dirname(to), { recursive: true }); renameSync(fileOf(root, a), to); }
    const reg = readRegistry(root);
    delete reg.courses[id];
    writeRegistry(root, reg);
    return { course: id, topics: only.length, assets: pictures.length };
  } finally { rmSync(trash, { recursive: true, force: true }); }
}

function sizeOf(dir) {
  let n = 0;
  for (const rel of filesUnder(dir, '')) { try { n += statSync(join(dir, rel)).size; } catch { /* gone */ } }
  return n;
}

// The installed courses, for the Library.
export function listInstalled(root) {
  const reg = readRegistry(root);
  return installedIds(root).map((id) => {
    const course = readJson(join(root, 'courses', id, 'course.json'), {});
    const topics = Object.keys(course.placements || {});
    const owners = topicOwners(root, id);
    let written = 0, size = sizeOf(join(root, 'courses', id));
    for (const t of topics) {
      if (writtenOf(readJson(join(root, 'atlas', 'topics', t, 'topic.json')))) written++;
      if (!owners.has(t)) size += sizeOf(join(root, 'atlas', 'topics', t));
    }
    let updated = reg.courses[id]?.installed || null;
    if (!updated) { try { updated = statSync(join(root, 'courses', id, 'course.json')).mtime.toISOString(); } catch { /* none */ } }
    const r = reg.courses[id];
    // The catalogue revision and content checksum this course was installed at (a course installed by an older app, or
    // made here, has neither: its course.json version stands in for the revision).
    const same = r && r.version === (course.version || 1);
    return { id, title: course.title || id, version: course.version || 1, revision: same ? r.revision ?? null : null, content_sha256: same ? r.content_sha256 || null : null, size, lessons: { written, total: topics.length }, updated, source: r?.source || 'here' };
  });
}

// Staging folders left by a crash (the import never finished): removed at start-up.
export function sweepStaging(root) {
  let names = [];
  try { names = readdirSync(root); } catch { return 0; }
  const old = names.filter((n) => /^\.adhy-(import|old)-/.test(n));
  for (const n of old) rmSync(join(root, n), { recursive: true, force: true });
  return old.length;
}
