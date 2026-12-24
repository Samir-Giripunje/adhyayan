import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { SCHEMA_NAMES, lint, blocking, LINTS, splitKept } from '../../app/core/lint.js';
import { validator, loadCourseBundle, schemaChecks, readJson, at, readCompileInputs, code } from '../../tools/node.mjs';
import { flowLesson } from '../content.mjs';

const v = validator();
const fixtures = readdirSync(code('tests', 'schemas'));

test('every schema has a valid and an invalid fixture', () => {
  for (const n of SCHEMA_NAMES.filter((x) => x !== 'defs')) {
    assert.ok(fixtures.includes(`${n}.valid.json`), `${n}.valid.json`);
    assert.ok(fixtures.includes(`${n}.invalid.json`), `${n}.invalid.json`);
  }
});

for (const n of SCHEMA_NAMES.filter((x) => x !== 'defs')) {
  test(`schema ${n}: valid fixture passes, invalid fixture fails`, () => {
    assert.deepEqual(v(n, readJson(code('tests', 'schemas', `${n}.valid.json`))), []);
    assert.ok(v(n, readJson(code('tests', 'schemas', `${n}.invalid.json`))).length > 0);
  });
}

test('status variants: a drafted unit must carry its drafted fields', () => {
  const stub = readJson(code('tests', 'schemas', 'unit.valid.json'));
  assert.deepEqual(v('unit', stub), []);
  assert.ok(v('unit', { ...stub, status: 'drafted' }).length > 0);
  const topic = readJson(code('tests', 'schemas', 'topic.valid.json'));
  assert.ok(v('topic', { ...topic, status: 'stocked' }).length > 0);
});

test('the 26 lints are registered with the phases of Appendix F.6', () => {
  assert.equal(Object.keys(LINTS).length, 26);
  const byPhase = (p) => Object.entries(LINTS).filter(([, x]) => x[0] === p).map(([id]) => id);
  assert.deepEqual(byPhase('U'), ['L4', 'L16', 'L22', 'L26']);
  assert.deepEqual(byPhase('T'), ['L7', 'L8', 'L18', 'L23']);
  assert.deepEqual(Object.entries(LINTS).filter(([, x]) => x[1] === 'warn').map(([id]) => id), ['L19', 'L20', 'L22', 'L24']);
});

test('embeddings validates: every file matches its schema and no lint blocks for its phase', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  assert.deepEqual(schemaChecks(b).filter((s) => s.errors.length), []);
  const r = lint(b);
  assert.deepEqual(blocking(r), []);
  const byId = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(byId.L4.detail, '100% × 3');
  assert.equal(byId.L10.detail, 'max 36 min');
  assert.equal(byId.L11.detail, '5/6/6 topics, 12/14/14 KCs');
  assert.equal(byId.L13.detail, 'o1 ← 1.2, 1.3; o2 ← 1.4, 1.5, 2.2, 2.3, 2.5, 2.6; o3 ← 1.1 (via 3.5), 2.4, 3.1, 3.3, 3.5; o4 ← 3.6');
  assert.equal(byId.L14.detail, 'none generated-only');
  assert.equal(byId.L16.result, 'pass');
  assert.equal(byId.L16.detail, '1 stocked unit(s)');
  assert.equal(byId.L22.detail, '26, 32, 28');
  for (const id of ['L7', 'L8', 'L18', 'L23']) assert.equal(byId[id].result, 'pass', id);
  assert.equal(byId.L7.detail, '5 stocked topic(s)');
});

test('a topic marked stocked before its stock exists fails the phase-T lints', () => {
  const b = loadCourseBundle('embeddings-semantic-search');
  const t = b.topics['emb-metrics'];
  b.topics['emb-metrics'] = { ...t, status: 'stocked' };
  const r = Object.fromEntries(lint(b, { phases: ['T'] }).map((x) => [x.id, x]));
  assert.equal(r.L7.result, 'fail');
  assert.equal(r.L8.result, 'fail');
  assert.equal(r.L18.result, 'pass');
  assert.equal(r.L23.result, 'pass');
});

