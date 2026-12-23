const TIMEOUT_MS = 8000;
// Calls inside calls a program may make. Python's own 1000 first, so a lesson's "about a thousand" is true. Calls that
// pass through Python's C code (__repr__, a setter, __init__, map) can overflow the browser's own stack well before
// that, which kills Python: the same program then runs again in a fresh Python with a lower limit, and ends in a
// normal RecursionError. Measured in Chromium: 200 is safe for each of those; 60 is for stranger shapes.
const DEPTHS = [1000, 200, 60];
const OVERFLOW = /Maximum call stack|too much recursion/i;
let worker = null;
let status = { state: 'idle', version: null, message: '' };
const listeners = new Set();
const pending = new Map();
let seq = 0;

function setStatus(s) { status = { ...status, ...s }; for (const f of listeners) f(status); }
export const pyStatus = () => status;
export function onPyStatus(f) { listeners.add(f); return () => listeners.delete(f); }

function spawn() {
  worker = new Worker('app/py-worker.js');
  setStatus({ state: 'loading', message: 'Loading Python (Pyodide 0.27.7, one-time download ≈ 10 MB)…' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'ready') setStatus({ state: 'ready', version: m.version, message: `Python ${m.version} ready (Pyodide, in your browser)` });
    else if (m.type === 'load-error') setStatus({ state: 'error', message: `Python failed to load: ${m.message}` });
    else if (m.type === 'out') { const p = pending.get(m.id); if (p) p.printed += m.text; }
    else if (m.type === 'result') settle(m.id, m.result);
  };
  worker.onerror = (e) => {
    setStatus({ state: 'error', message: `Worker error: ${e.message}` });
    for (const id of [...pending.keys()]) settle(id, { error: { type: 'HarnessError', message: `Worker error: ${e.message}` }, tests: [], stdout: '' });
  };
}

function settle(id, result) {
  const p = pending.get(id);
  if (p) { clearTimeout(p.timer); pending.delete(id); p.resolve(result); }
}

// Ends the run in hand: Python is thrown away, and what had been printed is kept.
function cut(id, type, message) {
  const p = pending.get(id);
  if (!p) return;
  discard();
  settle(id, { error: { type, message }, tests: [], stdout: p.printed });
  setStatus({ state: 'idle', message: 'Python restarts on your next run.' });
}
export function stopPython() {
  for (const id of [...pending.keys()]) cut(id, 'Stopped', 'You stopped it.');
}

// A Python that died (or never loaded) is thrown away: the next run starts a fresh one.
function discard() { worker?.terminate(); worker = null; }

export function warmPython() { if (!worker) spawn(); }

function runOnce(request, depth) {
  if (!worker) spawn();
  const id = ++seq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => cut(id, 'Timeout', `It was still running after ${TIMEOUT_MS / 1000} seconds, so it was stopped. A loop that never ends does this, and so does waiting for a database that is still held open.`), TIMEOUT_MS + (status.state === 'ready' ? 0 : 60000));
    pending.set(id, { resolve, timer, printed: '' });
    // (`peek`: send the first lines while it still runs, so that a run stopped half-way keeps them)
    worker.postMessage({ id, depth, peek: true, ...request });
  });
}

async function runNow(request) {
  for (const depth of DEPTHS) {
    const result = await runOnce(request, depth);
    const type = result.error?.type;
    if (type !== 'HarnessError' && type !== 'RuntimeUnavailable') return result;
    discard();
    setStatus({ state: 'idle', message: 'Python restarts on your next run.' });
    if (type !== 'HarnessError' || !OVERFLOW.test(result.error.message)) return result;
  }
  const message = 'maximum recursion depth exceeded';
  return { error: { type: 'RecursionError', message, line: null, traceback: `RecursionError: ${message}\n` }, tests: [], stdout: '' };
}

// One program at a time: a run that kills Python cannot take a waiting one with it.
let queue = Promise.resolve();

// file: the name the code runs under, as a traceback shows it (practice items: their own file, else "<your code>"; lesson
// cells: their own file, else "main.py"). given: the files that lie beside the program ([{ name, code }], core/cell.js).
// run: the name of the given program that imports the learner's file and is started in its place (core/cell.js).
// Every run starts in an empty folder of its own, holding only the given files, unless `keep` (a lesson's cells, where a
// later cell may read what an earlier one wrote). Database connections are closed after every run. typed: what input()
// reads, one answer each.
export function runPython({ prelude, code, tests, file, given, run, keep, typed }) {
  const next = queue.then(() => runNow({ prelude, code, tests, file, given, run, keep, typed }));
  queue = next.catch(() => {});
  return next;
}
