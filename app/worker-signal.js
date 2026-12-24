// What the worker of this computer is told: which lessons he has practised and passed, so that it writes the next
// questions first. The queue file says where a running worker listens; without one nothing is sent.
import { useState, useEffect } from './lib.js';
import { useStore, adoption, activeCourse, getState } from './store.js';
import { evidenceState } from './core/evidence.js';
import { practicePool } from './core/assemble.js';
import { workerStatus } from './core/jobs.js';

let shared = null;
const subs = new Set();
let timer = null;

async function fetchQueue() {
  try {
    const r = await fetch('desk/queue.json', { cache: 'no-cache' });
    if (r.ok) { shared = await r.json(); subs.forEach((f) => f(shared)); }
  } catch { /* offline file server */ }
}

function useQueue() {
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

function bridgeOf(q) {
  const w = q?.worker;
  return w?.bridge && w.heartbeat && Date.now() - w.heartbeat < 90e3 ? w.bridge : null;
}

async function post(bridge, path, body) {
  const r = await fetch(`${bridge}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

function learnerSignal(derived, content, courseId, events) {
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

export function WorkerSignal() {
  useSignal(useQueue());
  return null;
}
