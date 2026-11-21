import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createBridge, listen, bridgeValidator } from '../../bridge/server.mjs';
import { TutorError, subscriptionEnv } from '../../bridge/env.mjs';
import { claudeProvider } from '../../bridge/claude.mjs';
import { codexProvider, codexConfig, LOCKED_FEATURES } from '../../bridge/codex.mjs';
import { TUTOR_SYSTEM, PATCH_SYSTEM } from '../../bridge/prompt.mjs';

const ORIGIN = 'http://127.0.0.1:5999';
const TOKEN = 'test-token-0123456789';
const PATCH = {
  kind: 'contrast',
  title: 'Referral vs answer',
  md: ['A referral names who to ask next; an answer is the address itself.'],
  check: { prompt_md: 'Which server returns the IP?', options: [{ id: 'a', md: 'Root', correct: false, why_md: 'It refers.' }, { id: 'b', md: 'Authoritative', correct: true, why_md: 'It owns the zone.' }], kcs: ['kc-dns-resolution'], difficulty: 1 },
};

function fakeProvider(id, opts = {}) {
  const p = {
    id,
    connected: opts.connected ?? true,
    calls: [],
    behaviour: opts.behaviour || null,
    async detect() {
      return { connected: p.connected, version: '9.9.9', login: p.connected ? 'subscription' : 'not logged in', reason: p.connected ? null : 'not logged in', models: [{ id: 'm1', label: 'Model One', efforts: ['low', 'high'] }], defaultModel: 'm1', defaultEffort: null };
    },
    async run(args) {
      p.calls.push(args);
      if (p.behaviour) return p.behaviour(args);
      if (args.schema) return { text: '', structured: PATCH, session: 'patch-session-1', model: 'm1', usage: { input: 20, cache_read: 0, cache_write: 0, output: 30 }, latency_ms: 5 };
      args.onDelta('Hello ');
      args.onDelta('learner.');
      return { text: 'Hello learner.', session: 'sess-1234abcd', model: 'm1', usage: { input: 10, cache_read: 100, cache_write: 0, output: 5 }, latency_ms: 12, ttft_ms: 3 };
    },
  };
  return p;
}

const packet = { v: 1, topic: { id: 'sd-dns', title: 'DNS' }, beat: { id: 'b-resolution', title: 'Who knows where www.stubwhistle.example lives?' }, kcs: [{ id: 'kc-dns-resolution', statement: 'Resolution walks root → TLD → authoritative.' }], blocks: [{ i: 0, type: 'prose', text: 'A fan in Berlin types www.stubwhistle.example.' }], focus: 0, selection: '', mistakes: [] };

let server, port, claude, codex;
before(async () => {
  claude = fakeProvider('claude');
  codex = fakeProvider('codex', { connected: false });
  server = createBridge({ providers: { claude, codex }, token: TOKEN, origins: [ORIGIN], healthTtl: 0 });
  port = await listen(server, 0);
});
after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));

