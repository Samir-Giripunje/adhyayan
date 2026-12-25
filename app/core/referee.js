import { nearWords } from './near.js';
import { lanesWords } from './lanes.js';
import { shardWords } from './shards.js';
import { quorumWords } from './quorum.js';
import { paperText } from './paper.js';
import { rowsWords } from './rows.js';
import { queueWords } from './queue.js';
import { ringWords } from './ring.js';
import { diagramSummary } from './diagram.js';
import { gradeItem } from './items.js';
import { isV2, isFlow, v2Parts, flowParts, mdText, V2_FIELDS, FLOW_FIELDS, V2_BEAT } from './lesson.js';
import { turnText, answerOfTurn } from './turn.js';
import { cellText } from './cell.js';
import { isScreens, screenParts, screensText, systemsText, carriedBlockText, stepsText, SCREEN_FIELDS } from './screens.js';
import { roundText } from './round.js';

const KEY_FIELDS = ['answer', 'solution_md', 'hints', 'derivation', 'common_wrong', 'rubric', 'mutants'];
export const PREFIX = { set: 'set', exit: 'exit', transfer: 'transfer', placement: 'placement', forge: 'forge', check: 'check' };
const slug = (s) => String(s || 'f').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'f';

export function prefixFor(item) {
  if (item.use === 'test') return `test-${String(item.form || 'a').toLowerCase()}`;
  if (item.use === 'lab-check') return `lab-${String(item.form || 'a').toLowerCase()}`;
  if (item.forge && item.use === 'set') return 'forge';
  return PREFIX[item.use] || item.use;
}

export function nextNumbers(existing) {
  const max = {};
  for (const id of existing) {
    const m = /\/([a-z]+(?:-[ab])?)-?(\d+)$/.exec(id);
    if (m) max[m[1]] = Math.max(max[m[1]] || 0, +m[2]);
  }
  return max;
}

export function assignIds(topic, items, existingIds = []) {
  const counters = nextNumbers(existingIds);
  const map = {};
  const out = items.map((x) => {
    const p = prefixFor(x);
    counters[p] = (counters[p] || 0) + 1;
    const id = `${topic}/${p}${/-[ab]$/.test(p) ? '' : '-'}${counters[p]}`;
    map[x.id] = id;
    const fam = String(x.family || x.id);
    const f = slug(fam.split('/').pop());
    const family = f.startsWith(`${topic}-`) ? f : `${topic}-${f}`;
    const parts = x.parts ? x.parts.map((q, k) => ({ ...q, id: `${id}/p${k + 1}`, topic, family, use: x.use, seal: x.seal, ...(x.form ? { form: x.form } : {}) })) : undefined;
    return { ...x, id, family, topic, ...(parts ? { parts } : {}) };
  });
  return { items: out, map };
}

export function normaliseItem(x, { topic, use, seal, form, origin = 'generated', job, profiles }) {
  const k = profiles.kinds[x.kind];
  const clean = Object.fromEntries(Object.entries(x).filter(([key]) => !['form', 'forge', 'est_seconds', 'provenance', 'origin', 'seal', 'use', 'topic', 'version', 'class'].includes(key)));
  const it = {
    ...clean, version: 1, class: k?.class || x.class, topic, use, origin, seal,
    ...(form ? { form } : {}), est_seconds: Math.round((k?.minutes ?? 1) * 60),
    provenance: { origin, ...(job ? { job } : {}) },
  };
  if (it.parts) it.parts = it.parts.map((p) => normaliseItem(p, { topic, use, seal, form, origin, job, profiles }));
  if (it.tests?.held_out_ref) it.tests = { ...it.tests, held_out_ref: `held-out.json#${it.id}` };
  return it;
}

export function stripKeys(item) {
  const x = Object.fromEntries(Object.entries(item).filter(([k]) => !KEY_FIELDS.includes(k) && !['provenance', 'origin', 'seal', 'family', 'version', 'est_seconds', 'labels', 'tests'].includes(k)));
  if (x.options) x.options = x.options.map((o) => ({ id: o.id, md: o.md }));
  if (x.parts) x.parts = x.parts.map(stripKeys);
  return x;
}

export function stripNulls(x) {
  if (Array.isArray(x)) return x.map(stripNulls);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, stripNulls(v)]));
}

