import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { at, code, readJson, writeJson, sha256, validator } from './node.mjs';
import { loadJob, loadJobs, saveState, readOut, writeStaged, readStaged, changedInputs, enqueue, writeQueue, readInputs } from './desk.mjs';
import { pythonJobs, judge, runPython, lessonCellJobs } from './stock-check.mjs';
import { readTopic, readItems, readSealed, readPlacement, readHeldOut, readVerify, courseContext, lessonInputs, lessonCtx } from './inputs.mjs';
import { accept, reject, submit, validating, stale, unbindable } from '../app/core/jobs.js';
import { refreshInputs } from './stock.mjs';
import { assignIds, normaliseItem, mergeLesson, refIssues, compareSolver, dedupe, lessonText, stripNulls, focusErrors, itemText } from '../app/core/referee.js';
import { stockReport, lessonReport } from '../app/core/stock.js';
import { isV2, isFlow, benchHits, mdText } from '../app/core/lesson.js';
import { isScreens, FORMAT_IDS } from '../app/core/screens.js';
import { checkVisual } from '../app/core/vstate.js';
import { parseFlowchart } from '../app/core/mermaid.js';
import { unitComplete } from '../app/core/stockplan.js';

export const MAX_ROUNDS = 2;
export const MAX_REVIEW_ROUNDS = 3;
const tdir = (t) => at('atlas', 'topics', t);
const profiles = () => readJson(code('framework', 'profiles.json'));
const famous = () => {
  const idx = at('sheets', 'index.json');
  if (!existsSync(idx)) return [];
  return readJson(idx).sheets.flatMap((s) => readJson(at('sheets', `${s}.json`)).problems.map((p) => p.title));
};
const ins = (job) => { const x = readInputs(job.spec); return { ...(x.inputs || {}), ...(x.referee || {}) }; };

export function g2(items, heldOut) {
  const jobs = pythonJobs(items, heldOut);
  const res = runPython(jobs);
  return jobs.map((j) => judge(j, res[j.id])).filter(Boolean);
}

const g1 = (checks, ids) => checks.filter((c) => ids.includes(c.id) && !c.ok).map((c) => `G1 ${c.id}: ${c.detail}`);

// A flow lesson's checksum also covers its authored fields (hook, answer, flow with step ids and kinds, deeper,
// visual_fit): a change of step kind or of visual_fit alone is a change. A screen lesson's covers its format, recall
// and screens the same way. Old-shape lessons keep their checksum.
export const lessonSha = (t) => sha256(JSON.stringify({ parts: t.parts, glossary: t.glossary, recap: t.recap, doubts: t.anticipated_doubts, kcs: t.kcs,
  ...(isFlow(t) ? { flow: { hook: t.hook, answer: t.answer, steps: t.flow, deeper: t.deeper, visual_fit: t.visual_fit } } : {}),
  ...(isScreens(t) ? { screens: { format: t.format, recall: t.recall, screens: t.screens, deeper: t.deeper, visual_fit: t.visual_fit } } : {}) }));
export const contentSha = (t) => sha256(JSON.stringify({ lesson: lessonSha(readTopic(t)), items: readItems(t), sealed: readSealed(t) }));

const stripMcs = (x, known) => ({ ...x, ...(x.options ? { options: x.options.map((o) => (o.misconception && !known.has(o.misconception) ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'misconception')) : o)) } : {}), ...(x.parts ? { parts: x.parts.map((q) => stripMcs(q, known)) } : {}) });

function prepareItems(raw, { topic, job, existing, heldOut = {} }) {
  const p = profiles();
  const known = new Set([...(readTopic(topic)?.misconceptions || []).map((m) => m.id), ...refsOf(topic).courseMcs]);
  raw = raw.map((x) => stripMcs(x, known));
  const { items, map } = assignIds(topic, raw, existing);
  const norm = items.map((x) => normaliseItem(x, { topic, use: x.use, seal: x.seal || (['set', 'exit'].includes(x.use) ? 'public' : 'sealed'), form: x.form, origin: 'generated', job, profiles: p }));
  const held = Object.fromEntries(Object.entries(heldOut || {}).filter(([k]) => map[k]).map(([k, v]) => [map[k], v]));
  return { items: norm, map, held };
}

// The course-wide references an item or a lesson may cite: every KC and misconception of the course that places the
// topic. The item gates and the lesson gates both use it. `others: true` leaves out the topic's own (a lesson brings its
// own KCs and misconceptions, so one it drops is not found on disk instead).
let courseRefs = null;
export function refsOf(topicId, { others = false } = {}) {
  if (courseRefs?.topic !== topicId) {
    const idx = at('courses', 'index.json');
    const listed = existsSync(idx) ? readJson(idx).courses.filter((c) => existsSync(at('courses', c, 'course.json'))) : [];
    const course = listed.map((c) => courseContext(c).course).find((c) => c.placements?.[topicId]);
    const ids = course ? Object.keys(course.placements) : [];
    const ts = ids.map(readTopic).filter(Boolean);
    const of = (list) => ({ courseKcs: list.flatMap((t) => (t.kcs || []).map((k) => k.id)), courseMcs: list.flatMap((t) => (t.misconceptions || []).map((m) => m.id)) });
    courseRefs = { topic: topicId, refs: of(ts), others: of(ts.filter((t) => t.id !== topicId)) };
  }
  return others ? courseRefs.others : courseRefs.refs;
}

// The unit's running product may appear in practice items (as in the lesson); an exit-ticket item or a sealed form's item
// must not name it outside a case-study unit: those test the idea in a fresh context (LESSON-DESIGN §5).
export const freshContext = (x) => x?.use === 'exit' || x?.seal === 'sealed';
export function benchFailures(items, ctx) {
  if (!ctx?.bench?.length || ctx.caseStudy) return [];
  return items.filter(freshContext).flatMap((x) => benchHits(`${itemText(x)} ${x.solution_md || ''}`, ctx.bench).map((n) => `G1 ${x.id}: names the unit's running product (${n}) in ${x.use === 'exit' ? 'an exit-ticket item' : 'a sealed item'}; exit tickets and sealed forms test the idea in a fresh context: use a plain real-world one`));
}

function itemGates(topic, items, { heldOut = {}, others = [], checks = [], pool = items, sealed = {}, ctx = null }) {
  const p = profiles();
  const failures = validator()('items', items).map((e) => `G0 schema ${e}`);
  for (const x of items) if (!p.kinds[x.kind]?.renderer) failures.push(`G0 ${x.id}: kind ${x.kind} has no registered renderer (L23)`);
  if (failures.length) return failures;
  failures.push(...refIssues(topic, pool, sealed, heldOut, refsOf(topic.id)).map((m) => `G0 ref ${m}`));
  if (checks.length) failures.push(...g1(stockReport(topic, pool, sealed, p), checks));
  failures.push(...g2(items, heldOut).map((m) => `G2 ${m}`));
  failures.push(...dedupe(items, others, { famous: famous() }).map((m) => `G5 ${m}`));
  failures.push(...benchFailures(items, ctx));
  return failures;
}

