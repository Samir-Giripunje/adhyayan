// A code cell: Python the learner reads, edits and runs inside a flow lesson step (the step's block, type
// "code_cell"). Pure: the gate the Referee runs, the check that compares a run with what the lesson expects, the
// saved state made to fit the cell as it is now, and the words the tutor and the word caps read. The page
// (app/views/cell.js) runs the code with the Pyodide runner practice code items use (app/runner.js); the Referee runs
// every cell with real Python before a lesson is saved (tools/stock-check.mjs, lessonCellJobs).
//
// { type: "code_cell", id: "cc-<slug>", lang: "python", code (the starter), file? (the name a traceback shows, default
//   main.py), goal_md?, readonly?, raises?,
//   check?: { output?, tests?: [{ id, name, code, fail_md? }] }, hints?: [md], solution?, success_md?, caption_md? }
// A readonly cell is an example to run; it has no check, hints or solution. `raises` names the exception the starter
// is meant to end with (a traceback to read); otherwise the starter of a readonly cell must run cleanly.
import { words, mdText, FLOW_CAPS } from './lesson.js';
import { normOutput } from './turn.js';

export const CELL_ID = /^cc-[a-z0-9-]+$/;
export const CELL_FILE = /^[a-z][a-z0-9_]{0,30}\.py$/;
export const DEFAULT_FILE = 'main.py';
export const cellFile = (b) => (CELL_FILE.test(String(b?.file || '')) ? b.file : DEFAULT_FILE);
const TEST_ID = /^[a-z0-9][a-z0-9_-]*$/;
const EXC = /^[A-Z][A-Za-z0-9]*$/;
const has = (x) => mdText(x).trim().length > 0;
const lines = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
const inRange = (n, [lo, hi]) => n >= lo && n <= hi;
const range = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

export const isCell = (b) => b?.type === 'code_cell';
export const hasCheck = (b) => !!b?.check && (b.check.output != null || (b.check.tests || []).length > 0);
// A cell the learner has to make pass: it is a thing to do, like a turn.
export const isTask = (b) => isCell(b) && !b.readonly && hasCheck(b);

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function cellIssues(block) {
  const C = FLOW_CAPS;
  const where = `code cell ${block?.id || '?'}`;
  const out = [];
  const bad = (m) => out.push(`${where}: ${m}`);
  if (!isCell(block)) return [`${where}: not a code_cell block`];
  if (!CELL_ID.test(String(block.id || ''))) bad('id must look like cc-<slug>');
  if (block.lang !== 'python') bad(`lang "${block.lang}" (only python runs in the app)`);
  if (block.file != null && !CELL_FILE.test(String(block.file))) bad(`file "${block.file}" is not a plain Python file name (report.py, totals.py)`);
  const code = String(block.code ?? '');
  if (!code.trim()) bad('no code: the starter the learner sees');
  else if (lines(code).length > C.cell_lines) bad(`code is ${lines(code).length} lines (at most ${C.cell_lines}): a cell is one small idea`);
  if (lines(code).some((l) => l.length > C.cell_width)) bad(`a line is over ${C.cell_width} characters: it scrolls sideways on a phone; break it`);
  if (has(block.goal_md) && words(block.goal_md) > C.cell_goal) bad(`goal is ${words(block.goal_md)} words (at most ${C.cell_goal})`);
  if (has(block.success_md) && words(block.success_md) > C.cell_goal) bad(`success_md is ${words(block.success_md)} words (at most ${C.cell_goal})`);
  if (block.raises != null && !EXC.test(String(block.raises))) bad(`raises "${block.raises}" is not an exception name (KeyError, ZeroDivisionError…)`);
  const hints = block.hints || [];
  if (block.readonly) {
    for (const k of ['check', 'hints', 'solution', 'success_md']) if (block[k] != null) bad(`a readonly cell is an example to run: it has no ${k}`);
    return out;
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
    }
    if (!String(block.solution ?? '').trim()) bad('a check needs a solution: the code the Referee runs to prove the check can pass (the learner sees it after the hints)');
    if (block.raises != null) bad('raises is for a readonly cell or one with no check: a cell with a check must run cleanly when solved');
  } else if (block.solution != null) bad('a solution with no check: say what a right answer prints (check.output) or add tests');
  if (block.hints != null) {
    if (!inRange(hints.length, C.cell_hints)) bad(`${hints.length} hints (${range(C.cell_hints)})`);
    hints.forEach((h, i) => { if (!has(h)) bad(`hint ${i + 1} is empty`); else if (words(h) > C.cell_hint) bad(`hint ${i + 1} is ${words(h)} words (at most ${C.cell_hint})`); });
    if (!hasCheck(block)) bad('hints with no check: the learner cannot tell when they are done');
  }
  if (block.solution != null && normOutput(block.solution) === normOutput(code)) bad('the solution is the starter: there is nothing to change');
  return [...new Set(out)];
}

