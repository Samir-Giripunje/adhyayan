// "Try it" tasks: the pure rules shared by the app, the bridge and the tools (no DOM, no storage, no Python).
// Formats, the deterministic gates a written or design task passes before it is saved, the check of an AI judge's
// verdicts against the learner's own words, the done rule from events, and the code task's graded events.
import { activityOf } from './sections.js';

export const FORMATS = ['code', 'written', 'design'];
export const FITS = ['none', ...FORMATS];
export const VERDICTS = ['pass', 'revise', 'uncertain'];
export const RUBRIC = { written: [3, 5], design: [3, 6] };
export const BASE_MINUTES = { code: 20, written: 12, design: 18 };
export const MINUTES = [10, 25];
export const FORMAT_WORD = { code: 'Code task', written: 'Written answer', design: 'Design question' };
export const TITLE = { code: 'Try it: write the code', written: 'Try it: explain it in your own words', design: 'Try it: design it' };

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const minutesFor = (format, kcs = 0) => clamp((BASE_MINUTES[format] || 15) + 2 * Math.max(0, kcs - 3), ...MINUTES);

// Verbatim-quote test: whitespace runs, curly quotes and dashes are normalised; nothing else is.
const norm = (s) => String(s ?? '').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
export const quoteIn = (quote, text) => { const q = norm(quote); return q.length >= 3 && norm(text).includes(q); };

const STOP = new Set(['about', 'after', 'also', 'answer', 'because', 'before', 'being', 'between', 'both', 'each', 'explain', 'explains', 'from', 'have', 'into', 'more', 'must', 'names', 'only', 'other', 'should', 'some', 'states', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your', 'gives', 'says', 'shows', 'uses', 'using', 'least', 'does', 'make', 'makes', 'right', 'correct', 'clearly', 'learner', 'answer', 'reason', 'reasons']);
const stems = (s) => [...new Set((String(s).toLowerCase().match(/[a-z0-9][a-z0-9_-]{3,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)))];
const jaccard = (a, b) => { const B = new Set(b); const n = a.filter((x) => B.has(x)).length; return n / (a.length + b.length - n || 1); };
const mdText = (x) => (Array.isArray(x) ? x.join('\n\n') : String(x ?? ''));

// Does the model answer address this criterion? At least a third of the criterion's key words (5-letter stems) occur in it.
export function covers(criterion, text) {
  const keys = stems(criterion);
  const have = new Set(stems(text));
  const hits = keys.filter((k) => have.has(k)).length;
  return keys.length > 0 && hits >= Math.max(1, Math.ceil(keys.length / 3));
}

// Deterministic gates for a written or design task (a code task's Python run is in tools/tryit.mjs). [] when it passes.
export function tryitProblems(section) {
  const b = section.brief || {}, t = section.tryit;
  if (!t) return ['nothing is written yet'];
  const p = [];
  if (t.format !== b.format) p.push(`the task is ${t.format} but its plan says ${b.format}`);
  if (!(b.minutes >= MINUTES[0] && b.minutes <= MINUTES[1])) p.push(`it should take ${MINUTES[0]}–${MINUTES[1]} minutes, not ${b.minutes}`);
  if (!(b.topics || []).length) p.push('it names no lesson it practises');
  if (!(b.kcs || []).length) p.push('it names no idea (KC) it practises');
  if (t.format === 'code') {
    const ex = t.exercise || {};
    if ((ex.tests || []).length < 2) p.push('a code task needs at least 2 tests');
    if (!(ex.hints || []).length) p.push('a code task needs at least 1 hint');
    if (norm(ex.starter) === norm(ex.solution)) p.push('the starter is the solution');
    return p;
  }
  const [lo, hi] = RUBRIC[t.format] || [3, 5];
  const rubric = t.rubric || [];
  if (rubric.length < lo || rubric.length > hi) p.push(`the rubric has ${rubric.length} criteria; a ${t.format} task needs ${lo}–${hi}`);
  const ids = rubric.map((c) => c.id);
  for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) p.push(`criterion id ${id} is used twice`);
  for (let i = 0; i < rubric.length; i++) for (let j = i + 1; j < rubric.length; j++) {
    const a = stems(rubric[i].text), c = stems(rubric[j].text);
    if (norm(rubric[i].text).toLowerCase() === norm(rubric[j].text).toLowerCase() || jaccard(a, c) >= 0.7) p.push(`criteria ${rubric[i].id} and ${rubric[j].id} say the same thing`);
  }
  const model = mdText(t.model_md);
  if (!model.trim()) p.push('there is no model answer');
  else for (const c of rubric) if (!covers(c.text, model)) p.push(`the model answer does not address criterion ${c.id} (“${c.text}”)`);
  if (t.format === 'written' && !mdText(t.question_md).trim()) p.push('there is no question');
  if (t.format === 'design') {
    if (!mdText(t.scenario_md).trim()) p.push('there is no scenario');
    if (!(t.constraints || []).length) p.push('a design question needs at least 1 constraint');
    if (!(t.estimates || []).length) p.push('a design question needs at least 1 number to estimate');
    const eids = (t.estimates || []).map((e) => e.id);
    for (const id of eids.filter((x, i) => eids.indexOf(x) !== i)) p.push(`estimate id ${id} is used twice`);
  }
  return p;
}

// What the judge reads, and what its quotes are checked against: a design answer is its estimates, then the outline.
export function answerText(tryit, { text = '', estimates = {} } = {}) {
  if (tryit?.format !== 'design') return String(text);
  const nums = (tryit.estimates || []).map((e) => `${e.id}: ${String(estimates[e.id] ?? '').trim() || '(blank)'}${e.unit ? ` ${e.unit}` : ''}`);
  return `Estimates:\n${nums.join('\n')}\n\nDesign:\n${String(text)}`;
}

// Checks what an AI judge returned against the rubric and the learner's own words. Every criterion gets exactly one
// verdict. A verdict whose quote does not occur verbatim in the answer is downgraded to `uncertain`; so is a `pass`
// with no quote. A `revise` may come without a quote: it then means the point is not in the answer yet.
export function checkVerdicts(rubric, response, out) {
  const given = new Map();
  for (const c of out?.criteria || []) if (c && typeof c.id === 'string' && !given.has(c.id)) given.set(c.id, c);
  let downgraded = 0;
  const verdicts = rubric.map((r) => {
    const c = given.get(r.id);
    if (!c || !VERDICTS.includes(c.verdict)) { downgraded++; return { criterion: r.id, verdict: 'uncertain', quote: '' }; }
    const quote = String(c.quote || '').trim().slice(0, 400);
    if (quote && !quoteIn(quote, response)) { downgraded++; return { criterion: r.id, verdict: 'uncertain', quote: '', note: 'quote not found in the answer' }; }
    if (!quote && c.verdict === 'pass') { downgraded++; return { criterion: r.id, verdict: 'uncertain', quote: '' }; }
    return { criterion: r.id, verdict: c.verdict, quote };
  });
  const feedback = norm(String(out?.feedback || '').split('\n').find((l) => l.trim()) || '').slice(0, 240);
  const followup = norm(String(out?.followup || '').split('\n').find((l) => l.trim()) || '').slice(0, 240);
  return { verdicts, feedback, downgraded, ...(followup ? { followup } : {}) };
}

// followup: also ask for one follow-up question (a screen lesson's open answer, checked by the tutor).
export const judgeSchema = (ids, { followup = false } = {}) => ({
  type: 'object', additionalProperties: false, required: ['criteria', 'feedback', ...(followup ? ['followup'] : [])],
  properties: {
    criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'verdict', 'quote'], properties: { id: { type: 'string', enum: ids }, verdict: { type: 'string', enum: VERDICTS }, quote: { type: 'string' } } } },
    feedback: { type: 'string' },
    ...(followup ? { followup: { type: 'string' } } : {}),
  },
});

