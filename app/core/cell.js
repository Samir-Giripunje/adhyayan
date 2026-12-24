// A code cell: Python the learner reads, edits and runs inside a flow lesson step (the step's block, type
// "code_cell"). Pure: the gate the Referee runs, the check that compares a run with what the lesson expects, the
// saved state made to fit the cell as it is now, and the words the tutor and the word caps read. The page
// (app/views/cell.js) runs the code with the Pyodide runner practice code items use (app/runner.js); the Referee runs
// every cell with real Python before a lesson is saved (tools/stock-check.mjs, lessonCellJobs).
//
// { type: "code_cell", id: "cc-<slug>", lang: "python", code (the starter), file? (the name a traceback shows, default
//   main.py), goal_md?, readonly?, raises?, locked?: [line numbers, from 1],
//   check?: { output?, tests?: [{ id, name, code, fail_md? }], variants?: [{ lines: { "<n>": "<new line n>" } }],
//     errors?: [{ error: "TypeError", has?: "text in Python's message", md }] },
//   hints?: [md], solution?, success_md?, caption_md?, given?: [{ name, code, note_md }] (core/given.js) }
// A readonly cell is an example to run; it has no check, hints or solution. `raises` names the exception the starter
// is meant to end with (a traceback to read); otherwise the starter of a readonly cell must run cleanly.
// `locked` lines are shown but cannot be edited (the given data, or every line but the one to fix). A variant swaps
// other values into locked lines; the check runs the learner's code and the solution on each variant and compares what
// they print, so typing in the printed answer passes the data shown and fails the others.
import { words, mdText, FLOW_CAPS } from './lesson.js';
import { normOutput } from './turn.js';
import { givenIssues, givenText } from './given.js';
import { hashOf } from './util.js';

export const CELL_ID = /^cc-[a-z0-9-]+$/;
// the learner's file may stand in one folder, a package (stall/receipt.py)
export const CELL_FILE = /^([a-z][a-z0-9_]{0,30}\/)?[a-z][a-z0-9_]{0,30}\.py$/;
export const DEFAULT_FILE = 'main.py';
export const cellFile = (b) => (CELL_FILE.test(String(b?.file || '')) ? b.file : DEFAULT_FILE);
// A practice code or debug item runs under its own `file` (invoice.py, as its prompt names it), else "<your code>": the
// name its traceback shows, in the app (app/views/items.js) and in the Referee's run (tools/stock-check.mjs).
export const PRACTICE_FILE = '<your code>';
// The given program Run starts, outside the package, where the learner's file is not a script of its own.
export const programOf = (x) => (typeof x?.run === 'string' ? x.run : '');
export const practiceFile = (x) => (['code', 'debug'].includes(x?.kind) && CELL_FILE.test(String(x?.file || '')) ? x.file : PRACTICE_FILE);
const TEST_ID = /^[a-z0-9][a-z0-9_-]*$/;
const EXC = /^[A-Z][A-Za-z0-9]*$/;
const has = (x) => mdText(x).trim().length > 0;
const lines = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');

// ── showing whitespace ─────────────────────────────────────────────────────────────────────────────────────────────
// `show_whitespace` on a code block (true, or the line numbers from 1 to draw) or a code cell (true): the leading spaces
// of a line are drawn, a faint dot per space, with a guide at the left edge, so one stray space shows in the real code.
// Only the drawing changes: the text is the code's own spaces, so Copy and a selection give the code unchanged.
export const LEADING_WS = /^[ \t]+/;
export const showsWhitespace = (show, line) => show === true || (Array.isArray(show) && show.includes(line));
// ── a code block that starts folded ────────────────────────────────────────────────────────────────────────────────
// `collapsed: true` with a `summary` ("report.py so far"): the block shows one line, the summary and how many lines it
// holds ("report.py so far · 10 lines"), and opens on a click. The lesson page remembers the learner opened it (their
// saved place in the lesson, app/views/screens.js and flow.js), and "Show the whole lesson" shows it open.
export const SUMMARY_MAX = 60;
export const folds = (b) => b?.type === 'code' && b.collapsed === true;
export const codeLines = (code) => lines(code).length;
export function foldSummary(b) {
  const n = codeLines(b?.code);
  const label = String(b?.summary || '').trim() || ({ python: 'Python', sql: 'SQL', bash: 'Shell', json: 'JSON', text: 'Text', http: 'HTTP' }[b?.lang] || 'Code');
  return { label, count: `${n} line${n === 1 ? '' : 's'}`, text: `${label} · ${n} line${n === 1 ? '' : 's'}` };
}
export function foldIssues(b, where = 'code block') {
  if (!b || b.type !== 'code') return [];
  const out = [];
  const summary = String(b.summary ?? '');
  if (b.collapsed === true) {
    if (!summary.trim()) out.push(`${where}: collapsed needs a summary, the one line the learner sees ("report.py so far"; the app adds "· 10 lines")`);
    else if (summary.length > SUMMARY_MAX || /\n/.test(summary)) out.push(`${where}: the summary is one line of at most ${SUMMARY_MAX} characters`);
    else if (/\b\d+\s+lines?\b/i.test(summary)) out.push(`${where}: the summary counts lines itself; the app adds "· ${codeLines(b.code)} lines"`);
  } else if (b.summary != null) out.push(`${where}: a summary shows only on a collapsed block (collapsed: true)`);
  return out;
}

