import { contractItems } from './contracts.js';
import { isV2, isFlow, v2Parts, flowParts, STEP_ID, RESERVED_STEP_SLUGS, stepSlug, flowWords, stepWords, mdText, words, lessonWords, hasDiagram, benchHits, WORD_CAPS, PART_CAPS, FLOW_CAPS, STEP_KINDS, STEP_BLOCKS, V2_BEAT } from './lesson.js';
import { lessonDiagrams, diagramIssues, visualFitIssues, flowVisuals, notOwn } from './diagram.js';
import { turnIssues, turnText, GUESS_FORMS } from './turn.js';
import { cellIssues, isTask, whitespaceIssues, foldIssues, onceIds } from './cell.js';
import { givenOf, givenIssues } from './given.js';
import { mdBlocks } from './project-steps.js';
import { lessonPath, screenFolders, fileKey } from './files.js';
import { besideIssues } from './desk-layout.js';
import { paperIssues } from './paper.js';
import { isScreens, screenShaped, SCREEN_TOPIC, sittingRecaps, FORMATS, FORMAT_IDS, SCREEN_CAPS, SCREEN_BLOCKS, SCREEN_LAYOUTS, SYSTEMS, LEARNER_SYSTEMS, covers, screenSlug, sittingsOf, sittingAt, formatAdvice, SCREEN_SANITY, screenParts, screenWords, revealIssues, carriedTurns, screenBlocks, screensText } from './screens.js';
import { isWorkScreen, hasProgram, sendsLines } from './work.js';
import { checkVisual } from './vstate.js';
import { roundIssues, reviewIssues, roundsIn, roundText } from './round.js';

// exit: the exit ticket's size as a range [fewest, most], so a design's exit ticket is neither padded nor cut to fit.
export const QUOTA = {
  micro: { practice: [2, 2, 2], exit: [2, 2] },
  'standard-2': { practice: [3, 4, 3], exit: [3, 5] },
  'standard-3': { practice: [3, 5, 4], exit: [3, 5] },
  big: { practice: [4, 5, 5], exit: [4, 6] },
};
export const exitSpan = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
export const LESSON = {
  micro: { beats: [1, 2], checks: [1, 2], parts: 1 },
  standard: { beats: [2, 4], checks: [2, 4], parts: 1 },
  big: { beats: [4, 5], checks: [4, 6], parts: 2 },
};
const PREDICT_DERIVED = new Set(['numeric', 'predict_output', 'trace', 'estimate']);

export const sizeKey = (t) => (t.size === 'standard' ? `standard-${t.kcs.length}` : t.size);
const check = (id, ok, detail) => ({ id, ok: !!ok, detail });
// A row that falls short of a count, without anything being broken for the learner: it passes, and says so (note).
const counted = (id, ok, note, detail) => ({ ...check(id, ok, detail), ...(ok && note ? { note: true } : {}) });

export function traceCells(md) {
  // Cells split on unescaped pipes only; `\|` inside a cell (Python's set union, say) is a literal |.
  const rows = String(md || '').split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')));
  if (rows.length < 2) return { header: [], body: [], blanks: [] };
  const [header, , ...body] = rows;
  const blanks = [];
  body.forEach((r, i) => r.forEach((c, j) => { if (c === '?') blanks.push(`${i},${j}`); }));
  return { header, body, blanks };
}

