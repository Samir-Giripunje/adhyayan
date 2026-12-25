// `adhy validate`'s checks for one course, as data: schemas, lints (with the ones the build kept), the G1 stock report
// for stocked topics, and the G1 lesson rows for stocked topics and for every flow lesson that is drafted (an old-shape
// lesson's rows run only once it is stocked, as before). Used by `adhy validate` and by `adhy pack export` (a course is
// only packed when it passes).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { diagramSourceIssues } from '../app/core/mermaid.js';
import { at, readJson, loadCourseBundle, schemaChecks, ROOT } from './node.mjs';
import { assetIssues } from '../bridge/pack.mjs';
import { imageAssets } from '../app/core/diagram.js';
import { lint, splitKept } from '../app/core/lint.js';
import { stockReport, lessonReport, kindCoverage } from '../app/core/stock.js';
import { lessonCtx } from './inputs.mjs';
import { benchNames, isFlow } from '../app/core/lesson.js';
import { wordSteps, isWordProject } from '../app/core/project-steps.js';
import { isCodeProject } from '../app/core/project.js';
import { isScreens } from '../app/core/screens.js';

// `local: false` checks only what courses/index.json lists (what pack export and publish share), not the sections in
// the gitignored courses/index.local.json.
export function courseReport(courseId, phases = ['S', 'U', 'T'], { local = true } = {}) {
  const bundle = loadCourseBundle(courseId, { local });
  const schema = schemaChecks(bundle);
  const results = lint(bundle, { phases });
  const runFile = at('courses', courseId, 'runs', 'architect-1.json');
  const { open: blockers, kept } = splitKept(results, existsSync(runFile) ? readJson(runFile).accepted : null);
  const schemaErrors = schema.filter((s) => s.errors.length);
  const stocked = phases.includes('T') ? Object.values(bundle.topics).filter((t) => t.status === 'stocked') : [];
  const lessons = phases.includes('T') ? Object.values(bundle.topics).filter((t) => t.status === 'stocked' || (t.status === 'drafted' && (isFlow(t) || isScreens(t)))) : [];
  const unitOf = (t) => bundle.units[bundle.course.placements[t.id]?.unit];
  const g1 = lessons.map((t) => ({ topic: t.id, checks: [...(t.status === 'stocked' ? stockReport(t, bundle.items[t.id] || [], bundle.sealed[t.id] || {}, bundle.profiles, { noTest: unitOf(t)?.test === false }) : []), ...lessonReport(t, { ...lessonCtx(t.id, courseId), bench: benchNames(unitOf(t)), caseStudy: !!unitOf(t)?.case_study })] }));
  const g1Failures = g1.flatMap((g) => g.checks.filter((c) => !c.ok).map((c) => `${g.topic} ${c.id}: ${c.detail}`));
  // Every picture a placed lesson shows (any status) is in atlas/assets/, within the size cap and what its name says:
  // it travels in the course file (bridge/pack.mjs), and pack export refuses the course otherwise.
  const assetFailures = Object.keys(bundle.course.placements || {}).sort().flatMap((t) => imageAssets(bundle.topics[t] || {}).flatMap((src) => assetIssues(ROOT, src).map((m) => `${t} picture: ${m}`)));
  // A ```mermaid picture written into a text is drawn by the app; one it cannot draw is named here, with its line.
  const json = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f)) : []);
  const textFiles = [...json(at('courses', courseId, 'units')), ...json(at('courses', courseId, 'sections')),
    ...Object.keys(bundle.course.placements || {}).sort().flatMap((t) => [...json(at('atlas', 'topics', t)), ...json(at('atlas', 'topics', t, 'sealed'))])];
  const diagramFailures = textFiles.flatMap((f) => diagramSourceIssues(relative(ROOT, f), readFileSync(f, 'utf8')));
  const kinds = kindCoverage(Object.fromEntries(stocked.map((t) => [t.id, [...(bundle.items[t.id] || []), ...Object.values(bundle.sealed[t.id] || {}).flat()]])));
  // A project of words is done step by step when each of its steps has an answer of its own (core/project-steps.js);
  // where one has none, the page is the old one, with one answer for all. A note: nothing is blocked by it.
  const modes = Object.keys(bundle.course.placements || {}).map((t) => bundle.topics[t]?.mode).filter(Boolean);
  const notes = Object.entries(bundle.units).flatMap(([id, u]) => {
    const capstone = u.capstone;
    const missing = capstone && isWordProject(capstone, isCodeProject(capstone, modes)) ? wordSteps(capstone)?.missing : null;
    return missing?.length ? [`${id}: the project is one page, not step by step: no answer of its own for step ${missing.join(', ')}`] : [];
  });
  // A screen's `layout` was for the page before the desk. The desk lays every screen out itself, so it changes nothing.
  const laid = Object.keys(bundle.course.placements || {}).sort().filter((t) => (bundle.topics[t]?.screens || []).some((x) => x.layout != null));
  if (laid.length) notes.push(`"layout": "wide" or "columns" on a screen changes nothing on the lesson desk (${laid.length} lessons have it, such as ${laid.slice(0, 3).join(', ')}): leave it out`);
  return { bundle, schema, notes, results, schemaErrors, blockers, kept, stocked, g1, g1Failures, assetFailures, diagramFailures, kinds, ok: !blockers.length && !schemaErrors.length && !g1Failures.length && !assetFailures.length && !diagramFailures.length };
}
