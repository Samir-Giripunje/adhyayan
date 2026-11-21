import { html, useState, useEffect } from '../lib.js';
import { getContent } from '../store.js';
import { lessonsStatus, startLessons, getBridge, refreshTutor } from '../tutor-client.js';
import { settingsChoice } from './change.js';
import { Button } from './kit.js';
import { pollMs } from '../core/poll.js';

const FAST = new Set(['writing', 'queued']);
const known = {};
const subs = {};
const timers = {};
const gens = {};
const stale = {};
let onReady = () => {};
export const onLessonsReady = (f) => { onReady = f; };

const notify = (course) => { for (const f of subs[course] || []) f(known[course]); };
const states = (s) => [...Object.values(s?.topics || {}), ...Object.values(s?.sections || {})].map((x) => x.state);
const runLive = (s) => ['waiting', 'running'].includes(s?.run?.state);

function needsRefresh(course, prev, s) {
  if (!s) return false;
  const atlas = getContent()?.courses?.atlas?.topics || {};
  const ids = Object.entries(s.topics).filter(([id, x]) => x.state === 'ready' && atlas[id]?.status === 'stub').map(([id]) => id).join(',');
  const changed = ids && ids !== stale[course];
  stale[course] = ids;
  return changed || (runLive(prev) && !runLive(s));
}

async function poll(course) {
  const gen = (gens[course] = (gens[course] || 0) + 1);
  clearTimeout(timers[course]);
  const prev = known[course];
  const s = await lessonsStatus(course);
  if (gen !== gens[course]) return;
  known[course] = s;
  notify(course);
  if (needsRefresh(course, prev, s)) onReady(course);
  const fast = s && (runLive(s) || states(s).some((x) => FAST.has(x)));
  if (subs[course]?.size) timers[course] = setTimeout(() => poll(course), pollMs(fast));
}

export function useLessons(course) {
  const [s, set] = useState(known[course]);
  useEffect(() => {
    if (!course) return undefined;
    (subs[course] ||= new Set()).add(set);
    poll(course);
    return () => { subs[course].delete(set); if (!subs[course].size) { gens[course] = (gens[course] || 0) + 1; clearTimeout(timers[course]); } };
  }, [course]);
  return s;
}

export const stateOf = (s, id) => s?.topics?.[id]?.state || 'none';
export const sectionStateOf = (s, id) => s?.sections?.[id]?.state || 'none';

export const OFFLINE = 'offline';

export async function generate(course, what) {
  if (!getBridge().bridge) await refreshTutor({ force: true });
  try {
    known[course] = await startLessons({ course, ...what, ...settingsChoice() });
    notify(course);
    poll(course);
    return null;
  } catch (e) {
    if (e.code === 'offline' || e.code === 'not_found') return OFFLINE;
    if (e.code === 'nothing') { poll(course); return null; }
    return e.message || 'Couldn’t ask for this.';
  }
}

export function GenNote({ note, testid = 'gen-note' }) {
  if (!note) return null;
  if (note === OFFLINE) return html`<p class="gen-note small" data-testid="gen-offline" role="status">Start the Adhyayan app on your computer to write new lessons.</p>`;
  return html`<p class="gen-note small" data-testid=${testid} role="status">${note}</p>`;
}

export function useGenerate(course) {
  const [note, setNote] = useState(null);
  const [asking, setAsking] = useState(false);
  const ask = async (what) => {
    setAsking(true);
    setNote(null);
    setNote(await generate(course, what));
    setAsking(false);
  };
  return { note, asking, ask };
}

export function LessonState({ courseId, id, state, what = null, failedLine = 'Couldn’t write this lesson' }) {
  const { note, asking, ask } = useGenerate(courseId);
  const target = what || { topics: [id] };
  const body = {
    none: html`<span class="small muted lstate-label">Not written yet</span><${Button} size="sm" class="gen-btn" data-testid="generate" disabled=${asking} loading=${asking} onClick=${() => ask(target)}>Generate</${Button}>`,
    queued: html`<span class="small muted lstate-label">Queued</span>`,
    writing: html`<span class="small lstate-label lstate-writing" role="status"><span class="build-dot" aria-hidden="true"></span>Writing…</span>`,
    paused: html`<span class="small muted lstate-label">Paused · continues when your usage limit resets</span>`,
    failed: html`<span class="small lstate-label lstate-failed">${failedLine}</span><${Button} size="sm" class="gen-btn" data-testid="try-again" disabled=${asking} loading=${asking} onClick=${() => ask({ ...target, retry: true })}>Try again</${Button}>`,
  }[state === 'ready' ? 'writing' : state] || null;
  return html`<span class="lstate" data-testid="lesson-state" data-state=${state}>${body}</span><${GenNote} note=${note} />`;
}