export function itemIssues(item, profiles) {
  const p = profiles.kinds[item.kind];
  const out = [];
  const bad = (m) => out.push(`${item.id}: ${m}`);
  if (!p?.renderer) return [`${item.id}: kind ${item.kind} has no registered renderer`];
  if (item.file != null && !['code', 'debug'].includes(item.kind)) bad(`file is for code and debug items (the name their code runs under), not ${item.kind}`);
  if (item.run != null && !['code', 'debug'].includes(item.kind)) bad(`run is for code and debug items (the given program that imports their file), not ${item.kind}`);
  if (item.given != null && !['code', 'debug'].includes(item.kind)) bad(`given files are for code and debug items, not ${item.kind}`);
  else out.push(...givenIssues(item.given, { file: item.file || 'main.py', run: item.run, where: item.id }));
  // a check that reads the learner's source back by the default name finds nothing when the code runs under its own
  // file, and passes without running (app/py-worker.js, tools/stock-check.mjs)
  if (item.file != null && ['code', 'debug'].includes(item.kind)) for (const t of item.tests?.visible || []) if (String(t?.code || '').includes('<your code>')) bad(`test ${t.id} reads "<your code>", but this item runs as ${item.file}: read linecache.getlines(__file__)`);
  if (item.class !== p.class) bad(`class ${item.class} ≠ ${p.class}`);
  if (item.level < p.min_rung) bad(`level L${item.level} below the kind's minimum L${p.min_rung}`);
  const opts = item.options || [];
  const correct = opts.filter((o) => o.correct).length;
  if (['single', 'pattern_id', 'case'].includes(item.kind) && (opts.length < 3 || correct !== 1)) bad('needs ≥ 3 options with exactly one correct');
  if (item.kind === 'multi' && (opts.length < 4 || correct < 2)) bad('needs ≥ 4 options with ≥ 2 correct');
  if (item.kind === 'assert_reason' && (opts.map((o) => o.id).join('') !== 'abcd' || correct !== 1)) bad('needs options a–d with exactly one correct');
  if (item.kind === 'match') {
    const ls = opts.filter((o) => /^l\d+$/.test(o.id)).map((o) => o.id), rs = new Set(opts.filter((o) => /^r\d+$/.test(o.id)).map((o) => o.id));
    const rows = item.answer?.rows || {};
    if (!ls.length || ls.some((l) => !rs.has(rows[l])) || Object.keys(rows).length !== ls.length || rs.size < ls.length) bad('match rows must map every l<n> to an r<n>');
  }
  if (item.kind === 'order') {
    const seq = item.answer?.sequence || [];
    if (seq.length !== opts.length || [...seq].sort().join() !== opts.map((o) => o.id).sort().join()) bad('sequence must be a permutation of the options');
  }
  if (['numeric', 'estimate', 'predict_output'].includes(item.kind) && !(item.answer && 'value' in item.answer)) bad('needs answer.value');
  if (item.kind === 'numeric' && typeof item.answer?.value !== 'number') bad('numeric answer must be a number');
  if (item.kind === 'predict_output' && !item.code) bad('needs the code it asks about');
  if (item.kind === 'complexity' && !(item.answer?.time && item.answer?.space)) bad('needs answer.time and answer.space');
  if (item.kind === 'trace') {
    const { blanks } = traceCells(item.context_md);
    const keys = Object.keys(item.answer?.cells || {});
    if (!blanks.length || blanks.sort().join() !== keys.sort().join()) bad('every ? cell in context_md needs exactly one answer.cells key');
  }
  if (item.kind === 'passage') {
    if (!item.context_md || !(item.parts?.length >= 2)) bad('needs context_md and ≥ 2 parts');
    for (const part of item.parts || []) out.push(...itemIssues(part, profiles));
  }
  if (['code', 'debug'].includes(item.kind) && !(item.code && item.tests?.visible?.length && item.tests.held_out_ref && /```python/.test(item.solution_md))) bad('needs starter code, visible tests, held_out_ref and a python reference in solution_md');
  if (['design', 'explain'].includes(item.kind) && !item.rubric?.criteria?.length) bad('needs a rubric');
  if (PREDICT_DERIVED.has(item.kind) && !item.derivation?.code) bad('needs a derivation');
  for (const o of opts) if (!o.why_md) bad(`option ${o.id} lacks why_md`);
  if (item.hints?.length !== 2) bad('needs two hints');
  return out;
}

function contractCheck(id, items, topic, need, extra = {}) {
  const mcq = items.filter((x) => x.class === 'mcq').length;
  const predict = items.filter((x) => x.class === 'predict').length;
  const covered = new Set(items.filter((x) => ['mcq', 'predict'].includes(x.class)).flatMap((x) => x.kcs));
  const missing = topic.kcs.filter((k) => !covered.has(k.id)).map((k) => k.id);
  const code = items.filter((x) => x.class === 'code').length;
  // an idea no item of the form asks about can never be passed; fewer items than the usual number is only a note
  const ok = !missing.length && code >= (extra.code || 0);
  const short = mcq < need.mcq || predict < need.predict;
  return counted(id, ok, short, `${mcq} mcq / ${predict} predict${extra.code ? ` / ${code} code` : ''} (need ${need.mcq} / ${need.predict}${extra.code ? ` / ${extra.code}` : ''})${missing.length ? `; KCs uncovered: ${missing.join(', ')}` : ''}`);
}

// The end of the unit (core/unittest.js, core/blueprint.js): a "pick" marks what a sealed form asks, up to three
// questions and one task; without any the app chooses. A lesson that ends in writing wants a task in both forms (a note
// while it waits for one: the lesson is then asked a third question instead).
function unitTestChecks(topic, items, sealed) {
  const out = [];
  const stray = items.filter((x) => x.pick).map((x) => x.id);
  if (stray.length) out.push(check('unit-test-picks', false, `"pick" is for sealed test items, not practice: ${stray.join(', ')}`));
  const bad = [], notes = [];
  const writes = (topic.unit_test || (topic.mode || topic.mode_hint) === 'code') && topic.unit_test !== 'read';
  for (const form of ['A', 'B']) {
    const xs = sealed[form] || [];
    const picked = xs.filter((x) => x.pick);
    for (const x of picked) if (!['test', 'lab-check'].includes(x.use)) bad.push(`${x.id} is not a test item`);
    const reading = picked.filter((x) => x.class !== 'code');
    if (reading.length > 3) bad.push(`form ${form} marks ${reading.length} questions (at most 3)`);
    if (picked.filter((x) => x.class === 'code').length > 1) bad.push(`form ${form} marks more than one task`);
    const readable = xs.filter((x) => x.use === 'test' && x.class !== 'code').length;
    if (xs.length && readable < 2) notes.push(`form ${form} has ${readable} question${readable === 1 ? '' : 's'}`);
    if (xs.length && writes && !xs.some((x) => x.class === 'code')) notes.push(`form ${form} has no task to write`);
  }
  if (bad.length) out.push(check('unit-test-picks', false, bad.join(' · ')));
  // said only of a lesson whose author has made these choices
  else if (notes.length && (topic.unit_test || [...(sealed.A || []), ...(sealed.B || [])].some((x) => x.pick))) out.push(counted('unit-test', true, true, notes.join(' · ')));
  return out;
}

// noTest: the topic's unit has no test ("test": false), so nothing is asked of the two forms of one.
export function stockReport(topic, items, sealed, profiles, { noTest = false } = {}) {
  const q = QUOTA[sizeKey(topic)];
  const mode = topic.mode || topic.mode_hint;
  // what Practice serves (app/core/assemble.js): set items, code tasks and written answers too
  const practice = items.filter((x) => x.use === 'set');
  const byLevel = [1, 2, 3].map((l) => practice.filter((x) => x.level === l).length);
  const kinds = new Set(practice.map((x) => x.kind));
  const exitIds = topic.exit_ticket || [];
  // a screen lesson's exit ticket may ask a level-3 question; a flow lesson's stays at L1–L2
  const exitTop = screenShaped(topic) ? SCREEN_TOPIC.exit_level_max : 2;
  const exits = exitIds.map((id) => items.find((x) => x.id === id));
  const A = (sealed.A || []).filter((x) => x.use === 'test'), B = (sealed.B || []).filter((x) => x.use === 'test');
  const need = contractItems(mode, topic.kcs.length);
  const labA = (sealed.A || []).filter((x) => x.use === 'lab-check'), labB = (sealed.B || []).filter((x) => x.use === 'lab-check');
  const transfer = sealed.transfer || [];
  const retained = mode === 'quiz' ? { mcq: 2 * topic.kcs.length, predict: 0 } : { mcq: 0, predict: topic.kcs.length + 1 };
  const all = [...items, ...(sealed.A || []), ...(sealed.B || []), ...transfer];
  const ids = all.map((x) => x.id);
  const practiceFamilies = new Set(practice.map((x) => x.family));
  const formFamilyClash = [...A, ...B, ...transfer].filter((x) => practiceFamilies.has(x.family)).map((x) => x.id);
  const shared = A.map((x) => x.id).filter((x) => B.some((y) => y.id === x));
  const issues = all.flatMap((x) => itemIssues(x, profiles));
  return [
    // Counts are notes; only no practice at all, no check at the end, or a broken item fails (numbers never decide).
    counted('practice', practice.length > 0, byLevel.some((n, i) => n < q.practice[i]), `L1/L2/L3 ${byLevel.join('/')} (usual ${q.practice.join('/')})`),
    counted('kinds', true, kinds.size < 4, `${kinds.size} kinds in practice: ${[...kinds].sort().join(', ')}`),
    counted('exit', exitIds.length > 0 && exits.every((x) => x && x.use === 'exit'), exitIds.length < q.exit[0] || exitIds.length > q.exit[1] || exits.some((x) => x?.level > exitTop), `${exitIds.length} exit items (usual ${exitSpan(q.exit)}, L1–L${exitTop}, use exit)`),
    ...(noTest ? [] : [
      contractCheck('form-A', A, topic, need, mode === 'code' ? {} : {}),
      contractCheck('form-B', B, topic, need),
      ...unitTestChecks(topic, items, sealed),
      check('forms-disjoint', !shared.length, shared.length ? `shared: ${shared.join(', ')}` : 'A ∩ B = ∅'),
    ]),
    ...(mode === 'code' && !noTest ? [check('lab-check', labA.length >= 1 && labB.length >= 1 && [...labA, ...labB].every((x) => x.class === 'code'), `${labA.length} + ${labB.length} held-out code items`)] : []),
    transfer.length ? contractCheck('transfer', transfer.filter((x) => x.use === 'transfer'), topic, retained, mode === 'code' ? { code: 1 } : {}) : check('transfer', true, 'transfer pool queued (P2: stocked when the topic is first proven, §11.3)'),
    check('families', !formFamilyClash.length, formFamilyClash.length ? `sealed items share a practice family: ${formFamilyClash.join(', ')}` : 'sealed families unseen in practice'),
    check('ids', new Set(ids).size === ids.length && all.every((x) => x.topic === topic.id), new Set(ids).size === ids.length ? 'unique, topic-bound' : 'duplicate ids'),
    check('items', !issues.length, issues.length ? issues.slice(0, 12).join(' · ') : `${all.length} items well formed`),
  ];
}

const blocksOf = (t) => (t.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => ({ ...x, beat: b }))));

const STORY_OPENER = /^\W*(imagine|picture|suppose|say (you|that)|meet\b|once\b|one day|let'?s|let us|you('re| are) (a|an|the)\b|a (fan|user|customer|shopper|developer|student|team|company|startup)\b)/i;
const CAVEAT = /\b(unless|except|however|although|though|caveats?|edge cases?|in (some|rare|most) cases|not always|strictly speaking|technically|generally|typically|usually|mostly|often|may not|might not|can avoid|depending on|it depends|note that)\b/i;
// Words in inline code are code, not hedges: Python's `except` keyword names a topic, it does not soften a claim.
const caveatIn = (md) => CAVEAT.exec(mdText(String(md ?? '').replace(/`[^`\n]*`/g, ' ')))?.[0];
const sentences = (s) => mdText(s).trim().split(/(?<=[.!?])\s+(?=[A-Z`*"“(])/).filter(Boolean).length;
const subjectTerms = (t) => [...(t.introduces || []), ...String(t.title || '').split(/[:—(]/)[0].split(/\s+(?:vs\.?|and|or)\s+|,\s*/)].map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2);

// Does the answer name the topic? It does when it contains a term the topic introduces, one of its glossary terms, or a
// significant word of its title, ignoring case and simple inflection (plural, -ing, -ed): "Choosing a model" is named
// by "choose the model…", "Caches" by "a cache". The story-opener refusal is a separate check.
const TITLE_STOP = new Set(['a', 'an', 'the', 'and', 'or', 'vs', 'versus', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'into', 'as', 'is', 'are', 'be', 'it', 'its', 'your', 'you', 'what', 'why', 'how', 'when', 'which', 'who', 'where', 'does', 'do', 'that', 'this', 'between', 'about', 'basics', 'basic', 'intro', 'introduction', 'overview', 'part', 'more', 'one', 'two']);
export function stem(w) {
  let s = String(w).toLowerCase();
  if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
  else if (s.length > 4 && /(s|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  if (/([b-df-hj-np-tv-z])\1$/.test(s) && !/(ll|ss|zz)$/.test(s)) s = s.slice(0, -1);
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}
const stems = (x) => (mdText(x).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).map(stem);
export function topicTerms(t) {
  const title = String(t.title || '').split(/[:—(]/)[0];
  const significant = (title.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !TITLE_STOP.has(w) && (w.length >= 3 || /\d/.test(w)));
  return [...new Set([...subjectTerms(t), ...(t.introduces || []), ...(t.glossary || []).map((g) => g?.term).filter(Boolean), ...significant].map((x) => String(x).trim().toLowerCase()).filter((x) => x.length >= 2))];
}
export function namesTopic(t, answer) {
  const a = stems(answer);
  const hit = (term) => {
    const s = stems(term);
    if (!s.length) return false;
    for (let i = 0; i + s.length <= a.length; i++) if (s.every((w, k) => a[i + k] === w)) return true;
    return false;
  };
  const lower = mdText(answer).toLowerCase();
  return subjectTerms(t).some((x) => lower.includes(x)) || topicTerms(t).some(hit);
}

// The lesson's own prose, as plain text: what the later-term check of the diagram gate counts as "defined here". A
// diagram's own title, caption, alt and labels are left out, so a term never exempts itself by appearing only in the
// picture under test.
function flowBlockText(b) {
  if (!b || b.type === 'diagram') return '';
  if (b.type === 'turn') return turnText(b);
  if (b.type === 'worked_example') return [b.title, b.problem_md, ...(b.steps || []).flatMap((x) => [x.md, x.why_md]), b.answer_md].map(mdText).join(' ');
  if (b.type === 'compare') return [b.title, ...(b.columns || []), ...(b.rows || []).flat()].map(mdText).join(' ');
  if (b.type === 'code') return mdText(b.caption_md);
  if (b.type === 'systems') return (b.variants || []).flatMap((v) => [mdText(v.md), ...(v.blocks || []).map(flowBlockText)]).join(' ');
  if (b.type === 'carried') return mdText(b.title);
  if (b.type === 'round' || b.type === 'round-review') return roundText(b);
  if (b.type === 'steps') return (b.items || []).map((x) => mdText(x.md)).join(' ');
  if (b.type === 'code_cell') return [b.goal_md, b.caption_md, ...(b.hints || []), b.success_md, ...givenOf(b).map((g) => g.note_md)].map(mdText).join(' ');
  return [b.title, b.md, b.caption_md, b.alt, b.goal_md].map(mdText).join(' ');
}
export function flowFullText(t) {
  const r = t.recap || {};
  return [t.hook?.md, flowBlockText(t.hook?.guess), t.answer, ...(t.flow || []).flatMap((s) => [s.title, s.md, flowBlockText(s.block), flowBlockText(s.turn)]),
    r.ask, ...(r.points || []), r.pitfall, r.formula, ...(t.deeper || []).flatMap((d) => [d.title, d.md]), ...(t.glossary || []).map((g) => g.md),
    ...(t.anticipated_doubts || []).flatMap((d) => [d.question, d.answer_md, d.deeper_md, d.bridge?.md])].map(mdText).join('\n');
}

// Every string a learner can see in a flow lesson (diagram labels and titles, options and their feedback, table cells,
// code, Go deeper pictures, glossary, doubts), for the running-example scan. Structural keys are skipped.
const NOT_SHOWN = new Set(['id', 'type', 'kind', 'form', 'widget', 'lang', 'layout', 'var', 'op', 'bucket', 'beat', 'from', 'to', 'ref', 'shape', 'dir', 'direction', 'tags', 'kcs', 'match', 'src', 'status', 'level', 'difficulty', 'beside', 'opens']);
export const flowVisibleText = (t) => flowVisibleTextOf(t, ['hook', 'answer', 'flow', 'recap', 'deeper', 'glossary', 'anticipated_doubts']);
export function flowVisibleTextOf(t, fields) {
  const out = [];
  const walk = (x, key) => {
    if (NOT_SHOWN.has(key)) return;
    if (typeof x === 'string') out.push(x);
    else if (Array.isArray(x)) x.forEach((y) => walk(y, null));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, k);
  };
  for (const k of fields) walk(t[k], null);
  return out.join('\n');
}

export function lessonFullText(t) {
  if (isScreens(t)) return screensText(t, { block: (b) => flowBlockText(b), turn: (b) => turnText(b) });
  if (isFlow(t)) return flowFullText(t);
  const q = t.check;
  return [t.answer, t.example, t.how?.md, q?.prompt_md, ...(q?.options || []).flatMap((o) => [o.md, o.why_md]), ...(t.deeper || []).flatMap((d) => [d.title, d.md]),
    ...(t.glossary || []).map((g) => g.md), t.recap?.pitfall, ...(t.anticipated_doubts || []).flatMap((d) => [d.question, d.answer_md, d.deeper_md, d.bridge?.md])].map(mdText).join('\n');
}

// The diagram gate (G6 in the Referee) and the visual_fit tag, as G1 rows so stock-check and validate show them.
// ctx.later: terms a later lesson introduces; ctx.validate: schema check for one diagram; ctx.exists, ctx.bytes: image files.
// The tools whose params are checked here, wherever a lesson shows them: the quorum boxes, the shard boxes, the map of near-cells, a
// queue with a limit or a cap, and a ring with several points or copies. Their params, and whether each task can be done.
const checkedTool = (x) => x.widget === 'quorum-boxes' || x.widget === 'shard-boxes' || x.widget === 'near-cells' || x.widget === 'rows' || x.widget === 'lanes' || (x.widget === 'queue-sim' && (x.params?.limit != null || x.params?.cap != null))
  || (x.widget === 'hash-ring' && (x.params?.copies != null || [...(x.params?.servers || []), ...(x.params?.spare || [])].some((s) => s?.points != null)));
const toolBlocks = (x, out = []) => {
  if (x && typeof x === 'object') {
    if (x.type === 'visual' && checkedTool(x)) out.push(x);
    Object.values(x).forEach((v) => toolBlocks(v, out));
  }
  return out;
};

export function visualChecks(topic, ctx = {}) {
  const tools = toolBlocks(topic);
  const wrong = tools.flatMap((b) => checkVisual(b));
  const ds = lessonDiagrams(topic);
  const own = isScreens(topic) || isFlow(topic) || isV2(topic) ? lessonFullText(topic) : blocksOf(topic).map((x) => [x.block.md, x.block.problem_md, x.block.title].map(mdText).join(' ')).join('\n');
  const later = notOwn(ctx.later || [], own);
  const issues = ds.flatMap((d) => diagramIssues(d.block, { validate: ctx.validate, later, exists: ctx.exists, bytes: ctx.bytes, howMd: d.howMd }));
  const fit = visualFitIssues(topic);
  const deeper = (topic.deeper || []).filter((d) => d.visual).length;
  if (deeper > 1) fit.push(`${deeper} diagrams in Go deeper (at most 1)`);
  if (isFlow(topic)) {
    if (!topic.visual_fit) fit.push('no visual_fit: give { kind, why }, the kind of the lesson\'s main picture, or none with a one-line reason');
    const shown = flowVisuals(topic);
    const pictures = shown.filter((x) => x.type !== 'visual'), widgets = shown.filter((x) => x.type === 'visual');
    if (pictures.length > FLOW_CAPS.diagrams) fit.push(`${pictures.length} diagrams or comparison tables in the flow (steps ${pictures.map((x) => x.step).join(', ')}; at most ${FLOW_CAPS.diagrams}): keep the ones that show what words cannot`);
    if (widgets.length > FLOW_CAPS.widgets) fit.push(`${widgets.length} widgets in the flow (steps ${widgets.map((x) => x.step).join(', ')}; at most ${FLOW_CAPS.widgets})`);
  }
  return [
    ...(tools.length ? [check('tool', !wrong.length, wrong.length ? wrong.join(' · ') : `${tools.length} tool(s): params and tasks hold`)] : []),
    check('diagram', !issues.length, issues.length ? issues.slice(0, 8).join(' · ') : ds.length ? `${ds.length} diagram(s) lay out and pass the gate` : 'no diagrams'),
    check('visual-fit', !fit.length, fit.length ? fit.join(' · ') : topic.visual_fit ? `visual_fit ${topic.visual_fit.kind}: ${topic.visual_fit.why}` : 'no visual_fit tag'),
  ];
}

// The unit's running product (its bench) may run through a lesson and its practice items: numbers carry from lesson to
// lesson inside a unit (LESSON-DESIGN §5). Exit tickets and sealed forms must not name it, since they test the idea in a
// fresh context (tools/referee.mjs benchFailures); this row only reports where the lesson names it.
const runningRow = (hits, caseStudy) => check('running-example', true, hits.length ? `names the unit's running product (${hits.join(', ')}): allowed in a lesson and its practice; exit tickets and sealed forms must not name it` : caseStudy ? 'case-study unit: a running example is allowed' : 'no running product named');

export function v2Checks(topic, { bench = [], caseStudy = false } = {}) {
  const w = lessonWords(topic);
  const answer = mdText(topic.answer);
  const caveat = caveatIn(topic.answer);
  const named = namesTopic(topic, answer);
  const story = [answer, mdText(topic.example)].find((s) => STORY_OPENER.test(s));
  const visual = topic.how?.visual ? 1 : 0;
  const diagram = hasDiagram(topic.how?.md);
  const none = topic.visual_fit?.kind === 'none' && !!topic.visual_fit.why;
  const cap = WORD_CAPS[topic.size];
  const longDeeper = (topic.deeper || []).map((d, i) => [d.title, w.deeper[i]]).filter(([, n]) => n > PART_CAPS.deeper);
  const hits = caseStudy ? [] : benchHits(lessonFullText(topic), bench);
  const skeleton = JSON.stringify(topic.parts) === JSON.stringify(v2Parts(topic));
  return [
    check('answer', w.answer > 0 && w.answer <= PART_CAPS.answer && sentences(answer) <= 2, `answer ${w.answer} words, ${sentences(answer)} sentence(s) (need 1–${PART_CAPS.answer} words, ≤ 2 sentences)`),
    check('answer-first', named && !story, story ? `opens with a story or scene: “${story.slice(0, 60)}…”` : named ? 'the answer names the topic' : `the answer never names the topic (${subjectTerms(topic).slice(0, 3).join(', ')})`),
    check('answer-caveats', !caveat, caveat ? `the answer carries a caveat (“${caveat}”): move it to Go deeper` : 'no caveats in the answer'),
    check('example', w.example > 0 && w.example <= PART_CAPS.example, `example ${w.example} words (need 1–${PART_CAPS.example})`),
    check('how', w.how > 0 && w.how <= PART_CAPS.how && (visual + (diagram ? 1 : 0) >= 1 || none), `how it works ${w.how} words (need ≤ ${PART_CAPS.how}) with ${visual ? `a ${topic.how.visual.type === 'diagram' ? `${topic.how.visual.kind} diagram` : topic.how.visual.type === 'compare' ? 'comparison table' : 'visual'}` : diagram ? 'a text diagram' : none ? 'no visual (visual_fit: none)' : 'no visual or diagram'}`),
    check('check', !!topic.check, topic.check ? 'one quick check' : 'no quick check'),
    check('deeper', (topic.deeper || []).length <= 3 && !longDeeper.length, longDeeper.length ? `Go deeper over ${PART_CAPS.deeper} words: ${longDeeper.map(([t, n]) => `${t} (${n})`).join(', ')}` : `${(topic.deeper || []).length} Go deeper section(s)`),
    check('words', w.total <= cap, `${w.total} words (cap ${cap} for ${topic.size}; split a topic that needs more)`),
    runningRow(hits, caseStudy),
    check('skeleton', skeleton, skeleton ? 'parts derived from the lesson fields' : 'parts are not the skeleton derived from answer/example/how/check/deeper'),
  ];
}

// ── flow lessons (hook, answer, flow of steps, recap): the G1 rows of the contract ──────────────────────────────────
const HOOK_OPENER = /^\W*(imagine|picture this|suppose|meet\b|once upon|one day|let'?s|let us|in this lesson|this lesson|today we|we will|you will learn)/i;
const clip = (x, n = 40) => { const t = mdText(x).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const span = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
const within = (n, [lo, hi]) => n >= lo && n <= hi;
const has = (x) => mdText(x).trim().length > 0;
export const stepLabel = (s, i) => `step ${i + 1} (${STEP_KINDS.includes(s?.kind) ? s.kind : `kind ${JSON.stringify(s?.kind)}`}${has(s?.title) ? ` “${clip(s.title)}”` : ''})`;
const textOnly = (s) => ['explain', 'example'].includes(s?.kind) && !s.block;
// A thing to do: a try step, a worked step that leaves its last step to the learner, or a code cell with a check.
const doing = (s) => s?.kind === 'try' || (s?.kind === 'worked' && !!s.turn) || isTask(s?.block);
const row = (id, issues, ok) => check(id, !issues.length, issues.length ? issues.join(' · ') : ok);

function stepIssues(s, i) {
  const C = FLOW_CAPS;
  const at = stepLabel(s, i);
  const out = [];
  const bad = (m) => out.push(`${at}: ${m}`);
  if (!s || typeof s !== 'object') return [`step ${i + 1}: not an object`];
  if (!STEP_KINDS.includes(s.kind)) return [`${at}: kind must be one of ${STEP_KINDS.join(', ')}`];
  if (!has(s.title)) bad(`no title: give it one (≤ ${C.title} words) that states the point`);
  else if (words(s.title) > C.title) bad(`title is ${words(s.title)} words (at most ${C.title}): state the point in fewer words`);
  const n = words(s.md);
  if (['explain', 'example'].includes(s.kind)) {
    if (!has(s.md)) bad(`needs md (the ${s.kind === 'explain' ? 'idea, stated' : 'concrete case'}, ≤ ${C.step_md} words)`);
    else if (n > C.step_md) bad(`md is ${n} words (at most ${C.step_md}): cut it, split the step, or move detail to Go deeper`);
    if (s.turn) bad('has a turn: only a try step or a worked step carries one');
  } else if (has(s.md) && n > C.lead) bad(`lead-in md is ${n} words (at most ${C.lead} for a ${s.kind} step)`);
  const allowed = STEP_BLOCKS[s.kind];
  if (s.block && !allowed.includes(s.block.type)) bad(`block type ${JSON.stringify(s.block.type)} is not allowed here (use ${allowed.join(', ')})`);
  if (s.kind === 'worked') {
    if (s.block?.type !== 'worked_example') bad('needs a worked_example block (2–5 steps the learner follows)');
    else {
      const steps = s.block.steps || [];
      if (!within(steps.length, C.worked_steps)) bad(`the worked example has ${steps.length} step${steps.length === 1 ? '' : 's'} (need ${span(C.worked_steps)})`);
      steps.forEach((x, k) => { const w = words(typeof x === 'string' ? x : x?.md); if (w > C.worked_step) bad(`worked step ${k + 1} is ${w} words (at most ${C.worked_step})`); });
    }
  }
  if (s.kind === 'try' && !s.turn && !isTask(s.block)) bad('needs a turn or a code cell with a check: the thing the learner does');
  if (s.kind === 'try' && s.block && !has(s.md)) bad('has a block but no md: give it a lead-in, so the step\'s title sits on its text');
  if (s.block && has(s.block.caption_md) && words(s.block.caption_md) > C.caption) bad(`the ${s.block.type}'s caption is ${words(s.block.caption_md)} words (at most ${C.caption})`);
  if (s.id == null || s.id === '') bad('no id: give it one, s-<slug> from its title, and keep it when the lesson is revised');
  else if (!STEP_ID.test(String(s.id)) || RESERVED_STEP_SLUGS.test(stepSlug(s))) bad(`id ${JSON.stringify(s.id)} is not s-<slug> (lower-case letters, digits and hyphens, at most 40 characters; not s-hook, s-recap, s-deeper…, s-f)`);
  if (s.turn && s.turn.type !== 'turn') bad('turn must be a block of type "turn"');
  if (s.block?.type === 'compare') out.push(...compareIssues(s.block).map((m) => `${at}: ${m}`));
  if (s.block?.type === 'code') out.push(...literalCodeIssues(s.block).map((m) => `${at}: ${m}`));
  if (s.block?.type === 'code_cell') out.push(...cellIssues(s.block).map((m) => `${at}: ${m}`));
  return out;
}

// A comparison table stays a small grid, not prose moved into cells.
export function compareIssues(b) {
  const C = FLOW_CAPS;
  const out = [];
  const cols = b.columns || [], rows = b.rows || [];
  if (cols.length > C.compare_columns) out.push(`the comparison table has ${cols.length} columns (at most ${C.compare_columns})`);
  if (rows.length > C.compare_rows) out.push(`the comparison table has ${rows.length} rows (at most ${C.compare_rows})`);
  const long = [...cols, ...rows.flat()].filter((c) => words(c) > C.compare_cell);
  if (long.length) out.push(`${long.length} table cell${long.length === 1 ? '' : 's'} over ${C.compare_cell} words (“${clip(long[0], 30)}” is ${words(long[0])}): a cell holds a short fact; put the reasoning in the step's md`);
  return out;
}

// A code block's show_whitespace names lines that exist and start with spaces, and a collapsed one has a one-line
// summary (app/core/cell.js whitespaceIssues, foldIssues).
// Literal text (a raw HTTP request, a DNS record, a log line) goes in a `code` block of lang text or http: at most
// FLOW_CAPS.text_code_lines lines, and never a drawing (box-drawing characters, +--- rules, | column rules, arrows).
const BOX_DRAWING = /[─-╿▀-▟]/;
const RULE_LINE = /\+-{2,}|-{2,}\+/;
const COLUMN_RULE = /^\s*\|.*|.*\|\s*$/;
const ARROW = /(?:-{2,}|={2,})>|<(?:-{2,}|={2,})/;
export function literalCodeIssues(b) {
  const out = [...whitespaceIssues(b, `the ${b.lang} code block`), ...foldIssues(b, `the ${b.lang} code block`)];
  if (!['text', 'http'].includes(b.lang)) return out;
  const lines = String(b.code ?? '').replace(/\n+$/, '').split('\n');
  if (lines.length > FLOW_CAPS.text_code_lines) out.push(`the ${b.lang} code block is ${lines.length} lines (at most ${FLOW_CAPS.text_code_lines})`);
  const draws = [];
  if (lines.some((l) => BOX_DRAWING.test(l))) draws.push('box-drawing characters');
  if (lines.some((l) => RULE_LINE.test(l))) draws.push('+--- rules');
  if (lines.some((l) => COLUMN_RULE.test(l) && l.trim().length > 0)) draws.push('| column rules');
  if (lines.some((l) => ARROW.test(l))) draws.push('arrows (-->, ==>, <--)');
  if (draws.length) out.push(`the ${b.lang} code block draws (${draws.join(', ')}): a ${b.lang} block holds literal text such as a request, a record or a log line; draw a picture as a typed diagram`);
  return out;
}

export function flowChecks(topic, { bench = [], caseStudy = false } = {}) {
  const C = FLOW_CAPS;
  const size = topic.size;
  const flow = Array.isArray(topic.flow) ? topic.flow : [];
  const hook = topic.hook || {};
  const answer = mdText(topic.answer);
  const aw = words(topic.answer);
  const caveat = caveatIn(topic.answer);
  const named = namesTopic(topic, answer);
  const story = STORY_OPENER.test(answer);

  const hookIssues = [];
  if (!has(hook.md)) hookIssues.push(`hook.md is missing: the real situation and the question the lesson answers (≤ ${C.hook} words)`);
  else {
    if (words(hook.md) > C.hook) hookIssues.push(`hook.md is ${words(hook.md)} words (at most ${C.hook})`);
    if (HOOK_OPENER.test(mdText(hook.md))) hookIssues.push(`hook.md opens with “${clip(hook.md, 30)}”: open with a concrete situation (real numbers, real names), not a scene to imagine or a lesson plan`);
  }
  if (!hook.guess) hookIssues.push('hook.guess is missing: a pick or number turn on the lesson\'s central idea');
  else if (hook.guess.type !== 'turn' || !GUESS_FORMS.includes(hook.guess.form)) hookIssues.push(`hook.guess must be a turn of form ${GUESS_FORMS.join(' or ')}${hook.guess.form ? `, not ${hook.guess.form}` : ''}`);

  const range = C.steps[size] || C.steps.standard;
  const flowIssues = [];
  if (!Array.isArray(topic.flow)) flowIssues.push('flow is not a list of steps');
  else if (!within(flow.length, range)) flowIssues.push(`${flow.length} step${flow.length === 1 ? '' : 's'} (need ${span(range)} for ${size})`);
  for (const k of ['example', 'how', 'check']) if (topic[k] != null) flowIssues.push(`${k} is an answer-first field: a flow lesson does not write it`);
  flow.forEach((s, i) => flowIssues.push(...stepIssues(s, i)));
  flowIssues.push(...besideIssues(topic), ...paperIssues(topic));
  flow.forEach((s, i) => { if (s?.block?.layout != null) flowIssues.push(`step ${i + 1}: ${BLOCK_LAYOUT}`); });
  const stepIds = flow.map((s) => s?.id).filter(Boolean);
  const dupStep = [...new Set(stepIds.filter((x, i) => stepIds.indexOf(x) !== i))];
  if (dupStep.length) flowIssues.push(`step id ${dupStep.join(', ')} is used twice: every step needs its own id`);

  const concreteAt = flow.slice(0, C.concrete_within).findIndex((s) => ['example', 'worked'].includes(s?.kind));
  const doingAt = flow.map((s, i) => (doing(s) ? i + 1 : 0)).filter(Boolean);
  const doRange = C.doing[size] || C.doing.standard;
  const rhythm = [];
  flow.forEach((s, i) => { if (i && textOnly(s) && textOnly(flow[i - 1])) rhythm.push(`steps ${i} and ${i + 1} are both text only (explain or example with no block): give one a diagram, table, code or callout, or put a try step between them`); });

  // every turn the learner meets: the guess, the steps' turns, and the questions a stepped picture stops for (a guess
  // pause is held to the guess rules)
  const pauses = (s, i) => (s?.block?.type === 'diagram' && Array.isArray(s.block.pauses) ? s.block.pauses.filter((p) => p?.turn).map((p) => ({ where: `${stepLabel(s, i)} pause before step ${p.before}`, block: p.turn, guess: p.guess === true })) : []);
  const turns = [...(hook.guess ? [{ where: 'hook guess', block: hook.guess, guess: true }] : []), ...flow.flatMap((s, i) => [...(s?.turn ? [{ where: stepLabel(s, i), block: s.turn }] : []), ...pauses(s, i)])];
  const turnBad = turns.flatMap((x) => turnIssues(x.block, { guess: !!x.guess }).map((m) => `${x.where}: ${m}`));
  const ids = turns.map((x) => x.block?.id).filter(Boolean);
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) turnBad.push(`turn id ${dup} is used twice: every turn needs its own id`);
  const cellIds = flow.map((s) => (s?.block?.type === 'code_cell' ? s.block.id : null)).filter(Boolean);
  const dupCell = cellIds.find((x, i) => cellIds.indexOf(x) !== i);
  if (dupCell) flowIssues.push(`code cell id ${dupCell} is used twice: every cell needs its own id`);

  const r = topic.recap || {};
  const recap = [];
  if (!has(r.ask)) recap.push(`recap.ask is missing: one question the learner answers in their head before the points show (≤ ${C.ask} words)`);
  else if (words(r.ask) > C.ask) recap.push(`recap.ask is ${words(r.ask)} words (at most ${C.ask})`);
  const points = Array.isArray(r.points) ? r.points : [];
  if (!within(points.length, C.points)) recap.push(`recap has ${points.length} point${points.length === 1 ? '' : 's'} (need ${span(C.points)}, each one thing to remember)`);
  points.forEach((p, i) => { if (!has(p)) recap.push(`recap point ${i + 1} is empty`); else if (words(p) > C.point) recap.push(`recap point ${i + 1} is ${words(p)} words (at most ${C.point})`); });
  if (!has(r.pitfall)) recap.push(`recap.pitfall is missing: the one mistake to avoid (≤ ${C.pitfall} words)`);
  else if (words(r.pitfall) > C.pitfall) recap.push(`recap.pitfall is ${words(r.pitfall)} words (at most ${C.pitfall})`);

  const deeper = topic.deeper || [];
  const deeperIssues = [];
  if (deeper.length > C.deeper_sections) deeperIssues.push(`${deeper.length} Go deeper sections (at most ${C.deeper_sections})`);
  deeper.forEach((d) => { const w = words(`${d.title} ${mdText(d.md)}`); if (w > C.deeper) deeperIssues.push(`Go deeper “${clip(d.title)}” is ${w} words (at most ${C.deeper})`); });
  deeper.forEach((d) => { if (has(d?.visual?.caption_md) && words(d.visual.caption_md) > C.caption) deeperIssues.push(`Go deeper “${clip(d.title)}”: the diagram's caption is ${words(d.visual.caption_md)} words (at most ${C.caption})`); });

  const w = flowWords(topic);
  const mainCap = C.main[size] ?? C.main.standard, totalCap = C.total[size] ?? C.total.standard;
  const longest = flow.map((s, i) => [i + 1, stepWords(s)]).sort((a, b) => b[1] - a[1])[0];
  const wordIssues = [];
  if (w.main > mainCap) wordIssues.push(`main text is ${w.main} words (cap ${mainCap} for ${size}: hook ${w.hook}, answer ${w.answer}, steps ${w.steps.join(' + ')}${longest ? `; the longest is step ${longest[0]}` : ''}; feedback is not counted): cut, or move detail to Go deeper`);
  if (w.total > totalCap) wordIssues.push(`everything the learner can read is ${w.total} words (cap ${totalCap} for ${size}, recap ${w.recap} and Go deeper ${w.deeper.reduce((a, n) => a + n, 0)} included, feedback not): cut, or split a topic that needs more`);

  const callouts = flow.map((s, i) => (s?.block?.type === 'callout' ? i + 1 : 0)).filter(Boolean);
  const hits = caseStudy ? [] : benchHits(flowVisibleText(topic), bench);
  const skeleton = JSON.stringify(topic.parts) === JSON.stringify(flowParts(topic));

  return [
    row('hook', hookIssues, `hook ${words(hook.md)} words with a ${hook.guess?.form} guess`),
    check('answer', aw > 0 && aw <= C.answer && sentences(answer) <= 2, `answer ${aw} words, ${sentences(answer)} sentence(s) (need 1–${C.answer} words, ≤ 2 sentences)`),
    check('answer-first', named && !story, story ? `the answer opens with a story or scene: “${answer.slice(0, 60)}…”; the situation belongs in the hook` : named ? 'the answer names the topic' : `the answer never names the topic (${subjectTerms(topic).slice(0, 3).join(', ')})`),
    check('answer-caveats', !caveat, caveat ? `the answer carries a caveat (“${caveat}”): move it to Go deeper` : 'no caveats in the answer'),
    row('flow', flowIssues, `${flow.length} steps: ${flow.map((s) => s.kind).join(', ')}`),
    check('concrete', concreteAt >= 0, concreteAt >= 0 ? `a concrete case at step ${concreteAt + 1}` : `no example or worked step among the first ${C.concrete_within} steps (they are ${flow.slice(0, C.concrete_within).map((s) => s?.kind).join(', ') || 'missing'}): show a concrete case before or with the rule`),
    check('doing', within(doingAt.length, doRange), `${doingAt.length} thing(s) to do${doingAt.length ? ` (step ${doingAt.join(', ')})` : ''}, counting try steps, worked steps with a turn and code cells with a check (need ${span(doRange)} for ${size})`),
    row('rhythm', rhythm, 'no two text-only steps in a row'),
    row('turn', turnBad, `${turns.length} turn(s), the guess included, pass the turn checks`),
    row('recap', recap, `recap: an ask, ${points.length} points and a pitfall`),
    row('deeper', deeperIssues, `${deeper.length} Go deeper section(s)`),
    row('words', wordIssues, `main ${w.main} words (cap ${mainCap}), ${w.total} in all (cap ${totalCap}); ${w.feedback} words of feedback, not counted`),
    check('callouts', callouts.length <= C.callouts, `${callouts.length} callout(s) in the flow${callouts.length ? ` (step ${callouts.join(', ')})` : ''} (at most ${C.callouts})`),
    check('skeleton', skeleton, skeleton ? 'parts derived from the lesson fields' : 'parts are not the skeleton derived from hook, answer, flow, recap and deeper (flowParts)'),
    runningRow(hits, caseStudy),
  ];
}

// ── screen lessons (format + screens, app/core/screens.js): the G1 rows ────────────────────────────────────────────
// Format-aware: the format sets the number of screens and its signature move; per-piece limits keep each screen
// readable (SCREEN_CAPS, and the turn and cell caps in FLOW_CAPS); there is no total word cap or step count.
const SCREEN_FORMS = { recall: GUESS_FORMS, skip: ['pick', 'number', 'fill', 'output', 'order', 'sort'] };
const screenLabel = (s, i) => `screen ${i + 1}${has(s?.title) ? ` “${clip(s.title)}”` : ''}`;
export function systemsIssues(b) {
  const C = SCREEN_CAPS;
  const out = [];
  const vs = Array.isArray(b?.variants) ? b.variants : [];
  if (!within(vs.length, C.systems)) out.push(`a systems block has ${vs.length} variants (${span(C.systems)}: one per system)`);
  const sys = vs.map((v) => v?.system);
  for (const x of sys) if (!SYSTEMS[x]) out.push(`system "${x}" is not one of ${Object.keys(SYSTEMS).join(', ')}`);
  const dup = sys.find((x, i) => sys.indexOf(x) !== i);
  if (dup) out.push(`system ${dup} is listed twice`);
  for (const m of LEARNER_SYSTEMS) if (vs.length && !vs.some((v) => covers(v.system, m))) out.push(`no variant for ${SYSTEMS[m]}: a learner on it would see another system's commands first (add one, or use mac-linux / windows)`);
  vs.forEach((v) => {
    const bs = v?.blocks || [];
    if (!within(bs.length, C.system_blocks)) out.push(`the ${SYSTEMS[v?.system] || v?.system} variant has ${bs.length} blocks (${span(C.system_blocks)})`);
    for (const x of bs) {
      if (!['code', 'callout'].includes(x?.type)) out.push(`the ${v.system} variant holds a ${x?.type} block (code or callout only)`);
      if (x?.type === 'code') out.push(...literalCodeIssues(x));
    }
    if (has(v?.md) && words(v.md) > SCREEN_CAPS.md) out.push(`the ${v.system} variant's md is ${words(v.md)} words (at most ${SCREEN_CAPS.md})`);
  });
  return out;
}

// A lesson's terminal (CONTENT-CONTRACT): a `send` block has a tab to send to, each of its lines can be put on a
// terminal's line as it stands (one printable line, no comment, nothing that runs on into the next), and one tab name
// means one folder. The shape of `terminal` itself is the schema's.
// A screen's files: plain paths below the learner's folder, each once, at most one in front.
export function fileIssues(screens) {
  const out = [];
  (screens || []).forEach((s, i) => {
    if (s?.files == null) return;
    const at = screenLabel(s, i);
    if (!Array.isArray(s.files) || !s.files.length || s.files.length > 6) { out.push(`${at}: files is a list of one to six files`); return; }
    const seen = new Set();
    let front = 0;
    for (const f of s.files) {
      try {
        const { folder, name } = lessonPath(f?.path, screenFolders(s));
        const key = fileKey(`${folder}/${name}`);
        if (seen.has(key)) out.push(`${at}: the file ${f.path} is listed twice`);
        seen.add(key);
      } catch { out.push(`${at}: “${clip(String(f?.path ?? ''), 60)}” is not a file the app can open: a folder, then plain names and a known ending, like dbwork/serve.py`); }
      if (f?.code != null && (typeof f.code !== 'string' || f.code.length > 20000)) out.push(`${at}: a file's code is text of at most 20,000 characters`);
      if (f?.open != null && f.open !== true) out.push(`${at}: open is true or left out`);
      if (f?.open) front++;
      if (f?.look === 'if-there' && (f.code != null || f.open != null)) out.push(`${at}: a file with look "if-there" is never made and never in front: leave out code and open`);
      if (f?.from != null && (f.look !== 'if-there' || typeof f.from !== 'string' || !f.from.trim() || f.from.length > 60)) out.push(`${at}: from says in at most 60 characters where a file with look "if-there" comes from`);
    }
    if (front > 1) out.push(`${at}: only one file can be in front (open)`);
  });
  return out;
}

export function terminalIssues(screens) {
  const out = [], tabs = new Map();
  (screens || []).forEach((s, i) => {
    const at = screenLabel(s, i);
    const tab = (t) => {
      if (!t || typeof t.folder !== 'string') return;
      const name = t.name || t.folder.split('/').pop();
      if (name.length > 30) out.push(`${at}: the folder name “${name}” is too long for a tab: give the terminal a name of at most 30 characters`);
      if (tabs.has(name) && tabs.get(name) !== t.folder) out.push(`${at}: the tab “${name}” is opened in ${t.folder} and, earlier, in ${tabs.get(name)}: one name, one folder`);
      else tabs.set(name, t.folder);
    };
    tab(s?.terminal);
    for (const b of s?.blocks || []) {
      if (b?.terminal && b.send !== true) out.push(`${at}: a block's terminal is only where its lines are sent: it needs send: true`);
      const sent = [b, ...(b?.type === 'systems' ? (b.variants || []).flatMap((v) => v?.blocks || []) : [])].filter((x) => x?.after_guess);
      if (sent.some((x) => x.send !== true)) out.push(`${at}: after_guess says when lines may be sent: it needs send: true`);
      if (sent.length && s.guess !== true) out.push(`${at}: after_guess waits for a guess, and this screen has none (guess: true)`);
      if (b?.type === 'systems') {
        // the box that says send (usually Mac and Linux) has a box at the same place in every other system's variant,
        // and its lines are sent too (core/work.js)
        const says = (b.variants || []).find((v) => (v.blocks || []).some((x) => x?.send === true));
        if (!says) continue;
        (says.blocks || []).forEach((x, k) => {
          if (x?.send !== true) return;
          for (const v of b.variants) {
            const y = v.blocks?.[k];
            if (y?.type !== 'code') out.push(`${at}: the commands for ${v.system} have no box where the ${says.system} ones have send: put one box there for that line (box ${k + 1} of each variant). Without it that computer gets no button for the line, or the line goes to the wrong tab`);
            else lineIssues(y, y.terminal || x.terminal);
          }
        });
        continue;
      }
      if (b?.send !== true) continue;
      tab(b.terminal);
      if (b.type !== 'code' || b.lang !== 'bash') { out.push(`${at}: send is only for a bash code block`); continue; }
      lineIssues(b, b.terminal);
    }
    function lineIssues(box, own) {
      tab(own);
      if (!own && !s.terminal) out.push(`${at}: a send block needs a terminal, on the screen or on the block`);
      const lines = String(box.code ?? '').split('\n').map((l) => l.replace(/\s+$/, '')).filter(Boolean);
      if (!lines.length) out.push(`${at}: the send block has no line`);
      for (const l of lines) {
        const why = /^\s*#/.test(l) ? 'is a comment' : /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(l) ? 'holds a tab or another character that presses a key' : l.length > 500 ? 'is over 500 characters' : /\\$/.test(l) ? 'goes on into the next line (each line is sent on its own)' : null;
        if (why) out.push(`${at}: the line “${clip(l.trim(), 40)}” cannot be sent: it ${why}`);
      }
    }
  });
  return out;
}

// A project's files and terminal (the unit file's capstone): the same rules as a screen's, over the commands of its task
// (```bash send). What is said about a screen is said about the project.
export function projectIssues(capstone) {
  if (!capstone) return [];
  if (!capstone.terminal && /^[ \t]*```bash[ \t]+send\b/m.test(String(capstone.prompt_md || ''))) return ['a box with send needs a terminal on the project (capstone.terminal)'];
  const md = mdBlocks(capstone.prompt_md, capstone.terminal);
  const flat = md.flatMap((b) => (b.type === 'systems' ? b.variants.flatMap((v) => v.blocks) : [b]));
  const out = [...terminalIssues([{ terminal: capstone.terminal, blocks: flat }]), ...fileIssues([{ files: capstone.files, terminal: capstone.terminal }])];
  for (const b of md) {
    if (b.type !== 'systems') continue;
    const has = b.variants.map((v) => v.system);
    if (!LEARNER_SYSTEMS.every((mine) => has.some((s) => covers(s, mine)))) out.push(`the commands for ${has.join(' and ')} leave another computer without its own: write one box after the other, for Mac and Linux and for Windows`);
    if (b.variants.some((v) => v.blocks.some((x) => x.send)) && !b.variants[0].blocks.some((x) => x.send)) out.push('the first of the boxes for different computers says send, the others follow it');
  }
  if (/^[ \t]+```bash[ \t]+send\b/m.test(String(capstone.prompt_md || ''))) out.push('a box with send begins at the margin, not inside a list');
  return out.map((m) => m.replace(/^screen 1[^:]*: /, ''));
}

// ── what the lesson page can draw ──
const WAITS = ['ran', 'failed', 'stopped', 'mended'];
const allBlocks = (blocks) => (blocks || []).flatMap((b) => (b?.type === 'systems' ? [b, ...(b.variants || []).flatMap((v) => v?.blocks || [])] : [b]));
export function deskIssues(screens) {
  const out = [];
  (screens || []).forEach((s, i) => {
    const at = screenLabel(s, i);
    const bad = (m) => out.push(`${at}: ${m}`);
    const blocks = (s?.blocks || []).filter(Boolean);

    const cells = blocks.filter((b) => b.type === 'code_cell');
    const program = cells.find((b) => b.prompt !== true);
    const prompt = cells.find((b) => b.prompt === true);
    const work = isWorkScreen(s || {}, blocks);
    if (cells.length > 1) bad(`has ${cells.length} code cells, and the page shows one: keep one, or give each its own screen`);
    if (!work && (s?.files != null || s?.terminal != null || blocks.some(sendsLines)) && hasProgram(blocks)) bad('its files, terminal and send buttons are not drawn, because a screen with a code cell or a picture shows that instead: move them to a screen of their own, or take out the code cell or picture');

    const steps = blocks.filter((b) => b.type === 'steps');
    if (steps.length > 1) bad('has two steps blocks, and the page reads only the first: join them into one');
    for (const item of steps[0]?.items || []) {
      const when = item?.when;
      if (item?.once != null && item.once !== true) bad(`the step “${clip(mdText(item.md), 40)}”: once is true or left out`);
      if (item?.once != null && when == null) bad(`the step “${clip(mdText(item.md), 40)}” has once but no when: there is nothing to stay ticked`);
      if (when == null) continue;
      const name = `the step “${clip(mdText(item.md), 40)}” waits for “${when}”`;
      if (work) bad(`${name}, but a screen worked on in files and a terminal ticks nothing by itself: remove when`);
      else if (when === 'guessed') { if (!(s.guess && s.turn)) bad(`${name}, but the screen has no guess: add guess: true with its question, or remove when`); }
      else if (prompt) bad(`${name}, but a >>> screen has no run to tick it: remove when (a step is ticked by the line it names, from check.typed)`);
      else if (!program) bad(`${name}, but the screen has no program to run: add a code cell, or remove when`);
      else if (!WAITS.includes(when) && !(program.check?.tests || []).some((t) => t?.id === when)) bad(`${name}, but the code cell ${program.id} has no test with that id (its tests: ${(program.check?.tests || []).map((t) => t.id).join(', ') || 'none'}): use one, or ran, stopped, failed, guessed or mended`);
    }
    for (const t of program?.check?.tests || []) if ([...WAITS, 'guessed'].includes(t?.id)) bad(`the test id “${t.id}” is a word steps use for something else: rename the test`);
  });
  return out;
}

// A unit file: the line under a lesson's title is plain words.
export function unitIssues(unit) {
  const out = [];
  if (!unit) return out;
  for (const t of unit.topics || []) {
    if (t?.line == null) continue;
    const bare = String(t.line).replace(/`[^`]*`/g, '');
    if (/\n|\*\*|__|\[[^\]]*\]\(|^\s*[#>-]\s/.test(bare)) out.push(`the line of ${t.id} is one plain sentence with no markdown but code in backticks: “${String(t.line).slice(0, 60)}”`);
  }
  return out;
}

// `layout` belongs to a screen. On a block it would be read by nothing: every block keeps the one steady width.
export const BLOCK_LAYOUT = 'a block has no layout: take it out ("layout": "wide" or "columns" is a setting of the screen)';

export function screenChecks(topic, { bench = [], caseStudy = false } = {}) {
  const C = SCREEN_CAPS, F = FLOW_CAPS;
  const screens = Array.isArray(topic.screens) ? topic.screens : [];
  const fmt = FORMATS[topic.format];
  const formatIssues = [];
  if (!fmt) formatIssues.push(`format "${topic.format}" is not one of ${FORMAT_IDS.join(', ')}`);
  else {
    // the format's range is advice (formatAdvice, shown below and by lint L24); only an empty or runaway lesson is refused
    if (!within(screens.length, [1, SCREEN_SANITY.screens])) formatIssues.push(`${screens.length} screens (a screen lesson has 1–${SCREEN_SANITY.screens}; split the topic)`);
    const sig = fmt.needs(topic);
    if (sig) formatIssues.push(`a ${fmt.title} lesson needs ${sig}`);
  }
  for (const k of ['flow', 'hook', 'answer', 'example', 'how', 'check']) if (topic[k] != null) formatIssues.push(`${k} belongs to another lesson shape: a screen lesson does not write it`);

  // each screen: id, title, words, blocks, turn and reveal
  const screenIssues = [], reveal = [];
  const ids = screens.map((s) => s?.id);
  const dupId = ids.find((x, i) => x && ids.indexOf(x) !== i);
  if (dupId) screenIssues.push(`screen id ${dupId} is used twice`);
  screenIssues.push(...terminalIssues(screens), ...fileIssues(screens), ...deskIssues(screens), ...besideIssues(topic), ...paperIssues(topic));
  screens.forEach((s, i) => {
    const at = screenLabel(s, i);
    const bad = (m) => screenIssues.push(`${at}: ${m}`);
    if (!s || typeof s !== 'object') return bad('not an object');
    if (!STEP_ID.test(String(s.id || '')) || RESERVED_STEP_SLUGS.test(screenSlug(s)) || /^recall/.test(screenSlug(s))) bad(`id ${JSON.stringify(s.id)} is not s-<slug> (lower-case letters, digits and hyphens, at most 40 characters; not s-hook, s-recap…, s-recall…)`);
    if (!has(s.title)) bad('no title');
    else if (words(s.title) > C.title) bad(`title is ${words(s.title)} words (at most ${C.title})`);
    if (has(s.md) && words(s.md) > C.md) bad(`md is ${words(s.md)} words (at most ${C.md}): split the screen`);
    if (!has(s.md) && !(s.blocks || []).length && !s.turn) bad('is empty: give it md, a block or a turn');
    if (s.after_md != null) {
      if (!s.turn) bad('has after_md but no turn: after_md is the reveal shown once the turn is answered');
      else if (words(s.after_md) > C.after_md) bad(`after_md is ${words(s.after_md)} words (at most ${C.after_md})`);
    }
    if (s.then != null) {
      const th = s.then;
      if (!th || typeof th !== 'object') bad('then must be an object { turn, guess?, after_md? }');
      else {
        if (!s.turn) bad('has then but no turn: then is a second turn that opens once the first is answered');
        if (!th.turn || th.turn.type !== 'turn') bad('then needs a turn: a block of type "turn"');
        if (th.guess != null && th.guess !== true) bad('then.guess is true or left out');
        if (th.guess && th.turn && !GUESS_FORMS.includes(th.turn.form)) bad(`then: a guess is a pick or a slider, not ${th.turn.form}`);
        if (th.after_md != null && words(th.after_md) > C.after_md) bad(`then.after_md is ${words(th.after_md)} words (at most ${C.after_md})`);
        if (th.turn?.form === 'pick') for (const o of th.turn.spec?.options || []) if (words(o.md) > C.option) bad(`then: option ${o.id} is ${words(o.md)} words (at most ${C.option})`);
      }
    }
    if (s.guess != null && s.guess !== true) bad('guess is true or left out');
    if (s.guess && s.turn && !GUESS_FORMS.includes(s.turn.form)) bad(`a guess is a pick or a slider, not ${s.turn.form}`);
    if (s.guess && !s.turn) bad('guess with no turn');
    if (s.layout != null && !SCREEN_LAYOUTS.includes(s.layout)) bad(`layout "${s.layout}" (use ${SCREEN_LAYOUTS.join(' or ')})`);
    if (s.layout === 'columns' && (s.blocks || []).length < 2) bad('layout columns puts blocks side by side: it needs two or more');
    const bs = Array.isArray(s.blocks) ? s.blocks : [];
    if (s.blocks != null && !Array.isArray(s.blocks)) bad('blocks must be a list');
    // text blocks are not counted: they are the explanation around the other blocks
    const things = bs.filter((b) => b?.type !== 'prose').length;
    if (things > C.blocks) bad(`${things} blocks${things < bs.length ? ' besides text' : ''} (at most ${C.blocks}): one idea per screen`);
    bs.forEach((b, j) => {
      const bw = `${at}, block ${j + 1}`;
      if (b?.layout != null) screenIssues.push(`${bw}: ${BLOCK_LAYOUT}`);
      if (b?.opens != null && !s.turn) screenIssues.push(`${bw}: opens waits for the screen's question, and this screen has none`);
      if (!SCREEN_BLOCKS.includes(b?.type)) return screenIssues.push(`${bw}: block type ${JSON.stringify(b?.type)} (use ${SCREEN_BLOCKS.join(', ')})`);
      if (has(b.caption_md) && words(b.caption_md) > F.caption) screenIssues.push(`${bw}: caption is ${words(b.caption_md)} words (at most ${F.caption})`);
      if (b.type === 'prose') {
        if (!has(b.md)) screenIssues.push(`${bw}: a text block needs md`);
        else if (words(b.md) > C.md) screenIssues.push(`${bw}: the text is ${words(b.md)} words (at most ${C.md}): split it`);
        if (b.title != null) screenIssues.push(`${bw}: a text block has no title (it reads as the text above it does)`);
      }
      if (b.type === 'compare') screenIssues.push(...compareIssues(b).map((m) => `${bw}: ${m}`));
      if (b.type === 'code') screenIssues.push(...literalCodeIssues(b).map((m) => `${bw}: ${m}`));
      if (b.type === 'code_cell') screenIssues.push(...cellIssues(b, { once: onceIds(bs) }).map((m) => `${bw}: ${m}`));
      if (b.type === 'callout' && words(`${b.title || ''} ${mdText(b.md)}`) > C.md) screenIssues.push(`${bw}: the callout is over ${C.md} words`);
      if (b.type === 'systems') screenIssues.push(...systemsIssues(b).map((m) => `${bw}: ${m}`));
      if (b.type === 'round') {
        screenIssues.push(...roundIssues(b).map((m) => `${bw}: ${m}`));
        if (b.id && roundsIn(topic).filter((r) => r.id === b.id).length > 1) screenIssues.push(`${bw}: two rounds have the id ${b.id}`);
      }
      if (b.type === 'round-review') screenIssues.push(...reviewIssues(b, roundsIn({ screens: screens.slice(0, i + 1) })).map((m) => `${bw}: ${m}`));
      if (b.type === 'carried') {
        const want = Array.isArray(b.turns) ? b.turns : [];
        if (!within(want.length, C.carried_turns)) screenIssues.push(`${bw}: a carried block lists ${want.length} turns (${span(C.carried_turns)})`);
        const earlier = carriedTurns(topic).filter((x) => x.screen < i).map((x) => x.turn.id);
        for (const id of want) if (!earlier.includes(id)) screenIssues.push(`${bw}: ${id} is not a carried turn (one with carry) on an earlier screen`);
      }
    });
    if (s.turn && s.turn.type !== 'turn') bad('turn must be a block of type "turn"');
    if (s.turn?.form === 'pick') for (const o of s.turn.spec?.options || []) if (words(o.md) > C.option) bad(`option ${o.id} is ${words(o.md)} words (at most ${C.option})`);
    reveal.push(...revealIssues(s).map((m) => `${at}: ${m}`));
    if (s.skip != null) {
      const k = s.skip;
      const to = screens.findIndex((x) => x?.id === k.to);
      if (to < 0) bad(`skip.to ${JSON.stringify(k.to)} is not a screen id`);
      else if (to <= i + 1) bad(`skip.to ${k.to} must be at least two screens later (it skips the screens between)`);
      else if (sittingAt(topic, to)?.n !== sittingAt(topic, i)?.n) bad(`skip.to ${k.to} is in another sitting`);
      if (!k.turn || k.turn.type !== 'turn') bad('skip needs a turn: the check that, when passed, skips ahead');
      else if (!SCREEN_FORMS.skip.includes(k.turn.form)) bad(`a skip check is a marked question (${SCREEN_FORMS.skip.join(', ')}), not ${k.turn.form}`);
      if (has(k.label) && words(k.label) > C.skip_label) bad(`skip.label is ${words(k.label)} words (at most ${C.skip_label})`);
    }
    // at most two new words per screen, each glossed
    const intro = s.introduces;
    if (intro != null) {
      if (!Array.isArray(intro)) bad('introduces must be a list of terms');
      else {
        if (intro.length > C.introduces) bad(`introduces ${intro.length} new terms (at most ${C.introduces} per screen): spread them out`);
        const gloss = new Set((topic.glossary || []).map((g) => String(g.term).toLowerCase()));
        for (const x of intro) if (!gloss.has(String(x).toLowerCase())) bad(`introduces “${x}”, which has no glossary entry`);
      }
    }
  });
  const perScreen = screens.some((s) => Array.isArray(s?.introduces));
  if (perScreen) {
    const named = screens.flatMap((s) => (Array.isArray(s?.introduces) ? s.introduces.map((x) => String(x).toLowerCase()) : []));
    for (const x of topic.introduces || []) if (!named.includes(String(x).toLowerCase())) screenIssues.push(`“${x}” (topic introduces) is not introduced on any screen`);
    const twice = named.find((x, i) => named.indexOf(x) !== i);
    if (twice) screenIssues.push(`“${twice}” is introduced on two screens`);
  }

  // every turn: the screens', the recall's, the skip checks' and the pauses'
  const turns = [
    ...(topic.recall || []).map((b, i) => ({ where: `recall ${i + 1}`, block: b, guess: true })),
    ...screens.flatMap((s, i) => [
      ...(s?.turn ? [{ where: screenLabel(s, i), block: s.turn, guess: s.guess === true }] : []),
      ...(s?.then?.turn ? [{ where: `${screenLabel(s, i)} then`, block: s.then.turn, guess: s.then.guess === true }] : []),
      ...(s?.skip?.turn ? [{ where: `${screenLabel(s, i)} skip check`, block: s.skip.turn }] : []),
      ...(s?.blocks || []).filter((b) => b?.type === 'diagram' && Array.isArray(b.pauses)).flatMap((b) => b.pauses.filter((p) => p?.turn).map((p) => ({ where: `${screenLabel(s, i)} pause before step ${p.before}`, block: p.turn, guess: p.guess === true }))),
    ]),
  ];
  const turnBad = turns.flatMap((x) => turnIssues(x.block, { guess: !!x.guess }).map((m) => `${x.where}: ${m}`));
  const tids = turns.map((x) => x.block?.id).filter(Boolean);
  const dupT = tids.find((x, i) => tids.indexOf(x) !== i);
  if (dupT) turnBad.push(`turn id ${dupT} is used twice`);
  const cells = screenBlocks(topic).filter((x) => x.block.type === 'code_cell').map((x) => x.block.id);
  const dupC = cells.find((x, i) => cells.indexOf(x) !== i);
  if (dupC) turnBad.push(`code cell id ${dupC} is used twice`);

  // recall: 1–3 short questions from earlier topics, never marked
  const recall = [];
  if (topic.recall != null) {
    const r = Array.isArray(topic.recall) ? topic.recall : [];
    if (!within(r.length, C.recall)) recall.push(`recall has ${r.length} questions (${span(C.recall)})`);
    for (const b of r) if (b?.carry) recall.push(`recall ${b.id} carries: recall answers are not carried`);
  }

  // sittings
  const sits = sittingsOf(topic);
  const sitIssues = [];
  if (sits.length > SCREEN_SANITY.sittings) sitIssues.push(`${sits.length} sittings (at most ${SCREEN_SANITY.sittings}; split the topic)`);
  for (const x of sits) {
    const n = x.to - x.from + 1;
    if (sits.length > 1 && !within(n, C.sitting_screens)) sitIssues.push(`sitting ${x.n} has ${n} screens (${span(C.sitting_screens)})`);
    const s = screens[x.from];
    if (x.n > 1 && !has(s?.sitting?.title)) sitIssues.push(`sitting ${x.n} has no title`);
    if (has(s?.sitting?.title) && words(s.sitting.title) > C.sitting_title) sitIssues.push(`sitting ${x.n}'s title is ${words(s.sitting.title)} words (at most ${C.sitting_title})`);
    if (has(s?.sitting?.recap_md)) {
      if (x.n === 1) sitIssues.push('sitting 1 has recap_md: "last time" opens a later sitting');
      else if (words(s.sitting.recap_md) > C.sitting_recap) sitIssues.push(`sitting ${x.n}'s recap_md is ${words(s.sitting.recap_md)} words (at most ${C.sitting_recap})`);
    }
    // the points to remember from this sitting, shown at its end: the flow recap's caps; the last sitting ends with the
    // lesson's own recap instead
    const sr = s?.sitting?.recap;
    if (sr != null) {
      const at = `sitting ${x.n}'s recap`;
      if (typeof sr !== 'object' || Array.isArray(sr)) sitIssues.push(`${at} must be an object { ask, points, pitfall }`);
      else {
        if (x.n === sits.length) sitIssues.push(`${at}: the last part ends with the lesson's recap; put these points in recap`);
        const pts = Array.isArray(sr.points) ? sr.points : [];
        if (!within(pts.length, C.sitting_points)) sitIssues.push(`${at} has ${pts.length} points (${span(C.sitting_points)})`);
        pts.forEach((p, k) => { if (words(p) > F.point) sitIssues.push(`${at} point ${k + 1} is ${words(p)} words (at most ${F.point})`); });
        if (!has(sr.ask)) sitIssues.push(`${at}: ask is missing: one question the learner answers in their head before the points show (≤ ${F.ask} words)`);
        else if (words(sr.ask) > F.ask) sitIssues.push(`${at}: ask is ${words(sr.ask)} words (at most ${F.ask})`);
        if (!has(sr.pitfall)) sitIssues.push(`${at}: pitfall is missing: the one mistake to avoid (≤ ${F.pitfall} words)`);
        else if (words(sr.pitfall) > F.pitfall) sitIssues.push(`${at}: pitfall is ${words(sr.pitfall)} words (at most ${F.pitfall})`);
      }
    }
  }
  // `hide_record`: a screen in a later sitting, with a turn, keeps that sitting's "Last time" record hidden until it is answered
  const hiders = screens.map((s, i) => [s, i]).filter(([s]) => s?.hide_record != null);
  for (const [s, i] of hiders) {
    const at = `screen ${i + 1} “${s.title}”: hide_record`;
    if (s.hide_record !== true) sitIssues.push(`${at} must be true (or left out)`);
    else if (!s.turn) sitIssues.push(`${at} needs a turn: the record shows once the learner has answered it`);
    else if (sittingAt(topic, i)?.n === 1) sitIssues.push(`${at}: sitting 1 has no "Last time" card to hold back`);
    else if (sits.find((x) => i >= x.from && i <= x.to)?.hideRecord !== i) sitIssues.push(`${at}: one screen a sitting holds the record back`);
  }
  if (sittingRecaps(topic).length && !(topic.recap?.points || []).length) sitIssues.push('the parts end with their own recaps, so the lesson needs its recap to close the last part');

  // the recap is optional; when given, it is held to the flow lesson's caps
  const r = topic.recap;
  const recap = [];
  if (r && (r.ask != null || r.points != null)) {
    if (has(r.ask) && words(r.ask) > F.ask) recap.push(`recap.ask is ${words(r.ask)} words (at most ${F.ask})`);
    const pts = Array.isArray(r.points) ? r.points : [];
    if (!within(pts.length, F.points)) recap.push(`recap has ${pts.length} points (${span(F.points)})`);
    pts.forEach((p, i) => { if (words(p) > F.point) recap.push(`recap point ${i + 1} is ${words(p)} words (at most ${F.point})`); });
    if (has(r.pitfall) && words(r.pitfall) > F.pitfall) recap.push(`recap.pitfall is ${words(r.pitfall)} words (at most ${F.pitfall})`);
  }
  const deeper = topic.deeper || [];
  const deeperIssues = [];
  if (deeper.length > SCREEN_TOPIC.deeper_sections) deeperIssues.push(`${deeper.length} Go deeper sections (at most ${SCREEN_TOPIC.deeper_sections})`);
  deeper.forEach((d) => { const w = words(`${d.title} ${mdText(d.md)}`); if (w > F.deeper) deeperIssues.push(`Go deeper “${clip(d.title)}” is ${w} words (at most ${F.deeper})`); });

  const hits = caseStudy ? [] : benchHits(screensFullText(topic), bench);
  const skeleton = JSON.stringify(topic.parts) === JSON.stringify(screenParts(topic));
  const longest = screens.map((s, i) => [i + 1, screenWords(s)]).sort((a, b) => b[1] - a[1])[0];
  const advice = formatAdvice(topic);
  return [
    row('format', formatIssues, `${fmt?.title || topic.format}: ${screens.length} screens (usually ${fmt ? span(fmt.screens) : '?'}), ${sits.length} sitting(s)${advice.length ? ` · warning: ${advice.join(' · warning: ')}` : ''}`),
    row('screens', screenIssues, `${screens.length} screens within the per-piece limits${longest ? ` (the longest, screen ${longest[0]}, reads ${longest[1]} words)` : ''}`),
    row('reveal', reveal, 'no screen shows the answer to its own question before it is answered'),
    row('turn', turnBad, `${turns.length} turn(s), recall and skip checks included, pass the turn checks`),
    row('recall', recall, topic.recall ? `${topic.recall.length} recall question(s)` : 'no recall'),
    row('sittings', sitIssues, `${sits.length} sitting(s): ${sits.map((x) => x.to - x.from + 1).join(' + ')} screens`),
    row('recap', recap, r?.points ? `recap: ${r.points.length} points` : 'no recap (optional in a screen lesson)'),
    row('deeper', deeperIssues, `${deeper.length} Go deeper section(s)`),
    check('skeleton', skeleton, skeleton ? 'parts derived from the screens' : 'parts are not the skeleton derived from recall, screens, recap and deeper (screenParts)'),
    runningRow(hits, caseStudy),
  ];
}
// Every string a learner can read in a screen lesson, for the running-example scan.
export const screensFullText = (t) => flowVisibleTextOf(t, ['recall', 'screens', 'recap', 'deeper', 'glossary', 'anticipated_doubts']);

export function lessonReport(topic, ctx = {}) {
  if (isScreens(topic)) {
    const doubts = (topic.anticipated_doubts || []).filter((d) => d.beat === V2_BEAT).length;
    const glossary = new Set((topic.glossary || []).map((g) => String(g.term).toLowerCase()));
    const unglossed = (topic.introduces || []).filter((t) => !glossary.has(t.toLowerCase()));
    return [
      ...screenChecks(topic, ctx),
      ...visualChecks(topic, ctx),
      check('doubts', doubts >= 2, `${doubts} anticipated doubt(s) on ${V2_BEAT} (need ≥ 2)`),
      check('glossary', !unglossed.length, unglossed.length ? `no glossary entry for ${unglossed.join(', ')} (each term in introduces needs one, spelled the same)` : 'every introduced term glossed'),
    ];
  }
  if (isFlow(topic)) {
    const doubts = (topic.anticipated_doubts || []).filter((d) => d.beat === V2_BEAT).length;
    const glossary = new Set((topic.glossary || []).map((g) => String(g.term).toLowerCase()));
    const unglossed = (topic.introduces || []).filter((t) => !glossary.has(t.toLowerCase()));
    return [
      ...flowChecks(topic, ctx),
      ...visualChecks(topic, ctx),
      check('doubts', doubts >= 2, `${doubts} anticipated doubt(s) on ${V2_BEAT} (need ≥ 2)`),
      check('glossary', !unglossed.length, unglossed.length ? `no glossary entry for ${unglossed.join(', ')} (each term in introduces needs one, spelled the same)` : 'every introduced term glossed'),
    ];
  }
  if (isV2(topic)) {
    const beats = (topic.parts || []).flatMap((p) => p.beats);
    const doubts = (topic.anticipated_doubts || []).filter((d) => beats.some((b) => b.id === d.beat)).length;
    const glossary = new Set((topic.glossary || []).map((g) => g.term.toLowerCase()));
    const unglossed = (topic.introduces || []).filter((t) => !glossary.has(t.toLowerCase()));
    return [
      ...v2Checks(topic, ctx),
      ...visualChecks(topic, ctx),
      check('doubts', doubts >= 2, `${doubts} anticipated doubt(s) (need ≥ 2)`),
      check('glossary', !unglossed.length, unglossed.length ? `no glossary entry for ${unglossed.join(', ')}` : 'every introduced term glossed'),
      check('recap', !!topic.recap?.pitfall, 'recap with a pitfall'),
    ];
  }
  const L = LESSON[topic.size];
  const beats = (topic.parts || []).flatMap((p) => p.beats);
  const blocks = blocksOf(topic);
  const types = (t) => blocks.filter((x) => x.block.type === t);
  const checks = types('check').length;
  const idsOk = blocks.every((x, i) => x.id === `blk-${topic.id}-${String(i + 1).padStart(2, '0')}`);
  const doubts = Object.fromEntries(beats.map((b) => [b.id, (topic.anticipated_doubts || []).filter((d) => d.beat === b.id).length]));
  const thin = Object.entries(doubts).filter(([, n]) => n < 2).map(([b]) => b);
  const noWorked = topic.kcs.filter((k) => !blocks.some((x) => x.block.type === 'worked_example' && x.beat.kcs.includes(k.id))).map((k) => k.id);
  const glossary = new Set((topic.glossary || []).map((g) => g.term.toLowerCase()));
  const unglossed = (topic.introduces || []).filter((t) => !glossary.has(t.toLowerCase()));
  const std = topic.size !== 'micro';
  const visualTasks = types('visual').every((x) => (x.block.tasks || []).length >= 1);
  const visuals = types('visual').length + types('diagram').length;
  const noneFit = topic.visual_fit?.kind === 'none' && !!topic.visual_fit.why;
  return [
    check('parts', (topic.parts || []).length === L.parts, `${(topic.parts || []).length} part(s) (need ${L.parts})`),
    check('beats', beats.length >= L.beats[0] && beats.length <= L.beats[1], `${beats.length} beats (need ${L.beats.join('–')})`),
    check('checks', checks >= L.checks[0] && checks <= L.checks[1] + 2, `${checks} in-beat checks (need ${L.checks.join('–')})`),
    check('worked', !noWorked.length, noWorked.length ? `no worked example for ${noWorked.join(', ')}` : 'every KC has a worked example'),
    check('predict', !std || types('predict').length >= 1, `${types('predict').length} predict block(s)`),
    check('visual', !std || visuals >= 1 || noneFit, `${visuals} visual(s)${visualTasks ? '' : ', one without tasks'}${!visuals && noneFit ? ' (visual_fit: none)' : ''}`),
    check('misconception', !std || blocks.some((x) => x.block.type === 'callout' && x.block.kind === 'misconception'), 'misconception callout'),
    check('block-ids', idsOk, idsOk ? `${blocks.length} blocks, ids sequential` : 'block ids are not blk-<topic>-01… in reading order'),
    check('doubts', !thin.length, thin.length ? `< 2 anticipated doubts on ${thin.join(', ')}` : '≥ 2 anticipated doubts per beat'),
    check('glossary', !unglossed.length, unglossed.length ? `no glossary entry for ${unglossed.join(', ')}` : 'every introduced term glossed'),
    check('recap', !!topic.recap?.pitfall, 'recap with a pitfall'),
    ...visualChecks(topic, ctx),
  ];
}

export function kindCoverage(itemsByTopic) {
  return [...new Set(Object.values(itemsByTopic).flat().map((x) => x.kind))].sort();
}
