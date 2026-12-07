import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blockText, buildPacket, isolationViolation, tutorStatus, modelLabel, patchSchema, bridgeProblems, assembleBridge, splitDiagrams, disagrees, recentMistakes, sumUsage, providerOf, tutorSetting, EFFORTS, effortsOf, effortFor, clampEffort, migrateEfforts } from '../../app/core/tutor.js';
import { bridgeValidator } from '../../bridge/server.mjs';
import { CONTENT } from '../content.mjs';

const dns = JSON.parse(readFileSync(new URL('atlas/topics/sd-dns/topic.json', `file://${CONTENT}`), 'utf8'));
const part = dns.parts[0];
const beat = part.beats[0];
const blocks = beat.blocks.map((x) => x.block);

const packet = (extra = {}) => buildPacket({
  course: { id: 'system-design', title: 'System Design for Interviews', goal: 'System design (interview-focused)' },
  unit: { id: 'sd-u0-request-path', title: 'The request path' },
  topic: { id: dns.id, title: dns.title, kcs: dns.kcs },
  part,
  beat: { id: beat.id, title: beat.title, kcs: beat.kcs.map((k) => ({ id: k, statement: dns.kcs.find((x) => x.id === k)?.statement })) },
  blocks,
  focus: 2,
  selection: 'Read the name from right to left.',
  level: { self: 'some', state: 'learning' },
  mistakes: [{ mc: 'mc-root-knows-ip', statement: 'The root server returns the final IP address.', count: 2, confident: 1 }],
  ...extra,
});

