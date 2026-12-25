// Course files (.adhy): one course, packed to share. The format, how one is made from a content folder, and how an
// untrusted one is read and checked. Installing it is bridge/install.mjs; the bridge endpoints are bridge/packs.mjs.
//
// A .adhy file is a zip (bridge/zip.mjs) holding:
//   pack.json                      the manifest (schemas/pack.json, adhy.pack/1): format, course id, title, version,
//                                  created, generator, the app version it needs, the course's topic ids, its entries
//                                  for courses/index.json, every file with its size and SHA-256, the total size and a
//                                  SHA-256 of the file list
//   courses/<id>/…                 the course folder
//   atlas/topics/<topic>/…         every topic the course places
//   atlas/assets/…                 the pictures those topics' image diagrams show (app/core/diagram.js imageAssets), and
//                                  only those: each a .png, .jpg, .webp or .svg file of at most 2 MB whose bytes are
//                                  what its name says (an SVG with no script, event handler, foreignObject or outside
//                                  link). A file with pictures needs app 0.3.1; one without (every older file) reads
//                                  and installs as before.
// Nothing from me/ (no progress, notes or doubts) and nothing private: no change requests (changes/, which can hold
// the learner's uploaded files), no uploads, no build records other than the one the app reads (runs/architect-1.json,
// and the findings file courses/index.json points at), no section that courses/index.json does not list (sections
// registered only in the gitignored courses/index.local.json stay on this computer; index.local.json itself is never
// read here), and no question-bank set whose questions are not the course's own to share:
//   - a set from the learner's own file (`source.kind: own-file`), always;
//   - a set from a third-party publisher (`source.kind: public`: a sample paper, a prep site), unless its source says
//     `redistribute: true` (the publisher's licence or written permission allows sharing the full questions). A link
//     and attribution are not permission: such sets stay where they were added and are left out of course files and
//     the catalogue, counted as "third-party question sets".
// Only the file kinds listed below are packed (JSON, and the pictures above), and an importer accepts nothing else.
//
// Deterministic: files in path order after pack.json, fixed zip timestamps, `created` taken from the course's own
// files (the newest date they record), never from the clock. The same course gives the same bytes.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { writeZip, readZip, ZipError, DEFAULT_LIMITS } from './zip.mjs';
import { isFlow } from '../app/core/lesson.js';
import { imageAssets, IMAGE_MAX_BYTES, ASSET_PATH } from '../app/core/diagram.js';

export const PACK_FORMAT = 'adhy.pack/1';
export const INDEX_FORMAT = 'adhy.pack-index/1';
export const PACK_EXT = '.adhy';
export const PACK_MIME = 'application/x-adhyayan-course';
// A course file is at most 128 MB, unpacks to at most 256 MB in at most 5000 files of at most 32 MB each.
export const PACK_LIMITS = { ...DEFAULT_LIMITS, maxPack: 128 * 1024 * 1024 };
export const ID = /^[a-z0-9][a-z0-9-]*$/;
const NUM = '[0-9]+';
const SEG = '[a-z0-9][a-z0-9-]*';

// The app version a course file needs: flow lessons (hook, steps, turns, recap) first show in 0.2.0; a course with
// none of them still opens in 0.1.0. Pictures carried in the file (atlas/assets/), and the code block options of 0.3.1
// (needs031App), first show in 0.3.1. Unit tests that say what they wait for, projects with an answer, given files and
// the other additions of the learner path (needs040App) first show in 0.4.0, the lesson desk (needs050App) in 0.5.0,
// the tools that draw what System Design talks about (needs070App) in 0.7.0.
export const NEEDS_APP = { base: '0.1.0', flow: '0.2.0', screens: '0.3.0', assets: '0.3.1', path: '0.4.0', desk: '0.5.0', tools: '0.7.0' };
// Anything added for the learner-first lessons: a screen lesson, a code cell, a stepped picture with pauses, the
// traceback picture, fault toggles, the queue and ring widgets, typed or open turns, system tabs, carried answers.
const SCREENS_MARKS = [/"screens"\s*:/, /"type"\s*:\s*"(code_cell|systems|carried|paper)"/, /"pauses"\s*:/, /"kind"\s*:\s*"traceback"/,
  /"faults"\s*:/, /"widget"\s*:\s*"(queue-sim|hash-ring|quorum-boxes|near-cells|shard-boxes|rows|lanes)"/, /"typed"\s*:\s*true/, /"form"\s*:\s*"open"/];