// ── checking a run ──────────────────────────────────────────────────────────────────────────────────────────────────
// The first line where two outputs differ (1-based), after dropping trailing spaces on each line and the final newline
// print() adds. "(nothing)" stands for a line one side does not have.
export function firstDiff(expected, got) {
  const a = normOutput(expected).split('\n'), b = normOutput(got).split('\n');
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return { line: i + 1, expected: a[i] ?? null, got: b[i] ?? null };
  return null;
}

// A run of the runner ({ stdout, error, tests: [{ id, passed, message }] }) against the cell's check:
// { passed, error, diff, failed (the first failing test as authored), missing (tests that did not run) }.
// A cell with no check never passes or fails: it only ran.
export function gradeCell(block, run) {
  const r = run || {};
  if (!hasCheck(block)) return { passed: null, error: r.error || null, diff: null, failed: null };
  if (r.error) return { passed: false, error: r.error, diff: null, failed: null };
  const ck = block.check;
  const diff = ck.output != null ? firstDiff(ck.output, r.stdout || '') : null;
  let failed = null;
  for (const t of ck.tests || []) {
    const x = (r.tests || []).find((y) => y.id === t.id);
    if (!x || !x.passed) { failed = { ...t, message: x?.message || 'it did not run' }; break; }
  }
  return { passed: !diff && !failed, error: null, diff, failed };
}

// What a failed check says: kind, specific, and never the answer.
export function failLine(g) {
  if (!g || g.passed !== false) return '';
  if (g.error) return g.error.type === 'Timeout' ? 'It ran for too long and was stopped. Is there a loop that never ends?' : `Python stopped with ${/^[AEIOU]/.test(g.error.type) ? 'an' : 'a'} ${g.error.type}. The last line of the message says what went wrong.`;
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
export function cleanCell(block, rec) {
  if (!isCell(block) || !rec || typeof rec !== 'object' || Array.isArray(rec)) return null;
  if (!['idle', 'ran', 'wrong', 'right'].includes(rec.s) || typeof rec.code !== 'string') return null;
  const s = rec.s === 'right' && !hasCheck(block) ? 'ran' : rec.s === 'wrong' && !hasCheck(block) ? 'ran' : rec.s;
  return {
    code: block.readonly ? String(block.code ?? '') : rec.code,
    s, runs: nat(rec.runs), fails: nat(rec.fails),
    hints: Math.min(nat(rec.hints), (block.hints || []).length), late: nat(rec.late), sol: rec.sol === true && !!block.solution,
  };
}
// After a run: the next state. `g` is gradeCell's verdict.
export function afterRun(block, rec, g) {
  const r = { ...rec, runs: rec.runs + 1 };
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
export const cellWords = (b) => words([b?.goal_md, b?.caption_md].filter((x) => x != null).map(mdText).join(' '));
// Shown after acting: hints and the success line. Counted as feedback, as a turn's explanations are.
export const cellFeedbackWords = (b) => words([...(b?.hints || []), b?.success_md].filter((x) => x != null).map(mdText).join(' '));
// What the tutor and the critic read: the goal, the starter, what a right run prints, never the solution.
export function cellText(b) {
  const out = [`${b.readonly ? 'Code to run' : 'Code to edit and run'}${has(b.goal_md) ? `: ${mdText(b.goal_md)}` : ''}`, `\`\`\`python\n${b.code ?? ''}\n\`\`\``];
  if (b.check?.output != null) out.push(`A right answer prints:\n\`\`\`\n${normOutput(b.check.output)}\n\`\`\``);
  for (const t of b.check?.tests || []) out.push(`Check: ${t.name}`);
  if (b.raises) out.push(`It ends with a ${b.raises}.`);
  return out.join('\n');
}
