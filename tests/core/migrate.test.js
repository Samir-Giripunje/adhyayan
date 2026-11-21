import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrateStrata, migrateProgress, exposure, paidKeys, payOnce, reanchor, placeBridges, topicMinutes } from '../../app/core/migrate.js';
import { fold } from '../../app/core/rules.js';
import { canonicalJson } from '../../app/core/compile.js';
import { at, readJson, sha256, loadCourseBundle, code } from '../../tools/node.mjs';
import { strataContent, T0 } from './fixtures.js';

const raw = readFileSync(code('topics', 'embeddings.json'));
const strata = JSON.parse(raw);
const map = readJson(code('tools', 'migrate', 'embeddings.map.json'));
const hashes = Object.fromEntries(map.course.sources.map((s) => [s.id, s.kind === 'pack' ? sha256(raw) : sha256(JSON.stringify({ ref: s.ref, sections: s.sections }))]));
const out = migrateStrata(strata, map, { profiles: readJson(code('framework', 'profiles.json')), hashes });
const bundle = loadCourseBundle('embeddings-semantic-search');

const D1 = { 'emb-keyword-gap': 8, 'emb-features': 19, 'emb-cosine': 36, 'emb-model': 25, 'emb-search': 18, 'emb-contrastive': 20, 'emb-pooling': 19, 'emb-metrics': 19,
  'emb-model-choice': 25, 'emb-chunking': 18, 'emb-retrieval-eval': 26, 'emb-exact-cost': 8, 'emb-ivf': 19, 'emb-hnsw': 29, 'emb-compression': 20, 'emb-hybrid': 29, 'emb-pitfalls': 28 };

const blocksOf = (t) => t.parts.flatMap((p) => p.beats.flatMap((b) => b.blocks));
const without = (x, ...keys) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)));

test('migration is deterministic and matches the committed artifacts; stocking only appends to what it migrated', () => {
  assert.equal(canonicalJson(out.course), canonicalJson(bundle.course));
  assert.equal(canonicalJson(out.migration), canonicalJson(bundle.migrations[0]));
  const unitShape = (u) => ({ ...without(u, 'status'), lab: { exercises: u.lab.exercises } });
  for (const [id, u] of Object.entries(out.units)) assert.equal(canonicalJson(unitShape(u)), canonicalJson(unitShape(bundle.units[id])), id);
  for (const [id, t] of Object.entries(out.topics)) {
    const now = bundle.topics[id];
    if (now.status !== 'stocked') {
      // authoring after migration only appends: a visual_fit tag and, at the end of a beat, a diagram block
      const beatsNow = now.parts.flatMap((p) => p.beats), beatsWas = t.parts.flatMap((p) => p.beats);
      beatsNow.forEach((b, i) => {
        const was = beatsWas[i].blocks;
        assert.deepEqual(b.blocks.slice(0, was.length), was, `${id}: migrated blocks keep their ids, content and order`);
        assert.ok(b.blocks.slice(was.length).every((x) => x.block.type === 'diagram'), `${id}: only diagram blocks are appended`);
      });
      const strip = (x) => ({ ...without(x, 'visual_fit'), parts: x.parts.map((p) => ({ ...p, beats: p.beats.map((b, i) => ({ ...b, blocks: b.blocks.filter((y) => y.block.type !== 'diagram') })) })) });
      assert.equal(canonicalJson(strip(t)), canonicalJson(strip(now)), id);
      continue;
    }
    assert.deepEqual(now.kcs, t.kcs, `${id}: KCs unchanged`);
    const was = blocksOf(t), is = blocksOf(now);
    assert.deepEqual(is.slice(0, was.length), was, `${id}: migrated blocks keep their ids, content and order`);
    const items = [...(bundle.items[id] || []), ...Object.values(bundle.sealed[id] || {}).flat()];
    for (const old of [...(out.items[id] || []), ...(out.sealed[id]?.A || []), ...(out.sealed[id]?.B || [])]) {
      const kept = items.find((x) => x.id === old.id);
      assert.ok(kept, `${id}: ${old.id} kept`);
      if (kept.version > old.version) { assert.deepEqual(kept.kcs, old.kcs, `${old.id}: a revised item keeps its KCs`); continue; }
      assert.deepEqual(without(kept, 'derivation', 'est_seconds'), without(old, 'est_seconds'), `${old.id} unchanged except its derivation`);
    }
  }
});