const stagedOf = (t, kind) => loadJobs().find((j) => j.spec.kind === kind && j.spec.topic === t && j.state.state === 'validating');
function practiceFor(t) {
  const integrated = readItems(t);
  if (integrated.some((x) => x.use === 'set')) return { items: integrated, exit: readTopic(t).exit_ticket || [], heldOut: readHeldOut(t) };
  const st = stagedOf(t, 'stock');
  return st ? { items: readStaged(st.spec.id, 'items.json') || [], exit: readStaged(st.spec.id, 'exit.json') || [], heldOut: { ...readHeldOut(t), ...(readStaged(st.spec.id, 'held-out.json') || {}) } } : { items: [], exit: [], heldOut: readHeldOut(t) };
}

function extraItems(job, out, { forge }) {
  const t = job.spec.topic;
  const topic = readTopic(t);
  const existing = readItems(t);
  const raw = (out.items || []).map((x) => ({ ...x, use: 'set', seal: 'public', forge }));
  const { items } = prepareItems(raw, { topic: t, job: job.spec.id, existing: existing.map((x) => x.id) });
  const failures = itemGates({ ...topic, exit_ticket: [] }, items, { others: [...existing, ...Object.values(readSealed(t)).flat()], ctx: lessonCtx(t, job.spec.course) });
  const req = ins(job).request || {};
  if (req.levels) for (const x of items) if (!req.levels.includes(x.level)) failures.push(`G1 ${x.id}: level L${x.level}, but the learner asked for L${req.levels.join('/')}`);
  const want = req.count;
  if (want && items.length < want) failures.push(`G1 ${forge ? 'forge' : 'restock'}: ${items.length} items returned, ${want} requested`);
  return failures.length ? { failures } : { stage: { 'items.json': items } };
}