const golden = () => {
  const inputs = readCompileInputs(code('tests', 'golden', 'embeddings'));
  return { course: structuredClone(readJson(code('tests', 'golden', 'embeddings', 'course.json'))), architect: structuredClone(inputs.architect) };
};
const topic = (b, id) => b.architect[0].topics.find((t) => t.id === id);

const PHASE_S_FAILURES = {
  L1: (b) => { topic(b, 'emb-features').requires.push({ topic: 'emb-cosine', reason: 'loop' }); },
  L2: (b) => { topic(b, 'emb-search').requires.push({ topic: 'emb-not-placed', reason: 'missing' }); },
  L3: (b) => { b.course.groups.g = { pick: 1, of: ['emb-ivf'], default: 'emb-hnsw' }; },
  L5: (b) => { topic(b, 'emb-ivf').problem_ideas = new Array(6).fill('Same idea'); },
  L6: (b) => { topic(b, 'emb-features').uses.push('reranker'); },
  L9: (b) => { b.course.committed_route.topics = Array.from({ length: 151 }, (_, i) => `t-${i}`); },
  L10: (b) => { topic(b, 'emb-keyword-gap').mode_hint = 'code'; },
  L11: (b) => { for (const id of ['emb-cosine', 'emb-model', 'emb-search']) b.course.placements[id].unit = 'emb-u2-retrieval'; },
  L12: (b) => { b.course.stages[0].units.push('u-x1', 'u-x2', 'u-x3', 'u-x4'); },
  L13: (b) => { topic(b, 'emb-pitfalls').serves = []; },
  L14: (b) => { topic(b, 'emb-hnsw').sources = []; },
  L15: (b) => { b.course.placements['emb-search'].why = { rule: 'score', score: 0.5, sources: [] }; },
  L17: (b) => { b.course.stages[0].exam = 'stage@1'; },
  L19: (b) => { topic(b, 'emb-model').est_min = 20; },
  L20: (b) => { b.course.sources = b.course.sources.slice(0, 1); },
  L21: (b) => { b.course.placements['emb-ivf'].status = 'claimed'; },
  // one sitting of twelve open-answer screens reads well over 25 minutes
  L24: (b) => { Object.assign(topic(b, 'emb-model'), { format: 'design-walkthrough', screens: Array.from({ length: 12 }, (_, i) => ({ id: `s-${i + 1}`, title: 'A screen', md: 'word '.repeat(120), turn: { type: 'turn', id: `tn-${i + 1}`, form: 'open', prompt_md: 'Why?', spec: {} } })) }); },
  L25: (b) => { b.architect[0].topics = b.architect[0].topics.filter((t) => t.id !== 'emb-features'); },
};

test('the golden embeddings course passes every phase-S lint before mutation', () => {
  for (const r of lint(golden(), { phases: ['S'] })) assert.equal(r.result, 'pass', `${r.id}: ${r.detail}`);
});

for (const [id, mutate] of Object.entries(PHASE_S_FAILURES)) {
  test(`phase-S failing fixture: ${id}`, () => {
    const b = golden();
    mutate(b);
    const r = lint(b, { phases: ['S'] }).find((x) => x.id === id);
    assert.equal(r.result, LINTS[id][1] === 'warn' ? 'warn' : 'fail', `${id}: ${r.detail}`);
    assert.ok(r.failures.length > 0);
  });
}

test('every phase-S lint has a failing fixture', () => {
  assert.deepEqual(Object.entries(LINTS).filter(([, x]) => x[0] === 'S').map(([id]) => id), Object.keys(PHASE_S_FAILURES));
});

test('a micro code topic fails L10 [Sol]', () => {
  const b = golden();
  topic(b, 'emb-exact-cost').mode_hint = 'code';
  const r = lint(b, { phases: ['S'] }).find((x) => x.id === 'L10');
  assert.equal(r.result, 'fail');
  assert.match(r.failures.map((f) => f.message).join(' '), /code mode on a micro topic/);
});

