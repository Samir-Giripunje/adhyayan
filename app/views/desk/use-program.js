// The text of the program on the desk, and where it is kept. His own file is a real file (app/files.js): made once,
// saved shortly after he types and before every run, never written over when something else has changed it. A practice
// program belongs to its screen and is kept with his progress.
import { useState, useRef, useEffect } from '../../lib.js';
import { setDraft, getDraft } from '../../store.js';
import { makeFile, readFile, saveFile, watchFile } from '../../files.js';

const SAVE_MS = 450;

// → { ready, first, saved, note, now(), typed(text), save() → may it run?, onOther(f) }
export function useProgram({ id, file, starter, mine }) {
  const key = `desk/${id}`;
  const [view, setView] = useState({ ready: false, first: '', saved: true, note: '' });
  const me = useRef({ text: '', hash: null, timer: 0, watch: null, other: null });
  const M = me.current;
  const say = (patch) => setView((v) => ({ ...v, ...patch }));

  useEffect(() => {
    let gone = false;
    const open = (text, note = '') => { M.text = text; say({ ready: true, first: text, note }); };
    if (!mine) { open(getDraft(key) ?? starter); return undefined; }
    // from outside (VS Code): his newer text comes in, unless he is typing here
    const took = (f) => {
      if (!f) { M.hash = null; say({ note: `${file} is no longer in your folder.` }); return; }
      M.hash = f.hash;
      if (f.text !== M.text) { M.text = f.text; M.other?.(f.text); }
    };
    (async () => {
      try {
        const made = await makeFile(file, starter);
        const f = made.file || await readFile(file);
        if (gone) return;
        M.hash = f?.hash ?? null;
        open(f?.text ?? starter, f ? '' : `${file} is not in your folder any more. It comes back when you type.`);
        M.watch = watchFile(file, M.hash, took);
      } catch (e) { if (!gone) open(starter, `Your file could not be opened: ${e.message}.`); }
    })();
    return () => { gone = true; clearTimeout(M.timer); M.watch?.(); if (M.dirty) save(); };
  }, []);

  async function save() {
    clearTimeout(M.timer);
    const { text } = M;
    if (!mine) { setDraft(key, text); say({ saved: true }); return true; }
    try {
      const r = await saveFile(file, text, { base: M.hash });
      if (!r.saved) {
        // changed outside: the file stays as it is, its text comes in as one edit, and Undo has his typing here
        M.hash = r.disk?.hash ?? null;
        M.watch?.saved(M.hash);
        if (r.disk) { M.text = r.disk.text; M.other?.(r.disk.text); }
        say({ note: `${file} was changed outside the app, so its newer text is shown. Undo brings back what you had here.`, saved: true });
        return false;
      }
      M.hash = r.hash;
      M.dirty = false;
      M.watch?.saved(r.hash);
      if (M.text === text) say({ saved: true, note: '' });
      return true;
    } catch (e) { say({ note: `Not saved yet: ${e.message}.` }); return true; }
  }

  return {
    ...view,
    now: () => M.text,
    typed(text) {
      if (text === M.text) return;
      M.text = text;
      M.dirty = true;
      if (view.saved) say({ saved: false });
      clearTimeout(M.timer);
      M.timer = setTimeout(save, SAVE_MS);
    },
    save,
    onOther(f) { M.other = f; },
  };
}