const health = (o = {}) => ({
  providers: {
    claude: { connected: true, models: [{ id: 'opus', resolved: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', efforts: ['low'] }], defaultModel: 'opus', quota: null, ...o.claude },
    codex: { connected: true, models: [{ id: 'gpt-6.1-sol', label: 'GPT-6.1-Sol', efforts: ['low', 'medium'] }], defaultModel: 'gpt-6.1-sol', quota: null, ...o.codex },
  },
});

test('blockText turns every lesson block type into plain text, without check answers', () => {
  const check = blocks.find((b) => b.type === 'check');
  const t = blockText(check);
  assert.match(t, /^Check: /);
  assert.ok(check.question.options.every((o) => t.includes(`(${o.id})`)));
  assert.doesNotMatch(t, /correct|why_md/);
  assert.match(blockText({ type: 'worked_example', title: 'Two lookups', problem_md: 'Count the queries.', steps: [{ md: 'Root, TLD, authoritative.' }], answer_md: '3' }), /^Worked example: .+\n.+\n1\. /);
  assert.match(blockText({ type: 'code', lang: 'py', code: 'x = 1' }), /```py\nx = 1\n```/);
  assert.equal(blockText({ type: 'unknown' }), '');
});

test('blockText reads the flow lesson blocks: a titled step, a turn, the points to remember', () => {
  assert.equal(blockText({ type: 'prose', title: 'The first read misses', md: 'The cache starts empty.' }), 'The first read misses\nThe cache starts empty.');
  assert.equal(blockText({ type: 'prose', md: 'Plain.' }), 'Plain.');
  const turn = { type: 'turn', id: 'tn-x', form: 'pick', step_title: 'Spot the misses', prompt_md: 'Which reads miss?', spec: { options: [{ id: 'a', md: 'The first', correct: true, why_md: 'Nothing is cached yet.' }, { id: 'b', md: 'The second', why_md: 'It finds the copy.' }] }, explain_md: 'Only first reads miss.' };
  const t = blockText(turn);
  assert.match(t, /^Spot the misses\nYour turn: Which reads miss\?\n\(a\) The first\n\(b\) The second\nWhy: Only first reads miss\.$/);
  assert.doesNotMatch(t, /correct/);
  assert.equal(blockText({ type: 'remember', ask: 'Why?', points: ['One.', 'Two.'], pitfall: 'Careful.', formula: 'a = b' }), 'Before the recap: Why?\nTo remember:\n- One.\n- Two.\nPitfall: Careful.\nFormula: a = b');
  assert.match(blockText({ type: 'worked_example', step_title: 'What 99% buys', title: 'Two rates', problem_md: 'p', steps: [{ md: 's' }], answer_md: 'a' }), /^What 99% buys\nWorked example: Two rates/);
});

test('the context packet carries course, unit, topic, beat, blocks, selection, level and mistakes, and nothing item-shaped', () => {
  const p = packet();
  assert.equal(p.topic.title, dns.title);
  assert.equal(p.beat.id, 'b-lesson');
  assert.equal(p.unit.title, 'The request path');
  assert.equal(p.focus, 2);
  assert.ok(p.blocks.some((b) => b.i === 2 && /right to left/.test(b.text)));
  assert.deepEqual(p.kcs.map((k) => k.id), beat.kcs);
  assert.equal(p.mistakes[0].count, 2);
  assert.equal(isolationViolation(p), null);
  assert.ok(JSON.stringify(p).length < 16000, 'a beat fits in a small packet');
});

test('the packet keeps the blocks nearest the focus when a beat is over budget', () => {
  const big = Array.from({ length: 12 }, (_, i) => ({ type: 'prose', md: `${i}:${'x'.repeat(2000)}` }));
  const p = buildPacket({ blocks: big, focus: 9 });
  assert.ok(p.blocks.some((b) => b.i === 9));
  assert.ok(!p.blocks.some((b) => b.i === 0));
  assert.ok(p.omitted > 0);
});

test('exam isolation: an open attempt or any item field is a violation', () => {
  assert.match(isolationViolation({ checkOpen: true }), /attempt is open/);
  assert.match(isolationViolation({ isolated: true }), /attempt is open/);
  assert.match(isolationViolation({ item: 'sd-dns/test-a-1' }), /item data \(item\)/);
  assert.match(isolationViolation({ attempt: 'p-1' }), /item data \(attempt\)/);
  assert.equal(isolationViolation({ item: null, topic: 'sd-dns' }), null);
});

test('status: one provider at a time, never switched silently', () => {
  const s = { tutor: 'claude-code', tutor_models: {}, tutor_efforts: {} };
  assert.equal(tutorStatus({ bridge: null, health: null, settings: s }).chip, 'Tutor: Claude · not running');
  const live = tutorStatus({ bridge: {}, health: health(), settings: s });
  assert.equal(live.chip, 'Tutor: Claude · Opus 5.5 · live');
  assert.equal(live.switchTo, null);
  const down = tutorStatus({ bridge: {}, health: health({ claude: { connected: false } }), settings: s });
  assert.equal(down.state, 'not-connected');
  assert.equal(down.provider, 'claude', 'the selection stays on Claude');
  assert.equal(down.live, false);
  assert.equal(down.switchTo, 'codex', 'a one-click switch is offered, not taken');
  assert.equal(down.chip, 'Claude not connected — run `claude`, then `/login`');
  const out = tutorStatus({ bridge: {}, health: health({ claude: { quota: { resetsAt: 5000 } } }), settings: s, t: 1000 });
  assert.equal(out.state, 'quota');
  assert.equal(out.resetsAt, 5000);
  assert.equal(out.switchTo, 'codex');
  assert.equal(tutorStatus({ bridge: {}, health: health({ claude: { quota: { resetsAt: 500 } } }), settings: s, t: 1000 }).state, 'live', 'a passed reset is live again');
  const both = tutorStatus({ bridge: {}, health: health({ claude: { connected: false }, codex: { connected: false } }), settings: s });
  assert.equal(both.switchTo, null);
  const codex = tutorStatus({ bridge: {}, health: health({ codex: { connected: false } }), settings: { tutor: 'codex' } });
  assert.equal(codex.chip, 'Codex not connected — run `codex login`');
  const picked = tutorStatus({ bridge: {}, health: health(), settings: { ...s, tutor_models: { claude: 'sonnet' }, tutor_efforts: { claude: 'low' } } });
  assert.equal(picked.chip, 'Tutor: Claude · Sonnet 5.5 · live');
  assert.equal(picked.effort, 'low');
  assert.equal(live.effort, 'high', 'no saved effort means high, never "default"');
});

test('effort levels are the ones the installed SDKs and CLIs accept, per provider; ultrathink is not an effort', () => {
  const sdk = readFileSync(new URL('../../node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts', import.meta.url), 'utf8');
  const claudeLevels = /export declare type EffortLevel = ([^;]+);/.exec(sdk)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1));
  assert.deepEqual(EFFORTS.claude, claudeLevels);
  assert.ok(!claudeLevels.includes('ultrathink'), 'the Agent SDK has no ultrathink effort (it is a prompt keyword)');
  const codexSdk = readFileSync(new URL('../../node_modules/@openai/codex-sdk/dist/index.d.ts', import.meta.url), 'utf8');
  const codexLevels = /type ModelReasoningEffort = ([^;]+);/.exec(codexSdk)[1].match(/"([a-z]+)"/g).map((x) => x.slice(1, -1));
  for (const e of EFFORTS.codex) assert.ok(codexLevels.includes(e), `the Codex SDK takes ${e}`);
  assert.deepEqual(EFFORTS.codex, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], 'the levels codex-cli 0.170.0 lists for its models (minimal and persistent are in the type but no model offers them)');
});

