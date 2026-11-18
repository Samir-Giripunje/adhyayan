import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { code, loadSchemas } from './node.mjs';

export const CLAUDE_FLAGS = ['-p', '--safe-mode', '--tools', '', '--no-session-persistence', '--output-format', 'json'];
export const CODEX_FLAGS = ['exec', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check', '--json'];

export function skillText(name) {
  return readFileSync(code('desk', '.agents', 'skills', name, 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\n/, '').trim();
}

export function bundle(schema, schemas = loadSchemas()) {
  const resolve = (ref, base) => {
    const [file, frag] = ref.split('#');
    const doc = file ? schemas[file.replace(/\.json$/, '')] : base;
    if (!doc) throw new Error(`unresolvable $ref ${ref}`);
    const target = (frag || '').split('/').filter(Boolean).reduce((o, k) => o[k], doc);
    return { target, doc };
  };
  const ANNOTATIONS = ['$schema', '$id', 'title', '$defs', 'description'];
  const walk = (node, base, depth = 0, names = false) => {
    if (depth > 40) throw new Error('schema too deep');
    if (Array.isArray(node)) return node.map((x) => walk(x, base, depth + 1));
    if (!node || typeof node !== 'object') return node;
    if (!names && node.$ref) { const { target, doc } = resolve(node.$ref, base); return walk(target, doc, depth + 1); }
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (!names && ANNOTATIONS.includes(k)) continue;
      out[k] = walk(v, base, depth + 1, !names && ['properties', 'patternProperties'].includes(k));
    }
    return out;
  };
  return walk(schema, schema);
}

export function promptFor(job) {
  return [`Mode: ${job.mode}`, '', 'Inputs:', '```json', JSON.stringify(job.input, null, 1), '```', '',
    job.note ? `${job.note}\n` : '', `Return only the JSON object for mode \`${job.mode}\`, matching the job schema.`].join('\n');
}

function run(cmd, args, { input, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); stderr += `\n[timeout after ${timeoutMs} ms]`; }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stdout, stderr: String(e) }); });
    child.stdin.end(input ?? '');
  });
}

export function claudeArgs({ system, schema, model, effort, image = null }) {
  const flags = image ? CLAUDE_FLAGS.map((f, i, a) => (a[i - 1] === '--tools' ? 'Read' : f)) : CLAUDE_FLAGS;
  return [...flags, ...(image ? ['--add-dir', dirname(image)] : []), '--json-schema', JSON.stringify(schema), ...(system ? ['--system-prompt', system] : []), ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])];
}

export async function callClaude({ system, prompt, schema, timeoutMs = 30 * 60e3, model, effort, image = null }) {
  const args = claudeArgs({ system, schema, model, effort, image });
  const t0 = Date.now();
  const r = await run('claude', args, { input: prompt, timeoutMs });
  let res = null;
  try { res = JSON.parse(r.stdout); } catch { /* not json */ }
  if (!res || res.is_error || r.code !== 0) return { ok: false, error: (res?.result || r.stderr || r.stdout || `exit ${r.code}`).slice(0, 2000), ms: Date.now() - t0 };
  const [modelId] = Object.entries(res.modelUsage || {}).sort((a, b) => (b[1].outputTokens || 0) - (a[1].outputTokens || 0)).map(([k]) => k);
  const u = res.usage || {};
  const output = res.structured_output ?? parseLoose(res.result);
  if (output == null) return { ok: false, error: `no structured output: ${String(res.result).slice(0, 1500)}`, ms: Date.now() - t0, model: modelId, usage: usageOf(res) };
  return { ok: true, output, ms: Date.now() - t0, model: modelId || 'unknown',
    usage: { input: u.input_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0 } };
}

function usageOf(res) {
  const u = res.usage || {};
  return { input: u.input_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0 };
}

export function parseLoose(text) {
  if (typeof text !== 'string') return null;
  const body = /```(?:json)?\n([\s\S]*?)```/.exec(text)?.[1] ?? text;
  try { return JSON.parse(body); } catch { return null; }
}

