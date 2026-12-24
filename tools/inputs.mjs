import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { at, code, readJson, diagramValidator } from './node.mjs';
import { QUOTA, sizeKey } from '../app/core/stock.js';
import { contractItems } from '../app/core/contracts.js';
import { lessonText, stripKeys } from '../app/core/referee.js';
import { benchNames, FLOW_CAPS, STEP_BLOCKS } from '../app/core/lesson.js';
import { FORMATS, screenShaped, SCREEN_TOPIC, SITTING_MINUTES, SCREEN_CAPS, SCREEN_BLOCKS, SCREEN_LAYOUTS, SYSTEMS } from '../app/core/screens.js';
import { laterTerms } from '../app/core/diagram.js';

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
  exemplarCache = { items };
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

// The unit's bench is its running product: a lesson and its practice items may use it, so its numbers carry from lesson
// to lesson (LESSON-DESIGN §5); exit tickets and sealed forms must not name it.
const unitBrief = (u, { lesson = false } = {}) => (u ? {
  id: u.id, title: u.title, outcome: u.outcome || null, case_study: !!u.case_study,
  bench: u.bench || null, ...(!lesson ? { capstone: u.capstone?.prompt_md || null } : {}),
} : null);
const productName = (u) => benchNames(u).join(', ') || "the unit's bench";
export const runningProduct = (u) => `the unit's running product (${productName(u)}) may run through the lesson and its practice items, with the bench's numbers; it is optional: where the simplest real example (a browser, google.com, a phone) teaches better, use that. Exit-ticket items and sealed forms never name it`;
const unitFor = (topicId, courseId) => { try { const ctx = courseContext(courseId); return ctx.unit(ctx.unitOf(topicId)); } catch { return null; } };
const freshContexts = (u, what) => (u?.case_study ? 'case-study unit: the unit bench may appear in every item' : `${what} never name the unit's running product (${productName(u)}): they test the idea in a fresh, plain real-world context`);

// What the lesson gates need beyond the topic: the unit's bench (G1) and, for the diagram gate (G6), the terms a later
// lesson of the course introduces, the diagram schema and a check that an image file exists.
export function lessonCtx(topicId, courseId) {
  // app/assets/ pictures ship with the app (the code folder); atlas/assets/ ones are the course's (the content folder)
  const file = (p) => (p.startsWith('app/') ? code(p) : at(p));
  const visual = { validate: diagramValidator(), exists: (p) => existsSync(file(p)), bytes: (p) => { try { return statSync(file(p)).size; } catch { return 0; } } };
  const termCourse = courseId || courseOf(topicId);
  if (termCourse) {
    const { course } = courseContext(termCourse);
    const order = Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
    visual.later = laterTerms(order, Object.fromEntries(order.map((id) => [id, readTopic(id)]).filter(([, t]) => t)), topicId);
  }
  if (!courseId) return visual;
  const ctx = courseContext(courseId);
  const u = ctx.unit(ctx.unitOf(topicId));
  return { bench: benchNames(u), caseStudy: !!u?.case_study, ...(u ? { desk: u.page === 'desk' } : {}), ...visual };
}

// The course a topic is placed in (the first listed in courses/index.json), or null.
export function courseOf(topicId) {
  const idx = at('courses', 'index.json');
  if (!existsSync(idx)) return null;
  return readJson(idx).courses.find((c) => existsSync(at('courses', c, 'course.json')) && readJson(at('courses', c, 'course.json')).placements?.[topicId]) || null;
}

export const lessonExemplar = () => readJson(code('framework', 'lesson-exemplar.json'));

// The caps a flow lesson of this size is held to (the Referee's G1 rows read the same FLOW_CAPS).
export function flowSizeRules(size) {
  const C = FLOW_CAPS;
  const k = C.steps[size] ? size : 'standard';
  return {
    size,
    steps: C.steps[k], doing_steps: C.doing[k], concrete_within_first_steps: C.concrete_within,
    main_words_max: C.main[k], words_max: C.total[k],
    hook_words_max: C.hook, answer_words_max: C.answer, answer_sentences_max: 2, title_words_max: C.title,
    step_md_words_max: C.step_md, lead_in_words_max: C.lead, worked_steps: C.worked_steps, worked_step_words_max: C.worked_step,
    step_blocks: STEP_BLOCKS,
    compare_max: { columns: C.compare_columns, rows: C.compare_rows, cell_words: C.compare_cell }, text_code_lines_max: C.text_code_lines,
    diagrams_or_tables_in_flow_max: C.diagrams, widgets_in_flow_max: C.widgets, callouts_in_flow_max: C.callouts, deeper_diagrams_max: C.deeper_diagrams,
    turn_prompt_words_max: C.prompt, turn_explain_words_max: C.explain, turn_why_words_max: C.why,
    words_counted: 'main: what the learner reads before acting (hook md, guess prompt and options, answer, step titles and md, callouts, worked examples, turn prompts, option text, items, bucket labels, fill sentences). Feedback (why_md, explain_md) counts towards no cap. total: main + recap + Go deeper.',
    recap: { ask_words_max: C.ask, points: C.points, point_words_max: C.point, pitfall_words_max: C.pitfall },
    deeper_max: C.deeper_sections, deeper_words_max: C.deeper,
  };
}