test('answer-first minutes: L10 accepts the v2 size norms (standard 6–12 min) and L19 accepts either norm', () => {
  const b = golden();
  const t = topic(b, 'emb-model');
  t.est_min = t.kcs.length === 3 ? 10 : 8;
  const r = lint(b, { phases: ['S'] });
  assert.equal(r.find((x) => x.id === 'L10').result, 'pass', JSON.stringify(r.find((x) => x.id === 'L10').failures));
  assert.equal(r.find((x) => x.id === 'L19').result, 'pass');
  t.est_min = 4;
  assert.equal(lint(b, { phases: ['S'] }).find((x) => x.id === 'L10').result, 'fail', 'below every norm');
});

test('lint failures a build kept and recorded do not count as blocking; anything not recorded still does', () => {
  const b = golden();
  b.course.committed_route.topics = Array.from({ length: 151 }, (_, i) => `t-${i}`);
  topic(b, 'emb-features').uses.push('reranker');
  const results = lint(b, { phases: ['S'] });
  const accepted = { lints: [{ id: 'L9', target: b.course.id, message: '151 committed > 150' }] };
  const { open, kept } = splitKept(results, accepted);
  assert.deepEqual(kept.map((r) => r.id), ['L9']);
  assert.deepEqual(open.map((r) => r.id), ['L6'], 'the unrecorded failure still blocks');
  assert.deepEqual(splitKept(results, null).open.map((r) => r.id), ['L6', 'L9']);
});


test('flow lessons: L19 also accepts the lesson\'s reading time plus its exit ticket, L7 needs an example or worked step, L18 lets vanished ids re-anchor', async () => {
  const { readingMinutes, EXIT_MIN } = await import('../../app/core/lesson.js');
  const b = loadCourseBundle('system-design');
  const id = 'sd-cache-basics';
  const t = flowLesson(); // the frozen flow lesson, whatever the content holds
  b.topics[id] = t;
  t.deeper = [{ title: 'A long aside', md: 'word '.repeat(1000) }];
  const flow = readingMinutes(t) + EXIT_MIN[t.size];
  assert.ok(Math.abs(flow - 10) > 2.5 && Math.abs(flow - 30) > 7.5, `${flow} fits neither the v1 nor the v2 norm`);
  const l19 = () => lint(b, { phases: ['S'] }).find((x) => x.id === 'L19').failures.filter((f) => f.target === id);
  t.est_min = flow;
  assert.deepEqual(l19(), [], 'within ±25% of the flow norm only');
  t.est_min = 21;
  assert.equal(l19()[0].message, `21 min vs norm 30 (v1) or 10 (v2) or ${flow} (flow: ${flow - 3} min to read + 3 min exit ticket)`);
  b.topics[id] = { ...t, status: 'stocked' };
  const l7 = () => lint(b, { phases: ['T'] }).find((x) => x.id === 'L7').failures.filter((f) => f.target.startsWith(id)).map((f) => f.message);
  assert.ok(!l7().includes('no worked example'), JSON.stringify(l7()));
  b.topics[id] = { ...t, status: 'stocked', flow: t.flow.filter((s) => !['example', 'worked'].includes(s.kind)) };
  assert.equal(l7().filter((m) => m === 'no worked example').length, t.kcs.length);
  b.anchors = [{ topic: id, block: `blk-${id}-03` }];
  const l18 = lint(b, { phases: ['T'] }).find((x) => x.id === 'L18');
  assert.equal(l18.result, 'pass');
  assert.match(l18.detail, /1 on rewritten flow lessons re-anchor when read/);
  b.anchors = [{ topic: id, block: `blk-${id}-f-05` }];
  assert.equal(lint(b, { phases: ['T'] }).find((x) => x.id === 'L18').result, 'pass', 'a first-flow positional id re-anchors too');
  for (const block of [`blk-${id}-gone-01`, `blk-${id}-recap-02`, `blk-${id}x-03`]) {
    b.anchors = [{ topic: id, block }];
    const r = lint(b, { phases: ['T'] }).find((x) => x.id === 'L18');
    assert.equal(r.result, 'fail', block);
    assert.match(r.failures[0].message, /references a missing block/);
  }
  b.anchors = [{ topic: id, block: `blk-${id}-03` }];
  b.topics[id] = { ...b.topics[id], flow: undefined };
  assert.equal(lint(b, { phases: ['T'] }).find((x) => x.id === 'L18').result, 'fail', 'any other lesson still needs its anchored blocks');
});