export const HANDLERS = {
  lesson(job, out) {
    const t = job.spec.topic;
    const cur = readTopic(t);
    const r = lessonGates(cur, out.topic, { job: job.spec.id, ctx: lessonCtx(t, job.spec.course), ...lessonRefs(t, cur) });
    if (r.failures.length) return { failures: r.failures };
    const merged = r.merged;
    return { integrate: () => { writeJson(join(tdir(t), 'topic.json'), merged); return `${t}: drafted, ${merged.parts.flatMap((p) => p.beats).length} beats, ${merged.parts.flatMap((p) => p.beats.flatMap((b) => b.blocks)).length} blocks`; } };
  },

  stock(job, out) {
    const t = job.spec.topic;
    const topic = readTopic(t);
    const raw = (out.items || []).map((x) => ({ ...x, use: x.use === 'exit' ? 'exit' : 'set' }));
    const exitRaw = out.exit_ticket?.length ? out.exit_ticket : raw.filter((x) => x.use === 'exit').map((x) => x.id);
    const { items, map, held } = prepareItems(raw, { topic: t, job: job.spec.id, existing: [], heldOut: out.held_out });
    const exit = exitRaw.map((id) => map[id]).filter(Boolean);
    const sealedNow = Object.values(readSealed(t)).flat();
    const failures = itemGates({ ...topic, exit_ticket: exit }, items, { heldOut: held, checks: ['practice', 'kinds', 'exit', 'ids', 'items'], others: sealedNow, ctx: lessonCtx(t, job.spec.course) });
    return failures.length ? { failures } : { stage: { 'items.json': items, 'exit.json': exit, 'held-out.json': held } };
  },

  forms(job, out) {
    const t = job.spec.topic;
    const topic = readTopic(t);
    const practice = practiceFor(t);
    const raw = [...(out.A || []).map((x) => ({ ...x, form: 'A' })), ...(out.B || []).map((x) => ({ ...x, form: 'B' }))].map((x) => ({ ...x, use: x.kind === 'code' ? 'lab-check' : 'test', seal: 'sealed' }));
    const { items, held } = prepareItems(raw, { topic: t, job: job.spec.id, existing: [...practice.items, ...Object.values(readSealed(t)).flat()].map((x) => x.id), heldOut: out.held_out });
    const sealed = { A: items.filter((x) => x.form === 'A'), B: items.filter((x) => x.form === 'B') };
    const failures = itemGates({ ...topic, exit_ticket: practice.exit }, items, { heldOut: { ...practice.heldOut, ...held }, checks: ['form-A', 'form-B', 'forms-disjoint', 'families', 'lab-check'], pool: practice.items, sealed, others: practice.items, ctx: lessonCtx(t, job.spec.course) });
    return failures.length ? { failures } : { stage: { 'A.json': sealed.A, 'B.json': sealed.B, 'held-out.json': held } };
  },

  transfer(job, out) {
    const t = job.spec.topic;
    const topic = readTopic(t);
    const all = [...readItems(t), ...Object.values(readSealed(t)).flat()];
    const raw = (out.items || []).map((x) => ({ ...x, use: 'transfer', seal: 'sealed' }));
    const { items, held } = prepareItems(raw, { topic: t, job: job.spec.id, existing: all.map((x) => x.id), heldOut: out.held_out });
    const failures = itemGates(topic, items, { heldOut: { ...readHeldOut(t), ...held }, checks: ['transfer'], pool: readItems(t), sealed: { ...readSealed(t), transfer: items }, others: all, ctx: lessonCtx(t, job.spec.course) });
    return failures.length ? { failures } : { stage: { 'transfer.json': items, 'held-out.json': held } };
  },

  forge: (job, out) => extraItems(job, out, { forge: true }),
  restock: (job, out) => extraItems(job, out, { forge: false }),

  probe(job, out) {
    const wanted = ins(job).topics.map((x) => x.id);
    const failures = [];
    const pools = {};
    for (const t of wanted) {
      const raw = ((out.pools || []).find((p) => p.topic === t)?.items || []).map((x) => ({ ...x, use: 'placement', seal: 'sealed', level: 2 }));
      const { items } = prepareItems(raw, { topic: t, job: job.spec.id, existing: readPlacement(t).map((x) => x.id) });
      if (items.length !== 2) failures.push(`G1 ${t}: ${items.length} placement items (need exactly 2 at L2)`);
      for (const x of items) if (!['mcq', 'predict'].includes(x.class)) failures.push(`G1 ${x.id}: class ${x.class} (placement items are mcq or predict class)`);
      failures.push(...itemGates({ ...readTopic(t), exit_ticket: [] }, items, {}));
      pools[t] = items;
    }
    return failures.length ? { failures } : { stage: { 'pools.json': pools } };
  },

  patch(job, out) {
    const i = ins(job);
    const byId = Object.fromEntries((out.items || []).map((x) => [x.id, x]));
    const p = profiles();
    const failures = [];
    const revised = [];
    for (const old of i.items) {
      const x = byId[old.id];
      if (!x) { failures.push(`G0 ${old.id}: no revision returned`); continue; }
      const it = normaliseItem({ ...x, id: old.id, family: old.family }, { topic: old.topic, use: old.use, seal: old.seal, form: old.form, origin: 'generated', job: job.spec.id, profiles: p });
      revised.push({ ...it, version: (old.version || 1) + (i.integrated ? 1 : 0) });
    }
    failures.push(...validator()('items', revised).map((e) => `G0 schema ${e}`));
    if (!failures.length) failures.push(...g2(revised, {}).map((m) => `G2 ${m}`), ...benchFailures(revised, lessonCtx(job.spec.topic, job.spec.course)));
    return failures.length ? { failures } : { stage: { 'items.json': revised } };
  },

  outline(job, out) {
    const { unit: unitOf } = courseContext(job.spec.course);
    const u = unitOf(job.spec.unit);
    const unit = { ...u, outcome: out.outcome, bench: out.bench, case_study: !!out.case_study, concept_map: out.concept_map, capstone: out.capstone, confusables: out.confusables || [], status: 'drafted' };
    const failures = validator()('unit', unit).map((e) => `G0 schema ${e}`);
    const must = u.topics.filter((x) => x.tier === 'must').map((x) => x.id);
    const uses = new Set(unit.capstone?.uses || []);
    if (must.length && must.filter((m) => uses.has(m)).length / must.length < 0.6) failures.push(`L4: capstone uses ${must.filter((m) => uses.has(m)).length}/${must.length} must topics (need ≥ 60%)`);
    for (const x of unit.capstone?.uses || []) if (!u.topics.some((y) => y.id === x)) failures.push(`G0 capstone uses ${x}, which is not in the unit`);
    for (const [a, b] of unit.confusables || []) if (![a, b].every((x) => u.topics.some((y) => y.id === x))) failures.push(`G0 confusable pair ${a}/${b} leaves the unit`);
    try {
      const g = parseFlowchart(unit.concept_map || '');
      const missing = u.topics.filter((x) => !g.nodes.some((n) => n.id === x.id)).map((x) => x.id);
      if (missing.length) failures.push(`G0 concept map lacks topic nodes: ${missing.join(', ')}`);
    } catch (e) { failures.push(`G0 concept map: ${e.message}`); }
    if (failures.length) return { failures };
    return { integrate: () => { writeUnit(job.spec.course, unit); markWritten(job.spec.course, unit.id); return `${unit.id}: drafted (bench "${unit.bench.title}")`; } };
  },

  lab(job, out) {
    const u = courseContext(job.spec.course).unit(job.spec.unit);
    const lab = { schema: 'adhy.lab/1', exercises: out.exercises || [] };
    const failures = validator()('lab', lab).map((e) => `G0 schema ${e}`);
    if (lab.exercises.length < 3) failures.push(`G1 lab: ${lab.exercises.length} exercises (need ≥ 3 rungs of worked → faded → scratch → debug → build)`);
    if (!failures.length) {
      const jobs = lab.exercises.flatMap((e) => [
        { kind: 'tests', id: `ref:${e.id}`, item: { id: e.id }, setup: e.solution, tests: e.tests },
        { kind: 'tests', id: `starter:${e.id}`, item: { id: e.id }, setup: e.starter, tests: e.tests },
      ]);
      const res = runPython(jobs);
      failures.push(...jobs.map((j) => judge(j, res[j.id])).filter(Boolean).map((m) => `G2 ${m}`));
    }
    if (failures.length) return { failures };
    return { integrate: () => {
      writeJson(join(courseContext(job.spec.course).dir, 'units', `${u.id}.lab.json`), lab);
      writeUnit(job.spec.course, { ...courseContext(job.spec.course).unit(u.id), lab: { exercises: lab.exercises.map((e) => e.id), checks: u.lab?.checks || [] } });
      return `${u.id}: Lab with ${lab.exercises.length} exercises (${lab.exercises.map((e) => e.stage).join(' → ')})`;
    } };
  },

  sections(job, out) {
    const u = courseContext(job.spec.course).unit(job.spec.unit);
    const next = { ...u, interview: out.interview || [], cases: out.cases || [] };
    const failures = validator()('unit', next).map((e) => `G0 schema ${e}`);
    if (next.interview.length < 4 || next.interview.length > 10) failures.push(`G1 interview: ${next.interview.length} questions (need 4–10 for target interview)`);
    if (next.cases.length < 2 || next.cases.length > 4) failures.push(`G1 cases: ${next.cases.length} Field cases (need 2–4 at Working depth)`);
    if (failures.length) return { failures };
    return { integrate: () => { writeUnit(job.spec.course, { ...courseContext(job.spec.course).unit(u.id), interview: next.interview, cases: next.cases }); return `${u.id}: ${next.interview.length} interview questions, ${next.cases.length} Field cases`; } };
  },

  kcfix(job, out) {
    const t = job.spec.topic;
    const topic = readTopic(t);
    const fixes = ins(job).fixes;
    const byId = Object.fromEntries((out.kcs || []).map((k) => [k.id, k]));
    const kcs = topic.kcs.map((k) => {
      const f = byId[k.id];
      return !f || f.statement.trim() === k.statement.trim() ? k : { id: k.id, version: k.version + 1, statement: f.statement.trim() };
    });
    const failures = [];
    for (const f of fixes) if (f.kc && !kcs.some((k) => k.id === f.kc && k.version > (topic.kcs.find((x) => x.id === f.kc)?.version || 1))) failures.push(`G0 ${f.kc}: the fix was not applied (statement unchanged)`);
    for (const k of out.kcs || []) if (!topic.kcs.some((x) => x.id === k.id)) failures.push(`G0 ${k.id} is not a KC of ${t}`);
    const next = { ...topic, kcs };
    failures.push(...validator()('topic', next).map((e) => `G0 schema ${e}`));
    if (failures.length) return { failures };
    return { integrate: () => {
      writeJson(join(tdir(t), 'topic.json'), next);
      markFixes(job.spec.course, t, job.spec.id, kcs);
      if (topic.status !== 'stub') { const v = readVerify(t); writeVerify(t, { rounds: { ...(v.rounds || {}), lesson: 0, review: 0 }, gap: undefined }); }
      return `${t}: ${kcs.filter((k, i) => k.version !== topic.kcs[i].version).map((k) => `${k.id} → v${k.version}`).join(', ')}`;
    } };
  },

  solve(job, out) {
    const i = ins(job);
    const cmp = compareSolver(i.items_full, out.answers || []);
    if (cmp.missing.length > Math.max(2, i.items_full.length * 0.1)) return { failures: [`G3 the solver left ${cmp.missing.length} of ${i.items_full.length} items unanswered`] };
    return { verdict: { ...cmp, parents: i.parents } };
  },

  novice(job, out) {
    const i = ins(job);
    const topic = readTopic(job.spec.topic);
    const known = new Set([...(topic.glossary || []).map((g) => g.term.toLowerCase()), ...(i.known || []).map((x) => x.toLowerCase())]);
    const blocking = (out.assumed || []).filter((a) => a.severity === 'blocking' && !known.has(String(a.term).toLowerCase()));
    const unclear = out.answer_clear === false ? [{ term: 'the answer', where: 'Answer', why: `after reading the hook, the guess and the answer, the novice could not say what the topic is (restated: “${String(out.restated || '').slice(0, 200)}”)`, severity: 'blocking' }] : [];
    return { verdict: { blocking: [...unclear, ...blocking], wrong: compareSolver(i.exit_full, out.answers || []).disagree, minor: (out.assumed || []).length - blocking.length, lesson: i.lesson_sha } };
  },

  review(job, out) {
    const i = ins(job);
    const blocking = (out.items || []).filter((x) => x.severity === 'blocking');
    return { verdict: { blocking, warn: (out.items || []).filter((x) => x.severity !== 'blocking'), content: i.content_sha } };
  },
};

