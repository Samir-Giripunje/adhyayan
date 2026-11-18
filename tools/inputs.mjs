import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { at, code, readJson } from './node.mjs';
import { QUOTA, LESSON, sizeKey } from '../app/core/stock.js';
import { contractItems } from '../app/core/contracts.js';
import { lessonText, stripKeys } from '../app/core/referee.js';

const tdir = (t) => at('atlas', 'topics', t);
export const readTopic = (t) => (existsSync(join(tdir(t), 'topic.json')) ? readJson(join(tdir(t), 'topic.json')) : null);
export const readItems = (t) => (existsSync(join(tdir(t), 'items.json')) ? readJson(join(tdir(t), 'items.json')) : []);
export function readSealed(t) {
  const out = {};
  for (const f of ['A', 'B', 'transfer']) { const p = join(tdir(t), 'sealed', `${f}.json`); if (existsSync(p)) out[f] = readJson(p); }
  return out;
}
export const readPlacement = (t) => (existsSync(join(tdir(t), 'placement.json')) ? readJson(join(tdir(t), 'placement.json')) : []);
export const readHeldOut = (t) => (existsSync(join(tdir(t), 'held-out.json')) ? readJson(join(tdir(t), 'held-out.json')) : {});
export const readVerify = (t) => (existsSync(join(tdir(t), 'verify.json')) ? readJson(join(tdir(t), 'verify.json')) : {});

const EXEMPLAR_KINDS = ['single', 'multi', 'assert_reason', 'match', 'order', 'numeric', 'estimate', 'predict_output', 'trace', 'case', 'passage', 'complexity'];
let exemplarCache = null;
export function exemplars() {
  if (exemplarCache) return exemplarCache;
  const src = ['emb-keyword-gap', 'emb-features', 'emb-cosine', 'emb-model', 'emb-search'];
  const pool = src.flatMap((t) => [...readJsonCode(t, 'items.json'), ...readJsonCode(t, 'sealed/A.json')]);
  const items = EXEMPLAR_KINDS.map((k) => pool.find((x) => x.kind === k)).filter(Boolean).map(({ est_seconds, provenance, origin, ...x }) => x);
  const f = readJsonCode('emb-features', 'topic.json');
  const beat = f.parts[0].beats[0];
  const lesson = {
    note: 'Shape exemplar only (another course). Copy the structure, never the subject matter.',
    beat: { ...beat, blocks: beat.blocks.slice(0, 9) },
    misconceptions: f.misconceptions.slice(0, 1), glossary: f.glossary.slice(0, 2), recap: f.recap,
    anticipated_doubts: f.anticipated_doubts.filter((d) => d.beat === beat.id).slice(0, 2), depth_threads: f.depth_threads.slice(0, 2),
  };
  exemplarCache = { items, lesson };
  return exemplarCache;
}
function readJsonCode(t, f) {
  const p = code('atlas', 'topics', t, f);
  return existsSync(p) ? readJson(p) : [];
}

const kcLines = (t) => t.kcs.map((k) => ({ id: k.id, statement: k.statement }));

export function courseContext(courseId) {
  const dir = at('courses', courseId);
  const course = readJson(join(dir, 'course.json'));
  const unitOf = (t) => course.placements[t]?.unit;
  const unit = (u) => (existsSync(join(dir, 'units', `${u}.json`)) ? readJson(join(dir, 'units', `${u}.json`)) : null);
  return { dir, course, unitOf, unit };
}

function prereqs(topic, ctx) {
  const seen = new Set();
  const out = [];
  const walk = (id, depth) => {
    if (seen.has(id) || depth > 2) return;
    seen.add(id);
    const t = readTopic(id);
    if (!t) return;
    out.push({ id, title: t.title, kcs: t.kcs.map((k) => k.statement), glossary: (t.glossary || []).map((g) => g.term) });
    for (const r of t.requires || []) walk(r, depth + 1);
  };
  for (const r of topic.requires || []) walk(r, 1);
  return out;
}

