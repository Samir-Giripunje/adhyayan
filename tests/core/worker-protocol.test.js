import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { makeRoot, fakeEnv, readRoot, CODE, COURSE, U1 } from './desk-fixture.js';
import { adhy, signal, jobs, worker } from './worker-fixture.js';

test('/adhy-work protocol: job next leases P0 Forge first with prompt, schema and out paths; job done runs the gates; G3 verifies the set', () => {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  signal(root, {});
  const add = adhy(root, ['job', 'add', 'forge', '--course', COURSE, '--topic', 'emb-features', '--level', 'harder', '--count', '3']);
  assert.match(add.stdout, /queued forge-emb-features \(P0, interactive: \/adhy-work runs it\)/);
  const bg = adhy(root, ['job', 'next', '--json', '--background']);
  assert.notEqual(JSON.parse(bg.stdout).id, 'forge-emb-features', 'the background worker never leases P0');
  const next = JSON.parse(adhy(root, ['job', 'next', '--json']).stdout);
  assert.equal(next.id, 'forge-emb-features');
  for (const k of ['skill', 'prompt', 'schema', 'out']) assert.ok(existsSync(next[k]) || k === 'out', k);
  const prompt = readFileSync(next.prompt, 'utf8');
  assert.match(prompt, /^Mode: forge/);
  assert.match(prompt, /"count": 3/);
  const out = spawnSync('node', ['-e', `import('${join(CODE, 'tests', 'fixtures', 'fake-agent.mjs')}').then((m) => process.stdout.write(JSON.stringify(m.respond(require('fs').readFileSync(${JSON.stringify(next.prompt)}, 'utf8')))))`], { env: fakeEnv(root), encoding: 'utf8' });
  mkdirSync(join(next.out, '..'), { recursive: true });
  writeFileSync(next.out, out.stdout);
  const done = adhy(root, ['job', 'done', next.id]);
  assert.match(done.stdout, /staged for G3/, done.stdout);
  assert.match(done.stdout, /\+ solve-emb-features/);
  const s = JSON.parse(adhy(root, ['job', 'next', '--json']).stdout);
  assert.equal(s.kind, 'solve');
  const solved = spawnSync('node', ['-e', `import('${join(CODE, 'tests', 'fixtures', 'fake-agent.mjs')}').then((m) => process.stdout.write(JSON.stringify(m.respond(require('fs').readFileSync(${JSON.stringify(s.prompt)}, 'utf8')))))`], { env: fakeEnv(root), encoding: 'utf8' });
  writeFileSync(s.out, solved.stdout);
  const d2 = adhy(root, ['job', 'done', s.id]);
  assert.match(d2.stdout, /3 Forge items integrated/, d2.stdout);
  const forge = readRoot(root, 'atlas', 'topics', 'emb-features', 'items.json').filter((x) => x.id.includes('/forge-'));
  assert.equal(forge.length, 3);
  assert.ok(forge.every((x) => x.origin === 'generated' && x.use === 'set' && x.provenance.job === 'forge-emb-features'));
});

test('a job whose inputs change while it runs is re-bound to the current files and re-queued once, not looped', () => {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  signal(root, {});
  adhy(root, ['job', 'add', 'forge', '--course', COURSE, '--topic', 'emb-features', '--level', 'same', '--count', '3']);
  const run = () => {
    const next = JSON.parse(adhy(root, ['job', 'next', '--json', '--max-priority', '0']).stdout);
    const out = spawnSync('node', ['-e', `import('${join(CODE, 'tests', 'fixtures', 'fake-agent.mjs')}').then((m) => process.stdout.write(JSON.stringify(m.respond(require('fs').readFileSync(${JSON.stringify(next.prompt)}, 'utf8')))))`], { env: fakeEnv(root), encoding: 'utf8' });
    mkdirSync(join(next.out, '..'), { recursive: true });
    writeFileSync(next.out, out.stdout);
    return next;
  };
  const first = run();
  const tp = join(root, 'atlas', 'topics', 'emb-features', 'topic.json');
  writeFileSync(tp, JSON.stringify({ ...JSON.parse(readFileSync(tp, 'utf8')), est_min: 99 }, null, 2));
  const d1 = adhy(root, ['job', 'done', first.id]);
  assert.match(d1.stdout, /inputs changed \(topic\); re-bound and re-queued/, d1.stdout);
  const spec = readRoot(root, 'desk', 'jobs', first.id, 'spec.json');
  assert.equal(spec.inputs.topic.sha256, createHash('sha256').update(readFileSync(tp, 'utf8')).digest('hex'), 'bound to the file as it is now');
  assert.equal(spec.request.topic, 'emb-features');
  const second = run();
  assert.equal(second.id, first.id);
  const d2 = adhy(root, ['job', 'done', second.id]);
  assert.match(d2.stdout, /staged for G3/, d2.stdout);
});

