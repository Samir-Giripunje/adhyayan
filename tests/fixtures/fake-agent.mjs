import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, rmSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = process.env.FAKE_SRC;
const STATE = process.env.FAKE_STATE;
const read = (...p) => JSON.parse(readFileSync(join(SRC, ...p), 'utf8'));
const has = (...p) => existsSync(join(SRC, ...p));
const topicFile = (t, f) => (has('atlas', 'topics', t, f) ? read('atlas', 'topics', t, f) : null);

export const HELP = {
  claude: ['-p, --print', '--safe-mode', '--tools <tools...>', '--no-session-persistence', '--output-format <format>', '--json-schema <schema>', '--system-prompt <prompt>', '--model <model>', '--effort <level>'],
  codex: ['-c, --config <key=value>', '-s, --sandbox <SANDBOX_MODE>', '--ephemeral', '--skip-git-repo-check', '--json', '--output-schema <FILE>', '-o, --output-last-message <FILE>'],
};

export function keyResponse(it, shown = it) {
  switch (it.kind) {
    case 'single': case 'pattern_id': case 'case': case 'assert_reason': return it.options.find((o) => o.correct).id;
    case 'multi': return it.options.filter((o) => o.correct).map((o) => o.id);
    case 'order': return it.answer.sequence;
    case 'match': return it.answer.rows;
    case 'trace': return it.answer.cells;
    case 'complexity': return it.answer;
    case 'passage': return Object.fromEntries(it.parts.map((p, i) => [shown.parts?.[i]?.id || p.id, keyResponse(p)]));
    default: return it.answer?.value;
  }
}

function allItems() {
  const out = [];
  for (const t of readdirSync(join(SRC, 'atlas', 'topics'))) {
    for (const f of ['items.json', 'placement.json', 'sealed/A.json', 'sealed/B.json', 'sealed/transfer.json']) { const x = topicFile(t, f); if (Array.isArray(x)) out.push(...x); }
  }
  return out;
}
const sig = (x) => `${x.prompt_md}|${(x.options || []).map((o) => o.md).join('|')}|${x.code || ''}|${x.context_md || ''}`;
const optSig = (x) => `${(x.options || []).map((o) => o.md).join('|')}|${x.code || ''}|${x.context_md || ''}|${x.prompt_md.split('\n\n_Forge variant')[0]}`;
const byPrompt = () => { const all = allItems(); const a = Object.fromEntries(all.map((x) => [sig(x), x])); const b = Object.fromEntries(all.map((x) => [optSig(x), x])); return new Proxy(a, { get: (t, k) => t[k] }); };
const lookup = (keys, x) => keys[sig(x)] || Object.values(keys).find((y) => optSig(y) === optSig(x));

function bump(name) {
  if (!STATE) return 0;
  mkdirSync(STATE, { recursive: true });
  const p = join(STATE, `${name}.n`);
  const n = (existsSync(p) ? +readFileSync(p, 'utf8') : 0) + 1;
  writeFileSync(p, String(n));
  return n;
}

function fakeV2(stub, t) {
  const term = stub.introduces[0] || stub.title;
  const kc = stub.kcs[0].id;
  return {
    answer: `${term[0].toUpperCase()}${term.slice(1)} is the idea this lesson explains in one plain sentence.`,
    example: 'One small, real example with real numbers.',
    how: { md: 'Step one leads to step two.' },
    visual_fit: { kind: 'none', why: 'One short chain of two steps; the sentence says it all.' },
    check: { id: 'q-fake-check', kind: 'mcq', difficulty: 1, kcs: [kc], prompt_md: 'Which statement is right?', options: [{ id: 'a', md: 'This one', correct: true, why_md: 'Right.' }, { id: 'b', md: 'That one', correct: false, why_md: 'Not this.' }] },
    deeper: [{ title: 'An edge case', md: 'The caveat lives here.' }],
  };
}

