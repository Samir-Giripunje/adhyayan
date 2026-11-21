// `adhy tryit …`: place "Try it" tasks on a course (app/core/tryit-plan.js) and gate written tasks before they are saved.
//   tryit fits  --course <id>                         print every lesson on the path with its fit tag (judged, architect or guess), to edit
//   tryit plan  --course <id> [--fits f.json] [--profile none|code|design|mixed --why "…"] [--dry-run]
//   tryit check --course <id> [--section <id>]        run the gates on written tasks (exit 1 on a problem)
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { at, readJson, writeJson, validator, loadCourseBundle } from './node.mjs';
import { runPython } from './stock-check.mjs';
import { planModel } from '../app/core/model.js';
import { planTryits, planProblems, plannedSection, fitsFor, PROFILES } from '../app/core/tryit-plan.js';
import { tryitProblems, FITS } from '../app/core/tryit.js';
import { anchorOf } from '../app/core/sections.js';
import { registerSections, unregisterSections, sectionFile } from './sections.mjs';

const today = () => new Date().toISOString().slice(0, 10);
const SYNTAX = /^(SyntaxError|IndentationError|TabError)\b/;

// A code task's gate: the reference solution passes every test in python3, the starter parses and fails at least one.
export function codeProblems(ex) {
  const tests = ex.tests.map((t) => ({ code: t.code }));
  const r = runPython([{ kind: 'tests', id: 'ref', setup: ex.solution, tests }, { kind: 'tests', id: 'starter', setup: ex.starter, tests }]);
  const p = [];
  if (r.ref?.error) p.push(`the reference solution does not run: ${r.ref.error}`);
  else if (!r.ref?.tests?.every(Boolean)) p.push(`the reference solution fails ${r.ref.tests.filter((x) => !x).length} of ${r.ref.tests.length} tests (${ex.tests.filter((_, i) => !r.ref.tests[i]).map((t) => t.name).join(', ')})`);
  if (r.starter?.error && SYNTAX.test(r.starter.error)) p.push(`the starter code does not parse: ${r.starter.error}`);
  else if (r.starter?.tests?.length && r.starter.tests.every(Boolean)) p.push('the starter already passes every test');
  return p;
}

// Every gate a try-it passes before it is saved: its schema, the deterministic checks, its ideas belong to its lessons,
// and for code the Python run.
export function gateTryit(section, bundle = null) {
  const p = [...validator()('section', section).map((e) => `schema ${e}`), ...tryitProblems(section)];
  if (bundle && section.tryit) {
    const own = new Set(section.brief.topics.flatMap((t) => (bundle.topics[t]?.kcs || []).map((k) => k.id)));
    const stray = section.brief.kcs.filter((k) => !own.has(k));
    if (own.size && stray.length) p.push(`ideas not taught in its lessons: ${stray.join(', ')}`);
    for (const t of section.brief.topics) if (!bundle.course.placements[t]) p.push(`unknown lesson ${t}`);
  }
  if (section.tryit?.format === 'code' && !p.some((x) => x.startsWith('schema'))) p.push(...codeProblems(section.tryit.exercise));
  return p;
}

export function readFits(file) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const src = raw.fits && typeof raw.fits === 'object' ? raw.fits : raw;
  const out = {};
  for (const [t, v] of Object.entries(src)) {
    const f = typeof v === 'string' ? { fit: v, why: '' } : v;
    if (!FITS.includes(f?.fit)) throw new Error(`${file}: ${t} has fit “${f?.fit}”; use one of ${FITS.join(', ')}`);
    out[t] = { fit: f.fit, why: String(f.why || f.reason || '').trim() || 'judged', by: f.by === 'architect' ? 'architect' : 'judged' };
  }
  return { fits: out, profile: raw.profile || null, why: raw.why || null };
}

function modelOf(bundle) {
  return planModel({ course: bundle.course, units: bundle.units, topics: bundle.topics });
}

// Tags from the architect's stage passes (practice_fit), for lessons no one has judged yet.
const architectFits = (bundle) => Object.fromEntries((bundle.architect || []).flatMap((p) => p.topics).filter((t) => FITS.includes(t.practice_fit)).map((t) => [t.id, { fit: t.practice_fit, why: t.practice_fit_why || 'from the course outline', by: 'architect' }]));

function removedAnchors(course) {
  const dir = at('courses', course, 'sections', 'removed');
  if (!existsSync(dir)) return new Set();
  return new Set(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readJson(join(dir, f))).filter((s) => s.kind === 'try-it').map((s) => anchorOf(s.after)).filter((a) => a.at === 'topic').map((a) => a.id));
}

