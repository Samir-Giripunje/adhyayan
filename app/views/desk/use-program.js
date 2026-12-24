// The text of the program on the desk, and where it is kept. His own file is a real file (app/filedoc.js): made when he
// first types or runs it, saved shortly after he types and before every run, never written over when something else has
// changed it. A practice program belongs to its screen and is kept with his place in the lesson.
import { html, useState, useRef, useEffect } from '../../lib.js';
import { filesWhere, keepCopy, readVersion } from '../../files.js';
import { openDoc } from '../../filedoc.js';

const SAVE_MS = 450;

// cell: the screen's program, or null; cell.folder: where his own file stands (reports, when it says nothing). kept: { get() → text or undefined, set(text) } for a practice program.
// → { ready, first, saved, note, news, where, had, now(), typed(text), save() → may it run?, onOther(f), take(text),
//     bring(id), look() (the disk, now), mine(), theirs() }
//   note: something about saving · where: { kind: 'disk' | 'browser', path } · had: the file was there before this screen
//   news: 'changed' (changed outside, its newer text is shown) · 'both' (changed there and here: he chooses with mine()
//         or theirs()) · 'gone' (it is no longer in its folder) · ''
export function useProgram({ cell, kept }) {
  const file = cell?.file || 'main.py';
  const starter = String(cell?.code ?? '');
  const mine = !!cell?.mine;
  const folder = cell?.folder || undefined;
  const [view, setView] = useState({ ready: false, first: '', saved: true, note: '', news: '', where: null, had: false });
  const me = useRef({ text: '', timer: 0, other: null, dirty: false, doc: null });
  const M = me.current;
  const say = (patch) => setView((v) => (Object.keys(patch).every((k) => v[k] === patch[k]) ? v : { ...v, ...patch }));
  const other = (text) => { if (text === M.text) return; M.text = text; M.other?.(text); };

  useEffect(() => {
    if (!cell) return undefined;
    if (!mine) {
      const first = cell.readonly ? starter : kept?.get() ?? starter;
      M.text = first;
      say({ ready: true, first });
      // the window closed or loaded again right after a key: what he typed is kept first, then the store writes (app/store.js)
      const now = () => { if (M.dirty) save(); };
      window.addEventListener('beforeunload', now, { capture: true });
      return () => { window.removeEventListener('beforeunload', now, { capture: true }); clearTimeout(M.timer); now(); };
    }
    const doc = openDoc({ folder, path: file, code: cell.code ?? null });
    M.doc = doc;
    let rev = null;
    const off = doc.on((s) => {
      if (s.status === 'loading') return;
      if (rev === null) {
        // a file that is gone, or cannot be opened, begins with what the screen starts from
        M.text = s.exists || s.status === 'ready' ? s.text : starter;
        rev = s.rev;
        say({ ready: true, first: M.text, had: s.exists });
      } else if (s.rev !== rev) { rev = s.rev; other(s.text); }
      say({ saved: !s.dirty, note: s.status === 'error' ? `${s.message}.`.replace(/\.\.$/, '.') : '', news: { conflict: 'both', gone: 'gone' }[s.status] || (s.message ? 'changed' : '') });
    });
    filesWhere().then((where) => say({ where }), () => {});
    return () => { off(); doc.close(); };
  }, []);

  async function save() {
    clearTimeout(M.timer);
    const { text } = M;
    if (!cell || cell.readonly) return true;
    if (!mine) { kept?.set(text); M.dirty = false; say({ saved: true }); return true; }
    if (M.doc.state.status === 'gone') await M.doc.startAgain(text);
    const r = await M.doc.use();
    // changed there and here: he says first which text it is. Not saved for another reason: it runs, and the note says so
    return r.ok || M.doc.state.status !== 'conflict';
  }
  // Another text for his file, because he asked for it: what stood there is kept among the earlier versions first.
  async function put(text) {
    if (!(await save())) return false;
    try { await keepCopy(file, { folder }); } catch (e) { say({ note: `Nothing was changed: ${e.message}.` }); return false; }
    other(text);
    M.doc.edit(text);
    return (await M.doc.flush()).ok;
  }

  return {
    ...view,
    now: () => M.text,
    look: () => M.doc?.look(),
    typed(text) {
      if (text === M.text) return;
      M.text = text;
      if (mine) { M.doc.edit(text); return; }
      M.dirty = true;
      if (view.saved) say({ saved: false });
      clearTimeout(M.timer);
      M.timer = setTimeout(save, SAVE_MS);
    },
    save,
    onOther(f) { M.other = f; },
    async take(text) {
      if (mine) return put(text);
      await save();
      other(text);
      M.dirty = true;
      return save();
    },
    async bring(id) {
      try { return await put((await readVersion(file, id, { folder })).text); } catch (e) { say({ note: `Nothing was changed: ${e.message}.` }); return false; }
    },
    mine: () => M.doc.keepMine(),
    theirs: () => M.doc.takeTheirs(),
  };
}

// What he should know about his own file: something outside the app changed it, or it is gone.
export const fileNews = (program, runs = true) => (program.news === 'both' ? html`<p>While you were typing here, something else wrote in this file: a program, or another window. Which text do you want? The other one is kept.</p><button type="button" class="d-link" data-testid="desk-keep-mine" onClick=${program.mine}>Mine, on this page</button><button type="button" class="d-link" data-testid="desk-take-theirs" onClick=${program.theirs}>The other one</button>`
  : program.news === 'changed' ? html`<p>This file has changed since it was read. Its newer text is here now; Undo brings back what stood here.</p>`
  : program.news === 'gone' ? html`<p>Your file is no longer in its folder. It is made again ${runs ? 'when you type or press Run' : 'as soon as you type here'}.</p>` : null);