const pathOf = (e) => /^(\/\S*)/.exec(e)?.[1] ?? '';
export function focusErrors(errors, max = 12) {
  const uniq = [...new Set(errors)];
  const isType = (e) => /\/type must be equal to constant$/.test(e);
  const rest = uniq.filter((e) => !isType(e));
  const pool = rest.length ? rest : uniq;
  const deep = pool.filter((e) => !pool.some((f) => f !== e && pathOf(f).startsWith(`${pathOf(e)}/`)));
  const byPath = {};
  for (const e of deep) (byPath[pathOf(e)] ||= []).push(e);
  return Object.values(byPath).flatMap((es) => (es.length > 4 ? [`${pathOf(es[0])} does not match any block or item shape (check its "type"/"kind" and required fields: ${es.slice(0, 3).map((e) => e.slice(pathOf(e).length + 1)).join('; ')})`] : es)).slice(0, max);
}

export const SOLVABLE = new Set(['single', 'multi', 'numeric', 'passage', 'assert_reason', 'match', 'order', 'predict_output', 'trace', 'complexity', 'estimate', 'pattern_id', 'case']);

export function compareSolver(items, answers) {
  const got = Object.fromEntries((answers || []).map((a) => [a.item, a]));
  const disagree = [], missing = [], agree = [];
  for (const it of items.filter((x) => SOLVABLE.has(x.kind))) {
    const a = got[it.id];
    if (!a || a.response == null) { missing.push(it.id); continue; }
    let r;
    try { r = gradeItem(it, a.response); } catch { r = null; }
    if (r?.correct) agree.push(it.id);
    else disagree.push({ item: it.id, response: a.response, note: a.note || '', key: keyOf(it) });
  }
  return { agree, disagree, missing };
}

export function keyOf(it) {
  if (it.options && !['match', 'order'].includes(it.kind)) return it.options.filter((o) => o.correct).map((o) => o.id).join(',');
  if (it.kind === 'order') return it.answer?.sequence?.join('→');
  if (it.kind === 'match') return JSON.stringify(it.answer?.rows);
  if (it.kind === 'trace') return JSON.stringify(it.answer?.cells);
  if (it.kind === 'complexity') return `${it.answer?.time} / ${it.answer?.space}`;
  if (it.kind === 'passage') return it.parts.map(keyOf).join(' · ');
  return JSON.stringify(it.answer?.value);
}

export function renumberBlocks(topic) {
  let n = 0;
  const parts = (topic.parts || []).map((p) => ({ ...p, beats: p.beats.map((b) => ({ ...b, blocks: b.blocks.map((x) => ({ id: `blk-${topic.id}-${String(++n).padStart(2, '0')}`, block: x.block || x })) })) }));
  return { ...topic, parts };
}

export const LESSON_FIELDS = ['parts', 'recap', 'glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads', 'visual_fit', ...V2_FIELDS, ...FLOW_FIELDS.filter((k) => !V2_FIELDS.includes(k) && k !== 'recap'), ...SCREEN_FIELDS];
// What an author may return for each shape. A flow lesson never keeps example, how or check (nor parts: derived).
const SHAPE_FIELDS = {
  flow: new Set(['recap', 'glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads', 'visual_fit', ...FLOW_FIELDS]),
  screens: new Set(['recap', 'glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads', 'visual_fit', 'deeper', ...SCREEN_FIELDS]),
  v2: new Set(['recap', 'glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads', 'visual_fit', ...V2_FIELDS]),
  legacy: new Set(['parts', 'recap', 'glossary', 'misconceptions', 'anticipated_doubts', 'depth_threads', 'visual_fit']),
};

export function mergeLesson(stub, out, { job, exitTicket = [], provenance = null }) {
  const keep = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
  const shape = isScreens(out) ? 'screens' : isFlow(out) ? 'flow' : isV2(out) ? 'v2' : 'legacy';
  const v2 = shape === 'v2';
  const t = {
    ...Object.fromEntries(Object.entries(out).filter(([k]) => SHAPE_FIELDS[shape].has(k))),
    ...Object.fromEntries(keep.filter((k) => stub[k] !== undefined).map((k) => [k, stub[k]])),
    mode: stub.mode_hint, exit_ticket: exitTicket, status: 'drafted', provenance: provenance || { origin: 'generated', job },
  };
  t.depth_threads = (t.depth_threads || []).map((d, i) => ({ ...d, id: d.id || `dt-${stub.id}-${i + 1}`, status: d.status || 'stub' }));
  if (shape === 'screens') return { ...t, parts: screenParts(t), anticipated_doubts: (t.anticipated_doubts || []).map((d) => ({ ...d, beat: V2_BEAT })) };
  if (shape === 'flow') return { ...t, parts: flowParts(t), anticipated_doubts: (t.anticipated_doubts || []).map((d) => ({ ...d, beat: V2_BEAT })) };
  if (v2) return { ...t, parts: v2Parts(t), anticipated_doubts: (t.anticipated_doubts || []).map((d) => ({ ...d, beat: v2Parts(t)[0].beats[0].id })) };
  return renumberBlocks(t);
}

