// What is kept of a lesson's round, in the drafts (saved to the files, never cleared by the app), under
// round:<course>:<topic>:<round>: { live, runs: [round.js finish], read, quiet (no sound), noClock }.
// The moment a running round was last seen is noted every second in a small place of its own, so that a second costs
// nothing: the whole of the progress is written only when something is done.
import { useState, useEffect, useRef } from '../../lib.js';
import { getDraft, setDraft, onSave, flush } from '../../store.js';

const BEAT = 'adhy.round.beat';
export const roundKey = (courseId, topicId, id) => `round:${courseId}:${topicId}:${id}`;

export function writeBeat(key, t) { try { localStorage.setItem(BEAT, JSON.stringify({ key, t })); } catch { /* storage blocked: the draft's own moment is used */ } }
export function readBeat(key) { try { const b = JSON.parse(localStorage.getItem(BEAT)); return b?.key === key ? b.t : 0; } catch { return 0; } }

// [kept, save(patch)]. keep false (a sample lesson): nothing is written down.
export function useKept(key, keep = true) {
  const read = () => (keep && key && getDraft(key)) || {};
  const [kept, set] = useState(read);
  const now = useRef(kept);
  now.current = kept;
  useEffect(() => {
    if (!keep || !key) return undefined;
    set(read());
    return onSave((field, k) => { if (field === 'drafts' && k === key) set(read()); });
  }, [key]);
  const save = (patch) => {
    const next = { ...now.current, ...patch };
    now.current = next;
    set(next);
    if (!keep || !key) return;
    setDraft(key, next);
    flush();
  };
  return [kept, save, now];
}