// What is wrong with a block's show_whitespace (empty: nothing). `where` prefixes each message.
export function whitespaceIssues(block, where = `${block?.type === 'code_cell' ? 'code cell' : 'code block'}${block?.id ? ` ${block.id}` : ''}`) {
  const show = block?.show_whitespace;
  if (show == null || show === false || show === true) return [];
  if (block.type === 'code_cell') return [`${where}: show_whitespace on a code cell is true or false (the learner's lines move as they type)`];
  const ls = lines(block.code);
  const out = [];
  for (const n of show) {
    if (!Number.isInteger(n) || n < 1 || n > ls.length) out.push(`${where}: show_whitespace names line ${n}, but the code has ${ls.length} line${ls.length === 1 ? '' : 's'}`);
    else if (!LEADING_WS.test(ls[n - 1])) out.push(`${where}: show_whitespace names line ${n}, which starts with no space: list the lines whose leading spaces matter`);
  }
  return out;
}
const inRange = (n, [lo, hi]) => n >= lo && n <= hi;
const range = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

export const isCell = (b) => b?.type === 'code_cell';
export const hasCheck = (b) => !!b?.check && (b.check.output != null || (b.check.tests || []).length > 0 || (b.check.variants || []).length > 0);
export const variantsOf = (b) => (b?.readonly ? [] : Array.isArray(b?.check?.variants) ? b.check.variants : []);

