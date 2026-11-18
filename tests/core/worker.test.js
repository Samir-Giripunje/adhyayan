import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { makeRoot, fakeEnv, readRoot, CODE, COURSE, U1 } from './desk-fixture.js';

const ADHY = join(CODE, 'tools', 'adhy.mjs');
const adhy = (root, args, extra = {}) => spawnSync('node', [ADHY, ...args], { cwd: CODE, env: fakeEnv(root, extra), encoding: 'utf8', timeout: 300e3 });
const signal = (root, s) => { mkdirSync(join(root, 'desk'), { recursive: true }); writeFileSync(join(root, 'desk', 'signal.json'), JSON.stringify({ [COURSE]: { adopted: true, level: 'some', ...s } })); };
const jobs = (root) => (existsSync(join(root, 'desk', 'jobs')) ? readdirSync(join(root, 'desk', 'jobs')).map((id) => ({ id, spec: readRoot(root, 'desk', 'jobs', id, 'spec.json'), state: readRoot(root, 'desk', 'jobs', id, 'state.json') })) : []);
const worker = (root) => readRoot(root, 'desk', 'worker.json');
const TWO = ['emb-keyword-gap', 'emb-features'];

test('step 10 exit: the worker stocks topics for real through the job protocol (fake CLI): lesson → stock → forms → G3 → G4 → stocked, tokens per job', () => {
  const root = makeRoot({ stubTopics: TWO, stubUnit: false });
  signal(root, { scope: `${U1},probe` });
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--claude-effort', 'xhigh', '--codex-effort', 'medium']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /every flag present \(-p --safe-mode --tools --no-session-persistence --output-format --json-schema --system-prompt --model --effort\)/);
  assert.match(r.stdout, /probe ok/);
  assert.match(r.stdout, /worker · effort: claude xhigh · codex critic medium/);
  assert.match(r.stdout, /▶ lesson-emb-features \(P1, adhy-author, claude xhigh\)/);
  for (const t of TWO) assert.equal(readRoot(root, 'atlas', 'topics', t, 'topic.json').status, 'stocked', t);
  const js = jobs(root);
  const kinds = new Set(js.map((j) => j.spec.kind));
  for (const k of ['lesson', 'stock', 'forms', 'solve', 'novice', 'review', 'probe']) assert.ok(kinds.has(k), k);
  for (const j of js) {
    assert.equal(j.state.state, 'accepted', `${j.id}: ${JSON.stringify(j.state.gap || j.state.note)}`);
    assert.ok(j.state.usage.length >= 1 && j.state.usage.every((u) => u.output > 0 && u.model), `${j.id} records tokens per call`);
    assert.ok(j.state.history.some((h) => h.by?.startsWith('worker:')), `${j.id} leased by the background worker`);
  }
  assert.equal(js.find((j) => j.spec.kind === 'review').state.usage[0].vendor, 'codex', 'G4 critic runs on the other vendor');
  for (const j of js) assert.equal(j.state.usage[0].effort, j.state.usage[0].vendor === 'codex' ? 'medium' : 'xhigh', `${j.id} records the effort it ran at`);
  const sent = readFileSync(join(root, '.fake-state', 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c.mode !== 'cli-probe');
  assert.equal(sent.length, js.reduce((a, j) => a + j.state.usage.length, 0), 'one CLI call per recorded job call');
  for (const c of sent) assert.equal(c.effort, c.cli === 'codex' ? 'medium' : 'xhigh', `${c.cli} ${c.mode} got the effort on its command line`);
  assert.ok(readRoot(root, 'atlas', 'topics', 'emb-model', 'placement.json').length === 2, 'probe pool written for the stub probe topic');
  const v = adhy(root, ['validate', '--course', COURSE]);
  assert.match(v.stdout, /blocking lints: 0 · schema errors: 0 · G1 failures: 0/, v.stdout);
  const q = readRoot(root, 'desk', 'queue.json');
  assert.equal(q.summary.blocked, 0);
  assert.equal(q.worker.state, 'off', 'the worker says it stopped when the queue drained');
});

test('session-only fallback: a refused headless probe switches the worker off with the §11.2 message', () => {
  const root = makeRoot({ stubTopics: TWO, stubUnit: false });
  signal(root, {});
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_MODE: 'refuse' });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /Background stocking unavailable for claude: stocking runs while \/adhy-work is open \(auth:/);
  const w = worker(root);
  assert.equal(w.state, 'unavailable');
  assert.equal(w.message, 'Background stocking unavailable for claude: stocking runs while /adhy-work is open');
  assert.equal(readRoot(root, 'desk', 'queue.json').worker.status.label, 'Background stocking unavailable for claude');
});

test('a refusal after the probe returns the job unharmed (attempt 0) and falls back to session-only', () => {
  const root = makeRoot({ stubTopics: TWO, stubUnit: false });
  signal(root, {});
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--concurrency', '1'], { FAKE_MODE: 'refuse-jobs' });
  assert.equal(r.status, 3, r.stdout);
  const j = jobs(root).find((x) => x.state.history.some((h) => h.state === 'leased'));
  assert.equal(j.state.state, 'queued');
  assert.equal(j.state.attempt, 0);
  assert.equal(worker(root).state, 'unavailable');
});

