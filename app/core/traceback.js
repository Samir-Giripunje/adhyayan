// A Python 3.12 traceback as the lesson shows it (the `traceback` diagram kind): the author pastes the real output,
// and the program it came from as numbered source files. The app parses it into parts (the header, one entry per
// frame, the error line), draws it exactly, character for character (the `^` and `~` markers stay aligned), and ties
// each entry to its line in the source beside it. A turn can ask the learner to tap a part or a source line; its pick
// options name what each one taps (`targets`), so the pick list is the keyboard and screen-reader way to answer.
// Pure: the parser, the gate the Referee runs (tracebackIssues) and the target helpers the view uses.
import { turnIssues } from './turn.js';

const HEADER = 'Traceback (most recent call last):';
const ENTRY = /^ {2}File "([^"]+)", line (\d+)(?:, in (.+))?$/;
const MARKS = /^ +[\^~]+ *$/;
const NOTE = /^ {2}\[Previous line repeated \d+ more times?\]$/;
const ERROR = /^([A-Za-z_][\w.]*)(?::(?: (.*))?)?$/;
export const TB_LIMITS = { lines: 40, width: 110, labels: 6, label_chars: 12, sources: 3, source_lines: 40 };

export const baseName = (f) => String(f || '').split(/[\\/]/).pop();

// text → { lines, header (line index or null), entries: [{ n, file, line, func, from, to, code, marks }], error:
// { at, type, message } }, or { error: null, problems } when it is not a traceback Python prints.
export function parseTraceback(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const problems = [];
  const entries = [];
  let i = 0;
  let header = null;
  if (lines[0] === HEADER) { header = 0; i = 1; }
  while (i < lines.length) {
    const m = ENTRY.exec(lines[i]);
    if (!m) {
      if (NOTE.test(lines[i]) && entries.length) { entries.at(-1).to = i; i++; continue; }
      break;
    }
    const e = { n: entries.length + 1, file: m[1], line: +m[2], func: m[3] ?? null, from: i, to: i, code: null, marks: null };
    i++;
    if (i < lines.length && /^ {4}\S/.test(lines[i]) && !ENTRY.test(lines[i])) {
      e.code = lines[i].slice(4);
      e.to = i;
      i++;
      if (i < lines.length && MARKS.test(lines[i])) { e.marks = lines[i].slice(4); e.to = i; i++; }
    }
    entries.push(e);
  }
  const rest = lines.slice(i);
  if (!entries.length) problems.push(`no entries: a traceback lists each call as \`  File "name.py", line N, in function\``);
  if (header == null && entries.some((e) => e.func)) problems.push(`the first line must be "${HEADER}"`);
  if (rest.length !== 1) problems.push(rest.length ? `line ${i + 1} ("${rest[0].slice(0, 40)}") is not part of a traceback: after the entries comes one error line` : 'no error line at the end (the type, a colon and the message)');
  const em = rest.length ? ERROR.exec(rest[0]) : null;
  if (rest.length === 1 && !em) problems.push(`the last line ("${rest[0].slice(0, 40)}") is not an error line ("ValueError: …")`);
  for (const e of entries) {
    if (e.marks && e.code != null) {
      const end = e.marks.replace(/ +$/, '').length;
      if (end > e.code.length) problems.push(`entry ${e.n}: the markers run past the end of the code line above them`);
    }
  }
  if (problems.length) return { lines, header, entries, error: null, problems };
  return { lines, header, entries, error: { at: lines.length - 1, type: em[1], message: em[2] ?? '' }, problems };
}

// The source file an entry points at (by file name; the folders in the path may differ), and its numbered lines.
export function sourceOf(spec, file) {
  const list = spec?.sources || [];
  return list.find((s) => s.file === file) || list.find((s) => baseName(s.file) === baseName(file)) || null;
}
export const sourceLines = (src) => String(src?.code ?? '').replace(/\n+$/, '').split('\n');
const firstLine = (src) => (Number.isInteger(src?.first) ? src.first : 1);
export const lineText = (src, n) => sourceLines(src)[n - firstLine(src)];

// A tap target: "header", "error", "entry:N" (1-based) or "line:N" / "line:FILE:N". → { kind, n, file } or null.
export function readTarget(t) {
  const s = String(t ?? '');
  if (s === 'header' || s === 'error') return { kind: s };
  let m = /^entry:(\d+)$/.exec(s);
  if (m) return { kind: 'entry', n: +m[1] };
  m = /^line:(?:(.+):)?(\d+)$/.exec(s);
  if (m) return { kind: 'line', file: m[1] ?? null, n: +m[2] };
  return null;
}
// The key a target lights in the view: "tb:header", "tb:error", "tb:e2", "src:FILE:19".
export function targetKey(spec, t) {
  const r = typeof t === 'string' ? readTarget(t) : t;
  if (!r) return null;
  if (r.kind === 'line') {
    const src = r.file ? sourceOf(spec, r.file) : (spec.sources || [])[0];
    return src ? `src:${baseName(src.file)}:${r.n}` : null;
  }
  return r.kind === 'entry' ? `tb:e${r.n}` : `tb:${r.kind}`;
}

// The labels in the gutter (A to E in a lesson's opening): { part: "header" | "error" | entry number, text }.
const partKey = (part) => (part === 'header' || part === 'error' ? `tb:${part}` : Number.isInteger(part) ? `tb:e${part}` : null);
export const labelKey = (l) => partKey(l?.part);