export function refIssues(topic, items = [], sealed = {}, heldOut = {}, { courseKcs = [], courseMcs = [] } = {}) {
  const out = [];
  const kcs = new Set(topic.kcs.map((k) => k.id));
  const anyKc = new Set([...kcs, ...courseKcs]);
  const mcs = new Set([...(topic.misconceptions || []).map((m) => m.id), ...courseMcs]);
  const beats = new Set((topic.parts || []).flatMap((p) => p.beats.map((b) => b.id)));
  const all = [...items, ...Object.values(sealed).flat()];
  const ids = new Set(items.map((x) => x.id));
  for (const id of topic.exit_ticket || []) if (!ids.has(id) || items.find((x) => x.id === id)?.use !== 'exit') out.push(`exit_ticket ${id} is not an exit item in items.json`);
  for (const b of (topic.parts || []).flatMap((p) => p.beats)) for (const k of b.kcs) if (!kcs.has(k)) out.push(`beat ${b.id} tags unknown KC ${k}`);
  for (const d of topic.anticipated_doubts || []) if (!beats.has(d.beat)) out.push(`doubt ${d.id} points at unknown beat ${d.beat}`);
  // A flow lesson's pick options may name the misconception a wrong choice reveals: it must exist in the lesson or the course.
  const turns = [topic.hook?.guess, ...(Array.isArray(topic.flow) ? topic.flow.map((s) => s?.turn) : []), ...(topic.recall || []),
    ...(Array.isArray(topic.screens) ? topic.screens.flatMap((s) => [s?.turn, s?.then?.turn, s?.skip?.turn]) : [])].filter((b) => b?.type === 'turn' && b.form === 'pick');
  for (const b of turns) for (const o of b.spec?.options || []) if (o.misconception && !mcs.has(o.misconception)) out.push(`turn ${b.id}: option ${o.id} names unknown misconception ${o.misconception}`);
  const walk = (x) => {
    if (x.topic !== topic.id) out.push(`${x.id}: topic ${x.topic} ≠ ${topic.id}`);
    for (const k of x.kcs || []) if (!anyKc.has(k)) out.push(`${x.id}: unknown KC ${k}`);
    if ((x.kcs || []).length && !x.kcs.some((k) => kcs.has(k))) out.push(`${x.id}: tags no KC of ${topic.id}`);
    for (const o of x.options || []) if (o.misconception && !mcs.has(o.misconception)) out.push(`${x.id}: option ${o.id} names unknown misconception ${o.misconception}`);
    if (['code', 'debug'].includes(x.kind) && !(heldOut[x.id] || []).length) out.push(`${x.id}: no held-out tests in held-out.json`);
    (x.parts || []).forEach(walk);
  };
  all.forEach(walk);
  return out;
}