export function needsScreensApp(t) {
  if (!t || typeof t !== 'object') return false;
  const text = JSON.stringify(t);
  return SCREENS_MARKS.some((re) => re.test(text));
}
// A field only 0.3.1 reads (an older app's schema refuses the lesson): a code block or cell that shows whitespace, a
// code block that starts collapsed.
const MARKS_031 = [/"show_whitespace"\s*:/, /"collapsed"\s*:\s*true/];
export function needs031App(t) {
  if (!t || typeof t !== 'object') return false;
  const text = JSON.stringify(t);
  return MARKS_031.some((re) => re.test(text));
}
// A field only 0.4.0 reads, in any file of a course (an older app's schema refuses the whole course file). `schema` is
// the file's (ruleFor): a lesson, its questions, or a unit page.
const GIVEN = (x) => Array.isArray(x.given) && x.given.some((g) => g?.note_md != null);
const ITEM_040 = (it) => !!it && (it.pick != null || it.run != null || GIVEN(it) || Array.isArray(it.answer?.accept) || (typeof it.file === 'string' && it.file.includes('/')));
const holds = (x, test) => !!x && typeof x === 'object' && ((!Array.isArray(x) && test(x)) || Object.values(x).some((v) => holds(v, test)));
export function needs040App(schema, data) {
  if (!data || typeof data !== 'object') return false;
  if (schema === 'items') return Array.isArray(data) && data.some(ITEM_040);
  if (schema === 'unit') return ['title', 'answer_md', 'closing_md', 'checklist', 'done_md', 'files', 'terminal'].some((k) => data.capstone?.[k] != null);
  if (schema !== 'topic') return false;
  if (data.unit_test != null || data.edition != null) return true;
  if ((data.screens || []).some((s) => (s?.blocks || []).length > 4 || (s?.blocks || []).some((b) => (b?.block?.type ?? b?.type) === 'prose'))) return true;
  if ((data.screens || []).some((s) => s?.terminal != null || s?.files != null || (s?.blocks || []).some((b) => b?.send != null))) return true;
  return holds(data, (x) => GIVEN(x) || x.hide_type != null || (Array.isArray(x.steps) && Array.isArray(x.order))
    || (x.type === 'code_cell' && Array.isArray(x.check?.errors)));
}
// A field or block only 0.5.0 reads (the released 0.4.0's schemas refuse the whole course file): the lesson desk. Screens
// with files or a terminal, send buttons, a code block's `kind` and `name`, >>> and endless cells, `mine`, steps, notes
// and typed lines, more than four blocks besides text, an earlier
// screen's picture shown again (`beside`); a unit's `page`, its lessons' `line`, a project's files, terminal
// and last sentence.
const DESK_BLOCK = (b) => !!b && typeof b === 'object' && (b.type === 'steps' || b.send != null || b.terminal != null || b.after_guess != null
  || (b.type === 'code' && (b.kind != null || b.name != null))
  || (b.type === 'code_cell' && (b.mine != null || b.prompt != null || b.endless != null || b.check?.notes != null || b.check?.typed != null)));