// A flow lesson (hook, answer, flow of steps, recap) that passes every G1 row at any size.
function fakeFlow(stub, { revision = 0 } = {}) {
  const term = stub.introduces[0] || stub.title;
  const pick = (id, prompt) => ({ type: 'turn', id, form: 'pick', prompt_md: prompt, spec: { options: [
    { id: 'a', md: 'This one', correct: true, why_md: 'Right: it follows from the case.' },
    { id: 'b', md: 'That one', why_md: 'That would mean the case went the other way.' }] }, explain_md: 'The case decides it.' });
  return {
    hook: { md: 'A shop serves 1,200 requests a second from 3 servers. One server goes quiet. What happens next?', guess: pick('tn-guess', 'What do you expect?') },
    answer: `${term[0].toUpperCase()}${term.slice(1)} is the idea this lesson explains in one plain sentence.`,
    flow: [
      { id: 's-one-real-case', kind: 'example', title: 'One real case shows it', md: 'One small, real example with real numbers: 2 requests, 1 answer.' },
      { id: 's-apply-it-once', kind: 'try', title: 'You apply it once', turn: pick('tn-apply', 'Which one follows?') },
      { id: 's-rule-behind-case', kind: 'explain', title: 'The rule behind the case', md: 'Step one leads to step two.' },
      { id: 's-work-one-case', kind: 'worked', title: 'Work one case through', block: { type: 'worked_example', title: 'One more case', problem_md: 'Two requests arrive.', steps: [{ md: 'The first is served.' }, { md: 'The second is served too.' }], answer_md: 'Both are served.' } },
    ],
    recap: { ask: `What does ${term} do, in one sentence?`, points: ['The first thing to remember.', 'The second thing to remember.'], pitfall: `Mixing it up with its neighbour${revision ? ` (revision ${revision})` : ''}.` },
    visual_fit: { kind: 'none', why: 'One short chain of two steps; the sentence says it all.' },
    deeper: [{ title: 'An edge case', md: 'The caveat lives here.' }],
  };
}

export function record(cli, args, prompt) {
  if (!STATE) return;
  mkdirSync(STATE, { recursive: true });
  const effort = cli === 'claude' ? args[args.indexOf('--effort') + 1] : /model_reasoning_effort="([^"]+)"/.exec(args.join(' '))?.[1];
  appendFileSync(join(STATE, 'calls.jsonl'), `${JSON.stringify({ cli, mode: /Probe: return/.test(prompt) ? 'cli-probe' : /^Mode: (\S+)/m.exec(prompt)?.[1] || null, effort: args.includes('--effort') || cli === 'codex' ? effort || null : null })}\n`);
}

