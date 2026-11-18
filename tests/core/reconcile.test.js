import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, termKey, stagePlan, planErrors, stageCycle, applyPatch, patchScope } from '../../app/core/reconcile.js';

const SOURCES = { entries: [
  { id: 'guide', kind: 'syllabus', sections: [
    { id: 'gears', title: 'Gears', entries: [{ id: 'gears', title: 'Gears' }, { id: 'gear-ratios', title: 'Gear ratios' }] },
    { id: 'springs', title: 'Springs', entries: [{ id: 'springs', title: 'Springs' }, { id: 'spring-rate', title: 'Spring rate' }] },
  ] },
  { id: 'notes', kind: 'toc', sections: [{ id: 'levers', title: 'Levers', entries: [{ id: 'levers', title: 'Levers' }] }] },
] };
const T = (id, extra = {}) => ({
  id: `wd-${id}`, title: id.replace(/-/g, ' '), size: 'standard', est_min: 8, section: 's1', mode_hint: 'quiz',
  kcs: [{ id: `kc-${id}`, statement: `Statement ${id} ${id.length}` }], serves: [{ outcome: 'o1', reason: 'needed' }], requires: [], suggests: [], confusable_with: [],
  introduces: [], uses: [], sources: [{ source: 'guide', entry: 'gears/gears' }], problem_ideas: [], depth_threads: [], lens: { score: 0.5, reason: 'r' }, ...extra,
});
const P = (n, topics, stage = {}) => ({ stage: { id: `wd-p${n}`, title: `Stage ${n}`, outcome: ['o1'], assumes: [], provides: [], ...stage }, sections: [{ id: 's1', title: 'S1', rank: 1 }, { id: 's2', title: 'S2', rank: 2 }], topics, groups: {} });
const PLAN = [{ stage: 'wd-p1', topics: [{ id: 'wd-gear-basics', title: 'Gear basics' }, { id: 'wd-gear-trains', title: 'Gear trains' }] }, { stage: 'wd-p2', topics: [{ id: 'wd-spring-rate', title: 'Spring rate' }] }];
const opts = { plan: PLAN, sources: SOURCES, prefix: 'wd' };
const byId = (passes) => Object.fromEntries(passes.flatMap((p) => p.topics.map((t) => [t.id, t])));

test('reconcile: a cross-stage prerequisite whose id drifted from the plan resolves to the real topic (by the planned title, or by a near id); a ref nothing matches is left for a patch', () => {
  const passes = [
    P(1, [T('gears-basic', { title: 'Gear basics' }), T('gear-train', { title: 'Gear trains' })]),
    P(2, [T('spring-rate', { requires: [{ topic: 'wd-gear-basics', reason: 'planned id' }, { topic: 'wd-gear-train', reason: 'exact' }] }), T('spring-fatigue', { requires: [{ topic: 'wd-spring-rates', reason: 'near id' }, { topic: 'wd-ghost', reason: 'nothing like it' }], suggests: ['wd-ghost'], confusable_with: ['wd-gear-trains'] })]),
  ];
  const { passes: out, changes } = reconcile(passes, opts);
  const t = byId(out);
  assert.deepEqual(t['wd-spring-rate'].requires.map((r) => r.topic), ['wd-gears-basic', 'wd-gear-train']);
  assert.deepEqual(t['wd-spring-fatigue'].requires.map((r) => r.topic), ['wd-spring-rate', 'wd-ghost']);
  assert.deepEqual(t['wd-spring-fatigue'].suggests, [], 'a soft link to nothing is dropped');
  assert.deepEqual(t['wd-spring-fatigue'].confusable_with, ['wd-gear-train']);
  assert.deepEqual(changes.filter((c) => c.kind === 'requires').map((c) => `${c.from} → ${c.to}`), ['wd-gear-basics → wd-gears-basic', 'wd-spring-rates → wd-spring-rate']);
  assert.deepEqual(passes[1].topics[0].requires[0].topic, 'wd-gear-basics', 'the input is not mutated');
  assert.deepEqual(reconcile(out, opts).changes.filter((c) => c.kind !== 'link-dropped'), [], 'reconcile is idempotent');
});

