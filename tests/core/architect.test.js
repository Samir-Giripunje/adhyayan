import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { architect, stagePrechecks, atlasStub, jobSchemas, outputValidator } from '../../tools/architect.mjs';
import { bundle, promptFor, CLAUDE_FLAGS, CODEX_FLAGS } from '../../tools/agent.mjs';
import { validator } from '../../tools/node.mjs';
import { tmp } from '../tmp.js';

const node = (id, type, label, y) => ({ id, type, position: { x: 0, y }, width: 100, height: 40, data: { label } });
const ROADMAP = JSON.stringify({ title: { page: 'Widgets' }, nodes: [node('a', 'topic', 'Gears', 0), node('b', 'topic', 'Springs', 100), node('c', 'topic', 'Levers', 200)], edges: [] });
const MD = '# W\n## Gears\n## Springs\n## Levers\n';
const fetchText = async (url) => (url.includes('roadmap.sh/widgets.json') ? { ok: true, status: 200, text: ROADMAP } : url.includes('readme') ? { ok: true, status: 200, text: MD } : { ok: false, status: 404, text: '' });

const kc = (id) => ({ id: `kc-${id}`, statement: `The ${id} rule holds.` });
const topic = (id, n, extra = {}) => ({
  id: `wd-${id}`, title: id, size: 'standard', est_min: 20, section: 'basics', mode_hint: 'quiz', kcs: [kc(`${id}-1`), kc(`${id}-2`)],
  serves: [{ outcome: 'o1', reason: 'needed' }], requires: [], suggests: [], confusable_with: [], introduces: [id], uses: [],
  sources: [{ source: 'roadmap-widgets', entry: `${id}s/${id}s` }, { source: 'wd-readme', entry: `${id}s/${id}s` }],
  problem_ideas: [1, 2, 3, 4, 5, 6].map((i) => `${id} idea ${i}`), depth_threads: [], lens: { score: 0.8, reason: 'core' }, ...extra,
});
const PASS = (broken) => ({
  stage: { id: 'wd-p1', title: 'Widgets', outcome: ['o1', 'o2', 'o3'], assumes: [], provides: ['gear'] },
  sections: [{ id: 'basics', title: 'Basics', rank: 1 }],
  topics: [topic('gear', 1, { serves: [{ outcome: 'o1', reason: 'r' }, { outcome: 'o3', reason: 'r' }] }), topic('spring', 2, { serves: [{ outcome: 'o2', reason: 'r' }], uses: broken ? ['torque'] : ['gear'], requires: [{ topic: 'wd-gear', reason: 'springs drive gears' }] }), topic('lever', 3)],
  groups: {},
});

function fakeAgent(vendor, script) {
  const calls = [];
  return { vendor, calls, async run(job) { calls.push({ job: job.id, mode: job.mode, usage: { input: 10, cache_read: 0, cache_write: 0, output: 5 } }); return script(job, calls.filter((c) => c.mode === job.mode).length); } };
}

const AGENT = (job, n) => {
  if (job.mode === 'propose') return { urls: [{ id: 'wd-readme', kind: 'docs', ref: 'https://x/readme', why: 'second source' }, { id: 'gone', kind: 'docs', ref: 'https://x/404', why: 'missing' }] };
  if (job.mode === 'map') return { items: ['gear', 'spring', 'lever'].map((x) => ({ id: x, title: x, aliases: [], refs: [{ source: 'roadmap-widgets', section: `${x}s`, entry: `${x}s` }, { source: 'nope', section: 'a', entry: 'b' }] })) };
  if (job.mode === 'course') return { course_pass: { course: { id: 'widgets', title: 'Widgets', archetype: 'concept', unit_prefix: 'wd', first_unit: 1 }, outcomes: ['o1', 'o2', 'o3'].map((id) => ({ id, text: `do ${id}`, observable: `a ${id}` })), exclusions: [], stages: [{ id: 'wd-p1', title: 'Widgets', outcome: ['o1', 'o2', 'o3'], assumes: [], provides: ['gear'], topic_estimate: 3 }] }, fork: null };
  if (job.mode === 'stage') return PASS(true);
  if (job.mode === 'patch') {
    assert.ok(job.input.failures.some((f) => f.lint === 'L6') || job.input.findings.length);
    assert.deepEqual(job.input.topics.map((t) => t.id), job.input.editable, 'a patch sees only the topics it may change');
    const fixed = PASS(false).topics.map((t) => (t.id === 'wd-lever' && job.input.findings.length ? { ...t, serves: [{ outcome: 'o2', reason: 'fixed' }] } : t));
    return { topics: fixed.filter((t) => job.input.editable.includes(t.id)), remove: [] };
  }
  throw new Error(job.mode);
};
const CRITIC = (job, n) => ({ items: n === 1 ? [{ id: 'f1', severity: 'blocking', rule: '', target: 'wd-lever', claim: 'serves the wrong outcome', evidence_source: '', evidence_quote: '', fix: 'serve o2' }, { id: 'f2', severity: 'warn', rule: 'L19', target: 'wd-gear', claim: 'title', evidence_source: 'roadmap-widgets', evidence_quote: 'Gears', fix: 'rename' }] : [] });