export const calls = () => (STATE && existsSync(join(STATE, 'calls.jsonl')) ? readFileSync(join(STATE, 'calls.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

export function respond(prompt) {
  if (/Probe: return/.test(prompt)) return { ok: true };
  const mode = /^Mode: (\S+)/m.exec(prompt)?.[1];
  if (process.env.FAKE_ARCHITECT) {
    const script = JSON.parse(readFileSync(process.env.FAKE_ARCHITECT, 'utf8'));
    const out = script[mode];
    if (Array.isArray(out)) return out[Math.min(out.length, bump(`architect-${mode}`)) - 1];
    if (out?.bySource) return out.bySource[JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)[1]).source.name];
    if (out?.byStage) {
      const stage = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)[1]).stage.id;
      const list = [].concat(out.byStage[stage]);
      return list[Math.min(list.length, bump(`architect-${mode}-${stage}`)) - 1];
    }
    if (out) return out;
  }
  const topic = /topic ([a-z0-9-]+)\)/.exec(prompt)?.[1];
  const unit = /unit ([a-z0-9-]+)\)/.exec(prompt)?.[1];
  const inputs = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)[1]);
  const t = topic && topicFile(topic, 'topic.json');
  switch (mode) {
    case 'lesson': if (STATE && existsSync(join(STATE, 'fail-lesson'))) throw new Error('fake: the lesson came back empty');
      if (process.env.FAKE_LEGACY_LESSON) return { topic: { parts: t.parts, glossary: t.glossary, misconceptions: t.misconceptions, recap: t.recap, anticipated_doubts: t.anticipated_doubts, depth_threads: t.depth_threads } };
      if (process.env.FAKE_V2_LESSON) return { topic: { ...fakeV2(inputs.stub, t), glossary: inputs.stub.introduces.map((term) => ({ term, md: `What ${term} means, in one plain sentence.` })), misconceptions: t.misconceptions, recap: t.recap, anticipated_doubts: t.anticipated_doubts.slice(0, 2), depth_threads: t.depth_threads } };
      return { topic: { ...fakeFlow(inputs.stub, { revision: inputs.revise ? bump('revise') : 0 }), glossary: inputs.stub.introduces.map((term) => ({ term, md: `What ${term} means, in one plain sentence.` })), misconceptions: t.misconceptions, anticipated_doubts: t.anticipated_doubts.slice(0, 2), depth_threads: t.depth_threads } };
    case 'stock': {
      const items = topicFile(topic, 'items.json');
      return { items: items.filter((x) => ['set', 'exit'].includes(x.use)), exit_ticket: t.exit_ticket, held_out: topicFile(topic, 'held-out.json') || {} };
    }
    case 'forms': return { A: topicFile(topic, 'sealed/A.json'), B: topicFile(topic, 'sealed/B.json'), held_out: topicFile(topic, 'held-out.json') || {} };
    case 'transfer': return { items: topicFile(topic, 'sealed/transfer.json'), held_out: topicFile(topic, 'held-out.json') || {} };
    case 'probe': return { pools: inputs.topics.map((x) => ({ topic: x.id, items: (topicFile(x.id, 'placement.json') || []).length ? topicFile(x.id, 'placement.json') : topicFile(x.id, 'items.json').filter((i) => i.use === 'set' && i.level === 2 && ['mcq', 'predict'].includes(i.class)).slice(0, 2) })) };
    case 'forge': case 'restock': {
      const n = inputs.request?.count || 3;
      return { items: (topicFile(topic, 'sealed/transfer.json') || []).filter((x) => x.class !== 'code').slice(0, n).map((x, i) => ({ ...x, id: `g${i}`, family: `${x.family}-forge`, use: 'set', level: x.level, prompt_md: `${x.prompt_md}\n\n_Forge variant ${i + 1}: picture a different shop with twelve product pages, three languages, nightly releases, mostly mobile visitors and a support team in two time zones._` })) };
    }
    case 'patch': return { items: inputs.items };
    case 'unit': {
      const u = read('courses', process.env.FAKE_COURSE || 'embeddings-semantic-search', 'units', `${unit}.json`);
      return { outcome: u.outcome, bench: u.bench, concept_map: u.concept_map, capstone: u.capstone, confusables: u.confusables };
    }
    case 'lab': return { exercises: read('courses', process.env.FAKE_COURSE || 'embeddings-semantic-search', 'units', `${unit}.lab.json`).exercises };
    case 'sections': return JSON.parse(readFileSync(new URL('./sections.json', import.meta.url), 'utf8'));
    case 'kcfix': return { kcs: inputs.fixes.map((f) => ({ id: f.kc, statement: `${inputs.topic.kcs.find((k) => k.id === f.kc).statement} (fixed)`, why: 'adopted the critic wording' })) };
    case 'solve': {
      const keys = byPrompt();
      const dispute = +(process.env.FAKE_DISPUTE || 0);
      const round = dispute ? bump('solve') : 0;
      return { answers: inputs.items.map((x, i) => {
        const orig = lookup(keys, x);
        const wrong = dispute && i < dispute && round <= +(process.env.FAKE_DISPUTE_ROUNDS || 99);
        return { item: x.id, response: wrong ? (x.options ? x.options.find((o) => o.id !== keyResponse(orig))?.id : -1) : keyResponse(orig, x), confidence: 'sure', note: wrong ? 'two options look defensible' : 'ok' };
      }) };
    }
    case 'novice': {
      const keys = byPrompt();
      return { restated: process.env.FAKE_NOVICE_UNCLEAR ? 'Something about networks?' : 'The topic in one sentence.', answer_clear: !process.env.FAKE_NOVICE_UNCLEAR, assumed: process.env.FAKE_NOVICE_GAP ? [{ term: 'quantum flux', where: 'beat 1', why: 'never defined', severity: 'blocking' }] : [], answers: inputs.exit_ticket.map((x) => ({ item: x.id, response: keyResponse(keys[sig(x)], x), confidence: 'sure', note: 'from the lesson' })), unclear_steps: [] };
    }
    case 'content': return { items: process.env.FAKE_REVIEW_BLOCK ? [{ id: 'f1', severity: 'blocking', rule: '', target: inputs.items[0].id, claim: 'the key is wrong', evidence_source: '', evidence_quote: '', fix: 'fix the key' }] : [] };
    default: throw new Error(`fake agent: unknown mode ${mode}`);
  }
}

export function usage(out) {
  const n = JSON.stringify(out).length;
  return { input_tokens: 1000, cache_read_input_tokens: 500, cache_creation_input_tokens: 0, output_tokens: Math.round(n / 4) };
}

export async function slow() {
  const ms = +(process.env.FAKE_SLOW_MS || 0);
  if (!ms || !STATE) return () => {};
  const dir = join(STATE, 'live');
  mkdirSync(dir, { recursive: true });
  const me = join(dir, String(process.pid));
  writeFileSync(me, '1');
  const live = readdirSync(dir).length;
  const pmax = join(STATE, 'max');
  const max = existsSync(pmax) ? +readFileSync(pmax, 'utf8') : 0;
  if (live > max) writeFileSync(pmax, String(live));
  await new Promise((r) => setTimeout(r, ms));
  return () => rmSync(me, { force: true });
}
