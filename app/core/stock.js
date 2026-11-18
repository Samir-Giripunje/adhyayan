import { contractItems } from './contracts.js';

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

export function lessonReport(topic) {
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
  return [
    check('parts', (topic.parts || []).length === L.parts, `${(topic.parts || []).length} part(s) (need ${L.parts})`),
    check('beats', beats.length >= L.beats[0] && beats.length <= L.beats[1], `${beats.length} beats (need ${L.beats.join('–')})`),
    check('checks', checks >= L.checks[0] && checks <= L.checks[1] + 2, `${checks} in-beat checks (need ${L.checks.join('–')})`),
    check('worked', !noWorked.length, noWorked.length ? `no worked example for ${noWorked.join(', ')}` : 'every KC has a worked example'),
    check('predict', !std || types('predict').length >= 1, `${types('predict').length} predict block(s)`),
    check('visual', !std || types('visual').length >= 1, `${types('visual').length} visual(s)${visualTasks ? '' : ', one without tasks'}`),
    check('misconception', !std || blocks.some((x) => x.block.type === 'callout' && x.block.kind === 'misconception'), 'misconception callout'),
    check('block-ids', idsOk, idsOk ? `${blocks.length} blocks, ids sequential` : 'block ids are not blk-<topic>-01… in reading order'),
    check('doubts', !thin.length, thin.length ? `< 2 anticipated doubts on ${thin.join(', ')}` : '≥ 2 anticipated doubts per beat'),
    check('glossary', !unglossed.length, unglossed.length ? `no glossary entry for ${unglossed.join(', ')}` : 'every introduced term glossed'),
    check('recap', !!topic.recap?.pitfall, 'recap with a pitfall'),
  ];
}

export function kindCoverage(itemsByTopic) {
  return [...new Set(Object.values(itemsByTopic).flat().map((x) => x.kind))].sort();
}
