// The Pyodide engine behind app/py.js: Python in a worker of the page (app/py-worker.js, app/py-door.js).
//
// What it cannot do, said plainly in engine().cannot:
//   wait       input() cannot wait for typing: it gets only the answers given beforehand (req.typed), then EOFError
//              with error.needsInput.
//   pause      the worker cannot be held, so at 5,000 printed lines the program is ended (end: how 'stopped', why
//              'flood'), not paused.
//   long       a run is ended after 8 seconds (why 'time'), so it is never asked about.
//   interrupt  Stop ends Python: at >>> the names made so far are gone (event 'reset').
//   files      his files are copied in for the run; what a program writes is not kept in them.
import { runPython } from './runner.js';

export const RUN_MS = 8000;
const LOAD_MS = 60000;
const BATCH_MS = 16;
export const CANNOT = ['wait', 'pause', 'long', 'interrupt', 'files'];
// Recursion: as app/runner.js, a lower limit when Python's calls overflow the browser's own stack.
const DEPTHS = [1000, 200, 60];
const OVERFLOW = /Maximum call stack|too much recursion/i;

let status = { kind: 'pyodide', state: 'idle', version: null, message: '', cannot: CANNOT };
const listeners = new Set();
const setStatus = (s) => { status = { ...status, ...s }; for (const f of listeners) f(status); };
export const engine = () => status;
export function onEngine(f) { listeners.add(f); return () => listeners.delete(f); }

let warm = null; // a loaded worker waiting for the next run
let seq = 0;

function spawn() {
  const worker = new Worker(new URL('py-worker.js', import.meta.url));
  if (status.state !== 'ready') setStatus({ state: 'loading', message: 'Loading Python…' });
  const holder = { worker, handle: null };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'ready') setStatus({ state: 'ready', version: m.version, message: `Python ${m.version} ready (Pyodide, in your browser)` });
    else if (m.type === 'load-error') setStatus({ state: 'error', message: `Python failed to load: ${m.message}` });
    else if (m.type === 'door') holder.handle?.(m);
  };
  worker.onerror = (e) => {
    setStatus({ state: 'error', message: `Worker error: ${e.message}` });
    holder.handle?.({ kind: 'failed', message: `Worker error: ${e.message}` });
  };
  return holder;
}
const take = () => { const h = warm || spawn(); warm = null; return h; };
export function warmUp() { warm ||= spawn(); }

// Events reach the page in batches, once a frame at most (a timer: a hidden window has no frames).
function outbox(onEvent) {
  let queue = [];
  let timer = null;
  const deliver = () => {
    timer = null;
    const batch = queue;
    queue = [];
    for (const ev of batch) { try { onEvent(ev); } catch (e) { console.error(e); } }
  };
  return {
    push(ev) { queue.push(ev); timer ||= setTimeout(deliver, BATCH_MS); },
    drop() { queue = []; clearTimeout(timer); timer = null; },
  };
}

let active = null; // the run in hand

export function startRun(req, onEvent) {
  active?.end('stopped', { why: 'replaced' });
  const box = outbox(onEvent);
  const ran = new Set();
  let lines = 0;
  let partial = false;
  let done = false;
  let holder = null;
  let timer = null;
  let started = null;
  let depthAt = 0;
  const id = ++seq;
  const file = req.file || 'main.py';

  const secondsNow = () => (started ? (performance.now() - started) / 1000 : 0);
  const push = (ev) => box.push(ev);

  function end(how, extra = {}, keep = false) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (active === run) active = null;
    if (holder) {
      holder.handle = null;
      if (keep && !warm) warm = holder;
      else holder.worker.terminate();
    }
    // the next run does not wait for Python to load again
    if (!keep) warm ||= spawn();
    push({ type: 'end', how, why: null, exit: false, error: null, ran: [...ran].sort((a, b) => a - b), lines: lines + (partial ? 1 : 0), seconds: secondsNow(), ...extra });
  }

  const stoppedError = (why) => ({
    type: why === 'time' ? 'Timeout' : why === 'flood' ? 'Flood' : 'Stopped',
    message: why === 'time' ? `It was still running after ${RUN_MS / 1000} seconds, so it was stopped.`
      : why === 'flood' ? 'It printed 5,000 lines and was still going, so it was stopped.'
        : why === 'replaced' ? 'It was ended to start a new run.' : 'You stopped it.',
  });

  function handle(m) {
    if (done) return;
    if (m.kind === 'begin') {
      clearTimeout(timer);
      timer = setTimeout(() => end('stopped', { why: 'time', error: stoppedError('time') }), RUN_MS);
      started = performance.now();
      push({ type: 'start' });
    } else if (m.kind === 'ev') {
      const ev = m.ev;
      if (ev.type === 'line') ran.add(ev.n);
      else if (ev.type === 'out') {
        for (const c of ev.text) if (c === '\n') lines++;
        partial = !ev.text.endsWith('\n');
      }
      push(ev);
    } else if (m.kind === 'flood') {
      end('stopped', { why: 'flood', error: stoppedError('flood') });
    } else if (m.kind === 'end') {
      const r = m.result;
      if (r.ran) for (const n of r.ran) ran.add(n);
      lines = r.lines;
      partial = false;
      end(r.how, { exit: r.exit, error: r.error, ...(r.chart != null ? { chart: r.chart } : {}), ...(r.how === 'stopped' ? { why: 'flood', error: stoppedError('flood') } : {}) }, true);
    } else if (m.kind === 'failed') {
      if (OVERFLOW.test(m.message)) {
        holder.worker.terminate();
        holder = null;
        clearTimeout(timer);
        // nothing printed yet: the same program again, with a lower limit (its lines are simply told again)
        if (!lines && !partial && depthAt < DEPTHS.length - 1) { depthAt++; ran.clear(); go(); return; }
        const message = 'maximum recursion depth exceeded';
        end('error', { error: { type: 'RecursionError', message, line: null, traceback: `RecursionError: ${message}\n` } });
      } else end('broken', { message: m.unavailable ? m.message : `Python could not run this: ${m.message}`, error: { type: 'HarnessError', message: m.message } });
    }
  }

  function go() {
    holder = take();
    holder.handle = handle;
    timer = setTimeout(() => end('broken', { error: { type: 'RuntimeUnavailable', message: 'Python did not load.' }, message: 'Python did not load. Check the connection and press Run again.' }), LOAD_MS);
    const { code, given, starter, trace = true, typed } = req;
    holder.worker.postMessage({ door: 'run', id, req: { code, file, given, starter, trace, typed, depth: DEPTHS[depthAt] } });
  }

  const run = {
    end,
    stop: () => end('stopped', { why: 'user', error: stoppedError('user') }),
    send() {}, // cannot wait for input
    more() {}, // cannot pause
  };
  active = run;
  go();
  return run;
}