function writeUnit(courseId, unit) { writeJson(join(courseContext(courseId).dir, 'units', `${unit.id}.json`), unit); }
function markWritten(courseId, unitId) {
  const { dir, course } = courseContext(courseId);
  if (course.resolution.written.includes(unitId)) return;
  const order = course.stages.flatMap((s) => s.units);
  course.resolution.written = [...course.resolution.written, unitId].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  writeJson(join(dir, 'course.json'), course);
}
function markFixes(courseId, topic, job, kcs) {
  const p = join(courseContext(courseId).dir, 'author-fixes.json');
  const f = readJson(p);
  f.fixes = f.fixes.map((x) => (x.topic === topic ? { ...x, applied: true, job, statement: kcs.find((k) => k.id === x.kc)?.statement || x.statement, version: kcs.find((k) => k.id === x.kc)?.version } : x));
  writeJson(p, f);
}
function mergeHeld(t, held) {
  if (held && Object.keys(held).length) writeJson(join(tdir(t), 'held-out.json'), { ...readHeldOut(t), ...held });
}

// A text diagram (```text) in lesson prose reads as code: refused before anything else. A text fence is a diagram when
// it draws: box-drawing characters, arrows (->, <-, =>, →, ↓…), a pipe or a +-- corner. Program output in a text fence
// ("Run:" and what it printed) is literal text, and passes.
const TEXT_FENCE = /(^|\n) {0,3}(`{3,}|~{3,})[ \t]*text[ \t]*\n([\s\S]*?)(?:\n {0,3}\2[`~]*[ \t]*(?=\n|$)|$)/gi;
const DRAWS = /[\u2500-\u257F\u2190-\u21FF\u25B2-\u25BC]|->|<-|=>|\||\+-{2,}|-{2,}\+/;
export const textFenceBodies = (x) => [...mdText(x).replace(/\r\n?/g, '\n').matchAll(TEXT_FENCE)].map((m) => m[3]);
export function textDiagrams(topic) {
  // CRLF or CR line ends, up to 3 spaces of indent, ``` or ~~~ fences of 3 or more, spaces before the info string
  const fenced = (x) => textFenceBodies(x).some((body) => DRAWS.test(body));
  return [...(fenced(topic?.hook?.md) ? ['hook.md'] : []), ...(topic?.flow || []).flatMap((s, i) => (fenced(s?.md) ? [`step ${i + 1} md`] : [])),
    ...(Array.isArray(topic?.screens) ? topic.screens : []).flatMap((s, i) => [...['md', 'after_md'].filter((k) => fenced(s?.[k])).map((k) => `screen ${i + 1} ${k}`), ...(s?.blocks || []).flatMap((b, j) => (b?.type === 'prose' && fenced(b.md) ? [`screen ${i + 1} block ${j + 1} md`] : [])), ...(fenced(s?.then?.after_md) ? [`screen ${i + 1} then.after_md`] : [])]),
    ...(topic?.deeper || []).flatMap((d, i) => (fenced(d?.md) ? [`Go deeper ${i + 1} md`] : []))];
}

// What a lesson's references are checked against, as for the item gates: the topic's items and sealed pools (a written
// topic; none for a stub), their held-out tests, and the course's KCs and misconceptions (refsOf).
export function lessonRefs(t, cur) {
  const written = cur?.status !== 'stub';
  return { items: written ? readItems(t) : [], sealed: written ? readSealed(t) : {}, heldOut: written ? readHeldOut(t) : {}, refs: refsOf(t, { others: true }) };
}

// A topic stub that names a format (a screen lesson) must come back as one; any other comes back as a flow lesson or,
// when the author chose a format, a screen lesson.
const formatFailure = (topic, cur = null) => {
  if (cur?.format && !isScreens(topic)) return `G1 format: this topic is a ${cur.format} screen lesson: return format, screens (and recall, recap, deeper, visual_fit, glossary, misconceptions, anticipated_doubts, depth_threads); hook, answer and flow belong to the flow lesson`;
  if (isScreens(topic)) return FORMAT_IDS.includes(topic.format) ? null : `G1 format: format ${JSON.stringify(topic.format)} is not one of ${FORMAT_IDS.join(', ')}`;
  if (isFlow(topic)) return null;
  const was = isV2(topic) ? 'an answer-first lesson (answer, example, how, check)' : topic.parts ? 'a lesson in the old beat format (parts)' : 'no flow';
  return `G1 format: return a flow lesson (hook with a guess, answer, flow of 3–6 steps, recap with ask, points and pitfall, deeper, visual_fit, plus glossary, misconceptions, anticipated_doubts, depth_threads); this came back as ${was}. example, how, check and parts are not written: the Referee derives parts`;
};
// The author's raw fields, before anything scans or derives from them: a field of the wrong shape is reported by its
// path (G0 shape), never thrown from deep inside the derivation. A flow result never carries the answer-first fields
// or parts (G1 format); the merge would drop them silently.
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const kind = (x) => (x === null ? 'null' : Array.isArray(x) ? 'a list' : typeof x === 'object' ? 'an object' : typeof x);
export function authorShapeIssues(t) {
  const out = [];
  const want = (path, x, ok, what) => { if (x !== undefined && !ok(x)) out.push(`G0 shape ${path}: must be ${what} (got ${kind(x)})`); };
  const str = (x) => typeof x === 'string';
  want('/hook', t.hook, obj, 'an object { md, guess }');
  if (obj(t.hook)) { want('/hook/md', t.hook.md, str, 'text'); want('/hook/guess', t.hook.guess, obj, 'a turn object'); }
  want('/answer', t.answer, str, 'text');
  want('/format', t.format, str, 'text');
  want('/recall', t.recall, Array.isArray, 'a list of turn objects');
  (Array.isArray(t.recall) ? t.recall : []).forEach((x, i) => want(`/recall/${i}`, x, obj, 'a turn object'));
  want('/screens', t.screens, Array.isArray, 'a list of screen objects');
  (Array.isArray(t.screens) ? t.screens : []).forEach((x, i) => {
    want(`/screens/${i}`, x, obj, 'a screen object { id, title, md?, blocks?, turn?, after_md?, … }');
    if (!obj(x)) return;
    for (const k of ['id', 'title', 'md', 'after_md']) want(`/screens/${i}/${k}`, x[k], str, 'text');
    want(`/screens/${i}/blocks`, x.blocks, Array.isArray, 'a list of block objects');
    (Array.isArray(x.blocks) ? x.blocks : []).forEach((b, j) => want(`/screens/${i}/blocks/${j}`, b, obj, 'a block object'));
    for (const k of ['turn', 'sitting', 'skip', 'then']) want(`/screens/${i}/${k}`, x[k], obj, 'an object');
    if (obj(x.skip)) want(`/screens/${i}/skip/turn`, x.skip.turn, obj, 'a turn object');
    if (obj(x.then)) { want(`/screens/${i}/then/turn`, x.then.turn, obj, 'a turn object'); want(`/screens/${i}/then/after_md`, x.then.after_md, str, 'text'); }
    if (obj(x.sitting)) want(`/screens/${i}/sitting/recap`, x.sitting.recap, obj, 'an object { ask, points, pitfall }');
  });
  (Array.isArray(t.flow) ? t.flow : []).forEach((x, i) => {
    want(`/flow/${i}`, x, obj, 'a step object { id, kind, title, md?, block?, turn? }');
    if (!obj(x)) return;
    for (const k of ['id', 'kind', 'title', 'md']) want(`/flow/${i}/${k}`, x[k], str, 'text');
    for (const k of ['block', 'turn']) want(`/flow/${i}/${k}`, x[k], obj, 'a block object');
  });
  want('/recap', t.recap, obj, 'an object { ask, points, pitfall, formula? }');
  if (obj(t.recap)) { want('/recap/points', t.recap.points, Array.isArray, 'a list'); for (const k of ['ask', 'pitfall', 'formula']) want(`/recap/${k}`, t.recap[k], str, 'text'); }
  want('/deeper', t.deeper, Array.isArray, 'a list of { title, md, visual? }');
  (Array.isArray(t.deeper) ? t.deeper : []).forEach((x, i) => {
    want(`/deeper/${i}`, x, obj, 'an object { title, md, visual? }');
    if (obj(x)) { want(`/deeper/${i}/title`, x.title, str, 'text'); want(`/deeper/${i}/md`, x.md, str, 'text'); want(`/deeper/${i}/visual`, x.visual, obj, 'a diagram object'); }
  });
  want('/visual_fit', t.visual_fit, obj, 'an object { kind, why }');
  for (const k of ['glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads']) {
    want(`/${k}`, t[k], Array.isArray, 'a list');
    (Array.isArray(t[k]) ? t[k] : []).forEach((x, i) => want(`/${k}/${i}`, x, obj, 'an object'));
  }
  return out;
}
const forbiddenFailure = (topic) => {
  const screens = isScreens(topic);
  const extra = ['example', 'how', 'check', 'parts', ...(screens ? ['hook', 'answer'] : [])].filter((k) => topic[k] !== undefined);
  const template = obj(topic.recap) && topic.recap.template !== undefined;
  if (!extra.length && !template) return null;
  return `G1 format: a ${screens ? 'screen' : 'flow'} lesson does not write ${[...extra.map((k) => `/${k}`), ...(template ? ['/recap/template'] : [])].join(', ')}: example, how and check belong to the answer-first shape, recap.template to old lessons, and the Referee derives parts; remove ${extra.length + (template ? 1 : 0) === 1 ? 'it' : 'them'}`;
};

