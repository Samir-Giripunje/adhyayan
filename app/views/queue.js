import { html, useState, useEffect, cx, Icon } from '../lib.js';
import { useStore, emit, setSetting, now, adoption, activeCourse, getState } from '../store.js';
import { evidenceState } from '../core/evidence.js';
import { practicePool } from '../core/assemble.js';
import { workerStatus, summary as queueSummary, totals } from '../core/jobs.js';
import { Chip, EmptyState } from './kit.js';

let shared = null;
const subs = new Set();
let timer = null;

async function fetchQueue() {
  try {
    const r = await fetch('desk/queue.json', { cache: 'no-cache' });
    if (r.ok) { shared = await r.json(); subs.forEach((f) => f(shared)); }
  } catch { /* offline file server */ }
}

export function useQueue() {
  const { content } = useStore();
  const [q, setQ] = useState(shared || content.courses.queue || null);
  useEffect(() => {
    if (!shared && content.courses.queue) shared = content.courses.queue;
    subs.add(setQ);
    const live = ['on', 'paused'].includes(workerStatus(shared?.worker, Date.now()).state);
    if (!timer && live) timer = setInterval(fetchQueue, 5000);
    return () => { subs.delete(setQ); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return q;
}

export function bridgeOf(q) {
  const w = q?.worker;
  return w?.bridge && w.heartbeat && Date.now() - w.heartbeat < 90e3 ? w.bridge : null;
}

async function post(bridge, path, body) {
  const r = await fetch(`${bridge}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const TONE = { ok: 'ok', warn: 'warn', muted: '' };

export function learnerSignal(derived, content, courseId, events) {
  const model = derived.models[courseId];
  const E = derived.E;
  if (!model) return null;
  const a = adoption(events, courseId);
  const ids = Object.keys(model.info);
  if (!a && !ids.some((t) => E.topics[t])) return null;
  const state = (t) => evidenceState(E, t, model.info[t]);
  const practiced = ids.filter((t) => E.topics[t]?.practicedDay != null);
  return {
    adopted: !!a || !!content.courses.courses[courseId]?.migration, level: content.courses.courses[courseId]?.course.goal.level,
    practiced, proven: ids.filter((t) => ['partial', 'proven', 'retained'].includes(state(t))),
    unseen: Object.fromEntries(practiced.map((t) => [t, practicePool(content.courses.atlas.items, t).filter((x) => !E.exposure.has(x.id)).length])),
  };
}

let lastSignal = '';
function useSignal(q) {
  const { derived, content } = useStore();
  const bridge = bridgeOf(q);
  const courseId = activeCourse();
  useEffect(() => {
    if (!bridge) return;
    const signal = learnerSignal(derived, content, courseId, getState().events);
    const key = JSON.stringify([courseId, signal]);
    if (!signal || key === lastSignal) return;
    lastSignal = key;
    post(bridge, '/signal', { course: courseId, signal }).catch(() => {});
  }, [bridge, derived, courseId]);
}

export function QueueSignal() {
  useSignal(useQueue());
  return null;
}

export function QueueChip() {
  const q = useQueue();
  const st = workerStatus(q?.worker, Date.now());
  const s = q?.summary;
  const label = st.state === 'on' ? `Stocking · on · ${q.worker.running || 0} running` : st.state === 'paused' ? 'Stocking · paused' : st.state === 'unavailable' ? 'Stocking · session-only' : st.state === 'off' ? 'Stocking · off' : s?.queued ? `${s.queued} queued` : 'No agent';
  return html`<a class=${cx('chip', 'queue-chip', TONE[st.tone], st.state === 'on' && 'live')} href="#/queue" data-testid="queue-chip" title=${`${st.label}. ${st.detail}`}><${Icon} name="spark" size=${12} /> <span>${label}</span>${s?.blocked ? html` <b class="gap-dot" title=${`${s.blocked} visible gap(s)`}>${s.blocked}</b>` : null}</a>`;
}

export function WorkerToggle({ compact }) {
  const q = useQueue();
  const { state } = useStore();
  const st = workerStatus(q?.worker, Date.now());
  const bridge = bridgeOf(q);
  const [msg, setMsg] = useState(null);
  const on = (msg || !q?.worker?.want ? state.settings.worker : st.state === 'off' ? 'off' : q.worker.want) !== 'off';
  const flip = async () => {
    const want = on ? 'off' : 'on';
    setSetting('worker', want);
    emit('worker.state', { state: want, cli: q?.worker?.cli || 'claude', reason: 'learner toggle' });
    if (bridge) {
      try { await post(bridge, '/toggle', { want }); setMsg(`Sent to the running worker: background stocking ${want}.`); await fetchQueue(); } catch (e) { setMsg(`The worker did not answer (${e.message}). Run: node tools/adhy.mjs worker ${want}`); }
    } else setMsg(`No worker is running. The next one starts ${want}: node tools/adhy.mjs worker ${want}`);
  };
  return html`<div class=${cx('worker-toggle', compact && 'compact')} data-testid="worker-toggle">
    <div><b>Background stocking</b><span class="small muted" data-testid="worker-status">${st.label}. ${st.detail}</span>${msg && html`<span class="small" data-testid="worker-toggle-msg">${msg}</span>`}</div>
    <label class="switch" title="Stocking only: it never grades, tutors, answers doubts or opens a check."><input type="checkbox" checked=${on} onChange=${flip} aria-label="background stocking" /><span></span></label>
  </div>`;
}

const STATE_LABEL = { queued: 'queued', leased: 'running', submitted: 'validating', validating: 'validating', accepted: 'ready', rejected: 'retrying', blocked: 'blocked', expired: 'expired' };
const fmtK = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function QueuePage() {
  const q = useQueue();
  const { state, content } = useStore();
  const requests = state.events.filter((e) => e.type === 'job.request');
  const st = workerStatus(q?.worker, Date.now());
  if (!q) return html`<div class="page narrow"><${EmptyState} title="No generation queue yet">Nothing has been queued. Adopting a course queues its probe pool and unit 1.</${EmptyState}></div>`;
  const jobs = q.jobs || [];
  const groups = [['Running', jobs.filter((j) => j.state === 'leased')], ['Queued', jobs.filter((j) => j.state === 'queued')], ['Validating', jobs.filter((j) => ['submitted', 'validating'].includes(j.state))], ['Blocked: visible gaps', jobs.filter((j) => j.state === 'blocked')], ['Ready', jobs.filter((j) => j.state === 'accepted')]];
  const tok = jobs.reduce((a, j) => ({ input: a.input + j.tokens.input + j.tokens.cache_read + j.tokens.cache_write, output: a.output + j.tokens.output }), { input: 0, output: 0 });
  const title = (j) => j.topic ? content.courses.atlas.topics[j.topic]?.title || j.topic : j.unit || j.course;
  return html`<div class="page queue-page" data-testid="queue-page">
    <header class="page-head"><div class="kicker">Generation queue</div><h1 class="display">Stocking</h1>
      <p class="lede">Your own Claude Code or Codex writes lessons and items as jobs. The Referee checks each one (schema, quotas, re-derived keys, a blind solve, a novice read-through and a critic) before anything reaches you. Nothing here grades or tutors.</p></header>
    <section class="card"><${WorkerToggle} />
      <div class="queue-stats" data-testid="queue-summary">${[['running', q.summary.running], ['queued', q.summary.queued], ['validating', q.summary.validating + q.summary.submitted], ['ready', q.summary.accepted], ['gaps', q.summary.blocked]].map(([k, n]) => html`<div class=${cx('qstat', k === 'gaps' && n && 'bad')}><b>${n}</b><span>${k}</span></div>`)}
        <div class="qstat"><b>${fmtK(tok.input)} / ${fmtK(tok.output)}</b><span>tokens in / out</span></div></div>
      ${st.state !== 'on' && html`<p class="small muted">Work the queue now: open Claude Code in <code>desk/</code> and run <code>/adhy-work</code>, or start the background worker: <code>node tools/adhy.mjs worker</code>.</p>`}
    </section>
    ${requests.length > 0 && html`<section class="card" data-testid="queue-requests"><h3><${Icon} name="spark" /> Your requests</h3><ul class="small">${requests.slice(-5).reverse().map((r) => html`<li>Forge · ${content.courses.atlas.topics[r.topic]?.title || r.topic} · ${r.count} at ${r.level}${r.job ? html` → <span class="mono">${r.job}</span>` : html` · <code>${r.command}</code>`}</li>`)}</ul></section>`}
    ${groups.filter(([, xs]) => xs.length).map(([name, xs]) => html`<section class="card"><h3>${name} <${Chip}>${xs.length}</${Chip}></h3>
      <table class="queue-table"><thead><tr><th>Job</th><th>For</th><th>Role</th><th>P</th><th>State</th><th>Tokens in / out</th></tr></thead><tbody>${xs.map((j) => html`<tr class=${`qs-${j.state}`}>
        <td class="mono">${j.id}${j.background ? html` <span class="chip" title="leased by the background worker">background · ${j.id}</span>` : null}</td><td>${title(j)}</td><td class="small">${j.role.replace('adhy-', '')}</td><td>P${j.priority}</td>
        <td><span class=${cx('chip', j.state === 'accepted' && 'ok', j.state === 'blocked' && 'bad')}>${STATE_LABEL[j.state]}${j.attempt ? ` · try ${j.attempt + 1}` : ''}</span>${j.gap && html`<div class="small bad-text">${j.gap.slice(0, 3).join(' · ')}</div>`}</td>
        <td class="small mono">${j.tokens.calls ? `${fmtK(j.tokens.input + j.tokens.cache_read + j.tokens.cache_write)} / ${fmtK(j.tokens.output)}` : '—'}</td></tr>`)}</tbody></table></section>`)}
  </div>`;
}

export { queueSummary, totals };
