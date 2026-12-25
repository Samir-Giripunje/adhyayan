import { nearWords } from './near.js';
import { lanesWords } from './lanes.js';
import { shardWords } from './shards.js';
import { quorumWords } from './quorum.js';
import { paperText } from './paper.js';
import { rowsWords } from './rows.js';
import { queueWords } from './queue.js';
import { ringWords } from './ring.js';
import { diagramSummary, diagramIssues } from './diagram.js';
import { turnText } from './turn.js';
import { cellText } from './cell.js';
import { systemsText, carriedBlockText, stepsText } from './screens.js';
import { slug } from './util.js';
import { roundText } from './round.js';

export const PROVIDERS = {
  claude: { id: 'claude', label: 'Claude', product: 'Claude Code', hint: 'run `claude`, then `/login`', connect: 'Run `claude` in a terminal, then `/login` with your Claude subscription.' },
  codex: { id: 'codex', label: 'Codex', product: 'Codex', hint: 'run `codex login`', connect: 'Run `codex login` in a terminal and sign in with ChatGPT.' },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS);
export const EFFORT_RANK = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
export const EFFORTS = { claude: ['low', 'medium', 'high', 'xhigh', 'max'], codex: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] };
export const EFFORT_LABELS = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' };
export const DEFAULT_EFFORT = 'high';
export const validEffort = (provider, e) => (EFFORTS[provider] || []).includes(e);

export function savedEffort(settings, provider) {
  const e = settings?.tutor_efforts?.[provider];
  return validEffort(provider, e) ? e : DEFAULT_EFFORT;
}

export function clampEffort(levels, want) {
  if (!levels.length) return null;
  if (levels.includes(want)) return want;
  const rank = (x) => EFFORT_RANK.indexOf(x);
  const below = levels.filter((l) => rank(l) <= rank(want)).sort((a, b) => rank(b) - rank(a));
  return below[0] || [...levels].sort((a, b) => rank(a) - rank(b))[0];
}

export function migrateEfforts(efforts) {
  return Object.fromEntries(PROVIDER_IDS.map((p) => [p, validEffort(p, efforts?.[p]) ? efforts[p] : DEFAULT_EFFORT]));
}
export const providerOf = (settings) => (settings?.tutor === 'codex' ? 'codex' : 'claude');
export const tutorSetting = (provider) => (provider === 'codex' ? 'codex' : 'claude-code');
export const otherProvider = (provider) => (provider === 'codex' ? 'claude' : 'codex');

export const ISOLATION_KEYS = ['item', 'itemId', 'item_id', 'items', 'itemText', 'answer', 'key', 'options', 'attempt', 'paper', 'sealed'];

export function isolationViolation(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.checkOpen || obj.isolated || obj.attemptOpen) return 'a test or check attempt is open';
  const hit = ISOLATION_KEYS.find((k) => obj[k] != null && obj[k] !== '');
  return hit ? `the request carries item data (${hit})` : null;
}

const md = (x) => (Array.isArray(x) ? x.join('\n') : x == null ? '' : String(x));
const optionsText = (q) => (q?.options || []).map((o) => `(${o.id}) ${md(o.md)}`).join('\n');