// ── locked lines and variants ───────────────────────────────────────────────────────────────────────────────────────
const srcLines = (s) => String(s ?? '').replace(/\r\n?/g, '\n').split('\n');
export const lockedLines = (b) => (Array.isArray(b?.locked) && !b.readonly ? [...new Set(b.locked.filter(Number.isInteger))].sort((x, y) => x - y) : []);
// Where the starter's locked lines sit in `code` (0-based, in order), or null when one of them is gone or changed. The
// learner may add lines between them, so they are found in order rather than by number.
export function lockedAt(block, code) {
  const want = lockedLines(block);
  if (!want.length) return [];
  const start = srcLines(block.code), have = srcLines(code);
  const at = [];
  let j = 0;
  for (const n of want) {
    while (j < have.length && have[j] !== start[n - 1]) j++;
    if (j >= have.length) return null;
    at.push(j++);
  }
  return at;
}
// "Line 3", "Lines 1–6 and 13".
function lineList(numbers) {
  const runs = [];
  for (const n of numbers) { const r = runs.at(-1); if (r && n === r[1] + 1) r[1] = n; else runs.push([n, n]); }
  const parts = runs.flatMap(([a, b]) => (a === b ? [`${a}`] : b === a + 1 ? [`${a}`, `${b}`] : [`${a}–${b}`]));
  return `${numbers.length === 1 ? 'Line' : 'Lines'} ${parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`}`;
}
// The note over a cell with locked lines: only what is true of this cell. It names the locked lines by the numbers
// they have now (the learner may have added lines above them), and, with variants, the lines the check changes.
export function lockNote(block, code = block?.code) {
  const want = lockedLines(block);
  if (!want.length) return '';
  const at = lockedAt(block, code) || lockedAt(block, block.code);
  const locked = at.map((i) => i + 1);
  const out = [`${lineList(locked)} ${locked.length === 1 ? 'is' : 'are'} locked (shaded). Change the others.`];
  const tried = [...new Set(variantsOf(block).flatMap((v) => Object.keys(v?.lines || {}).map(Number)))].map((n) => locked[want.indexOf(n)]).filter(Boolean).sort((a, b) => a - b);
  if (tried.length) out.push(`Run and check also tries other values in ${lineList(tried).toLowerCase()}, so make your code work for any values there.`);
  return out.join(' ');
}
// `code` with a variant's lines in place of the locked lines they name; null when a locked line was changed.
export function withVariant(block, code, variant) {
  const at = lockedAt(block, code);
  if (!at) return null;
  const want = lockedLines(block), out = srcLines(code);
  for (const [k, line] of Object.entries(variant?.lines || {})) { const i = want.indexOf(Number(k)); if (i >= 0) out[at[i]] = line; }
  return out.join('\n');
}
// What a variant changes, as the lines the learner is shown ("mon = 300").
export const variantLines = (v) => Object.entries(v?.lines || {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, l]) => l);
// A cell the learner has to make pass: it is a thing to do, like a turn.
export const isTask = (b) => isCell(b) && !b.readonly && hasCheck(b);

// ── tests on every variant, against the solution ───────────────────────────────────────────────────────────────────
// A test marked every_variant runs on the data shown and on every variant. Before the learner's code runs, the
// solution runs on the same data (silently) and its names are given to the tests as `ref`, so a test compares values,
// not printed text: `assert amounts == ref.amounts`. A cell whose check has such tests and no `output` compares no
// printed text at all (spaces and wording do not matter); otherwise the printed output is compared as before.
export const everyTests = (b) => (b?.readonly ? [] : (b?.check?.tests || []).filter((t) => t?.every_variant === true));
export const valuesOnly = (b) => everyTests(b).length > 0 && b?.check?.output == null;
// The Python run before the learner's code: `ref` holds the names the solution (with the same data) left behind.
export const refPrelude = (solution) => [
  'def __adhy_ref(src, file):',
  '    import io, sys, types',
  '    g = {"__name__": "__main__"}',
  '    old = sys.stdout',
  '    sys.stdout = io.StringIO()',
  '    try:',
  '        exec(compile(src, file, "exec"), g)',
  '    finally:',
  '        sys.stdout = old',
  '    return types.SimpleNamespace(**{k: v for k, v in g.items() if isinstance(k, str) and not k.startswith("__")})',
  `ref = __adhy_ref(${JSON.stringify(String(solution ?? ''))}, "<reference>")`,
  'del __adhy_ref',
].join('\n');
// Where the change this screen asks for stands in `text` (1-based), or null when nobody can say. `after`: the file
// once it is done (the solution, or what a later screen starts from). A long file opens there instead of at line 1. The
// line is found by what it says, so lines he added above do not move it.
export function changeAt(block, text, after = block.solution) {
  if (after == null || block.readonly) return null;
  const start = srcLines(block.code), want = srcLines(after), have = srcLines(text);
  let i = 0;
  while (i < start.length && i < want.length && start[i].trimEnd() === want[i].trimEnd()) i++;
  if (i >= start.length && i >= want.length) return null;
  const at = Math.min(i, start.length - 1);
  const near = have.flatMap((l, k) => (l.trim() && l.trimEnd() === start[at].trimEnd() ? [k] : [])).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
  return Math.min(near ?? at, have.length - 1) + 1;
}

// What one run of the cell needs: the prelude (when tests compare with ref) and the tests to run.
export function cellRun(block, code, variant = null) {
  const every = everyTests(block);
  const sol = variant ? withVariant(block, String(block.solution ?? ''), variant) : String(block.solution ?? '');
  return {
    code: variant ? withVariant(block, code, variant) : code,
    prelude: every.length && sol != null ? refPrelude(sol) : '',
    tests: variant ? every : block.readonly ? [] : block.check?.tests || [],
  };
}

// A cell that works at >>> (prompt: true): there is no program, so nothing of a program's can stand on it.
function promptIssues(block, bad) {
  if (String(block.code ?? '') !== '') bad('a >>> cell has no program: its code is empty ("")');
  for (const k of ['mine', 'endless', 'readonly', 'raises', 'locked', 'hints', 'solution', 'success_md', 'given', 'run']) if (block[k] != null) bad(`a >>> cell has no program, so ${k} does nothing: remove it`);
  const ck = block.check;
  if (ck == null) return;
  for (const k of Object.keys(ck)) if (k !== 'typed') bad(`a >>> cell is checked only by what is typed (check.typed): remove check.${k}`);
  const typed = ck.typed;
  if (typed != null && (!Array.isArray(typed) || !typed.length || typed.length > 6)) return bad('check.typed is a list of 1 to 6 lines the learner types');
  for (const l of typed || []) {
    if (typeof l !== 'string' || !l.trim()) bad('check.typed: an entry is empty');
    else if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(l)) bad(`check.typed: “${l.slice(0, 40)}” cannot be typed as one line (it holds a line break, a tab or a control character)`);
  }
}

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function cellIssues(block, { once = new Set() } = {}) {
  const C = block?.mine === true ? { ...FLOW_CAPS, ...FLOW_CAPS.mine } : FLOW_CAPS;
  const where = `code cell ${block?.id || '?'}`;
  const out = [];
  const bad = (m) => out.push(`${where}: ${m}`);
  if (!isCell(block)) return [`${where}: not a code_cell block`];
  if (!CELL_ID.test(String(block.id || ''))) bad('id must look like cc-<slug>');
  if (block.lang !== 'python') bad(`lang "${block.lang}" (only python runs in the app)`);
  if (block.file != null && !CELL_FILE.test(String(block.file))) bad(`file "${block.file}" is not a plain Python file name (report.py, totals.py)`);
  if (block.prompt === true) { promptIssues(block, bad); return out; }
  if (block.check?.typed != null) bad('check.typed is for a cell that works at >>> (prompt: true): remove it, or add prompt: true and empty the code');
  if (block.mine === true) {
    if (!block.file) bad('mine is the learner\'s own file: say which with file (report.py)');
    if (block.readonly) bad('a readonly cell is an example to look at, so it cannot be mine: remove readonly or mine');
  }
  if (block.endless === true) {
    if (block.check != null) bad('an endless program is never finished, so it cannot be checked: remove check (Stop is the success)');
    if (block.raises != null) bad('endless and raises say two different ends: keep one');
    if (block.solution != null) bad('an endless program has no solution: remove it');
  }
  const notes = block.check?.notes;
  if (notes != null) {
    const n = block.check.output == null ? 0 : lines(normOutput(block.check.output)).length;
    if (!n) bad('check.notes stand beside the expected output: add check.output, or remove the notes');
    else if (notes.length > n) bad(`check.notes has ${notes.length} notes, but check.output has only ${n} line${n === 1 ? '' : 's'}`);
  }
  const code = String(block.code ?? '');
  if (!code.trim()) bad('no code: the starter the learner sees');
  else if (lines(code).length > C.cell_lines) bad(`code is ${lines(code).length} lines (at most ${C.cell_lines})${block.mine === true ? '' : ': a cell is one small idea'}`);
  if (lines(code).some((l) => l.length > C.cell_width)) bad(`a line is over ${C.cell_width} characters: break it`);
  out.push(...whitespaceIssues(block, where));
  out.push(...givenIssues(block.given, { file: cellFile(block), run: block.run, where }));
  if (has(block.goal_md) && words(block.goal_md) > C.cell_goal) bad(`goal is ${words(block.goal_md)} words (at most ${C.cell_goal})`);
  if (has(block.success_md) && words(block.success_md) > C.cell_goal) bad(`success_md is ${words(block.success_md)} words (at most ${C.cell_goal})`);
  if (block.raises != null && !EXC.test(String(block.raises))) bad(`raises "${block.raises}" is not an exception name (KeyError, ZeroDivisionError…)`);
  const hints = block.hints || [];
  if (block.readonly) {
    for (const k of ['check', 'hints', 'solution', 'success_md', 'locked']) if (block[k] != null) bad(`a readonly cell is an example to run: it has no ${k}`);
    return out;
  }
  const n = lines(code).length, start = srcLines(code);
  if (block.locked != null) {
    const L = block.locked;
    if (!Array.isArray(L) || !L.length) bad('locked lists the line numbers that cannot be edited, from 1');
    else {
      for (const x of L) if (!Number.isInteger(x) || x < 1 || x > n) bad(`locked line ${JSON.stringify(x)} is not a line of the code (1 to ${n})`);
      if (new Set(L).size !== L.length) bad('a locked line is listed twice');
      if (lockedLines(block).length >= n) bad('every line is locked: leave the learner a line to change (or make the cell readonly)');
      if (block.solution != null && lockedAt(block, block.solution) === null) bad('the solution changes a locked line: keep the given lines exactly as the starter has them');
    }
  }
  const vs = block.check?.variants;
  if (vs != null) {
    const locked = lockedLines(block);
    if (!Array.isArray(vs) || !inRange(vs.length, C.cell_variants)) bad(`${Array.isArray(vs) ? vs.length : 0} variants (${range(C.cell_variants)})`);
    else {
      if (!locked.length) bad('variants swap in other values for locked lines: lock the given data lines first');
      const seen = new Set();
      vs.forEach((v, i) => {
        const e = Object.entries(v?.lines || {});
        if (!e.length) bad(`variant ${i + 1} changes no line`);
        for (const [k, l] of e) {
          if (!locked.includes(Number(k))) bad(`variant ${i + 1} changes line ${k}, which is not locked`);
          if (typeof l !== 'string' || !l.trim() || /\n/.test(l)) bad(`variant ${i + 1}'s line ${k} must be one line of code`);
          else if (l.length > C.cell_width) bad(`variant ${i + 1}'s line ${k} is over ${C.cell_width} characters`);
        }
        if (e.length && e.every(([k, l]) => l === start[Number(k) - 1])) bad(`variant ${i + 1} is the data shown: change at least one value`);
        const key = JSON.stringify(e.sort());
        if (seen.has(key)) bad(`variant ${i + 1} repeats another variant`);
        seen.add(key);
      });
    }
  }
  if (block.check != null) {
    const ck = block.check;
    if (!hasCheck(block)) bad('check is empty: give the expected output, tests, or both');
    if (ck.output != null) {
      if (!normOutput(ck.output).trim()) bad('check.output is blank: a run that prints nothing cannot be told apart from one that did not run');
      else if (lines(normOutput(ck.output)).length > C.cell_output_lines) bad(`check.output is ${lines(normOutput(ck.output)).length} lines (at most ${C.cell_output_lines})`);
    }
    const tests = ck.tests || [];
    if (tests.length && !inRange(tests.length, C.cell_tests)) bad(`${tests.length} tests (${range(C.cell_tests)})`);
    const ids = tests.map((t) => t?.id);
    const dup = ids.find((x, i) => ids.indexOf(x) !== i);
    if (dup) bad(`test id ${dup} is used twice`);
    for (const t of tests) {
      if (!TEST_ID.test(String(t?.id || ''))) bad(`test id ${JSON.stringify(t?.id)} (lower-case letters, digits, - and _)`);
      if (!String(t?.name || '').trim()) bad(`test ${t?.id || '?'} has no name: the learner sees it when it fails`);
      if (!String(t?.code || '').trim()) bad(`test ${t?.id || '?'} has no code`);
      if (has(t?.fail_md) && words(t.fail_md) > C.why) bad(`test ${t.id}'s fail_md is ${words(t.fail_md)} words (at most ${C.why})`);
      if (t?.every_variant != null && t.every_variant !== true) bad(`test ${t.id}: every_variant is true or left out`);
      if (t?.every_variant === true && !variantsOf(block).length) bad(`test ${t.id} runs on every variant, but the cell has no variants: add check.variants (other values in the locked lines)`);
    }
    if (/\bref\./.test(tests.map((t) => t?.code || '').join('\n')) && !everyTests(block).length) bad('a test reads ref (the solution\'s names), but no test is marked every_variant: mark the tests that compare with ref');
    if (!String(block.solution ?? '').trim()) bad('a check needs a solution: the code the Referee runs to prove the check can pass (the learner sees it after the hints)');
    const errors = ck.errors;
    if (errors != null && (!Array.isArray(errors) || !errors.length || errors.length > 6)) bad('check.errors is a list of 1 to 6 entries');
    else for (const e of errors || []) {
      if (!EXC.test(String(e?.error || ''))) bad(`check.errors: "${e?.error}" is not an exception name (NameError, TypeError…)`);
      if (!has(e?.md)) bad(`check.errors: the entry for ${e?.error} has no sentence (md)`);
      else if (words(e.md) > C.why) bad(`check.errors: the sentence for ${e.error} is ${words(e.md)} words (at most ${C.why})`);
    }
    if (block.raises != null) bad('raises is for a readonly cell or one with no check: a cell with a check must run cleanly when solved');
  } else if (block.solution != null) bad('a solution with no check: say what a right answer prints (check.output) or add tests');
  if (block.hints != null) {
    if (!inRange(hints.length, C.cell_hints)) bad(`${hints.length} hints (${range(C.cell_hints)})`);
    hints.forEach((h, i) => { if (!has(h)) bad(`hint ${i + 1} is empty`); else if (words(h) > C.cell_hint) bad(`hint ${i + 1} is ${words(h)} words (at most ${C.cell_hint})`); });
    if (!hasCheck(block)) bad('hints with no check: the learner cannot tell when they are done');
  }
  if (!once.size && block.solution != null && normOutput(block.solution) === normOutput(code)) bad('the solution is the starter: there is nothing to change');
  return [...new Set(out)];
}

