import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { probeSet, ancestors, walkPlacement, placementState, placementEvents, PLACEMENT } from '../../app/core/placement.js';
import { matchCatalogue, architectCommand, intentFor } from '../../app/core/intake.js';
import { obligations, auditsDue } from '../../app/core/obligations.js';
import { applyEvent, emptyEvidence } from '../../app/core/evidence.js';
import { atDay, dateOf, slotOnOrAfter } from '../../app/core/cal.js';
import { at, code } from '../../tools/node.mjs';
import { loadCourse, MONDAY, readJson } from './course-fixtures.js';

const right = () => ({ correct: true, confidence: 'sure', seconds: 50 });
const wrong = () => ({ correct: false, confidence: 'think', seconds: 50 });

test('probe set: per stage its median-depth must topic, then that topic’s deepest must parent; ≤ 8 topics (§2.4)', () => {
  const sd = loadCourse('system-design');
  const p = probeSet(sd.model);
  assert.equal(p.length, 8);
  for (const x of p) assert.ok(sd.model.info[x.topic].tier === 'must' && sd.model.route.has(x.topic));
  for (const x of p.filter((y) => y.role === 'parent')) {
    const med = p.find((y) => y.stage === x.stage && y.role === 'median');
    assert.ok(sd.model.info[med.topic].requires.includes(x.topic), `${x.topic} is a parent of ${med.topic}`);
  }
  const emb = loadCourse('embeddings-semantic-search');
  assert.deepEqual(probeSet(emb.model).map((x) => [x.topic, x.role]), [['emb-pooling', 'median'], ['emb-model', 'parent']]);
});

test('placement walks probed topics only: 2/2 claims a topic and its ancestors; a miss probes the parent; the result never mints Proven', () => {
  const emb = loadCourse('embeddings-semantic-search');
  const items = { ...emb.items, 'emb-pooling': [...readJson('atlas/topics/emb-pooling/placement.json'), ...emb.items['emb-pooling']] };
  const probes = new Set(probeSet(emb.model).map((x) => x.topic));
  const pass = walkPlacement(emb.model, items, right);
  assert.ok(pass.served.every((id) => probes.has(id.split('/')[0])), pass.served.join(', '));
  assert.deepEqual(pass.results, { 'emb-pooling': 'claimed' });
  assert.deepEqual(pass.events.filter((e) => e.result === 'claimed').map((e) => e.topic).sort(), ['emb-pooling', ...ancestors(emb.model, 'emb-pooling')].sort());
  assert.ok(pass.items <= PLACEMENT.maxItems);
  let n = 0;
  const miss = walkPlacement(emb.model, items, (it) => (it.topic === 'emb-pooling' ? wrong() : (n++, right())));
  assert.deepEqual(miss.results, { 'emb-model': 'claimed', 'emb-pooling': 'frontier' });
  assert.equal(n, 2);
  const none = walkPlacement(emb.model, items, wrong);
  assert.deepEqual(none.events.filter((e) => e.result === 'claimed'), []);
  const guess = walkPlacement(emb.model, items, () => ({ correct: true, confidence: 'guess', seconds: 30 }));
  assert.deepEqual(guess.events.filter((e) => e.result === 'claimed'), [], 'a correct guess never claims');
  const E = emptyEvidence();
  const day = MONDAY;
  for (const [i, e] of pass.events.entries()) applyEvent(E, { v: 1, id: `p${i}`, dev: 't', seq: i + 1, ts: atDay(day) + i, day: dateOf(day), type: 'placement.result', ...e }, emb.model.info);
  assert.ok(Object.values(E.topics).every((t) => t.proof.concept == null && t.fullProofDay == null), 'placement never mints Proven');
  const slot = slotOnOrAfter(day + 3, emb.model.budget.slot);
  assert.ok(auditsDue(emb.model, E, slot).includes('emb-pooling'), 'its audit rides the first weekly slot ≥ 3 days after the claim');
  assert.ok(obligations(emb.model, E, slot).list.some((o) => o.kind === 'weekly' && o.entries.some((x) => x.qualification === 'audit')));
});

test('an unstocked probe pool is skipped, not failed, and a stage with nothing stocked claims nothing', () => {
  const sd = loadCourse('system-design');
  const w = walkPlacement(sd.model, sd.items, right);
  assert.equal(w.items, 0);
  assert.deepEqual(w.results, {});
  assert.equal(w.pending.length, 8);
  const probes = probeSet(sd.model);
  const median = probes[0];
  assert.equal(median.role, 'median');
  const st = placementState(probes, [{ topic: median.topic, answers: [right(), right()] }], { maxItems: 2 });
  assert.equal(st.stopped, true, 'the 16-item / 12-minute cap stops the walk');
  assert.deepEqual(placementEvents(sd.model, st.results).map((e) => e.topic), sd.model.order.filter((t) => t === median.topic || ancestors(sd.model, median.topic).includes(t)), 'the claimed median and its route ancestors');
  assert.ok(placementEvents(sd.model, st.results).every((e) => e.result === 'claimed'));
});

test('intake: the goal box matches the four sketches; a new goal becomes an architect command the real CLI parses', () => {
  const cat = readJson('courses/catalogue.json').sketches;
  assert.equal(matchCatalogue('ML', cat).id, 'ml');
  assert.equal(matchCatalogue('Machine learning for my job', cat).id, 'ml');
  assert.equal(matchCatalogue('DSA for interviews, 2 hours a day', cat).id, 'dsa');
  assert.equal(matchCatalogue('System design (interview-focused)', cat).id, 'system-design');
  assert.equal(matchCatalogue('Embeddings for semantic search', cat).id, 'embeddings-semantic-search');
  assert.equal(matchCatalogue('Rust async programming', cat), null);
  const intent = intentFor('Rust async for interviews, 2 hours a day', { days: ['mon', 'wed', 'fri'] });
  const cmd = architectCommand(intent, { id: 'rust-async' });
  const args = cmd.replace(/^node tools\/adhy\.mjs /, '').match(/"[^"]*"|\S+/g).map((x) => x.replace(/^"|"$/g, ''));
  const r = spawnSync(process.execPath, ['tools/adhy.mjs', ...args, '--dry-run'], { cwd: code(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.id, 'rust-async');
  assert.deepEqual(parsed.intent.chips, intent.chips);
  assert.equal(intent.chips.daily_min, 120);
  assert.equal(intent.chips.target, 'interview');
});