test('reconcile: a topic two stages both wrote is merged into the earlier one (serves, terms and citations kept, references rewired); a clashing id with different content is renamed; a shared title alone is not a duplicate', () => {
  const shared = (extra) => T('shared', { title: 'Shared idea', kcs: [{ id: 'kc-shared', statement: 'A shared idea links gears and springs together.' }], ...extra });
  const passes = [
    P(1, [shared({ introduces: ['shared idea'] }), T('gear-basics', { title: 'Gear basics' }), T('review', { title: 'Review', kcs: [{ id: 'kc-review-1', statement: 'Gear ratios multiply torque by tooth counts.' }] })]),
    P(2, [
      shared({ id: 'wd-shared-idea', kcs: [{ id: 'kc-shared-2', statement: 'A shared idea links springs and gears together.' }], serves: [{ outcome: 'o2', reason: 'needed' }], introduces: ['coupling'], sources: [{ source: 'notes', entry: 'levers/levers' }] }),
      T('spring-fatigue', { requires: [{ topic: 'wd-shared-idea', reason: 'builds on it' }] }),
      T('gear-basics', { title: 'Spring rate deep dive', kcs: [{ id: 'kc-sr', statement: 'Stiffer springs store more energy per millimetre.' }] }),
      T('spring-fatigue-2', { requires: [{ topic: 'wd-gear-basics', reason: 'local' }] }),
      T('review-2', { title: 'Review', kcs: [{ id: 'kc-review-2', statement: 'Fatigue cracks start at surface flaws under load.' }] }),
    ]),
  ];
  const { passes: out, changes } = reconcile(passes, opts);
  const t = byId(out);
  assert.deepEqual(out[1].topics.map((x) => x.id), ['wd-spring-fatigue', 'wd-gear-basics-2', 'wd-spring-fatigue-2', 'wd-review-2']);
  assert.deepEqual(t['wd-shared'].serves.map((s) => s.outcome), ['o1', 'o2'], 'serves are kept, so no outcome loses its must topic');
  assert.deepEqual(t['wd-shared'].introduces, ['shared idea', 'coupling']);
  assert.deepEqual(t['wd-shared'].sources.map((s) => s.source), ['guide', 'notes']);
  assert.deepEqual(t['wd-spring-fatigue'].requires.map((r) => r.topic), ['wd-shared']);
  assert.deepEqual(t['wd-spring-fatigue-2'].requires.map((r) => r.topic), ['wd-gear-basics-2'], 'a renamed clash keeps its own stage\'s references');
  assert.ok(t['wd-review'] && t['wd-review-2'], 'two different "Review" topics both stay');
  assert.deepEqual(changes.filter((c) => ['duplicate', 'id-clash'].includes(c.kind)).map((c) => c.kind), ['duplicate', 'id-clash']);
});

test('reconcile: duplicate KC ids are renamed; a citation to a moved or misspelt entry is fixed, an unresolvable one dropped when the topic has another, and kept for a patch when it is the only one', () => {
  const passes = [P(1, [
    T('a', { kcs: [{ id: 'kc-x', statement: 'one' }] }),
    T('b', { kcs: [{ id: 'kc-x', statement: 'two' }], sources: [{ source: 'guide', entry: 'gears/spring-rate' }, { source: 'guide', entry: 'springs/Gear ratios' }] }),
    T('c', { sources: [{ source: 'guide', entry: 'gears/made-up' }, { source: 'notes', entry: 'levers/levers' }, { source: 'nope', entry: 'x/y' }] }),
    T('d', { sources: [{ source: 'guide', entry: 'nowhere/made-up' }] }),
    T('e', { sources: [{ source: 'guide', entry: 'springs/made-up' }] }),
  ])];
  const { passes: out, changes } = reconcile(passes, opts);
  const t = byId(out);
  assert.equal(t['wd-b'].kcs[0].id, 'kc-x-2');
  assert.deepEqual(t['wd-b'].sources.map((s) => s.entry), ['springs/spring-rate', 'gears/gear-ratios']);
  assert.deepEqual(t['wd-c'].sources.map((s) => `${s.source}/${s.entry}`), ['guide/gears/gears', 'notes/levers/levers'], 'the missing entry falls back to its section; the unknown source is dropped');
  assert.deepEqual(t['wd-d'].sources.map((s) => s.entry), ['nowhere/made-up'], 'the only citation is left for a patch');
  assert.deepEqual(t['wd-e'].sources.map((s) => s.entry), ['springs/springs']);
  assert.deepEqual(changes.filter((c) => c.kind === 'citation-dropped').map((c) => c.citation), ['nope/x/y']);
});