// The self-check: the learner ticks the criteria their answer meets. Ticked → pass, unticked → revise. Never uncertain.
export const selfVerdicts = (rubric, ticked) => rubric.map((r) => ({ criterion: r.id, verdict: ticked.includes(r.id) ? 'pass' : 'revise', quote: '' }));

const mine = (e, course, id) => e.course === course && activityOf(e) === id;

// Rounds of a written or design task, oldest first: what was submitted and how each round was checked.
export function rounds(events, course, id) {
  const out = [];
  for (const e of events) {
    if (e.type === 'activity.submit' && mine(e, course, id)) out.push({ round: e.round, text: e.text, estimates: e.estimates || {}, checks: [] });
    if (e.type === 'activity.check' && mine(e, course, id)) { const r = out.find((x) => x.round === e.round); if (r) r.checks.push(e); }
  }
  return out;
}

// Done: a code task once its tests all pass on Submit; a written or design task once it is submitted and checked.
export function tryitDone(section, events, course) {
  const t = section.tryit;
  if (!t) return false;
  if (t.format === 'code') return events.some((e) => e.type === 'exercise_submit' && e.ex === t.exercise.id && e.passed);
  return rounds(events, course, section.id).some((r) => r.checks.length > 0);
}

// The graded events a submitted code task emits: the same shape LabPage emits for a code item (ctx 'lab'), one per
// lesson the task covers, carrying that lesson's ideas. The evidence rules then apply unchanged.
export function codeGraded(section, { kcsOf = () => [], passed, hints = 0, revealed = false, first = true }) {
  const ex = section.tryit.exercise;
  const topics = section.brief.topics.length ? section.brief.topics : [];
  const rows = topics.map((t) => ({ t, kcs: ex.kcs.filter((k) => kcsOf(t).includes(k)) })).filter((r) => r.kcs.length);
  const use = rows.length ? rows : [{ t: topics[topics.length - 1], kcs: ex.kcs }];
  return use.filter((r) => r.t).map(({ t, kcs }) => ({
    item: `tryit-${section.id}-${t}`, version: 1, family: `tryit-${section.id}`, kind: 'code', cls: 'code', level: 3, topic: t, kcs,
    ctx: 'lab', ref: `tryit:${section.id}`, slot: null, correct: !!passed, first, assisted: hints > 0, revealed: !!revealed,
    confidence: 'think', hints, seconds: null, misconception: null,
  }));
}

// Where a try-it comes up in Next: once its lesson's practice is done (the lesson is done, a practice set on it was
// submitted, or the lesson is finished and has no practice questions at all). Before the next lesson; never in a test.
export function practiceReached(E, topic, hasPractice = true) {
  const tp = E?.topics?.[topic];
  if (!tp) return false;
  if (tp.practicedDay != null || tp.setDays?.length) return true;
  return tp.studiedDay != null && !hasPractice;
}