export function planCourse({ course, fits: given = {}, chosen = null, dryRun = false, log = () => {}, created = today() }) {
  const bundle = loadCourseBundle(course);
  const model = modelOf(bundle);
  const path = at('courses', course, 'practice.json');
  const prev = existsSync(path) ? readJson(path) : null;
  const keep = Object.fromEntries(Object.entries(prev?.fits || {}).filter(([, f]) => f.by !== 'guess'));
  const fits = { ...architectFits(bundle), ...keep, ...given };
  const choice = chosen || (prev?.by === 'learner' ? { profile: prev.profile, why: prev.why } : null);
  const mine = (bundle.sections || []).filter((s) => s.kind === 'try-it');
  const pinned = mine.filter((s) => s.status === 'ready' || s.origin === 'learner').map((s) => ({ topic: anchorOf(s.after).id, format: s.brief.format, minutes: s.brief.minutes, kcs: s.brief.kcs, topics: s.brief.topics, id: s.id, written: s.status === 'ready' })).filter((p) => p.topic);
  const labs = new Set(Object.keys(bundle.labs || {}));
  const plan = planTryits({ model, fits, chosen: choice, pinned, removed: removedAnchors(course), labs });
  const problems = planProblems(model, plan);
  const record = {
    schema: 'adhy.practice/1', course, profile: plan.profile.profile, why: plan.profile.why, by: plan.profile.by, fits: fitsFor(model, fits),
    tasks: plan.tasks.map((t) => ({ id: t.pinned ? t.id : t.id, topic: t.topic, format: t.format, topics: t.topics, minutes: t.minutes, written: !!t.written })),
    minutes: plan.minutes, updated: created,
  };
  const errors = validator()('practice', record);
  if (errors.length) throw new Error(`practice.json fails its schema:\n${errors.join('\n')}`);
  const planned = plan.tasks.filter((t) => !t.pinned).map((t) => plannedSection(bundle.course, t, created));
  const plannedIds = new Set(planned.map((s) => s.id));
  const stale = mine.filter((s) => s.status === 'writing' && s.origin === 'default' && !plannedIds.has(s.id)).map((s) => s.id);
  const guessed = Object.values(record.fits).filter((f) => f.by === 'guess').length;
  log(`adhy tryit plan · ${course}: profile ${record.profile} (${record.by}) · ${plan.tasks.length} task(s), ${plan.tasks.filter((t) => t.pinned).length} already there · ${plan.minutes.used} of ${plan.minutes.cap} min allowed (15% of ${plan.minutes.course}) · ${guessed} lesson fit(s) guessed${dryRun ? ' · dry run' : ''}`);
  log(`  ${record.why}`);
  for (const t of plan.tasks) log(`  ${t.pinned ? '=' : '+'} after ${t.topic} · ${t.format} · ${t.minutes} min · ${t.topics.join(', ')}`);
  for (const id of stale) log(`  - ${id} (no longer planned)`);
  for (const x of problems) log(`  ! ${x}`);
  if (dryRun) return { plan, record, planned, stale, problems };
  writeJson(path, record);
  for (const s of planned) {
    const f = sectionFile(course, s.id);
    if (existsSync(f) && readJson(f).status === 'ready') continue;
    const errs = validator()('section', s);
    if (errs.length) throw new Error(`${s.id} fails its schema:\n${errs.join('\n')}`);
    writeJson(f, s);
  }
  for (const id of stale) rmSync(sectionFile(course, id), { force: true });
  unregisterSections(course, stale);
  registerSections(course, planned.map((s) => s.id));
  const idx = at('courses', 'index.json');
  const list = readJson(idx);
  if (!(list.practice || []).includes(course)) writeJson(idx, { ...list, practice: [...(list.practice || []), course] });
  return { plan, record, planned, stale, problems };
}

export async function tryitCmd(rest, flag) {
  const sub = rest[0];
  const course = flag('course');
  const usage = 'usage: adhy tryit fits --course <id> | plan --course <id> [--fits file.json] [--profile none|code|design|mixed --why "…"] [--dry-run] | check --course <id> [--section <id>]';
  if (!course || !['fits', 'plan', 'check'].includes(sub)) throw new Error(usage);
  if (sub === 'fits') {
    const bundle = loadCourseBundle(course);
    const model = modelOf(bundle);
    const prev = existsSync(at('courses', course, 'practice.json')) ? readJson(at('courses', course, 'practice.json')).fits : {};
    const fits = fitsFor(model, { ...architectFits(bundle), ...Object.fromEntries(Object.entries(prev || {}).filter(([, f]) => f.by !== 'guess')) });
    const out = Object.fromEntries(Object.entries(fits).map(([t, f]) => [t, { fit: f.fit, why: f.why, by: f.by, title: model.info[t].title, unit: model.info[t].unit, mode: model.info[t].mode, written: model.info[t].stocked, kcs: model.info[t].kcStatements }]));
    console.log(JSON.stringify({ course, fits: out }, null, 1));
    return;
  }
  if (sub === 'plan') {
    const file = flag('fits');
    const read = file ? readFits(file) : { fits: {}, profile: null, why: null };
    const profile = flag('profile') || read.profile;
    if (profile && !PROFILES.includes(profile)) throw new Error(`--profile must be one of ${PROFILES.join(', ')}`);
    const chosen = profile ? { profile, why: flag('why') || read.why || 'You asked for this.' } : null;
    const r = planCourse({ course, fits: read.fits, chosen, dryRun: process.argv.includes('--dry-run'), log: (m) => console.log(m) });
    if (r.problems.length) process.exitCode = 1;
    return;
  }
  const bundle = loadCourseBundle(course);
  const list = bundle.sections.filter((s) => s.kind === 'try-it' && s.status === 'ready' && (!flag('section') || s.id === flag('section')));
  let bad = 0;
  for (const s of list) {
    const p = gateTryit(s, bundle);
    console.log(`${p.length ? '✗' : '✓'} ${s.id} · ${s.tryit.format}${p.length ? `\n    ${p.join('\n    ')}` : ''}`);
    if (p.length) bad++;
  }
  console.log(`adhy tryit check · ${course}: ${list.length - bad} of ${list.length} pass`);
  process.exitCode = bad ? 1 : 0;
}
