import { createServer } from 'node:http';
import { loadJobs, loadJob, saveState, readWorker, writeWorker, writeQueue, readSignal, writeSignal, writeAtomic, outPath } from './desk.mjs';
import { probe as probeCli } from './agent.mjs';
import { helpFlags, runJob, classify, vendorFor, DEFAULT_EFFORTS } from './runner.mjs';
import { submitJob } from './referee.mjs';
import { plan, scopeFor, requestedScope, materialize } from './stock.mjs';
import { enqueue } from './desk.mjs';
import { expire, pickNext, lease, release, reject, CAP } from '../app/core/jobs.js';

// Test-only: the fake-CLI suites set ADHY_TEST_WORKER_POLL_MS to idle for less than the 3 s production poll. Unset (always,
// outside tests) it is 3000 ms.
export const workerPollMs = (env = process.env) => { const ms = +env.ADHY_TEST_WORKER_POLL_MS; return Number.isFinite(ms) && ms >= 10 ? ms : 3000; };
export const FALLBACK = (cli) => `Background stocking unavailable for ${cli}: stocking runs while /adhy-work is open`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function expireAll(now) {
  const jobs = loadJobs();
  const next = expire(jobs, now);
  next.forEach((j, i) => { if (j !== jobs[i]) saveState(j); });
}

export function failJob(id, error, now = Date.now()) {
  let job = loadJob(id);
  job = reject({ ...job, state: { ...job.state, state: 'validating' } }, { now, failures: [`agent call failed: ${String(error).slice(0, 400)}`] });
  saveState(job);
  return job;
}

export async function verifyCli(cli, { bin } = {}) {
  const f = helpFlags(cli, { bin });
  if (f.error) return { ok: false, kind: 'missing', reason: f.error };
  if (!f.ok) return { ok: false, kind: 'unknown-flag', reason: `unknown flag${f.missing.length > 1 ? 's' : ''} ${f.missing.join(', ')} in ${cli} ${f.version}`, version: f.version };
  return { ok: true, version: f.version, checked: f.checked };
}

