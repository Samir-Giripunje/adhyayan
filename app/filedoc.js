// One file of the learner's, open in an editor. Behaviour only, no look (the parts that draw it: app/views/files.js).
//
// What stands in the editor is on disk before anything runs it:
//   - it is saved a moment after the last key (SAVE_MS), and at least every SAVE_MAX_MS while they keep typing;
//   - flushAll() saves every open file at once. flushAll({ use: true }) also makes the starter files that are not made
//     yet: the terminal calls it before an Enter goes to the shell and before a line is put on its line (app/term.js),
//     and so does a Run button;
//   - when the window closes, what is unsaved is sent at once (leave()).
// A file that is not there is made only when the learner first uses it: types in it, runs it, or a command goes to the
// terminal. Until then the editor shows the lesson's starter (`code`), if there is one, and state.exists is false.
// When something else changed the file: with nothing unsaved here, its text is taken into the editor; with unsaved text
// here, nothing is written and the learner chooses (keepMine / takeTheirs), and whichever is not kept is an earlier
// version. An Enter is held back once for such a file, so that they do not run another text than the one they see.
//
//     const doc = openDoc({ folder: 'dbwork', path: 'serve.py', code });
//     const stop = doc.on((state) => draw(state));   // { status, text, rev, exists, dirty, message, theirs }
//     doc.edit(text); await doc.flush(); await doc.use(); doc.close();   // use(): flush, and make an unmade starter
// status: 'loading' | 'ready' | 'conflict' | 'gone' (deleted: restore() or startAgain()) | 'error'
// rev changes when the text was replaced from outside: the editor shows state.text anew then.
import { readFile, makeFile, saveFile, replaceFile, stashText, keepCopy, listVersions, restoreVersion, watchFile } from './files.js';

export const SAVE_MS = 300;
export const SAVE_MAX_MS = 1500;

const docs = new Set();

// Saves every open file. Answers the message of a file that could not be saved and has not been said yet, or null.
export async function flushAll({ use = false } = {}) {
  let held = null;
  for (const doc of [...docs]) {
    const r = await (use ? doc.use() : doc.flush());
    if (!r.ok && !doc.told) { doc.told = true; held ||= r.message; }
  }
  return held;
}

