import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kahnOrder, assignTiers, routeFor, scopeClass } from '../../app/core/compile.js';

const t = (id, section, requires = [], extra = {}) => ({ id, section, requires: requires.map((r) => ({ topic: r, reason: 'r' })), serves: [], sources: [{ source: 's1', entry: id }], lens: { score: 0.5, reason: 'x' }, ...extra });

test('Kahn order uses (section rank, source order, id) and never reorders by tier', () => {
  const pass = { stage: { id: 'p' }, sections: [{ id: 'b', rank: 2 }, { id: 'a', rank: 1 }],
    topics: [t('z', 'b'), t('y', 'a', ['z']), t('x', 'a')] };
  assert.deepEqual(kahnOrder(pass), ['x', 'z', 'y']);
});

test('must is the requires-closure of outcome servers; score ≥ 0.40 is recommended', () => {
  const pass = { stage: { id: 'p' }, sections: [{ id: 'a', rank: 1 }],
    topics: [t('base', 'a'), t('top', 'a', ['base'], { serves: [{ outcome: 'o1', reason: 'r' }] }), t('extra', 'a', [], { lens: { score: 1, reason: 'x' } }), t('meh', 'a', [], { lens: { score: 0, reason: 'x' } })] };
  const sources = [{ id: 's1', kind: 'docs' }];
  const tiers = assignTiers([pass], { outcomes: [{ id: 'o1' }], groups: {}, sources, candidates: { items: [{ id: 'extra', spine: 1 }] } });
  assert.equal(tiers.base.tier, 'must');
  assert.deepEqual(tiers.base.why.via, ['top']);
  assert.equal(tiers.extra.tier, 'recommended');
  assert.equal(tiers.meh.tier, 'optional');
  assert.deepEqual(routeFor('working', ['base', 'top', 'extra', 'meh'], tiers, {}), ['base', 'top', 'extra']);
  assert.equal(scopeClass(16), 'chapter');
});

import { splitRun, mergeShortRuns, segment, compile, canonicalJson } from '../../app/core/compile.js';

test('DP split minimises Σ(n − 6)² within 3–8 topics, ties to the smallest cut vector', () => {
  const ids = Array.from({ length: 11 }, (_, i) => `t${i}`);
  assert.deepEqual(splitRun(ids, () => 2).map((u) => u.length), [5, 6]);
  assert.deepEqual(splitRun(Array.from({ length: 14 }, (_, i) => `t${i}`), () => 1).map((u) => u.length), [7, 7]);
  assert.deepEqual(splitRun(Array.from({ length: 8 }, (_, i) => `t${i}`), () => 4).map((u) => u.length), [4, 4]);
});

test('a run under 3 topics merges into its smaller neighbour, ties to the earlier', () => {
  assert.deepEqual(mergeShortRuns([{ section: 'a', topics: ['1', '2', '3', '4', '5'] }, { section: 'b', topics: ['6', '7'] }, { section: 'c', topics: ['8', '9', '10'] }]).map((r) => [r.section, r.topics.length]), [['a', 5], ['c', 5]]);
  assert.deepEqual(mergeShortRuns([{ section: 'a', topics: ['1', '2', '3'] }, { section: 'b', topics: ['4'] }, { section: 'c', topics: ['5', '6', '7'] }]).map((r) => [r.section, r.topics.length]), [['a', 4], ['c', 3]]);
  assert.deepEqual(segment([{ section: 'a', topics: ['1', '2', '3'] }], () => 1).length, 1);
});

function syntheticCourse(sections) {
  const topics = sections.flatMap(([sec, n], si) => Array.from({ length: n }, (_, i) => ({
    id: `${sec}-${i + 1}`, title: `${sec} ${i + 1}`, size: 'standard', est_min: 20, section: sec, mode_hint: 'quiz', kcs: [{ id: `${sec}-${i + 1}-a`, statement: 'a' }, { id: `${sec}-${i + 1}-b`, statement: 'b' }],
    serves: [{ outcome: 'o1', reason: 'r' }], requires: [], suggests: [], confusable_with: [], introduces: [`${sec} ${i + 1}`], uses: [], sources: [{ source: 's1', entry: `${sec}${i}` }],
    problem_ideas: ['1', '2', '3', '4', '5', '6'], depth_threads: [], lens: { score: 0.5, reason: 'x' }, _rank: si })));
  const pass = { stage: { id: 'st', title: 'Stage', outcome: ['o1'], assumes: [], provides: [] }, sections: sections.map(([sec], i) => ({ id: sec, title: sec.toUpperCase(), rank: i + 1 })), topics: topics.map(({ _rank, ...t }) => t), groups: {} };
  return {
    intent: { goal_text: 'x', pasted: [], chips: { level: 'new', target: 'curious', depth: 'working', daily_min: 60, days: ['mon', 'wed'] }, parsed_from: [] },
    coursePass: { course: { id: 'syn', title: 'Synthetic', archetype: 'concept', unit_prefix: 'syn' }, outcomes: [{ id: 'o1', text: 'x', observable: 'y' }], exclusions: [], stages: [{ id: 'st', title: 'Stage', outcome: ['o1'], assumes: [], provides: [], topic_estimate: topics.length }] },
    architect: [pass], sources: { entries: [{ id: 's1', kind: 'docs', ref: 'r', fetched: '2026-11-17', sha256: 'a'.repeat(64), sections: [] }] }, candidates: null,
  };
}

test('compile: an oversized section is DP-split and a 2-topic section merges into its smaller neighbour', () => {
  const out = compile(syntheticCourse([['big', 11], ['tiny', 2], ['tail', 4]]));
  const units = out.course.stages[0].units.map((u) => [u, out.units[u].topics.length]);
  assert.deepEqual(units, [['syn-u1-big-1', 5], ['syn-u2-big-2', 6], ['syn-u3-tail', 6]]);
  assert.deepEqual(out.units['syn-u3-tail'].topics.slice(0, 2).map((t) => t.id), ['tiny-1', 'tiny-2']);
  assert.equal(canonicalJson(compile(syntheticCourse([['big', 11], ['tiny', 2], ['tail', 4]])).course), canonicalJson(out.course));
});

test('compile: a course of ≤ 2 topics is one unit', () => {
  const out = compile(syntheticCourse([['solo', 2]]));
  assert.deepEqual(out.course.stages[0].units, ['syn-u1-solo']);
  assert.equal(out.course.scope_class, 'topic');
});
