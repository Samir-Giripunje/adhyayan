import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { existsSync, readdirSync, readFileSync, mkdirSync, renameSync } from 'node:fs';
import { at, readJson, writeJson, validator, loadCourseBundle } from './node.mjs';
import { makeAgent } from './agent.mjs';
import { atlasStub } from './architect.mjs';
import { registerSections, unregisterSections, sectionFile } from './sections.mjs';
import { queueRevision } from './referee.mjs';
import { lint } from '../app/core/lint.js';
import { digest, planChange, attachPapers, applyChange, previewOf, newFailures, weeksOf, reasonFor, PLAN_SCHEMA, ACTIVITY_OPS } from '../app/core/change.js';
import { importPapers, extractErrors, solveErrors } from './papers.mjs';
import { lessonList } from './sections.mjs';

export const today = () => process.env.ADHY_TODAY || new Date().toISOString().slice(0, 10);
const dirOf = (course) => at('courses', course, 'changes');
const fileOf = (course, n) => join(dirOf(course), `${n}.json`);

export function nextChangeId(course) {
  const dir = dirOf(course);
  const ns = existsSync(dir) ? readdirSync(dir).map((f) => /^(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number) : [];
  return ns.length ? Math.max(...ns) + 1 : 1;
}

export const readChange = (course, n) => readJson(fileOf(course, n));

export function sumUsage(calls) {
  const t = { calls: 0, ms: 0, input: 0, cache_read: 0, cache_write: 0, output: 0 };
  for (const c of calls) {
    if (!c.usage) continue;
    t.calls++; t.ms += c.ms || 0;
    for (const k of ['input', 'cache_read', 'cache_write', 'output']) t[k] += c.usage[k] || 0;
  }
  return t;
}

export const usageLine = (u) => `tokens: in ${u.input} + cache read ${u.cache_read} + cache write ${u.cache_write}, out ${u.output} (${u.calls} call(s), ${(u.ms / 1000).toFixed(1)} s)`;

let planCheck = null;
export function planErrors(out) {
  planCheck ||= new Ajv2020({ allErrors: true, strict: false }).compile(PLAN_SCHEMA);
  return planCheck(out) ? [] : planCheck.errors.map((e) => `${e.instancePath || '/'} ${e.message}`);
}

const phaseS = (b) => lint({ course: b.course, architect: b.architect }, { phases: ['S'] });

export function dryRun(bundle, change, day) {
  const before = phaseS(bundle);
  let current = change;
  const dropped = [];
  for (let round = 0; round < 6; round++) {
    const after = applyChange(bundle, current, { today: day });
    const fresh = newFailures(before, phaseS(after));
    if (!fresh.length) return { change: current, after, dropped };
    const targets = new Set(fresh.map((f) => f.target));
    const bad = current.diff.changes.filter((c) => !ACTIVITY_OPS.has(c.op)).filter((c) => targets.has(c.topic) || targets.has(c.to?.unit) || targets.has(c.from?.unit) || targets.has(c.to?.after));
    const remove = bad.length ? bad : current.diff.changes.filter((c) => c.op !== 'deadline' && !ACTIVITY_OPS.has(c.op)).slice(-1);
    if (!remove.length) return { change: current, after, dropped, failures: fresh };
    dropped.push(...remove.map((c) => ({ ...c, reason: reasonFor(fresh.filter((f) => [c.topic, c.to?.unit, c.from?.unit, c.to?.after].includes(f.target))) })));
    const keep = current.diff.changes.filter((c) => !remove.includes(c));
    current = { ...current, diff: { ...current.diff, changes: keep }, topics: current.topics.filter((t) => keep.some((c) => c.topic === t.id)) };
    if (!keep.length) return { change: current, after: null, dropped };
  }
  return { change: current, after: null, dropped, failures: [{ id: 'P', target: bundle.course.id, message: 'could not reach a clean course' }] };
}

export function finishPreview(bundle, record, day) {
  const titleOf = (id) => bundle.topics[id]?.title || record.topics.find((t) => t.id === id)?.title || id;
  if (!record.diff) return { ...record, status: 'empty', preview: { headline: 'Nothing to change', lines: [], minutes_delta: 0, weeks_delta: 0, time: null, new_lessons: 0, kept: 'Your progress is kept.' } };
  const run = dryRun(bundle, record, day);
  const cannot = [...record.cannot, ...run.dropped.map((c) => `“${c.to?.title || titleOf(c.topic)}” is left as it is: ${c.reason}.`)];
  const change = { ...run.change, cannot };
  if (!change.diff.changes.length) return { ...change, diff: null, status: 'empty', preview: { headline: 'Nothing to change', lines: [], minutes_delta: 0, weeks_delta: 0, time: null, new_lessons: 0, kept: 'Your progress is kept.' } };
  const weeksBefore = weeksOf(bundle.course, bundle.architect, bundle.coursePass);
  const weeksAfter = weeksOf(run.after.course, run.after.architect, bundle.coursePass);
  const preview = previewOf(bundle, change, { weeksBefore, weeksAfter, titleOf });
  return { ...change, diff: { ...change.diff, forecast_delta_weeks: preview.weeks_delta }, status: 'proposed', preview };
}

const VALIDATE = { plan: planErrors, extract: extractErrors, solve: solveErrors };

export async function propose({ course: id, text, files = [], links = [], vendor = 'claude', model = null, effort = 'high', log = () => {}, agent: given = null, fetch = undefined }) {
  const day = today();
  const bundle = loadCourseBundle(id);
  const n = nextChangeId(id);
  const make = () => makeAgent({ vendor, model, effort, log, attempts: 2, validate: (job, out) => VALIDATE[job.mode](out) });
  const agent = given || make();
  const solver = given || make();
  const attachments = [...files.map((f) => ({ name: f.name, path: f.path, type: f.type })), ...links.map((url) => ({ url }))];
  const kcsOf = (t) => (bundle.topics[t]?.kcs || []).map((k) => k.id);
  const papers = attachments.length ? await importPapers({ attachments, lessons: lessonList(bundle), existing: (bundle.sections || []).find((s) => s.kind === 'question-bank') || null, agent, solver, today: day, log, kcsOf, ...(fetch ? { fetch } : {}) }) : null;
  if (papers) log(`papers: ${papers.sets.length} paper(s), ${papers.questions.length} question(s), ${papers.dropped.length} duplicate(s) dropped, ${papers.questions.filter((q) => !q.check.agree).length} answer(s) disputed`);
  const input = { request: text, course: digest(bundle, { today: day }), attachments: (papers?.sets || []).map((s) => ({ title: s.title, kind: s.kind, questions: s.questions.length, from: s.source.publisher || 'their own file' })) };
  log(`change ${n} · ${id} · plan on ${vendor}${model ? ` ${model}` : ''}${effort ? ` (effort ${effort})` : ''}`);
  const out = await agent.run({ id: `change-${id}-${n}`, skill: 'adhy-change', mode: 'plan', input, schema: PLAN_SCHEMA });
  const prefix = bundle.coursePass.course.unit_prefix;
  const planned = attachPapers(planChange(bundle, out, { today: day, prefix }), bundle, papers, { today: day });
  planned.cannot.push(...(papers?.failed || []));
  const record0 = {
    schema: 'adhy.change/1', id: n, course: id, created: new Date().toISOString(), status: 'proposed',
    request: { text, files, links }, base: { version: bundle.course.version, route: bundle.course.committed_route.topics.length },
    reply: out.reply, diff: planned.changes.length ? { id: `learner-${n}`, origin: 'learner', created: day, status: 'proposed', changes: planned.changes, route_version_after: bundle.course.committed_route.version + 1, forecast_delta_weeks: 0 } : null,
    topics: planned.topics, sections: planned.sections, cannot: planned.cannot, preview: null, usage: [...agent.calls, ...(solver !== agent ? solver.calls : [])],
  };
  const record = finishPreview(bundle, record0, day);
  const errors = validator()('change', record);
  if (errors.length) throw new Error(`change record fails its schema:\n${errors.join('\n')}`);
  writeJson(fileOf(id, n), record);
  log(`change: ${n}`);
  log(usageLine(sumUsage(record.usage)));
  return record;
}

export function applyRecorded({ course: id, n, log = () => {} }) {
  const day = today();
  const record = readChange(id, n);
  if (record.status !== 'proposed') throw new Error(`change ${n} is ${record.status}, not waiting to be applied`);
  const bundle = loadCourseBundle(id);
  if (bundle.course.version !== record.base.version) throw new Error('This course changed after you asked. Ask again to see a fresh preview.');
  const after = applyChange(bundle, record, { today: day });
  const fresh = newFailures(phaseS(bundle), phaseS(after));
  if (fresh.length) throw new Error(`the change would break the course: ${fresh.map((f) => `${f.id} ${f.target} ${f.message}`).join('; ')}`);
  const v = validator();
  const stubs = after.newTopics.map(atlasStub);
  const errors = [
    ...v('course', after.course).map((e) => `course.json ${e}`),
    ...after.architect.flatMap((p) => v('architect', p).map((e) => `architect/${p.stage.id}.json ${e}`)),
    ...after.changedUnits.filter((u) => after.units[u]).flatMap((u) => v('unit', after.units[u]).map((e) => `units/${u}.json ${e}`)),
    ...stubs.flatMap((t) => v('topic', t).map((e) => `atlas/topics/${t.id}/topic.json ${e}`)),
    ...after.sections.flatMap((s) => v('section', s).map((e) => `sections/${s.id}.json ${e}`)),
  ];
  if (errors.length) throw new Error(`the changed course fails its schema:\n${errors.join('\n')}`);
  const dir = at('courses', id);
  for (const t of stubs) {
    const f = at('atlas', 'topics', t.id, 'topic.json');
    if (existsSync(f)) throw new Error(`a lesson called ${t.id} already exists`);
  }
  const newSections = new Set(record.diff.changes.filter((c) => c.op === 'add_section').map((c) => c.section));
  for (const s of after.sections) if (newSections.has(s.id) && existsSync(sectionFile(id, s.id))) throw new Error(`a section called ${s.id} already exists`);
  for (const t of stubs) writeJson(at('atlas', 'topics', t.id, 'topic.json'), t);
  for (const s of after.sections) writeJson(sectionFile(id, s.id), { ...s, change: n });
  if (after.sections.length) registerSections(id, after.sections.map((s) => s.id));
  for (const sid of after.removeSections) {
    const f = sectionFile(id, sid);
    if (!existsSync(f)) continue;
    mkdirSync(join(dir, 'sections', 'removed'), { recursive: true });
    renameSync(f, join(dir, 'sections', 'removed', `${sid}@${n}.json`));
  }
  unregisterSections(id, after.removeSections);
  const revising = after.revise.filter((r) => queueRevision(r.topic, id, [`The learner asked for this change: ${r.instruction}.`], { log }));
  const stages = new Set(record.topics.map((t) => t.stage));
  for (const ch of record.diff.changes) if (ch.op === 'retier') { const p = after.architect.find((x) => x.topics.some((t) => t.id === ch.topic)); if (p) stages.add(p.stage.id); }
  for (const p of after.architect) if (stages.has(p.stage.id)) writeJson(join(dir, 'architect', `${p.stage.id}.json`), p);
  for (const u of after.changedUnits) if (after.units[u]) writeJson(join(dir, 'units', `${u}.json`), after.units[u]);
  writeJson(join(dir, 'course.json'), after.course);
  const done = { ...record, status: 'accepted', diff: { ...record.diff, status: 'accepted' }, applied: { at: new Date().toISOString(), version: after.course.version, writing: [...after.writing, ...after.writeSections, ...revising.map((r) => r.topic)] } };
  writeJson(fileOf(id, n), done);
  log(`applied change ${n} · ${id} · course version ${after.course.version}`);
  log(`writing: ${[...after.writing, ...revising.map((r) => r.topic)].join(',')}`);
  log(`sections: ${after.writeSections.join(',')}`);
  return done;
}

export function cancelRecorded({ course: id, n }) {
  const record = readChange(id, n);
  if (record.status !== 'proposed' && record.status !== 'empty') return record;
  const out = { ...record, status: 'rejected', ...(record.diff ? { diff: { ...record.diff, status: 'rejected' } } : {}) };
  writeJson(fileOf(id, n), out);
  return out;
}

function readRequest(file) {
  const r = JSON.parse(readFileSync(file, 'utf8'));
  return { text: String(r.text || ''), files: r.files || [], links: r.links || [] };
}

export async function changeCmd(rest, flag) {
  const sub = rest[0];
  const course = flag('course');
  if (!course) throw new Error('usage: adhy change propose|apply|cancel --course <id> …');
  if (sub === 'propose') {
    const req = flag('request') ? readRequest(flag('request')) : { text: flag('text', ''), files: [], links: [] };
    const r = await propose({ course, ...req, vendor: flag('vendor', 'claude'), model: flag('model', null), effort: flag('effort', 'high'), log: (m) => console.log(m) });
    console.log(`preview: ${r.preview.headline}${r.preview.lines.map((l) => `\n  · ${l.text}`).join('')}${r.cannot.length ? `\n  not done: ${r.cannot.join(' ')}` : ''}`);
    return;
  }
  const n = +flag('id');
  if (!n) throw new Error('--id <n> is required');
  if (sub === 'apply') { applyRecorded({ course, n, log: (m) => console.log(m) }); return; }
  if (sub === 'cancel') { cancelRecorded({ course, n }); console.log(`change ${n} cancelled`); return; }
  throw new Error(`unknown: adhy change ${sub}`);
}