export async function callCodex({ system, prompt, schema, timeoutMs = 30 * 60e3, effort = 'high', model = null, image = null }) {
  const dir = mkdtempSync(join(tmpdir(), 'adhy-codex-'));
  try {
    writeFileSync(join(dir, 'schema.json'), JSON.stringify(schema));
    const args = [...CODEX_FLAGS, '-c', `model_reasoning_effort="${effort}"`, ...(model ? ['-c', `model="${model}"`] : []), ...(image ? ['-i', image] : []), '--output-schema', join(dir, 'schema.json'), '-o', join(dir, 'out.json'), '-'];
    const t0 = Date.now();
    const r = await run('codex', args, { input: `${system}\n\n---\n\n${prompt}`, timeoutMs });
    const usage = { input: 0, cache_read: 0, cache_write: 0, output: 0 };
    for (const line of r.stdout.split('\n')) {
      try {
        const ev = JSON.parse(line);
        if (ev.type === 'turn.completed' && ev.usage) { usage.input += ev.usage.input_tokens || 0; usage.cache_read += ev.usage.cached_input_tokens || 0; usage.output += (ev.usage.output_tokens || 0) + (ev.usage.reasoning_output_tokens || 0); }
      } catch { /* progress line */ }
    }
    let output = null;
    try { output = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')); } catch { /* missing */ }
    if (r.code !== 0 || !output) return { ok: false, error: (r.stderr || r.stdout).slice(-2000), ms: Date.now() - t0 };
    return { ok: true, output, ms: Date.now() - t0, model: `codex:${model || codexModel()}`, usage };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function codexModel() {
  try { return /^model\s*=\s*"([^"]+)"/m.exec(readFileSync(join(process.env.HOME, '.codex', 'config.toml'), 'utf8'))?.[1] || 'default'; } catch { return 'default'; }
}

const PROBE_SCHEMA = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };

export async function probe(vendor) {
  const call = vendor === 'codex' ? callCodex : callClaude;
  const r = await call({ system: 'You are a probe. Reply with the JSON object {"ok": true}.', prompt: 'Probe: return {"ok": true}.', schema: PROBE_SCHEMA, timeoutMs: 120e3, effort: 'low' });
  return r.ok && r.output?.ok === true ? { ok: true, model: r.model, usage: r.usage } : { ok: false, reason: r.error || 'unexpected output' };
}

export function makeAgent({ vendor = 'claude', validate, log = () => {}, model, effort, attempts = 3, cacheDir, fresh = false }) {
  const call = vendor === 'codex' ? callCodex : callClaude;
  const calls = [];
  const touched = new Set();
  return {
    vendor, effort: effort || null, calls,
    forget() {
      for (const f of touched) rmSync(f, { force: true });
      const n = touched.size;
      touched.clear();
      return n;
    },
    async run(job) {
      const system = skillText(job.skill);
      const key = createHash('sha256').update(JSON.stringify([vendor, effort || null, system, job.mode, job.input, job.note || '', job.schema])).digest('hex').slice(0, 24);
      const cached = cacheDir && join(cacheDir, `${job.id}-${key}.json`);
      if (cached && !fresh && existsSync(cached)) {
        const out = JSON.parse(readFileSync(cached, 'utf8'));
        if (!(validate ? validate(job, out) : []).length) { touched.add(cached); log(`  ${vendor} · ${job.id}: cached`); calls.push({ job: job.id, skill: job.skill, mode: job.mode, vendor, cached: true }); return out; }
      }
      let note = job.note || '';
      for (let attempt = 1; attempt <= attempts; attempt++) {
        log(`  ${vendor} · ${job.id} (${job.skill} ${job.mode}${effort ? `, effort ${effort}` : ''}) attempt ${attempt}…`);
        const r = await call({ system, prompt: promptFor({ ...job, note }), schema: job.schema, model, effort, image: job.image || null });
        calls.push({ job: job.id, skill: job.skill, mode: job.mode, vendor, effort: effort || null, attempt, ok: r.ok, ms: r.ms, model: r.model, usage: r.usage, error: r.ok ? undefined : r.error.slice(0, 300) });
        if (!r.ok) { log(`    failed: ${r.error.slice(0, 200)}`); continue; }
        const errors = validate ? validate(job, r.output) : [];
        log(`    ${(r.ms / 1000).toFixed(0)} s · out ${r.usage.output} tok · ${errors.length ? `${errors.length} schema error(s)` : 'valid'}`);
        if (!errors.length) {
          if (cached) { mkdirSync(cacheDir, { recursive: true }); writeFileSync(cached, JSON.stringify(r.output)); touched.add(cached); }
          return r.output;
        }
        note = `${job.note || ''}\nYour previous answer failed schema validation:\n${errors.slice(0, 20).join('\n')}\nFix these and return the complete object again.`;
      }
      throw new Error(`${job.id}: no valid output after ${attempts} attempts`);
    },
  };
}