test('the effort shown and sent is the saved level when the model has it, else the nearest level below; a model without levels gets none', () => {
  const h = { providers: {
    claude: { connected: true, defaultModel: 'opus', models: [{ id: 'opus', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { id: 'claude-opus-4-6', efforts: ['low', 'medium', 'high', 'max'] }, { id: 'claude-haiku-4-5', efforts: [] }] },
    codex: { connected: true, defaultModel: 'gpt-6.2-sol', models: [{ id: 'gpt-6.2-sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }, { id: 'gpt-6-luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }] },
  } };
  assert.deepEqual(effortsOf(h, 'claude', 'claude-opus-4-6'), ['low', 'medium', 'high', 'max']);
  assert.deepEqual(effortsOf(h, 'codex', null), ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
  assert.deepEqual(effortsOf({ providers: { claude: { models: [{ id: 'x', efforts: ['low', 'ultrathink', 'high'] }], defaultModel: 'x' } } }, 'claude', null), ['low', 'high'], 'a level the SDK does not take is never offered');
  assert.equal(effortFor(h, 'claude', null, {}), 'high');
  assert.equal(effortFor(h, 'claude', 'claude-opus-4-6', { tutor_efforts: { claude: 'xhigh' } }), 'high');
  assert.equal(effortFor(h, 'codex', 'gpt-6-luna', { tutor_efforts: { codex: 'ultra' } }), 'max');
  assert.equal(effortFor(h, 'claude', 'claude-haiku-4-5', {}), null);
  assert.equal(effortFor(null, 'codex', null, { tutor_efforts: { codex: 'ultra' } }), 'ultra', 'offline: the saved level');
  assert.equal(clampEffort(['medium', 'high'], 'low'), 'medium');
  assert.deepEqual(migrateEfforts({ claude: null, codex: 'default' }), { claude: 'high', codex: 'high' }, 'a saved "default" becomes high');
  assert.deepEqual(migrateEfforts({ claude: 'max', codex: 'ultra' }), { claude: 'max', codex: 'ultra' });
  assert.deepEqual(migrateEfforts(undefined), { claude: 'high', codex: 'high' });
});

test('provider settings map both ways and the default model label comes from the CLI default', () => {
  assert.equal(providerOf({ tutor: 'claude-code' }), 'claude');
  assert.equal(providerOf({ tutor: 'codex' }), 'codex');
  assert.equal(tutorSetting('claude'), 'claude-code');
  assert.equal(modelLabel(health(), 'claude', null), 'Opus 5.5');
  assert.equal(modelLabel(health(), 'claude', 'claude-opus-5-5'), 'Opus 5.5');
});

test('the patch output schema is strict-mode ready: every object closed and fully required', () => {
  const walk = (s) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === 'array') walk(s.items);
  };
  const s = patchSchema(['kc-dns-resolution']);
  walk(s);
  assert.deepEqual(s.properties.check.properties.kcs.items.enum, ['kc-dns-resolution']);
});

