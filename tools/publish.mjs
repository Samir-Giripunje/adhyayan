#!/usr/bin/env node
// `adhy publish`: builds the course catalogue site from a course repository checkout (Samir-Giripunje/adhyayan-courses):
// one course file per published course, the problem lists, catalog.json (schemas/catalog.json: what the app reads)
// and build-state.json (schemas/build-state.json: what the next build reads, per-lesson fingerprints). The course
// repository's GitHub Action runs it on every push to main and deploys the folder to GitHub Pages; its
// `npm run build` runs the same command against a sibling app checkout for a local preview.
//
//   node tools/publish.mjs --root <course repo> --out <dir> [--previous <url|file>] [--previous-state <url|file>]
//                          [--generated <ISO time>] [--check] [--json]
//   (also: node tools/adhy.mjs publish …)
//
//   --root       the course repository checkout: published.json, courses/, atlas/topics/, sheets/
//   --out        the site folder to write (replaced; it must be empty, missing, or a folder this command wrote)
//   --previous   the catalogue that is live now (CI: the Pages address). A 404 means "first publish"; any other failure
//                stops the build, so revisions can never restart because of a network blip. A file path works too.
//   --previous-state  the build state that is live now (default: build-state.json next to --previous). The same rule:
//                a 404 (or a missing file) means "none yet", and the build then takes the fingerprints from the live
//                catalogue's own lesson_index (catalogues built before build-state.json have it), or says only
//                "Updated" for a changed course when neither has them; any other failure stops the build.
//   --generated  the catalogue's date (CI: the commit time), so the same commit builds the same catalogue
//   --check      validate and build everything in memory, write nothing (pull requests)
//
// published.json: { "title": "…", "courses": ["<id>" | { "id": "<id>", "tags": ["…"] }, …], "lists": ["<id>", …] }
//
// Every course is validated with `adhy validate`'s checks (schemas, lints, the written lessons' minimums) and packed
// deterministically (bridge/pack.mjs: the same content gives the same bytes). What a course file leaves out applies
// here too: courses/index.local.json and the sections only it lists, and question-bank sets from the learner's own
// files or from a third-party publisher without `redistribute: true` (sample papers, prep sites): those are never
// published, whatever is in the checkout. The revision rule and the what's-new
// line are bridge/catalog.mjs nextRevision. Files are named <id>-<revision>-<sha8>.adhy and lists/<id>-<sha8>.json,
// so a cached old file can never be served under a new catalogue's name.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, validator } from './node.mjs';
import { exportCourse } from './pack.mjs';
import { readPack, appVersion, PackError, PACK_LIMITS, ID, sha256 } from '../bridge/pack.mjs';
import { fetchBytes } from '../bridge/remote.mjs';
import { CATALOG_FORMAT, BUILD_STATE_FORMAT, MAX_CATALOG, UPDATED, lessonIndex, nextRevision, previousIndex } from '../bridge/catalog.mjs';
import { hoursFor } from '../app/core/estimate.js';
import { writtenLessons } from '../app/core/steps.js';

const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const MARK = '.adhy-site';

export function readPublished(root) {
  const file = join(root, 'published.json');
  if (!existsSync(file)) throw new PackError('no_published', `${file} is missing: list the courses to publish there`);
  const p = readJson(file);
  const courses = (p.courses || []).map((c) => (typeof c === 'string' ? { id: c, tags: [] } : { id: c.id, tags: c.tags || [] }));
  const lists = (p.lists || []).map(String);
  const bad = [...courses.map((c) => c.id), ...lists].filter((id) => !ID.test(String(id || '')));
  if (bad.length) throw new PackError('bad_published', `published.json names ids that are not ids: ${bad.join(', ')}`);
  if (new Set(courses.map((c) => c.id)).size !== courses.length) throw new PackError('bad_published', 'published.json lists a course twice');
  return { title: String(p.title || 'Adhyayan courses'), courses, lists };
}

const isUrl = (src) => /^https?:\/\//i.test(src);