function earlierTerms(topicId, ctx) {
  const order = Object.entries(ctx.course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const before = order.slice(0, order.indexOf(topicId));
  const unitId = ctx.unitOf(topicId);
  return {
    earlier_in_unit: before.filter((id) => ctx.unitOf(id) === unitId).map((id) => { const t = readTopic(id); return { id, title: t.title, status: t.status, introduces: t.introduces }; }),
    terms_known: [...new Set(before.flatMap((id) => readTopic(id)?.introduces || []))],
  };
}

const unitBrief = (u) => (u ? { id: u.id, title: u.title, outcome: u.outcome || null, bench: u.bench || null, capstone: u.capstone?.prompt_md || null } : null);

export function lessonInputs(topicId, courseId, { fixes = [], previous = null } = {}) {
  const ctx = courseContext(courseId);
  const stub = readTopic(topicId);
  const L = LESSON[stub.size];
  return {
    stub: { ...stub, status: undefined },
    course: { id: ctx.course.id, title: ctx.course.title, target: ctx.course.goal.target, depth: ctx.course.goal.depth, outcomes: ctx.course.outcomes.map((o) => `${o.id}: ${o.text}`) },
    unit: unitBrief(ctx.unit(ctx.unitOf(topicId))),
    prerequisites: prereqs(stub, ctx),
    ...earlierTerms(topicId, ctx),
    size_rules: { size: stub.size, parts: L.parts, beats: L.beats, checks_in_beats: L.checks, standard_or_big: stub.size !== 'micro' },
    fixes,
    exemplar: exemplars().lesson,
    ...(previous ? { previous_attempt: previous } : {}),
  };
}

export function topicDigest(t) {
  return { id: t.id, title: t.title, size: t.size, mode: t.mode || t.mode_hint, kcs: kcLines(t), misconceptions: t.misconceptions || [], glossary: (t.glossary || []).map((g) => g.term) };
}

export function stockInputs(topicId, courseId) {
  const t = readTopic(topicId);
  const ctx = courseContext(courseId);
  const q = QUOTA[sizeKey(t)];
  return {
    topic: topicDigest(t), lesson: lessonText(t), unit: unitBrief(ctx.unit(ctx.unitOf(topicId))),
    quotas: { practice_L1_L2_L3: q.practice, exit_ticket: q.exit, kinds_in_practice_min: 4, ids: `${topicId}/set-<n> and ${topicId}/exit-<n> (the Referee renumbers)` },
    exemplars: exemplars().items,
  };
}

export function formsInputs(topicId, courseId, { practice = [] } = {}) {
  const t = readTopic(topicId);
  const mode = t.mode || t.mode_hint;
  return {
    topic: topicDigest(t), lesson: lessonText(t),
    contract: { mode, per_form: contractItems(mode, t.kcs.length), rule: mode === 'quiz' ? '2 mcq-class items per KC in each form' : 'n_KC + 1 predict-class items covering every KC in each form', disjoint: true },
    practice_to_avoid: practice.map((x) => ({ id: x.id, family: x.family, kind: x.kind, prompt: x.prompt_md.slice(0, 160) })),
    exemplars: exemplars().items,
  };
}

export function transferInputs(topicId, courseId, { avoid = [] } = {}) {
  const t = readTopic(topicId);
  const mode = t.mode || t.mode_hint;
  return { topic: topicDigest(t), lesson: lessonText(t), contract: mode === 'quiz' ? { mcq: 2 * t.kcs.length, predict: 0, note: 'scenario MCQs in new contexts' } : { mcq: 0, predict: t.kcs.length + 1, note: 'predicts from a different template family' }, avoid: avoid.map((x) => ({ family: x.family, prompt: x.prompt_md.slice(0, 120) })), exemplars: exemplars().items };
}

export function probeInputs(topics, courseId) {
  const ctx = courseContext(courseId);
  return {
    course: { title: ctx.course.title, target: ctx.course.goal.target },
    topics: topics.map((id) => { const t = readTopic(id); return { id, title: t.title, size: t.size, mode: t.mode_hint, kcs: kcLines(t), introduces: t.introduces }; }),
    rules: { per_topic: 2, level: 2, use: 'placement', classes: 'mcq or predict class only (no code, no judged)', purpose: 'a learner who already knows the topic answers both correctly in about a minute each; a learner who does not, misses at least one' },
    exemplars: exemplars().items.filter((x) => ['single', 'multi', 'numeric', 'estimate', 'case'].includes(x.kind)),
  };
}

export function outlineInputs(unitId, courseId) {
  const ctx = courseContext(courseId);
  const u = ctx.unit(unitId);
  const stage = ctx.course.stages.find((s) => s.units.includes(unitId));
  const units = ctx.course.stages.flatMap((s) => s.units);
  return {
    course: { title: ctx.course.title, goal: ctx.course.goal.text, target: ctx.course.goal.target, depth: ctx.course.goal.depth, outcomes: ctx.course.outcomes },
    stage: { id: stage.id, title: stage.title },
    unit: { id: u.id, title: u.title, halfway_after: u.halfway_after, topics: u.topics.map((x) => { const t = readTopic(x.id); return { id: x.id, title: t.title, tier: x.tier, order: x.order, kcs: t.kcs.map((k) => k.statement), requires: t.requires, introduces: t.introduces }; }) },
    previous_units: units.slice(0, units.indexOf(unitId)).map((id) => ctx.unit(id)).filter((x) => x && x.status !== 'stub').map((x) => ({ id: x.id, title: x.title, bench: x.bench })),
  };
}

export function sectionsInputs(unitId, courseId) {
  const ctx = courseContext(courseId);
  const u = ctx.unit(unitId);
  return {
    course: { title: ctx.course.title, target: ctx.course.goal.target, depth: ctx.course.goal.depth },
    unit: { id: u.id, title: u.title, outcome: u.outcome, bench: u.bench, capstone: u.capstone },
    topics: u.topics.map((x) => { const t = readTopic(x.id); return { id: x.id, title: t.title, tier: x.tier, kcs: kcLines(t), misconceptions: (t.misconceptions || []).map((m) => m.statement) }; }),
    rules: { interview: '4–10 questions (target interview)', cases: '2–4 Field cases (depth Working)', ids: 'iq-<slug>, case slugs' },
  };
}

export function labInputs(unitId, courseId) {
  const s = sectionsInputs(unitId, courseId);
  return { ...s, rules: { ladder: ['worked', 'faded', 'scratch', 'debug', 'build'], build: 'the build stage is the capstone, reduced to a function a learner can write in browser Python (no network, no threads)', tests: '≥ 2 per exercise; Python asserts; hidden tests run on Submit', ids: 'ex-<slug>' } };
}

export function forgeInputs(topicId, { level, levels, kinds = [], count = 5, avoid = [] }) {
  const t = readTopic(topicId);
  return { topic: topicDigest(t), lesson: lessonText(t), request: { level, ...(levels ? { levels, rule: `every item's level must be one of ${levels.join(', ')}` } : {}), kinds, count, use: 'set', note: 'Forge: extra practice the learner asked for; different contexts and families from the existing stock' }, avoid: avoid.map((x) => ({ family: x.family, kind: x.kind, prompt: x.prompt_md.slice(0, 140) })), exemplars: exemplars().items };
}

export function kcfixInputs(topicId, fixes) {
  const t = readTopic(topicId);
  return { topic: { id: t.id, title: t.title, kcs: kcLines(t) }, fixes: fixes.map((f) => ({ finding: f.finding, claim: f.claim, fix: f.fix, kc: f.kc })) };
}

export function solveInputs(items) {
  return { items: items.map(stripKeys) };
}

export function noviceInputs(topic, exitItems) {
  return { prerequisites: prereqs(topic, null).flatMap((p) => p.kcs), lesson: lessonText(topic), exit_ticket: exitItems.map(stripKeys) };
}

export function reviewInputs(topic, items, courseId) {
  const ctx = courseContext(courseId);
  const sources = readJson(join(ctx.dir, 'sources.json')).entries.filter((s) => (topic.sources || []).some((c) => c.source === s.id)).map((s) => ({ id: s.id, ref: s.ref, cited: (topic.sources || []).filter((c) => c.source === s.id).map((c) => c.entry) }));
  return {
    topic: { id: topic.id, title: topic.title, size: topic.size, mode: topic.mode, kcs: kcLines(topic), target: ctx.course.goal.target },
    lesson: lessonText(topic, { answers: true }),
    items: items.map((x) => ({ id: x.id, use: x.use, kind: x.kind, level: x.level, kcs: x.kcs, prompt: x.prompt_md, context: x.context_md, options: x.options?.map((o) => `${o.id}${o.correct ? '*' : ''}: ${o.md}`), answer: x.answer, solution: x.solution_md?.slice(0, 600) })),
    sources,
  };
}
