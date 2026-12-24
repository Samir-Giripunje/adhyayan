// A practice task, a quick-check question or a test question as the desk shows it: its heading, the program that stands
// beside it, and his next move. Pure; tests/core/task.test.js.
import { shownCode } from './items.js';
import { givenOf } from './given.js';
import { unmark } from './util.js';

export const isProgram = (item) => ['code', 'debug'].includes(item?.kind);
export const TASK_FILE = 'practice.py';
export const taskFile = (item) => item?.file || TASK_FILE;

// A check may read the program back by the name it ran under. Tasks without a file of their own ran as "<your code>",
// which this computer's Python cannot use as a file name; here they run as practice.py, and the check looks there.
export const forFile = (test) => ({ ...test, code: String(test.code).replace(/(['"])<your code>\1/g, '__file__') });

const bare = (code) => String(code ?? '').split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).length;
const ASK = {
  numeric: 'Work it out', estimate: 'About how much?', trace: 'Fill in the table', order: 'Put them in order', match: 'What belongs together?',
  multi: 'Which of these?', single: 'Which one?', case: 'Which is best?', pattern_id: 'Which pattern is it?', assert_reason: 'Two statements',
  complexity: 'How does it grow?', passage: 'Read, then answer', explain: 'In your own words', design: 'Design it',
};
// A task's own first sentence: what he is to make, in the author's words. A task to mend says that it is one.
const SENTENCE = /(?:`[^`\n]*`|[^.!?`\n]|[.!?](?!["')*]*(?:\s|$)))+[.!?]?["')*]*/;
export function firstWords(item) {
  const prose = String(item.prompt_md || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*[|>#].*$/gm, ' ').trim();
  const said = SENTENCE.exec(prose)?.[0].trim() || '';
  const mend = (item.kind === 'debug' || /\b(Mend|Fix)\b/.test(prose)) && !/^(mend|fix)\b/i.test(said) ? 'Mend: ' : '';
  return { said, mend, words: said.replace(/\*\*/g, '').replace(/[.:]$/, '') };
}
// a line of so many signs at most, cut at a word and never inside a name in code
const short = (text, max) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, text.lastIndexOf(' ', max));
  return `${(cut.match(/`/g) || []).length % 2 ? cut.slice(0, cut.lastIndexOf('`')).trimEnd() : cut} …`;
};
// The heading: the author's own title when there is one, else what he is to do: a task in its own first words.
export function taskTitle(item, max = 64) {
  if (item.title) return item.title;
  if (isProgram(item)) {
    const { mend, words } = firstWords(item);
    return words ? short(`${mend}${words}`, max) : `${item.kind === 'debug' ? 'Mend' : bare(item.code) ? 'Finish' : 'Write'} ${item.file || 'the script'}`;
  }
  if (item.kind === 'predict_output') return /print|output|show|display/i.test(item.prompt_md || '') ? 'What does it print?' : 'What comes out?';
  return ASK[item.kind] || 'Your turn';
}
// What stands under that heading: the task's words, without the sentence the heading already says whole.
export function taskBody(item) {
  const md = String(item.prompt_md || '');
  const { said, words } = firstWords(item);
  if (item.title || !said || !md.trimStart().startsWith(said) || taskTitle(item).endsWith('…') || !words) return md;
  return md.trimStart().slice(said.length).trim();
}
// A short question is its own heading: nothing is said twice, and nothing stands over it that says less.
export const asHeading = (md) => { const t = String(md || '').trim(); return t.length <= 130 && !/\n|```|^[-*|#>]/.test(t) ? t : null; };
// The learner's own question as the heading, when the words end in one that can be read before the rest of them:
// { head, rest } (rest: the words left to stand under it). A short prompt is all heading. head null: the words keep their
// order and no big heading is made up over them ("Which one?" says nothing).
const TAIL = /(?:^|[.!?:]["')*]?\s+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?=\S))+\?)[ \t]*$/;
const ASKS = /(?:^|[.!?]["')*]?[ \t]+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?=\S))+\?)(?=\s|$)/g;
const LEANS = /\b(it|its|they|them|their|this|these|those|that|then|here|so|same|instead|either|neither|else|other|both|he|she|his|her|him)\b|\bthe (two|three|first|second|third|rest|step|one|last one)\b|\b(now|which can|one\?)/i;
const EMPTY = new Set('which what who how why where when is are was were does do did will would should can could may the a an of in on to and or but now also one answer right true best correct happens happen print prints printed output show shows say says be you your has have had must if anything with choice reason fine helps happened added worth more'.split(' '));
export function standsAlone(q) {
  const t = String(q).replace(/`[^`]*`/g, ' code ').toLowerCase();
  return !LEANS.test(t) && !/^\s*(and|but|or|so|now|also)\b/.test(t) && (t.match(/[a-z_']+/g) || []).filter((w) => !EMPTY.has(w)).length > 1;
}
export function headingOf(md) {
  const t = String(md || '').trim();
  const whole = asHeading(t);
  if (whole) return { head: whole, rest: '' };
  const m = TAIL.exec(t);
  const q = m?.[1].trim();
  const fits = (x) => x && x.length <= 110 && !/^([-*|#>]|\d+\.)/.test(x) && standsAlone(x);
  if (fits(q)) return { head: q, rest: t.slice(0, t.lastIndexOf(q)).trimEnd() };
  if (q) return { head: null, rest: t };
  // the question may come first, the program or what it printed after it: the last question in the text outside them
  const prose = t.replace(/```[\s\S]*?(```|$)/g, (f) => ' '.repeat(f.length));
  const asked = [...prose.matchAll(ASKS)].at(-1);
  if (!asked || !fits(asked[1].trim())) return { head: null, rest: t };
  const at = asked.index + asked[0].indexOf(asked[1]);
  return { head: asked[1].trim(), rest: `${t.slice(0, at)}${t.slice(at + asked[1].length).replace(/^[ \t]+/, '')}`.replace(/\n{3,}/g, '\n\n').trim() };
}
// the headings that name only the kind of question, which its choices show by themselves
export const saysNothing = (item) => !item.title && ['single', 'multi', 'case', 'pattern_id', 'assert_reason', 'predict_output'].includes(item.kind);
// The first words of a task, for the list of them.
export function taskWords(item, max = 58) {
  const text = unmark(String(item.prompt_md || '').replace(/```[\s\S]*?(```|$)/g, ' ')).replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, text.lastIndexOf(' ', max))} …`;
}

// What a task asks, in one line: the sentence with the question in it, else the last one that is about the work and not about how to type it. Names in it stay code.
export function askedIn(item, max = 110) {
  if (item.title) return item.title;
  if (isProgram(item)) return taskTitle(item);
  const tail = headingOf(besideOf(item).md), own = tail.rest ? tail.head : null; // (a short prompt that is all heading is cut to its question below)
  if (own && !own.includes('\n') && own.length <= max && standsAlone(own)) return own;
  const text = String(item.prompt_md || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*[|>#].*$/gm, ' ').replace(/^\s*\*\*[^*\n]+\*\*\s*$/gm, ' ') /* a name over a program */.replace(/`[^`]*`|\*\*/g, (m) => (m === '**' ? '' : m)).replace(/\s+/g, ' ').trim();
  const all = text.match(/(?:`[^`]*`|[^.!?`]|[.](?=\S))+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) || [];
  const q = all.findIndex((s) => s.endsWith('?'));
  let one = (q > 0 && all[q].length < 16 ? `${all[q - 1]} ${all[q]}` : all[q]) || all.findLast((s) => !/^(Type|Give|Write|Enter|Round|Answer|Use|Model)\b|^\(/.test(s)) || all[0] || taskWords(item); // ("Why?" alone says nothing)
  if (q >= 0 && !standsAlone(one)) one = all[0]; // a question that leans on what came before it: the opening words
  if (one.length <= max) return one.replace(/:$/, '.');
  const cut = one.slice(0, one.lastIndexOf(' ', max));
  return `${(cut.match(/`/g) || []).length % 2 ? cut.slice(0, cut.lastIndexOf('`')).trimEnd() : cut} …`;
}

// The one program a question is about stands on the desk, beside the words, as every program does; the words keep the
// rest. A question that shows several, or a piece that is not a whole program, keeps them among its words.
//   → { md, code }   code: null when nothing goes to the desk
const trimmed = (code) => (code ? String(code).replace(/\s+$/, '') : null);
const FENCE = /(^|\n)```(?:python|py)[^\n]*\n([\s\S]*?)\n?```[ \t]*(?=\n|$)/g;
export function besideOf(item) {
  const md = String(item.prompt_md || '');
  if (isProgram(item)) return { md, code: null };
  const own = trimmed(shownCode(item));
  const inside = [...md.matchAll(FENCE)];
  if (own) return inside.length ? { md, code: null, below: own } : { md, code: own };
  const code = inside.length === 1 ? trimmed(inside[0][2]) : null;
  if (!code || /^\s/.test(code) || />>>|^\s*\.\.\.\s*$/m.test(code)) return { md, code: null };
  const [all, lead] = inside[0];
  const at = inside[0].index;
  const before = md.slice(0, at).trimEnd().replace(/:$/, ', on the right.');
  return { md: `${before}${lead}\n${md.slice(at + all.length).trimStart()}`.trim(), code };
}

// ── his next move ── (the same words as app/core/move.js, for a page without steps)
// A program: changed, stale, running, checking, how, fresh as there; right: every case is.
export function taskMove(f) {
  if (f.waiting) return 'type';
  if (f.running) return 'run';
  if (f.checking) return 'wait';
  if (f.how === 'error' && f.fresh && !f.stale) return 'line';
  if (f.right) return 'next';
  if (f.how === 'error' && !f.stale) return 'line';
  if (!f.changed) return 'edit';
  return f.how && !f.stale && f.how !== 'broken' && f.how !== 'ended' ? 'edit' : 'run';
}
export const questionMove = ({ answered, ready }) => (answered ? 'next' : ready ? 'answer' : 'guess');

// One line of "Your answers" at the end of a practice. was: { correct, mended, tried, written }
//   correct: at the first go · mended: put right later in the same sitting · correct null: he compared it himself
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const answersName = (n) => (n === 1 ? 'Your answer' : `Your ${(COUNTS[n] || String(n)).toLowerCase()} answers`);
export function answerRow(item, was) {
  const title = askedIn(item);
  const code = isProgram(item);
  if (was?.written) return { id: item.id, is: 'wait', title, say: 'You compared it with a good answer yourself.' };
  if (!was || was.correct == null) return { id: item.id, is: 'wait', title, say: code ? 'Left for later. It comes back in a later practice.' : 'Not answered.' };
  if (was.correct) return { id: item.id, is: 'ok', title, say: code ? 'Your program is right with every set of values.' : 'Right the first time.' };
  if (was.mended) return { id: item.id, is: 'ok', title, say: 'Not at the first go, then right.' };
  return { id: item.id, is: 'ne', title, say: 'Not yet. It comes back in a later practice.' };
}

export const hasGiven = (item) => givenOf(item).length > 0;
// The program of a good answer, and what is said about it.
export function solutionParts(item) {
  const md = String(item?.solution_md || '');
  const m = [...md.matchAll(FENCE)][0];
  if (!m) return { code: null, says: md };
  const after = md.slice(m.index + m[0].length).trim();
  return { code: m[2], says: `${md.slice(0, m.index).trimEnd().replace(/:$/, '.')}\n\n${after}`.trim() };
}
const squeeze = (code) => String(code ?? '').split('\n').map((l) => l.replace(/#.*$/, '').replace(/\s+/g, '').replace(/'/g, '"')).filter(Boolean).join('\n');
export const sameProgram = (a, b) => !!a && !!b && squeeze(a) === squeeze(b);