// The rules a screen lesson is held to (the Referee's G1 rows read the same SCREEN_CAPS and FORMATS): per-piece limits,
// no total word cap and no step count; each format's usual screens and sittings (warnings, never caps) and its signature.
export function screenRules() {
  const C = SCREEN_CAPS, F = FLOW_CAPS;
  const span = ([a, b]) => `${a}–${b}`;
  return {
    formats: Object.fromEntries(Object.entries(FORMATS).map(([id, f]) => [id, { title: f.title, screens_usual: span(f.screens), sittings_usual: f.sittings, needs: f.needs({ screens: [] }) }])),
    screen: { title_words_max: C.title, md_words_max: C.md, after_md_words_max: C.after_md, blocks_max: C.blocks, blocks: SCREEN_BLOCKS, layouts: SCREEN_LAYOUTS, introduces_max: C.introduces, option_words_max: C.option },
    turns: { prompt_words_max: F.prompt, open_prompt_words_max: F.open_prompt, explain_words_max: F.explain, why_words_max: F.why, open_rubric: span(F.open_rubric), open_point_words_max: F.open_point, open_model_words_max: F.open_model, carry_label_words_max: F.carry_label },
    recall: span(C.recall), sitting_screens: span(C.sitting_screens), sitting_title_words_max: C.sitting_title, sitting_recap_words_max: C.sitting_recap, skip_label_words_max: C.skip_label,
    then: 'optional second turn on a screen ({ turn, guess?, after_md? }): it opens once the first turn is answered, after its after_md; the same turn caps; after_md_words_max as for a screen',
    sitting_end_recap: { where: 'sitting.recap on the first screen of every sitting but the last; shown at the end of that sitting', points: span(C.sitting_points), point_words_max: F.point, ask_words_max: F.ask, pitfall_words_max: F.pitfall },
    carried_turns: span(C.carried_turns), systems: Object.keys(SYSTEMS), systems_variants: span(C.systems), system_blocks: span(C.system_blocks),
    recap: 'optional; when given, held to the flow lesson recap caps', deeper_max: SCREEN_TOPIC.deeper_sections, deeper_words_max: F.deeper,
    format_size: 'a format\'s usual screens and sittings are advice (a warning, L24), never a cap: never cut a screen that teaches; add a sitting instead',
    minutes: `no minute cap: the screens the lesson needs decide its length; keep each sitting under about ${SITTING_MINUTES} minutes (a warning, L24) by adding a sitting break`,
    kcs: `micro 1, standard 2–3, big ${SCREEN_TOPIC.big_kcs.join('–')}`,
  };
}

export function lessonInputs(topicId, courseId, { fixes = [], previous = null } = {}) {
  const ctx = courseContext(courseId);
  const stub = readTopic(topicId);
  const u = ctx.unit(ctx.unitOf(topicId));
  return {
    stub: { ...stub, status: undefined },
    course: { id: ctx.course.id, title: ctx.course.title, target: ctx.course.goal.target, depth: ctx.course.goal.depth, outcomes: ctx.course.outcomes.map((o) => `${o.id}: ${o.text}`) },
    unit: unitBrief(u, { lesson: true }),
    prerequisites: prereqs(stub, ctx),
    ...earlierTerms(topicId, ctx),
    ...(stub.format ? { shape: `screen lesson, format ${stub.format}`, screen_rules: screenRules() } : { size_rules: flowSizeRules(stub.size) }),
    running_example: u?.case_study ? 'case-study unit: the unit bench may run through the lesson, after the answer' : runningProduct(u),
    fixes,
    exemplar: lessonExemplar(),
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
  const u = ctx.unit(ctx.unitOf(topicId));
  return {
    topic: topicDigest(t), lesson: lessonText(t), unit: unitBrief(u, { lesson: true }),
    running_example: u?.case_study ? 'case-study unit: the unit bench may appear in every item' : `practice items (use set) may use the unit's running product (${productName(u)}); exit-ticket items never name it: they test the idea in a fresh, plain real-world context`,
    quotas: { practice_L1_L2_L3: q.practice, exit_ticket: { min: q.exit[0], max: q.exit[1], levels: screenShaped(t) ? `L1–L${SCREEN_TOPIC.exit_level_max}` : 'L1–L2' }, kinds_in_practice_min: 4, ids: `${topicId}/set-<n> and ${topicId}/exit-<n> (the Referee renumbers)` },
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
    running_example: freshContexts(unitFor(topicId, courseId), 'sealed items'),
    exemplars: exemplars().items,
  };
}

export function transferInputs(topicId, courseId, { avoid = [] } = {}) {
  const t = readTopic(topicId);
  const mode = t.mode || t.mode_hint;
  return { topic: topicDigest(t), lesson: lessonText(t), contract: mode === 'quiz' ? { mcq: 2 * t.kcs.length, predict: 0, note: 'scenario MCQs in new contexts' } : { mcq: 0, predict: t.kcs.length + 1, note: 'predicts from a different template family' }, running_example: freshContexts(unitFor(topicId, courseId), 'transfer items'), avoid: avoid.map((x) => ({ family: x.family, prompt: x.prompt_md.slice(0, 120) })), exemplars: exemplars().items };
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
    items: items.map((x) => ({ id: x.id, use: x.use, kind: x.kind, level: x.level, kcs: x.kcs, prompt: x.prompt_md, context: x.context_md, ...(x.code ? { code: x.code } : {}), options: x.options?.map((o) => `${o.id}${o.correct ? '*' : ''}: ${o.md}`), answer: x.answer, solution: x.solution_md?.slice(0, 600) })),
    sources,
  };
}
