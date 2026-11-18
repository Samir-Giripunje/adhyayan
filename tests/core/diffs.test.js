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
  assert.deepEqual(f1.changes, [{ op: 'retier', topic: 'sd-dns', from: 'must', to: 'must', minutes_delta: 0, why: 'No tier changes: sd-dns stays must through another outcome or a requires-closure (critic f1)' }], 'f1 targeted the old combined DNS topic; after the split, records and routing serve o4 and sd-dns stays must through their requires-closure');
  const f3 = out.learner[2];
  assert.ok(f3.diff.changes.some((c) => c.op === 'retier' && c.topic === 'sd-reverse-proxy' && c.to === 'optional'));
  assert.ok(out.learner[3].diff.changes.some((c) => c.op === 'edge' && c.topic === 'sd-case-payment-system' && c.from.requires === 'sd-sagas'));
  const course = readJson('courses/system-design/course.json');
  const after = applyAcceptedDiffs(course, out.learner.map((d) => d.diff), { [f3.diff.id]: 'accepted' });
  assert.ok(course.committed_route.topics.includes('sd-reverse-proxy') && !after.committed_route.topics.includes('sd-reverse-proxy'));
  assert.equal(after.committed_route.topics.length, course.committed_route.topics.length + f3.route_delta);
  assert.deepEqual(after.committed_route.from.diffs, [f3.diff.id]);
  assert.equal(applyAcceptedDiffs(course, out.learner.map((d) => d.diff), { [f3.diff.id]: 'rejected' }), course);
  const survey = withDepth(course, 'survey');
  assert.ok(survey.committed_route.topics.every((t) => course.placements[t].tier === 'must'));
  assert.equal(classifyFinding({ target: 'kc-x', fix: 'State: something' }, new Set()).kind, 'author');
});

