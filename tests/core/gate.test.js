import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { planDay, kFor } from '../../app/core/planner.js';
import { emptyEvidence } from '../../app/core/evidence.js';
import { canonicalJson } from '../../app/core/compile.js';
import { validator } from '../../tools/node.mjs';
import { readJson, loadCourse, MONDAY } from './course-fixtures.js';
import { existsSync } from 'node:fs';

// The simulator gate imports the engine's own simulator (sim/sim.mjs in the planning workspace this app grew in, next
// to this repository: ../../sim/sim.mjs from the app folder). A clone of the app alone does not have it: these tests are
// then skipped, saying why, instead of failing on a missing file.
const HAVE_ENGINE = existsSync(new URL('../../../../sim/sim.mjs', import.meta.url));
const NEEDS = 'needs the engine simulator (../../sim/sim.mjs next to this repository); not part of the app repository';
const [{ ASSUME, mulberry, ENGINE_SIM }, { loadGolden, streamCourse, cellModel, runSeed, makeLearner, rMinutes }, { emptyAgg, addSeed, evaluate, evaluateG7 }, { forecast }, { inlinePool }] = HAVE_ENGINE
  ? await Promise.all([import('../../sim/engine.mjs'), import('../../sim/harness.mjs'), import('../../sim/criteria.mjs'), import('../../sim/forecast.mjs'), import('../../sim/pool.mjs')])
  : [{}, {}, {}, {}, {}];
const gateTest = (name, ...rest) => (HAVE_ENGINE ? test(name, ...rest) : test(name, { skip: NEEDS }, () => {}));

const admission = readJson('framework/admission.json');

