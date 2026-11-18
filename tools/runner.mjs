import { spawnSync } from 'node:child_process';
import { loadJob, saveState, readInputs, writeOut } from './desk.mjs';
import { skillText, callClaude, callCodex, CLAUDE_FLAGS, CODEX_FLAGS } from './agent.mjs';
import { KINDS } from '../app/core/jobs.js';

const obj = { type: 'object' };
const arr = (items = obj) => ({ type: 'array', items });
const str = { type: 'string' };
const req = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const itemsOut = req({ items: arr(), held_out: obj }, ['items']);
const answer = req({ item: str, response: {}, confidence: { type: 'string', enum: ['sure', 'think', 'guess'] }, note: str }, ['item', 'response', 'note']);
const finding = { type: 'object', properties: { id: str, severity: { type: 'string', enum: ['blocking', 'warn'] }, rule: str, target: str, claim: str, evidence_source: str, evidence_quote: str, fix: str }, required: ['id', 'severity', 'rule', 'target', 'claim', 'evidence_source', 'evidence_quote', 'fix'], additionalProperties: false };

export const OUTPUT = {
  probe: req({ pools: arr(req({ topic: str, items: arr() })) }),
  outline: req({ outcome: str, bench: req({ id: str, title: str, description: str }), case_study: { type: 'boolean' }, concept_map: str, capstone: req({ prompt_md: str, uses: arr(str) }), confusables: arr(arr(str)) }),
  kcfix: req({ kcs: arr(req({ id: str, statement: str, why: str })) }),
  lesson: req({ topic: obj }),
  stock: req({ items: arr(), exit_ticket: arr(str), held_out: obj }, ['items', 'exit_ticket']),
  forms: req({ A: arr(), B: arr(), held_out: obj }, ['A', 'B']),
  transfer: itemsOut, forge: itemsOut, restock: itemsOut, patch: itemsOut,
  lab: req({ exercises: arr() }),
  sections: req({ interview: arr(), cases: arr() }),
  solve: req({ answers: arr(answer) }),
  novice: req({ restated: str, answer_clear: { type: 'boolean' }, assumed: arr(req({ term: str, where: str, why: str, severity: { type: 'string', enum: ['blocking', 'minor'] } })), answers: arr(answer), unclear_steps: arr(str) }),
  review: { type: 'object', properties: { items: { type: 'array', items: finding } }, required: ['items'], additionalProperties: false },
};

export function promptOf(job) {
  const data = readInputs(job.spec);
  const k = KINDS[job.spec.kind];
  return [
    `Mode: ${k.mode}`,
    `Job: ${job.spec.id} (${job.spec.kind}${job.spec.topic ? `, topic ${job.spec.topic}` : ''}${job.spec.unit ? `, unit ${job.spec.unit}` : ''}), attempt ${job.state.attempt + 1}`,
    '', 'Inputs:', '```json', JSON.stringify(data.inputs, null, 1), '```', '',
    job.state.attempt > 0 && job.state.note ? `Your previous attempt was rejected by the Referee's gates. Fix every point and return the complete output again:\n${job.state.note}\n` : '',
    `Return only the JSON object for mode \`${k.mode}\`, matching the job schema.`,
  ].join('\n');
}

export const vendorFor = (kind, critic = 'codex') => (KINDS[kind].vendor === 'other' ? critic : 'claude');

const QUOTA = /usage limit|rate.?limit|hit your limit|limit reached|quota|too many requests|\b429\b|overloaded|credit balance/i;
const AUTH = /not logged in|please run \/login|invalid api key|authentication|unauthori[sz]ed|oauth|login required|\b401\b|\b403\b/i;
const POLICY = /not permitted|disabled by (your )?(organization|admin)|policy|headless.*(disabled|not allowed)/i;
const INTERACTIVE = /trust this folder|press enter|interactive|tty/i;

export function classify(error = '') {
  if (QUOTA.test(error)) {
    const epoch = /\|(\d{10})\b/.exec(error)?.[1];
    const at = /resets? (?:at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(error);
    let until = epoch ? +epoch * 1000 : null;
    if (!until && at) {
      const d = new Date(); let h = +at[1] % 12; if ((at[3] || '').toLowerCase() === 'pm') h += 12; if (!at[3] && +at[1] === 12) h = 12;
      d.setHours(h, +(at[2] || 0), 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); until = d.getTime();
    }
    return { kind: 'quota', until: until || Date.now() + 30 * 60e3 };
  }
  if (AUTH.test(error)) return { kind: 'auth' };
  if (POLICY.test(error)) return { kind: 'policy' };
  if (INTERACTIVE.test(error)) return { kind: 'interactive' };
  return { kind: 'error' };
}

export function helpFlags(cli, { bin = cli } = {}) {
  const args = cli === 'codex' ? ['exec', '--help'] : ['--help'];
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 30e3 });
  if (r.error) return { ok: false, missing: [], text: '', error: `${bin}: ${r.error.code === 'ENOENT' ? 'not installed' : r.error.message}` };
  const text = `${r.stdout}\n${r.stderr}`;
  const version = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 30e3 }).stdout?.trim() || 'unknown';
  const wanted = (cli === 'codex' ? [...CODEX_FLAGS.filter((f) => f.startsWith('-')), '-c', '--output-schema', '-o'] : [...CLAUDE_FLAGS.filter((f) => f.startsWith('-')), '--json-schema', '--system-prompt', '--model', '--effort']);
  const missing = [...new Set(wanted)].filter((f) => !new RegExp(`(^|[\\s,])${f.replace(/[-]/g, '\\-')}([\\s,=<]|$)`, 'm').test(text));
  return { ok: !missing.length, missing, version, checked: [...new Set(wanted)] };
}

export const DEFAULT_EFFORTS = { claude: 'high', codex: 'high' };

export async function runJob(id, { critic = 'codex', model, models = {}, efforts = DEFAULT_EFFORTS, callers = { claude: callClaude, codex: callCodex }, timeoutMs } = {}) {
  let job = loadJob(id);
  const vendor = vendorFor(job.spec.kind, critic);
  const call = callers[vendor];
  const effort = efforts[vendor] || DEFAULT_EFFORTS[vendor];
  const r = await call({ system: skillText(job.spec.role), prompt: promptOf(job), schema: OUTPUT[job.spec.kind], model: models[vendor] || model, effort, timeoutMs });
  job = loadJob(id);
  const usage = { attempt: job.state.attempt, vendor, effort, model: r.model || null, ms: r.ms || 0, ...(r.usage || { input: 0, cache_read: 0, cache_write: 0, output: 0 }), ok: !!r.ok };
  job.state.usage = [...(job.state.usage || []), usage];
  saveState(job);
  if (!r.ok) return { ok: false, error: r.error, failure: classify(r.error), usage };
  writeOut(id, r.output);
  return { ok: true, usage };
}
