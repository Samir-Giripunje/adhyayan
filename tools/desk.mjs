import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { at, readJson, sha256 } from './node.mjs';
import { initialState, newSpec, summary, totals, workerStatus } from '../app/core/jobs.js';

export const DESK = () => at('desk');
export const jobsDir = () => at('desk', 'jobs');
export const jobDir = (id) => at('desk', 'jobs', id);

export function writeAtomic(p, text) {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, p);
}
const writeJ = (p, x) => writeAtomic(p, `${JSON.stringify(x, null, 2)}\n`);

export function loadJob(id) {
  const d = jobDir(id);
  if (!existsSync(join(d, 'spec.json'))) return null;
  return { spec: readJson(join(d, 'spec.json')), state: readJson(join(d, 'state.json')) };
}

export function loadJobs() {
  if (!existsSync(jobsDir())) return [];
  return readdirSync(jobsDir()).filter((x) => existsSync(join(jobDir(x), 'spec.json')) && existsSync(join(jobDir(x), 'state.json'))).map(loadJob).filter(Boolean);
}

export const saveState = (job) => writeJ(join(jobDir(job.spec.id), 'state.json'), job.state);

function bindInputs(jid, inputs, bind) {
  const bound = {};
  for (const [name, rel] of Object.entries(bind)) if (existsSync(at(rel))) bound[name] = { path: rel, sha256: sha256(readFileSync(at(rel), 'utf8')) };
  for (const [name, data] of Object.entries(inputs)) {
    const text = typeof data === 'string' ? data : `${JSON.stringify(data, null, 1)}\n`;
    const rel = `desk/jobs/${jid}/inputs/${name}.json`;
    writeAtomic(at(rel), text);
    bound[name] = { path: rel, sha256: sha256(text) };
  }
  return bound;
}

export const saveSpec = (spec) => writeJ(join(jobDir(spec.id), 'spec.json'), spec);

export function enqueue({ kind, course, unit, topic, priority, inputs, bind = {}, id, request, now = Date.now() }) {
  const jid = id || uniqueId(`${kind}-${topic || unit || course}`);
  const spec = newSpec({ id: jid, kind, course, unit, topic, inputs: bindInputs(jid, inputs, bind), priority, created: new Date(now).toISOString() });
  if (request) spec.request = request;
  saveSpec(spec);
  const job = { spec, state: initialState(now) };
  saveState(job);
  return job;
}

export function rebind(spec, { inputs, bind = {} }) {
  const next = { ...spec, inputs: bindInputs(spec.id, inputs, bind) };
  saveSpec(next);
  return next;
}

export function uniqueId(base) {
  const b = base.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  if (!existsSync(jobDir(b))) return b;
  for (let k = 2; ; k++) if (!existsSync(jobDir(`${b}-r${k}`))) return `${b}-r${k}`;
}

export function readInputs(spec) {
  return Object.fromEntries(Object.entries(spec.inputs).filter(([, v]) => v.path.startsWith(`desk/jobs/${spec.id}/`)).map(([k, v]) => [k, JSON.parse(readFileSync(at(v.path), 'utf8'))]));
}

export function changedInputs(spec) {
  return Object.entries(spec.inputs).filter(([, v]) => !existsSync(at(v.path)) || sha256(readFileSync(at(v.path), 'utf8')) !== v.sha256).map(([k]) => k);
}

export const outPath = (id, f = 'result.json') => join(jobDir(id), 'out', f);
export const readOut = (id) => (existsSync(outPath(id)) ? JSON.parse(readFileSync(outPath(id), 'utf8')) : null);
export const writeOut = (id, x) => writeJ(outPath(id), x);
export const stagedPath = (id, f) => join(jobDir(id), 'staged', f);
export const writeStaged = (id, f, x) => writeJ(stagedPath(id, f), x);
export const readStaged = (id, f) => (existsSync(stagedPath(id, f)) ? readJson(stagedPath(id, f)) : null);

export function readWorker() {
  const p = at('desk', 'worker.json');
  return existsSync(p) ? readJson(p) : { state: 'none' };
}
export function writeWorker(patch) {
  const next = { ...readWorker(), ...patch };
  writeJ(at('desk', 'worker.json'), next);
  return next;
}

export function readSignal() {
  const p = at('desk', 'signal.json');
  return existsSync(p) ? readJson(p) : {};
}
export const writeSignal = (x) => writeJ(at('desk', 'signal.json'), x);

export function writeQueue(now = Date.now()) {
  const jobs = loadJobs();
  const w = readWorker();
  const rows = jobs.map((j) => ({
    id: j.spec.id, kind: j.spec.kind, role: j.spec.role, course: j.spec.course || null, unit: j.spec.unit || null, topic: j.spec.topic || null,
    priority: j.spec.priority, state: j.state.state, attempt: j.state.attempt, background: !!j.state.background && j.state.state !== 'queued', by: j.state.by || null,
    created: j.spec.created, updated: j.state.history.at(-1)?.at || null, tokens: totals(j.state.usage), gap: j.state.gap || null, note: j.state.state === 'blocked' ? j.state.history.at(-2)?.note || null : null,
  })).sort((a, b) => a.priority - b.priority || String(a.created).localeCompare(String(b.created)));
  const topicGaps = [...new Set(jobs.map((j) => j.spec.topic).filter(Boolean))].flatMap((t) => { const p = at('atlas', 'topics', t, 'verify.json'); if (!existsSync(p)) return []; const v = readJson(p); return v.gap ? [{ id: `topic:${t}`, kind: 'topic', topic: t, gap: v.gap, findings: v.review?.ok === false ? v.review.blocking || [] : [] }] : []; });
  const sum = summary(jobs, now);
  const q = { schema: 'adhy.queue/1', updated: now, summary: { ...sum, blocked: sum.blocked + topicGaps.length, gaps: [...sum.gaps, ...topicGaps] }, worker: { ...w, status: workerStatus(w, now) }, jobs: rows };
  writeJ(at('desk', 'queue.json'), q);
  return q;
}

export function resetDesk() {
  rmSync(jobsDir(), { recursive: true, force: true });
}
