// #/dev/run (developer mode only): the two engines behind app/py.js, side by side in one plain page. A file, Run, Stop,
// >>>, every event as it comes and the sentence app/core/result.js says about it. Not a learner's page: no look.
import { html, useState, useEffect, useRef } from '../lib.js';
import { getContent } from '../store.js';
import * as py from '../py.js';
import { openCourse, pyReady } from '../py-open.js';
import { hasPrograms } from '../core/py-course.js';
import { sentence } from '../core/result.js';
import { filesWhere, makeFile, readFile, saveFile, watchFile } from '../files.js';
import { Button } from './kit.js';
import { CodeBox } from './code.js';

export const TRIALS = {
  'three prints': 'print("Shipping")\nprint("Boxes:")\nprint(45)\n',
  'error on line 2': 'print("one")\nprint(10 / 0)\nprint("three")\n',
  'cannot be read': 'print("one")\nboxes = (parts // 12\nprint("three")\n',
  'endless loop': 'n = 0\nwhile True:\n    n = n + 1\n',
  '6,000 prints': 'for i in range(6000):\n    print(i)\n',
  'input()': 'name = input("Your name? ")\nprint("Hello", name)\n',
  'recursion': 'def down(n):\n    return down(n + 1)\n\nprint("start")\ndown(0)\n',
};

// one event as one short line
export function eventLine(e) {
  const { type, ...rest } = e;
  const cut = (k, v) => (typeof v === 'string' && v.length > 60 ? `${v.slice(0, 60)}…(${v.length})` : v);
  return `${type} ${Object.keys(rest).length ? JSON.stringify(rest, cut) : ''}`;
}

const LOG_MAX = 300;
// what was printed and how an error looked are the lessons' own boxes (app/views/code.js)
const Box = ({ id, kind, code }) => html`<div style="max-height: 280px; overflow: auto"><${CodeBox} code=${code} kind=${{ kind }} preProps=${{ 'data-testid': id }} /></div>`;