// What the picture says, for the text version and the tutor.
export function tracebackText(spec) {
  const T = parseTraceback(spec?.text);
  if (!T.error) return [];
  const out = T.entries.map((e) => `${e.func ? `In ${e.func === '<module>' ? 'the script itself' : `${e.func}()`}` : 'At'}, ${baseName(e.file)} line ${e.line}${e.code ? `: ${e.code.trim()}` : ''}${e.n === T.entries.length ? ' (where it stopped)' : ''}`);
  out.push(`The error: ${T.error.type}${T.error.message ? `: ${T.error.message}` : ''}`);
  return out;
}

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function tracebackIssues(spec) {
  const out = [];
  const T = parseTraceback(spec?.text);
  for (const p of T.problems) out.push(`traceback: ${p}`);
  if (T.lines.length > TB_LIMITS.lines) out.push(`traceback: ${T.lines.length} lines (at most ${TB_LIMITS.lines}): cut the chain, not the lines inside an entry`);
  const wide = T.lines.findIndex((l) => l.length > TB_LIMITS.width);
  if (wide >= 0) out.push(`traceback: line ${wide + 1} is ${T.lines[wide].length} characters (at most ${TB_LIMITS.width})`);
  if (!T.error) return out;
  const sources = spec.sources || [];
  if (sources.length > TB_LIMITS.sources) out.push(`${sources.length} source files (at most ${TB_LIMITS.sources})`);
  const names = sources.map((s) => baseName(s.file));
  const dup = names.find((x, i) => names.indexOf(x) !== i);
  if (dup) out.push(`source file ${dup} is listed twice`);
  for (const s of sources) {
    const n = sourceLines(s).length;
    if (n > TB_LIMITS.source_lines) out.push(`source ${s.file}: ${n} lines (at most ${TB_LIMITS.source_lines})`);
    if (sourceLines(s).some((l) => l.length > TB_LIMITS.width)) out.push(`source ${s.file}: a line is over ${TB_LIMITS.width} characters`);
  }
  // each entry names a line of a source shown beside it, and quotes it exactly
  for (const e of T.entries) {
    const src = sourceOf(spec, e.file);
    if (!src) { if (sources.length) out.push(`entry ${e.n} is in ${baseName(e.file)}, which is not one of the sources shown`); continue; }
    const text = lineText(src, e.line);
    if (text == null) out.push(`entry ${e.n} points at ${baseName(e.file)} line ${e.line}, which the source does not have`);
    else if (e.code != null && text.trim() !== e.code.trim()) out.push(`entry ${e.n} quotes "${e.code.trim()}", but ${baseName(e.file)} line ${e.line} is "${text.trim()}"`);
  }
  if (!sources.length) out.push('no sources: show the program beside the traceback (sources: [{ file, code }])');
  const labels = spec.labels || [];
  if (labels.length > TB_LIMITS.labels) out.push(`${labels.length} labels (at most ${TB_LIMITS.labels})`);
  const seen = new Set();
  for (const l of labels) {
    const k = labelKey(l);
    if (!k || (Number.isInteger(l.part) && (l.part < 1 || l.part > T.entries.length))) out.push(`label "${l.text}" is on part ${JSON.stringify(l.part)}: use "header", "error" or an entry number from 1 to ${T.entries.length}`);
    else if (seen.has(k)) out.push(`two labels on ${l.part}`);
    seen.add(k);
    if (String(l.text || '').length > TB_LIMITS.label_chars) out.push(`label "${l.text}" is over ${TB_LIMITS.label_chars} characters: a gutter label is a letter or a word`);
  }
  if (spec.ask) out.push(...askIssues(spec, T));
  return out;
}

function askIssues(spec, T) {
  const out = [];
  const { turn, targets } = spec.ask;
  if (turn?.type !== 'turn' || turn.form !== 'pick') return ['ask: the question is a pick turn whose options are the parts to tap'];
  if (turn.spec?.multi) out.push('ask: one part to tap, so the pick is single (no multi)');
  out.push(...turnIssues(turn).map((m) => `ask: ${m}`));
  const opts = turn.spec?.options || [];
  const used = new Map();
  for (const o of opts) {
    const t = targets?.[o.id];
    const r = readTarget(t);
    if (!t) { out.push(`ask: option ${o.id} has no target (what tapping it means: "entry:2", "line:19", "error" or "header")`); continue; }
    if (!r) { out.push(`ask: option ${o.id} targets "${t}" (use "entry:N", "line:N", "line:FILE:N", "error" or "header")`); continue; }
    if (r.kind === 'entry' && (r.n < 1 || r.n > T.entries.length)) out.push(`ask: option ${o.id} targets entry ${r.n}; the traceback has ${T.entries.length}`);
    if (r.kind === 'header' && T.header == null) out.push(`ask: option ${o.id} targets the header, and this traceback has none`);
    if (r.kind === 'line') {
      const src = r.file ? sourceOf(spec, r.file) : (spec.sources || [])[0];
      if (!src) out.push(`ask: option ${o.id} targets a line in ${r.file || 'a source'} that is not shown`);
      else if (lineText(src, r.n) == null) out.push(`ask: option ${o.id} targets ${baseName(src.file)} line ${r.n}, which the source does not have`);
    }
    const k = targetKey(spec, r);
    if (k && used.has(k)) out.push(`ask: options ${used.get(k)} and ${o.id} tap the same place`);
    if (k) used.set(k, o.id);
  }
  for (const id of Object.keys(targets || {})) if (!opts.some((o) => o.id === id)) out.push(`ask: a target for option ${id}, which the question does not have`);
  const kinds = new Set(Object.values(targets || {}).map((t) => readTarget(t)?.kind === 'line' ? 'line' : 'part'));
  if (kinds.size > 1) out.push('ask: tap either parts of the traceback or lines of the source, not both in one question');
  return out;
}
