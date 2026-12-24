// What the coding place says about a run. Pure: the comparison of what a task expects with what was printed, the one
// plain sentence for every way a run can end, and whether the learner's file still prints what a screen starts from.

// ── lines ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Printed text as lines. The last newline is Python's own, not an empty line more.
export function printedLines(text) {
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  if (!s) return [];
  return (s.endsWith('\n') ? s.slice(0, -1) : s).split('\n');
}

// Where two lines differ: [[from, to], …] in each, by the longest common subsequence of their characters. Very long
// lines only lose what they share at both ends.
export function differing(a, b) {
  const x = [...a];
  const y = [...b];
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let q = 0;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
  const m = x.slice(p, x.length - q);
  const n = y.slice(p, y.length - q);
  const keepA = new Set();
  const keepB = new Set();
  if (m.length && n.length && m.length * n.length <= 250000) {
    const t = Array.from({ length: m.length + 1 }, () => new Array(n.length + 1).fill(0));
    for (let i = m.length - 1; i >= 0; i--) for (let j = n.length - 1; j >= 0; j--) t[i][j] = m[i] === n[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    for (let i = 0, j = 0; i < m.length && j < n.length;) {
      if (m[i] === n[j]) { keepA.add(i++); keepB.add(j++); }
      else if (t[i + 1][j] >= t[i][j + 1]) i++;
      else j++;
    }
  }
  // offsets are in string positions (not code points), so the page can slice the line
  const ranges = (chars, mid, keep) => {
    const out = [];
    let at = chars.slice(0, p).join('').length;
    mid.forEach((c, i) => {
      if (!keep.has(i)) {
        if (out.length && out[out.length - 1][1] === at) out[out.length - 1][1] += c.length;
        else out.push([at, at + c.length]);
      }
      at += c.length;
    });
    return out;
  };
  // two lines that share little are simply different: marking the letters they happen to share would say nothing
  const alike = (p + q + keepA.size) * 2 >= Math.max(x.length, y.length);
  return alike ? { a: ranges(x, m, keepA), b: ranges(y, n, keepB) } : { a: [], b: [] };
}

// "It should print | What came". Spaces at the end of a line and a missing last newline are forgiven, and told.
// Each row: { n, want, got, status: 'same'|'differs'|'missing'|'extra', marks: { want, got }, note: 'spaces'|null }.
export function compareOutput(expected, printed) {
  const want = printedLines(expected);
  const got = printedLines(printed);
  const rows = [];
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    const w = i < want.length ? want[i] : null;
    const g = i < got.length ? got[i] : null;
    const row = { n: i + 1, want: w, got: g, status: 'same', marks: { want: [], got: [] }, note: null };
    if (g === null) row.status = 'missing';
    else if (w === null) row.status = 'extra';
    else if (w !== g) {
      if (w.trimEnd() === g.trimEnd()) row.note = 'spaces';
      else {
        row.status = 'differs';
        const d = differing(w, g);
        row.marks = { want: d.a, got: d.b };
      }
    }
    rows.push(row);
  }
  const agree = rows.every((r) => r.status === 'same');
  const notes = [];
  if (rows.some((r) => r.note === 'spaces')) notes.push('spaces');
  if (agree && printed && !String(printed).endsWith('\n') && String(expected).endsWith('\n')) notes.push('no-newline');
  return { rows, agree, notes, expected: want.length };
}

const NOTE_WORDS = { spaces: 'Spaces at the end of a line differ; that is fine.', 'no-newline': 'Your last line has no new line after it; that is fine.' };
export const noteWords = (n) => NOTE_WORDS[n] || '';

// Does his file still print what this screen starts from? Both texts are what was printed; `stopped` when either run
// ended with an error. Kind about trailing spaces, exact about the rest (he has added lines, or changed one: it differs).
export function wayBack({ startPrinted, minePrinted, mineStopped = false }) {
  const c = compareOutput(startPrinted, minePrinted);
  return { same: c.agree && !mineStopped, lines: c.expected, rows: c.rows };
}

