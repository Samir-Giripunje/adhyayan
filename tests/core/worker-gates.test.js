import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRoot, readRoot, COURSE, U1 } from './desk-fixture.js';
import { adhy, signal, jobs, worker } from './worker-fixture.js';

test('G3 disagreement: patch jobs revise the disputed item twice, then the Referee leaves a visible gap', () => {
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_DISPUTE: '1' });
  assert.equal(r.status, 0, r.stderr);
  const js = jobs(root);
  const rounds = readRoot(root, 'desk', 'rounds.json');
  assert.ok(Object.keys(rounds).length >= 1 && Object.values(rounds).every((n) => n === 2), JSON.stringify(rounds));
  assert.equal(js.filter((j) => j.spec.kind === 'patch').length, 2 * Object.keys(rounds).length, r.stdout);
  const gap = js.find((j) => j.state.state === 'blocked' || (j.state.history.some((h) => /dropped 1 disputed/.test(h.note || ''))));
  assert.ok(gap, r.stdout);
  assert.match(r.stdout, /disputed item\(s\) → patch job patch-emb-keyword-gap \(round 1\)/);
  assert.match(r.stdout, /round 2/);
});

test('G4 novice: an assumed term sends the lesson back with the note; after 2 revisions the topic keeps a visible gap', () => {
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_NOVICE_GAP: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lesson revision lesson-emb-keyword-gap-r2 queued after G4 novice/);
  const v = readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json');
  assert.match(v.gap[0], /G4 novice: still failing after 2 lesson revisions/);
  assert.match(v.novice.notes[0], /quantum flux/);
  assert.equal(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').status, 'drafted', 'never marked stocked over a G4 failure');
  const rev = jobs(root).find((j) => j.id === 'lesson-emb-keyword-gap-r2');
  const inputs = readFileSync(join(root, 'desk', 'jobs', rev.id, 'inputs', 'inputs.json'), 'utf8');
  assert.match(inputs, /quantum flux/, 'the author sees the novice notes');
  // a lesson job yields a flow lesson, and its revision is sent back to the author in the flow fields
  const t = readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json');
  assert.ok(Array.isArray(t.flow) && t.hook?.guess && t.recap?.ask, 'the integrated lesson is a flow lesson');
  for (const k of ['example', 'how', 'check']) assert.equal(t[k], undefined, k);
  assert.ok(t.parts[0].beats[0].blocks.every((x) => /^blk-emb-keyword-gap-(hook|recap|deeper\d+|one-real-case|apply-it-once|rule-behind-case|work-one-case)-0[1-3]$/.test(x.id)), 'block ids from the step ids');
  assert.match(t.recap.pitfall, /\(revision 2\)/, 'both revisions were integrated');
  const lesson = JSON.parse(inputs).revise.lesson;
  assert.deepEqual(Object.keys(lesson).filter((k) => ['hook', 'answer', 'flow', 'deeper', 'visual_fit', 'example', 'how', 'check', 'parts'].includes(k)).sort(), ['answer', 'deeper', 'flow', 'hook', 'visual_fit']);
  assert.ok(JSON.parse(inputs).size_rules.main_words_max > 0, 'size rules come from FLOW_CAPS');
  assert.equal(JSON.parse(inputs).exemplar.topic.flow.length, 4, 'the flow exemplar');
});

test('G4 critic: blocking findings go to patch jobs; after 3 reviews that still block, the topic keeps a visible gap (never stocked)', () => {
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_REVIEW_BLOCK: '1' });
  assert.equal(r.status, 0, r.stderr);
  const reviews = jobs(root).filter((j) => j.spec.kind === 'review');
  assert.equal(reviews.length, 3, r.stdout);
  assert.match(r.stdout, /visible gap — 1 critic finding\(s\) after 3 reviews/);
  const v = readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json');
  assert.equal(v.rounds.review, 3);
  assert.equal(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').status, 'drafted');
  assert.equal(readRoot(root, 'desk', 'queue.json').summary.gaps.some((g) => g.id === 'topic:emb-keyword-gap'), true, 'the queue screen lists the topic gap');
});

test('a visible gap can be reopened once by the user: one more repair round and a final review, logged in verify.json', () => {
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_REVIEW_BLOCK: '1' });
  assert.ok(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json').gap);
  const re = adhy(root, ['gap', 'reopen', 'emb-keyword-gap', '--course', COURSE, '--note', 'test']);
  assert.match(re.stdout, /gap reopened by the user/);
  assert.match(re.stdout, /patch job patch-emb-keyword-gap/);
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0']);
  assert.equal(r.status, 0, r.stderr);
  const v = readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json');
  assert.equal(v.reopened.length, 1);
  assert.equal(v.reopened[0].by, 'user');
  assert.equal(v.gap, undefined);
  assert.equal(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').status, 'stocked', r.stdout);
  assert.throws(() => { const x = adhy(root, ['gap', 'reopen', 'emb-keyword-gap', '--course', COURSE]); if (x.status) throw new Error(x.stderr); });
});
