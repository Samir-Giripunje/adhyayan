import { query as sdkQuery } from '@anthropic-ai/claude-agent-sdk';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { subscriptionEnv, TutorError, epochMs, withTimeout, unpacked } from './env.mjs';
import { findCli } from './cli-env.mjs';
import { classify } from '../tools/runner.mjs';

const FAIL = { authentication_failed: 'auth', oauth_org_not_allowed: 'auth', account_on_hold: 'auth', billing_error: 'quota', rate_limit: 'quota', model_not_found: 'model', invalid_request: 'failed', overloaded: 'unavailable', server_error: 'unavailable' };

// The Claude Code binary the SDK ships in its platform package (npm install), when it is there. The desktop app leaves
// that package out (it is over 300 MB), so there the learner's own `claude` on PATH is used instead. Inside a packaged
// app a bundled binary would sit in app.asar.unpacked, where it can be run.
export function bundledClaude({ platform = process.platform, arch = process.arch } = {}) {
  const require = createRequire(import.meta.url);
  let sdk;
  try { sdk = createRequire(require.resolve('@anthropic-ai/claude-agent-sdk')); } catch { return null; }
  const exe = platform === 'win32' ? 'claude.exe' : 'claude';
  for (const pkg of platform === 'linux' ? [`linux-${arch}`, `linux-${arch}-musl`] : [`${platform}-${arch}`]) {
    try {
      const bin = unpacked(join(dirname(sdk.resolve(`@anthropic-ai/claude-agent-sdk-${pkg}/package.json`)), exe));
      if (existsSync(bin)) return bin;
    } catch { /* not installed */ }
  }
  return null;
}

// Where `claude` is: the SDK's bundled binary, else the first `claude` on PATH (the desktop app widens PATH with the
// login shell's first, bridge/cli-env.mjs). Looked up on every use, so a CLI installed while the app runs is found by
// the next "Check again".
export const claudeBin = () => bundledClaude() || findCli('claude');

export const CLAUDE_MISSING = 'Claude Code is not installed on this computer, or Adhyayan could not find it';