test('quota-out pauses the worker until reset; the job goes back to the queue and is not counted as an attempt', () => {
  const root = makeRoot({ stubTopics: TWO, stubUnit: false });
  signal(root, {});
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--concurrency', '1', '--exit-on-quota'], { FAKE_MODE: 'quota-jobs' });
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stdout, /quota-out: the worker pauses until/);
  const w = worker(root);
  assert.equal(w.state, 'paused');
  assert.ok(w.until > Date.now() + 30 * 60e3, 'the reset time comes from the CLI message');
  const j = jobs(root).find((x) => x.state.history.some((h) => h.state === 'leased'));
  assert.equal(j.state.state, 'queued');
  assert.equal(j.state.attempt, 0);
  assert.match(j.state.history.at(-1).note, /quota-out/);
  assert.match(readRoot(root, 'desk', 'queue.json').worker.status.label, /paused \(quota\) until/);
});

test('an unknown flag is reported as unknown, not as a headless refusal', () => {
  const root = makeRoot({ stubTopics: TWO, stubUnit: false });
  signal(root, {});
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_HELP_MISSING: '--json-schema' });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /unknown flag --json-schema in claude 9\.9\.9 \(Fake Claude Code\)/);
  assert.doesNotMatch(r.stdout, /stocking runs while/);
  assert.match(worker(root).message, /an unknown flag, not a headless refusal/);
});

test('the 4-job cap holds across an interactive /adhy-work lease and the background worker', () => {
  const root = makeRoot({ stubUnit: true });
  signal(root, { scope: `${U1},probe` });
  adhy(root, ['stock', '--course', COURSE]);
  const lessons = adhy(root, ['job', 'next', '--json', '--by', 'adhy-work', '--role', 'adhy-setter']);
  const leased = JSON.parse(lessons.stdout);
  assert.equal(leased.kind, 'probe', lessons.stdout + lessons.stderr);
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--concurrency', '8', '--max-jobs', '6'], { FAKE_SLOW_MS: '900' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const max = +readFileSync(join(root, '.fake-state', 'max'), 'utf8');
  assert.ok(max <= 3, `background ran ${max} at once while /adhy-work held one lease (cap 4)`);
  assert.ok(max >= 2, 'the worker does run jobs concurrently');
});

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
  assert.match(readFileSync(join(root, 'desk', 'jobs', rev.id, 'inputs', 'inputs.json'), 'utf8'), /quantum flux/, 'the author sees the novice notes');
});

test('author contract v2: a lesson in the old beat format is rejected (G1 format); an answer the novice cannot restate goes back to the author', () => {
  const legacy = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(legacy, { scope: U1 });
  const r = adhy(legacy, ['worker', '--course', COURSE, '--port', '0', '--max-jobs', '1'], { FAKE_LEGACY_LESSON: '1' });
  assert.match(r.stdout, /G1 format: return the answer-first lesson/, r.stdout);
  assert.equal(readRoot(legacy, 'atlas', 'topics', 'emb-keyword-gap', 'topic.json').status, 'stub', 'nothing integrated');
  const root = makeRoot({ stubTopics: ['emb-keyword-gap'], stubUnit: false });
  signal(root, { scope: U1 });
  const u = adhy(root, ['worker', '--course', COURSE, '--port', '0'], { FAKE_NOVICE_UNCLEAR: '1' });
  assert.match(u.stdout, /lesson revision lesson-emb-keyword-gap-r2 queued after G4 novice/, u.stdout);
  assert.match(readRoot(root, 'atlas', 'topics', 'emb-keyword-gap', 'verify.json').novice.notes[0], /after reading only the answer, the novice could not say what the topic is/);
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

test('the app bridge: CORS only for localhost pages; toggle switches the worker; a Forge request queues a P0 job', async () => {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  signal(root, {});
  const child = spawn('node', ['--input-type=module', '-e', `const { bridge } = await import(${JSON.stringify(join(CODE, 'tools', 'worker.mjs'))}); const s = await bridge({ port: 0, course: ${JSON.stringify(COURSE)} }); console.log('PORT ' + s.address().port);`], { env: fakeEnv(root), stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const port = await new Promise((res, rej) => { child.stdout.on('data', (d) => { const m = /PORT (\d+)/.exec(String(d)); if (m) res(+m[1]); }); child.on('exit', () => rej(new Error('bridge exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const bad = await fetch(`${base}/toggle`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"want":"off"}' });
    assert.equal(bad.status, 403);
    const ok = await fetch(`${base}/toggle`, { method: 'POST', headers: { origin: 'http://127.0.0.1:8000', 'content-type': 'application/json' }, body: '{"want":"off"}' });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8000');
    assert.equal((await ok.json()).want, 'off');
    assert.equal(worker(root).want, 'off');
    const req = await (await fetch(`${base}/request`, { method: 'POST', headers: { origin: 'http://localhost:8000', 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'forge', course: COURSE, topic: 'emb-features', level: 'harder', count: 5 }) })).json();
    assert.equal(req.job, 'forge-emb-features');
    const spec = readRoot(root, 'desk', 'jobs', 'forge-emb-features', 'spec.json');
    assert.equal(spec.priority, 0);
    assert.equal(spec.background_ok, false);
  } finally { child.kill(); }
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
