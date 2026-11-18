import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockPlan, topicPipeline, jobIndex, currentUnit, solveRequests, PRIORITY } from '../../app/core/stockplan.js';
import { newSpec, initialState } from '../../app/core/jobs.js';
import { at, readJson } from '../../tools/node.mjs';
import { planModel } from '../../app/core/model.js';
import { probeSet } from '../../app/core/placement.js';

const course = readJson(at('courses', 'system-design', 'course.json'));
const unitIds = course.stages.flatMap((s) => s.units);
const stubUnits = Object.fromEntries(unitIds.map((u) => { const x = readJson(at('courses', 'system-design', 'units', `${u}.json`)); return [u, { schema: x.schema, id: x.id, title: x.title, topics: x.topics, halfway_after: x.halfway_after, status: 'stub' }]; }));
const stub = (id) => ({ id, status: 'stub', size: 'standard', kcs: [{ id: 'k' }], exit_ticket: [] });
const atlasOf = (over = {}) => {
  const topics = Object.fromEntries(Object.keys(course.placements).map((t) => [t, stub(t)]));
  return { topics: { ...topics, ...(over.topics || {}) }, items: over.items || {}, sealed: over.sealed || {}, placement: over.placement || {}, verify: over.verify || {}, sha: over.sha || {}, fixes: over.fixes || [] };
};
const probes = probeSet(planModel({ course, units: stubUnits, topics: Object.fromEntries(Object.keys(course.placements).map((t) => [t, { ...readJson(at('atlas', 'topics', t, 'topic.json')), status: 'stub' }])) })).map((p) => p.topic);
const job = (kind, target, state = 'queued', priority = 1) => ({ spec: newSpec({ id: `${kind}-${target}`, kind, course: 'system-design', topic: kind === 'probe' ? undefined : target, inputs: {}, priority, created: '2026-11-18T00:00:00.000Z' }), state: { ...initialState(0), state } });

test('nothing is stocked before adoption (adopt is a human-only event)', () => {
  assert.deepEqual(stockPlan({ course, units: stubUnits, atlas: atlasOf(), signal: {}, probeSet: probes }), []);
});

test('§11.3 at adoption: KC fixes and the probe pool first (P1), then the unit-1 outline; nothing beyond unit 1', () => {
  const fixes = [{ topic: 'sd-cache-invalidation-ttl', kc: 'kc-ttl', applied: false }];
  const r = stockPlan({ course, units: stubUnits, atlas: atlasOf({ fixes }), signal: { adopted: true, level: 'some' }, probeSet: probes });
  assert.deepEqual(r.map((x) => [x.kind, x.topic || x.unit || x.course, x.priority]), [['kcfix', 'sd-cache-invalidation-ttl', 1], ['outline', 'sd-u0-request-path', 1]], 'the probe pool waits for the KC fix on one of its topics');
  const r2 = stockPlan({ course, units: stubUnits, atlas: atlasOf({ fixes: [{ ...fixes[0], applied: true }] }), signal: { adopted: true, level: 'some' }, probeSet: probes });
  assert.deepEqual(r2.map((x) => x.kind), ['probe', 'outline']);
  assert.deepEqual(r2[0].topics, probes);
  assert.equal(probes.length, 8);
  assert.deepEqual(stockPlan({ course, units: stubUnits, atlas: atlasOf(), signal: { adopted: true, level: 'new' }, probeSet: probes }).map((x) => x.kind), ['outline'], 'Level new: no placement, no probe pool');
});

test('unit 1 drafted: topics 1–2 of the route are P1 (the next study day), the rest P4, optional topics P6, Lab and sections P4', () => {
  const units = { ...stubUnits, 'sd-u0-request-path': { ...stubUnits['sd-u0-request-path'], status: 'drafted' } };
  const r = stockPlan({ course, units, atlas: atlasOf({ placement: Object.fromEntries(probes.map((t) => [t, [{}, {}]])) }), signal: { adopted: true, level: 'some' }, probeSet: probes });
  const got = Object.fromEntries(r.map((x) => [`${x.kind}:${x.topic || x.unit}`, x.priority]));
  assert.equal(got['lesson:sd-ip-addresses'], PRIORITY.next);
  assert.equal(got['lesson:sd-dns'], PRIORITY.next);
  assert.equal(got['lesson:sd-http'], PRIORITY.unit);
  assert.equal(got['lesson:sd-client-server'], PRIORITY.optional);
  assert.equal(got['lab:sd-u0-request-path'], PRIORITY.unit);
  assert.equal(got['sections:sd-u0-request-path'], PRIORITY.unit);
  assert.ok(!r.some((x) => x.topic && course.placements[x.topic]?.unit !== 'sd-u0-request-path'), 'nothing from unit 2 yet');
});