const norm = (s) => new Set(String(s || '').toLowerCase().replace(/[`*_#>|()[\]{}.,;:!?'"]/g, ' ').split(/\s+/).filter((w) => w.length > 2 || /\d/.test(w)));
export function jaccard(a, b) {
  const A = norm(a), B = norm(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}

export function itemText(x) {
  return [x.prompt_md, x.context_md, x.code, ...(x.options || []).map((o) => o.md), ...(x.parts || []).map(itemText)].filter(Boolean).join(' ');
}

export function dedupe(fresh, existing = [], { threshold = 0.85, famous = [] } = {}) {
  const issues = [];
  const pool = [...existing];
  for (const x of fresh) {
    const tx = itemText(x);
    const hit = pool.find((y) => jaccard(tx, itemText(y)) >= threshold);
    if (hit) issues.push(`${x.id}: near-duplicate of ${hit.id} (G5)`);
    if (['test', 'transfer', 'lab-check'].includes(x.use)) {
      const name = famous.find((f) => f.length > 6 && tx.toLowerCase().includes(f.toLowerCase()));
      if (name) issues.push(`${x.id}: names the famous problem "${name}"; famous problems stay out of proof pools (G5)`);
    }
    pool.push(x);
  }
  return issues;
}

function questionText(q, answers) {
  return `${q.prompt_md}${(q.options || []).length ? `\n${q.options.map((o) => `- ${o.id}) ${o.md}${answers ? ` ${o.correct ? '(correct)' : ''} ${o.why_md || ''}` : ''}`).join('\n')}` : ''}`;
}

const toolWords = (v) => { const w = v.widget === 'rows' ? rowsWords(v.params) : v.widget === 'lanes' ? lanesWords(v.params) : v.widget === 'shard-boxes' ? shardWords(v.params) : v.widget === 'quorum-boxes' ? quorumWords(v.params) : v.widget === 'queue-sim' ? queueWords(v.params) : v.widget === 'near-cells' ? nearWords(v.params) : v.widget === 'hash-ring' ? ringWords(v.params) : ''; return w ? ` ${w}` : ''; };
const visualText = (v) => (v.type === 'diagram' ? diagramSummary(v) : v.type === 'compare' ? `**${v.title}** | ${(v.columns || []).join(' | ')}\n${(v.rows || []).map((r) => r.join(' | ')).join('\n')}` : `[visual: ${v.widget}] ${mdText(v.goal_md)} (${v.alt})${toolWords(v)}`);
function v2Text(t, { answers }) {
  const v = t.how?.visual;
  return [`# ${t.title}`, `\n## Answer\n${mdText(t.answer)}`, t.example && `\n## Example\n${mdText(t.example)}`,
    t.how && `\n## How it works\n${mdText(t.how.md)}${v ? `\n${visualText(v)}` : ''}`,
    t.check && `\n## Quick check\n[check] ${questionText(t.check, answers)}`,
    ...(t.deeper || []).map((d) => `\n## Go deeper (collapsed): ${d.title}\n${mdText(d.md)}${d.visual ? `\n${visualText(d.visual)}` : ''}`),
    t.recap && `\n**Recap** ${[t.recap.formula, t.recap.template, t.recap.pitfall].filter(Boolean).join(' · ')}`].filter(Boolean).join('\n');
}

// A turn's right answer in words, for the critic (never the novice).
function turnKey(b) {
  const s = b.spec || {};
  const a = answerOfTurn(b);
  switch (b.form) {
    case 'pick': return [].concat(a).join(', ');
    case 'number': return `${a}${s.unit ? ` ${s.unit}` : ''}${Number.isFinite(s.tolerance) ? ` (± ${s.tolerance})` : ''}`;
    case 'order': return a.map((id) => mdText(s.items.find((x) => x.id === id)?.md)).join(' → ');
    case 'sort': return (s.items || []).map((x) => `${mdText(x.md)} → ${(s.buckets || []).find((k) => k.id === x.bucket)?.label ?? x.bucket}`).join('; ');
    case 'fill': return Object.entries(a).map(([k, v]) => `{{${k}}} = ${v}`).join(', ');
    case 'output': return JSON.stringify(a);
    default: return '';
  }
}
const turnBlock = (b, answers, { guess = false } = {}) => `${turnText(b).replace(/^Your turn: /, guess ? 'Guess first: ' : 'Your turn: ')}${answers ? `\nAnswer: ${turnKey(b)}` : ''}`;
function stepBlockText(b) {
  if (!b) return null;
  if (b.type === 'worked_example') return `**Worked example: ${b.title || ''}** ${mdText(b.problem_md)}\n${(b.steps || []).map((x, i) => `${i + 1}. ${typeof x === 'string' ? x : mdText(x.md)}${x?.why_md ? ` (why: ${mdText(x.why_md)})` : ''}`).join('\n')}\nAnswer: ${mdText(b.answer_md)}`;
  if (b.type === 'code') return `\`\`\`${b.lang || ''}\n${b.code}\n\`\`\`${b.caption_md ? `\n${mdText(b.caption_md)}` : ''}`;
  if (b.type === 'callout') return `**${b.title || b.kind || 'Note'}** ${mdText(b.md)}`;
  if (b.type === 'code_cell') return cellText(b);
  if (b.type === 'paper') return paperText(b);
  return visualText(b);
}
// A screen's block for the critic: as a flow step's, plus systems variants, carried answers and a picture's pauses.
function screenBlockText(b) {
  if (b?.type === 'prose') return mdText(b.md);
  if (b?.type === 'systems') return systemsText(b);
  if (b?.type === 'carried') return carriedBlockText(b);
  if (b?.type === 'steps') return stepsText(b);
  if (b?.type === 'round' || b?.type === 'round-review') return roundText(b);
  const pauses = b?.type === 'diagram' ? (b.pauses || []).filter((p) => p?.turn).map((p) => `(The picture stops before its step ${p.before}.) ${turnBlock(p.turn, false, { guess: p.guess === true })}`) : [];
  return [stepBlockText(b), ...pauses].filter(Boolean).join('\n');
}