export function needs050App(schema, data) {
  if (!data || typeof data !== 'object') return false;
  if (schema === 'unit') return data.page != null || (data.topics || []).some((t) => t?.line != null) || ['done_md', 'files', 'terminal'].some((k) => data.capstone?.[k] != null);
  if (schema !== 'topic') return false;
  if ([...(data.screens || []), ...(data.flow || [])].some((s) => s?.beside != null)) return true;
  if ((data.screens || []).some((s) => s?.files != null || s?.terminal != null || (s?.blocks || []).filter((b) => (b?.type ?? b?.block?.type) !== 'prose').length > 4 || (s?.blocks || []).length > 9)) return true;
  return holds(data.screens || [], DESK_BLOCK) || holds(data.parts || [], DESK_BLOCK);
}
// A field or block only 0.7.0 reads: a sheet of paper (and the lines a later screen lights, `lit`), records in an order
// (`rows`), clocks side by side (`lanes`), anything that waits for its screen's question (`opens`), the chart's new
// settings and longer lines, and a plot that counts in whole steps.
const CHART_070 = (c) => c.kind === 'chart' && !!c.spec && (['markers', 'stacked', 'total', 'rest', 'scale', 'lying'].some((k) => c.spec[k] != null)
  || (c.spec.series || []).some((x) => x?.before != null || (x?.values || x?.points || []).length > 24));
export function needs070App(schema, data) {
  if (!data || typeof data !== 'object') return false;
  if (schema === 'topic' && [...(data.screens || []), ...(data.flow || [])].some((s) => s?.lit != null)) return true;
  return holds(data, (x) => x.type === 'paper' || x.opens === 'answered' || x.sign_opens === 'answered'
    || (x.type === 'visual' && (x.widget === 'rows' || x.widget === 'lanes' || (x.widget === 'plot' && x.params?.x?.step != null)))
    || CHART_070(x));
}
// Any field or block only the flow format has: a flow, a hook, a recap ask or points, a turn or remember block.
export function needsFlowApp(t) {
  if (!t || typeof t !== 'object') return false;
  if (isFlow(t) || t.hook != null || t.recap?.ask != null || t.recap?.points != null) return true;
  return (t.parts || []).some((p) => (p?.beats || []).some((b) => (b?.blocks || []).some((x) => ['turn', 'remember'].includes(x?.block?.type))));
}