test('critic KC fixes reach the author first: kcfix bumps the KC version and marks the fix applied', () => {
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  writeFileSync(join(root, 'courses', COURSE, 'author-fixes.json'), JSON.stringify({ schema: 'adhy.author-fixes/1', fixes: [{ finding: 'f1', severity: 'blocking', topic: 'emb-keyword-gap', kc: readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').kcs[0].id, claim: 'x', fix: 'y', applied: false }] }));
  signal(root, { scope: `${U1},kcfix` });
  const dry = adhy(root, ['stock', '--course', COURSE, '--dry-run']);
  assert.match(dry.stdout.split('\n')[0], /would queue kcfix emb-keyword-gap \(P1\)/);
  assert.doesNotMatch(dry.stdout, /lesson emb-keyword-gap/, 'no lesson until the fix is applied');
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--max-jobs', '1']);
  assert.match(r.stdout, /→ v2/);
  const fx = readRoot(root, 'courses', COURSE, 'author-fixes.json').fixes[0];
  assert.equal(fx.applied, true);
  assert.equal(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').kcs[0].version, 2);
});

test('a Forge set off the requested rungs is rejected by the Referee with the rungs in the note', () => {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  signal(root, {});
  adhy(root, ['job', 'add', 'forge', '--course', COURSE, '--topic', 'emb-features', '--level', 'harder', '--levels', '5', '--count', '3']);
  const next = JSON.parse(adhy(root, ['job', 'next', '--json', '--max-priority', '0']).stdout);
  assert.equal(next.id, 'forge-emb-features');
  assert.match(readFileSync(next.prompt, 'utf8'), /every item's level must be one of 5/);
  const out = spawnSync('node', ['-e', `import('${join(CODE, 'tests', 'fixtures', 'fake-agent.mjs')}').then((m) => process.stdout.write(JSON.stringify(m.respond(require('fs').readFileSync(${JSON.stringify(next.prompt)}, 'utf8')))))`], { env: fakeEnv(root), encoding: 'utf8' });
  mkdirSync(join(next.out, '..'), { recursive: true });
  writeFileSync(next.out, out.stdout);
  const done = adhy(root, ['job', 'done', next.id]);
  assert.match(done.stdout, /but the learner asked for L5/, done.stdout);
  assert.equal(readRoot(root, 'desk', 'jobs', next.id, 'state.json').state, 'queued', 'retried with the note');
});

test('author contract flow: a lesson in the old beat format or the answer-first format is rejected (G1 format); an answer the novice cannot restate goes back to the author', () => {
  for (const [env, was] of [['FAKE_LEGACY_LESSON', /came back as a lesson in the old beat format/], ['FAKE_V2_LESSON', /came back as an answer-first lesson/]]) {
    const old = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
    signal(old, { scope: U1 });
    const r = adhy(old, ['worker', '--course', COURSE, '--port', '0', '--max-jobs', '1'], { [env]: '1' });
    assert.match(r.stdout, /G1 format: return a flow lesson/, r.stdout);
    assert.match(readRoot(old, 'desk', 'jobs', 'lesson-emb-keyword-gap', 'state.json').note || JSON.stringify(readRoot(old, 'desk', 'jobs', 'lesson-emb-keyword-gap', 'state.json')), was);
    assert.equal(readRoot(old, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').status, 'stub', 'nothing integrated');
  }
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  const u = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_NOVICE_UNCLEAR: '1' });
  assert.match(u.stdout, /lesson revision lesson-emb-keyword-gap-r2 queued after G4 novice/, u.stdout);
  assert.match(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json').novice.notes[0], /after reading the hook, the guess and the answer, the novice could not say what the topic is/);
});
