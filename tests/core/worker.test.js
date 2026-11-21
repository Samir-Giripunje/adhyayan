import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRoot, fakeEnv, readRoot, CODE, COURSE, U1 } from './desk-fixture.js';
import { adhy, signal, jobs, worker, TWO } from './worker-fixture.js';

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
  const r = adhy(root, ['worker', '--course', COURSE, '--port', '0', '--concurrency', '8', '--max-jobs', '6'], { FAKE_SLOW_MS: '300' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const max = +readFileSync(join(root, '.fake-state', 'max'), 'utf8');
  assert.ok(max <= 3, `background ran ${max} at once while /adhy-work held one lease (cap 4)`);
  assert.ok(max >= 2, 'the worker does run jobs concurrently');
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