// ── a sentence of ours for a Python error ──────────────────────────────────────────────────────────────────────────
// check.errors answers an error Python stopped with, whether the program raised it or a test calling the learner's
// code did (the runner gives that as "TypeError: …"). The first entry whose error matches, and whose `has` text is in
// the message, is shown beside Python's own words, never instead of them.
const RAISED = /^([A-Z][A-Za-z]*(?:Error|Exception)|StopIteration): ([\s\S]*)$/;
export function errorNote(block, type, message) {
  return (block?.check?.errors || []).find((e) => e?.error === type && (!e.has || String(message ?? '').includes(e.has)))?.md ?? null;
}
// A step with `once` stays ticked once it has been done (change it, run, change it back). What it waits for is then no
// longer asked of the program, and the solution need not pass it.
export const onceIds = (blocks) => new Set((blocks || []).filter((b) => b?.type === 'steps').flatMap((b) => (b.items || []).filter((x) => x?.once === true && x.when).map((x) => x.when)));

// A run at which a `once` step was just done, where all that fails is what later steps wait for: that part is right.
export function partDone(steps, tests, failed, spare = []) {
  const at = steps.findIndex((x) => x.once && tests.some((t) => t.id === x.when && t.passed));
  if (at < 0) return false;
  const later = new Set(steps.slice(at + 1).map((x) => x.when));
  const failing = tests.filter((t) => !t.passed && !spare.includes(t.id));
  return !!failed && failing.length > 0 && failing.every((t) => later.has(t.id));
}

