import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffsFromFindings, applyAcceptedDiffs, withDepth, classifyFinding } from '../../app/core/diffs.js';
import { readCompileInputs, validator, at } from '../../tools/node.mjs';
import { readJson } from './course-fixtures.js';

test('the critic’s findings become learner diffs (tiers, edges), author fixes and architect items; accepted diffs change the route', () => {
  const dir = at('courses', 'system-design');
  const inputs = readCompileInputs(dir);
  const findings = readJson('courses/system-design/findings/2.json');
  const out = diffsFromFindings(inputs, findings, { created: '2026-11-18', prefix: 'system-design-critic' });
  assert.deepEqual(out.learner.map((d) => d.finding), ['f1', 'f2', 'f3', 'f4']);
  assert.deepEqual(out.author.map((d) => d.finding), ['f5', 'f6', 'f7', 'f10', 'f11']);
  assert.deepEqual(out.architect.map((d) => d.finding), ['f8', 'f9']);
  const v = validator();
  for (const [i, d] of out.learner.entries()) {
    assert.deepEqual(v('diff', d.diff), []);
    assert.deepEqual(d.diff, readJson(`courses/system-design/diffs/${i + 1}.json`), 'the committed diff files are this function’s output');
  }
  const f1 = out.learner[0].diff;
  assert.deepEqual(f1.changes.find((c) => c.topic === 'sd-dns'), { op: 'retier', topic: 'sd-dns', from: 'must', to: 'optional', minutes_delta: -inputs.architect.flatMap((p) => p.topics).find((t) => t.id === 'sd-dns').est_min, why: f1.changes.find((c) => c.topic === 'sd-dns').why });
  assert.ok(out.learner[3].diff.changes.some((c) => c.op === 'edge' && c.topic === 'sd-case-payment-system' && c.from.requires === 'sd-sagas'));
  const course = readJson('courses/system-design/course.json');
  const after = applyAcceptedDiffs(course, out.learner.map((d) => d.diff), { [f1.id]: 'accepted' });
  assert.ok(!after.committed_route.topics.includes('sd-dns'));
  assert.equal(after.committed_route.topics.length, course.committed_route.topics.length + out.learner[0].route_delta);
  assert.deepEqual(after.committed_route.from.diffs, [f1.id]);
  assert.equal(applyAcceptedDiffs(course, out.learner.map((d) => d.diff), { [f1.id]: 'rejected' }), course);
  const survey = withDepth(course, 'survey');
  assert.ok(survey.committed_route.topics.every((t) => course.placements[t].tier === 'must'));
  assert.equal(classifyFinding({ target: 'kc-x', fix: 'State: something' }, new Set()).kind, 'author');
});

