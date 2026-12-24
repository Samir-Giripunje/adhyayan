// A practice task, a quick-check question or a test question as the desk shows it: its heading, the program that stands
// beside it, and his next move. Pure; tests/core/task.test.js.
import { shownCode } from './items.js';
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
// ── a task's heading is its job ── the sentence of the task that asks for something, when it can stand whole and makes
// sense alone; else what is to be made, by its name. Never a line cut off.
const SENTENCE = /(?:`[^`\n]*`|[^.!?`\n]|[.!?](?!["')*]*(?:\s|$)))+[.!?]?["')*]*/g;
const JOBS = 'write print mend fix make change add return give finish show turn build define rewrite replace complete count collect read raise move find list put set call open create save store send wrap split join sort pick work test check mark fill log match parse format total'.split(' ');
const ASKING = new RegExp(`^(?:(?:now|here)[, ]+|(?:in|under|using|with) [^,]{1,40}, )?(?:${JOBS.join('|')})\\b`, 'i');
const POINTS = /\bthat (line|one|class|function|script)\b|\b(it|its|them|they|their|this|these|those|he|she|him|his|her|the same|instead|too|also|as well|below|above|one of|such)\b/i;
const FILLER = new Set('the a an function script program line lines code file class method methods rest one two three first second each so and of to in on for with all both other new your nothing else comment comments need you more only what from usual differs prints print how as is be call mistake'.split(' '));
export const HEAD_MAX = 72;
const bareSigns = (text) => text.replace(/\*\*/g, '').replace(/`/g, '');
// can these words head the task: a job, short enough to stand whole, pointing at nothing said elsewhere, saying what
function heads(words) {
  if (!ASKING.test(words) || words.endsWith('?') || bareSigns(words).length > HEAD_MAX || (words.match(/`/g) || []).length % 2) return false;
  if (POINTS.test(words.replace(/`[^`]*`/g, ' '))) return false;
  const rest = words.replace(ASKING, '').replace(/`[^`]*`/g, ' `code` ').toLowerCase().match(/[a-z`_']+/g) || [];
  return rest.some((w) => !FILLER.has(w));
}
const proseOf = (md) => String(md || '').replace(/```[\s\S]*?(```|$)/g, '\n\n').replace(/^\s*(\||>|#|[-*] |\d+\. ).*$/gm, '\n').trim();
// → { words, said }   said: the whole sentence they are, when they are a whole one
function jobSaid(item) {
  const all = proseOf(item.prompt_md).match(SENTENCE)?.map((x) => x.trim()) || [];
  const trimmed = (x) => x.replace(/\*\*/g, '').replace(/[.:!]+$/, '');
  // in the order of the text; a long sentence may open with the job: "Write `cheapest(names, prices)`: the name with …"
  for (const said of all) {
    if (heads(trimmed(said))) return { words: trimmed(said), said };
    const first = trimmed(said.split(/(?::|;|,? (?:so|and then|then|which|where|using|with|that (?=shows|prints|gives))\b)(?=(?:[^`]*`[^`]*`)*[^`]*$)/)[0].trim());
    if (first !== trimmed(said) && heads(first)) return { words: first, said: null };
  }
  if (toMend(item)) for (const said of all) { const words = trimmed(said); if (/^(The \w+( \w+)?|`[^`]+`) should /.test(words) && bareSigns(words).length <= HEAD_MAX && !POINTS.test(words.replace(/`[^`]*`/g, ' '))) return { words, said }; }
  return null;
}
// what is to be made, by the name the starter or the checks ask for
const STUB = /^(pass|\.\.\.|return( (None|0|""|''|\[\]|\{\}|True|False|\w+(\[0\])?))?)$/;
function madeName(item) {
  const code = String(item.code ?? '');
  const tests = (item.tests?.visible || []).map((t) => t.code || '').join('\n');
  const md = String(item.prompt_md || '');
  const own = (n) => !/^(_|test_|main$|print$)/.test(n);
  const defs = [...code.matchAll(/^(?:async\s+)?(def|class)\s+(\w+).*((?:\n(?:[ \t]+.*|[ \t]*)$)*)/gm)].map((m) => ({ kind: m[1], name: m[2], body: m[3] })).filter((d) => own(d.name));
  const stub = (d) => { const lines = d.body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('"')); return !lines.length || (lines.length === 1 && STUB.test(lines[0])); };
  const called = (n) => new RegExp(`\\b${n}\\b`).test(tests);
  const named = (n) => new RegExp(`\`${n}\\b`).test(md);
  const asked = [...md.matchAll(/`([A-Za-z_]\w*)\(/g)].map((m) => m[1]).find((n) => own(n) && called(n) && !defs.some((d) => d.name === n));
  const calls = (d) => (d.kind === 'class' ? d.name : `${d.name}()`);
  const empty = defs.find((x) => stub(x) && named(x.name)) || defs.find((x) => stub(x) && called(x.name)) || defs.find(stub);
  if (empty) return { name: calls(empty), fresh: true };
  if (asked) return { name: `${asked}()`, fresh: true };
  const old = defs.find((x) => named(x.name) && called(x.name)) || defs.find((x) => named(x.name)) || defs.find((x) => called(x.name)) || defs[0];
  if (old) return { name: calls(old), fresh: false };
  const set = [...code.matchAll(/^[ \t]*([A-Za-z_]\w*)\s*=(?!=)(.*)$/gm)].map((m) => ({ name: m[1], rest: m[2] })).filter((v) => new RegExp(`\`${v.name}\``).test(md));
  const empty_ = set.find((v) => /#.*(replace|your)|^\s*("\?"|None|0|""|\[\]|\{\}|False)\s*(#.*)?$/i.test(v.rest));
  const target = empty_ || set.at(-1);
  return target ? { name: target.name, fresh: false, value: true } : null;
}
const toMend = (item) => item.kind === 'debug' || /\b([Mm]end|Fix)\b/.test(proseOf(item.prompt_md));
export function jobOf(item) {
  const found = jobSaid(item);
  const mend = toMend(item);
  if (found) return { words: `${mend && !/^(mend|fix|write|change)\b/i.test(found.words) ? 'Mend: ' : ''}${found.words}`, said: found.said, from: 'words' };
  const made = madeName(item);
  if (made) return { words: `${mend ? 'Mend' : made.fresh ? 'Write' : made.value ? 'Work out' : 'Finish'} \`${made.name}\``, said: null, from: 'name' };
  return { words: `${mend ? 'Mend' : bare(item.code) ? 'Finish' : 'Write'} ${item.file || 'the script'}`, said: null, from: 'file' };
}
// The heading: the author's own title when there is one, else what he is to do.
export function taskTitle(item) {
  if (item.title) return item.title;
  if (isProgram(item)) return jobOf(item).words;
  if (item.kind === 'predict_output') return /print|output|show|display/i.test(item.prompt_md || '') ? 'What does it print?' : 'What comes out?';
  return ASK[item.kind] || 'Your turn';
}
// What stands under that heading: the task's words, without the opening sentence the heading already says whole.
export function taskBody(item) {
  const md = String(item.prompt_md || '');
  const said = !item.title && isProgram(item) && jobOf(item).said;
  if (!said || !md.trimStart().startsWith(said)) return md;
  return md.trimStart().slice(said.length).trim() || md;
}
// Rows of a list: two tasks of one lesson headed alike are told apart by the sentence each opens with.
export function rowTitles(items, title = (x) => askedIn(x)) {
  const rows = items.map(title);
  return rows.map((row, i) => {
    if (rows.indexOf(row) === rows.lastIndexOf(row)) return row;
    const opens = taskWords({ prompt_md: items[i].prompt_md?.replace(/`/g, '\u0001') }).replace(/\u0001/g, '`').replace(/[.:]$/, '');
    // two questions that ask alike are told apart by how they open, which comes first: a narrow list cuts the end
    if (!isProgram(items[i])) return row.startsWith(opens) ? row : `${opens}. ${row}`;
    return opens.startsWith(row) ? opens : `${row} · ${opens}`;
  });
}
// A short question is its own heading: nothing is said twice, and nothing stands over it that says less.
export const asHeading = (md) => { const t = String(md || '').trim(); return t.length <= 130 && !/\n|```|^[-*|#>]/.test(t) ? t : null; };
// The learner's own question as the heading, when the words end in one that can be read before the rest of them:
// { head, rest } (rest: the words left to stand under it). A short prompt is all heading. head null: the words keep their
// order and no big heading is made up over them ("Which one?" says nothing).
const TAIL = /(?:^|[.!?:]["')*”’]*\s+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?![\s"'”’)*]|$))+\?)[ \t]*$/;
// (the same, taking a full stop before a quotation mark as part of the sentence: for a question that needs the quotation)
const QUOTING = /(?:^|[.!?:]["')*]?\s+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?=\S))+\?)[ \t]*$/;
const ASKS_QUOTING = /(?:^|[.!?]["')*]?[ \t]+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?=\S))+\?)(?=\s|$)/g;
const paired = (x) => (x.match(/"/g) || []).length % 2 === 0 && (x.match(/“/g) || []).length === (x.match(/”/g) || []).length;
const ASKS = /(?:^|[.!?]["')*”’]*[ \t]+|\n\n)((?:`[^`\n]*`|[^.!?`\n]|[.](?![\s"'”’)*]|$))+\?)(?=\s|$)/g;
// Words that point back at something said before. A heading is read first, so a question that leans on them cannot be one.
const LEANS = /\b(it|its|they|them|their|this|these|those|that|then|here|so|same|either|neither|instead|else|other|both|he|she|his|her|him)\b|\bthe (two|three|first|second|third|rest|step|one|last one)\b|\b(which can|(which|this|that|last|without|with|for|of|to|need|needs|has|have|add|use) one\?)|\bnow\b/;
// The same words where they point at nothing outside the question: these are taken out before LEANS looks.
const ORDINARY = [
  /\bso that\b/g,
  // "the server that holds the key", "a check that never runs": not "does that", "at that count", "stops that"
  /\b(?!(?:do|does|did|is|are|was|at|in|on|of|for|with|to|from|by|about|after|before|and|or|but|if|when|why|what|how|stop|stops|fix|fixes|make|makes|cause|causes)\b)[\w'-]+,? that (?=(?:is|are|was|were|has|have|had|does|do|did|can|could|will|would|should|must|may|might|never|not|also|still|only|already|always|the|a|an|no|every|each|you|we|code|[a-z]+(?:s|ed))\b)/g,
  /(?<=\bhow (?:many|much|long|big)\b[^,?]*)\b(?:is|are) that\b/g, // "How many requests a second is that at the peak?"
  /\bthe first (?=(?!one\b)[a-z0-9_])/g, // "the first byte"; "the second place" is one the words have named
  /\b(?:at )?the same (?=instant\b|time\b|moment\b|[^?]*\b(?:as|under|and)\b)/g,
  /\bboth (?=(?:[\w'-]+ ){1,3}and\b)/g,
  /\beither (?=(?:[\w'-]+ ){1,4}or\b)/g,
  /\b(?:anything|anyone|everything|everyone|nothing|nobody|something|someone) else\b/g,
  /\b(?:each other|other than)\b|(?<!\b(?:the|what) )\bother(?= [a-z])/g,
  /(?<!\b(?:do|does|did|say|says|think) )\bso\b/g,
  /(?<=(?:,|\band) )then\b/g,
  /\bthis course(?:'s)?\b/g,
];
// "it" is the question's own thing when the question has named it: "… fix the program so that it prints 5?", "If a server dies, … its …"
const NAMED = [/(\b(?:a|an|the|each|every) [\w'-]+\b[^?]*\b(?:so that|when|if|before|after|while|until|because) (?:[\w'-]+ )??)(?:it|its|they)\b/, /(^(?:if|when) (?:a|an|the|each|every) [^,]*,[^?]*?)\b(?:it|its|they)\b/];
const EMPTY = new Set('which what who how why where when is are was were does do did will would should can could may the a an of in on to and or but now also one answer right true best correct happens happen print prints printed output show shows say says be you your has have had must if anything with choice reason fine helps happened added worth more what\'s'.split(' '));
const HOW_LONG = /\bin (?:(?:one|two|three|four|a few) (?:or (?:two|three|four) )?)?(?:sentences?|words)\b/g; // how to answer says nothing about what is asked
export function standsAlone(q) {
  const t = String(q).replace(/`[^`]*`/g, ' code ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  let own = NAMED.reduce((x, re) => x.replace(re, '$1 '), t);
  for (const re of ORDINARY) own = own.replace(re, ' ');
  // "now" is an ordinary word, except at the end, where it points at what has changed: "Which limit is reached first now?"
  if (!/\bnow\?$/.test(own)) own = own.replace(/\bnow\b/g, ' ');
  return !LEANS.test(own) && !/^(and|but|or|so|now|also)\b/.test(t) && (t.replace(HOW_LONG, ' ').match(/[a-z_']+/g) || []).filter((w) => !EMPTY.has(w)).length > 1;
}
// A question the words begin with is the heading, also with "this" in it: nothing stood before it. With a program beside
// them, "What does this print?" is one wherever it stands.
const FIRST = /^((?:`[^`\n]*`|[^.!?`\n]|[.](?![\s"'”’)*]|$))+\?)(?=\s|$)/;
const PRINTS = /(?:^|[.!?]["')*”’]*[ \t]+|\n\n)(What does (?:this(?: program| script| code)?|it) print\?)(?=\s|$)/;
const saysSomething = (q) => !/\bone\?$/.test(q) && (q.replace(/`[^`]*`/g, ' code ').toLowerCase().match(/[a-z_']+/g) || []).some((w) => !EMPTY.has(w));
// (only where it stood is closed up: the blank lines inside a program are its own)
function without(t, at, q) {
  const before = t.slice(0, at), after = t.slice(at + q.length).replace(/^[ \t]+/, '');
  return (/\n[ \t]*$/.test(before) && after.startsWith('\n') ? `${before.trimEnd()}\n\n${after.replace(/^\n+/, '')}` : before + after).trim();
}
export function headingOf(md, { beside = false } = {}) {
  const t = String(md || '').trim();
  const whole = asHeading(t);
  if (whole) return { head: whole, rest: '' };
  const first = FIRST.exec(t)?.[1];
  if (first && first.length <= 110 && paired(first) && !/^([-*|#>]|\d+\.)/.test(first) && saysSomething(first)) return { head: first, rest: t.slice(first.length).trim() };
  const prose = t.replace(/```[\s\S]*?(```|$)/g, (f) => ' '.repeat(f.length));
  const prints = (beside || /(^|\n)```(python|py)\b/.test(t)) && PRINTS.exec(prose); // (several programs stand beside it too)
  if (prints) return { head: prints[1], rest: without(t, prints.index + prints[0].indexOf(prints[1]), prints[1]) };
  const m = TAIL.exec(t);
  const q = m?.[1].trim();
  const fits = (x) => x && x.length <= 130 && !/^([-*|#>]|\d+\.)/.test(x) && standsAlone(x);
  const quoting = fits(q) ? q : QUOTING.exec(t)?.[1].trim(); // "A teammate says: "Add an NS record." What is the fix?" asks as one
  if (fits(q) || (quoting !== q && fits(quoting) && paired(quoting))) return { head: quoting, rest: t.slice(0, t.lastIndexOf(quoting)).trimEnd() };
  if (q) return { head: null, rest: t };
  // the question may come first, the program or what it printed after it: the last question in the text outside them
  let asked = [...prose.matchAll(ASKS)].at(-1);
  if (!asked || !fits(asked[1].trim())) {
    asked = [...prose.matchAll(ASKS_QUOTING)].at(-1);
    if (!asked || !fits(asked[1].trim()) || !paired(asked[1])) return { head: null, rest: t };
  }
  const at = asked.index + asked[0].indexOf(asked[1]);
  return { head: asked[1].trim(), rest: without(t, at, asked[1]) };
}
// the headings that name only the kind of question, which its choices show by themselves
export const saysNothing = (item) => !item.title && ['single', 'multi', 'case', 'pattern_id', 'assert_reason', 'predict_output'].includes(item.kind);
// The first words of a task, for the list of them.
export function taskWords(item) {
  const text = unmark(String(item.prompt_md || '').replace(/```[\s\S]*?(```|$)/g, ' ')).replace(/\s+/g, ' ').trim();
  return text.match(/(?:[^.!?]|[.!?](?!\s|$))+[.!?]?/)?.[0] || text;
}

// What a task asks, in one line: the sentence with the question in it, else the last one that is about the work and not about how to type it. Names in it stay code.
export function askedIn(item, max = 110) {
  if (item.title) return item.title;
  if (isProgram(item)) return taskTitle(item);
  const { md, code } = besideOf(item), tail = headingOf(md, { beside: !!code }), own = tail.rest ? tail.head : null; // (a short prompt that is all heading is cut to its question below)
  if (own && !own.includes('\n') && own.length <= max && standsAlone(own)) return own;
  const text = String(item.prompt_md || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*[|>#].*$/gm, ' ').replace(/^\s*\*\*[^*\n]+\*\*\s*$/gm, ' ') /* a name over a program */.replace(/`[^`]*`|\*\*/g, (m) => (m === '**' ? '' : m)).replace(/\s+/g, ' ').trim();
  const all = text.match(/(?:`[^`]*`|[^.!?`]|[.](?=\S))+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) || [];
  const q = all.findIndex((s) => s.endsWith('?'));
  let one = (q > 0 && all[q].length < 16 ? `${all[q - 1]} ${all[q]}` : all[q]) || all.findLast((s) => !/^(Type|Give|Write|Enter|Round|Answer|Use|Model)\b|^\(/.test(s)) || all[0] || taskWords(item); // ("Why?" alone says nothing)
  return one.replace(/:$/, '.'); // whole: a narrow list clips it by its own styles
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

// The name the words give the program, just before it or where they say what it is saved as: its tab carries that name.
export function fileNamed(item) {
  const md = String(item.prompt_md || ''), at = md.search(/(^|\n)```(python|py)\b/);
  const before = at < 0 ? md : md.slice(0, at);
  const saved = /\bsaved as `(\w+\.py)`/.exec(md)?.[1];
  const named = saved || [...before.matchAll(/(?:^|\n)[ \t]*`(\w+\.py)`[:.]?[ \t]*(?=\n|$)/g)].at(-1)?.[1];
  return named && !(item.given || []).some((g) => (g.name || g) === named) ? named : null;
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