// gradeCell's verdict with `note` (our sentence) and, for an error raised inside a test, `said` (Python's line).
function answered(block, g) {
  if (g.passed !== false) return g;
  const inTest = g.error ? null : RAISED.exec(String(g.failed?.message || ''));
  const [type, message] = g.error ? [g.error.type, g.error.message] : inTest ? [inTest[1], inTest[2]] : [];
  const note = type ? errorNote(block, type, message) : null;
  return note ? { ...g, note, said: inTest ? inTest[0] : null } : g;
}

// ── checking a run ──────────────────────────────────────────────────────────────────────────────────────────────────
// The first line where two outputs differ (1-based), after dropping trailing spaces on each line and trailing blank
// lines; null when they match. Words must match exactly; a number must match in kind (3 is not 3.0) and in value, to a
// relative 1e-9, so two right ways of writing a float sum both pass. A missing line is null.
const NUM = /-?(?:\d+\.\d*(?:[eE][-+]?\d+)?|\d+[eE][-+]?\d+|\.\d+(?:[eE][-+]?\d+)?|\d+)/g;
const isFloat = (x) => /[.eE]/.test(x);
function sameNumber(x, y) {
  if (isFloat(x) !== isFloat(y)) return false;
  if (!isFloat(x)) return x.replace(/^-0+(?=\d)|^0+(?=\d)/, '') === y.replace(/^-0+(?=\d)|^0+(?=\d)/, '');
  const X = Number(x), Y = Number(y);
  return X === Y || Math.abs(X - Y) <= 1e-9 * Math.max(Math.abs(X), Math.abs(Y));
}
export function sameLine(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  const na = a.match(NUM) || [], nb = b.match(NUM) || [];
  return na.length === nb.length && a.split(NUM).join('\u0000') === b.split(NUM).join('\u0000') && na.every((x, i) => sameNumber(x, nb[i]));
}
const outLines = (x) => normOutput(x).replace(/\n+$/, '').split('\n');
export function firstDiff(expected, got) {
  const a = outLines(expected), b = outLines(got);
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (!sameLine(a[i] ?? null, b[i] ?? null)) return { line: i + 1, expected: a[i] ?? null, got: b[i] ?? null };
  return null;
}

