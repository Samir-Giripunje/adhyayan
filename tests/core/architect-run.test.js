import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { at, readJson, loadCourseBundle, schemaChecks, validator } from '../../tools/node.mjs';
import { lint, blocking } from '../../app/core/lint.js';
import { compile, canonicalJson } from '../../app/core/compile.js';
import { readCompileInputs } from '../../tools/node.mjs';

const ID = 'system-design';

test('step 3 exit: the System design skeleton is saved, schema-valid and has 0 blocking phase-S lints', () => {
  const b = loadCourseBundle(ID);
  assert.deepEqual(schemaChecks(b).filter((s) => s.errors.length), []);
  assert.deepEqual(blocking(lint(b, { phases: ['S'] })), []);
  assert.ok(readJson(at('courses', 'index.json')).courses.includes(ID));
  assert.equal(b.course.scope_class, 'field');
  assert.equal(b.course.goal.target, 'interview');
  assert.equal(b.course.goal.fork.chosen, b.intent.fork.chosen);
  assert.equal(Object.keys(b.course.placements).length, b.architect.reduce((a, p) => a + p.topics.length, 0));
});

test('the committed course.json is exactly what `adhy compile` produces from the committed inputs', () => {
  const dir = at('courses', ID);
  const out = compile(readCompileInputs(dir));
  const committed = readJson(`${dir}/course.json`);
  assert.equal(canonicalJson({ ...out.course, resolution: committed.resolution }), canonicalJson(committed));
  for (const [u, unit] of Object.entries(out.units)) {
    const file = readJson(`${dir}/units/${u}.json`);
    if (committed.resolution.written.includes(u)) for (const k of ['id', 'title', 'topics', 'halfway_after']) assert.deepEqual(file[k], unit[k], `${u}.${k}`);
    else assert.equal(canonicalJson(unit), canonicalJson(file), u);
  }
});

test('every placed topic outside the written units is still a validating stub; written units hold content', () => {
  const course = readJson(at('courses', ID, 'course.json'));
  const v = validator();
  const written = new Set(Object.keys(course.placements).filter((t) => course.resolution.written.includes(course.placements[t].unit)));
  for (const id of Object.keys(course.placements)) {
    const t = readJson(at('atlas', 'topics', id, 'topic.json'));
    assert.deepEqual(v('topic', t), [], id);
    if (written.has(id)) continue;
    assert.equal(t.status, 'stub', id);
    assert.deepEqual(v('topic', t), [], id);
    assert.deepEqual(readJson(at('atlas', 'topics', id, 'items.json')), [], id);
    assert.ok(existsSync(at('atlas', 'topics', id, 'sealed', 'A.json')) && existsSync(at('atlas', 'topics', id, 'sealed', 'B.json')), id);
  }
});

test('the run left an honest record: tokens per call, critic findings and the remaining gap', () => {
  const run = readJson(at('courses', ID, 'runs', 'architect-1.json'));
  assert.ok(run.calls.every((c) => c.cached || (c.usage && c.model)));
  assert.ok(run.tokens.output > 0);
  assert.equal(run.critic, 'codex');
  const findings = [1, 2].map((n) => readJson(at('courses', ID, 'findings', `${n}.json`)));
  for (const f of findings) assert.deepEqual(validator()('findings', f), []);
  assert.equal(run.gap.kind, 'critic');
  assert.equal(run.gap.findings.length, findings[1].items.filter((x) => x.severity === 'blocking').length);
});

test('edge precision: 20 hand-labelled requires edges, all present in the skeleton', () => {
  const labels = readJson(at('courses', ID, 'runs', 'edge-labels.json'));
  const passes = loadCourseBundle(ID).architect;
  const edges = new Set(passes.flatMap((p) => p.topics.flatMap((t) => t.requires.map((r) => `${r.topic}>${t.id}`))));
  assert.equal(labels.edges.length, 20);
  for (const e of labels.edges) assert.ok(edges.has(`${e.from}>${e.to}`), `${e.from} → ${e.to}`);
  assert.equal(labels.precision, labels.edges.filter((e) => e.label).length / 20);
  assert.equal(labels.precision, 0.85);
});
