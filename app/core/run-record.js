// A run, written down once: the program text it ran, what Python did in order, what it printed, how it ended. Everything
// a page says about a run (which line is lit, which step is ticked, which sentence stands over the result) is worked out
// from here, never from the editor, because the editor may hold another text by now.
//
//   const rec = newRecord({ file, code, mine });      startRun(req, (e) => take(rec, e));
//   const play = newPlay(rec);                        play.tick(ms)   … moves on along the tape, never past its head
//
// The tape is one row of numbers: n > 0 is "Python began line n", 0 is "one more printed line is complete". Playing it
// back is walking along it, so lines and prints can never fall out of step with each other.
import { statementLines } from './result.js';

export const TAPE_MAX = 60000;   // after this many the tape is not kept: the page shows the newest state instead
export const ROWS_MAX = 20000;   // printed lines kept; beyond it the middle is let go (the first and the last stay)
const ROWS_HEAD = 1000;

export function newRecord({ file, code, mine = false }) {
  return {
    file, code: String(code ?? ''), mine,
    began: false,        // Python has started on it
    last: 0,             // the line that came on the tape last
    tape: [], cut: false, // cut: the tape is longer than we keep
    rows: [], letGo: 0,  // { text, line, from, err }; letGo: how many were dropped after ROWS_HEAD
    printed: 0,          // complete lines printed
    open: null,          // the last line, while it has no new line yet (print(…, end=''))
    names: {},           // the newest value of each top-level name
    waiting: null, paused: null, long: false,
    end: null,
  };
}

function keepRow(rec, row) {
  rec.rows.push(row);
  rec.printed++;
  if (rec.rows.length > ROWS_MAX) {
    const n = rec.rows.length - ROWS_MAX + 2000;
    rec.rows.splice(ROWS_HEAD, n);
    rec.letGo += n;
  }
}
function put(rec, n) {
  if (n) rec.last = n;
  if (rec.tape.length < TAPE_MAX) rec.tape.push(n);
  else rec.cut = true;
}

// What he typed at input() stays on the page as in a terminal: behind the question, and the next line under it. The
// program did not print it: `own` is how much of the row the program wrote (ownRows below leaves the rest out).
export function answer(rec, text) {
  const row = rec.open || { text: '', line: rec.last || null, from: null, err: false };
  row.own = row.text.length;
  row.text += String(text);
  rec.open = null;
  rec.asked = true;
  keepRow(rec, row);
  put(rec, 0);
}

// What the program itself printed, line by line: what was typed is taken out again, and the lines join as Python wrote
// them. The first `n` rows of the record (all of them when left out).
export function ownRows(rec, n) {
  const out = [];
  let open = null;
  for (const r of rec.rows.slice(0, n)) {
    if (r.err) continue;
    const text = r.own != null ? r.text.slice(0, r.own) : r.text;
    if (r.own != null && !text) continue;
    if (open) open.text += text;
    else out.push(open = { text, line: r.line });
    if (r.own == null) open = null;
  }
  return out;
}

// One event of app/py.js. Cheap on purpose: a tight loop sends thousands of them.
export function take(rec, e) {
  switch (e.type) {
    case 'start': rec.began = true; break;
    case 'line': rec.began = true; put(rec, e.n); break;
    case 'out': {
      rec.waiting = null;
      rec.paused = null;
      let from = 0;
      const { text } = e;
      for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', from)) {
        const row = rec.open || { text: '', line: e.line ?? null, from: e.from ?? null, err: e.stream === 'e' };
        row.text += text.slice(from, at);
        rec.open = null;
        keepRow(rec, row);
        // After the first 2,000 lines Python only says now and then where it is; what it prints says it too.
        if (row.line && row.line !== rec.last && rec.last) put(rec, row.line);
        put(rec, 0);
        from = at + 1;
      }
      if (from < text.length) {
        rec.open ||= { text: '', line: e.line ?? null, from: e.from ?? null, err: e.stream === 'e' };
        rec.open.text += text.slice(from);
      }
      break;
    }
    case 'names': Object.assign(rec.names, e.values); break;
    case 'wait': rec.waiting = { prompt: e.prompt || '' }; break;
    case 'pause': rec.paused = { lines: e.lines }; break;
    case 'long': rec.long = true; break;
    case 'end':
      if (rec.open) { keepRow(rec, rec.open); rec.open = null; put(rec, 0); }
      rec.waiting = rec.paused = null;
      rec.end = e;
      break;
    default:
  }
  return rec;
}

// ── playing it back ────────────────────────────────────────────────────────────────────────────────────────────────
export const STEP_MS = 150;   // a short program: one line in this time …
export const SHOW_MS = 950;   // … and never longer than this in all
const FAST_MS = 280;          // a run that ended while it was being watched: the rest in this time