// ── the lines of a program ─────────────────────────────────────────────────────────────────────────────────────────
// The lines on which a statement begins: not blank, not a comment, not inside a bracket or a long string that began
// earlier, not after a backslash, not a bare `else:` / `finally:` (Python never stops on those).
export function statementLines(code) {
  const text = String(code ?? '').replace(/\r\n?/g, '\n');
  const out = [];
  let depth = 0;
  let quote = '';
  let joined = false;
  text.split('\n').forEach((raw, i) => {
    const inside = depth > 0 || quote !== '' || joined;
    const t = raw.trim();
    if (!inside && t && !t.startsWith('#') && !/^(else|finally)\s*:/.test(t)) out.push(i + 1);
    joined = false;
    for (let k = 0; k < raw.length; k++) {
      const c = raw[k];
      if (quote) {
        if (c === '\\') k++;
        else if (raw.startsWith(quote, k)) { k += quote.length - 1; quote = ''; }
      } else if (c === '#') break;
      else if (c === '"' || c === "'") {
        quote = raw.startsWith(c.repeat(3), k) ? c.repeat(3) : c;
        k += quote.length - 1;
      } else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
      else if (c === '\\' && k === raw.length - 1) joined = true;
    }
    if (quote && quote.length === 1) quote = ''; // an open short string ends with its line (an error)
  });
  return out;
}

// [1,2,3,5] -> ["1 to 3", "5"]: a run of three or more is said by its ends
function lineParts(ns) {
  const parts = [];
  for (let i = 0; i < ns.length;) {
    let j = i;
    while (ns[j + 1] === ns[j] + 1) j++;
    if (j - i >= 2) parts.push(`${ns[i]} to ${ns[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(ns[k]));
    i = j + 1;
  }
  return parts;
}
// whether a list of lines can be taken in as it is said
const glance = (ns) => lineParts(ns).length <= 4;
// [1,2,3,5] -> "lines 1 to 3 and line 5"; "line 1"; "lines 1 and 2"
function lineWords(ns) {
  const parts = lineParts(ns);
  const head = ns.length === 1 ? 'line' : 'lines';
  return `${head} ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`}`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const count = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const seconds = (s) => (s < 1 ? 'less than a second' : count(Math.round(s), 'second'));

// The one plain sentence. `end` is the end event of app/py.js ({ how, why, error, ran, lines, seconds }), `code` the
// program that ran, `mine` whether it is his own file. Also works for a pause event ({ type: 'pause', lines }).
export function sentence(end, { code = '', mine = false } = {}) {
  if (end.type === 'pause') return `It printed ${count(end.lines, 'line')} and is still going, so we paused it.`;
  const e = end.error || {};
  if (end.how === 'broken') return e.message || 'Python could not run.';
  if (end.how === 'stopped') {
    if (end.why === 'flood') return `It printed ${count(end.lines, 'line')} and was still going, so we stopped it there.`;
    if (end.why === 'time') return `It was still running after ${seconds(end.seconds)}, so we stopped it.`;
    if (end.why === 'replaced') return 'This run was ended to start a new one.';
    return `You stopped it after ${seconds(end.seconds)}. ${mine ? 'Your file is safe.' : 'Nothing is lost.'}`;
  }
  if (end.how === 'done') {
    if (end.exit) return 'The program ended itself before its last line.';
    return end.lines ? `It ran to the end and printed ${count(end.lines, 'line')}.` : 'It ran to the end and printed nothing.';
  }
  // an error
  if (e.unread) return e.line ? `Python could not read line ${e.line}. Nothing ran.` : 'Python could not read this program. Nothing ran.';
  if (!e.line) return 'Python stopped with an error.';
  // only the browser's Python says this: it cannot wait at input() for him to type
  if (e.needsInput) return `It asked you to type something at line ${e.line}. The Python in the browser cannot wait for typing, so it stopped there.`;
  const statements = statementLines(code);
  const ran = new Set(end.ran || []);
  const before = statements.filter((n) => ran.has(n) && n !== e.line && n !== e.from);
  const never = statements.filter((n) => !ran.has(n));
  let first = `Python stopped at line ${e.line}`;
  // a recursion's count is how deep it got, not a time round a loop, and only one engine can still count there
  if (e.round > 1 && e.type !== 'RecursionError') first += `, on its ${ordinal(e.round)} time through`;
  if (e.from && e.from !== e.line) first += `, in a function called on line ${e.from}`;
  const rest = [];
  if (glance(before) && glance(never)) {
    if (before.length) rest.push(`${lineWords(before)} ran`);
    if (never.length) rest.push(`${lineWords(never)} never did`);
  } else if (never.length) {
    // too many to take in: the marks beside the lines show which; the sentence says how it stopped short
    const last = Math.max(e.line, e.from || 0, ...before);
    rest.push(never[0] > last ? `nothing below line ${last} ran` : never.length * 2 > statements.length ? 'most of the file never ran' : glance(never) ? `${lineWords(never)} never did` : 'some of its lines never ran');
  }
  if (!rest.length) return `${first}.`;
  return `${first}. ${cap(rest.join('; '))}.`;
}