export function DevRunPage() {
  const shelf = getContent().courses;
  const courses = shelf.ids.filter((id) => hasPrograms(shelf, id));
  const [want, setWant] = useState('');          // '' = the browser's Python, else the course to ask for
  const [engine, setEngine] = useState(py.engine());
  const [name, setName] = useState('report.py');
  const [mine, setMine] = useState(false);
  const [code, setCode] = useState(TRIALS['three prints']);
  const [note, setNote] = useState('');          // about his file
  const [typed, setTyped] = useState('');
  const [view, setView] = useState({ out: '', log: [], said: '', running: false, wait: null, paused: false, error: '' });
  const [prompt, setPrompt] = useState(null);    // { text, open }
  const [line, setLine] = useState('');
  const run = useRef(null);
  const repl = useRef(null);
  const echo = useRef(null);
  const disk = useRef({ hash: null, stop: null });

  useEffect(() => py.onEngine(setEngine), []);
  useEffect(() => () => { run.current?.stop(); repl.current?.close(); openCourse(shelf, null); }, []);

  const choose = async (id) => {
    run.current?.stop();
    repl.current?.close();
    repl.current = null;
    setPrompt(null);
    setWant(id);
    openCourse(shelf, id || null);
    await pyReady();
    setEngine(py.engine());
  };

  // his own file: made once, read from disk, and looked at again while it is open
  useEffect(() => {
    if (!mine) { setNote(''); return undefined; }
    let gone = false;
    (async () => {
      try {
        const made = await makeFile(name, code, { again: true });
        const f = made.file || await readFile(name);
        if (gone || !f) return;
        const where = await filesWhere();
        disk.current.hash = f.hash;
        setCode(f.text);
        setNote(where.path ? `${name} in ${where.path}` : where.note);
        disk.current.stop = watchFile(name, f.hash, (now) => {
          disk.current.hash = now?.hash ?? null;
          if (now) setCode(now.text);
          setNote(now ? `${name} was changed outside the app; this is its text now.` : `${name} is no longer there.`);
        });
      } catch (e) { setNote(e.message); }
    })();
    return () => { gone = true; disk.current.stop?.(); disk.current.stop = null; };
  }, [mine, name]);

  async function go() {
    await pyReady();
    if (mine) {
      // the page saves before it runs; a change from outside is never written over
      try {
        const r = await saveFile(name, code, { base: disk.current.hash });
        if (!r.saved) {
          disk.current.hash = r.disk?.hash ?? null;
          disk.current.stop?.saved(disk.current.hash);
          if (r.disk) setCode(r.disk.text);
          setNote(r.disk ? `${name} was changed outside the app, so nothing was run. This is its text now.` : `${name} is no longer there.`);
          return;
        }
        disk.current.hash = r.hash;
        disk.current.stop?.saved(r.hash);
      } catch (e) { setNote(e.message); return; }
    }
    const state = { out: '', log: [], said: '', running: true, wait: null, paused: false, dropped: 0, error: '' };
    const show = () => setView({ ...state, log: state.log.slice() });
    show();
    run.current = py.startRun({ file: name, code, where: mine ? 'mine' : 'practice', given: [], trace: true, typed: typed ? typed.split('\n') : [] }, (e) => {
      state.log.push(eventLine(e));
      if (state.log.length > LOG_MAX) { state.log.shift(); state.dropped++; }
      if (e.type === 'out') { state.out = `${state.out}${e.text}`.slice(-20000); state.paused = false; }
      if (e.type === 'wait') { state.wait = e.prompt; state.said = 'It is waiting for you to type.'; }
      if (e.type === 'long') state.said = `It is still running after ${e.seconds} seconds.`;
      if (e.type === 'pause') { state.paused = true; state.said = sentence(e); }
      if (e.type === 'end') { state.running = false; state.wait = null; state.paused = false; state.said = sentence(e, { code, mine }); state.error = e.error?.traceback || ''; }
      show();
    });
  }

  const send = () => { run.current?.send(line); setLine(''); setView((v) => ({ ...v, wait: null, said: '' })); };

  async function openRepl() {
    await pyReady();
    repl.current?.close();
    let text = '';
    const add = (t, open = true, paused = false) => { text = `${text}${t}`.slice(-20000); setPrompt({ text, open, paused }); };
    add('');
    echo.current = add;
    repl.current = py.openPrompt((e) => {
      if (e.type === 'out') add(e.text);
      else if (e.type === 'wait') add(e.prompt);
      else if (e.type === 'reset') add(`\n[Python started again (${e.why}): the names are gone]\n`);
      else if (e.type === 'pause') add(`\n[${sentence(e)}]\n`, true, true);
      else if (e.type === 'end') add(`\n[closed${e.message ? `: ${e.message}` : ''}]\n`, false);
    });
  }
  const push = (e) => { e.preventDefault(); if (!repl.current) return; echo.current?.(`${line}\n`); repl.current.send(line); setLine(''); };

  return html`<div class="page v2-page" data-testid="devrun">
    <h1>Run Python</h1>
    <p><label>Engine <select data-testid="devrun-engine" value=${want} onChange=${(e) => choose(e.target.value)}>
      <option value="">the browser’s</option>
      ${courses.map((id) => html`<option value=${id}>this computer’s, as course ${id}</option>`)}
    </select></label> <span data-testid="devrun-kind">${engine.kind} · ${engine.state} ${engine.version || ''}</span>
      ${want && engine.kind !== 'real' && html`<span> · not offered here, so the browser’s runs (the course must come from the catalogue, or start with ADHY_TRUST_CONTENT=1)</span>`}
      ${engine.cannot?.length > 0 && html`<span> · cannot: ${engine.cannot.join(', ')}</span>`}</p>
    <p><label>Try <select data-testid="devrun-trial" onChange=${(e) => e.target.value && setCode(TRIALS[e.target.value])}>
      <option value="">…</option>${Object.keys(TRIALS).map((k) => html`<option value=${k}>${k}</option>`)}</select></label>
      <label> File <input data-testid="devrun-file" value=${name} onChange=${(e) => setName(e.target.value)} /></label>
      <label> <input type="checkbox" data-testid="devrun-mine" checked=${mine} onChange=${(e) => setMine(e.target.checked)} /> his own file</label></p>
    ${note && html`<p data-testid="devrun-note">${note}</p>`}
    <textarea data-testid="devrun-code" rows="10" style="width: 100%; font: 13px/1.45 var(--font-mono, ui-monospace, monospace)" spellcheck="false" value=${code} onInput=${(e) => setCode(e.target.value)}></textarea>
    <p><label>Answers for input(), one a line (the browser’s Python only) <input data-testid="devrun-typed" value=${typed} onInput=${(e) => setTyped(e.target.value)} /></label></p>
    <p><${Button} variant="primary" data-testid="devrun-run" onClick=${go}>Run</${Button}>
      <${Button} data-testid="devrun-stop" disabled=${!view.running} onClick=${() => run.current?.stop()}>Stop</${Button}>
      ${view.paused && html`<${Button} data-testid="devrun-more" onClick=${() => { run.current?.more(); setView((v) => ({ ...v, paused: false, said: '' })); }}>Show more</${Button}>`}</p>
    <p data-testid="devrun-said"><strong>${view.said}</strong></p>
    <${Box} id="devrun-out" kind="printed" code=${view.out} />
    ${view.error && html`<${Box} id="devrun-error" kind="error" code=${view.error} />`}
    ${view.wait != null && html`<form onSubmit=${(e) => { e.preventDefault(); send(); }}><label>${view.wait || 'Type'} <input data-testid="devrun-send" value=${line} onInput=${(e) => setLine(e.target.value)} /></label></form>`}
    <div>Events${view.dropped ? ` (the first ${view.dropped} left out)` : ''}</div><${Box} id="devrun-events" kind="file" code=${view.log.join('\n')} />
    <p><${Button} data-testid="devrun-prompt" onClick=${openRepl}>Open >>></${Button}>
      ${prompt?.open && html`<${Button} data-testid="devrun-prompt-stop" onClick=${() => repl.current?.stop()}>Stop it</${Button}>`}
      ${prompt?.paused && html`<${Button} onClick=${() => { repl.current?.more?.(); setPrompt((p) => ({ ...p, paused: false })); }}>Show more</${Button}>`}</p>
    ${prompt && html`<${Box} id="devrun-prompt-out" kind="session" code=${prompt.text} />`}
    ${prompt?.open && html`<form onSubmit=${push}><label>at >>> <input data-testid="devrun-line" value=${line} onInput=${(e) => setLine(e.target.value)} /></label></form>`}
  </div>`;
}