export class PackError extends Error {
  constructor(code, message, details = []) { super(message); this.code = code; this.details = details; }
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const CODE = new URL('../', import.meta.url);
export function appVersion() {
  try { return JSON.parse(readFileSync(new URL('package.json', CODE), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}
export function newerThan(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

// What a course folder may hold, with each file's schema (null: JSON, no schema of its own).
const COURSE_RULES = [
  ['course.json', 'course'], ['course-pass.json', 'course-pass'], ['sources.json', 'sources'], ['intent.json', 'intent'],
  ['candidates.json', 'candidates'], ['sketch.json', 'sketch'], ['forecast.json', 'forecast'], ['forecast-grid.json', 'forecast-grid'],
  ['practice.json', 'practice'], ['author-fixes.json', null], [`architect/${SEG}\\.json`, 'architect'], [`units/${SEG}\\.lab\\.json`, 'lab'],
  [`units/${SEG}\\.json`, 'unit'], [`sections/${SEG}\\.json`, 'section'], [`migrations/${NUM}\\.json`, 'migration'], [`findings/${NUM}\\.json`, 'findings'],
  [`diffs/${NUM}\\.json`, 'diff'], ['runs/architect-1\\.json', null],
].map(([re, schema]) => [new RegExp(`^${re.replace(/(?<!\\)\.json/g, '\\.json')}$`), schema]);
const TOPIC_RULES = [['topic.json', 'topic'], ['items.json', 'items'], ['placement.json', 'items'], [`sealed/[A-Za-z0-9][A-Za-z0-9_-]*\\.json`, 'items'], ['verify.json', null], ['held-out.json', null]]
  .map(([re, schema]) => [new RegExp(`^${re.replace(/(?<!\\)\.json/g, '\\.json')}$`), schema]);

// The schema of a file at `path` inside a pack for `course` with `topics`, null for JSON without one, 'asset' for a
// picture (not JSON), undefined when the path is not allowed at all.
export const ASSET = 'asset';
export function ruleFor(path, course, topics) {
  if (ASSET_PATH.test(path)) return ASSET;
  const c = `courses/${course}/`;
  if (path.startsWith(c)) { const r = COURSE_RULES.find(([re]) => re.test(path.slice(c.length))); return r ? r[1] : undefined; }
  const m = /^atlas\/topics\/([a-z0-9][a-z0-9-]*)\/(.+)$/.exec(path);
  if (m && topics.has(m[1])) { const r = TOPIC_RULES.find(([re]) => re.test(m[2])); return r ? r[1] : undefined; }
  return undefined;
}

// Left out of a course file, and why (counted in the manifest, never named).
const PRIVATE = [
  [/^changes\//, 'change requests'],
  [/^uploads\//, 'uploads'],
  [/^runs\/(?!architect-1\.json$)/, 'build records'],
  [/^reanchor\.json$/, 'build records'],
];

function walk(root, dir, out = []) {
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
export const filesUnder = (root, dir) => walk(root, dir).sort();

export function readIndexFile(root) {
  try { return JSON.parse(readFileSync(join(root, 'courses', 'index.json'), 'utf8')); } catch { return { courses: [] }; }
}

// A question-bank section without the sets `drop(set)` picks (and their questions); null when nothing is left. Other
// sections come back unchanged.
function withoutSets(section, drop) {
  if (!Array.isArray(section?.sets)) return { section, removed: 0 };
  const gone = new Set(section.sets.filter(drop).map((s) => s.id));
  if (!gone.size) return { section, removed: 0 };
  const sets = section.sets.filter((s) => !gone.has(s.id));
  if (!sets.length) return { section: null, removed: gone.size };
  return { section: { ...section, sets, questions: (section.questions || []).filter((q) => !gone.has(q.set)) }, removed: gone.size };
}
export const ownFileSet = (set) => set?.source?.kind === 'own-file';
// Third-party: from a publisher other than the course itself, with no permission to share the questions.
export const thirdPartySet = (set) => set?.source?.kind === 'public' && set.source.redistribute !== true;
export const withoutOwnFiles = (section) => withoutSets(section, ownFileSet);
export const withoutThirdParty = (section) => withoutSets(section, thirdPartySet);

const DATE = /^(\d{4}-\d{2}-\d{2})/;
function newestDate(jsons) {
  let best = null;
  for (const j of jsons) {
    if (!j || typeof j !== 'object' || Array.isArray(j)) continue;
    for (const k of ['created', 'updated', 'started', 'fetched']) { const m = typeof j[k] === 'string' && DATE.exec(j[k]); if (m && (!best || m[1] > best)) best = m[1]; }
  }
  return best || '1980-01-01';
}
const json = (x) => Buffer.from(`${JSON.stringify(x, null, 2)}\n`);
export const writtenOf = (topic) => !!topic && topic.status !== 'stub';
const lineOf = (f) => `${f.sha256}  ${f.path}`;
export const contentHash = (files) => sha256(files.map(lineOf).join('\n'));

// Collects a course's files from a content folder. Returns { manifest, entries, problems, leftOut }: `problems` are
// reasons not to export (a topic the course places is missing).
export function collectCourse(root, courseId, { generator = null, created = null } = {}) {
  if (!ID.test(courseId || '')) throw new PackError('bad_course', `“${courseId}” is not a course id`);
  const cdir = join(root, 'courses', courseId);
  if (!existsSync(join(cdir, 'course.json'))) throw new PackError('no_course', `there is no course “${courseId}” in ${root}`);
  const course = JSON.parse(readFileSync(join(cdir, 'course.json'), 'utf8'));
  const index = readIndexFile(root);
  const topics = Object.keys(course.placements || {}).sort();
  const topicSet = new Set(topics);
  const problems = [];
  const leftOut = {};
  const out = (why) => { leftOut[why] = (leftOut[why] || 0) + 1; };
  const files = [];
  const parsed = [];
  const listedFindings = index.findings?.[courseId] ?? null;
  const listedSections = new Set(index.sections?.[courseId] || []);
  for (const rel of filesUnder(cdir, '')) {
    const priv = PRIVATE.find(([re]) => re.test(rel));
    if (priv) { out(priv[1]); continue; }
    const path = `courses/${courseId}/${rel}`;
    const schema = ruleFor(path, courseId, topicSet);
    if (schema === undefined) { out('other files'); continue; }
    if (schema === 'findings' && rel !== `findings/${listedFindings}.json`) { out('build records'); continue; }
    if (schema === 'section' && !listedSections.has(rel.slice('sections/'.length, -'.json'.length))) { out('sections kept on this computer'); continue; }
    let data = readFileSync(join(cdir, rel));
    if (schema === 'section') {
      const own = withoutOwnFiles(JSON.parse(data.toString('utf8')));
      const third = own.section ? withoutThirdParty(own.section) : { section: null, removed: 0 };
      if (own.removed) leftOut['question sets from your own files'] = (leftOut['question sets from your own files'] || 0) + own.removed;
      if (third.removed) leftOut['third-party question sets'] = (leftOut['third-party question sets'] || 0) + third.removed;
      if (!third.section) continue;
      if (own.removed || third.removed) data = json(third.section);
    }
    if (rel.split('/').length <= 2 && rel !== 'runs/architect-1.json') { try { parsed.push(JSON.parse(data.toString('utf8'))); } catch { /* checked later */ } }
    files.push({ path, data });
  }
  let written = 0, flow = false, screens = false, v031 = false;
  const shown = new Map(); // picture → the first topic that shows it
  for (const t of topics) {
    const tdir = join(root, 'atlas', 'topics', t);
    if (!existsSync(join(tdir, 'topic.json'))) { problems.push(`the lesson “${t}” the course places has no topic.json`); continue; }
    // topic.json is read once: the bytes archived are the bytes needs.app is decided from
    const topicBytes = readFileSync(join(tdir, 'topic.json'));
    try {
      const tj = JSON.parse(topicBytes.toString('utf8'));
      if (writtenOf(tj)) written++; if (needsFlowApp(tj)) flow = true; if (needsScreensApp(tj)) screens = true; if (needs031App(tj)) v031 = true;
      for (const src of imageAssets(tj)) if (!shown.has(src)) shown.set(src, t);
    } catch { problems.push(`atlas/topics/${t}/topic.json is not JSON`); }
    for (const rel of filesUnder(tdir, '')) {
      const path = `atlas/topics/${t}/${rel}`;
      if (ruleFor(path, courseId, topicSet) === undefined) { out('other files'); continue; }
      files.push({ path, data: rel === 'topic.json' ? topicBytes : readFileSync(join(tdir, rel)) });
    }
  }
  // The pictures the lessons show, and only those (atlas/assets/ may hold other courses' pictures too).
  let assets = 0;
  for (const [src, t] of [...shown].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const issues = assetIssues(root, src);
    if (issues.length) { problems.push(...issues.map((m) => `the lesson “${t}” shows a picture: ${m}`)); continue; }
    files.push({ path: src, data: readFileSync(join(root, ...src.split('/'))) });
    assets++;
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const some = (needs) => files.some((f) => {
    const schema = ruleFor(f.path, courseId, topicSet);
    if (!['topic', 'items', 'unit'].includes(schema)) return false;
    try { return needs(schema, JSON.parse(f.data.toString('utf8'))); } catch { return false; } // checked later
  });
  const v070 = some(needs070App), v050 = some(needs050App), v040 = some(needs040App);
  const has = (rel) => files.some((f) => f.path === `courses/${courseId}/${rel}`);
  const sections = (index.sections?.[courseId] || []).filter((s) => has(`sections/${s}.json`));
  const entry = {
    sections,
    practice: (index.practice || []).includes(courseId) && has('practice.json'),
    forecast: (index.forecast || []).includes(courseId) && has('forecast.json'),
    migrated: (index.migrated || []).includes(courseId) && has('migrations/1.json'),
    findings: listedFindings && has(`findings/${listedFindings}.json`) ? listedFindings : null,
    probe_pools: (index.probe_pools?.[courseId] || []).filter((t) => files.some((f) => f.path === `atlas/topics/${t}/placement.json`)),
  };
  const list = files.map((f) => ({ path: f.path, size: f.data.length, sha256: sha256(f.data) }));
  const v = appVersion();
  const manifest = {
    format: PACK_FORMAT,
    course: courseId,
    title: course.title,
    version: course.version,
    created: created || newestDate(parsed),
    generator: generator || `Adhyayan ${v} (course files only: no progress, notes or doubts)`,
    needs: { app: v070 ? NEEDS_APP.tools : v050 ? NEEDS_APP.desk : v040 ? NEEDS_APP.path : assets || v031 ? NEEDS_APP.assets : screens ? NEEDS_APP.screens : flow ? NEEDS_APP.flow : NEEDS_APP.base },
    // The catalogue's one-line description: the course's own summary, else its goal (which is often just the title).
    summary: String(course.summary || course.goal?.text || '').slice(0, 2000),
    lessons: { written, total: topics.length },
    topics,
    index: entry,
    left_out: Object.fromEntries(Object.entries(leftOut).sort()),
    files: list,
    size: list.reduce((a, f) => a + f.size, 0),
    content_sha256: contentHash(list),
  };
  return { manifest, entries: files, problems, leftOut };
}

// The .adhy bytes for a collected course.
export function packBytes({ manifest, entries }) {
  return writeZip([{ name: 'pack.json', data: json(manifest) }, ...entries.map((f) => ({ name: f.path, data: f.data }))]);
}

// forecast-grid.json has no schema of its own: a list of forecasts.
function checkFile(validate, schema, data) {
  if (schema === 'forecast-grid') {
    if (!data || typeof data !== 'object' || !Array.isArray(data.forecasts)) return ['/ must be { forecasts: [...] }'];
    return data.forecasts.flatMap((f, i) => validate('forecast', f).map((e) => `/forecasts/${i}${e}`));
  }
  if (schema === null) return data !== null && typeof data === 'object' ? [] : ['/ must be an object or a list'];
  return validate(schema, data);
}

const fatal = new TextDecoder('utf-8', { fatal: true });
function parseJson(path, buf) {
  try { return JSON.parse(fatal.decode(buf)); } catch { throw new PackError('bad_json', `${path} is not valid JSON`); }
}

// Reads an untrusted .adhy file and checks everything before anything is written. Returns { manifest, files: Map
// path → Buffer, json: Map path → parsed, sha256 } or throws PackError (code, message, details). `validate`:
// (schemaName, data) → [problems] (tools/node.mjs validator()).
export function readPack(buf, { validate, limits = {}, app = appVersion() } = {}) {
  const L = { ...PACK_LIMITS, ...limits };
  if (!Buffer.isBuffer(buf) || !buf.length) throw new PackError('empty', 'the file is empty');
  if (buf.length > L.maxPack) throw new PackError('too_large', `the file is larger than ${Math.round(L.maxPack / 1048576)} MB`);
  let entries;
  try { entries = readZip(buf, L); } catch (e) { if (e instanceof ZipError) throw new PackError(e.code, `not a course file Adhyayan can open: ${e.message}`); throw e; }
  const byName = new Map(entries.map((e) => [e.name, e.data]));
  if (!byName.has('pack.json')) throw new PackError('no_manifest', 'not a course file: pack.json is missing');
  const manifest = parseJson('pack.json', byName.get('pack.json'));
  // A newer app's file may hold what this app's schema does not know yet: say so before checking the rest.
  const needs = manifest?.needs?.app;
  if (typeof needs === 'string' && /^[0-9]+\.[0-9]+\.[0-9]+$/.test(needs) && newerThan(needs, app)) throw new PackError('needs_newer_app', `this course file needs Adhyayan ${needs} or newer (this is ${app})`);
  const mErr = validate('pack', manifest);
  if (mErr.length) throw new PackError('bad_manifest', 'the course file’s pack.json is not valid', mErr.slice(0, 20));
  const id = manifest.course;
  const topics = new Set(manifest.topics);
  const listed = new Map();
  for (const f of manifest.files) {
    if (listed.has(f.path)) throw new PackError('duplicate', `${f.path} is listed twice`);
    listed.set(f.path, f);
    if (ruleFor(f.path, id, topics) === undefined) throw new PackError('not_allowed', `${f.path} is not a file a course may contain`);
  }
  for (const name of byName.keys()) if (name !== 'pack.json' && !listed.has(name)) throw new PackError('unlisted_file', `${name} is in the file but not in its list`);
  const files = new Map();
  for (const f of manifest.files) {
    const data = byName.get(f.path);
    if (!data) throw new PackError('missing_file', `${f.path} is listed but missing`);
    if (data.length !== f.size || sha256(data) !== f.sha256) throw new PackError('bad_checksum', `${f.path} does not match its checksum: the file is damaged or was changed`);
    files.set(f.path, data);
  }
  if (manifest.size !== manifest.files.reduce((a, f) => a + f.size, 0)) throw new PackError('bad_checksum', 'the total size does not match the file list');
  if (contentHash(manifest.files) !== manifest.content_sha256) throw new PackError('bad_checksum', 'the file list does not match its checksum');
  // Every file parses; every file with a schema passes it.
  const parsed = new Map();
  const problems = [];
  for (const [path, data] of files) {
    if (ruleFor(path, id, topics) === ASSET) continue; // pictures are checked below, against the lessons that show them
    const j = parseJson(path, data);
    parsed.set(path, j);
    for (const e of checkFile(validate, ruleFor(path, id, topics), j)) problems.push(`${path} ${e}`);
  }
  if (problems.length) throw new PackError('schema', `${problems.length} problem(s) in the course’s files`, problems.slice(0, 30));
  const course = parsed.get(`courses/${id}/course.json`);
  if (!course) throw new PackError('no_course', 'the course file has no course.json');
  if (course.id !== id) throw new PackError('mismatch', `course.json is for “${course.id}”, the list says “${id}”`);
  if (course.version !== manifest.version) throw new PackError('mismatch', `course.json is version ${course.version}, the list says ${manifest.version}`);
  const placed = Object.keys(course.placements || {}).sort();
  if (placed.join('\n') !== [...topics].sort().join('\n')) throw new PackError('mismatch', 'the topics listed are not the ones the course places');
  for (const t of topics) {
    const topic = parsed.get(`atlas/topics/${t}/topic.json`);
    if (!topic) throw new PackError('missing_topic', `the lesson “${t}” the course places is missing`);
    if (topic.id !== t) throw new PackError('mismatch', `atlas/topics/${t}/topic.json is for “${topic.id}”`);
  }
  // Every picture is one a lesson in the file shows, within the cap, and what its name says. A lesson may show a
  // picture the file does not carry (a file made before pictures travelled): it installs, and that picture is missing.
  const shown = new Set(assetsOf([...topics].map((t) => parsed.get(`atlas/topics/${t}/topic.json`))));
  for (const [path, data] of files) {
    if (ruleFor(path, id, topics) !== ASSET) continue;
    if (!shown.has(path)) throw new PackError('not_allowed', `${path} is a picture no lesson in the course shows`);
    const bad = assetProblems(path, data);
    if (bad.length) throw new PackError(data.length > IMAGE_MAX_BYTES ? 'too_large' : 'bad_asset', bad[0], bad);
  }
  for (const [path, j] of parsed) {
    if (!path.startsWith(`courses/${id}/sections/`)) continue;
    if (j.course && j.course !== id) throw new PackError('mismatch', `${path} belongs to “${j.course}”`);
    if (withoutOwnFiles(j).removed) throw new PackError('private_file', `${path} holds questions from someone’s own file; those are never shared`);
  }
  const ix = manifest.index;
  for (const s of ix.sections) if (!files.has(`courses/${id}/sections/${s}.json`)) throw new PackError('mismatch', `the section “${s}” is listed but missing`);
  if (ix.practice && !files.has(`courses/${id}/practice.json`)) throw new PackError('mismatch', 'practice.json is listed but missing');
  if (ix.forecast && !files.has(`courses/${id}/forecast.json`)) throw new PackError('mismatch', 'forecast.json is listed but missing');
  if (ix.migrated && !files.has(`courses/${id}/migrations/1.json`)) throw new PackError('mismatch', 'migrations/1.json is listed but missing');
  if (ix.findings != null && !files.has(`courses/${id}/findings/${ix.findings}.json`)) throw new PackError('mismatch', `findings/${ix.findings}.json is listed but missing`);
  for (const t of ix.probe_pools) if (!files.has(`atlas/topics/${t}/placement.json`)) throw new PackError('mismatch', `the placement questions for “${t}” are listed but missing`);
  return { manifest, files, json: parsed, sha256: sha256(buf) };
}

// The file name a course file is saved under.
export const packName = (manifest) => `${manifest.course}-v${manifest.version}${PACK_EXT}`;

// Reads the manifest only (for `pack index`), after the same checks.
export function packSummary(buf, opts) {
  const { manifest, sha256: sha } = readPack(buf, opts);
  return { id: manifest.course, title: manifest.title, version: manifest.version, size: buf.length, sha256: sha, summary: manifest.summary || '', lessons: manifest.lessons };
}

export const isSymlink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

// ── pictures ────────────────────────────────────────────────────────────────────────────────────────────────────────
// What is wrong with a picture's bytes, as reasons (empty: it may travel in a course file). The name decides the kind
// and the bytes must be that kind; an SVG is text that draws and does nothing else.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_UNSAFE = [
  [/<script[\s>/]/i, 'a script'], [/<foreignObject[\s>/]/i, 'a foreignObject'], [/<(iframe|embed|object|audio|video)[\s>/]/i, 'embedded content'],
  [/\son[a-z]+\s*=/i, 'an event handler (on…=)'], [/javascript:/i, 'a javascript: link'], [/<!(DOCTYPE|ENTITY)/i, 'a DOCTYPE or ENTITY'],
  [/\bhref\s*=\s*["']\s*(?!#|data:image\/(png|jpe?g|webp|gif);)/i, 'a link to another file or site (only #ids and data:image are allowed)'],
  [/url\(\s*["']?\s*(?!#|data:image\/)/i, 'a url() that loads another file or site'], [/@import/i, 'an @import'],
];
export function assetProblems(path, buf) {
  if (!ASSET_PATH.test(path)) return [`${path}: a picture is atlas/assets/<name>.png|.jpg|.webp|.svg, named with letters, digits, - _ and .`];
  if (buf.length > IMAGE_MAX_BYTES) return [`${path} is ${(buf.length / 1048576).toFixed(1)} MB; a picture is at most ${IMAGE_MAX_BYTES / 1048576} MB`];
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') return buf.subarray(0, 8).equals(PNG) ? [] : [`${path} is not a PNG file`];
  if (ext === 'jpg' || ext === 'jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? [] : [`${path} is not a JPEG file`];
  if (ext === 'webp') return buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? [] : [`${path} is not a WebP file`];
  let text;
  try { text = fatal.decode(buf); } catch { return [`${path} is not UTF-8 text, so not an SVG file`]; }
  if (!/<svg[\s>/]/i.test(text)) return [`${path} is not an SVG file (no <svg> element)`];
  return SVG_UNSAFE.filter(([re]) => re.test(text)).map(([, what]) => `${path} holds ${what}; a picture in a course may only draw`);
}

// What is wrong with the picture `src` in the content folder `root` (missing, a link, too big, not what its name says).
export function assetIssues(root, src) {
  if (!ASSET_PATH.test(src)) return assetProblems(src, Buffer.alloc(0));
  const file = join(root, ...src.split('/'));
  if (!existsSync(file)) return [`${src} is missing`];
  if (isSymlink(file)) return [`${src} is a symbolic link; put the file itself there`];
  return assetProblems(src, readFileSync(file));
}

// The pictures (atlas/assets/…) the given topics show, sorted: topic json values, or a Map path → parsed json.
export const assetsOf = (topics) => [...new Set([...topics].flatMap((t) => (t ? imageAssets(t) : [])))].sort();