export async function startWorker({ course, scope: scopeText, concurrency = CAP, maxJobs = Infinity, critic = 'codex', port = 0, watch = false, exitOnQuota = false, log = console.log, callers, probe = probeCli, pollMs = workerPollMs(), efforts = DEFAULT_EFFORTS, requested = false, models = {} } = {}) {
  const now = () => Date.now();
  const cli = 'claude';
  const prev = readWorker();
  const want = prev.want || 'on';
  const v = await verifyCli(cli);
  if (!v.ok) {
    const reason = v.kind === 'unknown-flag' ? v.reason : `${cli} not usable: ${v.reason}`;
    writeWorker({ state: 'unavailable', cli, reason, message: v.kind === 'unknown-flag' ? `Background stocking off: ${reason} (an unknown flag, not a headless refusal)` : FALLBACK(cli), heartbeat: now() });
    writeQueue();
    log(`worker · ${reason}`);
    return { status: v.kind };
  }
  log(`worker · ${cli} ${v.version}: every flag present (${v.checked.join(' ')})`);
  let criticVendor = critic;
  if (critic === 'codex') {
    const cv = await verifyCli('codex');
    if (!cv.ok) { log(`worker · critic: ${cv.reason}; the critic runs on claude instead`); criticVendor = 'claude'; } else log(`worker · critic on codex ${cv.version}: every flag present`);
  }
  const p = await probe(cli);
  if (!p.ok) {
    const c = classify(p.reason);
    if (c.kind === 'quota') {
      writeWorker({ state: 'paused', cli, reason: `quota-out: ${String(p.reason).slice(0, 160)}`, until: c.until, heartbeat: now() });
      writeQueue();
      log(`worker · paused: quota reached, resumes ${new Date(c.until).toISOString()}`);
      return { status: 'quota', until: c.until };
    }
    writeWorker({ state: 'unavailable', cli, reason: `${c.kind}: ${String(p.reason).slice(0, 200)}`, message: FALLBACK(cli), heartbeat: now() });
    writeQueue();
    log(`worker · ${FALLBACK(cli)} (${c.kind}: ${String(p.reason).slice(0, 160)})`);
    return { status: 'fallback', kind: c.kind };
  }
  log(`worker · probe ok (${p.model}): headless use allowed under your login`);
  log(`worker · effort: claude ${efforts.claude} · ${criticVendor} critic ${efforts[criticVendor]}`);
  const fixed = requested ? null : scopeFor(course, scopeText);
  const scopeNow = () => (requested ? requestedScope(course) : fixed);
  if (requested) log(`worker · lessons the learner asked for: ${(readSignal()[course]?.requested || []).join(', ') || 'none yet'}${models.claude ? ` · model ${models.claude}` : ''}`);
  const running = new Map();
  let started = 0, paused = null;
  const server = port ? await bridge({ port, course, log }) : null;
  const bridgeUrl = server ? `http://127.0.0.1:${server.address().port}` : null;
  const beat = (extra = {}) => { writeWorker({ state: paused ? 'paused' : readWorker().want === 'off' ? 'off' : 'on', cli, critic: criticVendor, pid: process.pid, heartbeat: now(), running: running.size, ...(bridgeUrl ? { bridge: bridgeUrl } : {}), ...(paused ? { until: paused.until, reason: paused.reason } : { until: null, reason: null }), ...extra }); writeQueue(); };
  writeWorker({ want, started: now() });
  beat();
  let stopped = false;
  const onSignal = () => { stopped = true; log('worker · stopping: finishing running jobs'); };
  process.once('SIGTERM', onSignal);
  process.once('SIGINT', onSignal);
  const runOne = async (job) => {
    const id = job.spec.id;
    log(`▶ ${id} (P${job.spec.priority}, ${job.spec.role}, ${vendorFor(job.spec.kind, criticVendor)} ${efforts[vendorFor(job.spec.kind, criticVendor)]}${job.state.attempt ? `, attempt ${job.state.attempt + 1}` : ''})`);
    const r = await runJob(id, { critic: criticVendor, callers, efforts, models });
    const u = r.usage;
    log(`  ${id}: ${r.ok ? 'returned' : 'failed'} · in ${u.input} + cache ${u.cache_read}/${u.cache_write} · out ${u.output} · ${(u.ms / 1000).toFixed(0)} s`);
    if (!r.ok) {
      if (r.failure.kind === 'quota') {
        saveState(release(loadJob(id), { now: now(), note: 'quota-out: returned to the queue, not counted as an attempt' }));
        paused = { until: r.failure.until, reason: `quota-out: ${String(r.error).slice(0, 160)}` };
        log(`  ⏸ quota-out: the worker pauses until ${new Date(paused.until).toISOString()}`);
        return;
      }
      if (['auth', 'policy', 'interactive'].includes(r.failure.kind)) {
        saveState(release(loadJob(id), { now: now(), note: `headless refused (${r.failure.kind}); returned to the queue` }));
        paused = { until: Infinity, reason: FALLBACK(cli), fallback: true };
        return;
      }
      failJob(id, r.error, now());
      log(`  ✗ ${id}: ${String(r.error).slice(0, 200)}`);
      return;
    }
    submitJob(id, { now: now(), log: (m) => log(`  ${m}`) });
  };
  try {
    for (;;) {
      if (stopped) break;
      if (paused?.fallback) { writeWorker({ state: 'unavailable', reason: 'headless refused mid-run', message: paused.reason, running: 0, heartbeat: now() }); writeQueue(); log(`worker · ${paused.reason}`); break; }
      if (paused && now() >= paused.until) { log('worker · quota reset: resuming'); paused = null; }
      if (paused && exitOnQuota && !running.size) { beat(); break; }
      const off = readWorker().want === 'off';
      expireAll(now());
      const scope = scopeNow();
      if (!paused && !off) plan(course, { scope, log: (m) => log(m) });
      while (!paused && !off && running.size < concurrency && started < maxJobs) {
        const pick = pickNext(loadJobs(), { now: now(), background: true, scope: (s) => (!s.course || s.course === course) && (!scope || scope({ kind: s.kind, topic: s.topic, unit: s.unit, course: s.course })) });
        if (!pick.job) break;
        const leased = lease(pick.job, { now: now(), by: `worker:${process.pid}`, background: true });
        saveState(leased);
        started++;
        const pr = runOne(leased).catch((e) => { log(`  ✗ ${leased.spec.id}: ${e.stack || e}`); try { failJob(leased.spec.id, e.message); } catch { /* already moved */ } }).finally(() => running.delete(leased.spec.id));
        running.set(leased.spec.id, pr);
      }
      beat();
      if (!running.size) {
        const queued = loadJobs().filter((j) => j.state.state === 'queued' && j.spec.background_ok && (!scope || scope(j.spec))).length;
        if (off && !watch) { log('worker · switched off'); break; }
        if ((started >= maxJobs || !queued) && !paused && !watch) break;
        await sleep(pollMs);
        continue;
      }
      await Promise.race([...running.values(), sleep(pollMs)]);
    }
    await Promise.all(running.values());
  } finally {
    process.off('SIGTERM', onSignal);
    process.off('SIGINT', onSignal);
    server?.close();
    const w = readWorker();
    if (w.state !== 'unavailable') writeWorker({ state: paused && Number.isFinite(paused.until) ? 'paused' : 'off', running: 0, heartbeat: now(), ...(paused && Number.isFinite(paused.until) ? { until: paused.until, reason: paused.reason } : {}), bridge: null, pid: null });
    writeQueue();
  }
  return { status: paused ? (paused.fallback ? 'fallback' : 'quota') : 'done', started, until: paused?.until };
}

const ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function bridge({ port, course, log = () => {} }) {
  const server = createServer((req, res) => {
    const origin = req.headers.origin || '';
    const cors = ORIGIN.test(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };
    if (origin && !cors['access-control-allow-origin']) return send(403, { error: 'origin not allowed' });
    if (req.method === 'OPTIONS') return send(204, {});
    if (req.method === 'GET' && req.url === '/status') return send(200, writeQueue());
    if (req.method !== 'POST') return send(404, { error: 'not found' });
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let msg;
      try { msg = JSON.parse(body || '{}'); } catch { return send(400, { error: 'bad json' }); }
      if (req.url === '/toggle' && ['on', 'off'].includes(msg.want)) { writeWorker({ want: msg.want }); writeQueue(); log(`bridge · background stocking switched ${msg.want}`); return send(200, readWorker()); }
      if (req.url === '/signal' && msg.course) { const s = readSignal(); s[msg.course] = { ...(s[msg.course] || {}), ...msg.signal, at: Date.now() }; writeSignal(s); return send(200, { ok: true }); }
      if (req.url === '/request' && msg.kind === 'forge' && msg.topic) {
        const j = enqueue(materialize({ kind: 'forge', course: msg.course || course, topic: msg.topic, priority: 0, request: { level: msg.level || 'same', ...(Array.isArray(msg.levels) ? { levels: msg.levels.map(Number).filter((x) => x >= 1 && x <= 5) } : {}), kinds: msg.kinds || [], count: Math.min(10, msg.count || 5) } }, msg.course || course));
        writeQueue();
        log(`bridge · Forge request queued as ${j.spec.id} (P0, interactive: /adhy-work runs it)`);
        return send(200, { job: j.spec.id });
      }
      return send(404, { error: 'unknown request' });
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); });
}

export function workerState() { return readWorker(); }
export { outPath, writeAtomic };
