import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { architect, stagePrechecks, atlasStub, jobSchemas, outputValidator } from '../../tools/architect.mjs';
import { bundle, promptFor, CLAUDE_FLAGS, CODEX_FLAGS } from '../../tools/agent.mjs';
import { validator } from '../../tools/node.mjs';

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
  if (job.mode === 'repair') { assert.ok(job.input.failures.some((f) => f.lint === 'L6') || job.input.findings.length); return { ...PASS(false), topics: PASS(false).topics.map((t) => (t.id === 'wd-lever' && job.input.findings.length ? { ...t, serves: [{ outcome: 'o2', reason: 'fixed' }] } : t)) }; }
  throw new Error(job.mode);
};
const CRITIC = (job, n) => ({ items: n === 1 ? [{ id: 'f1', severity: 'blocking', rule: '', target: 'wd-lever', claim: 'serves the wrong outcome', evidence_source: '', evidence_quote: '', fix: 'serve o2' }, { id: 'f2', severity: 'warn', rule: 'L19', target: 'wd-gear', claim: 'title', evidence_source: 'roadmap-widgets', evidence_quote: 'Gears', fix: 'rename' }] : [] });

test('architect: scout pins fetched sources only, lint failures go back to the stage, critic findings go back once, then it is clean', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'adhy-arch-'));
  try {
    const agent = fakeAgent('claude', AGENT), critic = fakeAgent('codex', CRITIC);
    const r = await architect({ goal: 'Widgets (interview-focused)', agent, critic, fetchText, outDir: dir, writeAtlas: false });
    assert.deepEqual(r.sources.entries.map((s) => s.id), ['roadmap-widgets', 'wd-readme']);
    assert.equal(r.report.scout.dropped_refs.length, 3);
    assert.deepEqual(r.candidates.items.map((c) => c.spine), [1, 1, 1]);
    assert.equal(r.intent.chips.target, 'interview');
    assert.deepEqual(r.report.rounds.map((x) => `${x.kind}:${x.blocking}`), ['compile:1', 'compile:0', 'critic:1', 'compile:0', 'critic:0']);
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

test('architect: blocking lints that survive the repair rounds become a visible gap list', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'adhy-arch-'));
  try {
    const stubborn = (job, n) => (job.mode === 'repair' ? PASS(true) : AGENT(job, n));
    const r = await architect({ goal: 'Widgets', agent: fakeAgent('claude', stubborn), critic: null, fetchText, outDir: dir, writeAtlas: false, maxLintRounds: 1 });
    assert.equal(r.report.gap.kind, 'lints');
    assert.deepEqual(r.report.gap.failures.map((f) => `${f.id}:${f.target}`), ['L6:wd-spring']);
    assert.ok(existsSync(join(dir, 'course.json')));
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
