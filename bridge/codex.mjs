import { Codex } from '@openai/codex-sdk';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { subscriptionEnv, TutorError, unpacked } from './env.mjs';
import { findCli } from './cli-env.mjs';
import { classify } from '../tools/runner.mjs';

const TRIPLE = { 'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin', 'linux-arm64': 'aarch64-unknown-linux-musl', 'linux-x64': 'x86_64-unknown-linux-musl', 'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc' };

export const LOCKED_FEATURES = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'image_generation', 'in_app_browser', 'browser_use', 'browser_use_external', 'computer_use', 'skill_search', 'tool_suggest', 'sleep_tool', 'hooks', 'memories'];

export function bundledCodex() {
  const key = `${process.platform}-${process.arch}`;
  const require = createRequire(import.meta.url);
  try {
    const dir = dirname(require.resolve(`@openai/codex-${key}/package.json`));
    const bin = unpacked(join(dir, 'vendor', TRIPLE[key], 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex'));
    return existsSync(bin) ? bin : null;
  } catch { return null; }
}

// Where `codex` is: the SDK's bundled binary (npm install), else the first `codex` on PATH. The desktop app leaves the
// bundled one out (over 300 MB) and uses the learner's own, found through the login shell's PATH (bridge/cli-env.mjs).
// Looked up on every use, so a CLI installed while the app runs is found by the next "Check again".
export const codexBin = () => bundledCodex() || findCli('codex');

export const CODEX_MISSING = 'Codex is not installed on this computer, or Adhyayan could not find it';

export function codexConfig(home = process.env.CODEX_HOME || join(homedir(), '.codex')) {
  let src = '';
  try { src = readFileSync(join(home, 'config.toml'), 'utf8'); } catch { /* no config */ }
  const top = src.split(/^\s*\[/m)[0];
  const val = (k) => new RegExp(`^\\s*${k}\\s*=\\s*"([^"]+)"`, 'm').exec(top)?.[1] || null;
  const mcp = [...src.matchAll(/^\s*\[mcp_servers\.(?:"([^"]+)"|([A-Za-z0-9_-]+))\]\s*$/gm)].map((m) => m[1] || m[2]);
  return { model: val('model'), effort: val('model_reasoning_effort'), mcp: [...new Set(mcp)] };
}

const sh = (bin, args, env) => new Promise((resolve) => {
  execFile(bin, args, { env, timeout: 20000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || ''), code: err?.code }));
});

export function codexProvider({ bin: given = codexBin, cwd, env = subscriptionEnv(), config = codexConfig, Sdk = Codex, run: runCmd = sh } = {}) {
  const binOf = () => (typeof given === 'function' ? given() : given) || null;
  async function detect() {
    const bin = binOf();
    if (!bin) return { connected: false, installed: false, version: null, reason: CODEX_MISSING, models: [], login: 'not installed', bin: null };
    const [ver, login, cat] = await Promise.all([runCmd(bin, ['--version'], env), runCmd(bin, ['login', 'status'], env), runCmd(bin, ['debug', 'models'], env)]);
    const status = `${login.out}\n${login.err}`.trim();
    const chatgpt = /logged in using chatgpt/i.test(status);
    const apiKey = /api key/i.test(status) && /logged in/i.test(status);
    let rows = [];
    try { rows = JSON.parse(cat.out).models || []; } catch { /* old CLI */ }
    const models = rows.filter((m) => m.visibility === 'list').sort((a, b) => a.priority - b.priority).map((m) => ({ id: m.slug, resolved: m.slug, label: m.display_name || m.slug, description: m.description || '', efforts: (m.supported_reasoning_levels || []).map((r) => r.effort), defaultEffort: m.default_reasoning_level || null }));
    const c = config();
    const defaultModel = c.model || models[0]?.id || null;
    return {
      connected: chatgpt,
      version: ver.out.trim().replace(/^codex-cli\s*/, ''),
      login: chatgpt ? 'ChatGPT login' : apiKey ? 'API key, not a subscription' : 'not logged in',
      reason: chatgpt ? null : apiKey ? 'logged in with an API key; the tutor only uses a ChatGPT subscription' : 'not logged in',
      models,
      defaultModel,
      defaultEffort: c.effort || models.find((m) => m.id === defaultModel)?.defaultEffort || null,
      installed: ver.ok || login.ok,
      bin,
    };
  }

  function client(system) {
    const c = config();
    const bin = binOf();
    return new Sdk({
      ...(bin ? { codexPathOverride: bin } : {}),
      env,
      config: {
        developer_instructions: system,
        project_doc_max_bytes: 0,
        features: Object.fromEntries(LOCKED_FEATURES.map((f) => [f, false])),
        ...(c.mcp.length ? { mcp_servers: Object.fromEntries(c.mcp.map((n) => [n, { enabled: false }])) } : {}),
      },
    });
  }

  async function run({ system, prompt, model, effort, resume, schema, signal, onDelta = () => {} }) {
    const t0 = Date.now();
    const opts = { ...(model ? { model } : {}), ...(effort ? { modelReasoningEffort: effort } : {}), sandboxMode: 'read-only', approvalPolicy: 'never', webSearchMode: 'disabled', workingDirectory: cwd, skipGitRepoCheck: true };
    const codex = client(system);
    const thread = resume ? codex.resumeThread(resume, opts) : codex.startThread(opts);
    let session = resume || null, usage = null, ttft = null;
    const texts = new Map();
    let failure = null;
    try {
      const { events } = await thread.runStreamed(prompt, { ...(schema ? { outputSchema: schema } : {}), ...(signal ? { signal } : {}) });
      for await (const e of events) {
        if (e.type === 'thread.started') session = e.thread_id;
        else if ((e.type === 'item.updated' || e.type === 'item.completed') && e.item.type === 'agent_message') {
          const prev = texts.get(e.item.id) || '';
          const next = e.item.text || '';
          texts.set(e.item.id, next);
          if (!schema && next.startsWith(prev) && next.length > prev.length) {
            if (ttft == null) ttft = Date.now() - t0;
            onDelta(next.slice(prev.length));
          }
        } else if (e.type === 'turn.completed') usage = e.usage;
        else if (e.type === 'turn.failed') failure = e.error?.message || 'turn failed';
        else if (e.type === 'error') failure = e.message;
      }
    } catch (e) {
      if (signal?.aborted) throw new TutorError('aborted', 'the learner closed the request');
      failure = String(e.message || e);
    }
    if (failure) {
      const c = classify(failure);
      if (c.kind === 'quota') throw new TutorError('quota', 'Codex usage limit reached', { resetsAt: c.until });
      throw new TutorError(c.kind === 'auth' ? 'auth' : 'failed', `Codex: ${failure.slice(0, 400)}`);
    }
    const text = [...texts.values()].pop() || '';
    let structured = null;
    if (schema) { try { structured = JSON.parse(text); } catch { structured = null; } }
    return {
      text: schema ? '' : text,
      structured,
      session: thread.id || session,
      model: model || config().model || null,
      usage: usage && { input: usage.input_tokens - (usage.cached_input_tokens || 0), cache_read: usage.cached_input_tokens || 0, cache_write: usage.cache_write_input_tokens || 0, output: usage.output_tokens || 0, reasoning: usage.reasoning_output_tokens || 0 },
      latency_ms: Date.now() - t0,
      ttft_ms: ttft,
    };
  }

  return { id: 'codex', detect, run };
}