export function newPlay(rec, { steps = true } = {}) {
  const play = {
    rec, at: 0, now: 0, before: 0, printed: 0, ran: new Set(), seen: new Map(), recent: [],
    rowsAt: [],                // the printed count at the last few times each round began (for the round's number)
    arrived: false, steps, shown: 0, ending: null, owed: 0,
  };
  const walk = (to) => {
    const { tape } = rec;
    for (; play.at < to; play.at++) {
      const n = tape[play.at];
      if (!n) { play.printed++; continue; }
      play.before = play.now;
      play.now = n;
      play.ran.add(n);
      play.seen.set(n, (play.seen.get(n) || 0) + 1);
      play.recent.push(n);
      if (play.recent.length > 96) play.recent.splice(0, 32);
    }
  };
  const arrive = () => {
    walk(rec.tape.length);
    play.printed = rec.printed;
    if (!rec.end) return;
    for (const n of rec.end.ran || []) play.ran.add(n);
    play.arrived = true;
  };
  // `ms`: the time since the last tick. True when something moved.
  play.tick = (ms) => {
    if (play.arrived) return false;
    const was = play.at + play.printed;
    const { length } = rec.tape;
    if (!play.steps || rec.cut) { arrive(); return true; }
    if (rec.began) play.shown += ms;
    const left = length - play.at;
    let rate;
    if (rec.end && !goesRound(rec)) {
      // it is over: a line in STEP_MS, all of it within SHOW_MS (or soon, when he has been watching for a while)
      play.ending ??= play.shown > SHOW_MS / 2 ? play.shown + FAST_MS : SHOW_MS;
      rate = Math.max(1 / STEP_MS, left / Math.max(16, play.ending - play.shown));
    } else {
      // it goes on: the first rounds slowly enough to follow, then faster and faster
      rate = Math.min(3, 0.02 * 2 ** (play.shown / 700));
    }
    play.owed += rate * ms;
    const n = Math.floor(play.owed);
    if (n > 0) { play.owed -= n; walk(Math.min(length, play.at + n)); }
    if (play.at >= length && rec.end) arrive();
    return play.arrived || play.at + play.printed !== was;
  };
  // Skip and Stop: at once to where Python really is.
  play.finish = arrive;
  if (!steps) arrive();
  return play;
}

// Ended by us or by him while it was going round: shown as a program that goes on, until the tape's end.
const goesRound = (rec) => rec.end.how === 'stopped' && rec.end.why !== 'replaced';

// Python may be far ahead of what the page shows. Only when the page has caught up with it does it say that Python
// waits for an answer, or that a long print is held.
export const caughtUp = (play) => play.at >= play.rec.tape.length;

// ── what stands on a line ──────────────────────────────────────────────────────────────────────────────────────────
// Map(line → 'ran' | 'now' | 'stop' | 'from' | 'never'). 'from': the line of the main program that led to the error.
export function fates(play) {
  const out = new Map();
  const { rec } = play;
  const error = play.arrived && rec.end.how === 'error' ? rec.end.error : null;
  if (error?.unread) {
    if (error.line) out.set(error.line, 'stop');
    return out;
  }
  for (const n of play.ran) out.set(n, 'ran');
  if (!play.arrived && play.now) for (const n of around(rec.code, play.now)) out.set(n, 'ran');
  if (!play.arrived && play.now) out.set(play.now, 'now');
  if (error?.line) {
    for (const n of statementLines(rec.code)) if (!play.ran.has(n)) out.set(n, 'never');
    if (error.from && error.from !== error.line) out.set(error.from, 'from');
    out.set(error.line, 'stop');
  }
  return out;
}