const fencedFailure = (topic) => {
  const fenced = textDiagrams(topic);
  return fenced.length ? `G6 visual: a text diagram (\`\`\`text) in ${fenced.join(', ')} draws a picture in text, which reads as code; draw it as a typed diagram in that step's block (flow, architecture, sequence, chart or memory), put literal text (a request, a record, a log line) in a code block of lang text or http (a text fence that only shows what a program printed is fine), or set visual_fit to none with a reason` : null;
};

// The gates that read a whole topic (as merged, or as stored): G0 schema and references, the G1 rows, G6 for widgets and
// typed diagrams. `refs` are the course's KCs and misconceptions; `items`, `sealed` and `heldOut` the topic's own.
function topicGates(topic, { ctx = {}, items = [], sealed = {}, heldOut = {}, refs = {}, validate = validator(), revisedFrom = null } = {}) {
  const failures = validate('topic', topic).map((e) => `G0 schema ${e}`);
  if (revisedFrom && lessonSha(topic) === lessonSha(revisedFrom)) failures.push('G4 revision: the lesson came back unchanged; apply every note');
  if (failures.length) return failures;
  failures.push(...refIssues(topic, items, sealed, heldOut, refs).filter((m) => !m.startsWith('exit_ticket')).map((m) => `G0 ref ${m}`));
  const report = lessonReport(topic, ctx);
  failures.push(...report.filter((c) => !c.ok && c.id !== 'diagram').map((c) => `G1 ${c.id}: ${c.detail}`));
  for (const v of (topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.filter((x) => x.block.type === 'visual').map((x) => x.block)))) failures.push(...checkVisual(v).map((m) => `G6 ${m}`));
  // G6 for typed diagrams: schema, size, label length, term-first-use, alt text, chart units, and that it lays out
  const dg = report.find((c) => c.id === 'diagram');
  if (dg && !dg.ok) failures.push(...dg.detail.split(' · ').map((m) => `G6 ${m}`));
  // G2 for code cells: each runs with real Python (only when the G1 rows pass, so a malformed cell is reported once)
  if (!failures.length) failures.push(...lessonCellFailures(topic).map((m) => `G2 ${m}`));
  return failures;
}

export function lessonCellFailures(topic) {
  const jobs = lessonCellJobs(topic);
  if (!jobs.length) return [];
  const res = runPython(jobs);
  return jobs.map((j) => judge(j, res[j.id], res)).filter(Boolean);
}

// Every deterministic gate a lesson job runs on the author's output (no model rounds): format, G6 text diagrams, G0
// schema and references, G4 revision (a rewrite must change the lesson), the G1 rows, and G6 for widgets and typed
// diagrams. `cur` is the stub or the current topic. References are checked as the item gates check them: against the
// topic's items, sealed pools and held-out tests and the course's KCs and misconceptions (`lessonRefs`). Returns
// { merged, failures }. Also used by tools/lesson-apply.mjs.
export function lessonGates(cur, outTopic, { job, ctx = {}, items = [], sealed = {}, heldOut = {}, refs = {}, provenance = null, validate = validator() } = {}) {
  const topic = stripNulls(outTopic || {});
  const format = formatFailure(topic, cur);
  if (format) return { merged: null, failures: [format] };
  const shape = authorShapeIssues(topic);
  const forbidden = forbiddenFailure(topic);
  if (shape.length || forbidden) return { merged: null, failures: [...(forbidden ? [forbidden] : []), ...shape] };
  const fenced = fencedFailure(topic);
  if (fenced) return { merged: null, failures: [fenced] };
  const merged = mergeLesson(cur, topic, { job, exitTicket: cur.status === 'stub' ? [] : cur.exit_ticket || [], provenance });
  return { merged, failures: topicGates(merged, { ctx, items, sealed, heldOut, refs, validate, revisedFrom: cur.status !== 'stub' ? cur : null }) };
}

// The same gates on a topic.json as stored (no merge, no revision check, nothing written): `lesson-apply --check`.
export function storedLessonGates(topic, { ctx = {}, items = [], sealed = {}, heldOut = {}, refs = {}, validate = validator() } = {}) {
  const format = formatFailure(topic || {});
  if (format) return [format];
  const shape = authorShapeIssues(topic);
  if (shape.length) return shape;
  const fenced = fencedFailure(topic);
  if (fenced) return [fenced];
  return topicGates(topic, { ctx, items, sealed, heldOut, refs, validate });
}

export const STAGED_FILES = { stock: ['items.json'], forms: ['A.json', 'B.json'], transfer: ['transfer.json'], forge: ['items.json'], restock: ['items.json'], probe: ['pools.json'], patch: ['items.json'] };

export function stagedItems(job) {
  return (STAGED_FILES[job.spec.kind] || []).flatMap((f) => { const x = readStaged(job.spec.id, f); return f === 'pools.json' ? Object.values(x || {}).flat() : x || []; });
}
export function unverifiedItems(job) {
  const un = readStaged(job.spec.id, 'unverified.json');
  const all = stagedItems(job);
  return un ? all.filter((x) => un.includes(x.id)) : all;
}
const setUnverified = (job, ids) => writeStaged(job.spec.id, 'unverified.json', ids);

