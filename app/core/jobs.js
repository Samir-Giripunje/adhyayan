export const CAP = 4;
export const MAX_ATTEMPT = 2;
export const STATES = ['queued', 'leased', 'submitted', 'validating', 'accepted', 'rejected', 'blocked', 'expired'];
export const LIVE = new Set(['queued', 'leased', 'submitted', 'validating']);
export const TERMINAL = new Set(['accepted', 'blocked']);

export const ROLES = {
  'adhy-intake': { bg: false, kind: 'interactive' },
  'adhy-scout': { bg: true },
  'adhy-architect': { bg: true },
  'adhy-critic': { bg: true },
  'adhy-author': { bg: true },
  'adhy-visual': { bg: true },
  'adhy-setter': { bg: true },
  'adhy-examiner': { bg: false, kind: 'referee-code' },
  'adhy-solver': { bg: true },
  'adhy-analyst': { bg: false, kind: 'referee-code' },
  'adhy-coach': { bg: false, kind: 'interactive' },
  'adhy-repair': { bg: true },
  'adhy-curator': { bg: true },
  'adhy-work': { bg: false, kind: 'interactive' },
};

export const KINDS = {
  probe: { role: 'adhy-setter', mode: 'probe', lease: 20, gates: ['G0', 'G1', 'G2', 'G3'] },
  outline: { role: 'adhy-architect', mode: 'unit', lease: 20, gates: ['G0', 'L4'] },
  kcfix: { role: 'adhy-author', mode: 'kcfix', lease: 20, gates: ['G0'] },
  lesson: { role: 'adhy-author', mode: 'lesson', lease: 20, gates: ['G0', 'G1', 'G6'] },
  stock: { role: 'adhy-setter', mode: 'stock', lease: 20, gates: ['G0', 'G1', 'G2', 'G5', 'G3'] },
  forms: { role: 'adhy-setter', mode: 'forms', lease: 20, gates: ['G0', 'G1', 'G2', 'G5', 'G3'] },
  transfer: { role: 'adhy-setter', mode: 'transfer', lease: 20, gates: ['G0', 'G1', 'G2', 'G5', 'G3'] },
  restock: { role: 'adhy-setter', mode: 'restock', lease: 20, gates: ['G0', 'G2', 'G5'] },
  patch: { role: 'adhy-setter', mode: 'patch', lease: 20, gates: ['G0', 'G2', 'G3'] },
  lab: { role: 'adhy-setter', mode: 'lab', lease: 20, gates: ['G0', 'G2'] },
  sections: { role: 'adhy-author', mode: 'sections', lease: 20, gates: ['G0'] },
  solve: { role: 'adhy-solver', mode: 'solve', lease: 10, gates: ['G3'] },
  novice: { role: 'adhy-critic', mode: 'novice', lease: 10, gates: ['G4'] },
  review: { role: 'adhy-critic', mode: 'content', lease: 20, gates: ['G4'], vendor: 'other' },
  forge: { role: 'adhy-setter', mode: 'forge', lease: 20, gates: ['G0', 'G2', 'G5', 'G3'], interactive: true },
};

export const VERIFIES = { solve: ['probe', 'stock', 'forms', 'transfer', 'forge', 'patch'], novice: ['lesson'], review: ['lesson', 'stock', 'forms'] };

export function newSpec({ id, kind, course, unit, topic, inputs, priority, created, attempt = 0, schema }) {
  const k = KINDS[kind];
  if (!k) throw new Error(`unknown job kind ${kind}`);
  const background_ok = !k.interactive && ROLES[k.role].bg && priority >= 1;
  return {
    id, role: k.role, kind, ...(course ? { course } : {}), ...(unit ? { unit } : {}), ...(topic ? { topic } : {}),
    inputs, out: `desk/jobs/${id}/out/`, schema: schema || `job:${kind}`, gates: k.gates, lease_min: k.lease, priority, attempt, background_ok, created,
  };
}

export function initialState(at) {
  return { state: 'queued', attempt: 0, history: [{ state: 'queued', at }], usage: [] };
}

const push = (st, state, at, extra = {}) => ({ ...st, ...extra, state, history: [...st.history, { state, at, ...(extra.note ? { note: extra.note } : {}), ...(extra.by ? { by: extra.by } : {}) }] });

export const running = (jobs, now) => jobs.filter((j) => j.state.state === 'leased' && (j.state.lease_until ?? Infinity) > now);

export function expire(jobs, now) {
  return jobs.map((j) => {
    if (j.state.state !== 'leased' || (j.state.lease_until ?? Infinity) > now) return j;
    const st = push(push(j.state, 'expired', now, { note: 'lease ran out' }), 'queued', now);
    delete st.lease_until; delete st.by;
    return { ...j, state: st };
  });
}

export function eligible(job, { role, background, interactive } = {}) {
  if (job.state.state !== 'queued') return false;
  if (role && job.spec.role !== role) return false;
  if (background && !(job.spec.background_ok && job.spec.priority >= 1)) return false;
  if (!interactive && !background && KINDS[job.spec.kind]?.interactive) return false;
  return true;
}

export function pickNext(jobs, { now, role, background = false, interactive = !background, scope } = {}) {
  if (running(jobs, now).length >= CAP) return { job: null, reason: `cap: ${CAP} jobs already running across interactive and background work` };
  const pool = jobs.filter((j) => eligible(j, { role, background, interactive }) && (!scope || scope(j.spec)))
    .sort((a, b) => a.spec.priority - b.spec.priority || String(a.spec.created).localeCompare(String(b.spec.created)) || a.spec.id.localeCompare(b.spec.id));
  return pool.length ? { job: pool[0] } : { job: null, reason: 'queue empty' };
}