export function blockText(b) {
  switch (b?.type) {
    case 'prose': return [b.title, md(b.md)].filter(Boolean).join('\n');
    case 'callout': return [b.title && `${b.title}:`, md(b.md)].filter(Boolean).join(' ');
    case 'predict':
    case 'check': return [`${b.type === 'predict' ? 'Predict' : 'Check'}: ${md(b.question?.prompt_md)}`, optionsText(b.question)].filter(Boolean).join('\n');
    case 'worked_example': return [b.step_title, `Worked example: ${b.title}`, md(b.problem_md), ...(b.steps || []).map((s, i) => `${i + 1}. ${md(s.md)}`), b.answer_md && `Answer: ${md(b.answer_md)}`].filter(Boolean).join('\n');
    case 'math': return [`$$${b.tex}$$`, md(b.explain_md)].filter(Boolean).join('\n');
    case 'code': return [`\`\`\`${b.lang || ''}\n${b.code}\n\`\`\``, md(b.caption_md)].filter(Boolean).join('\n');
    case 'visual': return `Interactive visual “${b.title || b.widget}”: ${md(b.goal_md)} ${b.alt || ''}${b.widget === 'rows' ? ` ${rowsWords(b.params)}` : b.widget === 'lanes' ? ` ${lanesWords(b.params)}` : b.widget === 'shard-boxes' ? ` ${shardWords(b.params)}` : b.widget === 'near-cells' ? ` ${nearWords(b.params)}` : b.widget === 'quorum-boxes' ? ` ${quorumWords(b.params)}` : b.widget === 'queue-sim' && queueWords(b.params) ? ` ${queueWords(b.params)}` : b.widget === 'hash-ring' && ringWords(b.params) ? ` ${ringWords(b.params)}` : ''}`.trim();
    case 'paper': return paperText(b);
    case 'compare': return [b.title, `| ${(b.columns || []).map(md).join(' | ')} |`, ...(b.rows || []).map((r) => `| ${r.map(md).join(' | ')} |`)].filter(Boolean).join('\n');
    case 'rewind': return [`Rewind: ${b.title}`, md(b.md)].join('\n');
    case 'bridge': return [`The learner's own bridge “${b.title}”:`, md(b.md), b.diagram && diagramSummary(b.diagram)].filter(Boolean).join('\n');
    case 'diagram': return diagramSummary(b);
    case 'turn': return [b.step_title, turnText(b)].filter(Boolean).join('\n');
    case 'code_cell': return cellText(b);
    case 'systems': return systemsText(b);
    case 'carried': return carriedBlockText(b);
    case 'steps': return stepsText(b);
    case 'round': case 'round-review': return roundText(b);
    case 'remember': return [b.ask && `Before the recap: ${b.ask}`, 'To remember:', ...(b.points || []).map((p) => `- ${p}`), b.pitfall && `Pitfall: ${b.pitfall}`, b.formula && `Formula: ${b.formula}`].filter(Boolean).join('\n');
    default: return '';
  }
}

export const PACKET_LIMITS = { block: 2400, beat: 10000, selection: 800, mistakes: 5 };
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function buildPacket({ course, unit, topic, part, beat, blocks = [], focus = -1, selection = '', level = null, mistakes = [], section = '' } = {}) {
  const texts = blocks.map((b, i) => ({ i, type: b.type, text: cut(blockText(b), PACKET_LIMITS.block) })).filter((x) => x.text);
  let budget = PACKET_LIMITS.beat;
  const kept = [];
  for (const x of [...texts].sort((a, b) => Math.abs(a.i - Math.max(focus, 0)) - Math.abs(b.i - Math.max(focus, 0)))) {
    if (x.text.length > budget) continue;
    budget -= x.text.length;
    kept.push(x);
  }
  kept.sort((a, b) => a.i - b.i);
  return {
    v: 1,
    goal: course?.goal || 'interview preparation',
    course: course ? { id: course.id, title: course.title } : null,
    unit: unit ? { id: unit.id, title: unit.title } : null,
    topic: topic ? { id: topic.id, title: topic.title } : null,
    part: part ? { id: part.id, title: part.title } : null,
    beat: beat ? { id: beat.id, title: beat.title } : null,
    section: section || null,
    kcs: (beat?.kcs || topic?.kcs || []).map((k) => (typeof k === 'string' ? { id: k, statement: null } : { id: k.id, statement: k.statement || null })),
    blocks: kept,
    omitted: texts.length - kept.length,
    focus: focus >= 0 ? focus : null,
    selection: cut(String(selection || '').trim(), PACKET_LIMITS.selection),
    level,
    mistakes: mistakes.slice(0, PACKET_LIMITS.mistakes).map((m) => ({ statement: m.statement, count: m.count, confident: m.confident || 0, ...(m.mc ? { mc: m.mc } : {}) })),
  };
}