test('all 40 KCs are present: 2 identical, 15 narrowed, 23 new; 12 + 14 + 14 per unit', () => {
  const kcs = Object.values(out.topics).flatMap((t) => t.kcs);
  assert.equal(new Set(kcs.map((k) => k.id)).size, 40);
  const eq = out.migration.kcs.flatMap((k) => k.new.map((n) => n.eq));
  assert.deepEqual([eq.filter((x) => x === 'identical').length, eq.filter((x) => x === 'narrowed').length, eq.filter((x) => x === 'new').length], [2, 15, 23]);
  for (const k of strata.kcs) assert.ok(kcs.some((x) => x.id === k.id), k.id);
  const perUnit = bundle.course.stages[0].units.map((u) => out.units[u].topics.reduce((a, x) => a + out.topics[x.id].kcs.length, 0));
  assert.deepEqual(perUnit, [12, 14, 14]);
});

test('every old item id is present in the new artifacts', () => {
  const old = [
    ...Object.values(strata.layers).flatMap((L) => [...L.beats.flatMap((b) => b.blocks.flatMap((x) => (x.question ? [x.question.id] : x.type === 'visual' ? [x.id] : []))), ...L.checkpoint.questions.map((q) => q.id)]),
    ...strata.dpp_bank.map((q) => q.id), ...strata.proof_pool.map((q) => q.id), ...strata.hands_on.exercises.map((e) => e.id),
    ...strata.interview.questions.map((q) => q.id), ...strata.real_world.case_studies.map((c) => c.id),
  ];
  const now = new Set([
    ...Object.values(out.items).flat().map((i) => i.id), ...Object.values(out.sealed).flatMap((f) => [...f.A, ...f.B]).map((i) => i.id),
    ...Object.values(out.topics).flatMap((t) => t.parts.flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.block.question?.id || (x.block.type === 'visual' ? x.block.id : null))))),
    ...Object.values(out.labs).flatMap((l) => l.exercises.map((e) => e.id)), ...Object.values(out.units).flatMap((u) => [...u.interview.map((q) => q.id), ...u.cases.map((c) => c.id)]),
  ].filter(Boolean));
  assert.equal(old.length, 29 + 5 + 11 + 14 + 33 + 14 + 7 + 9 + 4);
  assert.deepEqual(old.filter((id) => !now.has(id)), []);
});

test('items map per Appendix E.2: 14 exit, 33 practice, 14 sealed (2/6/6 by unit), 7 Lab exercises', () => {
  const all = Object.values(out.items).flat();
  assert.equal(all.filter((i) => i.use === 'exit').length, 14);
  assert.equal(all.filter((i) => i.use === 'set').length, 33);
  const sealed = Object.entries(out.sealed).flatMap(([t, f]) => [...f.A, ...f.B].map((i) => out.migration.topics.find((x) => x.topic === t).unit));
  assert.deepEqual(['emb-u1-meaning', 'emb-u2-retrieval', 'emb-u3-scale'].map((u) => sealed.filter((x) => x === u).length), [2, 6, 6]);
  assert.deepEqual(Object.values(out.labs).map((l) => l.exercises.length), [3, 3, 1]);
});

test('topic minutes = beat minutes + 7 per new KC + exit ticket, equal to Appendix D.1', () => {
  for (const [id, min] of Object.entries(D1)) assert.equal(out.topics[id].est_min, min, id);
  assert.equal(topicMinutes(11, 3, 'big'), 36);
  assert.equal(Object.values(out.topics).reduce((a, t) => a + t.est_min, 0), 366);
});