test('reconcile: term-first-use — a variant spelling is aligned, a term used before the topic that introduces it is introduced at its first use, a stage\'s provides wording wins', () => {
  const passes = [
    P(1, [T('a', { introduces: ['gear ratios'], uses: ['spring rates'] }), T('b', { uses: ['gear-ratios', 'torque'] })], { provides: ['gear ratio'] }),
    P(2, [T('c', { introduces: ['Spring rates'] }), T('d', { uses: ['spring rate'] })], { assumes: ['gear ratio'], provides: ['spring rate'] }),
  ];
  const { passes: out, changes } = reconcile(passes, opts);
  const t = byId(out);
  assert.deepEqual(t['wd-a'].introduces, ['gear ratio', 'spring rate']);
  assert.deepEqual(t['wd-a'].uses, []);
  assert.deepEqual(t['wd-b'].uses, ['gear ratio', 'torque'], 'a term nobody introduces is left for a patch');
  assert.deepEqual(t['wd-c'].introduces, ['spring rate'], 'the stage provides "spring rate": its wording wins over "Spring rates"');
  assert.deepEqual(changes.filter((c) => c.kind === 'term-spelling').map((c) => `${c.from} → ${c.to}`), ['gear ratios → gear ratio', 'Spring rates → spring rate'], 'a respelling covers every use of the variant');
  assert.deepEqual(changes.filter((c) => c.kind === 'term-order').map((c) => [c.topic, c.term, c.introduced_by]), [['wd-a', 'spring rate', 'wd-c']]);
  assert.equal(termKey('Gear-Ratios'), termKey('gear ratio'));
  assert.equal(termKey('queries'), termKey('query'));
  assert.equal(termKey('indexes'), termKey('index'));
});

test('the stage plan: one entry per stage, prefixed and unique ids; patch scope and patch application touch only the named topics', () => {
  const cp = { course: { unit_prefix: 'wd' }, stages: [{ id: 'wd-p1' }, { id: 'wd-p2' }] };
  assert.deepEqual(planErrors(cp, PLAN), []);
  assert.deepEqual(planErrors(cp, [PLAN[0], { stage: 'wd-p3', topics: [{ id: 'xx-a', title: 'A' }, { id: 'wd-gear-basics', title: 'Again' }] }]), ['/plan: stage wd-p3 is not a stage of the course pass', '/plan/wd-p3: topic id xx-a must start with "wd-"', '/plan/wd-p3: topic id wd-gear-basics is planned twice', '/plan: stage wd-p2 has no planned topics']);
  assert.deepEqual(stagePlan(cp, [PLAN[1]]).map((s) => [s.stage, s.topics.length]), [['wd-p1', 0], ['wd-p2', 1]]);
  const pass = P(1, [T('a'), T('b', { kcs: [{ id: 'kc-bee', statement: 's' }] }), T('c'), T('d', { section: 's2' })]);
  const s1 = patchScope([{ id: 'P', target: 'wd-a', message: 'cites unknown entry' }, { id: 'f1', target: 'kc-bee', claim: 'wrong' }], pass);
  assert.deepEqual([s1.full, [...s1.named], [...s1.editable]], [false, ['wd-a', 'wd-b'], ['wd-a', 'wd-b']]);
  const s2 = patchScope([{ id: 'P', target: 'wd-p1', message: 'provides "cam" but no topic introduces it' }], pass);
  assert.deepEqual([s2.full, s2.whole, s2.editable.size], [false, true, 4], 'a stage-level item may change any topic of the stage');
  assert.equal(patchScope([{ id: 'L11', target: 'wd-u1-s1', message: '9 topics' }], pass).full, true, 'a unit-size problem needs the whole stage');
  assert.equal(patchScope([{ id: 'f2', rule: 'L9', target: 'wd-p1', claim: 'too big' }], pass).full, true);
  const out = applyPatch(pass, { topics: [{ ...T('a'), title: 'A, fixed' }, T('new', { section: 's1' })], remove: ['wd-c'] });
  assert.deepEqual(out.topics.map((x) => x.id), ['wd-a', 'wd-b', 'wd-new', 'wd-d']);
  assert.equal(out.topics[0].title, 'A, fixed');
  assert.equal(out.topics[1], pass.topics[1], 'an unnamed topic is the same object, untouched');
  assert.deepEqual(stageCycle(P(1, [T('a', { requires: [{ topic: 'wd-b', reason: 'r' }] }), T('b', { requires: [{ topic: 'wd-a', reason: 'r' }] }), T('c')])), ['wd-a', 'wd-b', 'wd-a']);
});