export function recentMistakes(mistakes, topicId, statementOf) {
  return Object.values(mistakes || {})
    .filter((m) => m.topic === topicId && m.status !== 'resolved')
    .sort((a, b) => b.last - a.last)
    .slice(0, PACKET_LIMITS.mistakes)
    .map((m) => ({ mc: m.mc, statement: statementOf(m) || m.items?.[m.items.length - 1]?.detail || m.key, count: m.count, confident: m.confident }));
}

export function modelsOf(health, provider) {
  return health?.providers?.[provider]?.models || [];
}

export function modelLabel(health, provider, modelId) {
  const h = health?.providers?.[provider];
  const id = modelId || h?.defaultModel;
  const m = (h?.models || []).find((x) => x.id === id || x.resolved === id);
  return m?.label || id || null;
}

export function effortsOf(health, provider, modelId) {
  const h = health?.providers?.[provider];
  const id = modelId || h?.defaultModel;
  const listed = (h?.models || []).find((x) => x.id === id)?.efforts || [];
  return EFFORT_RANK.filter((e) => listed.includes(e) && validEffort(provider, e));
}

export function effortFor(health, provider, modelId, settings) {
  const want = savedEffort(settings, provider);
  const h = health?.providers?.[provider];
  const id = modelId || h?.defaultModel;
  const known = (h?.models || []).some((x) => x.id === id);
  return known ? clampEffort(effortsOf(health, provider, modelId), want) : want;
}

export function quotaUntil(health, provider, t) {
  const q = health?.providers?.[provider]?.quota;
  return q?.resetsAt && q.resetsAt > t ? q.resetsAt : null;
}

export function usable(health, provider, t) {
  return !!health?.providers?.[provider]?.connected && !quotaUntil(health, provider, t);
}

export function tutorStatus({ bridge, health, settings, t = 0 }) {
  const provider = providerOf(settings);
  const P = PROVIDERS[provider];
  const model = settings?.tutor_models?.[provider] || null;
  const effort = effortFor(health, provider, model, settings);
  const label = modelLabel(health, provider, model);
  const other = otherProvider(provider);
  const switchTo = usable(health, other, t) ? other : null;
  const base = { provider, product: P.product, model, effort, modelLabel: label, live: false, switchTo, resetsAt: null };
  const named = `Tutor: ${P.label}${label ? ` · ${label}` : ''}`;
  if (!bridge || !health) return { ...base, switchTo: null, state: 'offline', chip: `${named} · not running`, reason: 'The tutor isn’t running, so you get example answers from the lesson’s own notes. Start the Adhyayan app on your computer for live answers from your own subscription.' };
  const h = health.providers?.[provider];
  if (h && h.installed === false) return { ...base, state: 'not-connected', chip: `${P.label} not installed`, reason: `${P.product} isn’t installed on this computer (or Adhyayan can’t find it), so you get example answers from the lesson’s notes. Settings → AI tutor says how to install it.` };
  if (!h?.connected) return { ...base, state: 'not-connected', chip: `${P.label} not connected — ${P.hint}`, reason: `${P.label} isn’t connected${h?.reason && h.reason !== 'not logged in' ? ` (${h.reason})` : ''}, so you get example answers from the lesson’s notes. ${P.connect}` };
  const until = quotaUntil(health, provider, t);
  if (until) return { ...base, state: 'quota', resetsAt: until, chip: `${named} · limit reached`, reason: `You’ve reached your ${P.label} usage limit, so you get example answers from the lesson’s notes until it resets.` };
  return { ...base, switchTo: null, state: 'live', live: true, chip: `${named} · live`, reason: null };
}

export const DISAGREE = /disagreement with the lesson/i;
export const disagrees = (text) => DISAGREE.test(String(text || ''));

