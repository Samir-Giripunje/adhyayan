import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { at, code } from './node.mjs';
import { loadJobs, loadJob, saveState, writeQueue, readSignal, writeSignal, readWorker, writeWorker, enqueue, jobDir, outPath } from './desk.mjs';
import { plan, scopeFor, materialize } from './stock.mjs';
import { courseContext } from './inputs.mjs';
import { GENERATE_KINDS } from '../app/core/stockplan.js';
import { submitJob, reopenGap } from './referee.mjs';
import { promptOf, OUTPUT, runJob, vendorFor } from './runner.mjs';
import { startWorker, verifyCli, failJob } from './worker.mjs';
import { pickNext, lease, release, expire, totals, workerStatus, KINDS } from '../app/core/jobs.js';
import { EFFORTS, DEFAULT_EFFORT, validEffort } from '../app/core/tutor.js';

const adoptedCourses = () => Object.entries(readSignal()).filter(([, s]) => s.adopted).map(([c]) => c);

function replan(log = () => {}) {
  for (const c of adoptedCourses()) plan(c, { scope: scopeFor(c, readSignal()[c].scope), log });
}

export function leaseNext({ role, background = false, by = 'adhy-work', now = Date.now(), maxPriority = 6 } = {}) {
  const jobs = loadJobs();
  const ex = expire(jobs, now);
  ex.forEach((j, i) => { if (j !== jobs[i]) saveState(j); });
  replan();
  const pick = pickNext(loadJobs(), { now, role, background, interactive: !background, scope: (sp) => sp.priority <= maxPriority });
  if (!pick.job) return { job: null, reason: pick.reason };
  const job = lease(pick.job, { now, by, background });
  saveState(job);
  const dir = jobDir(job.spec.id);
  mkdirSync(join(dir, 'out'), { recursive: true });
  writeFileSync(join(dir, 'prompt.md'), promptOf(job));
  writeFileSync(join(dir, 'schema.json'), `${JSON.stringify(OUTPUT[job.spec.kind], null, 1)}\n`);
  writeQueue(now);
  return { job };
}

export function describe(job) {
  return {
    id: job.spec.id, kind: job.spec.kind, role: job.spec.role, mode: KINDS[job.spec.kind].mode, priority: job.spec.priority, attempt: job.state.attempt,
    vendor: vendorFor(job.spec.kind), skill: code('desk', '.agents', 'skills', job.spec.role, 'SKILL.md'), prompt: join(jobDir(job.spec.id), 'prompt.md'),
    schema: join(jobDir(job.spec.id), 'schema.json'), out: outPath(job.spec.id), lease_until: job.state.lease_until ? new Date(job.state.lease_until).toISOString() : null,
    done: `node tools/adhy.mjs job done ${job.spec.id}`,
  };
}

const row = (j) => `${j.state.state.padEnd(10)} P${j.spec.priority} ${j.spec.id.padEnd(34)} ${j.spec.role.padEnd(15)} a${j.state.attempt}${j.state.usage?.length ? ` · ${totals(j.state.usage).input + totals(j.state.usage).cache_read + totals(j.state.usage).cache_write} in / ${totals(j.state.usage).output} out` : ''}${j.state.gap ? ` · GAP: ${j.state.gap[0]}` : ''}`;