// Today's shape: { tests, error, stdout }. The 8 second end is runner.js's own.
export async function check({ file, code, prelude = '', tests = [], given, starter, typed }) {
  return runPython({ prelude, code, tests, file, given, run: starter, typed });
}

export function openPrompt(onEvent) {
  const box = outbox(onEvent);
  let holder = null;
  let ready = false;
  let busy = false;
  let closed = false;
  let timer = null;
  let prompt = '>>> ';
  let started = null;
  const waiting = [];
  const id = ++seq;

  const wait = () => { box.push({ type: 'wait', prompt }); };
  function fresh(why) {
    holder?.worker.terminate();
    holder = null;
    ready = busy = false;
    prompt = '>>> ';
    waiting.length = 0;
    clearTimeout(timer);
    if (why) box.push({ type: 'reset', why });
    open();
  }
  function next() {
    if (!ready || busy || !waiting.length || closed) return;
    busy = true;
    holder.worker.postMessage({ door: 'prompt-line', id, line: waiting.shift() });
  }
  function handle(m) {
    if (closed) return;
    if (m.kind === 'ready') { clearTimeout(timer); ready = true; wait(); next(); }
    else if (m.kind === 'begin') { started = performance.now(); timer = setTimeout(() => fresh('time'), RUN_MS); }
    else if (m.kind === 'ev') box.push(m.ev);
    else if (m.kind === 'flood') fresh('flood');
    else if (m.kind === 'pushed') {
      clearTimeout(timer);
      busy = false;
      if (m.state === 'exit') { close(); box.push({ type: 'end', how: 'done', why: null, error: null, ran: [], lines: 0, seconds: (performance.now() - started) / 1000 }); return; }
      prompt = m.state === 'more' ? '... ' : '>>> ';
      wait();
      next();
    } else if (m.kind === 'failed') {
      clearTimeout(timer);
      box.push({ type: 'end', how: 'broken', why: null, error: { type: 'HarnessError', message: m.message }, message: m.unavailable ? m.message : `Python could not run this: ${m.message}`, ran: [], lines: 0, seconds: 0 });
      close();
    }
  }
  function open() {
    holder = take();
    holder.handle = handle;
    timer = setTimeout(() => handle({ kind: 'failed', unavailable: true, message: 'Python did not load. Check the connection and try again.' }), LOAD_MS);
    holder.worker.postMessage({ door: 'prompt-open', id });
  }
  function close() {
    closed = true;
    clearTimeout(timer);
    holder?.worker.terminate();
    holder = null;
  }
  box.push({ type: 'start' });
  open();
  return {
    send(line) {
      if (closed) return;
      waiting.push(...String(line).replace(/\r\n?/g, '\n').split('\n'));
      next();
    },
    stop() {
      if (closed) return;
      if (busy) { fresh('user'); return; }
      // half a statement typed (the `... ` prompt): Stop drops it, as at Python's own prompt, and the names stay
      if (ready && prompt === '... ') {
        busy = true;
        box.push({ type: 'out', text: '\nKeyboardInterrupt\n', stream: 'e', line: null });
        holder.worker.postMessage({ door: 'prompt-cancel', id });
      }
    },
    close,
  };
}
