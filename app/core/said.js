// The sentence over a result, in two parts: a headline and one line more. The words are app/core/result.js's; here they
// are only split, and shortened where a long program would make them a list of numbers.
// (play.saw: the lines that stood on the page when he pressed Stop)
//   → { is, head, line?, more, md? }    is: idle | wait | run | ok | stop | bad      line: the number in the headline
// md: more, in the lesson's own words (Markdown). What a check found is said by judged() below.
import { sentence } from './result.js';
import { stoppedIn, testSays, tracebackParts, checkStopped, checkSaid } from './cell.js';
import { insideOf, caughtUp } from './run-record.js';

const big = (n) => n.toLocaleString('en-US');
const lines = (n) => `${big(n)} line${n === 1 ? '' : 's'}`;

const LONG = 'It has been running for more than ten seconds. A long job does that, and so does a loop that never ends. Stop ends it, and nothing is lost.';
const ENDLESS = /^\s*while\s*\(?\s*(True|1)\s*\)?\s*:/;

// (stale: he typed in the program since that run; 'file': only in another file that lies beside it)
export function said({ play, stale, idle, loop }) {
  if (!play) return { is: 'idle', head: 'Nothing has run yet', more: idle || '' };
  const { rec } = play;
  if (stale && play.arrived) return { is: 'wait', head: stale === 'file' ? 'You have changed another file' : 'You have changed the program', more: 'Run it again to see what it does now.' };
  if (!play.arrived) {
    if (!rec.began) return { is: 'run', head: 'Getting Python ready', more: 'Only the first run waits for this. Your program starts by itself.' };
    if (rec.waiting && caughtUp(play)) return { is: 'run', head: 'It is waiting for you', more: 'Type your answer below, and press Enter.' };
    if (rec.paused && caughtUp(play)) return { is: 'run', head: `It printed ${lines(rec.paused.lines)}, so we paused it`, more: 'It is still going. Press Stop, or let it go on.', pause: true };
    if (loop) return { is: 'run', head: play.printed ? `${lines(play.printed)}, and still going` : 'Still going', more: ENDLESS.test(String(rec.code).split('\n')[loop.from - 1] || '') ? 'It will not stop by itself. Press Stop.' : rec.long ? LONG : 'Press Stop when you have seen enough.' };
    return { is: 'run', head: play.now ? `Running line ${play.now}` : 'Running', more: rec.long ? LONG : '' };
  }
  const e = rec.end;
  const [head, ...rest] = sentence(e, { code: rec.code, mine: rec.mine }).split(/(?<=\.) /);
  const out = { is: { done: 'ok', stopped: 'stop' }[e.how] || 'bad', head: head.replace(/\.$/, ''), more: rest.join(' '), line: e.how === 'error' ? e.error?.line || null : null };
  if (e.how === 'stopped') out.more = [out.more, e.why === 'user' ? printedBy(play) : ''].filter(Boolean).join(' ');
  const inside = e.how === 'error' && !e.error.unread && insideOf(e.error.traceback);
  if (inside) {
    // in a function: which one, and who called it; "lines 1 to 9, 14 to 22 … ran" helps nobody here
    out.head = `Python stopped at line ${e.error.line}`;
    out.inside = inside;
    out.more = [e.error.from && e.error.from !== e.error.line ? `called from line ${e.error.from}` : '', play.printed ? `${lines(play.printed)} had been printed by then` : 'nothing had been printed yet'];
  }
  return out;
}

// How much it had printed when he stopped it. The page shows a loop slowly enough to follow, and Python does not wait for
// the page: where the two numbers are far apart, that is said, or the second one looks like a mistake.
function printedBy({ printed, saw }) {
  if (!printed) return '';
  return saw && printed > saw * 1.5 + 20 ? `You had seen ${lines(saw)} of it. Python is much faster than this page can show: it had already printed ${big(printed)}.` : `It had printed ${lines(printed)}.`;
}

// ── what the lesson says about a run it has looked at ──────────────────────────────────────────────────────────────
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const agreeing = (n) => (n === 1 ? 'The line agrees' : n === 2 ? 'Both lines agree' : `All ${COUNT[n] || n} lines agree`);

// It was tried again with other values in the grey lines. What he can do with that, without the word "data set".
function otherValues(g) {
  const at = 'We put other values in the grey lines and ran it again.';
  if (g.error) return `${at} Python stopped.`;
  if (g.failed) return `${at} One thing did not hold: ${g.failed.name}.`;
  return `${at} Line ${g.diff.line} came out different from what it should be. If you typed a number that a name already holds, use the name.`;
}

// g: gradeCell's verdict (app/core/cell.js). rows: compareOutput's rows, when the screen says what should be printed.
// → { is, head, md, data?, python? }, or null while nothing is known.  data: the other values it was tried with
export function judged({ g, rows = null, block }) {
  if (!g || g.passed == null || (g.error && !g.variant)) return null;
  if (g.passed) return { is: 'ok', head: rows ? agreeing(rows.length) : 'It does what it should', md: block.success_md || '' };
  if (g.part) return { is: 'ok', head: 'That part is done', md: '' }; // a step with `once`; the next one is named under it
  if (g.locked) return { is: 'wait', head: 'One of the grey lines was changed', md: 'They are given, and the rest of the program needs them as they were. **Start over** puts them back.' };
  if (g.variant) return { is: 'wait', head: 'It works for these values, not yet for others', md: otherValues(g), data: g.variant.lines, python: g.error ? tracebackParts(g.error).last : null };
  const inCheck = checkStopped(g.failed);
  // the author's sentence also stands when the check stopped on an error: beside Python's own words, never in their place
  const own = !g.failed ? '' : inCheck ? g.failed.fail_md || checkSaid(g.failed) : !stoppedIn(g.failed) ? g.failed.fail_md || testSays(g.failed.message) : g.note || g.failed.fail_md || '';
  const python = g.failed?.raised && !inCheck ? tracebackParts(g.failed.raised).last : null;
  if (g.diff) {
    const { line, expected, got } = g.diff;
    const which = NTH[line] ? `The ${NTH[line]} line` : `Line ${line}`;
    const head = got == null || (!got.trim() && expected?.trim()) ? `${which} is not there yet` : expected == null ? `${which} is one too many`
      : expected.startsWith(got.trimEnd()) ? `${which} is not finished yet` : `${which} is different`;
    return { is: 'wait', head, md: own, python };
  }
  return { is: 'wait', head: rows ? `${agreeing(rows.length)}, but the job is not done yet` : 'Not there yet', md: own || (python ? `Tried with a check, *${g.failed.name}*, Python stopped.` : `Still missing: ${g.failed.name}.`), python };
}
