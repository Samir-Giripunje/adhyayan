// The text of the program on the desk, and where it is kept. His own file is a real file (app/files.js): made once,
// saved shortly after he types and before every run, never written over when something else has changed it. A practice
// program belongs to its screen and is kept with his place in the lesson.
import { useState, useRef, useEffect } from '../../lib.js';
import { makeFile, readFile, saveFile, replaceFile, restoreVersion, watchFile, filesWhere } from '../../files.js';

const SAVE_MS = 450;

// cell: the screen's program, or null. kept: { get() → text or undefined, set(text) } for a practice program.
// → { ready, first, saved, note, news, where, had, now(), typed(text), save() → may it run?, onOther(f), take(text), bring(id) }
//   note: something about saving · news: 'changed' (the file was changed outside, its newer text is shown) | 'gone' | ''
//   where: { kind: 'disk' | 'browser', path } · had: the file was there before this screen
export function useProgram({ cell, kept }) {
  const file = cell?.file || 'main.py';
  const starter = String(cell?.code ?? '');
  const mine = !!cell?.mine;
  const [view, setView] = useState({ ready: false, first: '', saved: true, note: '', news: '', where: null, had: false });
  const me = useRef({ text: '', hash: null, timer: 0, watch: null, other: null, dirty: false });
  const M = me.current;
  const say = (patch) => setView((v) => ({ ...v, ...patch }));
  const other = (text) => { M.text = text; M.other?.(text); };

  useEffect(() => {
    if (!cell) return undefined;
    let gone = false;
    const open = (text, more = {}) => { M.text = text; say({ ready: true, first: text, ...more }); };
    if (!mine) {
      open(cell.readonly ? starter : kept?.get() ?? starter);
      return () => { clearTimeout(M.timer); if (M.dirty) save(); };
    }
    // from outside (VS Code): his newer text comes in, unless he is typing here
    const took = (f) => {
      if (!f) { M.hash = null; say({ news: 'gone' }); return; }
      M.hash = f.hash;
      if (f.text !== M.text) { other(f.text); say({ news: 'changed' }); }
    };
    (async () => {
      try {
        const where = await filesWhere();
        const made = await makeFile(file, starter);
        const f = made.file || await readFile(file);
        if (gone) return;
        M.hash = f?.hash ?? null;
        open(f?.text ?? starter, { where, had: !made.created && !!f, news: f ? '' : 'gone' });
        M.watch = watchFile(file, M.hash, took);
      } catch (e) { if (!gone) open(starter, { note: `Your file could not be opened: ${e.message}.` }); }
    })();
    return () => { gone = true; clearTimeout(M.timer); M.watch?.(); if (M.dirty) save(); };
  }, []);

  async function save() {
    clearTimeout(M.timer);
    const { text } = M;
    if (!cell || cell.readonly) return true;
    if (!mine) { kept?.set(text); M.dirty = false; say({ saved: true }); return true; }
    try {
      const r = await saveFile(file, text, { base: M.hash });
      if (!r.saved) {
        // changed outside: the file stays as it is, its text comes in as one edit, and Undo has his typing here
        M.hash = r.disk?.hash ?? null;
        M.dirty = false;
        M.watch?.saved(M.hash);
        if (r.disk) other(r.disk.text);
        say({ news: 'changed', saved: true });
        return false;
      }
      M.hash = r.hash;
      M.watch?.saved(r.hash);
      if (M.text === text) { M.dirty = false; say({ saved: true, note: '', news: '' }); }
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
    // Another text for the program, because he asked for it: what stood there is kept among the earlier versions first.
    async take(text) {
      await save();
      if (!mine) { other(text); M.dirty = true; await save(); return true; }
      try {
        const r = await replaceFile(file, text, { base: M.hash });
        if (!r.saved) { M.hash = r.disk?.hash ?? null; if (r.disk) other(r.disk.text); say({ news: 'changed' }); return false; }
        M.hash = r.hash;
        M.watch?.saved(r.hash);
        other(text);
        say({ news: '', saved: true });
        return true;
      } catch (e) { say({ note: `Nothing was changed: ${e.message}.` }); return false; }
    },
    async bring(id) {
      await save();
      try {
        const f = await restoreVersion(file, id);
        M.hash = f.hash;
        M.watch?.saved(f.hash);
        other(f.text);
        say({ news: '', saved: true });
        return true;
      } catch (e) { say({ note: `Nothing was changed: ${e.message}.` }); return false; }
    },
  };
}