export async function jobCmd(rest, flag, has) {
  const sub = rest[0];
  const now = Date.now();
  if (sub === 'next') {
    const r = leaseNext({ role: flag('role'), background: has('background'), by: flag('by', 'adhy-work'), maxPriority: +flag('max-priority', 6) });
    if (has('json')) console.log(JSON.stringify(r.job ? describe(r.job) : { job: null, reason: r.reason }, null, 1));
    else console.log(r.job ? `leased ${r.job.spec.id} (${r.job.spec.role}, P${r.job.spec.priority}): prompt ${describe(r.job).prompt} → write ${describe(r.job).out}, then run: ${describe(r.job).done}` : `nothing to lease: ${r.reason}`);
    return;
  }
  if (sub === 'done') {
    const id = rest[1];
    const j = submitJob(id, { now, log: (m) => console.log(m) });
    replan((m) => console.log(m));
    console.log(`${id}: ${j.state.state}${j.state.gap ? ` (gap: ${j.state.gap.join('; ')})` : ''}`);
    process.exitCode = ['rejected', 'blocked'].includes(j.state.state) || (j.state.state === 'queued' && j.state.attempt > 0) ? 1 : 0;
    return;
  }
  if (sub === 'run') {
    const id = rest[1];
    let j = loadJob(id);
    if (j.state.state === 'queued') { j = lease(j, { now, by: 'adhy job run' }); saveState(j); }
    const r = await runJob(id, { critic: flag('critic', 'codex'), efforts: effortFlags(flag) });
    console.log(`${id}: ${r.ok ? 'returned' : `failed (${r.failure.kind}): ${String(r.error).slice(0, 300)}`} · in ${r.usage.input} + cache ${r.usage.cache_read}/${r.usage.cache_write} · out ${r.usage.output}`);
    if (!r.ok) { failJob(id, r.error); return; }
    submitJob(id, { log: (m) => console.log(m) });
    replan((m) => console.log(m));
    return;
  }
  if (sub === 'list') {
    replan();
    const jobs = loadJobs().filter((j) => !has('pending') || ['queued', 'leased', 'validating'].includes(j.state.state)).sort((a, b) => a.spec.priority - b.spec.priority || a.spec.created.localeCompare(b.spec.created));
    const q = writeQueue();
    if (has('json')) { console.log(JSON.stringify(q, null, 1)); return; }
    const w = workerStatus(readWorker(), now);
    console.log(`Adhyayan generation queue · ${w.label} · ${q.summary.queued} queued, ${q.summary.running} running, ${q.summary.validating} validating, ${q.summary.accepted} accepted, ${q.summary.blocked} blocked`);
    for (const j of jobs) console.log(`  ${row(j)}`);
    for (const g of q.summary.gaps.filter((x) => x.kind === 'topic')) console.log(`  GAP        ${g.topic}: ${(g.findings?.length ? `${g.findings.length} critic finding(s) still blocking` : g.gap[0])} (adhy gap reopen ${g.topic})`);
    if (has('pending') && jobs.some((j) => j.state.state === 'queued')) console.log('Run /adhy-work to work through them interactively.');
    return;
  }
  if (sub === 'retry') {
    const j = loadJob(rest[1]);
    if (!['blocked', 'rejected'].includes(j.state.state)) throw new Error(`${j.spec.id} is ${j.state.state}; only a blocked job can be retried`);
    const st = { ...j.state, state: 'queued', attempt: 0, gap: undefined, history: [...j.state.history, { state: 'queued', at: now, note: 'retried by the user (fresh attempts)' }] };
    delete st.lease_until; delete st.by;
    saveState({ ...j, state: st });
    writeQueue(now);
    console.log(`${j.spec.id}: queued again with fresh attempts`);
    return;
  }
  if (sub === 'report') {
    const course = flag('course', adoptedCourses()[0] || 'system-design');
    const js = loadJobs().filter((j) => !j.spec.course || j.spec.course === course).sort((a, b) => a.spec.created.localeCompare(b.spec.created));
    const tok = (u) => ({ input: u.input + u.cache_read + u.cache_write, fresh: u.input, cache_read: u.cache_read, cache_write: u.cache_write, output: u.output });
    const sum = (rows) => rows.reduce((a, r) => ({ calls: a.calls + r.calls, input: a.input + r.input, output: a.output + r.output, minutes: Math.round((a.minutes + r.minutes) * 10) / 10 }), { calls: 0, input: 0, output: 0, minutes: 0 });
    const jobs = js.map((j) => {
      const t = totals(j.state.usage);
      return { id: j.spec.id, kind: j.spec.kind, role: j.spec.role, target: j.spec.topic || j.spec.unit || j.spec.course, priority: j.spec.priority, state: j.state.state,
        rejections: j.state.history.filter((h) => h.state === 'rejected').map((h) => h.note?.split('\n')[0]?.slice(0, 220)), calls: t.calls, input: t.input + t.cache_read + t.cache_write, output: t.output, minutes: Math.round(t.ms / 6000) / 10,
        per_call: (j.state.usage || []).map((u) => ({ attempt: u.attempt + 1, vendor: u.vendor, model: u.model, ok: u.ok, ...tok(u), seconds: Math.round(u.ms / 1000) })), ...(j.state.gap ? { gap: j.state.gap } : {}) };
    });
    const group = (key) => Object.fromEntries([...new Set(jobs.map(key))].map((k) => [k, sum(jobs.filter((j) => key(j) === k))]));
    const report = { schema: 'adhy.stock-run/1', course, generated: new Date(now).toISOString(), totals: sum(jobs), by_kind: group((j) => j.kind), by_vendor: Object.fromEntries(['claude', 'codex'].map((v) => [v, jobs.flatMap((j) => j.per_call).filter((c) => c.vendor === v).reduce((a, c) => ({ calls: a.calls + 1, input: a.input + c.input, output: a.output + c.output }), { calls: 0, input: 0, output: 0 })])), by_target: group((j) => j.target), jobs };
    if (flag('write')) { const { writeJson } = await import('./node.mjs'); writeJson(at(flag('write')), report); }
    console.log(JSON.stringify({ totals: report.totals, by_kind: report.by_kind, by_vendor: report.by_vendor }, null, 1));
    return;
  }
  if (sub === 'show') { const j = loadJob(rest[1]); console.log(JSON.stringify({ spec: j.spec, state: j.state }, null, 1)); return; }
  if (sub === 'add') {
    const kind = rest[1];
    const course = flag('course', adoptedCourses()[0] || 'system-design');
    const r = { kind, course, topic: flag('topic'), unit: flag('unit'), priority: kind === 'forge' ? 0 : +flag('priority', 4), request: { level: flag('level', 'same'), ...(flag('levels') ? { levels: flag('levels').split(',').map(Number) } : {}), kinds: flag('kinds') ? flag('kinds').split(',') : [], count: +flag('count', 5) } };
    const j = enqueue({ ...materialize(r, course), now });
    writeQueue(now);
    console.log(`queued ${j.spec.id} (P${j.spec.priority}${j.spec.background_ok ? '' : ', interactive: /adhy-work runs it'})`);
    return;
  }
  throw new Error('usage: adhy job next [--role r] [--json] [--background] | done <id> | run <id> | list [--pending] [--json] | show <id> | add forge --topic t [--level same|harder|mix] [--kinds a,b] [--count 5]');
}

