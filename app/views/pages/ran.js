// His own files, run from the pages the way the lesson page runs them (app/py.js, written down by app/core/run-record.js),
// and the last run of each file kept, so that home and the finished lesson can show what it printed. A kept run is shown
// only while the file still holds the text that ran: what it printed belongs to that text, and nothing is made up.
import { useState, useRef, useEffect } from '../../lib.js';
import { useStore } from '../../store.js';
import * as py from '../../py.js';
import { openCourse, pyReady } from '../../py-open.js';
import { newRecord, take } from '../../core/run-record.js';

const KEY = 'adhy.ran.v1';
const ROWS = 12;       // printed lines kept: the last ones
const NAMES = 8;       // names kept, with a short value each
const VALUE = 40;

const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
// Keeps a run that has ended, as the last run of that file (rec: a record of app/core/run-record.js). The lesson page can
// call this too, so that home and the finished lesson show what its runs printed.
export function keepRun(name, rec) { return keep(name, rec); }
function keep(name, rec) {
  const rows = rec.rows.slice(-ROWS).map((r) => ({ text: r.text.slice(0, 200), err: !!r.err }));
  const names = Object.entries(rec.names).filter(([, v]) => v && v.repr != null && !['function', 'module', 'type'].includes(v.type))
    .slice(0, NAMES).map(([k, v]) => ({ name: k, repr: String(v.repr).slice(0, VALUE), type: v.type }));
  const end = rec.end || {};
  const run = { code: rec.code, rows, printed: rec.printed, names, how: end.how || 'done', error: end.error?.type || null, at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify({ ...kept(), [name]: run })); } catch {}
  return run;
}

// The last run of a file, if the file still holds the text that ran: { rows, printed, names, how, error, at } or null.
export function lastRun(name, text) {
  const r = kept()[name];
  return r && text != null && r.code === text ? r : null;
}

// run(name, text): runs his file; runs[name] is { running, run } (run: as lastRun gives it, once it has ended).
// Home has no place to type: a program that waits for input is ended, and that is said.
export function useFileRuns(courseId) {
  const { content } = useStore();
  const [runs, setRuns] = useState({});
  const live = useRef({});
  const put = (name, x) => setRuns((s) => ({ ...s, [name]: x }));
  useEffect(() => () => { for (const h of Object.values(live.current)) h?.stop(); live.current = {}; }, []);
  async function run(name, text) {
    if (live.current[name] !== undefined) return;
    live.current[name] = null;
    put(name, { running: true, run: null });
    if (content) openCourse(content.courses, courseId);
    await pyReady();
    if (live.current[name] !== null) return;
    const rec = newRecord({ file: name, code: text, mine: true });
    let asked = false;
    const h = py.startRun({ file: name, code: text, where: 'mine', given: [], trace: true }, (e) => {
      take(rec, e);
      if (e.type === 'wait' && !asked) { asked = true; h.stop(); }
      if (e.type !== 'end') return;
      delete live.current[name];
      put(name, { running: false, run: { ...keep(name, rec), asked } });
    });
    live.current[name] = h;
  }
  const stop = (name) => live.current[name]?.stop();
  return { runs, run, stop };
}

// The last whole lines of a text, numbered as in the file: [{ n, text }]. Blank lines at the end do not count.
export function lastLines(text, max) {
  const all = String(text ?? '').replace(/\s+$/, '').split('\n');
  return all.slice(-max).map((t, k) => ({ n: all.length - Math.min(max, all.length) + k + 1, text: t }));
}

// When a run was: "just now", "today at 14:05", "yesterday", "on Thursday", "on 3 March".
export function when(at) {
  const d = new Date(at), now = new Date();
  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  if (now - d < 120e3) return 'just now';
  if (days === 0) return `today at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `on ${d.toLocaleDateString('en-GB', { weekday: 'long' })}`;
  return `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}