function call(method, path, { body, headers = {}, origin = ORIGIN, token = TOKEN, host } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...(origin ? { origin } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(host ? { host } : {}), ...headers };
    const req = request({ host: '127.0.0.1', port, method, path, headers: h }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

const events = (text) => text.split('\n\n').filter(Boolean).map((c) => ({ event: /^event: (.+)$/m.exec(c)[1], data: JSON.parse(/^data: (.+)$/m.exec(c)[1]) }));

test('auth: every endpoint needs the per-launch bearer token', async () => {
  assert.equal((await call('GET', '/health', { token: null })).status, 401);
  assert.equal((await call('GET', '/health', { token: 'wrong-token-0123456789' })).status, 401);
  assert.equal((await call('POST', '/doubt', { token: null, body: { provider: 'claude', packet, question: 'hi' } })).status, 401);
  const ok = await call('GET', '/health');
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['access-control-allow-origin'], ORIGIN);
});

test('origin and host checks: only the app origin on a loopback host is served', async () => {
  assert.equal((await call('GET', '/health', { origin: null })).status, 403);
  assert.equal((await call('GET', '/health', { origin: 'http://evil.example' })).status, 403);
  assert.equal((await call('GET', '/health', { host: `evil.example:${port}` })).status, 403, 'DNS rebinding is refused');
  const pre = await call('OPTIONS', '/doubt', { token: null, headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' } });
  assert.equal(pre.status, 204);
  assert.match(pre.headers['access-control-allow-headers'], /authorization/);
  assert.equal((await call('OPTIONS', '/doubt', { token: null, origin: 'http://evil.example' })).status, 403);
});

test('health reports which providers are connected, with versions, models and how to connect', async () => {
  const h = (await call('GET', '/health')).json();
  assert.equal(h.providers.claude.connected, true);
  assert.equal(h.providers.claude.version, '9.9.9');
  assert.deepEqual(h.providers.claude.models.map((m) => m.id), ['m1']);
  assert.equal(h.providers.codex.connected, false);
  assert.match(h.providers.codex.hint, /codex login/);
});

test('POST /doubt streams the answer over SSE with the context packet in the prompt', async () => {
  const n = claude.calls.length;
  const r = await call('POST', '/doubt', { body: { provider: 'claude', model: 'm1', effort: 'low', packet: { ...packet, selection: 'right to left' }, question: 'Why does the root not know the IP?' } });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/event-stream/);
  const ev = events(r.text);
  assert.deepEqual(ev.map((e) => e.event), ['start', 'delta', 'delta', 'done']);
  assert.equal(ev.filter((e) => e.event === 'delta').map((e) => e.data.text).join(''), 'Hello learner.');
  const done = ev.at(-1).data;
  assert.equal(done.thread, 'claude:sess-1234abcd');
  assert.equal(done.usage.output, 5);
  assert.equal(done.disagrees, false);
  const c = claude.calls[n];
  assert.equal(c.system, TUTOR_SYSTEM);
  assert.equal(c.resume, null);
  assert.equal(c.model, 'm1');
  assert.equal(c.effort, 'low');
  assert.match(c.prompt, /A fan in Berlin types www\.stubwhistle\.example\./);
  assert.match(c.prompt, /## Text they highlighted\n> right to left/);
  assert.match(c.prompt, /## Their doubt\nWhy does the root not know the IP\?/);
});

test('effort is passed on every tutor call (doubt, follow-up, patch) and logged; a level the provider does not take is refused', async () => {
  const lines = [];
  const c = fakeProvider('claude');
  const x = fakeProvider('codex');
  const srv = createBridge({ providers: { claude: c, codex: x }, token: TOKEN, origins: [ORIGIN], healthTtl: 0, log: (m) => lines.push(m) });
  const saved = port;
  port = await listen(srv, 0);
  try {
    assert.equal((await call('POST', '/doubt', { body: { provider: 'claude', effort: 'xhigh', packet, question: 'Why?' } })).status, 200);
    assert.equal((await call('POST', `/doubt/${encodeURIComponent('claude:sess-1234abcd')}/followup`, { body: { provider: 'claude', effort: 'max', packet, question: 'And?' } })).status, 200);
    const anchor = { topic: 'sd-dns', layer: 'p1', beat: 'b-resolution', after_block: 2 };
    const patch = await call('POST', '/bridge-patch', { body: { provider: 'claude', effort: 'low', packet, doubt: { id: 'd1', text: 'Why?' }, anchor, n: 1 } });
    assert.equal(patch.status, 200, patch.text);
    assert.equal(patch.json().effort, 'low');
    assert.equal((await call('POST', '/doubt', { body: { provider: 'codex', effort: 'ultra', packet, question: 'Why?' } })).status, 200);
    assert.deepEqual([...c.calls.map((a) => a.effort), ...x.calls.map((a) => a.effort)], ['xhigh', 'max', 'low', 'ultra']);
    for (const bad of [['claude', 'ultrathink'], ['claude', 'ultra'], ['codex', 'default']]) {
      const r = await call('POST', '/doubt', { body: { provider: bad[0], effort: bad[1], packet, question: 'Why?' } });
      assert.equal(r.status, 400, bad.join(' '));
      assert.equal(r.json().code, 'bad_effort');
    }
    assert.equal(c.calls.length + x.calls.length, 4, 'a refused effort reaches no provider');
    assert.ok(lines.some((l) => /\[tutor\] doubt claude m1 effort xhigh /.test(l)), lines.join('\n'));
    assert.ok(lines.some((l) => /\[tutor\] followup claude m1 effort max /.test(l)));
    assert.ok(lines.some((l) => /\[tutor\] patch claude m1 effort low /.test(l)));
    assert.ok(lines.some((l) => /\[tutor\] doubt codex m1 effort ultra /.test(l)));
  } finally {
    port = saved;
    await new Promise((r) => { srv.closeAllConnections(); srv.close(r); });
  }
});

test('follow-ups resume the same provider session; another provider is refused, not swapped in', async () => {
  const n = claude.calls.length;
  const r = await call('POST', `/doubt/${encodeURIComponent('claude:sess-1234abcd')}/followup`, { body: { provider: 'claude', packet, question: 'And the TLD?' } });
  assert.equal(r.status, 200);
  assert.equal(events(r.text).at(-1).event, 'done');
  assert.equal(claude.calls[n].resume, 'sess-1234abcd');
  assert.match(claude.calls[n].prompt, /And the TLD\?$/);
  const mismatch = await call('POST', '/doubt/claude:sess-1234abcd/followup', { body: { provider: 'codex', packet, question: 'x' } });
  assert.equal(mismatch.status, 409);
  assert.equal(mismatch.json().code, 'provider_mismatch');
  assert.equal((await call('POST', '/doubt/not-a-thread/followup', { body: { packet, question: 'x' } })).status, 400);
  assert.equal(claude.calls.length, n + 1);
});

test('exam isolation is enforced by the bridge: open attempts and item data never reach a provider', async () => {
  const n = claude.calls.length;
  for (const body of [
    { provider: 'claude', packet: { ...packet, checkOpen: true }, question: 'q' },
    { provider: 'claude', packet: { ...packet, isolated: true }, question: 'q' },
    { provider: 'claude', packet: { ...packet, item: 'sd-dns/test-a-1' }, question: 'q' },
    { provider: 'claude', packet, attempt: 'paper-1', question: 'q' },
    { provider: 'claude', packet, items: ['sd-dns/test-a-1'], question: 'q' },
  ]) {
    const r = await call('POST', '/doubt', { body });
    assert.equal(r.status, 403, JSON.stringify(body));
    assert.equal(r.json().code, 'exam_isolation');
  }
  const p = await call('POST', '/bridge-patch', { body: { provider: 'claude', packet: { ...packet, checkOpen: true }, doubt: { id: 'd1', text: 'q' }, anchor: { topic: 'sd-dns', layer: 'p1', beat: 'b-resolution' }, n: 1 } });
  assert.equal(p.status, 403);
  assert.equal(claude.calls.length, n);
});

test('the selected provider is the only one used: not connected → 503 with a hint; Claude is not called instead', async () => {
  const n = claude.calls.length;
  const r = await call('POST', '/doubt', { body: { provider: 'codex', packet, question: 'q' } });
  assert.equal(r.status, 503);
  assert.equal(r.json().code, 'not_connected');
  assert.match(r.json().hint, /codex login/);
  assert.equal(claude.calls.length, n);
  assert.equal(codex.calls.length, 0);
});

test('quota: the error streams with its reset time, health shows it, the next doubt is refused, and nothing falls back', async () => {
  const resetsAt = Date.now() + 3600e3;
  const claude = fakeProvider('claude', { behaviour: () => { throw new TutorError('quota', 'Claude usage limit reached', { resetsAt }); } });
  const codex = fakeProvider('codex');
  await onBridge({ claude, codex }, async () => {
    const r = await call('POST', '/doubt', { body: { provider: 'claude', packet, question: 'q' } });
    const ev = events(r.text);
    assert.deepEqual(ev.map((e) => e.event), ['start', 'error']);
    assert.equal(ev[1].data.code, 'quota');
    assert.equal(ev[1].data.resetsAt, resetsAt);
    const h = (await call('GET', '/health')).json();
    assert.equal(h.providers.claude.quota.resetsAt, resetsAt);
    assert.equal(h.providers.codex.quota, null);
    const again = await call('POST', '/doubt', { body: { provider: 'claude', packet, question: 'q' } });
    assert.equal(again.status, 429);
    assert.equal(again.json().code, 'quota');
    assert.equal(codex.calls.length, 0, 'Codex is never used unless the learner switches');
  });
});

async function onBridge(providers, fn) {
  const b = createBridge({ providers, token: TOKEN, origins: [ORIGIN], healthTtl: 0 });
  const prev = port;
  port = await listen(b, 0);
  try { await fn(); } finally {
    port = prev;
    b.closeAllConnections();
    await new Promise((r) => b.close(r));
  }
}

test('a disagreement with the lesson is flagged on the answer', async () => {
  const claude = fakeProvider('claude', { behaviour: () => ({ text: '**Disagreement with the lesson:** resolvers cache negative answers too.', session: 'sess-abcdefgh', usage: null, latency_ms: 1 }) });
  await onBridge({ claude }, async () => {
    const r = await call('POST', '/doubt', { body: { provider: 'claude', packet, question: 'q' } });
    assert.equal(events(r.text).at(-1).data.disagrees, true);
  });
});

test('bridge-patch returns a schema-valid block_bridge, and rejects invalid provider output without a block', async () => {
  const anchor = { topic: 'sd-dns', layer: 'p1', beat: 'b-resolution', after_block: 2 };
  const ok = await call('POST', '/bridge-patch', { body: { provider: 'claude', packet, doubt: { id: 'doubt-1', text: 'Why?', answer: 'Because.' }, anchor, n: 4 } });
  assert.equal(ok.status, 200, ok.text);
  const { block } = ok.json();
  assert.ok(bridgeValidator()(block));
  assert.equal(block.from_doubt, 'doubt-1');
  assert.deepEqual(block.anchor, anchor);
  assert.equal(block.provenance.mocked, false);
  const c = claude.calls.at(-1);
  assert.equal(c.system, PATCH_SYSTEM);
  assert.deepEqual(c.schema.properties.check.properties.kcs.items.enum, ['kc-dns-resolution']);
  assert.match(c.prompt, /## The tutor's answer\nBecause\./);
  claude.behaviour = () => ({ structured: { ...PATCH, check: { ...PATCH.check, options: PATCH.check.options.map((o) => ({ ...o, correct: true })) } }, usage: null, latency_ms: 1 });
  try {
    const bad = await call('POST', '/bridge-patch', { body: { provider: 'claude', packet, doubt: { id: 'doubt-1', text: 'Why?' }, anchor, n: 5 } });
    assert.equal(bad.status, 422);
    assert.match(bad.json().problems.join(), /exactly one correct/);
    assert.equal(bad.json().block, undefined);
    claude.behaviour = () => ({ structured: PATCH, usage: null, latency_ms: 1 });
    const schemaBad = await call('POST', '/bridge-patch', { body: { provider: 'claude', packet, doubt: { id: 'doubt-1', text: 'Why?' }, anchor: { topic: 'sd-dns', layer: 'p1' }, n: 5 } });
    assert.equal(schemaBad.status, 422);
    assert.match(schemaBad.json().problems.join(), /beat/);
  } finally {
    claude.behaviour = null;
  }
});

test('the subscription env drops API keys and nested-session variables', () => {
  const env = subscriptionEnv({ PATH: '/bin', HOME: '/h', ANTHROPIC_API_KEY: 'sk-x', OPENAI_API_KEY: 'sk-y', CODEX_API_KEY: 'k', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CONFIG_DIR: '/c' });
  assert.deepEqual(Object.keys(env).sort(), ['CLAUDE_CONFIG_DIR', 'HOME', 'PATH']);
});

function fakeQuery(script) {
  const seen = [];
  const query = ({ prompt, options }) => {
    seen.push({ prompt, options });
    const msgs = script(options);
    return {
      initializationResult: async () => msgs.init,
      close() {},
      async *[Symbol.asyncIterator]() { for (const m of msgs.stream || []) yield m; },
    };
  };
  return { query, seen };
}

test('Claude adapter: tool-less, isolated options; streams text deltas; usage from modelUsage; resume passed through', async () => {
  const { query, seen } = fakeQuery(() => ({
    stream: [
      { type: 'system', subtype: 'init', session_id: 'abc-session-1', model: 'claude-opus-5-5' },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Root servers ' } } },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'refer.' } } },
      { type: 'result', subtype: 'success', is_error: false, result: 'Root servers refer.', session_id: 'abc-session-1', num_turns: 1, usage: {}, modelUsage: { 'claude-opus-5-5': { inputTokens: 12, outputTokens: 40, cacheReadInputTokens: 900, cacheCreationInputTokens: 50 }, 'claude-haiku-5-5': { inputTokens: 3, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } },
    ],
  }));
  const p = claudeProvider({ query, cwd: '/tmp/x', env: { PATH: '/bin' } });
  const deltas = [];
  const r = await p.run({ system: 'S', prompt: 'P', model: 'opus', effort: 'low', resume: 'prev-session-1', onDelta: (t) => deltas.push(t) });
  assert.equal(deltas.join(''), 'Root servers refer.');
  assert.equal(r.text, 'Root servers refer.');
  assert.equal(r.session, 'abc-session-1');
  assert.equal(r.model, 'claude-opus-5-5');
  assert.deepEqual(r.usage, { input: 15, cache_read: 900, cache_write: 50, output: 41 });
  const o = seen[0].options;
  assert.deepEqual(o.tools, []);
  assert.deepEqual(o.settingSources, []);
  assert.equal(o.strictMcpConfig, true);
  assert.equal(o.permissionMode, 'dontAsk');
  assert.equal(o.includePartialMessages, true);
  assert.equal(o.resume, 'prev-session-1');
  assert.equal(o.model, 'opus');
  assert.equal(o.effort, 'low');
  assert.ok(o.maxTurns <= 2);
  assert.equal(o.systemPrompt, 'S');
  assert.equal(o.env.ANTHROPIC_API_KEY, undefined);
});

test('Claude adapter: a rejected rate limit is a quota error with its reset; detection needs a subscription login', async () => {
  const { query } = fakeQuery(() => ({ stream: [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1900000000, rateLimitType: 'five_hour' } }, { type: 'assistant', error: 'rate_limit', message: {} }, { type: 'result', subtype: 'success', is_error: true, result: 'limit', modelUsage: {} }] }));
  await assert.rejects(claudeProvider({ query }).run({ system: 'S', prompt: 'P' }), (e) => e.code === 'quota' && e.resetsAt === 1900000000 * 1000);
  const models = [{ value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' }, { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', supportedEffortLevels: ['low', 'max'] }, { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' }];
  const sub = await claudeProvider({ query: fakeQuery(() => ({ init: { claude_code_version: '2.1.325', account: { apiProvider: 'firstParty', subscriptionType: 'Claude Max' }, models } })).query }).detect();
  assert.equal(sub.connected, true);
  assert.equal(sub.defaultModel, 'opus');
  assert.deepEqual(sub.models.map((m) => m.id), ['opus', 'sonnet']);
  assert.deepEqual(sub.models[0].efforts, ['low', 'max']);
  const out = await claudeProvider({ query: fakeQuery(() => ({ init: { account: { apiProvider: 'firstParty', tokenSource: 'none' }, models } })).query }).detect();
  assert.equal(out.connected, false);
  assert.equal(out.login, 'not logged in');
  const key = await claudeProvider({ query: fakeQuery(() => ({ init: { account: { apiProvider: 'firstParty', subscriptionType: 'x', apiKeySource: 'ANTHROPIC_API_KEY' }, models } })).query }).detect();
  assert.equal(key.connected, false, 'an API key is not a subscription');
});

function fakeCodex(eventsFor) {
  const made = [];
  class Sdk {
    constructor(opts) { this.opts = opts; made.push(this); }
    startThread(o) { return this.thread(o, null); }
    resumeThread(id, o) { return this.thread(o, id); }
    thread(o, id) {
      this.threadOpts = o; this.resumed = id;
      const self = this;
      return { id: id || 'th-0001-codex', async runStreamed(prompt, turn) { self.prompt = prompt; self.turn = turn; return { events: (async function* () { yield* eventsFor(id); })() }; } };
    }
  }
  return { Sdk, made };
}

test('Codex adapter: read-only sandbox, no approvals, tools and MCP switched off; streams agent text; resumes threads', async () => {
  const { Sdk, made } = fakeCodex(() => [
    { type: 'thread.started', thread_id: 'th-0001-codex' },
    { type: 'item.updated', item: { id: 'm1', type: 'agent_message', text: 'A resolver ' } },
    { type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'A resolver asks.' } },
    { type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 800, cache_write_input_tokens: 0, output_tokens: 50, reasoning_output_tokens: 20 } },
  ]);
  const p = codexProvider({ bin: '/bin/codex', cwd: '/tmp/x', env: { PATH: '/bin' }, Sdk, config: () => ({ model: 'gpt-6.1-sol', effort: 'low', mcp: ['linear', 'computer-use'] }) });
  const deltas = [];
  const r = await p.run({ system: 'TUTOR', prompt: 'P', effort: 'medium', resume: 'th-0001-codex', onDelta: (t) => deltas.push(t) });
  assert.deepEqual(deltas, ['A resolver ', 'asks.']);
  assert.equal(r.text, 'A resolver asks.');
  assert.equal(r.session, 'th-0001-codex');
  assert.equal(r.model, 'gpt-6.1-sol');
  assert.deepEqual(r.usage, { input: 200, cache_read: 800, cache_write: 0, output: 50, reasoning: 20 });
  const c = made[0];
  assert.equal(c.resumed, 'th-0001-codex');
  assert.equal(c.threadOpts.sandboxMode, 'read-only');
  assert.equal(c.threadOpts.approvalPolicy, 'never');
  assert.equal(c.threadOpts.webSearchMode, 'disabled');
  assert.equal(c.threadOpts.modelReasoningEffort, 'medium');
  assert.equal(c.opts.config.developer_instructions, 'TUTOR');
  assert.equal(c.opts.config.project_doc_max_bytes, 0);
  for (const f of LOCKED_FEATURES) assert.equal(c.opts.config.features[f], false, f);
  assert.deepEqual(c.opts.config.mcp_servers, { linear: { enabled: false }, 'computer-use': { enabled: false } });
  assert.equal(c.opts.codexPathOverride, '/bin/codex');
});

test('Codex adapter: a usage-limit failure is a quota error; detection reads login, the model catalogue and the CLI default', async () => {
  const { Sdk } = fakeCodex(() => [{ type: 'turn.failed', error: { message: "You've hit your usage limit. Try again at 3:15 PM." } }]);
  const cfg = () => ({ model: 'gpt-6.1-sol', effort: 'low', mcp: [] });
  await assert.rejects(codexProvider({ bin: '/bin/codex', Sdk, config: cfg }).run({ system: 'S', prompt: 'P' }), (e) => e.code === 'quota' && e.resetsAt > Date.now());
  const catalogue = JSON.stringify({ models: [{ slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list', priority: 1, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }], default_reasoning_level: 'low' }, { slug: 'gpt-hidden', visibility: 'hide', priority: 2 }, { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1-Sol', visibility: 'list', priority: 5, supported_reasoning_levels: [{ effort: 'low' }] }] });
  const cmd = (status) => async (bin, args) => ({ ok: true, out: args[0] === '--version' ? 'codex-cli 0.170.0\n' : args[0] === 'login' ? status : catalogue, err: '' });
  const on = await codexProvider({ bin: '/bin/codex', config: cfg, run: cmd('Logged in using ChatGPT\n') }).detect();
  assert.equal(on.connected, true);
  assert.equal(on.version, '0.170.0');
  assert.deepEqual(on.models.map((m) => m.id), ['gpt-6.2-sol', 'gpt-6.1-sol']);
  assert.equal(on.defaultModel, 'gpt-6.1-sol');
  assert.equal(on.defaultEffort, 'low');
  const off = await codexProvider({ bin: '/bin/codex', config: cfg, run: cmd('Not logged in\n') }).detect();
  assert.equal(off.connected, false);
  const key = await codexProvider({ bin: '/bin/codex', config: cfg, run: cmd('Logged in using an API key - sk-***\n') }).detect();
  assert.equal(key.connected, false, 'an API key is not a subscription');
});

test('codexConfig reads the CLI default model and effort and the MCP server names', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'codex-home-'));
  writeFileSync(join(dir, 'config.toml'), 'model = "gpt-6.1-sol"\nmodel_reasoning_effort = "low"\n\n[projects."/x"]\ntrust_level = "trusted"\n\n[mcp_servers.linear]\ncommand = "x"\n\n[mcp_servers.computer-use]\ncommand = "y"\n[mcp_servers.computer-use.env]\nA = "1"\n');
  assert.deepEqual(codexConfig(dir), { model: 'gpt-6.1-sol', effort: 'low', mcp: ['linear', 'computer-use'] });
});

test('npm start: the static server hands the bridge token only to its own same-origin page, and hides dotfiles and node_modules', async () => {
  const { staticServer, AVOID } = await import('../../bridge/start.mjs');
  for (const p of [8000, 8031, 8080, 8090]) assert.ok(AVOID.has(p), `${p} is never used`);
  const app = staticServer({ bridgeInfo: () => ({ url: 'http://127.0.0.1:8765', token: TOKEN }) });
  const appPort = await listen(app, 0);
  const get = (path, headers = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: appPort, path, headers }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, text: t, type: res.headers['content-type'] })); });
    req.on('error', reject);
    req.end();
  });
  try {
    const page = await get('/index.html');
    assert.equal(page.status, 200);
    assert.match(page.type, /text\/html/);
    const mine = await get('/tutor-bridge.json', { 'sec-fetch-site': 'same-origin' });
    assert.equal(JSON.parse(mine.text).token, TOKEN);
    assert.equal((await get('/tutor-bridge.json', { 'sec-fetch-site': 'cross-site' })).status, 404);
    assert.equal((await get('/tutor-bridge.json', { host: `evil.example:${appPort}` })).status, 404);
    for (const p of ['/.git/HEAD', '/node_modules/ajv/package.json', '/desk/tutor/x', '/..%2f..%2f..%2fetc%2fpasswd']) assert.equal((await get(p)).status, 404, p);
  } finally {
    app.closeAllConnections();
    await new Promise((r) => app.close(r));
  }
});