test('a drafted topic gets stock, then forms (≤ P3); staged items get one blind solve; G4 waits for the exit ticket and the forms', () => {
  const t = 'sd-dns';
  const drafted = { ...stub(t), status: 'drafted', parts: [{}] };
  let r = topicPipeline(t, { atlas: atlasOf({ topics: { [t]: drafted } }), idx: jobIndex([]), priority: 4 });
  assert.deepEqual(r.map((x) => [x.kind, x.priority]), [['stock', 4]], 'forms wait for the practice stock, so they can avoid its families');
  r = topicPipeline(t, { atlas: atlasOf({ topics: { [t]: drafted } }), idx: jobIndex([job('stock', t, 'validating', 4)]), priority: 4 });
  assert.deepEqual(r.map((x) => [x.kind, x.priority]), [['forms', 3]]);
  assert.deepEqual(solveRequests(jobIndex([job('stock', t, 'validating', 4)]), new Set([t])), [], 'nor in the round that requests the forms: the stock would integrate under the forms job and change its inputs');
  const staged = [job('stock', t, 'validating', 4), job('forms', t, 'queued', 3)];
  assert.deepEqual(solveRequests(jobIndex(staged)), [], 'the solve waits while the forms job is in flight, so one solve covers both');
  const both = [job('stock', t, 'validating', 4), job('forms', t, 'validating', 3)];
  assert.deepEqual(solveRequests(jobIndex(both)).map((x) => [x.kind, x.topic, x.priority, x.parents.length]), [['solve', t, 3, 2]]);
  const withPatch = [job('stock', t, 'validating'), job('patch', t, 'queued')];
  assert.deepEqual(solveRequests(jobIndex(withPatch)), [], 'no solve while a patch for the topic is in flight');
  const items = { [t]: [{ id: `${t}/set-1`, use: 'set' }, { id: `${t}/exit-1`, use: 'exit' }] };
  const topic = { ...drafted, exit_ticket: [`${t}/exit-1`] };
  r = topicPipeline(t, { atlas: atlasOf({ topics: { [t]: topic }, items, sealed: { [t]: { A: [{}], B: [{}] } }, sha: { [t]: { lesson: 'L', content: 'C' } } }), idx: jobIndex([]), priority: 4 });
  assert.deepEqual(r.map((x) => x.kind), ['novice', 'review']);
  r = topicPipeline(t, { atlas: atlasOf({ topics: { [t]: topic }, items, sealed: { [t]: { A: [{}] } }, sha: { [t]: { lesson: 'L', content: 'C' } }, verify: { [t]: { novice: { ok: true, lesson: 'L' }, review: { ok: false, content: 'C' } } } }), idx: jobIndex([]), priority: 4 });
  assert.deepEqual(r, [], 'verdicts on the current hashes are not re-run');
  r = topicPipeline(t, { atlas: atlasOf({ topics: { [t]: topic }, items, sealed: { [t]: { A: [{}] } }, sha: { [t]: { lesson: 'L2', content: 'C2' } }, verify: { [t]: { novice: { ok: false, lesson: 'L' }, rounds: { review: 3 } } } }), idx: jobIndex([]), priority: 4 });
  assert.deepEqual(r.map((x) => x.kind), ['novice'], 'a revised lesson is re-simulated; reviews stop after 3 rounds (a visible gap)');
  assert.deepEqual(topicPipeline(t, { atlas: atlasOf({ topics: { [t]: { ...topic, status: 'stocked' } } }), idx: jobIndex([]), priority: 1 }), []);
});

test('learner signals: restock one set ahead (P1), transfer at first proof (P2), G7 patches, the next unit core at ≥ 50% Practiced (P5, no forms)', () => {
  const units = { ...stubUnits, 'sd-u0-request-path': { ...stubUnits['sd-u0-request-path'], status: 'stocked' } };
  const stocked = Object.fromEntries(['sd-ip-addresses', 'sd-dns', 'sd-dns-records', 'sd-dns-routing', 'sd-http', 'sd-client-server', 'sd-tcp-udp', 'sd-https-tls'].map((t) => [t, { ...stub(t), status: 'stocked' }]));
  const signal = { adopted: true, level: 'new', practiced: ['sd-ip-addresses', 'sd-dns', 'sd-dns-records'], proven: ['sd-ip-addresses'], unseen: { 'sd-dns': 2, 'sd-ip-addresses': 9, 'sd-dns-records': 6 }, patches: [{ topic: 'sd-dns', items: ['sd-dns/forge-1'], rate: 0.95 }] };
  const r = stockPlan({ course, units, atlas: atlasOf({ topics: stocked }), signal, probeSet: probes });
  const kinds = r.map((x) => `${x.kind}:${x.topic || x.unit}:${x.priority}`);
  assert.ok(kinds.includes('restock:sd-dns:1'), kinds.join(' '));
  assert.ok(!kinds.includes('restock:sd-ip-addresses:1'));
  assert.ok(kinds.includes('transfer:sd-ip-addresses:2'));
  assert.ok(kinds.includes('patch:sd-dns:1'));
  assert.ok(kinds.includes('outline:sd-u1-speed-and-apis:5'), 'unit 2 core starts once unit 1 is ≥ 50% Practiced');
  assert.equal(currentUnit(course, signal).current, 'sd-u0-request-path');
});

test('a scope bounds what is queued (the step-11 budget: unit 1, the probe pool, KC fixes)', () => {
  const scope = (x) => x.kind === 'probe' || x.unit === 'sd-u0-request-path';
  const r = stockPlan({ course, units: stubUnits, atlas: atlasOf({ fixes: [{ topic: 'sd-message-queues', applied: false }] }), signal: { adopted: true, level: 'some' }, probeSet: probes, scope });
  assert.deepEqual(r.map((x) => x.kind), ['probe', 'outline']);
});
