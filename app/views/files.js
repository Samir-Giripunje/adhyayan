// The learner's files beside a terminal: tabs, an editor, what became of a file, a new file or folder, and Run.
// Behaviour in the plainest look (#/dev/terminal); the lesson page draws its own with the same calls:
//   openDoc({ folder, path, code })          app/filedoc.js: the text, saved as it is typed, and what changed outside
//   listTree(folder), newFolder, …           app/files.js
//   lessonPath(f.path, screenFolders(screen))  app/core/files.js: a screen's `files` as { folder, name }
// Nothing here deletes a file.
import { html, useState, useEffect, useRef } from '../lib.js';
import * as py from '../py.js';
import { listTree, newFolder } from '../files.js';
import { openDoc, flushAll } from '../filedoc.js';
import { fileKey, validPath, lessonPath } from '../core/files.js';
import { PY_MODE } from '../core/pymode.js';
import { Editor } from './cell.js';
import { Button } from './kit.js';

const TABS = 14;
const LOOK_MS = 3000;
const id = (folder, name) => fileKey(`${folder}/${name}`);

// The files of a screen as tabs: { key, folder, name, code, open }. One that cannot be read is left out.
export function screenTabs(files, folders = []) {
  return (files || []).flatMap((f) => {
    try { const at = lessonPath(f.path, folders); return [{ key: id(at.folder, at.name), ...at, code: f.code ?? null, open: !!f.open }]; } catch { return []; }
  });
}