export function openDoc({ folder = 'reports', path, code = null }) {
  const where = { folder };
  const state = { status: 'loading', text: '', rev: 0, exists: false, dirty: false, message: '', theirs: null };
  const listeners = new Set();
  let hash = null;      // of the text on disk this one was made from
  let timer = null, since = 0, edits = 0, closed = false, watcher = null;
  let chain = Promise.resolve();

  const emit = () => { for (const f of [...listeners]) f({ ...state }); };
  const set = (patch) => { Object.assign(state, patch); emit(); };
  const take = (f, message = '') => { hash = f.hash; watcher?.saved(hash); set({ status: 'ready', exists: true, dirty: false, text: f.text, rev: state.rev + 1, message, theirs: null }); };
  const conflict = (theirs) => {
    clearTimeout(timer);
    // said again (and an Enter held again) only for another text than the one already told of
    if (state.status !== 'conflict' || state.theirs?.hash !== theirs?.hash) doc.told = false;
    set({ status: 'conflict', theirs, message: theirs ? `${path} was changed outside the app while you were typing here. Nothing was saved over it.` : `${path} was deleted or moved outside the app. Nothing was saved.` });
  };

  // one thing at a time, in the order asked
  const queue = (f) => { const next = chain.then(f); chain = next.catch(() => {}); return next; };

  const ready = queue(async () => {
    try {
      const f = await readFile(path, where);
      // a starter is never made again by itself over a deletion
      const gone = !f && code != null && (await listVersions(path, where)).length;
      if (closed) return;
      if (gone) set({ status: 'gone', message: `${path} was here before and has been deleted.` });
      else if (f) { hash = f.hash; set({ status: 'ready', exists: true, text: f.text, rev: state.rev + 1 }); } else set({ status: 'ready', text: code ?? '', rev: state.rev + 1 });
      // also a file that is not there: a program or the terminal may make it
      watcher = watchFile(path, hash, (now) => queue(async () => {
        if (closed || (now?.hash ?? null) === hash) return;
        if (state.dirty) { conflict(now); return; }
        if (now) take(now, state.exists ? `${path} was changed outside the app; this is its text now.` : '');
        else { hash = null; set({ exists: false, status: 'gone', message: `${path} was deleted or moved outside the app.` }); }
      }), where);
    } catch (e) { set({ status: 'error', message: e.message }); }
  });

  const save = (use = false) => queue(async () => {
    clearTimeout(timer);
    since = 0;
    if (state.status === 'conflict') return { ok: false, message: state.message };
    // the lesson's starter, not made yet: used now
    const starter = use && !state.exists && !state.dirty && code != null && state.status === 'ready';
    // nothing typed, or nothing to make a file of
    if (!starter && (!state.dirty || (!state.exists && state.text === ''))) return { ok: true };
    const text = state.text, at = edits, fresh = !state.exists;
    try {
      if (starter) {
        const made = await makeFile(path, text, where);
        if (made.file) take(made.file);
        else set({ status: 'gone', text: '', rev: state.rev + 1, message: `${path} was here before and has been deleted.` });
        return { ok: true };
      }
      const r = await saveFile(path, text, { base: hash, ...where });
      if (!r.saved) { conflict(r.disk); return { ok: false, message: state.message }; }
      // a new file has a history from the start, so that a deletion is known later
      if (fresh) await keepCopy(path, where).catch(() => {});
      hash = r.hash;
      watcher?.saved(hash);
      doc.told = false;
      set({ status: 'ready', exists: true, dirty: edits !== at, message: state.status === 'error' ? '' : state.message });
      return { ok: true };
    } catch (e) {
      set({ status: 'error', message: `${path} is not saved yet: ${e.message}` });
      return { ok: false, message: state.message };
    }
  });

  const later = () => {
    clearTimeout(timer);
    since ||= Date.now();
    timer = setTimeout(() => save(), Math.max(0, Math.min(SAVE_MS, since + SAVE_MAX_MS - Date.now())));
  };

  const doc = {
    path, folder, ready, told: false,
    get state() { return { ...state }; },
    on(f) { listeners.add(f); f({ ...state }); return () => listeners.delete(f); },
    edit(text) {
      if (text === state.text || state.status === 'loading') return;
      edits++;
      // typing into a file that was deleted makes it again
      if (state.status === 'gone') hash = null;
      set({ text, dirty: true, ...(state.status === 'gone' ? { status: 'ready', message: '' } : {}), ...(state.status === 'ready' ? { message: '' } : {}) });
      if (state.status !== 'conflict') later();
    },
    // the disk, now: what a program, the terminal or another window wrote is taken (with unsaved text here, they choose)
    look: () => ready.then(() => watcher?.look()).then(() => chain),
    // the editor's text on disk, now
    flush: () => ready.then(() => save()),
    use: () => ready.then(() => save(true)),
    // the window is closing: no waiting for the queue, the request outlives the page
    leave() {
      if (closed || !state.dirty || state.status === 'conflict' || (!state.exists && state.text === '')) return;
      saveFile(path, state.text, { base: hash, keepalive: true, ...where }).catch(() => {});
    },
    keepMine: () => queue(async () => {
      const r = await replaceFile(path, state.text, { base: state.theirs?.hash ?? null, ...where });
      if (!r.saved) { conflict(r.disk); return; }
      hash = r.hash;
      watcher?.saved(hash);
      set({ status: 'ready', exists: true, dirty: false, theirs: null, message: '' });
    }),
    takeTheirs: () => queue(async () => {
      await stashText(path, state.text, where);
      if (state.theirs) take(state.theirs);
      else { hash = null; set({ status: 'ready', exists: false, dirty: false, text: '', rev: state.rev + 1, message: '' }); }
    }),
    restore: () => queue(async () => {
      const [v] = await listVersions(path, where);
      if (v) take(await restoreVersion(path, v.id, where), `${path} is back as the app last had it.`);
    }),
    // a deleted file, made again: with the text the page shows, or with the lesson's
    startAgain: (text) => queue(async () => {
      const made = await makeFile(path, typeof text === 'string' ? text : code ?? '', { again: true, ...where });
      take(made.file);
    }),
    async close() {
      await doc.flush();
      closed = true;
      clearTimeout(timer);
      watcher?.();
      docs.delete(doc);
    },
  };
  docs.add(doc);
  return doc;
}

// Nothing typed stays behind when the window is left.
if (typeof window !== 'undefined') {
  window.addEventListener('blur', () => { flushAll(); });
  window.addEventListener('pagehide', () => { for (const doc of docs) doc.leave(); });
}