test('L10: a screen lesson (or a stub naming its format) has no minute cap and a big one may hold 4–6 KCs; a flow topic keeps 40 min and 4 KCs', () => {
  const kcs = (n) => Array.from({ length: n }, (_, i) => ({ id: `kc-big${i + 1}`, statement: `Claim ${i + 1}.` }));
  const run = (over) => { const b = golden(); Object.assign(topic(b, 'emb-model'), { size: 'big', ...over }); return lint(b, { phases: ['S'] }).find((x) => x.id === 'L10').failures.filter((f) => f.target === 'emb-model').map((f) => f.message); };
  assert.deepEqual(run({ format: 'design-walkthrough', kcs: kcs(6), est_min: 70 }), []);
  assert.deepEqual(run({ format: 'design-walkthrough', kcs: kcs(4), est_min: 45 }), []);
  assert.ok(run({ format: 'design-walkthrough', kcs: kcs(7), est_min: 45 }).includes('7 KCs'));
  const flow = run({ kcs: kcs(6), est_min: 70 });
  assert.ok(flow.includes('70 min > 40') && flow.includes('6 KCs'), flow.join(' | '));
  assert.deepEqual(run({ kcs: kcs(4), est_min: 14 }), []);
});

test('L24 also warns (never blocks) when a lesson is outside its format\'s usual screens or sittings (items 9 and 13)', () => {
  const b = golden();
  PHASE_S_FAILURES.L24(b);
  const t = topic(b, 'emb-model');
  t.format = 'clear-explanation'; // usually 2–6 screens in 1 sitting; the fixture has 12
  t.screens[6].sitting = { title: 'Later', recap_md: 'Last time.' };
  const r = lint(b, { phases: ['S'] }).find((x) => x.id === 'L24');
  assert.equal(r.result, 'warn');
  const msgs = r.failures.map((f) => f.message);
  assert.ok(msgs.some((m) => /^12 screens: a Clear explanation lesson usually has 2–6\. This is a warning, not a cap/.test(m)), msgs.join(' | '));
  assert.ok(msgs.some((m) => /^2 sittings: a Clear explanation lesson usually has at most 1\. This is a warning, not a cap/.test(m)), msgs.join(' | '));
  assert.equal(blocking([r]).length, 0);
});

test('L24 warns on a long sitting only, naming the sitting and its minutes', () => {
  const b = golden();
  PHASE_S_FAILURES.L24(b);
  const r = lint(b, { phases: ['S'] }).find((x) => x.id === 'L24');
  assert.equal(r.result, 'warn');
  assert.match(r.failures[0].message, /^sitting 1 reads about \d+ min \(12 screens\), over 25: add a sitting break$/);
  assert.equal(blocking([r]).length, 0);
});

test('L25: a placed topic without a stage-plan entry is reported, written or not', () => {
  const id = 'embeddings-semantic-search';
  const root = new URL('../fixtures/content/', import.meta.url);
  const j = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
  const course = j(`courses/${id}/course.json`);
  const architect = course.stages.map((s) => j(`courses/${id}/architect/${s.id}.json`));
  const run = (bundle) => lint(bundle, { phases: ['S'] }).find((r) => r.id === 'L25');
  assert.equal(run({ course, architect }).result, 'pass');
  const gone = architect[0].topics[1];
  const without = architect.map((p, i) => (i ? p : { ...p, topics: p.topics.filter((t) => t.id !== gone.id) }));
  for (const topics of [{}, { [gone.id]: j(`atlas/topics/${gone.id}/topic.json`) }]) {
    const r = run({ course, architect: without, topics });
    assert.equal(r.result, 'fail');
    assert.deepEqual(r.failures.map((f) => f.target), [gone.id]);
  }
});
