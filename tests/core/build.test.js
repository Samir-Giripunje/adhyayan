import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createBuilds } from '../../bridge/build.mjs';
import { architectVendor } from '../../tools/architect.mjs';

const FAKE = fileURLToPath(new URL('../fixtures/fake-adhy.mjs', import.meta.url));
const ORIGIN = 'http://127.0.0.1:9999';
const TOKEN = 'build-test-token-0123456789';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function setup(mode = 'ok', root = mkdtempSync(join(tmpdir(), 'adhy-build-')), opts = {}) {
  mkdirSync(join(root, 'courses'), { recursive: true });
  if (!existsSync(join(root, 'courses', 'index.json'))) writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: ['system-design'] }));
  const lines = [];
  const builds = createBuilds({ root, cli: [process.execPath, FAKE], env: { ...process.env, ADHY_ROOT: root, FAKE_BUILD: mode }, pollMs: 30, log: (m) => lines.push(m), ...opts });
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [ORIGIN], builds });
  return { root, builds, lines, server };
}

async function client(server) {
  const port = await listen(server, 0);
  return (method, path, { body, token = TOKEN, origin = ORIGIN } = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
    method, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

async function until(call, pred, ms = 10000) {
  const t0 = Date.now();
  for (;;) {
    const r = await call('GET', '/build');
    if (pred(r.body)) return r.body;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${JSON.stringify(r.body).slice(0, 400)}`);
    await sleep(25);
  }
}

test('Make my course: the bridge starts the course builder, reports outline ready then first lesson ready, logs the provider, allows one build at a time and survives a reload', async () => {
  const { root, server, lines } = setup('ok');
  const call = await client(server);
  try {
    assert.equal((await call('POST', '/build', { body: { goal: 'Python decorators' }, token: null })).status, 401, 'token required');
    assert.equal((await call('POST', '/build', { body: { goal: 'Python decorators' }, origin: 'http://evil.example' })).status, 403, 'origin checked');
    assert.equal((await call('POST', '/build', { body: { goal: 'System design' } })).body.code, 'exists', 'an existing course is not rebuilt');
    const r = await call('POST', '/build', { body: { goal: 'Python decorators', provider: 'codex' } });
    assert.equal(r.status, 202);
    assert.equal(r.body.id, 'python-decorators');
    assert.equal(r.body.state, 'running');
    const busy = await call('POST', '/build', { body: { goal: 'Rust async' } });
    assert.equal(busy.status, 409);
    assert.equal(busy.body.code, 'busy');
    const outline = await until(call, (b) => b.steps?.outline === 'done');
    assert.equal(outline.steps.sources, 'done');
    const ready = await until(call, (b) => b.state === 'ready');
    assert.deepEqual(ready.steps, { sources: 'done', outline: 'done', lesson: 'done' });
    assert.equal(ready.firstTopic, 't-a');
    assert.equal(ready.unit, 'u1');
    assert.deepEqual([ready.provider.picked, ready.provider.used], ['codex', 'claude'], 'Codex was picked, the architect ran on Claude');
    assert.match(ready.provider.note, /strict output schema/);
    assert.deepEqual(ready.tokens.architect, { input: 10, cache_read: 20, cache_write: 30, output: 40 });
    const done = await until(call, (b) => b.stocking === 'done');
    assert.deepEqual(done.tokens.stocking, { input: 2, cache_read: 100, cache_write: 50, output: 70 });
    assert.ok(lines.some((l) => /python-decorators: architect on claude \(picked codex: /.test(l)), lines.join('\n'));
    const reloaded = createBuilds({ root });
    assert.equal(reloaded.status().state, 'ready', 'a fresh bridge (or a reloaded page) reads the same build');
    assert.equal(reloaded.status().id, 'python-decorators');
    assert.equal(JSON.parse(readFileSync(join(root, 'courses', 'index.json'), 'utf8')).courses.at(-1), 'python-decorators');
  } finally { server.close(); }
});

test('a build can be cancelled, and a usage limit is reported plainly with its reset time', async () => {
  const slow = setup('slow');
  const call = await client(slow.server);
  try {
    await call('POST', '/build', { body: { goal: 'Python decorators' } });
    const running = await until(call, (b) => b.pid && b.steps.sources === 'running');
    const pid = running.pid;
    const c = await call('POST', '/build/cancel');
    assert.equal(c.body.state, 'cancelling');
    const end = await until(call, (b) => b.state === 'cancelled');
    assert.equal(end.pid, null);
    await sleep(50);
    assert.equal(alive(pid), false, 'the builder process is gone');
  } finally { slow.server.close(); }
  const q = setup('quota');
  const qc = await client(q.server);
  try {
    await qc('POST', '/build', { body: { goal: 'Python decorators' } });
    const b = await until(qc, (x) => x.state === 'quota');
    assert.equal(b.message, 'Your AI usage limit is reached.');
    assert.ok(b.resetsAt > Date.now() + 3000e3 && b.resetsAt < Date.now() + 3700e3, 'the reset time is parsed from the CLI message');
  } finally { q.server.close(); }
  const wq = setup('worker-quota');
  const wc = await client(wq.server);
  try {
    await wc('POST', '/build', { body: { goal: 'Python decorators' } });
    const b = await until(wc, (x) => x.stocking === 'paused');
    assert.equal(b.state, 'quota', 'a limit hit before the first lesson pauses the build');
    assert.equal(b.steps.outline, 'done');
  } finally { wq.server.close(); }
});

test('a build that was running when Adhyayan closed reads as interrupted, not as running forever', () => {
  const root = mkdtempSync(join(tmpdir(), 'adhy-build-'));
  mkdirSync(join(root, 'desk'), { recursive: true });
  writeFileSync(join(root, 'desk', 'build.json'), JSON.stringify({ id: 'x', goal: 'X', state: 'running', steps: { sources: 'running' }, pid: 999999, started: 1 }));
  const b = createBuilds({ root }).status();
  assert.equal(b.state, 'interrupted');
  assert.equal(b.pid, null);
});

test('the architect runs on the provider picked in Settings when it supports it, and falls back to Claude with the reason', () => {
  assert.deepEqual(architectVendor('claude'), { vendor: 'claude', picked: 'claude', fallback: null });
  const c = architectVendor('codex');
  assert.equal(c.vendor, 'claude');
  assert.equal(c.picked, 'codex');
  assert.match(c.fallback, /optional fields/);
  assert.equal(architectVendor('something-else').vendor, 'claude');
});

test('an outline that keeps critic findings still goes on to the first lesson; Try again after a stop resumes at the lesson, without re-planning', async () => {
  const g = setup('critic-gap');
  const call = await client(g.server);
  try {
    await call('POST', '/build', { body: { goal: 'Python decorators' } });
    const b = await until(call, (x) => x.state === 'ready' || x.state === 'failed');
    assert.equal(b.state, 'ready', b.message);
    assert.ok(g.lines.some((l) => /critic findings; they become proposed edits/.test(l)));
  } finally { g.server.close(); }
  const q = setup('worker-quota');
  const qc = await client(q.server);
  try {
    await qc('POST', '/build', { body: { goal: 'Python decorators' } });
    await until(qc, (x) => x.state === 'quota');
  } finally { q.server.close(); }
  const later = setup('ok', q.root);
  const lc = await client(later.server);
  try {
    const r = await lc('POST', '/build', { body: { goal: 'Python decorators' } });
    assert.equal(r.status, 202);
    assert.equal(r.body.steps.outline, 'done', 'the outline is kept');
    const b = await until(lc, (x) => x.state === 'ready');
    assert.equal(b.resumed.length, 1);
    assert.ok(!b.log.some((l) => /architect · author on/.test(l)), 'the architect did not run again');
    assert.equal((await lc('POST', '/build', { body: { goal: 'Python decorators' } })).body.code, 'busy', 'still stocking in the background');
    await until(lc, (x) => x.stocking === 'done');
    assert.equal((await lc('POST', '/build', { body: { goal: 'Python decorators' } })).body.code, 'exists', 'a finished course is opened, not rebuilt');
  } finally { later.server.close(); }
});

test('a build paused by a usage limit continues by itself once the limit resets, and a paused build can be dropped', async () => {
  const later = () => Date.now() + 7200e3;
  const q = setup('quota-once', undefined, { now: later, graceMs: 0 });
  const call = await client(q.server);
  try {
    await call('POST', '/build', { body: { goal: 'Python decorators' } });
    const b = await until(call, (x) => x.state === 'ready');
    assert.ok(q.lines.some((l) => /usage limit reset, continuing/.test(l)), q.lines.join('\n'));
    assert.ok(!b.resetsAt);
    await until(call, (x) => x.stocking === 'done');
  } finally { q.server.close(); }
  const kept = setup('quota');
  const kc = await client(kept.server);
  try {
    await kc('POST', '/build', { body: { goal: 'Python decorators' } });
    await until(kc, (x) => x.state === 'quota');
    const r = await kc('POST', '/build/cancel');
    assert.equal(r.body.state, 'cancelled', 'a paused build can be dropped');
    assert.equal(createBuilds({ root: kept.root }).status().state, 'cancelled');
  } finally { kept.server.close(); }
});

const args = (root) => readFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('Try again after a failed build is a fresh attempt (saved outputs are not reused), with the efforts from Settings passed to the architect and the worker', async () => {
  const f = setup('fail');
  const call = await client(f.server);
  try {
    assert.equal((await call('POST', '/build', { body: { goal: 'AWS Certified Cloud Practitioner CLF2', efforts: { claude: 'ultrathink' } } })).body.code, 'bad_effort', 'only real levels');
    await call('POST', '/build', { body: { goal: 'AWS Certified Cloud Practitioner CLF2', efforts: { claude: 'max', codex: 'low' } } });
    const failed = await until(call, (b) => b.state === 'failed');
    assert.equal(failed.attempt, 1);
  } finally { f.server.close(); }
  const again = setup('ok', f.root);
  const ac = await client(again.server);
  try {
    const r = await ac('POST', '/build', { body: { goal: 'AWS Certified Cloud Practitioner CLF2', efforts: { claude: 'max', codex: 'low' } } });
    assert.deepEqual([r.body.attempt, r.body.fresh], [2, true]);
    await until(ac, (b) => b.stocking === 'done');
    const [a1, a2, stock, worker] = args(f.root);
    assert.equal(a1[0], 'architect');
    assert.ok(!a1.includes('--fresh'), 'the first attempt may resume from saved outputs');
    assert.deepEqual(a2.slice(-5), ['--claude-effort', 'max', '--codex-effort', 'low', '--fresh']);
    assert.equal(stock[0], 'stock');
    assert.deepEqual([worker[0], ...worker.slice(-4)], ['worker', '--claude-effort', 'max', '--codex-effort', 'low']);
    assert.ok(again.lines.some((l) => /attempt 2, fresh: saved outputs from the failed attempt are not reused; effort claude max, codex low/.test(l)), again.lines.join('\n'));
  } finally { again.server.close(); }
  const q = setup('quota-once', undefined, { now: () => Date.now() + 7200e3, graceMs: 0 });
  const qc = await client(q.server);
  try {
    await qc('POST', '/build', { body: { goal: 'Python decorators', efforts: { claude: 'high' } } });
    await until(qc, (x) => x.stocking === 'done');
    const runs = args(q.root).filter((a) => a[0] === 'architect');
    assert.equal(runs.length, 2);
    assert.ok(runs.every((a) => !a.includes('--fresh') && a.includes('high')), 'a usage-limit pause resumes from saved outputs, at the same effort');
  } finally { q.server.close(); }
});

const argsOf = (root) => readFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('first lesson sooner: the worker starts at the architect\'s "outline ready" line, while its last critic round still runs, with one slot left for that critic; never before the line', async () => {
  const { root, server, lines } = setup('early');
  const call = await client(server);
  try {
    await call('POST', '/build', { body: { goal: 'Python decorators' } });
    const lesson = await until(call, (b) => b.steps?.lesson === 'running');
    assert.equal(lesson.finishing, true, 'the architect is still finishing its last critic round');
    assert.ok(lesson.outlineAt, 'the outline counts as ready at the line');
    const ready = await until(call, (b) => b.state === 'ready');
    assert.equal(ready.finishing, true, 'the first lesson was ready before the architect finished');
    const log = argsOf(root).map((a) => a[0]);
    assert.deepEqual(log, ['architect', 'stock', 'worker'], 'stock and worker started while the architect was still running');
    const worker = argsOf(root).find((a) => a[0] === 'worker');
    assert.equal(worker[worker.indexOf('--concurrency') + 1], '3', 'the architect\'s last critic call holds one of the four job slots');
    const done = await until(call, (b) => b.stocking === 'done' && !b.finishing);
    assert.deepEqual(argsOf(root).map((a) => a[0]), ['architect', 'stock', 'worker', 'section', 'architect-exit'], 'after the lessons, the course\'s own sections (projects, case studies) are written');
    assert.deepEqual(done.tokens.architect, { input: 10, cache_read: 20, cache_write: 30, output: 40 }, 'the architect\'s totals still arrive when it ends');
    assert.equal(done.state, 'ready');
    assert.ok(lines.some((l) => /outline ready; the first lesson starts while the architect finishes its last critic round/.test(l)), lines.join('\n'));
  } finally { server.close(); }
  const plain = setup('ok');
  const pc = await client(plain.server);
  try {
    await pc('POST', '/build', { body: { goal: 'Python decorators' } });
    await until(pc, (b) => b.state === 'ready');
    const w = argsOf(plain.root).find((a) => a[0] === 'worker');
    assert.ok(!w.includes('--concurrency'), 'without the line, writing starts after the architect exits, at the full four slots');
  } finally { plain.server.close(); }
});

test('a build bounded to the first lesson writes only that lesson\'s chain (one job at a time) and stops writing exactly at ready', async () => {
  const { root, server, lines } = setup('early-bounded', undefined, { bound: 'first-lesson' });
  const call = await client(server);
  try {
    await call('POST', '/build', { body: { goal: 'Python decorators' } });
    const ready = await until(call, (b) => b.state === 'ready');
    const t = Date.now();
    const stopped = await until(call, (b) => b.stocking === 'stopped');
    assert.ok(Date.now() - t < 1500, 'writing stopped at ready, not after the rest of the unit');
    const next = JSON.parse(readFileSync(join(root, 'desk', 'fake-next-job.json'), 'utf8')).pid;
    assert.equal(alive(next), false, 'a job the worker started just after the stop signal is stopped too');
    const worker = argsOf(root).find((a) => a[0] === 'worker');
    assert.equal(worker[worker.indexOf('--scope') + 1], ready.firstTopic, 'only the first lesson\'s jobs (and its unit outline) are in scope');
    assert.equal(worker[worker.indexOf('--concurrency') + 1], '1');
    const stock = argsOf(root).find((a) => a[0] === 'stock');
    assert.equal(stock[stock.indexOf('--scope') + 1], ready.firstTopic);
    assert.ok(lines.some((l) => /bounded to the first lesson, so writing stops here/.test(l)), lines.join('\n'));
    await until(call, (b) => !b.finishing);
    assert.equal(stopped.state, 'ready');
  } finally { server.close(); }
});

