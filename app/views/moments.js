// Small earned moments (Lamplight phase 2): the "step done" tick that draws in when a step turns done, and XP that
// counts up in the receipt toast. Both are off under reduced motion and in plain mode (the CSS stops the tick; the
// count shows its final number at once). Also the tiny per-browser UI memory (map or outline, which ticks were seen),
// kept apart from the learner's progress and safe when storage is blocked.
import { html, useState, useEffect } from '../lib.js';
import { getState } from '../store.js';
import { VIEW_KEY, doneKeys, freshlyDone } from '../core/mapview.js';

function readUi() {
  try { return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}') || {}; } catch { return {}; }
}
function writeUi(patch) {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ ...readUi(), ...patch })); } catch { /* storage blocked: the choice lasts this visit */ }
}
export const uiPref = (k) => readUi()[k] ?? null;
export const setUiPref = (k, v) => writeUi({ [k]: v });

const readSeen = (courseId) => readUi().seen?.[courseId] ?? null;
const writeSeen = (courseId, keys) => { const u = readUi(); writeUi({ seen: { ...(u.seen || {}), [courseId]: keys } }); };

export function quietMotion() {
  if (getState()?.settings?.plain) return true;
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// The steps of a course that became done since this browser last showed the course (a Set of node keys). They keep
// the "just-done" class for as long as the screen stays up, so the tick draws in once.
export function useJustDone(courseId, path) {
  const keys = path ? doneKeys(path) : null;
  const sig = keys ? keys.join('|') : '';
  const [fresh, setFresh] = useState(() => new Set(keys ? freshlyDone(readSeen(courseId), keys) : []));
  useEffect(() => {
    if (!keys) return;
    const f = freshlyDone(readSeen(courseId), keys);
    writeSeen(courseId, keys);
    if (f.length) setFresh((s) => (f.every((k) => s.has(k)) ? s : new Set([...s, ...f])));
  }, [courseId, sig]);
  return fresh;
}

// A number that counts up from 0 over `ms` (ease-out). Static under reduced motion and in plain mode.
export function CountUp({ to, ms = 600 }) {
  const [v, setV] = useState(() => (quietMotion() ? to : 0));
  useEffect(() => {
    if (quietMotion()) { setV(to); return undefined; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return html`<span class="count-up">${v}</span>`;
}
