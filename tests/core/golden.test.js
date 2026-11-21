import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile, canonicalJson } from '../../app/core/compile.js';
import { lint, courseModel } from '../../app/core/lint.js';
import { unitPapers } from '../../app/core/contracts.js';
import { courseShape, components, closedForm, recallProjection, GATE_CELLS } from '../../app/core/closedform.js';
import { at, readJson, readCompileInputs, validator, code } from '../../tools/node.mjs';

const CASES = ['embeddings', 'ml', 'dsa'];
const load = (c) => {
  const dir = code('tests', 'golden', c);
  return { dir, inputs: readCompileInputs(dir), expect: readJson(`${dir}/expect.json`), file: readFileSync(`${dir}/course.json`, 'utf8') };
};
const near = (actual, target, tol, msg) => assert.ok(Math.abs(actual - target) <= tol, `${msg}: ${actual} vs §14 ${target} (±${tol})`);

const SPEC = {
  embeddings: {
    stages: [['emb-core', 3, 17, 14, 2, 1, 16, 38]], unitTopics: [5, 6, 6], unitRoute: [5, 6, 5], unitKcs: [12, 14, 14], halfway: ['emb-cosine', 'emb-metrics', 'emb-hnsw'],
    modes: { quiz: [10, 23], prediction: [4, 8], code: [2, 7] }, papers: [[26], [32], [28]],
    recall: [{ after_unit: 'emb-u2-retrieval', c: 11, merged_into: 'emb-core' }, { after_unit: 'emb-u3-scale', c: 5, merged_into: 'emb-core' }],
    exact: { unit_tests: 108, retests: 22, lab_checks: 55, retained_concept: 108, retained_code: 46, samples: 26, mocks: 0, lessons: 346, first_sets: 131, reviews: 87 }, learningOther: 96,
    weeks: [[60, 4, 0.40, 6.0, 'time'], [60, 4, 0.30, 6.1, 'tests'], [120, 4, 0.40, 3.4, 'time']],
    lints: { L10: 'max 36 min', L11: '5/6/6 topics, 12/14/14 KCs', L13: 'o1 ← 1.2, 1.3; o2 ← 1.4, 1.5, 2.2, 2.3, 2.5, 2.6; o3 ← 1.1 (via 3.5), 2.4, 3.1, 3.3, 3.5; o4 ← 3.6', L14: 'none generated-only' },
  },
  ml: {
    stages: [['p0', 1, 4, 2, 2, 0, 4, 8], ['p1', 4, 24, 14, 7, 3, 21, 47], ['p2a', 3, 21, 15, 5, 1, 20, 48], ['p2b', 2, 12, 8, 3, 1, 11, 27], ['p3', 2, 10, 5, 3, 2, 8, 19], ['p4', 5, 30, 14, 9, 7, 23, 54], ['p5', 2, 11, 5, 2, 4, 7, 18]],
    unitTopics: [4, 6, 6, 5, 7, 6, 7, 8, 7, 5, 5, 5, 7, 6, 6, 5, 6, 8, 3], unitRoute: [4, 6, 5, 5, 5, 6, 6, 8, 6, 5, 4, 4, 6, 5, 4, 4, 4, 4, 3],
    modes: { quiz: [38, 89], prediction: [47, 110], code: [9, 22] },
    recall: [{ after_unit: 'ml-u1-python', c: 10 }, { after_unit: 'ml-u4-probability', c: 15, merged_into: 'p1' }, { after_unit: 'ml-u7-evaluation', c: 20, merged_into: 'p2a' }, { after_unit: 'ml-u13-training', c: 30 }, { after_unit: 'ml-u18-capstone', c: 19, merged_into: 'p5' }],
    exact: { lab_checks: 248, retained_concept: 660, retained_code: 207, samples: 511, mocks: 113, lessons: 2303, first_sets: 766, reviews: 508 }, learningOther: 596, rounded: { unit_tests: 607, retests: 121 },
    weeks: [[90, 4, 0.40, 22.3, 'time'], [90, 4, 0.30, 23.8, 'tests'], [120, 4, 0.40, 16.8, 'time'], [180, 4, 0.40, 11.4, 'time']],
    lints: { L9: 'max 30 (p4), 94 ≤ 150', L12: '1/4/3/2/2/5/2 units', L14: '2 generated-only, optional and badged' },
  },
  dsa: {
    stages: [['p0', 1, 4, 3, 1, 0, 4, 9], ['p1', 6, 27, 20, 6, 1, 26, 44], ['p2', 6, 28, 19, 6, 3, 25, 44], ['p3', 6, 24, 15, 6, 3, 21, 36], ['p4', 3, 10, 7, 2, 1, 9, 18]],
    unitTopics: [4, 5, 4, 4, 4, 5, 5, 6, 3, 4, 5, 6, 4, 5, 5, 4, 4, 3, 3, 3, 3, 4], unitRoute: [4, 5, 4, 4, 4, 5, 4, 6, 3, 4, 4, 5, 3, 5, 4, 4, 3, 3, 2, 3, 2, 4],
    modes: { code: [40, 80], prediction: [41, 64], quiz: [4, 7] },
    stageModes: { p0: { prediction: [2, 6], quiz: [2, 3] }, p1: { code: [12, 24], prediction: [14, 20] }, p2: { code: [12, 24], prediction: [13, 20] }, p3: { code: [12, 24], prediction: [9, 12] }, p4: { code: [4, 8], prediction: [3, 6], quiz: [2, 4] } },
    recall: [{ after_unit: 'dsa-u2-two-pointers', c: 13 }, { after_unit: 'dsa-u6-linked-list', c: 17, merged_into: 'p1' }, { after_unit: 'dsa-u11-graphs', c: 22, merged_into: 'p2' }, { after_unit: 'dsa-u21-design', c: 33, merged_into: 'p4' }],
    exact: { lab_checks: 1104, retained_concept: 256, retained_code: 920, samples: 456, mocks: 310, lessons: 1700, reviews: 347 }, rounded: { unit_tests: 547, retests: 109 },
    specIssues: { first_sets: [619, 1020], learningOther: [577, 593] },
    weeks: [[90, 5, 0.40, 21.6, 'tests'], [90, 5, 0.30, 28.4, 'tests'], [120, 5, 0.40, 16.4, 'tests']],
    lints: { L9: 'max 28 (p2), 85 ≤ 150', L14: 'none generated-only' },
  },
};