// ── going round ────────────────────────────────────────────────────────────────────────────────────────────────────
const indent = (t) => /^[ \t]*/.exec(t)[0].replace(/\t/g, '    ').length;
// The lines a line stands under (its `for`, its `if`, its `def`): Python came through them to get there.
function around(code, n) {
  const lines = code.split('\n');
  const out = [];
  let own = indent(lines[n - 1] || '');
  for (let i = n - 2; i >= 0 && own > 0; i--) {
    if (!lines[i].trim() || indent(lines[i]) >= own) continue;
    own = indent(lines[i]);
    out.push(i + 1);
  }
  return out;
}
// The last line of the block that begins on line n (1-based), blank lines and comments at its end left out.
export function blockEnd(lines, n) {
  const own = indent(lines[n - 1]);
  let end = n;
  for (let i = n; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    if (indent(lines[i]) <= own) break;
    if (!lines[i].trim().startsWith('#')) end = i + 1;
  }
  return end;
}
// Python has left the loop on line n: it is on a line that is neither in the loop nor in a function called from there.
function away({ now, rec }, lines, n) {
  if (now >= n && now <= blockEnd(lines, n)) return false;
  return !around(rec.code, now).some((k) => /^\s*(async\s+)?def\b/.test(lines[k - 1]));
}
// The loop Python is in right now: the innermost `while` or `for` whose first line came again and again just before.
// { from, to, round } (round null when nobody counted), or null.
export function loopAt(play) {
  const times = new Map();
  for (const n of play.recent) times.set(n, (times.get(n) || 0) + 1);
  const lines = play.rec.code.split('\n');
  let best = null;
  for (const [n, k] of times) {
    if (k < 3 || !/^\s*(async\s+)?(while|for)\b/.test(lines[n - 1] || '')) continue;
    if (away(play, lines, n)) continue;
    if (!best || indent(lines[n - 1]) < indent(lines[best - 1])) best = n;
  }
  if (!best) return null;
  return { from: best, to: blockEnd(lines, best), round: roundOf(play, best) };
}
// How often the loop's first line has begun. While every line is counted that is exact. Later only the printing goes on
// being counted: a loop that printed the same number of lines each time round is still countable, any other is not.
function roundOf(play, top) {
  const { tape } = play.rec;
  const seen = play.seen.get(top);
  if (!play.rec.per) {
    const at = [];
    let printed = 0;
    for (let i = 0; i < tape.length && at.length < 12; i++) { if (!tape[i]) printed++; else if (tape[i] === top) at.push(printed); }
    const step = at.length > 3 ? at[2] - at[1] : 0;
    if (at.length < 12) return seen;
    play.rec.per = { top, first: at[0], step: at.every((x, i) => !i || x - at[i - 1] === step) ? step : 0 };
  }
  const { per } = play.rec;
  if (seen < 900 || per.top !== top) return seen;
  return per.step ? Math.max(seen, Math.floor((play.printed - per.first) / per.step)) : null;
}

// ── what is shown of a long print and a long message ───────────────────────────────────────────────────────────────
// Which printed lines are folded away: { from, to } (to not included), or null. After an error the last lines matter; a
// long print is read from its beginning.
export function foldRows(n, { error = false } = {}) {
  if (error) return n > 7 ? { from: 0, to: n - 1 } : null;
  return n > 300 ? { from: 60, to: n - 60 } : null;
}

const FRAME = /^\s{2}File "/;
// Python's message in parts: { parts: [{ lines, folded? }], last }. `last` is the line that names the error, always
// shown. Of a long message the entries that tell him something stay: the first one, the last one in his own file (his
// line), and the last one of all (where it stopped); two or more calls between them fold into one line (folded: how many).
export function traceParts(text, { max = 10 } = {}) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  let k = lines.length - 1;
  while (k > 0 && !/^[A-Za-z_][\w.]*(: |:$|$)/.test(lines[k])) k--;
  if (k === 0 && lines.length > 1 && /^\s|^Traceback/.test(lines[0])) k = lines.length - 1;
  const last = lines.slice(k).join('\n');
  const body = lines.slice(0, k);
  const at = body.flatMap((t, i) => (FRAME.test(t) ? [i] : []));
  if (body.length <= max || at.length < 4) return { parts: body.length ? [{ lines: body }] : [], last };
  const fileOf = (i) => /"([^"]*)"/.exec(body[i])?.[1];
  const his = at.findLastIndex((i) => fileOf(i) === fileOf(at[0]));
  const stay = new Set([0, his, at.length - 1]);
  const entry = (j) => body.slice(at[j], at[j + 1] ?? body.length);
  const parts = [{ lines: body.slice(0, at[0]) }];
  for (let j = 0; j < at.length;) {
    let to = j;
    while (to < at.length && !stay.has(to)) to++;
    if (to - j >= 2) { parts.push({ lines: at.slice(j, to).flatMap((_, n) => entry(j + n)), folded: to - j }); j = to; } else { parts.push({ lines: entry(j) }); j++; }
  }
  // neighbours that both stay are one piece
  return { parts: parts.reduce((out, x) => { const before = out.at(-1); if (before && !before.folded && !x.folded) before.lines = [...before.lines, ...x.lines]; else out.push({ ...x }); return out; }, []), last };
}
// The function Python was in when it stopped: the name in the last entry, or null in the main program.
export function insideOf(text) {
  const all = [...String(text ?? '').matchAll(/^\s{2}File "[^"]*", line \d+, in (.+)$/gm)];
  const name = all.at(-1)?.[1];
  return name && !name.startsWith('<') ? name : null;
}
// The names used on a line that have a value: [{ name, repr, type }], in the order they stand there.
export function namesOn(rec, n) {
  const text = (rec.code.split('\n')[n - 1] || '').replace(/(['"]).*?\1/g, ' ');
  const seen = new Set();
  return (text.match(/[A-Za-z_]\w*/g) || []).filter((w) => rec.names[w] && !seen.has(w) && seen.add(w)).map((name) => ({ name, ...rec.names[name] }));
}
