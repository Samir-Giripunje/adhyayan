const TIMEOUT_MS = 8000;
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
    else if (m.type === 'result') {
      const p = pending.get(m.id);
      if (p) { clearTimeout(p.timer); pending.delete(m.id); p.resolve(m.result); }
    }
  };
  worker.onerror = (e) => setStatus({ state: 'error', message: `Worker error: ${e.message}` });
}

export function warmPython() { if (!worker) spawn(); }

// file: the name the code runs under, as a traceback shows it (practice items: their own file, else "<your code>"; lesson
// cells: their own file, else "main.py").
export function runPython({ prelude, code, tests, file }) {
  if (!worker) spawn();
  const id = ++seq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      worker.terminate();
      worker = null;
      resolve({ error: { type: 'Timeout', message: `Stopped after ${TIMEOUT_MS / 1000}s. Infinite loop? The runtime restarts on your next run.` }, tests: [], stdout: '' });
      setStatus({ state: 'idle', message: 'Runtime restarted after a timeout.' });
    }, TIMEOUT_MS + (status.state === 'ready' ? 0 : 60000));
    pending.set(id, { resolve, timer });
    worker.postMessage({ id, prelude, code, tests, file });
  });
}