export function FilesPane({ course, folder = 'reports', lesson = [] }) {
  const [tree, setTree] = useState({ entries: [], more: false, path: '' });
  const [active, setActive] = useState(null);       // a tab's key
  const [made, setMade] = useState([]);             // tabs made here
  const [state, setState] = useState(null);         // the open doc's
  const [fresh, setFresh] = useState('');
  const [said, setSaid] = useState('');
  const [ran, setRan] = useState(null);             // { out, note, running }
  const docs = useRef(new Map());
  const api = useRef(null);
  const run = useRef(null);

  const look = () => listTree(folder).then(setTree).catch((e) => setSaid(e.message));
  useEffect(() => {
    look();
    const timer = setInterval(look, LOOK_MS);
    window.addEventListener('focus', look);
    return () => { clearInterval(timer); window.removeEventListener('focus', look); };
  }, [folder]);
  useEffect(() => () => { run.current?.stop(); for (const d of docs.current.values()) d.close(); docs.current.clear(); }, []);

  const inTree = tree.entries.filter((e) => e.kind === 'file' && e.text).map((e) => ({ key: id(folder, e.path), folder, name: e.path, code: null }));
  const tabs = [...lesson, ...made, ...inTree].filter((t, i, all) => all.findIndex((o) => o.key === t.key) === i).slice(0, TABS);
  const tab = tabs.find((t) => t.key === active) || lesson.find((t) => t.open) || tabs[0] || null;

  // A screen's files are opened with it, so that the first use of the terminal or Run makes all their starters. One
  // from an earlier screen that was never used is closed, and so never made.
  useEffect(() => {
    for (const [key, d] of docs.current) if (!d.state.exists && !d.state.dirty && !lesson.some((t) => t.key === key)) { d.close(); docs.current.delete(key); }
    for (const t of lesson) if (t.code != null && !docs.current.has(t.key)) docs.current.set(t.key, openDoc({ folder: t.folder, path: t.name, code: t.code }));
    Promise.all(lesson.map((t) => docs.current.get(t.key)?.ready)).then(look);
  }, [lesson.map((t) => t.key).join()]);

  useEffect(() => {
    if (!tab) { setState(null); return undefined; }
    let doc = docs.current.get(tab.key);
    if (!doc) { doc = openDoc({ folder: tab.folder, path: tab.name, code: tab.code }); docs.current.set(tab.key, doc); }
    // the state says whose it is: for one drawing after a change of tab it is still the other file's
    const off = doc.on((s) => setState({ ...s, key: tab.key }));
    return () => { off(); doc.flush(); };
  }, [tab?.key]);
  const doc = tab && docs.current.get(tab.key);
  const own = state && state.key === tab?.key ? state : null;

  const add = async (dir) => {
    const name = fresh.trim();
    setSaid('');
    if (!validPath(name, { dir })) { setSaid(dir ? 'A folder name is letters, digits, spaces, _ - and dots, like tests.' : 'A file name needs a known ending, like serve.py or tests/test_x.py.'); return; }
    try {
      if (dir) await newFolder(name, { folder });
      else {
        const key = id(folder, name);
        if (!docs.current.has(key)) docs.current.set(key, openDoc({ folder, path: name, code: '' }));
        setMade((m) => [...m, { key, folder, name, code: '' }]);
        setActive(key);
        await docs.current.get(key).ready;
      }
      setFresh('');
      await look();
    } catch (e) { setSaid(e.message); }
  };

  const go = async () => {
    run.current?.stop();
    await flushAll({ use: true });
    if (!(await doc.use()).ok) return;
    const out = { out: '', note: '', running: true };
    setRan({ ...out });
    run.current = py.startRun({ file: tab.name, folder: tab.folder, code: doc.state.text, where: 'mine', given: [], trace: false }, (e) => {
      if (e.type === 'start') out.note = e.note || (e.python === '.venv' ? `Run used the .venv in ${tab.folder}.` : '');
      if (e.type === 'out') out.out = `${out.out}${e.text}`.slice(-20000);
      if (e.type === 'wait') out.note = 'It is waiting for you to type. Run it in the terminal to answer.';
      if (e.type === 'end') { out.running = false; if (e.error?.traceback) out.out += e.error.traceback; else if (e.message) out.note = e.message; look(); }
      setRan({ ...out });
    });
  };

  const label = (t) => (t.folder === folder ? t.name : `${t.folder}/${t.name}`);
  const others = tree.entries.filter((e) => !(e.kind === 'file' && e.text));
  const python = tab?.name.endsWith('.py');
  const ready = own && doc && own.status !== 'loading';
  return html`<div class="files-pane" data-testid="files-pane" onKeyDown=${(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); flushAll(); } }}>
    <p class="term-where" data-testid="files-where">${tree.path}</p>
    <div class="term-tabs" role="tablist">
      ${tabs.map((t) => html`<span class=${`term-tab ${t.key === tab?.key ? 'is-on' : ''}`} key=${t.key}><button type="button" role="tab" aria-selected=${t.key === tab?.key} data-testid=${`file-tab-${label(t)}`} onClick=${() => setActive(t.key)}>${label(t)}</button></span>`)}
      ${!tabs.length && html`<span class="term-where">No files here yet.</span>`}
    </div>
    ${(others.length > 0 || tree.more) && html`<p class="term-where" data-testid="files-others">Also here: ${others.slice(0, 30).map((e) => `${e.path}${e.kind === 'folder' ? '/' : ''}`).join('  ')}${tree.more || others.length > 30 ? '  … and more' : ''}</p>`}
    ${own?.message && html`<div class="term-note" role="status" data-testid="file-message">
      <span>${own.message}</span>
      ${own.status === 'conflict' && html`<${Button} size="sm" data-testid="file-mine" onClick=${() => doc.keepMine()}>Keep what I typed<//><${Button} size="sm" variant="ghost" data-testid="file-theirs" onClick=${() => doc.takeTheirs()}>Take the other<//>`}
      ${own.status === 'gone' && html`<${Button} size="sm" data-testid="file-restore" onClick=${() => doc.restore()}>Bring it back<//><${Button} size="sm" variant="ghost" onClick=${() => doc.startAgain()}>Start it again<//>`}
    </div>`}
    ${ready && html`<div class="files-editor" data-testid="file-editor"><${Editor} key=${`${tab.key}:${own.rev}`} value=${own.text} label=${label(tab)} mode=${python ? PY_MODE : null} api=${api} onInput=${(text) => doc.edit(text)} /></div>
      <p class="term-where" data-testid="file-state">${!own.exists && !own.dirty ? (own.text ? 'Not on disk yet: it is made when you type, run it or use the terminal.' : 'Not made yet: it is made when you type.') : own.dirty ? 'Saving…' : 'Saved.'}</p>`}
    <p class="term-row">
      ${python && py.engine().kind === 'real' && html`<${Button} data-testid="file-run" onClick=${go}>Run ${tab.name}<//>`}
      ${ran?.running && html`<${Button} variant="ghost" data-testid="file-stop" onClick=${() => run.current?.stop()}>Stop<//>`}
      <label>New <input data-testid="file-new-name" value=${fresh} placeholder="serve.py" onInput=${(e) => setFresh(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') add(false); }} /></label>
      <${Button} size="sm" data-testid="file-new" onClick=${() => add(false)}>New file<//>
      <${Button} size="sm" variant="ghost" data-testid="file-new-folder" onClick=${() => add(true)}>New folder<//>
    </p>
    ${said && html`<p data-testid="files-said">${said}</p>`}
    ${ran && html`<pre class="files-out" data-testid="file-out">${ran.note ? `${ran.note}\n` : ''}${ran.out}</pre>`}
  </div>`;
}