function integrateStaged(job) {
  const id = job.spec.id, t = job.spec.topic, kind = job.spec.kind;
  if (['stock', 'forge', 'restock'].includes(kind)) {
    const items = readStaged(id, 'items.json');
    writeJson(join(tdir(t), 'items.json'), [...readItems(t).filter((x) => !items.some((y) => y.id === x.id)), ...items]);
    if (kind === 'stock') writeJson(join(tdir(t), 'topic.json'), { ...readTopic(t), exit_ticket: readStaged(id, 'exit.json') });
    mergeHeld(t, readStaged(id, 'held-out.json'));
    return `${t}: ${items.length} ${kind === 'forge' ? 'Forge' : kind === 'restock' ? 'restock' : 'practice and exit'} items integrated`;
  }
  if (kind === 'forms') {
    for (const f of ['A', 'B']) writeJson(join(tdir(t), 'sealed', `${f}.json`), readStaged(id, `${f}.json`));
    if (!existsSync(join(tdir(t), 'sealed', 'transfer.json'))) writeJson(join(tdir(t), 'sealed', 'transfer.json'), []);
    mergeHeld(t, readStaged(id, 'held-out.json'));
    return `${t}: forms A and B sealed (${readStaged(id, 'A.json').length} + ${readStaged(id, 'B.json').length} items)`;
  }
  if (kind === 'transfer') {
    writeJson(join(tdir(t), 'sealed', 'transfer.json'), readStaged(id, 'transfer.json'));
    mergeHeld(t, readStaged(id, 'held-out.json'));
    return `${t}: transfer pool sealed`;
  }
  if (kind === 'probe') {
    const pools = readStaged(id, 'pools.json');
    for (const [topic, items] of Object.entries(pools)) writeJson(join(tdir(topic), 'placement.json'), items);
    const idx = readJson(at('courses', 'index.json'));
    idx.probe_pools = { ...(idx.probe_pools || {}), [job.spec.course]: Object.keys(pools) };
    writeJson(at('courses', 'index.json'), idx);
    return `probe pool: ${Object.keys(pools).length} topics × 2 L2 placement items`;
  }
  return '';
}

function rounds(key) { const p = at('desk', 'rounds.json'); return existsSync(p) ? readJson(p)[key] || 0 : 0; }
function bumpRound(key) { const p = at('desk', 'rounds.json'); const r = existsSync(p) ? readJson(p) : {}; r[key] = (r[key] || 0) + 1; writeJson(p, r); return r[key]; }
export function verifyRound(t, key) { return readVerify(t).rounds?.[key] || 0; }
function bumpVerifyRound(t, key) { const v = readVerify(t); writeVerify(t, { rounds: { ...(v.rounds || {}), [key]: (v.rounds?.[key] || 0) + 1 } }); }
function writeVerify(t, patch) { writeJson(join(tdir(t), 'verify.json'), { ...readVerify(t), ...patch }); }

function acceptStaged(job, { now, log, note }) {
  const j = accept(job, { now, note });
  saveState(j);
  log(`✓ ${job.spec.id}: ${integrateStaged(j)}`);
  return j;
}

function dropDisputed(root, disputedIds, { now, log, gate }) {
  for (const f of STAGED_FILES[root.spec.kind]) {
    const x = readStaged(root.spec.id, f);
    if (f === 'pools.json') continue;
    writeStaged(root.spec.id, f, x.filter((y) => !disputedIds.includes(y.id)));
  }
  if (root.spec.kind === 'stock') writeStaged(root.spec.id, 'exit.json', (readStaged(root.spec.id, 'exit.json') || []).filter((y) => !disputedIds.includes(y)));
  const t = root.spec.topic;
  const p = profiles();
  let checks = [];
  if (root.spec.kind === 'stock') checks = g1(stockReport({ ...readTopic(t), exit_ticket: readStaged(root.spec.id, 'exit.json') }, readStaged(root.spec.id, 'items.json'), {}, p), ['practice', 'kinds', 'exit']);
  if (root.spec.kind === 'forms') checks = g1(stockReport({ ...readTopic(t), exit_ticket: practiceFor(t).exit }, practiceFor(t).items, { A: readStaged(root.spec.id, 'A.json'), B: readStaged(root.spec.id, 'B.json') }, p), ['form-A', 'form-B']);
  if (root.spec.kind === 'probe' || checks.length) {
    let b = reject({ ...root, state: { ...root.state, attempt: 2 } }, { now, failures: [`${gate}: ${disputedIds.length} item(s) still disputed after ${MAX_ROUNDS} patch rounds`, ...checks] });
    b = { ...b, state: { ...b.state, gap: [`${disputedIds.length} item(s) disputed after ${MAX_ROUNDS} patch rounds: ${disputedIds.join(', ')}`, ...checks] } };
    saveState(b);
    log(`■ ${root.spec.id}: blocked, a visible gap (${disputedIds.join(', ')})`);
    return;
  }
  setUnverified(root, []);
  acceptStaged(root, { now, log, note: `${gate}: dropped ${disputedIds.length} disputed item(s) after ${MAX_ROUNDS} patch rounds; quotas still hold` });
}

function openPatch(root, disputed, { now, log, gate }) {
  const key = `patch:${root.spec.id}`;
  const ids = disputed.map((d) => d.item);
  if (rounds(key) >= MAX_ROUNDS) return dropDisputed(root, ids, { now, log, gate });
  bumpRound(key);
  const all = stagedItems(root);
  const items = ids.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const t = items[0]?.topic || root.spec.topic;
  const topic = readTopic(t);
  const j = enqueue({ kind: 'patch', course: root.spec.course, topic: t, priority: root.spec.priority, now, inputs: { inputs: {
    topic: { id: t, title: topic.title, kcs: topic.kcs.map((k) => ({ id: k.id, statement: k.statement })), misconceptions: topic.misconceptions || [] },
    lesson: topic.parts ? lessonText(topic) : null, items, notes: disputed.map((d) => `${d.item}: ${gate} — ${d.why}`) }, referee: { root: root.spec.id, integrated: false } } });
  log(`↻ ${root.spec.id}: ${items.length} disputed item(s) → patch job ${j.spec.id} (round ${rounds(key)})`);
}