const strataProgress = () => ({
  format: 'strata.progress/1', created: T0, notes: {}, drafts: {}, settings: { theme: 'dark', plain: false, weeklyTarget: 5, clockOffsetDays: 2, tutor: 'codex', reducedMotion: false },
  events: [
    { id: 'ev-1', t: T0, type: 'answer', rules: 'strata-core@1', qid: 'q-cp1-cos', kind: 'numeric', ctx: 'checkpoint', correct: true, kcs: ['kc-dot-cosine'], topic: 'embeddings' },
    { id: 'ev-2', t: T0 + 1000, type: 'exercise_submit', rules: 'strata-core@1', ex: 'ex-cosine-faded', passed: true, est: 8, kcs: ['kc-dot-cosine'], topic: 'embeddings', results: [] },
    { id: 'ev-3', t: T0 + 2000, type: 'dpp_open', rules: 'strata-core@1', day: '2026-11-19', items: [{ qid: 'q-dpp-b1', section: 'A' }], focus: 'embeddings' },
    { id: 'ev-4', t: T0 + 3000, type: 'answer', rules: 'strata-core@1', qid: 'q-dpp-b1', kind: 'mcq', ctx: 'dpp', day: '2026-11-19', correct: true, difficulty: 1, kcs: ['kc-keyword-limits'], topic: 'embeddings' },
  ],
});

test('F7: importing Strata progress keeps XP, receipts and exposure; no key pays twice', () => {
  const content = strataContent();
  const before = strataProgress();
  const frozen = JSON.parse(JSON.stringify(before));
  const p = migrateProgress(before, { device: 'dev-test', now: T0 + 5000 });
  assert.deepEqual(before, frozen);
  assert.equal(p.format, 'adhy.progress/1');
  assert.equal(p.settings.clock_offset_days, 2);
  const a = fold(before.events, content), b = fold(p.events, content);
  assert.equal(b.xp, a.xp);
  assert.ok(a.xp > 0);
  assert.deepEqual(b.ledger.map((l) => [l.key, l.xp]), a.ledger.map((l) => [l.key, l.xp]));
  assert.deepEqual([...exposure(p)].sort(), [...exposure(before)].sort());
  const paid = paidKeys(p, out.migration, content);
  const slot = out.topics['emb-cosine'].exit_ticket.indexOf('q-cp1-cos') + 1;
  assert.equal(payOnce(paid, `quiz:emb-cosine:${slot}`, 5), 0);
  assert.equal(payOnce(paid, 'first-pass:emb-cosine', 60), 0);
  assert.equal(payOnce(paid, 'quiz:emb-model:1', 4), 4);
  assert.equal(payOnce(paid, 'quiz:emb-model:1', 4), 0);
  assert.deepEqual(migrateProgress(before, { device: 'dev-test', now: T0 + 5000 }), p);
  assert.deepEqual(p.events.map((e) => e.seq), [1, 2, 3, 4]);
});

test('F8: a bridge at (embeddings, intermediate, b-metrics, after_block 3) lands after the mapped block and survives revert, reapply and revision', () => {
  const anchor = reanchor({ topic: 'embeddings', layer: 'intermediate', beat: 'b-metrics', after_block: 3 }, out.migration);
  assert.deepEqual(anchor, { topic: 'emb-metrics', block: 'blk-emb-metrics-04' });
  const blocks = out.topics['emb-metrics'].parts[0].beats[0].blocks;
  const bridge = { id: 'br-1-why-normalise', anchor, status: 'live' };
  const pos = (seq) => seq.findIndex((x) => x.id === bridge.id);
  const placed = placeBridges(blocks, [bridge]);
  assert.equal(placed[pos(placed) - 1].id, 'blk-emb-metrics-04');
  assert.equal(pos(placeBridges(blocks, [{ ...bridge, status: 'reverted' }])), -1);
  const reapplied = placeBridges(blocks, [{ ...bridge, status: 'live' }]);
  assert.equal(reapplied[pos(reapplied) - 1].id, 'blk-emb-metrics-04');
  const revised = [...blocks, { id: 'blk-emb-metrics-09', block: { type: 'prose', md: 'new KC beat' } }, { id: 'blk-emb-metrics-10', block: { type: 'prose', md: 'more' } }];
  const after = placeBridges(revised, [bridge]);
  assert.equal(after[pos(after) - 1].id, 'blk-emb-metrics-04');
  assert.equal(pos(after), pos(placed));
  assert.deepEqual(reanchor({ topic: 'embeddings', layer: 'intermediate', beat: 'b-metrics', after_block: -1 }, out.migration).block, blocks[blocks.length - 1].id);
});