// A flow lesson in reading order: hook, the guess as a question, the answer, each step under its title (turns as
// questions with their explanation; the critic also sees each turn's answer), the points to remember, Go deeper.
function flowText(t, { answers }) {
  const r = t.recap || {};
  return [`# ${t.title}`, `\n## Hook\n${mdText(t.hook?.md)}`, t.hook?.guess && turnBlock(t.hook.guess, answers, { guess: true }),
    `\n## Answer\n${mdText(t.answer)}`,
    ...(t.flow || []).map((s, i) => [`\n## Step ${i + 1} (${s.kind}): ${s.title}`, s.md ? mdText(s.md) : null, stepBlockText(s.block),
      ...(s.block?.type === 'diagram' ? (s.block.pauses || []).filter((p) => p?.turn).map((p) => `(The picture stops before its step ${p.before}.) ${turnBlock(p.turn, answers, { guess: p.guess === true })}`) : []),
      s.turn ? turnBlock(s.turn, answers) : null].filter(Boolean).join('\n')),
    `\n## To remember\n${[r.ask && `Ask yourself: ${mdText(r.ask)}`, ...(r.points || []).map((p) => `- ${mdText(p)}`), r.pitfall && `Pitfall: ${mdText(r.pitfall)}`, r.formula && `Formula: ${mdText(r.formula)}`].filter(Boolean).join('\n')}`,
    ...(t.deeper || []).map((d) => `\n## Go deeper (collapsed): ${d.title}\n${mdText(d.md)}${d.visual ? `\n${visualText(d.visual)}` : ''}`)].filter(Boolean).join('\n');
}

export function lessonText(topic, { answers = false } = {}) {
  if (isScreens(topic)) return screensText(topic, { answers, block: screenBlockText, turn: (b, a, o) => turnBlock(b, a, o) });
  if (isFlow(topic)) return flowText(topic, { answers });
  if (isV2(topic)) return v2Text(topic, { answers });
  const lines = [`# ${topic.title}`];
  for (const p of topic.parts || []) {
    lines.push(`\n## ${p.title}`);
    for (const b of p.beats) {
      lines.push(`\n### ${b.title}`);
      for (const { block: x } of b.blocks) {
        switch (x.type) {
          case 'prose': case 'callout': case 'rewind': lines.push(`${x.title ? `**${x.title}** ` : ''}${x.md}`); break;
          case 'predict': case 'check': lines.push(`[${x.type}] ${questionText(x.question, answers)}`); break;
          case 'worked_example': lines.push(`**Worked example: ${x.title}** ${x.problem_md}\n${(x.steps || []).map((s, i) => `${i + 1}. ${typeof s === 'string' ? s : s.md || s.text || JSON.stringify(s)}`).join('\n')}\nAnswer: ${x.answer_md}`); break;
          case 'math': lines.push(`$${x.tex}$ ${x.explain_md}`); break;
          case 'code': lines.push(`\`\`\`${x.lang}\n${x.code}\n\`\`\``); break;
          case 'visual': lines.push(`[visual: ${x.widget}] ${x.goal_md} (${x.alt})${toolWords(x)}`); break;
          case 'diagram': lines.push(diagramSummary(x)); break;
          case 'paper': lines.push(paperText(x)); break;
          case 'compare': lines.push(`**${x.title}** | ${(x.columns || []).join(' | ')}\n${(x.rows || []).map((r) => (Array.isArray(r) ? r.join(' | ') : JSON.stringify(r))).join('\n')}`); break;
          default: break;
        }
      }
    }
  }
  if (topic.recap) lines.push(`\n**Recap** ${[topic.recap.formula, topic.recap.template, topic.recap.pitfall].filter(Boolean).join(' · ')}`);
  return lines.join('\n');
}