function onSolve(v, { now, log }) {
  for (const pid of v.parents) {
    const job = loadJob(pid);
    if (!job || job.state.state !== 'validating') continue;
    const unv = new Set(unverifiedItems(job).map((x) => x.id));
    const disputed = [
      ...v.disagree.filter((d) => unv.has(d.item)).map((d) => ({ item: d.item, why: `the blind solver answered ${JSON.stringify(d.response)}, the key says ${d.key}. Solver's reasoning: ${d.note || '(none)'}` })),
      ...v.missing.filter((m) => unv.has(m)).map((m) => ({ item: m, why: 'the blind solver could not answer it: the stem may be ambiguous or missing information' })),
    ];
    if (job.spec.kind === 'patch') {
      const i = ins(job);
      const revised = readStaged(pid, 'items.json');
      const good = revised.filter((x) => !disputed.some((d) => d.item === x.id));
      const j = accept(job, { now, note: `G3: ${good.length}/${revised.length} revised item(s) agree` });
      saveState(j);
      if (i.integrated) {
        for (const file of i.files || []) { const p = join(tdir(job.spec.topic), file); if (existsSync(p)) writeJson(p, readJson(p).map((x) => good.find((y) => y.id === x.id) || x)); }
        log(`✓ ${pid}: ${good.length} integrated item(s) revised`);
        continue;
      }
      const root = loadJob(i.root);
      for (const f of STAGED_FILES[root.spec.kind]) {
        if (f === 'pools.json') { const pools = readStaged(root.spec.id, f); for (const k of Object.keys(pools)) pools[k] = pools[k].map((x) => good.find((y) => y.id === x.id) || x); writeStaged(root.spec.id, f, pools); continue; }
        writeStaged(root.spec.id, f, readStaged(root.spec.id, f).map((x) => good.find((y) => y.id === x.id) || x));
      }
      const left = unverifiedItems(root).map((x) => x.id).filter((id) => !good.some((y) => y.id === id));
      setUnverified(root, left);
      log(`  ${pid}: ${good.length} revised item(s) verified and returned to ${root.spec.id}`);
      if (!left.length) acceptStaged(root, { now, log, note: 'G3: every staged item agrees with the blind solver' });
      else if (disputed.length) openPatch(root, disputed, { now, log, gate: 'G3' });
      continue;
    }
    setUnverified(job, disputed.map((d) => d.item));
    if (!disputed.length) acceptStaged(job, { now, log, note: `G3: ${unv.size} item(s) agree with the blind solver` });
    else openPatch(job, disputed, { now, log, gate: 'G3' });
  }
}

function enqueueRevision(t, courseId, notes, { now, priority = 1 }) {
  const topic = readTopic(t);
  const body = isScreens(topic) ? { format: topic.format, recall: topic.recall, screens: topic.screens, deeper: topic.deeper, visual_fit: topic.visual_fit }
    : isFlow(topic) ? { hook: topic.hook, answer: topic.answer, flow: topic.flow, deeper: topic.deeper, visual_fit: topic.visual_fit }
    : isV2(topic) ? { answer: topic.answer, example: topic.example, how: topic.how, check: topic.check, deeper: topic.deeper, visual_fit: topic.visual_fit } : { parts: topic.parts };
  return enqueue({ kind: 'lesson', course: courseId, topic: t, priority, now, inputs: { inputs: { ...lessonInputs(t, courseId), revise: { lesson: { ...body, glossary: topic.glossary, recap: topic.recap, misconceptions: topic.misconceptions, anticipated_doubts: topic.anticipated_doubts, depth_threads: topic.depth_threads }, notes } } }, bind: { topic: `atlas/topics/${t}/topic.json` } });
}

function reviseLesson(t, courseId, notes, { now, log, gate }) {
  if (verifyRound(t, 'lesson') >= MAX_ROUNDS) { writeVerify(t, { gap: [...(readVerify(t).gap || []), `${gate}: still failing after ${MAX_ROUNDS} lesson revisions`] }); log(`■ ${t}: lesson gap after ${MAX_ROUNDS} revisions (${gate})`); return; }
  bumpVerifyRound(t, 'lesson');
  const j = enqueueRevision(t, courseId, notes, { now });
  log(`↻ ${t}: lesson revision ${j.spec.id} queued after ${gate}`);
}

// A learner's "Change this course" request to rewrite a written lesson. It queues the author's revise mode like the
// Referee's own revisions, so G0/G1/G6 run on the result and the novice and critic checks run again before the
// lesson is final. It does not use up the Referee's repair rounds. Returns null when there is nothing to revise or a
// lesson job for the topic is already open.
export function queueRevision(t, courseId, notes, { now = Date.now(), log = () => {} } = {}) {
  const topic = readTopic(t);
  if (!topic || topic.status === 'stub') return null;
  if (loadJobs().some((j) => j.spec.topic === t && j.spec.kind === 'lesson' && ['queued', 'leased', 'submitted', 'validating'].includes(j.state.state))) { log(`${t}: a lesson job is already open; the revision waits for it`); return null; }
  const j = enqueueRevision(t, courseId, notes, { now });
  writeQueue(now);
  log(`↻ ${t}: lesson revision ${j.spec.id} queued at the learner's request`);
  return { topic: t, job: j.spec.id };
}

function onReview(job, v, { now, log }) {
  const t = job.spec.topic;
  bumpVerifyRound(t, 'review');
  if (!v.blocking.length) { writeVerify(t, { review: { ok: true, content: v.content, job: job.spec.id, warn: v.warn.map((w) => `${w.target}: ${w.claim}`) } }); log(`✓ ${t}: critic review clean (${v.warn.length} warn)`); return; }
  writeVerify(t, { review: { ok: false, content: v.content, job: job.spec.id, blocking: v.blocking.map((b) => `${b.target}: ${b.claim} Fix: ${b.fix}`) } });
  if (verifyRound(t, 'review') >= MAX_REVIEW_ROUNDS) { writeVerify(t, { gap: [...(readVerify(t).gap || []), `G4 critic: ${v.blocking.length} blocking finding(s) remain after ${MAX_REVIEW_ROUNDS} reviews`] }); log(`■ ${t}: visible gap — ${v.blocking.length} critic finding(s) after ${MAX_REVIEW_ROUNDS} reviews`); return; }
  const all = [...readItems(t), ...Object.values(readSealed(t)).flat()];
  const kcIds = readTopic(t).kcs.map((k) => k.id);
  const kcHits = v.blocking.flatMap((f) => kcIds.filter((k) => f.target === k || String(f.fix).includes(k) || String(f.claim).includes(k)).map((k) => ({ f, k })));
  if (kcHits.length) {
    const p = join(courseContext(job.spec.course).dir, 'author-fixes.json');
    const doc = existsSync(p) ? readJson(p) : { schema: 'adhy.author-fixes/1', fixes: [] };
    for (const { f, k } of kcHits) if (!doc.fixes.some((x) => x.kc === k && !x.applied)) doc.fixes.push({ finding: `${job.spec.id}:${f.id}`, severity: 'blocking', topic: t, kc: k, claim: f.claim, fix: f.fix, applied: false });
    writeJson(p, doc);
    log(`↻ ${t}: the critic's finding touches the KC contract (${[...new Set(kcHits.map((x) => x.k))].join(', ')}) → KC fix for adhy-author`);
  }
  const lessonNotes = [];
  const byItem = new Map();
  for (const f of v.blocking) {
    const it = all.find((x) => x.id === f.target || String(f.target).endsWith(x.id) || x.id.endsWith(`/${f.target}`));
    if (it) byItem.set(it.id, { item: it, why: `G4 critic: ${f.claim} Fix: ${f.fix}` });
    else lessonNotes.push(`G4 critic on ${f.target}: ${f.claim} Fix: ${f.fix}`);
  }
  if (lessonNotes.length) reviseLesson(t, job.spec.course, lessonNotes, { now, log, gate: 'G4 critic' });
  if (byItem.size) {
    const items = [...byItem.values()].map((b) => b.item);
    const topic = readTopic(t);
    const files = [...new Set(items.map((x) => (['set', 'exit'].includes(x.use) ? 'items.json' : x.use === 'transfer' ? 'sealed/transfer.json' : `sealed/${x.form}.json`)))];
    const j = enqueue({ kind: 'patch', course: job.spec.course, topic: t, priority: job.spec.priority, now, inputs: { inputs: {
      topic: { id: t, title: topic.title, kcs: topic.kcs.map((k) => ({ id: k.id, statement: k.statement })), misconceptions: topic.misconceptions || [] },
      lesson: lessonText(topic), items, notes: [...byItem.values()].map((b) => `${b.item.id}: ${b.why}`) }, referee: { integrated: true, files } } });
    log(`↻ ${t}: ${items.length} item(s) flagged by the critic → patch job ${j.spec.id}`);
  }
}