// A live file (`schema`: 'catalog' or 'build-state'), or null when there is none yet (404, or a file path that does
// not exist). Anything else (a network error, another status, not JSON, not its schema) stops the build.
async function readLive(src, schema, { validate, allowLocalHttp = false, fetchImpl, what, why }) {
  if (!src) return null;
  let text;
  if (isUrl(src)) {
    try { text = (await fetchBytes(src, { allowLocalHttp, max: MAX_CATALOG, fetchImpl, accept: 'application/json' })).buf.toString('utf8'); } catch (e) {
      if (e?.status === 404) return null;
      throw new PackError('previous_unreadable', `${what} at ${src} could not be read (${e?.message || e}); refusing to build, so ${why}`);
    }
  } else {
    if (!existsSync(src)) return null;
    text = readFileSync(src, 'utf8');
  }
  let data;
  try { data = JSON.parse(text); } catch { throw new PackError('previous_unreadable', `${what} at ${src} is not JSON; refusing to build`); }
  const errors = validate(schema, data);
  if (errors.length) throw new PackError('previous_unreadable', `${what} at ${src} fails its schema; refusing to build`, errors.slice(0, 10));
  return data;
}

// The live catalogue, or null when there is none yet.
export const readPrevious = (src, opts = {}) => readLive(src, 'catalog', { ...opts, what: 'the live catalogue', why: 'revisions do not restart' });
// The live build state, or null when there is none yet.
export const readPreviousState = (src, opts = {}) => readLive(src, 'build-state', { ...opts, what: 'the live build state', why: 'what\'s new is not counted wrong' });
// Where the build state sits next to a catalogue address or file.
export const stateNextTo = (src) => (!src ? null : isUrl(src) ? new URL('build-state.json', src).href : join(dirname(resolve(src)), 'build-state.json'));

function courseHours(pack, id) {
  const j = (rel) => pack.json.get(`courses/${id}/${rel}`) || null;
  const course = j('course.json');
  const forecastOn = !!pack.manifest.index.forecast;
  const src = {
    course,
    coursePass: j('course-pass.json'),
    architect: course.stages.map((s) => j(`architect/${s.id}.json`)).filter(Boolean),
    forecast: forecastOn ? j('forecast.json') : null,
    grid: forecastOn ? j('forecast-grid.json')?.forecasts || [] : [],
  };
  // The hours of the lessons that are written, as the app shows them (core/steps.js writtenLessons).
  const topics = Object.fromEntries(course.committed_route.topics.map((t) => [t, pack.json.get(`atlas/topics/${t}/topic.json`)]));
  return writtenLessons(topics, course.committed_route.topics).hours ?? hoursFor(src, course.goal.depth);
}