test('architect: scout pins fetched sources only, lint failures go back to the stage, critic findings go back once, then it is clean', async () => {
  const dir = tmp('adhy-arch-');
  try {
    const agent = fakeAgent('claude', AGENT), critic = fakeAgent('codex', CRITIC);
    const r = await architect({ goal: 'Widgets (interview-focused)', agent, critic, fetchText, outDir: dir, writeAtlas: false });
    assert.deepEqual(r.sources.entries.map((s) => s.id), ['roadmap-widgets', 'wd-readme']);
    assert.equal(r.report.scout.dropped_refs.length, 3);
    assert.deepEqual(r.candidates.items.map((c) => c.spine), [1, 1, 1]);
    assert.equal(r.intent.chips.target, 'interview');
    assert.deepEqual(r.report.rounds.map((x) => `${x.kind}:${x.blocking}`), ['compile:1', 'compile:0', 'critic:1', 'compile:0', 'critic:0']);
    assert.deepEqual(agent.calls.filter((c) => c.mode === 'patch').map((c) => c.job), ['patch-wd-p1-1', 'patch-wd-p1-3'], 'the L6 failure and the critic finding each became a patch, not a stage repair');
    assert.equal(r.report.gap, null);
    assert.deepEqual(r.report.schema_errors, []);
    assert.equal(r.passes[0].topics.find((t) => t.id === 'wd-lever').serves[0].outcome, 'o2');
    const f1 = JSON.parse(readFileSync(join(dir, 'findings', '1.json'), 'utf8'));
    assert.deepEqual(validator()('findings', f1), []);
    assert.equal(f1.reviewer.vendor, 'codex');
    for (const f of ['intent.json', 'sources.json', 'candidates.json', 'course-pass.json', 'architect/wd-p1.json', 'course.json', 'sketch.json', 'units/wd-u1-basics.json', 'runs/architect-1.json']) assert.ok(existsSync(join(dir, f)), f);
    assert.deepEqual(r.report.tokens, { input: 80, cache_read: 0, cache_write: 0, output: 40 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('architect: lint failures that survive the repair rounds are kept and recorded, not fatal; a dangling prerequisite is dropped; only a real blocker fails', async () => {
  const dir = tmp('adhy-arch-');
  try {
    const patchOf = (pass) => (job) => ({ topics: pass.topics.filter((t) => job.input.editable.includes(t.id)), remove: [] });
    const stubborn = (job, n) => (job.mode === 'patch' ? patchOf(PASS(true))(job) : AGENT(job, n));
    const r = await architect({ goal: 'Widgets', agent: fakeAgent('claude', stubborn), critic: null, fetchText, outDir: dir, writeAtlas: false, maxLintRounds: 1 });
    assert.equal(r.report.outcome, 'ready');
    assert.equal(r.report.gap, null);
    assert.deepEqual(r.report.accepted.lints.map((f) => `${f.id}:${f.target}`), ['L6:wd-spring']);
    assert.ok(existsSync(join(dir, 'course.json')));
    const haunted = { ...PASS(false), topics: PASS(false).topics.map((t) => (t.id === 'wd-lever' ? { ...t, requires: [{ topic: 'wd-ghost', reason: 'r' }] } : t)) };
    const ghost = (job, n) => (job.mode === 'stage' ? haunted : job.mode === 'patch' ? patchOf(haunted)(job) : AGENT(job, n));
    const g = await architect({ goal: 'Widgets', agent: fakeAgent('claude', ghost), critic: null, fetchText, outDir: dir, writeAtlas: false, maxLintRounds: 1 });
    assert.equal(g.report.outcome, 'ready');
    assert.deepEqual(g.report.accepted.dropped_requires, [{ topic: 'wd-lever', requires: 'wd-ghost' }]);
    assert.deepEqual(g.passes[0].topics.find((t) => t.id === 'wd-lever').requires, []);
    const dup = (job, n) => (job.mode === 'stage' ? { ...PASS(false), topics: [...PASS(false).topics, PASS(false).topics[0]] } : AGENT(job, n));
    const d = await architect({ goal: 'Widgets', agent: fakeAgent('claude', dup), critic: null, fetchText, outDir: dir, writeAtlas: false, maxLintRounds: 1 });
    assert.equal(d.report.outcome, 'ready', 'a topic two passes both made is merged, not fatal');
    assert.deepEqual(d.passes[0].topics.map((t) => t.id), ['wd-gear', 'wd-spring', 'wd-lever']);
    assert.deepEqual(d.report.reconciled.map((c) => c.kind), ['duplicate']);
    const loop = { ...PASS(false), topics: PASS(false).topics.map((t) => (t.id === 'wd-gear' ? { ...t, requires: [{ topic: 'wd-spring', reason: 'loop' }] } : t)) };
    const cyc = (job, n) => (job.mode === 'stage' ? loop : job.mode === 'patch' ? patchOf(loop)(job) : AGENT(job, n));
    const c = await architect({ goal: 'Widgets', agent: fakeAgent('claude', cyc), critic: null, fetchText, outDir: dir, writeAtlas: false, maxLintRounds: 1 });
    assert.equal(c.report.outcome, 'failed', 'a cycle that survives its patch is still a real blocker');
    assert.equal(c.report.gap.kind, 'lints');
    assert.deepEqual(c.report.gap.failures.map((f) => [f.id, f.message]), [['L1', 'requires cycle wd-gear → wd-spring → wd-gear']]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stage prechecks: prefixes, duplicate ids, dangling requires, unprovided terms and bad citations', () => {
  const sources = { entries: [{ id: 'roadmap-widgets', kind: 'roadmap.sh', ref: 'x', fetched: '2026-11-17', sha256: 'a'.repeat(64), sections: [{ id: 'gears', title: 'Gears', order: 1, entries: [{ id: 'gears', title: 'Gears' }] }] }] };
  const bad = { ...PASS(false), stage: { ...PASS(false).stage, provides: ['gear', 'cam'] }, topics: [topic('gear', 1, { id: 'xx-gear' }), topic('spring', 2, { requires: [{ topic: 'wd-ghost', reason: 'r' }], kcs: [kc('gear-1'), kc('s')] })] };
  const cp = { stages: [{ id: 'wd-p1', provides: ['gear', 'cam'] }] };
  const msgs = stagePrechecks([bad], cp, sources, 'wd').map((f) => f.message);
  assert.ok(msgs.includes('topic id must start with "wd-"'));
  assert.ok(msgs.some((m) => m.startsWith('duplicate KC id kc-gear-1')));
  assert.ok(msgs.includes('requires wd-ghost, which is neither in this stage nor an earlier one'));
  assert.ok(msgs.includes('provides "cam" but no topic introduces it'));
  assert.ok(msgs.includes('cites unknown source wd-readme'));
});

test('atlas stubs validate as stub topics; job schemas are self-contained; the CLI flags match the spec', () => {
  assert.deepEqual(validator()('topic', atlasStub(topic('gear', 1))), []);
  for (const [name, s] of Object.entries(jobSchemas())) assert.doesNotMatch(JSON.stringify(s), /\$ref/, name);
  assert.deepEqual(bundle({ $ref: 'defs.json#/$defs/Mode' }), { enum: ['code', 'prediction', 'quiz'] });
  const cp = jobSchemas().course.properties.course_pass;
  assert.ok(cp.properties.course.properties.title, 'a property named "title" survives bundling');
  assert.ok(cp.properties.course.required.includes('title'));
  assert.ok(!('title' in jobSchemas().stage), 'the schema-level title annotation is dropped');
  assert.match(promptFor({ mode: 'stage', input: { a: 1 } }), /Mode: stage[\s\S]*"a": 1/);
  assert.deepEqual(CLAUDE_FLAGS.slice(0, 5), ['-p', '--safe-mode', '--tools', '', '--no-session-persistence']);
  assert.deepEqual(CODEX_FLAGS.slice(0, 5), ['exec', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check']);
  const v = outputValidator();
  assert.ok(v({ mode: 'stage' }, { stage: {} }).length > 0);
});

test('I13: each stage pass gets only its slice of the sources and candidates; repairs run in parallel (≤ 4)', async () => {
  const { stageContext, limit, measureStageInputs } = await import('../../tools/architect.mjs');
  const { sliceSources, sourceDigest } = await import('../../app/core/scout.js');
  const { skillText } = await import('../../tools/agent.mjs');
  const { at, readJson } = await import('../../tools/node.mjs');
  const dir = at('courses', 'system-design');
  const cp = readJson(join(dir, 'course-pass.json')), sources = readJson(join(dir, 'sources.json')), candidates = readJson(join(dir, 'candidates.json'));
  const caching = cp.stages.find((s) => s.id === 'sd-p4');
  const sliced = sliceSources(sources, caching, cp);
  assert.ok(sliced.entries.find((s) => s.id === 'roadmap-system-design').sections.some((s) => s.title === 'Caching'));
  assert.ok(sliced.entries.find((s) => s.id === 'sd-primer').sections.some((s) => s.title === 'Cache'));
  const book = sliced.entries.find((s) => s.id === 'karan-sd');
  assert.equal(book.sliced_from, 248);
  assert.ok(book.sections.length <= 24);
  const full = stageContext({ intent: {}, coursePass: cp, sources, candidates }, caching, { slice: false });
  const part = stageContext({ intent: {}, coursePass: cp, sources, candidates }, caching, { slice: true });
  assert.ok(JSON.stringify(part).length < 0.5 * JSON.stringify(full).length);
  assert.equal(JSON.stringify(sourceDigest(sources, { maxEntries: 60 })), JSON.stringify(full.sources), 'slice: false is step 3 unchanged');
  const rows = measureStageInputs(dir, { skill: skillText('adhy-architect'), schema: jobSchemas().stage, promptFor });
  assert.equal(rows.length, 8);
  assert.ok(rows.every((r) => r.sliced < 0.6 * r.full), JSON.stringify(rows));
  let live = 0, max = 0;
  const tasks = Array.from({ length: 7 }, () => async () => { live++; max = Math.max(max, live); await new Promise((r) => setTimeout(r, 15)); live--; return 1; });
  assert.deepEqual(await limit(4, tasks), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(max, 4, 'seven repairs run four at a time');
});

test('a topic may require up to five topics, and every edge keeps its reason', () => {
  const v = validator();
  const reqs = (n) => Array.from({ length: n }, (_, i) => ({ topic: `wd-pre-${i + 1}`, reason: `needs pre ${i + 1}` }));
  const pass = (r) => ({ ...PASS(false), topics: PASS(false).topics.map((t) => (t.id === 'wd-lever' ? { ...t, requires: r } : t)) });
  assert.deepEqual(v('architect', pass(reqs(5))), []);
  assert.ok(v('architect', pass(reqs(6))).some((m) => /requires.*(more than 5|maxItems)/i.test(m)), 'six is too many');
  assert.ok(v('architect', pass([{ topic: 'wd-gear' }])).length > 0, 'an edge with no reason is refused');
  assert.ok(v('architect', pass([{ topic: 'wd-gear', reason: '' }])).length > 0, 'an empty reason is refused');
  const stub = atlasStub(topic('lever', 3, { requires: reqs(5) }));
  assert.deepEqual(stub.requires, ['wd-pre-1', 'wd-pre-2', 'wd-pre-3', 'wd-pre-4', 'wd-pre-5']);
  assert.deepEqual(v('topic', stub), []);
  assert.ok(v('topic', { ...stub, requires: [...stub.requires, 'wd-pre-6'] }).length > 0);
  assert.equal(jobSchemas().stage.properties.topics.items.properties.requires.maxItems, 5, 'the architect is told five');
});

test('app batch 5 item 14: the architect record allows up to 6 KCs a topic, as the topic file does', () => {
  const v = outputValidator();
  const kcsOf = (n) => Array.from({ length: n }, (_, i) => kc(`six-${i + 1}`));
  const pass = (n) => ({ ...PASS(false), topics: PASS(false).topics.map((t) => (t.id === 'wd-gear' ? { ...t, kcs: kcsOf(n) } : t)) });
  assert.deepEqual(v({ mode: 'stage' }, pass(6)), [], 'six KCs are accepted');
  assert.ok(v({ mode: 'stage' }, pass(7)).length > 0, 'seven are refused');
  assert.ok(v({ mode: 'stage' }, pass(0)).length > 0, 'none is refused');
  assert.equal(jobSchemas().stage.properties.topics.items.properties.kcs.maxItems, 6, 'the architect is told six');
  assert.deepEqual(validator()('topic', atlasStub(topic('gear', 1, { kcs: kcsOf(6) }))), [], 'a stub with six KCs is a valid topic file');
  assert.ok(validator()('topic', atlasStub(topic('gear', 1, { kcs: kcsOf(7) }))).length > 0, 'seven KCs are never a valid topic');
});