function onNovice(job, v, { now, log }) {
  const t = job.spec.topic;
  if (!v.blocking.length && !v.wrong.length) { writeVerify(t, { novice: { ok: true, lesson: v.lesson, job: job.spec.id, minor: v.minor } }); log(`✓ ${t}: novice simulation clean (${v.minor} minor note(s))`); return; }
  const notes = [...v.blocking.map((a) => `G4 novice had to assume "${a.term}" (${a.where}): ${a.why}`), ...v.wrong.map((w) => `G4 novice answered exit item ${w.item} with ${JSON.stringify(w.response)} (key ${w.key}): ${w.note}`)];
  writeVerify(t, { novice: { ok: false, lesson: v.lesson, job: job.spec.id, notes } });
  reviseLesson(t, job.spec.course, notes, { now, log, gate: 'G4 novice' });
}

export function finalizeTopic(t, courseId) {
  const topic = readTopic(t);
  if (!topic || topic.status !== 'drafted') return null;
  if (loadJobs().some((j) => j.spec.topic === t && ['queued', 'leased', 'submitted', 'validating'].includes(j.state.state))) return null;
  const items = readItems(t), sealed = readSealed(t), v = readVerify(t);
  if (!items.some((x) => x.use === 'set') || !(sealed.A || []).length) return null;
  if (!v.novice?.ok || v.novice.lesson !== lessonSha(topic)) return null;
  if (!v.review?.ok || v.review.content !== contentSha(t)) return null;
  if ([...stockReport(topic, items, sealed, profiles(), { noTest: lessonCtx(t, courseId).noTest }), ...lessonReport(topic, lessonCtx(t, courseId))].some((c) => !c.ok)) return null;
  writeJson(join(tdir(t), 'topic.json'), { ...topic, status: 'stocked' });
  const u = courseContext(courseId).course.placements[t]?.unit;
  const fu = u ? finalizeUnit(courseId, u) : null;
  return `${t}: stocked${fu ? `; ${fu}` : ''}`;
}

export function finalizeUnit(courseId, unitId) {
  const { unit, dir } = courseContext(courseId);
  const u = unit(unitId);
  if (!u || u.status === 'stocked') return null;
  const atlas = { topics: Object.fromEntries(u.topics.map((x) => [x.id, readTopic(x.id)])) };
  if (!unitComplete(u, atlas)) return null;
  writeJson(join(dir, 'units', `${u.id}.json`), { ...u, tests: { unit: 'unit-test@1', forms: ['A', 'B'] }, est_min: u.topics.reduce((a, x) => a + (atlas.topics[x.id].est_min || 0), 0), status: 'stocked' });
  return `${u.id} stocked`;
}

export function submitJob(id, { now = Date.now(), log = () => {} } = {}) {
  let job = loadJob(id);
  if (!job) throw new Error(`no job ${id}`);
  if (job.state.state !== 'leased') throw new Error(`${id} is ${job.state.state}; only a leased job can be submitted`);
  job = submit(job, { now });
  const changed = changedInputs(job.spec);
  if (changed.length) {
    const spec = refreshInputs(job.spec);
    job = spec ? stale({ ...job, spec }, { now, inputs: changed }) : unbindable(job, { now, inputs: changed });
    saveState(job);
    writeQueue(now);
    log(spec ? `↺ ${id}: inputs changed (${changed.join(', ')}); re-bound and re-queued` : `■ blocked ${id}: inputs changed (${changed.join(', ')}) and it cannot be re-bound`);
    return job;
  }
  const out = readOut(id);
  job = validating(job, { now });
  let r;
  if (!out) r = { failures: ['no out/result.json'] };
  else { try { r = HANDLERS[job.spec.kind](job, stripNulls(out)); } catch (e) { r = { failures: [`Referee could not read the output: ${e.message}`] }; } }
  if (r.failures?.length) r.failures = [...focusErrors(r.failures.filter((f) => f.startsWith('G0 schema ')).map((f) => f.slice(10))).map((f) => `G0 schema ${f}`), ...r.failures.filter((f) => !f.startsWith('G0 schema '))];
  if (r.failures?.length) {
    job = reject(job, { now, failures: r.failures });
    saveState(job);
    log(`${job.state.state === 'blocked' ? '■ blocked' : '✗ rejected'} ${id}: ${r.failures.length} gate failure(s): ${r.failures.slice(0, 3).join(' | ').slice(0, 400)}`);
  } else if (r.stage) {
    for (const [f, x] of Object.entries(r.stage)) writeStaged(id, f, x);
    job = validating(job, { now, note: 'staged: deterministic gates pass; awaiting the G3 blind solve' });
    saveState(job);
    log(`◐ ${id}: G0/G1/G2/G5 pass; staged for G3`);
  } else if (r.integrate) {
    job = accept(job, { now });
    saveState(job);
    log(`✓ ${id}: ${r.integrate()}`);
  } else if (r.verdict) {
    job = accept(job, { now });
    saveState(job);
    if (job.spec.kind === 'solve') onSolve(r.verdict, { now, log });
    if (job.spec.kind === 'novice') onNovice(job, r.verdict, { now, log });
    if (job.spec.kind === 'review') onReview(job, r.verdict, { now, log });
  }
  const topics = new Set([job.spec.topic, ...(job.spec.kind === 'solve' ? [] : [])].filter(Boolean));
  for (const t of topics) { const f = job.spec.course ? finalizeTopic(t, job.spec.course) : null; if (f) log(`● ${f}`); }
  if (job.spec.unit) { const f = finalizeUnit(job.spec.course, job.spec.unit); if (f) log(`● ${f}`); }
  writeQueue(now);
  return loadJob(id);
}

export function reopenGap(t, courseId, { now = Date.now(), log = () => {}, note = '' } = {}) {
  const v = readVerify(t);
  if (!v.gap && v.review?.ok !== false) throw new Error(`${t} has no visible gap to reopen`);
  const job = loadJob(v.review.job);
  const out = readOut(v.review.job);
  writeVerify(t, {
    gap: undefined,
    rounds: { ...(v.rounds || {}), review: MAX_REVIEW_ROUNDS - 2, lesson: Math.min(v.rounds?.lesson || 0, MAX_ROUNDS - 1) },
    reopened: [...(v.reopened || []), { at: new Date(now).toISOString(), by: 'user', findings: (v.review.blocking || []).length, note }],
  });
  log(`↺ ${t}: gap reopened by the user: one more repair round, then a final review`);
  onReview(job, { blocking: out.items.filter((x) => x.severity === 'blocking'), warn: out.items.filter((x) => x.severity !== 'blocking'), content: v.review.content }, { now, log });
  writeQueue(now);
}