export function gapCmd(rest, flag) {
  if (rest[0] !== 'reopen' || !rest[1]) throw new Error('usage: adhy gap reopen <topic> [--course id] [--note "…"]');
  const course = flag('course', adoptedCourses()[0] || 'system-design');
  reopenGap(rest[1], course, { log: (m) => console.log(m), note: flag('note', '') });
}

export function stockCmd(rest, flag, has) {
  const course = flag('course', 'system-design');
  const s = readSignal();
  const prev = s[course] || {};
  s[course] = { ...prev, ...(has('adopted') ? { adopted: true } : {}), ...(flag('level') ? { level: flag('level') } : {}), ...(flag('scope') ? { scope: flag('scope') } : {}), at: Date.now() };
  if (!s[course].level) s[course].level = 'some';
  writeSignal(s);
  const extra = flag('assume-practiced') ? { practiced: flag('assume-practiced').split(',') } : {};
  const r = plan(course, { scope: has('no-scope') ? null : scopeFor(course, s[course].scope), dry: has('dry-run'), extra, log: (m) => console.log(m) });
  if (has('dry-run')) for (const q of r.requests) console.log(`would queue ${q.kind} ${q.topic || q.unit || q.course} (P${q.priority}): ${q.reason}`);
  console.log(`adhy stock · ${course}: ${r.requests.length} request(s)${has('dry-run') ? ' (dry run)' : `, ${r.created.length} job(s) queued`}`);
}

