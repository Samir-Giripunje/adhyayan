import { contractItems } from './contracts.js';
import { isV2, v2Parts, mdText, lessonWords, hasDiagram, benchHits, WORD_CAPS, PART_CAPS } from './lesson.js';
import { lessonDiagrams, diagramIssues, visualFitIssues, notOwn } from './diagram.js';

export const QUOTA = {
  micro: { practice: [2, 2, 2], exit: 2 },
  'standard-2': { practice: [3, 4, 3], exit: 3 },
  'standard-3': { practice: [3, 5, 4], exit: 3 },
  big: { practice: [4, 5, 5], exit: 4 },
};
export const LESSON = {
  micro: { beats: [1, 2], checks: [1, 2], parts: 1 },
  standard: { beats: [2, 4], checks: [2, 4], parts: 1 },
  big: { beats: [4, 5], checks: [4, 6], parts: 2 },
};
const PREDICT_DERIVED = new Set(['numeric', 'predict_output', 'trace', 'estimate']);

export const sizeKey = (t) => (t.size === 'standard' ? `standard-${t.kcs.length}` : t.size);
const check = (id, ok, detail) => ({ id, ok: !!ok, detail });

export function traceCells(md) {
  const rows = String(md || '').split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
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
  const ok = mcq >= need.mcq && predict >= need.predict && !missing.length && code >= (extra.code || 0);
  return check(id, ok, `${mcq} mcq / ${predict} predict${extra.code ? ` / ${code} code` : ''} (need ${need.mcq} / ${need.predict}${extra.code ? ` / ${extra.code}` : ''})${missing.length ? `; KCs uncovered: ${missing.join(', ')}` : ''}`);
}

export function stockReport(topic, items, sealed, profiles) {
  const q = QUOTA[sizeKey(topic)];
  const mode = topic.mode || topic.mode_hint;
  const practice = items.filter((x) => x.use === 'set');
  const byLevel = [1, 2, 3].map((l) => practice.filter((x) => x.level === l).length);
  const kinds = new Set(practice.map((x) => x.kind));
  const exitIds = topic.exit_ticket || [];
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
    check('practice', byLevel.every((n, i) => n >= q.practice[i]), `L1/L2/L3 ${byLevel.join('/')} (need ${q.practice.join('/')})`),
    check('kinds', kinds.size >= 4, `${kinds.size} kinds in practice: ${[...kinds].sort().join(', ')}`),
    check('exit', exitIds.length === q.exit && exits.every((x) => x && x.use === 'exit' && x.level <= 2), `${exitIds.length} exit items (need ${q.exit}, L1–L2, use exit)`),
    contractCheck('form-A', A, topic, need, mode === 'code' ? {} : {}),
    contractCheck('form-B', B, topic, need),
    check('forms-disjoint', !shared.length, shared.length ? `shared: ${shared.join(', ')}` : 'A ∩ B = ∅'),
    ...(mode === 'code' ? [check('lab-check', labA.length >= 1 && labB.length >= 1 && [...labA, ...labB].every((x) => x.class === 'code'), `${labA.length} + ${labB.length} held-out code items`)] : []),
    transfer.length ? contractCheck('transfer', transfer.filter((x) => x.use === 'transfer'), topic, retained, mode === 'code' ? { code: 1 } : {}) : check('transfer', true, 'transfer pool queued (P2: stocked when the topic is first proven, §11.3)'),
    check('families', !formFamilyClash.length, formFamilyClash.length ? `sealed items share a practice family: ${formFamilyClash.join(', ')}` : 'sealed families unseen in practice'),
    check('ids', new Set(ids).size === ids.length && all.every((x) => x.topic === topic.id), new Set(ids).size === ids.length ? 'unique, topic-bound' : 'duplicate ids'),
    check('items', !issues.length, issues.length ? issues.slice(0, 12).join(' · ') : `${all.length} items well formed`),
  ];
}

const blocksOf = (t) => (t.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => ({ ...x, beat: b }))));

const STORY_OPENER = /^\W*(imagine|picture|suppose|say (you|that)|meet\b|once\b|one day|let'?s|let us|you('re| are) (a|an|the)\b|a (fan|user|customer|shopper|developer|student|team|company|startup)\b)/i;
const CAVEAT = /\b(unless|except|however|although|though|caveats?|edge cases?|in (some|rare|most) cases|not always|strictly speaking|technically|generally|typically|usually|mostly|often|may not|might not|can avoid|depending on|it depends|note that)\b/i;
const sentences = (s) => mdText(s).trim().split(/(?<=[.!?])\s+(?=[A-Z`*"“(])/).filter(Boolean).length;
const subjectTerms = (t) => [...(t.introduces || []), ...String(t.title || '').split(/[:—(]/)[0].split(/\s+(?:vs\.?|and|or)\s+|,\s*/)].map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2);

export function lessonFullText(t) {
  const q = t.check;
  return [t.answer, t.example, t.how?.md, q?.prompt_md, ...(q?.options || []).flatMap((o) => [o.md, o.why_md]), ...(t.deeper || []).flatMap((d) => [d.title, d.md]),
    ...(t.glossary || []).map((g) => g.md), t.recap?.pitfall, ...(t.anticipated_doubts || []).flatMap((d) => [d.question, d.answer_md, d.deeper_md, d.bridge?.md])].map(mdText).join('\n');
}

// The diagram gate (G6 in the Referee) and the visual_fit tag, as G1 rows so stock-check and validate show them.
// ctx.later: terms a later lesson introduces; ctx.validate: schema check for one diagram; ctx.exists: image files.
export function visualChecks(topic, ctx = {}) {
  const ds = lessonDiagrams(topic);
  const own = isV2(topic) ? lessonFullText(topic) : blocksOf(topic).map((x) => [x.block.md, x.block.problem_md, x.block.title].map(mdText).join(' ')).join('\n');
  const later = notOwn(ctx.later || [], own);
  const issues = ds.flatMap((d) => diagramIssues(d.block, { validate: ctx.validate, later, exists: ctx.exists, howMd: d.howMd }));
  const fit = visualFitIssues(topic);
  const deeper = (topic.deeper || []).filter((d) => d.visual).length;
  if (deeper > 1) fit.push(`${deeper} diagrams in Go deeper (at most 1)`);
  return [
    check('diagram', !issues.length, issues.length ? issues.slice(0, 8).join(' · ') : ds.length ? `${ds.length} diagram(s) lay out and pass the gate` : 'no diagrams'),
    check('visual-fit', !fit.length, fit.length ? fit.join(' · ') : topic.visual_fit ? `visual_fit ${topic.visual_fit.kind}: ${topic.visual_fit.why}` : 'no visual_fit tag'),
  ];
}

export function v2Checks(topic, { bench = [], caseStudy = false } = {}) {
  const w = lessonWords(topic);
  const answer = mdText(topic.answer);
  const caveat = CAVEAT.exec(answer)?.[0];
  const named = subjectTerms(topic).some((x) => answer.toLowerCase().includes(x));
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
    check('running-example', !hits.length, hits.length ? `names the unit's running example (${hits.join(', ')}) outside a case-study unit` : caseStudy ? 'case-study unit: a running example is allowed' : 'no running example'),
    check('skeleton', skeleton, skeleton ? 'parts derived from the lesson fields' : 'parts are not the skeleton derived from answer/example/how/check/deeper'),
  ];
}

export function lessonReport(topic, ctx = {}) {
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