// A run of the runner ({ stdout, error, tests: [{ id, passed, message }] }) against the cell's check:
// { passed, error, diff, failed (the first failing test as authored), variant ({ n, of, lines }: the data set that
// failed), locked (a locked line was changed) }. A cell with no check never passes or fails: it only ran.
// `more`, for a cell with variants: { expected (what the solution prints on the data shown, when the check has no
// output), variants: [{ run (the learner's code on the variant), expected (the solution's output on it), lines }],
// locked: false when a locked line was changed }.
export const gradeCell = (block, run, more = {}) => answered(block, graded(block, run, more));
// A check that stopped the program is told by its error: advice written for another mistake would mislead.
// The check's own code stopped, not a line of his (a call gave None and the check used it, or a name is not there yet).
// Python's words about that are about the check, so he is never shown them; checkSaid says which part is missing where
// Python names it, and '' where it does not.
export const checkStopped = (test) => !!test?.raised && test.raised.line == null;
export function checkSaid(test) {
  const name = test.raised.type === 'NameError' && /^name '(\w+)' is not defined/.exec(test.raised.message || '')?.[1];
  return name ? `Your program has no \`${name}\` yet.` : '';
}
export const stoppedIn = (test) => !!test?.raised || /^[A-Z]\w*(Error|Exception): /.test(String(test?.message || ''));
function graded(block, run, more) {
  const r = run || {};
  const none = { error: null, diff: null, failed: null, variant: null, locked: false };
  if (!hasCheck(block)) return { ...none, passed: null, error: r.error || null };
  if (more.locked === false) return { ...none, passed: false, locked: true };
  if (r.error) return { ...none, passed: false, error: r.error };
  const ck = block.check;
  const values = valuesOnly(block);
  const expected = ck.output != null ? ck.output : values ? null : more.expected;
  const diff = expected != null ? firstDiff(expected, r.stdout || '') : null;
  let failed = null;
  for (const t of ck.tests || []) {
    if (more.spare?.includes(t.id)) continue;
    const x = (r.tests || []).find((y) => y.id === t.id);
    if (!x || !x.passed) { failed = { ...t, message: x?.message || 'it did not run', raised: x?.raised || null }; break; }
  }
  if (diff || failed) return { ...none, passed: false, diff, failed };
  const vs = more.variants || [];
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i], variant = { n: i + 2, of: vs.length + 1, lines: v.lines || [] };
    if (v.run?.error) return { ...none, passed: false, error: v.run.error, variant };
    const d = values ? null : firstDiff(v.expected ?? '', v.run?.stdout ?? '');
    if (d) return { ...none, passed: false, diff: d, variant };
    for (const t of everyTests(block)) {
      if (more.spare?.includes(t.id)) continue;
      const x = (v.run?.tests || []).find((y) => y.id === t.id);
      if (!x || !x.passed) return { ...none, passed: false, failed: { ...t, message: x?.message || 'it did not run', raised: x?.raised || null }, variant };
    }
  }
  return { ...none, passed: true };
}