// Builds everything in memory. `previous`: the live catalogue (or null); `previousState`: the live build state (or
// null). Returns { catalog, state, files: [{ path, data }], report: [lines], failures: [lines] }.
export async function buildSite({ root = ROOT, previous = null, previousState = null, generated = null, validate = validator() } = {}) {
  const pub = readPublished(root);
  const when = new Date(generated || (process.env.SOURCE_DATE_EPOCH ? +process.env.SOURCE_DATE_EPOCH * 1000 : Date.now()));
  if (Number.isNaN(when.getTime())) throw new PackError('bad_date', `--generated ${generated} is not a date`);
  const today = when.toISOString().slice(0, 10);
  // Each live entry with the lesson index to compare against: build-state.json's, else its own (old catalogues), else
  // null (not known: a changed course then says "Updated", with no counts).
  const prevBy = Object.fromEntries((previous?.courses || []).map((c) => [c.id, { ...c, lesson_index: previousIndex(c, previousState) }]));
  const retiredBy = Object.fromEntries((previous?.retired || []).map((r) => [r.id, r.version]));
  const files = [], courses = [], lists = [], report = [], failures = [], state = {};
  for (const { id, tags } of pub.courses) {
    let r;
    try { r = exportCourse(id, { root }); } catch (e) {
      if (!(e instanceof PackError)) throw e;
      failures.push(`✗ ${id}: ${e.message}`, ...(e.details || []).map((d) => `    ${d}`));
      continue;
    }
    const pack = readPack(r.buf, { validate });
    const sha = sha256(r.buf);
    const built = { course_version: pack.manifest.version, content_sha256: pack.manifest.content_sha256, lesson_index: lessonIndex(pack) };
    const rev = nextRevision(prevBy[id] || null, built, { today, retired: retiredBy[id] ?? null });
    const path = `courses/${id}-${rev.version}-${sha.slice(0, 8)}.adhy`;
    files.push({ path, data: r.buf });
    courses.push({
      id, title: pack.manifest.title, summary: pack.manifest.summary || '', tags,
      lessons: pack.manifest.lessons, hours: courseHours(pack, id), size: r.buf.length,
      version: rev.version, course_version: built.course_version, content_sha256: built.content_sha256, sha256: sha, url: path,
      min_app: pack.manifest.needs.app, published: rev.published, whats_new: rev.whats_new, changes: rev.changes,
    });
    state[id] = { revision: rev.version, content_sha256: built.content_sha256, lesson_index: built.lesson_index };
    const third = pack.manifest.left_out['third-party question sets'] || 0;
    const unknown = prevBy[id] && !prevBy[id].lesson_index && prevBy[id].content_sha256 !== built.content_sha256 ? ' (no earlier lesson fingerprints to count against)' : '';
    report.push(`✓ ${id} r${rev.version} (course v${built.course_version}) · ${pack.manifest.lessons.written}/${pack.manifest.lessons.total} lessons written · ${kb(r.buf.length)} · ${rev.whats_new}${unknown && rev.whats_new === UPDATED ? unknown : ''}${third ? ` · left out ${third} third-party question set(s): not ours to share` : ''}`);
  }
  for (const id of pub.lists) {
    const file = join(root, 'sheets', `${id}.json`);
    if (!existsSync(file)) { failures.push(`✗ list ${id}: sheets/${id}.json is missing`); continue; }
    const data = readFileSync(file);
    const sheet = JSON.parse(data.toString('utf8'));
    const errors = validate('sheet', sheet);
    if (errors.length || sheet.id !== id) { failures.push(`✗ list ${id}: ${errors.length ? errors.slice(0, 5).join('; ') : `the file is for “${sheet.id}”`}`); continue; }
    const sha = sha256(data);
    const path = `lists/${id}-${sha.slice(0, 8)}.json`;
    files.push({ path, data });
    lists.push({ id, title: sheet.title, problems: (sheet.problems || []).length, size: data.length, sha256: sha, url: path });
    report.push(`✓ list ${id} · ${(sheet.problems || []).length} problems · ${kb(data.length)}`);
  }
  // Courses published before and not now keep their last revision, so bringing one back counts on from there.
  const published = new Set(pub.courses.map((c) => c.id));
  const retired = { ...retiredBy };
  for (const c of previous?.courses || []) if (!published.has(c.id)) retired[c.id] = Math.max(retired[c.id] || 0, c.version);
  for (const id of published) delete retired[id];
  const catalog = {
    format: CATALOG_FORMAT, title: pub.title, generated: when.toISOString(), app: appVersion(), courses, lists,
    ...(Object.keys(retired).length ? { retired: Object.entries(retired).sort().map(([id, version]) => ({ id, version })) } : {}),
  };
  const errors = validate('catalog', catalog);
  if (errors.length) failures.push(`✗ catalog.json fails its schema: ${errors.slice(0, 10).join('; ')}`);
  const buildState = { format: BUILD_STATE_FORMAT, generated: catalog.generated, courses: state };
  const stateErrors = validate('build-state', buildState);
  if (stateErrors.length) failures.push(`✗ build-state.json fails its schema: ${stateErrors.slice(0, 10).join('; ')}`);
  return { catalog, state: buildState, files, report, failures };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function landing(catalog) {
  const rows = catalog.courses.map((c) => `<li><b>${esc(c.title)}</b> · ${c.lessons.written} of ${c.lessons.total} lessons written · about ${c.hours} h · ${esc(c.whats_new)}</li>`).join('\n');
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(catalog.title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:42rem;margin:2rem auto;padding:0 1rem;color:#1f2430;background:#f6f3ec}@media (prefers-color-scheme:dark){body{color:#d8dbe4;background:#0e1220}}code{font-size:.9em}</style></head>
<body><h1>${esc(catalog.title)}</h1><p>The course catalogue for <a href="https://github.com/Samir-Giripunje/adhyayan">Adhyayan</a>. Open the app and choose <b>Explore courses</b> to get one; this page is only the list. Built ${esc(catalog.generated.slice(0, 10))}.</p>
<ul>\n${rows}\n</ul><p>Course content: <a href="https://github.com/Samir-Giripunje/adhyayan-courses">Samir-Giripunje/adhyayan-courses</a>, CC BY-SA 4.0 except where a file says otherwise. Machine-readable list: <a href="catalog.json"><code>catalog.json</code></a>.</p></body></html>\n`;
}

// Writes the site. The folder is replaced only when it is missing, empty, or was written by this command before.
export function writeSite(out, { catalog, state, files }) {
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, MARK))) throw new PackError('out_not_empty', `${out} is not empty and was not written by adhy publish; pick another --out`);
  rmSync(out, { recursive: true, force: true });
  for (const f of files) { mkdirSync(join(out, f.path, '..'), { recursive: true }); writeFileSync(join(out, f.path), f.data); }
  writeFileSync(join(out, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`);
  writeFileSync(join(out, 'build-state.json'), `${JSON.stringify(state)}\n`);
  writeFileSync(join(out, 'index.html'), landing(catalog));
  writeFileSync(join(out, '.nojekyll'), '');
  writeFileSync(join(out, MARK), 'written by adhy publish\n');
}

// Keeps the files the live catalogue names that this build no longer does (a course's previous revision, a list's
// previous copy), so an app still holding yesterday's catalogue, or a catalogue a cache has not yet let go of, does
// not get "not found" between a publish and its next check. One generation back: what the live catalogue lists now.
// A file that cannot be read or fails its checksum is left out with a note; the build never fails over it.
export async function keepPrevious(site, previous, prevSrc, { allowLocalHttp = false, fetchImpl } = {}) {
  if (!previous || !prevSrc) return [];
  const have = new Set(site.files.map((f) => f.path));
  const notes = [];
  for (const e of [...(previous.courses || []), ...(previous.lists || [])]) {
    const rel = String(e.url || '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(rel) || rel.split('/').includes('..') || have.has(rel)) continue;
    try {
      let data;
      if (isUrl(prevSrc)) data = (await fetchBytes(new URL(rel, prevSrc).href, { allowLocalHttp, max: PACK_LIMITS.maxPack, fetchImpl })).buf;
      else {
        const file = join(dirname(resolve(prevSrc)), rel);
        if (!existsSync(file)) throw new Error('not there');
        data = readFileSync(file);
      }
      if (sha256(data) !== e.sha256) throw new Error('its checksum is not the one the live catalogue gives');
      site.files.push({ path: rel, data });
      have.add(rel);
      notes.push(`kept ${rel} for apps that still hold the previous catalogue`);
    } catch (err) { notes.push(`previous file ${rel} not kept: ${err?.message || err}`); }
  }
  return notes;
}

export async function publishCmd(rest, flag, has) {
  const json = has('json');
  try {
    const root = ROOT;
    const v = validator();
    const prevSrc = flag('previous', null);
    const stateSrc = flag('previous-state', null) || stateNextTo(prevSrc);
    const opts = { validate: v, allowLocalHttp: process.env.ADHY_ALLOW_LOCAL_HTTP === '1' };
    // Both are read before anything is built, and either one failing (other than 404) stops the build.
    const previous = await readPrevious(prevSrc, opts);
    const previousState = await readPreviousState(stateSrc, opts);
    const site = await buildSite({ root, previous, previousState, generated: flag('generated', null), validate: v });
    if (!json) {
      const stateLine = !previous ? '' : previousState ? ` · live build state: ${Object.keys(previousState.courses).length} course(s)` : ' · live build state: none yet (lesson fingerprints from the live catalogue where it has them)';
      console.log(`adhy publish · ${root}${prevSrc ? ` · live catalogue: ${previous ? `${previous.courses.length} course(s), ${previous.generated}` : 'none yet (first publish)'}${stateLine}` : ''}`);
      for (const l of site.report) console.log(`  ${l}`);
      for (const l of site.failures) console.error(`  ${l}`);
    }
    if (site.failures.length) {
      if (json) console.log(JSON.stringify({ ok: false, failures: site.failures }));
      process.exitCode = 1;
      return;
    }
    if (has('check')) { if (json) console.log(JSON.stringify({ ok: true, check: true, catalog: site.catalog, state: site.state })); else console.log('  checked: nothing written (--check)'); return; }
    const out = flag('out', null);
    if (!out) throw new PackError('no_out', 'usage: adhy publish --root <course repo> --out <dir> [--previous <url|file>] [--previous-state <url|file>] [--generated <time>] [--check]');
    const kept = await keepPrevious(site, previous, prevSrc, opts);
    if (!json) for (const l of kept) console.log(`  ${l}`);
    writeSite(resolve(out), site);
    if (json) console.log(JSON.stringify({ ok: true, out: resolve(out), catalog: site.catalog }));
    else console.log(`  wrote ${resolve(out)}: catalog.json, build-state.json, ${site.files.length} file(s)`);
  } catch (e) {
    if (!(e instanceof PackError)) throw e;
    if (json) console.log(JSON.stringify({ ok: false, code: e.code, error: e.message, details: e.details }));
    else { console.error(`✗ ${e.message}`); for (const d of e.details || []) console.error(`    ${d}`); }
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const rest = process.argv.slice(2);
  const flag = (name, dflt) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : dflt; };
  const has = (name) => rest.includes(`--${name}`);
  await publishCmd(rest, flag, has);
}
