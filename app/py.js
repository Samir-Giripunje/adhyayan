// One door to Python. Two engines stand behind it: `pyodide` (Python in the page, app/py-pyodide.js) and `real`
// (CPython 3.13 on this computer, through the bridge: app/py-real.js). The page knows only what is here.
//
//   engine()                 { kind:'pyodide'|'real', state:'idle'|'loading'|'ready'|'error', version, message, cannot:[…] }
//   onEngine(f)              -> off()
//   warmUp()                 load Python before the first Run
//   startRun(req, onEvent)   -> { stop(), send(text), more() }; a second startRun ends the first (why 'replaced')
//     req: { file, code, where:'mine'|'practice', given:[{name, code}], starter, trace, typed:['Ravi'] }
//   check(req)               -> { tests, error, stdout }   req: { file, code, prelude, tests, given, starter, typed }
//   openPrompt(onEvent)      -> { send(line), stop(), close() }   the >>> prompt
//
// Events (in order; one call of onEvent each, delivered at most once a frame):
//   { type:'start' }
//   { type:'line', n, round }          Python begins line n of the file; round: how often this line has begun
//   { type:'out', text, stream:'o'|'e', line, from? }   line: which of HIS lines printed (null: unknown)
//   { type:'names', at, values:{ mon:{type, repr} } }
//   { type:'wait', prompt }            input() waits for send(); at >>>, the prompt waits for the next line
//   { type:'pause', lines }            real only: more() or stop()
//   { type:'long', seconds }           real only
//   { type:'reset', why }              >>> only: Python started again, the names are gone ('user'|'time'|'flood')
//   { type:'end', how:'done'|'error'|'stopped'|'broken', why:null|'user'|'time'|'flood'|'replaced', exit,
//     error:{type, message, line, col, endCol, from, round, unread, needsInput, traceback}, ran:[1,2], lines, seconds,
//     message? (broken) }
// col and endCol count from 0. `ran` is null when trace was false.
import * as pyodide from './py-pyodide.js';

let impl = pyodide;
const listeners = new Set();
let off = impl.onEngine((s) => tell(s));
const tell = (s) => { for (const f of listeners) f(s); };

// ── where the real engine plugs in ─────────────────────────────────────────────────────────────────────────────────
// app/py-real.js exports the same names as app/py-pyodide.js: engine, onEngine, startRun, check, openPrompt (warmUp if
// it has one), with these shapes. Whoever knows it is there and allowed calls useEngine(real); useEngine(null) goes
// back. A run in hand is not moved: it ends with its own engine.
export function useEngine(real) {
  impl = real || pyodide;
  off();
  off = impl.onEngine((s) => tell(s));
  tell(impl.engine());
}

export const engine = () => impl.engine();
export function onEngine(f) { listeners.add(f); return () => listeners.delete(f); }
export const warmUp = () => impl.warmUp?.();

// The real engine answers `refused` when the learner said no to the app's question (bridge/consent.mjs). What was asked
// for is then done by Python in the page, and the page says once, calmly, what that changes.
export const CLOSED = 'Python on this computer stays closed until you open Adhyayan again, as you chose. Run now uses the Python inside this page: input() cannot wait for your typing, a long program is ended after 8 seconds, and what a program writes to a file is not kept. Your files are as they were.';
let told = false;
function inThePage() {
  useEngine(null);
  if (told || typeof document === 'undefined') return;
  told = true;
  const note = Object.assign(document.createElement('div'), { className: 'py-closed' });
  note.setAttribute('role', 'status');
  note.dataset.testid = 'py-closed';
  const ok = Object.assign(document.createElement('button'), { type: 'button', textContent: 'OK', onclick: () => note.remove() });
  note.append(Object.assign(document.createElement('span'), { textContent: CLOSED }), ok);
  document.body.append(note);
}

// A handle whose work can be handed to the other engine while the page holds it.
function handed(start, methods) {
  let h = null;
  let dead = false;
  const hand = (when) => {
    inThePage();
    // refused at the start: the same work, in the page. Refused later (a line for a running program): that one has ended.
    if (when === 'start' && !dead) h = start(pyodide);
  };
  h = start(impl, hand);
  return Object.fromEntries(methods.map((m) => [m, (...a) => { if (m === 'stop' || m === 'close') dead = true; return h[m]?.(...a); }]));
}

export const startRun = (req, onEvent) => handed((python, refused) => python.startRun(req, onEvent, refused), ['stop', 'send', 'more']);
export const openPrompt = (onEvent) => handed((python, refused) => python.openPrompt(onEvent, refused), ['send', 'stop', 'more', 'close']);
export const check = (req) => impl.check(req, () => { inThePage(); return pyodide.check(req); });