// The text written into a test (`assert x, "..."`), shown only where it is a sentence for a learner: not Python's own
// wording, not a traceback line, not the harness's note that it could not read the code.
export function testSays(message) {
  const m = String(message || '').trim();
  if (!m || /^(assertion failed|it should be true that|could not read your code|it did not run)/i.test(m)) return '';
  if (/^[A-Z]\w*(Error|Exception): /.test(m) || m.includes('{') && /\{\w+\}/.test(m)) return '';
  return m.split(/\s+/).length >= 3 ? m : '';
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Where a test's own text and the author's advice say the same thing, it is said once.
export const sameSaid = (a, b) => !!norm(a) && !!norm(b) && (norm(a).includes(norm(b)) || norm(b).includes(norm(a)));

// What a failed check says: kind, specific, and never the answer.
export function failLine(g) {
  if (!g || g.passed !== false) return '';
  if (g.locked) return 'One of the locked lines was changed. Reset puts them back; your other lines go too.';
  if (g.variant) {
    const at = `It works for the values shown. With data set ${g.variant.n} of ${g.variant.of}, `;
    if (g.error) return `${at}Python stopped with ${/^[AEIOU]/.test(g.error.type) ? 'an' : 'a'} ${g.error.type}.`;
    if (g.failed) return `${at}one check did not pass: ${g.failed.name}.`;
    return `${at}line ${g.diff.line} of the output is different. If your lines use the numbers from the locked lines instead of their names, that could be why.`;
  }
  if (g.error) return g.error.type === 'Timeout' ? 'It took too long, so it could not be checked.' : `Python stopped with ${/^[AEIOU]/.test(g.error.type) ? 'an' : 'a'} ${g.error.type}${g.error.line ? ` on line ${g.error.line} of your program` : ''}. The last line of the message says what went wrong.`;
  if (g.diff) {
    const d = g.diff;
    if (d.got == null) return `Nearly. Line ${d.line} is missing from the output.`;
    if (d.expected == null) return `Nearly. Line ${d.line} is extra: the check expects ${d.line - 1} line${d.line === 2 ? '' : 's'}.`;
    return `Not yet. Line ${d.line} of the output is different.`;
  }
  if (g.failed) return `Not yet. One check did not pass: ${g.failed.name}.`;
  return 'Not yet.';
}

// The traceback as Python prints it, split so the page can emphasise its last line (the error and its message).
export function tracebackParts(error) {
  const t = String(error?.traceback || '').replace(/\n+$/, '');
  if (!t) return error ? { head: '', last: `${error.type}${error.message ? `: ${error.message}` : ''}` } : { head: '', last: '' };
  const at = t.lastIndexOf('\n');
  return at < 0 ? { head: '', last: t } : { head: t.slice(0, at + 1), last: t.slice(at + 1) };
}

// ── the learner's saved state ───────────────────────────────────────────────────────────────────────────────────────
// { code, s: idle · ran · wrong · right, runs, fails, hints (how many are open), late (failed runs since the last
// hint opened), sol (the solution is open) }. Saved with the learner's place in the lesson; it comes back only onto
// the same cell (the signature covers the starter and the check), and a value of the wrong shape never reaches the page.
export const freshCell = (block) => ({ code: String(block?.code ?? ''), s: 'idle', runs: 0, fails: 0, hints: 0, late: 0, sol: false });
const nat = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
// A saved cell comes back only onto the same content: its starter, its check, whether it can be written in.
export const cellSig = (b) => hashOf({ code: b.code, check: b.check ?? null, readonly: !!b.readonly });
export function cleanCell(block, rec) {
  if (!isCell(block) || !rec || typeof rec !== 'object' || Array.isArray(rec)) return null;
  if (!['idle', 'ran', 'wrong', 'right'].includes(rec.s) || typeof rec.code !== 'string') return null;
  const s = rec.s === 'right' && !hasCheck(block) ? 'ran' : rec.s === 'wrong' && !hasCheck(block) ? 'ran' : rec.s;
  return {
    code: block.readonly ? String(block.code ?? '') : rec.code,
    s, runs: nat(rec.runs), fails: nat(rec.fails),
    hints: Math.min(nat(rec.hints), (block.hints || []).length), late: nat(rec.late), sol: rec.sol === true && !!block.solution,
    ...(Array.isArray(rec.held) ? { held: rec.held.filter((x) => typeof x === 'string') } : {}), // steps with once, done
  };
}
// After a run: the next state. `g` is gradeCell's verdict.
export function afterRun(block, rec, g) {
  const r = { ...rec, runs: rec.runs + 1 };
  if (g.part) return { ...r, s: rec.s === 'idle' ? 'ran' : rec.s }; // a `once` step done: not a failed try
  if (g.passed === true) return { ...r, s: 'right' };
  if (g.passed === false) {
    const all = rec.hints >= (block.hints || []).length;
    return { ...r, s: rec.s === 'right' ? 'right' : 'wrong', fails: rec.fails + 1, late: all ? rec.late + 1 : rec.late };
  }
  return { ...r, s: rec.s === 'idle' ? 'ran' : rec.s };
}
// The solution opens once the check has passed, or once every hint is open and a run after the last one still failed
// (with no hints: after two failed runs).
export const solutionReady = (block, rec) => !!block?.solution && (rec.s === 'right' || ((block.hints || []).length ? rec.hints >= block.hints.length && rec.late >= 1 : rec.fails >= 2));
// Tried: the cell ran at least once (the lesson's Continue stops reading "Skip this one").
export const cellTried = (rec) => !!rec && rec.runs > 0;

// ── text ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// What the learner reads before acting (the goal); code is not prose and does not count.
export const cellWords = (b) => words([b?.goal_md, b?.caption_md, ...(Array.isArray(b?.given) ? b.given.map((g) => g?.note_md) : [])].filter((x) => x != null).map(mdText).join(' '));
// Shown after acting: hints and the success line. Counted as feedback, as a turn's explanations are.
export const cellFeedbackWords = (b) => words([...(b?.hints || []), b?.success_md, ...(b?.check?.errors || []).map((e) => e.md)].filter((x) => x != null).map(mdText).join(' '));
// What the tutor and the critic read: the goal, the starter, what a right run prints, never the solution.
export function cellText(b) {
  const out = [`${b.readonly ? 'Code to run' : 'Code to edit and run'}${has(b.goal_md) ? `: ${mdText(b.goal_md)}` : ''}`, ...givenText(b), `\`\`\`python\n${b.code ?? ''}\n\`\`\``];
  if (b.check?.output != null) out.push(`A right answer prints:\n\`\`\`\n${normOutput(b.check.output)}\n\`\`\``);
  for (const t of b.check?.tests || []) out.push(`Check: ${t.name}`);
  if (b.check?.typed) out.push(`At >>> the learner types: ${b.check.typed.join(' · ')}`);
  for (const e of b.check?.errors || []) out.push(`If Python stops with ${e.error}${e.has ? ` (${e.has})` : ''}, the learner is told: ${mdText(e.md)}`);
  if (variantsOf(b).length) out.push(`The check also runs it with ${variantsOf(b).length} other sets of values in the locked lines${valuesOnly(b) ? ', and compares the values its names hold with the solution\'s, not the printed text' : ''}.`);
  if (lockedLines(b).length) out.push(`Lines ${lockedLines(b).join(', ')} are locked (shaded): the learner cannot edit them.`);
  if (b.raises) out.push(`It ends with a ${b.raises}.`);
  return out.join('\n');
}

// What a `text` block is, and how it looks: app/core/codekind.js.
// "What it prints." says nothing the label "output" does not.
export const saysOnlyOutput = (caption) => /^\s*what it prints\s*[.:]?\s*$/i.test(String(caption || ''));