for (const c of CASES) {
  const g = load(c);
  const spec = SPEC[c];
  const out = compile(g.inputs);
  const model = courseModel({ course: out.course, architect: g.inputs.architect });
  const shape = courseShape(out.course, g.inputs.architect, g.inputs.coursePass);
  const comps = components(shape);

  test(`${c}: course.json is reproduced byte for byte, twice`, () => {
    assert.equal(canonicalJson(out.course), g.file);
    assert.equal(canonicalJson(compile(g.inputs).course), g.file);
    assert.equal(canonicalJson(out.sketch), readFileSync(`${g.dir}/sketch.json`, 'utf8'));
    assert.deepEqual(validator()('sketch', out.sketch), []);
    assert.deepEqual(validator()('course', out.course), []);
    assert.deepEqual(validator()('expect', g.expect), []);
  });

  test(`${c}: expect.json matches the compiled order, units, halfway points, stages and modes`, () => {
    assert.deepEqual(model.order, g.expect.order);
    const units = model.unitOrder.map((u) => {
      const ids = model.unitTopics[u];
      const route = ids.filter((id) => model.route.has(id));
      return { id: u, topics: ids, route_topics: route.length, kcs: ids.reduce((a, id) => a + model.topics[id].kcs.length, 0), halfway_after: out.units[u].halfway_after ? route[out.units[u].halfway_after - 1] : null };
    });
    assert.deepEqual(units, g.expect.units);
    const stages = out.course.stages.map((s) => {
      const ids = s.units.flatMap((u) => model.unitTopics[u]);
      const n = (tier) => ids.filter((id) => out.course.placements[id].tier === tier).length;
      return { id: s.id, units: s.units, must: n('must'), recommended: n('recommended'), optional: n('optional'), route_kcs: ids.filter((id) => model.route.has(id)).reduce((a, id) => a + model.topics[id].kcs.length, 0) };
    });
    assert.deepEqual(stages, g.expect.stages);
    assert.deepEqual(recallProjection(shape), g.expect.recall_projection);
    assert.deepEqual(lint({ course: out.course, architect: g.inputs.architect }, { phases: ['S'] }).map((r) => ({ id: r.id, result: r.result, detail: r.detail })), g.expect.lints);
    const seen = new Set();
    const rows = g.expect.closed_form.filter((r) => { const k = `${r.D}/${r.days}/${r.s}`; return !seen.has(k) && seen.add(k); });
    assert.equal(rows.length, g.expect.closed_form.length);
    for (const cell of GATE_CELLS) assert.ok(rows.some((r) => r.D === cell.D && r.days === cell.days && r.s === cell.s), `gate cell ${cell.D}/${cell.s}`);
    for (const r of rows) { const cf = closedForm(comps, r); assert.deepEqual({ weeks: cf.weeks, binding: cf.binding }, { weeks: r.weeks, binding: r.binding }); }
  });

  test(`${c}: expect.json matches §14 and Appendix D`, () => {
    assert.deepEqual(g.expect.stages.map((s) => [s.id, s.units.length, model.unitTopics && s.units.reduce((a, u) => a + model.unitTopics[u].length, 0), s.must, s.recommended, s.optional,
      s.units.reduce((a, u) => a + g.expect.units.find((x) => x.id === u).route_topics, 0), s.route_kcs]), spec.stages);
    assert.deepEqual(g.expect.units.map((u) => u.topics.length), spec.unitTopics);
    assert.deepEqual(g.expect.units.map((u) => u.route_topics), spec.unitRoute);
    if (spec.unitKcs) assert.deepEqual(g.expect.units.map((u) => u.kcs), spec.unitKcs);
    if (spec.halfway) assert.deepEqual(g.expect.units.map((u) => u.halfway_after), spec.halfway);
    assert.deepEqual(Object.fromEntries(Object.entries(g.expect.modes).map(([m, x]) => [m, [x.topics, x.kcs]])), { code: spec.modes.code, prediction: spec.modes.prediction, quiz: spec.modes.quiz });
    assert.deepEqual(g.expect.recall_projection, spec.recall);
    const lints = Object.fromEntries(g.expect.lints.map((l) => [l.id, l]));
    for (const l of g.expect.lints) assert.notEqual(l.result, 'fail', l.id);
    for (const [id, detail] of Object.entries(spec.lints)) assert.equal(lints[id].detail, detail, id);
    for (const [k, v] of Object.entries(spec.exact)) assert.equal(comps[k], v, k);
    for (const [k, v] of Object.entries(spec.rounded || {})) near(comps[k], v, Math.ceil(0.025 * v), k);
    if (spec.learningOther) assert.equal(comps.halfway + comps.revision + comps.repairs, spec.learningOther);
    if (spec.specIssues) {
      assert.equal(comps.first_sets, spec.specIssues.first_sets[0]);
      assert.equal(comps.halfway + comps.revision + comps.repairs, spec.specIssues.learningOther[0]);
    }
    for (const [D, days, s, weeks, binding] of spec.weeks) {
      const cf = closedForm(comps, { D, days, s });
      near(cf.weeks, weeks, 0.2, `${c} ${days}×${D} s=${s}`);
      assert.equal(cf.binding, binding, `${c} ${days}×${D} s=${s} binding`);
    }
  });

  test(`${c}: every aggregate equals its topic-level sum`, () => {
    const stubs = Object.fromEntries(g.inputs.architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
    for (const u of g.expect.units) assert.equal(u.kcs, u.topics.reduce((a, id) => a + stubs[id].kcs.length, 0), u.id);
    for (const s of g.expect.stages) assert.equal(s.route_kcs, s.units.flatMap((u) => g.expect.units.find((x) => x.id === u).topics).filter((id) => model.route.has(id)).reduce((a, id) => a + stubs[id].kcs.length, 0), s.id);
    const route = [...model.route].map((id) => stubs[id]);
    for (const [m, x] of Object.entries(g.expect.modes)) {
      const ts = route.filter((t) => t.mode_hint === m);
      assert.deepEqual([x.topics, x.kcs], [ts.length, ts.reduce((a, t) => a + t.kcs.length, 0)], m);
    }
    assert.equal(comps.lessons, route.reduce((a, t) => a + t.est_min, 0));
    assert.equal(comps.reviews, Math.floor(2 * route.reduce((a, t) => a + t.kcs.length, 0) * 1.15 + 0.5));
    if (spec.stageModes) for (const [st, modes] of Object.entries(spec.stageModes)) {
      const ids = out.course.stages.find((s) => s.id === st).units.flatMap((u) => model.unitTopics[u]).filter((id) => model.route.has(id));
      for (const [m, [n, k]] of Object.entries(modes)) {
        const ts = ids.map((id) => stubs[id]).filter((t) => t.mode_hint === m);
        assert.deepEqual([ts.length, ts.reduce((a, t) => a + t.kcs.length, 0)], [n, k], `${st} ${m}`);
      }
    }
    if (spec.papers) assert.deepEqual(model.unitOrder.map((u) => unitPapers(model.unitTopics[u].filter((id) => model.route.has(id)).map((id) => ({ mode: stubs[id].mode_hint, kcs: stubs[id].kcs.length })), out.course.archetype).map((p) => p.minutes)), spec.papers);
  });
}

test('ml: sample unit U7 is verbatim (Appendix D.2), and P2a/P2b come from the course pass, not the compiler', () => {
  const g = load('ml');
  const p2a = g.inputs.architect.find((p) => p.stage.id === 'p2a');
  const u7 = p2a.topics.filter((t) => t.section === 'evaluation');
  const tier = readJson(`${g.dir}/course.json`).placements;
  assert.deepEqual(u7.map((t) => [t.title, t.size, t.kcs.length, t.est_min, tier[t.id].tier, t.mode_hint]), [
    ['Train/validation/test splits and leakage', 'standard', 3, 28, 'must', 'quiz'], ['Why accuracy lies under imbalance', 'micro', 1, 10, 'must', 'prediction'],
    ['Confusion matrix, precision, recall', 'standard', 3, 30, 'must', 'prediction'], ['F1, and PR-AUC vs ROC-AUC', 'standard', 3, 28, 'must', 'prediction'],
    ['Log loss and calibration', 'standard', 2, 22, 'recommended', 'prediction'], ['Cross-validation: k-fold, stratified, time-series', 'standard', 3, 26, 'must', 'code'],
    ['Overfitting and bias–variance', 'standard', 3, 28, 'must', 'quiz'], ['Learning curves', 'standard', 2, 24, 'must', 'prediction']]);
  const ids = u7.map((t) => t.id);
  assert.deepEqual(u7.map((t) => t.requires.map((r) => (ids.includes(r.topic) ? `7.${ids.indexOf(r.topic) + 1}` : 'U5'))), [['U5'], ['7.1'], ['7.2'], ['7.3'], ['7.3'], ['7.1'], ['7.1', '7.6'], ['7.7']]);
  assert.equal(u7.reduce((a, t) => a + t.est_min, 0), 196);
  assert.deepEqual(unitPapers(u7.map((t) => ({ mode: t.mode_hint, kcs: t.kcs.length })), 'field').map((p) => [p.counts.mcq, p.counts.predict, p.minutes]), [[12, 20, 44]]);
  assert.deepEqual(g.inputs.coursePass.stages.filter((s) => s.split_of).map((s) => [s.id, s.split_of, s.topic_estimate]), [['p2a', 'p2', 21], ['p2b', 'p2', 12]]);
  assert.equal(g.inputs.architect.find((p) => p.stage.id === 'p4').topics.length, 30);
  assert.equal(g.inputs.coursePass.stages.find((s) => s.id === 'p4').topic_estimate, 28);
  const crossing = g.inputs.architect.find((p) => p.stage.id === 'p2b').topics.flatMap((t) => t.requires).filter((r) => p2a.topics.some((x) => x.id === r.topic));
  assert.equal(crossing.length, 2);
});

test('dsa: sample unit U5 is verbatim (Appendix D.3) with Part A 25 and Part B 36', () => {
  const g = load('dsa');
  const u5 = g.inputs.architect.find((p) => p.stage.id === 'p1').topics.filter((t) => t.section === 'sliding-window');
  const tier = readJson(`${g.dir}/course.json`).placements;
  assert.deepEqual(u5.map((t) => [t.title, t.size, t.kcs.length, t.est_min, tier[t.id].tier, t.mode_hint]), [
    ['Fixed-size window, running aggregate', 'micro', 1, 12, 'must', 'prediction'], ['Variable window: expand, then shrink while invalid', 'standard', 2, 25, 'must', 'code'],
    ['Window with a frequency map', 'standard', 2, 25, 'must', 'code'], ['Monotonic deque window', 'standard', 2, 25, 'recommended', 'prediction'],
    ['When it fails: negative numbers → prefix sums', 'micro', 1, 12, 'must', 'prediction']]);
  assert.deepEqual(unitPapers(u5.map((t) => ({ mode: t.mode_hint, kcs: t.kcs.length })), 'pattern-track').map((p) => p.minutes), [25, 36]);
  const all = g.inputs.architect.flatMap((p) => p.topics);
  assert.deepEqual(all.filter((t) => t.mode_hint === 'code' && t.size === 'micro'), []);
  assert.ok(all.filter((t) => t.mode_hint === 'code').every((t) => t.size === 'standard' && t.kcs.length === 2));
});
