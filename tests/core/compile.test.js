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