const good = {
  kind: 'zoom-in',
  title: 'Why the root server only points the way',
  md: ['The root server answers with a **referral**, not an address.', 'It names the `.example` servers and stops there.'],
  check: { prompt_md: 'What does a root server return for `www.stubwhistle.example`?', options: [{ id: 'a', md: 'The IP of www.stubwhistle.example', correct: false, why_md: 'Only the authoritative server has it.' }, { id: 'b', md: 'A referral to the .com TLD servers', correct: true, why_md: 'Root servers delegate.' }, { id: 'c', md: 'Nothing', correct: false, why_md: 'It always answers.' }], kcs: ['kc-dns-resolution'], difficulty: 2 },
};

test('a provider answer becomes a schema-valid block_bridge; broken answers are named, not inserted', () => {
  const validate = bridgeValidator();
  const anchor = { topic: 'sd-dns', layer: 'p1', beat: 'b-resolution', after_block: 2, quote: 'Read the name from right to left.' };
  assert.deepEqual(bridgeProblems(good, ['kc-dns-resolution']), []);
  const block = assembleBridge({ out: good, anchor, doubt: 'doubt-1', n: 3, agent: 'Claude claude-opus-5-5 via local bridge', created: '2026-11-18T00:00:00.000Z' });
  assert.ok(validate(block), JSON.stringify(validate.errors));
  assert.match(block.id, /^br-3-why-the-root-server-only/);
  assert.equal(block.verify.id, `q-${block.id}`);
  assert.equal(block.provenance.mocked, false);
  assert.equal(block.verify.options.filter((o) => o.correct).length, 1);
  const two = { ...good, check: { ...good.check, options: good.check.options.map((o) => ({ ...o, correct: true })) } };
  assert.match(bridgeProblems(two, ['kc-dns-resolution']).join(), /exactly one correct/);
  assert.match(bridgeProblems({ ...good, kind: 'essay' }, ['kc-dns-resolution']).join(), /kind/);
  assert.match(bridgeProblems({ ...good, check: { ...good.check, kcs: ['kc-made-up'] } }, ['kc-dns-resolution']).join(), /unknown knowledge components/);
  assert.deepEqual(bridgeProblems(null), ['no JSON object came back']);
});

test('diagrams split out of the answer; disagreements are detected; usage sums', () => {
  const parts = splitDiagrams('Intro\n\n```mermaid\nflowchart TD\n  A["Laptop"] --> B["Resolver"]\n```\n\nAfter');
  assert.deepEqual(parts.map((p) => p.kind), ['md', 'mermaid', 'md']);
  assert.match(parts[1].text, /^flowchart TD/);
  assert.ok(disagrees('**Disagreement with the lesson:** TTL is per record.'));
  assert.ok(!disagrees('The lesson is right.'));
  assert.deepEqual(sumUsage({ input: 1, output: 2 }, { input: 3, output: 4, cache_read: 5 }), { input: 4, output: 6, cache_read: 5 });
});

test('recent mistakes come from the ledger for this topic only, newest first, open only', () => {
  const ledger = {
    a: { key: 'a', mc: 'mc-root-knows-ip', topic: 'sd-dns', count: 2, confident: 1, last: 5, status: 'active', items: [] },
    b: { key: 'b', mc: null, topic: 'sd-dns', count: 1, last: 9, status: 'active', items: [{ detail: 'missed a TTL check' }] },
    c: { key: 'c', mc: 'mc-x', topic: 'sd-http', count: 4, last: 10, status: 'active', items: [] },
    d: { key: 'd', mc: 'mc-y', topic: 'sd-dns', count: 1, last: 11, status: 'resolved', items: [] },
  };
  const out = recentMistakes(ledger, 'sd-dns', (m) => m.mc && 'The root server returns the final IP.');
  assert.deepEqual(out.map((m) => m.statement), ['missed a TTL check', 'The root server returns the final IP.']);
});