export function lease(job, { now, by, background = false }) {
  if (job.state.state !== 'queued') throw new Error(`${job.spec.id} is ${job.state.state}, not queued`);
  return { ...job, state: push(job.state, 'leased', now, { by, background, lease_until: now + job.spec.lease_min * 60e3 }) };
}

export function release(job, { now, note }) {
  const st = push(job.state, 'queued', now, { note });
  delete st.lease_until; delete st.by;
  return { ...job, state: st };
}

export const submit = (job, { now }) => ({ ...job, state: push(job.state, 'submitted', now) });
export const validating = (job, { now, note }) => ({ ...job, state: push(job.state, 'validating', now, { note }) });
export const accept = (job, { now, note }) => ({ ...job, state: push(job.state, 'accepted', now, { note }) });

export function reject(job, { now, failures }) {
  const note = failures.slice(0, 30).join('\n');
  const rejected = push(job.state, 'rejected', now, { note });
  if (job.state.attempt >= MAX_ATTEMPT) return { ...job, state: { ...push(rejected, 'blocked', now, { note: `gap after ${job.state.attempt + 1} attempts` }), gap: failures.slice(0, 12) } };
  const st = push(rejected, 'queued', now, { note: 'retry with the gate failures as a note' });
  delete st.lease_until; delete st.by;
  return { ...job, state: { ...st, attempt: job.state.attempt + 1, note } };
}

export function stale(job, { now, inputs }) {
  const st = push(job.state, 'queued', now, { note: `inputs changed: ${inputs.join(', ')}; re-bound to the current files` });
  delete st.lease_until; delete st.by;
  return { ...job, state: st };
}

export function unbindable(job, { now, inputs }) {
  const note = `inputs changed (${inputs.join(', ')}) while it ran, and the job has no request to re-bind from`;
  const st = push(job.state, 'blocked', now, { note });
  delete st.lease_until; delete st.by;
  return { ...job, state: { ...st, gap: [note] } };
}

export function totals(usage = []) {
  return usage.reduce((a, u) => ({ input: a.input + (u.input || 0), cache_read: a.cache_read + (u.cache_read || 0), cache_write: a.cache_write + (u.cache_write || 0), output: a.output + (u.output || 0), calls: a.calls + 1, ms: a.ms + (u.ms || 0) }), { input: 0, cache_read: 0, cache_write: 0, output: 0, calls: 0, ms: 0 });
}

export function summary(jobs, now) {
  const by = Object.fromEntries(STATES.map((s) => [s, 0]));
  for (const j of jobs) by[j.state.state] = (by[j.state.state] || 0) + 1;
  return { ...by, running: running(jobs, now).length, gaps: jobs.filter((j) => j.state.state === 'blocked').map((j) => ({ id: j.spec.id, kind: j.spec.kind, topic: j.spec.topic || j.spec.unit || j.spec.course, gap: j.state.gap || [] })) };
}

export const HEARTBEAT_MS = 90e3;

export function workerStatus(worker, now) {
  if (!worker || worker.state === 'none') return { state: 'none', label: 'No agent connected', tone: 'muted', detail: 'Run /adhy-work in desk/, or start the background worker: node tools/adhy.mjs worker' };
  const alive = worker.heartbeat && now - worker.heartbeat < HEARTBEAT_MS;
  if (worker.state === 'unavailable') return { state: 'unavailable', label: `Background stocking unavailable for ${worker.cli}`, tone: 'warn', detail: worker.message || `${worker.reason || 'headless use refused'}: stocking runs while /adhy-work is open` };
  if (worker.state === 'paused') return { state: 'paused', label: `Background stocking · paused (quota)${worker.until ? ` until ${new Date(worker.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`, tone: 'warn', detail: worker.reason || 'quota reached; resumes at reset' };
  if (worker.want === 'off') return { state: 'off', label: 'Background stocking · off', tone: 'muted', detail: 'Switched off. Stocking runs only while /adhy-work is open.' };
  if (!alive || worker.state === 'off') return { state: 'stopped', label: 'Background stocking · not running', tone: 'muted', detail: 'The worker is not running. Start it: node tools/adhy.mjs worker' };
  return { state: 'on', label: `Background stocking · on · ${worker.running || 0} running`, tone: 'ok', detail: `${worker.cli} headless, your own login; stocking only` };
}

export function forgeLevels(rung, level) {
  const r = Math.min(5, Math.max(1, rung || 2));
  const want = level === 'harder' ? [r + 1] : level === 'mix' ? [r - 1, r, r + 1] : [r];
  return [...new Set(want.map((x) => Math.min(5, Math.max(1, x))))];
}

export function quarantined(events) {
  const out = new Set();
  for (const e of events) if (e.type === 'item.flag' && e.generated) out.add(e.item);
  return out;
}

export const servable = (items, q) => Object.fromEntries(Object.entries(items).map(([t, xs]) => [t, q.size ? xs.filter((x) => !q.has(x.id)) : xs]));

export function passRates(events, generatedIds) {
  const tally = {};
  for (const e of events) {
    if (e.type !== 'graded' || !e.first || e.correct == null || !generatedIds.has(e.item)) continue;
    const t = (tally[e.item] ||= { n: 0, ok: 0 });
    t.n++; if (e.correct) t.ok++;
  }
  return Object.entries(tally).filter(([, t]) => t.n >= 5).map(([item, t]) => ({ item, n: t.n, rate: t.ok / t.n, outside: t.ok / t.n < 0.6 || t.ok / t.n > 0.85 }));
}
