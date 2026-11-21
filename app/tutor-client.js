import { useState, useEffect } from './lib.js';

let bridge = null;
let health = null;
let checking = null;
let lastCheck = 0;
const subs = new Set();
const live = new Map();

const notify = () => { for (const f of subs) f({}); };
export const getBridge = () => ({ bridge, health, checking: !!checking });
export const liveOf = (id) => live.get(id) || null;

export function useTutorBridge() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); subs.add(f); return () => subs.delete(f); }, []);
  return { bridge, health, checking: !!checking, live };
}

export class TutorError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

export function refreshTutor({ force = false } = {}) {
  if (checking) return checking;
  if (!force && Date.now() - lastCheck < 15e3) return Promise.resolve(health);
  checking = (async () => {
    try {
      const r = await fetch('tutor-bridge.json', { cache: 'no-store' });
      bridge = r.ok ? await r.json() : null;
      if (bridge?.url && bridge?.token) {
        const h = await fetch(`${bridge.url}/health${force ? '?refresh=1' : ''}`, { headers: { authorization: `Bearer ${bridge.token}` } });
        health = h.ok ? await h.json() : null;
      } else { bridge = null; health = null; }
    } catch { health = null; }
    lastCheck = Date.now();
    checking = null;
    notify();
    return health;
  })();
  notify();
  return checking;
}

async function post(path, body, signal) {
  if (!bridge) throw new TutorError('offline', 'the tutor bridge is not running');
  let r;
  try {
    r = await fetch(`${bridge.url}${path}`, { method: 'POST', headers: { authorization: `Bearer ${bridge.token}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    health = null;
    notify();
    throw new TutorError('offline', `the tutor bridge did not answer (${e.message})`);
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    if (j.code === 'quota' || j.code === 'not_connected') refreshTutor({ force: true });
    throw new TutorError(j.code || 'failed', j.error || `HTTP ${r.status}`, j);
  }
  return r;
}

async function readSse(r, onEvent) {
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.+)$/m.exec(chunk)?.[1];
      const data = /^data: (.+)$/m.exec(chunk)?.[1];
      if (ev && data) onEvent(ev, JSON.parse(data));
    }
  }
}

export async function streamTutor(key, path, body) {
  const entry = { text: '', phase: 'waiting', provider: body.provider || null, started: Date.now() };
  live.set(key, entry);
  notify();
  try {
    const r = await post(path, body);
    let done = null;
    let failed = null;
    await readSse(r, (ev, data) => {
      if (ev === 'delta') { entry.text += data.text; entry.phase = 'streaming'; notify(); }
      else if (ev === 'start') { entry.provider = data.provider; }
      else if (ev === 'done') done = data;
      else if (ev === 'error') failed = data;
    });
    if (failed) {
      if (failed.code === 'quota' || failed.code === 'auth') refreshTutor({ force: true });
      throw new TutorError(failed.code, failed.error, failed);
    }
    if (!done) throw new TutorError('failed', 'the answer stopped before it finished');
    return { ...done, text: done.text || entry.text };
  } finally {
    live.delete(key);
    notify();
  }
}

// Checks a hands-on task's answer (POST /judge): { verdicts, feedback, provider, model, effort, downgraded }.
export async function judgeAnswer(body) {
  const r = await post('/judge', body);
  return r.json();
}

export async function requestPatch(body) {
  const r = await post('/bridge-patch', body);
  return r.json();
}

export async function buildStatus() {
  if (!bridge) await refreshTutor({ force: true });
  if (!bridge) return null;
  try {
    const r = await fetch(`${bridge.url}/build`, { headers: { authorization: `Bearer ${bridge.token}` }, cache: 'no-store' });
    return r.ok ? r.json() : null;
  } catch { return null; }
}

export async function startBuild(body) {
  const r = await post('/build', body);
  return r.json();
}

export async function cancelBuild() {
  const r = await post('/build/cancel', {});
  return r.json();
}

export async function changeStatus(course) {
  if (!bridge) await refreshTutor({ force: true });
  if (!bridge) return undefined;
  try {
    const r = await fetch(`${bridge.url}/change?course=${encodeURIComponent(course)}`, { headers: { authorization: `Bearer ${bridge.token}` }, cache: 'no-store' });
    return r.ok ? r.json() : undefined;
  } catch { return undefined; }
}

export async function startChange(body) {
  const r = await post('/change', body);
  return r.json();
}

export async function applyCourseChange(course) {
  const r = await post('/change/apply', { course });
  return r.json();
}

export async function cancelCourseChange(course) {
  const r = await post('/change/cancel', { course });
  return r.json();
}

export async function lessonsStatus(course) {
  if (!bridge) await refreshTutor({ force: true });
  if (!bridge) return undefined;
  try {
    const r = await fetch(`${bridge.url}/lessons?course=${encodeURIComponent(course)}`, { headers: { authorization: `Bearer ${bridge.token}` }, cache: 'no-store' });
    return r.ok ? r.json() : undefined;
  } catch { return undefined; }
}

export async function startLessons(body) {
  const r = await post('/lessons', body);
  return r.json();
}