export const BRIDGE_KINDS = ['rewind', 'analogy', 'worked-example', 'contrast', 'zoom-in'];

export function patchSchema(kcIds) {
  const s = { type: 'string' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['kind', 'title', 'md', 'check'],
    properties: {
      kind: { type: 'string', enum: BRIDGE_KINDS },
      title: s,
      md: { type: 'array', items: s },
      check: {
        type: 'object',
        additionalProperties: false,
        required: ['prompt_md', 'options', 'kcs', 'difficulty'],
        properties: {
          prompt_md: s,
          options: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'md', 'correct', 'why_md'], properties: { id: { type: 'string', enum: ['a', 'b', 'c', 'd'] }, md: s, correct: { type: 'boolean' }, why_md: s } } },
          kcs: { type: 'array', items: { type: 'string', enum: kcIds } },
          difficulty: { type: 'integer', enum: [1, 2, 3] },
        },
      },
    },
  };
}

export function bridgeProblems(out, kcIds = []) {
  if (!out || typeof out !== 'object') return ['no JSON object came back'];
  const p = [];
  if (!BRIDGE_KINDS.includes(out.kind)) p.push(`kind “${out.kind}” is not one of ${BRIDGE_KINDS.join(', ')}`);
  if (!String(out.title || '').trim()) p.push('the title is empty');
  if (!Array.isArray(out.md) || !out.md.some((x) => String(x).trim())) p.push('the explanation is empty');
  const q = out.check;
  if (!q || !String(q.prompt_md || '').trim()) p.push('the check question is missing');
  else {
    const opts = q.options || [];
    if (opts.length < 2 || opts.length > 4) p.push(`the check has ${opts.length} options (2–4 needed)`);
    if (opts.filter((o) => o.correct).length !== 1) p.push('the check needs exactly one correct option');
    if (new Set(opts.map((o) => o.id)).size !== opts.length) p.push('option ids repeat');
    if (!(q.kcs || []).length) p.push('the check names no knowledge component');
    const bad = (q.kcs || []).filter((k) => !kcIds.includes(k));
    if (bad.length) p.push(`unknown knowledge components: ${bad.join(', ')}`);
  }
  // an optional diagram rides on the bridge under the same gate a lesson's diagram passes (term checks aside: the
  // tutor answers one learner, at their place in the course)
  if (out.diagram != null) p.push(...diagramIssues(out.diagram).map((m) => `the diagram: ${m}`));
  return p;
}

export function assembleBridge({ out, anchor, doubt, n, agent, created }) {
  const id = `br-${n}-${slug(out.title).slice(0, 28).replace(/-$/, '')}`;
  const q = out.check;
  return {
    type: 'bridge',
    id,
    kind: out.kind,
    title: out.title.trim(),
    md: out.md.map((x) => String(x)).filter((x) => x.trim()),
    anchor,
    from_doubt: doubt,
    verify: {
      id: `q-${id}`,
      kind: 'mcq',
      difficulty: q.difficulty,
      kcs: [...new Set(q.kcs)],
      prompt_md: q.prompt_md,
      options: q.options.map((o) => ({ id: o.id, md: o.md, ...(o.correct ? { correct: true } : {}), why_md: o.why_md })),
    },
    ...(out.diagram ? { diagram: out.diagram } : {}),
    provenance: { agent, mocked: false, created },
  };
}

export function sumUsage(a, b) {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (typeof v === 'number') out[k] = (out[k] || 0) + v;
  return out;
}

export function splitDiagrams(src) {
  const out = [];
  const re = /```mermaid[^\n]*\n([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ kind: 'md', text: src.slice(last, m.index) });
    out.push({ kind: 'mermaid', text: m[1].trim() });
    last = re.lastIndex;
  }
  if (last < src.length) out.push({ kind: 'md', text: src.slice(last) });
  return out.filter((x) => x.text.trim());
}