export function claudeProvider({ query = sdkQuery, cwd, env = subscriptionEnv(), maxTurns = 2, patchTurns = 4, executable = claudeBin } = {}) {
  const binOf = () => (typeof executable === 'function' ? executable() : executable) || null;
  const options = (extra, bin = binOf()) => ({
    ...(bin ? { pathToClaudeCodeExecutable: bin } : {}),
    tools: [],
    allowedTools: [],
    mcpServers: {},
    strictMcpConfig: true,
    settingSources: [],
    permissionMode: 'dontAsk',
    cwd,
    env: { ...env, CLAUDE_AGENT_SDK_CLIENT_APP: 'adhyayan-tutor' },
    ...extra,
  });

  async function detect() {
    const bin = binOf();
    if (!bin && query === sdkQuery) return { connected: false, installed: false, version: null, login: 'not installed', reason: CLAUDE_MISSING, models: [], defaultModel: null, defaultEffort: null, bin: null };
    let release;
    const idle = new Promise((r) => { release = r; });
    const q = query({ prompt: (async function* () { await idle; })(), options: options({ persistSession: false }) });
    try {
      const init = await withTimeout(q.initializationResult(), 20000, 'Claude Code start-up');
      const a = init.account || {};
      const subscription = a.apiProvider === 'firstParty' && !!a.subscriptionType && a.tokenSource !== 'none' && !a.apiKeySource;
      const rows = init.models || [];
      const def = rows.find((m) => m.value === 'default');
      const models = rows.filter((m) => m.value !== 'default').map((m) => ({ id: m.value, resolved: m.resolvedModel || m.value, label: m.displayName, description: m.description, efforts: m.supportedEffortLevels || [] }));
      const defaultModel = models.find((m) => m.resolved === def?.resolvedModel)?.id || models[0]?.id || null;
      return {
        connected: subscription,
        version: init.claude_code_version,
        login: subscription ? `${a.subscriptionType} (claude.ai login)` : a.tokenSource === 'none' || !a.subscriptionType ? 'not logged in' : 'API key, not a subscription',
        reason: subscription ? null : a.apiKeySource ? 'logged in with an API key; the tutor only uses a Claude subscription' : 'not logged in',
        models,
        defaultModel,
        defaultEffort: null,
        installed: true,
        bin,
      };
    } finally {
      q.close();
      release();
    }
  }

  async function run({ system, prompt, model, effort, resume, schema, signal, onDelta = () => {} }) {
    const abortController = new AbortController();
    const stop = () => abortController.abort();
    signal?.addEventListener('abort', stop, { once: true });
    const t0 = Date.now();
    let session = resume || null, used = model || null, text = '', ttft = null, limit = null, failure = null, result = null;
    const q = query({
      prompt,
      options: options({
        systemPrompt: system,
        ...(model ? { model } : {}),
        ...(effort ? { effort } : {}),
        ...(resume ? { resume } : {}),
        ...(schema ? { outputFormat: { type: 'json_schema', schema } } : {}),
        maxTurns: schema ? patchTurns : maxTurns,
        includePartialMessages: true,
        abortController,
      }),
    });
    try {
      for await (const m of q) {
        if (m.type === 'system' && m.subtype === 'init') { session = m.session_id; used = m.model || used; }
        else if (m.type === 'stream_event') {
          const e = m.event;
          if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && !schema) {
            if (ttft == null) ttft = Date.now() - t0;
            text += e.delta.text;
            onDelta(e.delta.text);
          }
        } else if (m.type === 'rate_limit_event' && m.rate_limit_info?.status === 'rejected') limit = m.rate_limit_info;
        else if (m.type === 'assistant' && m.error) failure = m.error;
        else if (m.type === 'result') result = m;
      }
    } catch (e) {
      if (signal?.aborted) throw new TutorError('aborted', 'the learner closed the request');
      if (limit || failure === 'rate_limit') throw quotaError(limit);
      const c = classify(String(e.message || e));
      throw c.kind === 'quota' ? new TutorError('quota', 'Claude usage limit reached', { resetsAt: c.until }) : new TutorError(c.kind === 'auth' ? 'auth' : 'failed', String(e.message || e));
    } finally {
      signal?.removeEventListener('abort', stop);
      q.close();
    }
    if (limit || failure === 'rate_limit' || failure === 'billing_error') throw quotaError(limit);
    if (!result || result.is_error || result.subtype !== 'success') {
      const msg = result?.errors?.join('; ') || result?.result || failure || 'no result';
      throw new TutorError(FAIL[failure] || (result?.subtype === 'error_max_turns' ? 'max_turns' : 'failed'), `Claude: ${msg}`);
    }
    const final = schema ? '' : result.result || text;
    const byModel = Object.entries(result.modelUsage || {}).sort((a, b) => b[1].outputTokens - a[1].outputTokens);
    const sum = (k) => byModel.reduce((s, [, u]) => s + (u[k] || 0), 0);
    return {
      text: final,
      structured: schema ? result.structured_output ?? null : null,
      session: result.session_id || session,
      model: byModel[0]?.[0] || used,
      usage: byModel.length
        ? { input: sum('inputTokens'), cache_read: sum('cacheReadInputTokens'), cache_write: sum('cacheCreationInputTokens'), output: sum('outputTokens') }
        : { input: result.usage?.input_tokens || 0, cache_read: result.usage?.cache_read_input_tokens || 0, cache_write: result.usage?.cache_creation_input_tokens || 0, output: result.usage?.output_tokens || 0 },
      latency_ms: Date.now() - t0,
      ttft_ms: ttft,
      turns: result.num_turns,
    };
  }

  return { id: 'claude', detect, run };
}

function quotaError(info) {
  const resetsAt = epochMs(info?.resetsAt) || Date.now() + 30 * 60e3;
  return new TutorError('quota', `Claude usage limit reached${info?.rateLimitType ? ` (${info.rateLimitType.replace(/_/g, ' ')})` : ''}`, { resetsAt });
}