export async function workerCmd(rest, flag, has) {
  const sub = rest.find((x) => !x.startsWith('--') && !rest[rest.indexOf(x) - 1]?.startsWith('--'));
  if (sub === 'on' || sub === 'off') { writeWorker({ want: sub }); writeQueue(); console.log(`background stocking ${sub}`); return; }
  if (sub === 'status') { console.log(JSON.stringify({ ...readWorker(), status: workerStatus(readWorker(), Date.now()) }, null, 1)); return; }
  if (sub === 'verify') {
    for (const cli of ['claude', 'codex']) { const v = await verifyCli(cli); console.log(`${cli}: ${v.ok ? `ok (${v.version}): ${v.checked.join(' ')}` : v.reason}`); }
    return;
  }
  const course = flag('course', adoptedCourses()[0] || 'system-design');
  const r = await startWorker({ course, scope: flag('scope', readSignal()[course]?.scope), concurrency: +flag('concurrency', 4), maxJobs: flag('max-jobs') ? +flag('max-jobs') : Infinity, critic: flag('critic', 'codex'), port: +flag('port', 8766), watch: has('watch'), exitOnQuota: has('exit-on-quota'), efforts: effortFlags(flag), requested: has('requested'), models: flag('claude-model') ? { claude: flag('claude-model') } : {} });
  console.log(`worker · ${r.status}${r.started != null ? ` · ${r.started} job(s) started` : ''}`);
  process.exitCode = r.status === 'done' ? 0 : r.status === 'quota' ? 4 : 3;
}

export function effortFlags(flag) {
  const out = {};
  for (const p of ['claude', 'codex']) {
    const e = flag(`${p}-effort`, DEFAULT_EFFORT);
    if (!validEffort(p, e)) throw new Error(`--${p}-effort ${e}: ${p} takes ${EFFORTS[p].join(', ')}`);
    out[p] = e;
  }
  return out;
}

const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export function generateCmd(rest, flag, has) {
  const course = flag('course');
  const topics = [...new Set((flag('topics') || '').split(',').map((x) => x.trim()).filter(Boolean))];
  if (!course || !topics.length) throw new Error('usage: adhy generate --course <id> --topics a,b [--retry]');
  const { course: c } = courseContext(course);
  const unknown = topics.filter((t) => !c.placements[t]);
  if (unknown.length) throw new Error(`not in ${course}: ${unknown.join(', ')}`);
  const now = Date.now();
  const s = readSignal();
  const prev = s[course] || {};
  s[course] = { ...prev, adopted: true, level: prev.level || 'some', requested: [...new Set([...(prev.requested || []), ...topics])], at: now };
  writeSignal(s);
  const units = new Set(topics.map((t) => c.placements[t].unit));
  const mine = (j) => j.spec.course === course && GENERATE_KINDS.has(j.spec.kind) && (topics.includes(j.spec.topic) || (j.spec.kind === 'outline' && units.has(j.spec.unit)));
  for (const j of loadJobs().filter((x) => mine(x) && x.state.state === 'leased')) {
    const pid = /^worker:(\d+)$/.exec(j.state.by || '')?.[1];
    if (pid && !pidAlive(+pid)) { saveState(release(j, { now, note: 'the worker that held it is gone; returned to the queue' })); console.log(`released ${j.spec.id}`); }
  }
  if (has('retry')) {
    for (const j of loadJobs().filter((x) => mine(x) && x.state.state === 'blocked')) {
      const st = { ...j.state, state: 'queued', attempt: 0, gap: undefined, history: [...j.state.history, { state: 'queued', at: now, note: 'Try again from the course path (fresh attempts)' }] };
      delete st.lease_until; delete st.by;
      saveState({ ...j, state: st });
      console.log(`retry ${j.spec.id}`);
    }
  }
  const r = plan(course, { scope: scopeFor(course, topics.join(','), { kinds: GENERATE_KINDS }), now, log: (m) => console.log(m) });
  console.log(`generate: ${topics.join(',')} · ${r.created.length} job(s) queued`);
}