gateTest('the gate imports mulberry and ASSUME from the engine’s sim/sim.mjs, read-only (§6.6)', () => {
  assert.match(ENGINE_SIM.pathname, /study-platform-plan\/sim\/sim\.mjs$/);
  assert.deepEqual(ASSUME.quiz, [0.35, 0.40, 0.10, 0.15]);
  assert.deepEqual(ASSUME.checkpointPass, [0.80, 0.85]);
  assert.equal(ASSUME.retainedPass, 0.80);
  const a = mulberry(7), b = mulberry(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

gateTest('the reference stream: 6-topic units at 15/45/30/10% micro/std-2/std-3/big, 2.35 KCs mean, 10% code', () => {
  const s = streamCourse({ units: 50 });
  const t = Object.values(s.stubs);
  const share = (f) => t.filter(f).length / t.length;
  assert.equal(t.length, 300);
  assert.equal(share((x) => x.size === 'micro'), 0.15);
  assert.equal(share((x) => x.kcs.length === 2), 0.45);
  assert.equal(share((x) => x.kcs.length === 3), 0.30);
  assert.equal(share((x) => x.size === 'big'), 0.10);
  assert.equal(share((x) => x.mode_hint === 'code'), 0.10);
  assert.equal(t.reduce((a, x) => a + x.kcs.length, 0) / t.length, 2.35);
});

gateTest('the learner model draws first tries from ASSUME.quiz (85% correct) and retries at 0.85', () => {
  const rnd = mulberry(99);
  const L = makeLearner({ rnd, getE: () => emptyEvidence() });
  let first = 0, retry = 0;
  for (let i = 0; i < 20000; i++) {
    if (L.answer({ ctx: 'exit', topic: `t${i}`, slot: 1 }).correct) first++;
    if (L.answer({ ctx: 'exit', topic: `t${i}`, slot: 1 }).correct) retry++;
  }
  assert.ok(Math.abs(first / 20000 - 0.85) < 0.01, `${first / 20000}`);
  assert.ok(Math.abs(retry / 20000 - 0.85) < 0.01, `${retry / 20000}`);
});

gateTest('one seeded run of the real planner, assembler, blueprint and evidence is deterministic, completes and breaks no G6 invariant', () => {
  const src = loadGolden('embeddings');
  const cell = { D: 60, R: 15, s: 0.4, K: 6, sittings: 2 };
  const built = cellModel(src, cell);
  const a = runSeed(src, built, cell, 3, { monotone: true });
  const b = runSeed(src, cellModel(src, cell), cell, 3, { monotone: true });
  assert.deepEqual(a, b);
  assert.ok(a.complete != null);
  for (const k of ['dueMissed', 'proofBeforePracticed', 'retainedEarly', 'doublePay', 'overBudget', 'monotone', 'sittings']) assert.equal(a.g6[k], 0, k);
  assert.ok(a.monotoneChecks > 0);
  const agg = addSeed(emptyAgg(), a);
  const ev = evaluate(agg, { A: 6.02, R: 15, s: 0.4 });
  assert.ok(ev.g1.ratio > 0.8 && ev.g1.ratio < 2);
});

gateTest('G7 passes a rising weekly XP curve and fails a falling one; inconclusive margins fail', () => {
  const r = mulberry(5);
  const rising = Array.from({ length: 1000 }, () => Array.from({ length: 26 }, (_, w) => 400 + 20 * Math.min(w, 8) + 2 * w + 40 * (r() - 0.5)));
  assert.equal(evaluateG7(rising).pass, true);
  const falling = rising.map((x) => x.map((v, w) => (w > 12 ? v * 0.9 : v)));
  const g = evaluateG7(falling);
  assert.equal(g.pass, false);
  assert.equal(g.b.pass, false);
  const flat = Array.from({ length: 40 }, () => Array.from({ length: 26 }, () => 500 + 200 * (r() - 0.5)));
  assert.equal(evaluateG7(flat).d.pass, false);
});

gateTest('framework/admission.json is the gate’s output: schema-valid, every row’s s on the ladder, K monotone in D, the progress cell reported', () => {
  assert.deepEqual(validator()('admission', admission), []);
  assert.equal(admission.cards, 'per-kc');
  for (const R of ['15', '25%']) {
    const rows = admission.k_by_D.filter((r) => r.R === R).sort((a, b) => a.D - b.D);
    assert.deepEqual(rows.map((r) => r.D), [60, 120, 180]);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].k >= rows[i - 1].k, `K(${rows[i].D}) ≥ K(${rows[i - 1].D}) at R ${R}`);
    for (const r of rows) assert.ok([0.4, 0.35, 0.3].includes(r.s));
  }
  const progress = admission.cells.filter((c) => c.progress_only);
  assert.equal(progress.length, 1);
  assert.equal(progress[0].D, 30);
  assert.ok(admission.cells.length > 12);
  const report = readFileSync(new URL('../../sim/out/gate-report.json', import.meta.url), 'utf8');
  assert.equal(createHash('sha256').update(report.trimEnd()).digest('hex').slice(0, 16), admission.report_hash, 'report_hash names the committed report');
});

gateTest('Today reads admission.json: K and the test share come from the row for its D and R', () => {
  const c = loadCourse('embeddings-semantic-search');
  const plan = planDay({ model: c.model, E: emptyEvidence(), day: MONDAY, admission });
  assert.equal(plan.K, kFor(admission, 60, 15));
  const row = admission.k_by_D.find((r) => r.D === 60 && r.R === '15');
  assert.equal(plan.K, row.k);
  assert.equal(kFor(admission, 30, 15), row.k, 'D < 60 uses the D = 60 row');
  assert.equal(kFor(admission, 90, 23), admission.k_by_D.find((r) => r.D === 60 && r.R === '25%').k, 'between grid points: the next lower D (R 23 is the 25% class at D 90)');
});

gateTest('three forecast.json goldens: schema-valid gate output, and the golden sketches say “gate” (model estimate)', () => {
  const v = validator();
  for (const g of ['embeddings', 'ml', 'dsa']) {
    const f = readJson(`tests/golden/${g}/forecast.json`);
    assert.deepEqual(v('forecast', f), [], g);
    assert.equal(f.source, 'gate');
    assert.equal(f.seeds, 101);
    assert.ok(['time', 'tests', 'reviews', 'ceiling', 'guard'].includes(f.binding));
    const intent = readJson(`tests/golden/${g}/intent.json`);
    assert.equal(f.D, intent.chips.daily_min);
    assert.equal(f.days, intent.chips.days.length);
    const sk = readJson(`tests/golden/${g}/sketch.json`);
    assert.equal(sk.forecast.source, 'gate');
    assert.equal(sk.forecast.median_weeks, f.weeks);
    assert.equal(sk.forecast.binding, f.binding);
  }
});

gateTest('adhy forecast is deterministic: 101 seeded runs on embeddings reproduce its forecast.json byte for byte', async () => {
  const src = loadGolden('embeddings');
  const f = await forecast({ srcKey: 'embeddings', src, budget: src.course.budget, admission, pool: await inlinePool() });
  assert.equal(canonicalJson(f), readFileSync(new URL('../golden/embeddings/forecast.json', import.meta.url), 'utf8'));
  assert.equal(rMinutes(60, '25%'), 15);
});
