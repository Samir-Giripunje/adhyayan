import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, setup, client, until, args, argsOf } from './build-fixture.js';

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

test('first lesson sooner: the worker starts at the architect\'s "outline ready" line, while its last critic round still runs, with one slot left for that critic; never before the line', async () => {
  process.env.FAKE_HOLD_CRITIC = '1'; // (the architect ends when this test says so)
  const { root, server, lines } = setup('early');
  delete process.env.FAKE_HOLD_CRITIC;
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
    writeFileSync(join(root, 'desk', 'fake-critic-done'), '');
    const done = await until(call, (b) => b.stocking === 'done' && !b.finishing);
    // the architect ends on its own, before or after the sections begin: only that it outlived the worker's start counts
    const order = argsOf(root).map((a) => a[0]);
    assert.ok(order.indexOf('architect-exit') > order.indexOf('worker'), order.join(', '));
    assert.deepEqual(order.filter((a) => a !== 'architect-exit'), ['architect', 'stock', 'worker', 'section'], 'after the lessons, the course\'s own sections (projects, case studies) are written');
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
