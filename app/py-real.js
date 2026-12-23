// The real engine behind app/py.js: CPython 3.13 on this computer, run by the bridge (bridge/python-run.mjs, /py/*).
// The same names as app/py-pyodide.js, with the same shapes. It takes one thing more: the course, because the bridge
// lets only a course from the app's own catalogue use it. So the page asks first:
//
//     import * as real from './py-real.js';
//     useEngine((await real.connect(courseId)) ? real : null);   // false: the Python in the browser, as before
//
// What this engine can do that the other cannot: input() waits for typing, a flood is paused (more() or stop()), a
// long run is asked about and never ended by itself, Stop leaves >>> as it was, his files are the ones on disk.
// cannot: [] says so. `line` events carry `round` only while every line is counted (the first 2,000).

const BATCH_MS = 16;
export const CANNOT = [];

let bridge = null; // { url, headers }
let course = null;
let status = { kind: 'real', state: 'idle', version: null, message: '', cannot: CANNOT };
const listeners = new Set();
const setStatus = (s) => { status = { ...status, ...s }; for (const f of listeners) f(status); };
export const engine = () => status;
// The learner said no to the app's question (bridge/consent.mjs): this engine is not to be used again this start.
let closed = false;
export const closedByYou = () => closed;
export function onEngine(f) { listeners.add(f); return () => listeners.delete(f); }

// The bridge of this launch and the key for Python: the desktop app gives the key only to its own window.
async function find() {
  if (bridge) return bridge;
  try {
    const r = await fetch('tutor-bridge.json', { cache: 'no-store' });
    const info = r.ok ? await r.json() : null;
    const key = info?.python || (await window.adhyDesktop?.pythonKey?.()) || null;
    if (info?.url && info.token && key) bridge = { url: info.url, headers: { authorization: `Bearer ${info.token}`, 'x-adhy-python': key } };
  } catch { /* no bridge: the website */ }
  return bridge;
}

async function call(path, body, signal) {
  const r = await fetch(`${bridge.url}${path}`, { method: body ? 'POST' : 'GET', headers: { ...bridge.headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    if (j.code === 'closed_by_you') closed = true;
    throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { code: j.code });
  }
  return r;
}

const take = (s) => setStatus({ state: s.state, version: s.version || null, message: s.message || '' });

// May this course use the computer's own Python here? Also begins unpacking it, in the background, the first time.
export async function connect(courseId) {
  course = courseId;
  if (!(await find())) return false;
  try {
    const s = await (await call(`/py/state?course=${encodeURIComponent(courseId)}`)).json();
    if (s.reason === 'closed_by_you') closed = true;
    if (s.kind !== 'real' || s.state === 'error') return false;
    take(s);
    if (s.state !== 'ready') warmUp();
    return true;
  } catch { return false; }
}

export async function warmUp() {
  if (!course || !(await find()) || status.state === 'ready') return;
  try {
    take(await (await call('/py/prepare', { course })).json());
    // until it is unpacked (a few seconds, once), or until something says it cannot be
    for (let i = 0; i < 600 && status.state === 'loading'; i++) {
      await new Promise((r) => setTimeout(r, 500));
      take(await (await call(`/py/state?course=${encodeURIComponent(course)}`)).json());
    }
    // a run's first event can say "ready" before the state has told which version
    if (status.state === 'ready' && !status.version) take(await (await call(`/py/state?course=${encodeURIComponent(course)}`)).json());
  } catch { /* the first run says what is wrong */ }
}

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
  return { push(ev) { queue.push(ev); timer ||= setTimeout(deliver, BATCH_MS); } };
}

const brokenEnd = (message) => ({ type: 'end', how: 'broken', why: null, exit: false, error: { type: 'RuntimeUnavailable', message }, message, ran: [], lines: 0, seconds: 0 });

// One stream of events from the bridge (run or >>>). Commands given before the program has its id wait for it.
function stream(path, body, onEvent, refused) {
  const box = outbox(onEvent);
  const abort = new AbortController();
  let id = null, over = false;
  let tell = Promise.resolve();
  const waiting = [];
  const command = (name, extra = {}) => {
    if (over) return;
    if (!id) { waiting.push([name, extra]); return; }
    tell = tell.then(() => call(`/py/${name}`, { id, ...extra })).catch((e) => { if (e.code === 'closed_by_you') refused?.('send'); });
  };
  const got = (event, data) => {
    if (event === 'id') { id = data.id; for (const [n, x] of waiting.splice(0)) command(n, x); return; }
    for (const ev of data) {
      if (ev.type === 'start') setStatus({ state: 'ready' });
      if (ev.type === 'end') { over = true; if (ev.how === 'broken') setStatus({ message: ev.message || '' }); }
      box.push(ev);
    }
  };
  (async () => {
    try {
      if (!(await find())) throw new Error('This computer’s Python is not reachable.');
      if (status.state !== 'ready') setStatus({ state: 'loading', message: 'Setting up Python. This happens once.' });
      const r = await call(path, body, abort.signal);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let text = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        text += dec.decode(value, { stream: true });
        for (let at = text.indexOf('\n\n'); at >= 0; at = text.indexOf('\n\n')) {
          const m = /^event: (\w+)\ndata: (.*)$/s.exec(text.slice(0, at));
          text = text.slice(at + 2);
          if (m) got(m[1], JSON.parse(m[2]));
        }
      }
      if (!over) { over = true; box.push(brokenEnd('The app lost touch with Python.')); }
    } catch (e) {
      if (over || abort.signal.aborted) return;
      over = true;
      if (e.code === 'closed_by_you' && refused) return refused('start');
      box.push({ type: 'start' });
      box.push(brokenEnd(`${e.message}`.replace(/\.?$/, '.')));
    }
  })();
  return { command, abort: () => abort.abort(), get over() { return over; } };
}

// `refused(when)` is called instead of an answer when the learner has said no (app/py.js hands the work on).
export function startRun(req, onEvent, refused) {
  const { file, code, where, folder, given, starter, trace = true } = req;
  const s = stream('/py/run', { course, file, code, where, folder, given, starter, trace }, onEvent, refused);
  return {
    stop: () => s.command('stop'),
    send: (text) => s.command('send', { text }),
    more: () => s.command('more'),
  };
}

export async function check({ file, code, prelude = '', tests = [], where, folder, given = [], starter = null, typed = [] }, refused) {
  const failed = (message) => ({ tests: [], stdout: '', error: { type: 'RuntimeUnavailable', message } });
  if (!(await find())) return failed('This computer’s Python is not reachable.');
  try {
    return await (await call('/py/check', { course, file, code, prelude, tests, where, folder, given, starter, typed })).json();
  } catch (e) { return e.code === 'closed_by_you' && refused ? refused() : failed(`The check could not be run: ${e.message}`); }
}

export function openPrompt(onEvent, refused) {
  const s = stream('/py/prompt', { course }, onEvent, refused);
  return {
    send(line) { for (const part of String(line).replace(/\r\n?/g, '\n').split('\n')) s.command('send', { text: part }); },
    stop: () => s.command('stop'),
    more: () => s.command('more'),
    close() { s.command('close'); setTimeout(s.abort, 300); },
  };
}
