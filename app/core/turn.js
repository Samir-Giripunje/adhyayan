// A turn: something the learner does inside a flow lesson (pick, number, order, sort, fill, output, open). Never scored:
// the page grades it to say "right" or to show the answer, nothing is recorded. Pure, used by the lesson page and by
// the authoring gates. The caps live in FLOW_CAPS (lesson.js); both modules use each other only inside functions, so
// the import cycle is safe whichever one loads first.
import { words, mdText, FLOW_CAPS } from './lesson.js';
import { rng, shuffle } from './util.js';

export const TURN_FORMS = ['pick', 'number', 'order', 'sort', 'fill', 'output', 'open'];
export const GUESS_FORMS = ['pick', 'number'];
const NEEDS_EXPLAIN = new Set(['number', 'order', 'fill', 'output']);

const spec = (b) => b?.spec || {};
const chips = (b) => b.form === 'pick' && spec(b).layout === 'chips';
const has = (x) => mdText(x).trim().length > 0;
const dupe = (ids) => ids.find((x, i) => ids.indexOf(x) !== i);
const inRange = (n, [lo, hi]) => n >= lo && n <= hi;
const range = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

// Numbers. A slider is a grid: tick i is min + i × step, rounded to the decimals of min and step (so 1.5, never
// 1.5000000000000002, and 4.5e-9 stays 4.5e-9). The page, the starting value, grading and the gate all use this one grid.
export const decimals = (x) => {
  const m = /^[+-]?\d*(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(x));
  return m ? Math.max(0, (m[1] || '').length - (+m[2] || 0)) : 0;
};
const roundTo = (x, d) => +(+x).toFixed(Math.min(d, 100));
export function numberGrid(s) {
  const d = Math.max(decimals(s.step), decimals(s.min));
  const exact = (s.max - s.min) / s.step;
  const count = Math.round(exact);
  const at = (v) => (v - s.min) / s.step;
  const value = (i) => roundTo(s.min + i * s.step, d);
  const index = (v) => Math.min(count, Math.max(0, Math.round(at(v) + 1e-9))); // 0.15 / 0.1 is 1.4999999999999998: round up as on paper
  return {
    decimals: d, count, value, index,
    snap: (v) => value(index(v)),
    onGrid: (v) => Number.isFinite(v) && Math.abs(at(v) - Math.round(at(v))) < 1e-6,
    whole: Math.abs(exact - count) < 1e-6,
  };
}
export const snap = (s, v) => numberGrid(s).snap(v);
// Equal within tol, plus only floating-point noise: relative to the numbers (1e-13 of them, so neighbouring ticks of a
// slider at 10^12 stay apart) or to the slider's step.
const near = (a, b, tol, step = 0) => Math.abs(a - b) <= tol + Math.max(1e-13 * Math.max(Math.abs(a), Math.abs(b)), step * 1e-9);
const tolOf = (s) => (Number.isFinite(s.tolerance) ? s.tolerance : s.step);
// A typed number: optional sign, digits with or without thousands commas (1,500, never 1,5,0), a decimal part, an exponent.
const NUMBER = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?(?:e[+-]?\d+)?$/i;
export const parseNumber = (x) => {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  const t = String(x ?? '').trim();
  if (!/\d/.test(t) || !NUMBER.test(t)) return null;
  const v = +t.replace(/,/g, '');
  return Number.isFinite(v) ? v : null;
};
const num = parseNumber;

// A typed number (spec.typed): what the learner types, read the way people write numbers. "20,000", "20000", "2e4" and
// "20k" are all 20000; "1.5M", "1.5 million" and "3bn" too. A trailing unit the turn shows is ignored ("600 reads/s",
// "87.5%"). Anything that could be read two ways is refused (null), never guessed: "1,5", "20 000", "2m" (metres,
// minutes or millions?). The practice items' parser (app/core/items.js) is looser (it reads "1,5" as 15 and "2m" as
// 2 million), so lessons do not reuse it; they share its idea of tolerance (an absolute band around the key).
const SCALE = [[/^(?:k|thousand)$/i, 1e3], [/^(?:M|mn|million)$/, 1e6], [/^million$/i, 1e6], [/^(?:bn|billion)$/i, 1e9]];
export function parseAmount(x, unit = '') {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  let t = String(x ?? '').trim().replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, ' ');
  const u = String(unit || '').trim();
  if (u && t.toLowerCase().endsWith(u.toLowerCase())) t = t.slice(0, t.length - u.length).trim();
  if (/^%/.test(u) || u === '') t = t.replace(/\s*%$/, '');
  let mult = 1;
  const m = /^(.*?\d\.?)\s?([A-Za-z]+)$/.exec(t);
  if (m) {
    const hit = SCALE.find(([re]) => re.test(m[2]));
    if (!hit) return null;
    mult = hit[1];
    t = m[1];
  }
  const v = parseNumber(t);
  return v == null ? null : +(v * mult).toPrecision(15);
}
// How a typed answer is shown: thousands commas, no float noise (150000 → "150,000", 0.6 → "0.6").
export const fmtAmount = (v) => (Number.isFinite(v) ? (+v.toPrecision(12)).toLocaleString('en-GB', { maximumFractionDigits: 10 }) : '');
export const isTyped = (b) => b?.form === 'number' && b?.spec?.typed === true;
// The band a typed answer is right in, [lo, hi] (either may be infinite): an absolute and/or relative tolerance around
// the key, a factor (an estimate within 2× is [key ÷ 2, key × 2]), or a one-sided bound (at_least: the key or more, up to
// the tolerance above it when one is given; at_most: the mirror). Float noise is always allowed.
export function typedBand(s) {
  const a = s.answer;
  const noise = 1e-9 * Math.max(1, Math.abs(a));
  if (Number.isFinite(s.factor) && s.factor > 1) return [a / s.factor - noise, a * s.factor + noise];
  const tol = Math.max(Number.isFinite(s.tolerance) ? s.tolerance : 0, Number.isFinite(s.rel_tolerance) ? Math.abs(a) * s.rel_tolerance : 0);
  const given = Number.isFinite(s.tolerance) || Number.isFinite(s.rel_tolerance);
  if (s.bound === 'at_least') return [a - noise, given ? a + tol + noise : Infinity];
  if (s.bound === 'at_most') return [given ? a - tol - noise : -Infinity, a + noise];
  return [a - tol - noise, a + tol + noise];
}
const inBand = (s, v) => { const [lo, hi] = typedBand(s); return v >= lo && v <= hi; };
// The authored wrong answer a typed value matches (its own why_md says what the learner probably did), or null.
export const commonWrong = (s, v) => (v == null ? null : (s.common_wrong || []).find((w) => Number.isFinite(w?.value) && Math.abs(v - w.value) <= Math.max(1e-9 * Math.max(1, Math.abs(w.value)), Math.abs(w.value) * 1e-6)) || null);

// Text answers: case-insensitive, trimmed, inner spaces collapsed. Output: line by line, trailing spaces dropped.
const oneSpace = (x) => String(x ?? '').trim().replace(/\s+/g, ' ');
export const normText = (x) => oneSpace(x).toLowerCase();
// A typed blank: graded on the idea, not the punctuation. Outer spaces and a final full stop are ignored, curly
// and straight quotes and backticks are one quote, and spaces around brackets, commas and operators do not count
// ("print( x )" is "print(x)"; "a = b" is "a=b").
// Capitals count in code (`cased`: a fill in the code form, where True is not true) and not in plain words.
export const normFill = (x, cased = false) => (cased ? oneSpace(x) : normText(x)).replace(/[‘’`"“”]/g, "'").replace(/\s*([()[\]{},:;=+*/<>-])\s*/g, '$1').replace(/\.$/, '');
// Output: CRLF read as LF, trailing spaces dropped on each line, and the one final newline print() adds dropped; other
// blank lines are kept (print(1); print() prints "1" and a blank line).
export const normOutput = (x) => String(x ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n$/, '');

// The fill sentence, parsed once for the page and the gate: text and {{n}} blanks in order. Any other {{…}} is a token
// the page would show literally; the gate reports it.
export function fillParts(text) {
  const out = [];
  const t = String(text ?? '');
  let at = 0;
  for (const m of t.matchAll(/\{\{([^{}]*)\}\}/g)) {
    if (m.index > at) out.push({ text: t.slice(at, m.index) });
    out.push(/^\d+$/.test(m[1]) ? { blank: m[1] } : { text: m[0], unknown: m[1] });
    at = m.index + m[0].length;
  }
  if (at < t.length) out.push({ text: t.slice(at) });
  return out;
}
export const fillSlots = (text) => fillParts(text).filter((p) => p.blank).map((p) => p.blank);

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function turnIssues(block, { guess = false } = {}) {
  const C = FLOW_CAPS;
  const where = `turn ${block?.id || '?'}`;
  const out = [];
  const bad = (m) => out.push(`${where}: ${m}`);
  if (!block || block.type !== 'turn') return [`${where}: not a turn block`];
  if (!/^tn-[a-z0-9-]+$/.test(String(block.id || ''))) bad('id must look like tn-<slug>');
  if (!TURN_FORMS.includes(block.form)) return [...out, `${where}: unknown form "${block.form}" (use ${TURN_FORMS.join(', ')})`];
  if (guess && !GUESS_FORMS.includes(block.form)) bad(`a guess must be a pick or a number turn, not ${block.form}`);
  const promptCap = block.form === 'open' ? C.open_prompt : C.prompt;
  if (guess && isTyped(block)) bad('a guess is a slider or a pick; a typed number is graded (give it a screen of its own)');
  if (!has(block.prompt_md)) bad('no prompt');
  else if (words(block.prompt_md) > promptCap) bad(`prompt is ${words(block.prompt_md)} words (at most ${promptCap})`);
  if (has(block.explain_md) && words(block.explain_md) > C.explain) bad(`explanation is ${words(block.explain_md)} words (at most ${C.explain})`);
  if ((NEEDS_EXPLAIN.has(block.form) || chips(block)) && !has(block.explain_md)) bad('needs explain_md: the reason, shown once the learner is right or gives up');
  else if (guess && !has(block.explain_md)) bad('a guess needs explain_md: the reasoning the answer then confirms');
  const s = spec(block);
  if (!block.spec || typeof block.spec !== 'object') return [...out, `${where}: no spec`];
  ({ pick: pickIssues, number: isTyped(block) ? typedIssues : numberIssues, order: orderIssues, sort: sortIssues, fill: fillIssues, output: outputIssues, open: openIssues })[block.form](block, s, bad, C);
  if (block.carry != null && (typeof block.carry !== 'string' || !block.carry.trim() || words(block.carry) > C.carry_label)) bad(`carry is the label a later screen shows beside the learner's answer (text, at most ${C.carry_label} words)`);
  return [...new Set(out)];
}

// A typed number: the learner types it (the unit shown after the field). No slider, so no grid: a key, and the band
// it is right in (typedBand). A wrong answer the author expects can carry its own reason (common_wrong).
function typedIssues(block, s, bad, C) {
  if (!Number.isFinite(s.answer)) return bad('spec needs a number for answer');
  for (const k of ['min', 'max', 'step', 'start']) if (s[k] != null) bad(`a typed number has no ${k}: that is the slider's (drop typed for an estimate on a slider)`);
  if (s.tolerance != null && !(Number.isFinite(s.tolerance) && s.tolerance >= 0)) bad('tolerance must be a number ≥ 0');
  if (s.rel_tolerance != null && !(Number.isFinite(s.rel_tolerance) && s.rel_tolerance > 0 && s.rel_tolerance < 1)) bad('rel_tolerance is a share of the key, above 0 and below 1 (0.01 is 1%)');
  if (s.bound != null && !['at_least', 'at_most'].includes(s.bound)) bad(`bound "${s.bound}" (use at_least or at_most)`);
  if (s.factor != null) {
    if (!(Number.isFinite(s.factor) && s.factor > 1)) bad('factor must be above 1 (2 accepts half to twice the key)');
    if (s.tolerance != null || s.rel_tolerance != null || s.bound != null) bad('factor is an estimate band on its own: drop tolerance, rel_tolerance and bound');
    if (!(s.answer > 0)) bad('factor needs a key above 0');
  }
  for (const w of s.common_wrong || []) {
    if (!Number.isFinite(w?.value)) { bad('every common_wrong needs a number value'); continue; }
    if (inBand(s, w.value)) bad(`common_wrong ${w.value} is inside the band that is graded right`);
    if (!has(w.why_md)) bad(`common_wrong ${w.value} needs why_md: what the learner probably did`);
    else if (words(w.why_md) > C.why) bad(`common_wrong ${w.value}'s why_md is ${words(w.why_md)} words (at most ${C.why})`);
  }
}

// An open answer: the learner writes a few sentences, then ticks a rubric of 3–5 points against a model answer. An
// authored pushback (an interviewer's follow-up) may come between: the learner writes a short second answer first.
function openIssues(block, s, bad, C) {
  const rubric = s.rubric || [];
  if (!inRange(rubric.length, C.open_rubric)) bad(`${rubric.length} rubric points (${range(C.open_rubric)})`);
  const ids = rubric.map((r) => r?.id);
  if (dupe(ids)) bad(`duplicate rubric id ${dupe(ids)}`);
  for (const r of rubric) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(String(r?.id || ''))) bad(`rubric id ${JSON.stringify(r?.id)} (lower-case letters, digits and -)`);
    if (!has(r?.md)) bad(`rubric point ${r?.id || '?'} has no text`);
    else if (words(r.md) > C.open_point) bad(`rubric point ${r.id} is ${words(r.md)} words (at most ${C.open_point})`);
  }
  if (!has(s.model_md)) bad('no model_md: the model answer the learner compares with');
  else if (words(s.model_md) > C.open_model) bad(`model_md is ${words(s.model_md)} words (at most ${C.open_model})`);
  if (s.pushback != null) {
    if (!has(s.pushback.md)) bad('pushback needs md: the follow-up the interviewer asks');
    else if (words(s.pushback.md) > C.prompt) bad(`pushback is ${words(s.pushback.md)} words (at most ${C.prompt})`);
    if (has(s.pushback.model_md) && words(s.pushback.model_md) > C.open_model) bad(`pushback.model_md is ${words(s.pushback.model_md)} words (at most ${C.open_model})`);
  }
  if (s.lines != null && !(Number.isInteger(s.lines) && s.lines >= 2 && s.lines <= 12)) bad('lines is the height of the answer box, 2 to 12');
}

function pickIssues(block, s, bad, C) {
  const opts = s.options || [];
  const ids = opts.map((o) => o.id);
  if (dupe(ids)) bad(`duplicate option id ${dupe(ids)}`);
  if (ids.some((x) => !/^[a-z]$/.test(String(x)))) bad('option ids are single letters a, b, c…');
  if (s.layout != null && !['list', 'chips'].includes(s.layout)) bad(`layout "${s.layout}" (use list or chips)`);
  if (opts.some((o) => !has(o.md))) bad('an option has no text');
  if (chips(block)) {
    if (!inRange(opts.length, C.pick_chips)) bad(`${opts.length} chips (${range(C.pick_chips)})`);
    for (const o of opts) if (words(o.md) > C.chip_words) bad(`chip "${mdText(o.md)}" is ${words(o.md)} words (at most ${C.chip_words})`);
  } else {
    if (!inRange(opts.length, C.pick_list)) bad(`${opts.length} options (${range(C.pick_list)})`);
    for (const o of opts) if (!has(o.why_md)) bad(`option ${o.id} has no why_md: say what that choice would imply`);
  }
  for (const o of opts) if (has(o.why_md) && words(o.why_md) > C.why) bad(`option ${o.id}'s why_md is ${words(o.why_md)} words (at most ${C.why})`);
  for (const o of opts) if (o.misconception != null && !/^mc-[a-z0-9-]+$/.test(String(o.misconception))) bad(`option ${o.id}: misconception "${o.misconception}" is not an mc-… id`);
  const right = opts.filter((o) => o.correct === true).length;
  if (s.multi) { if (right < 1) bad('no option is marked correct'); } else if (right !== 1) bad(`${right} options marked correct (a single pick has exactly one)`);
}

function numberIssues(block, s, bad) {
  const fin = ['min', 'max', 'step', 'answer'].filter((k) => !Number.isFinite(s[k]));
  if (fin.length) return bad(`spec needs numbers for ${fin.join(', ')}`);
  if (!(s.max > s.min)) bad('max must be above min');
  if (!(s.step > 0)) return bad('step must be above 0');
  const g = numberGrid(s);
  if (!g.whole) bad('max − min is not a whole number of steps (max must be on the grid min + k × step)');
  if (g.count > 1000) bad(`${g.count} slider positions (at most 1000): use a bigger step`);
  const tol = tolOf(s);
  if (s.answer < s.min || s.answer > s.max) bad(`answer ${s.answer} is outside ${s.min}–${s.max}`);
  else if (!near(g.snap(s.answer), s.answer, tol, s.step)) bad(`the slider cannot reach ${s.answer} within the tolerance (step ${s.step})`);
  if (s.tolerance != null && !(Number.isFinite(s.tolerance) && s.tolerance >= 0)) bad('tolerance must be a number ≥ 0');
  if (s.start != null && (!Number.isFinite(s.start) || s.start < s.min || s.start > s.max)) bad(`start ${s.start} is outside ${s.min}–${s.max}`);
  else if (s.start != null && !g.onGrid(s.start)) bad(`start ${s.start} is not on the slider's grid (min + k × step); the slider would show ${g.snap(s.start)}`);
  else if (near(initialTurn(block), s.answer, tol, s.step)) bad('the slider starts on the answer');
}

function orderIssues(block, s, bad, C) {
  const items = s.items || [];
  if (!inRange(items.length, C.order_items)) bad(`${items.length} items to order (${range(C.order_items)})`);
  if (dupe(items.map((x) => x.id))) bad(`duplicate item id ${dupe(items.map((x) => x.id))}`);
  if (items.some((x) => !x.id || !has(x.md))) bad('every item needs an id and text');
  const labels = items.map((x) => normText(mdText(x.md)));
  const same = labels.find((x, i) => x && labels.indexOf(x) !== i);
  if (same != null) bad(`two items read the same (“${same}”): the learner cannot tell them apart`);
}

function sortIssues(block, s, bad, C) {
  const buckets = s.buckets || [], items = s.items || [];
  if (!inRange(buckets.length, C.sort_buckets)) bad(`${buckets.length} buckets (${range(C.sort_buckets)})`);
  if (!inRange(items.length, C.sort_items)) bad(`${items.length} items to sort (${range(C.sort_items)})`);
  if (dupe(buckets.map((x) => x.id))) bad(`duplicate bucket id ${dupe(buckets.map((x) => x.id))}`);
  if (dupe(items.map((x) => x.id))) bad(`duplicate item id ${dupe(items.map((x) => x.id))}`);
  if (buckets.some((b) => !b.id || !has(b.label))) bad('every bucket needs an id and a label');
  if (items.some((x) => !x.id || !has(x.md))) bad('every item needs an id and text');
  const ids = new Set(buckets.map((b) => b.id));
  for (const x of items) if (!ids.has(x.bucket)) bad(`item ${x.id} goes in unknown bucket ${x.bucket}`);
  for (const b of buckets) if (!items.some((x) => x.bucket === b.id)) bad(`bucket ${b.id} gets no item`);
  for (const x of items) if (has(x.why_md) && words(x.why_md) > C.why) bad(`item ${x.id}'s why_md is ${words(x.why_md)} words (at most ${C.why})`);
}

function fillIssues(block, s, bad, C) {
  const blanks = s.blanks || [];
  const parts = fillParts(s.text);
  const slots = parts.filter((p) => p.blank).map((p) => p.blank);
  if (!String(s.text ?? '').trim()) bad('no text');
  for (const p of parts) if (p.unknown != null) bad(`${p.text} is not a blank: blanks are {{1}}, {{2}}… (the page would show it as text)`);
  const want = Array.from({ length: slots.length }, (_, i) => String(i + 1));
  if ([...new Set(slots)].sort((a, b) => a - b).join() !== want.join()) bad(`blanks are numbered {{1}} to {{${slots.length}}} (found ${slots.map((x) => `{{${x}}}`).join(', ')})`);
  if (!inRange(blanks.length, C.fill_blanks)) bad(`${blanks.length} blanks (${range(C.fill_blanks)})`);
  if (dupe(blanks.map((b) => String(b.id)))) bad(`duplicate blank id ${dupe(blanks.map((b) => String(b.id)))}`);
  if (dupe(slots)) bad(`{{${dupe(slots)}}} appears twice in the text`);
  for (const b of blanks) {
    const id = String(b.id);
    if (!slots.includes(id)) bad(`blank ${id} has no {{${id}}} in the text`);
    if (!String(b.answer ?? '').trim()) bad(`blank ${id} has no answer`);
    if (b.options != null) {
      if (!inRange(b.options.length, C.fill_options)) bad(`blank ${id} has ${b.options.length} options (${range(C.fill_options)})`);
      if (dupe(b.options.map(normText))) bad(`blank ${id} lists an option twice`);
      if (b.options.some((o) => !String(o ?? '').trim())) bad(`blank ${id} has an empty option`);
      if (!b.options.some((o) => normText(o) === normText(b.answer))) bad(`blank ${id}: the answer "${b.answer}" is not one of its options`);
    }
    if (b.numeric && num(b.answer) == null) bad(`blank ${id} is numeric but its answer "${b.answer}" is not a number`);
    if (b.accept != null && b.accept.some((a) => !String(a ?? '').trim())) bad(`blank ${id} accepts an empty answer`);
    if (b.tolerance != null && !(Number.isFinite(b.tolerance) && b.tolerance >= 0)) bad(`blank ${id}: tolerance must be a number ≥ 0`);
    if (has(b.why_md) && words(b.why_md) > C.why) bad(`blank ${id}'s why_md is ${words(b.why_md)} words (at most ${C.why})`);
    // whole words only: a short answer such as "2" must not forbid "20"
    if (has(b.why_md) && ` ${normText(mdText(b.why_md)).replace(/[^\w.]+|\.(?!\d)/g, ' ')} `.includes(` ${normText(b.answer)} `)) bad(`blank ${id}'s why_md says the answer`);
  }
  for (const k of slots) if (!blanks.some((b) => String(b.id) === k)) bad(`{{${k}}} in the text has no blank`);
}

function outputIssues(block, s, bad, C) {
  if (s.lang !== 'python') bad(`lang "${s.lang}" (only python)`);
  const code = String(s.code ?? '').replace(/\r\n?/g, '\n');
  const lines = code.replace(/\n+$/, '').split('\n').length;
  if (!code.trim()) bad('no code');
  else if (lines > C.output_lines) bad(`code is ${lines} lines (at most ${C.output_lines})`);
  if (!normOutput(s.answer).trim()) bad('no answer: exactly what the code prints (a turn whose code prints only blank lines cannot be answered)');
  if (s.options != null) {
    if (!inRange(s.options.length, C.output_options)) bad(`${s.options.length} options (${range(C.output_options)})`);
    if (dupe(s.options.map(normOutput))) bad('an option is listed twice');
    if (s.options.some((o) => !normOutput(o).trim())) bad('an option is blank: the learner could pick it but never check it');
    if (!s.options.some((o) => normOutput(o) === normOutput(s.answer))) bad('the answer is not one of the options');
  }
}

// ── the learner's value ─────────────────────────────────────────────────────────────────────────────────────────────
// order: shuffled by the block id (the same every time), and never left in the right order.
function shuffled(block) {
  const ids = (spec(block).items || []).map((x) => x.id);
  if (ids.length < 2) return ids;
  const a = shuffle(ids, rng(`turn:${block.id}`));
  return a.every((x, i) => x === ids[i]) ? [...a.slice(1), a[0]] : a;
}

// An order turn's list after moving the item at `from` to position `to` (a new array; out-of-range or no-op moves return the
// list unchanged). Dragging and the up/down buttons both go through this.
export function moveItem(list, from, to) {
  const n = Array.isArray(list) ? list.length : 0;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return list;
  const a = list.slice();
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
}
// True when the learner's order differs from the one the turn started in: the slot numbers appear only after the first move,
// because numbers on the starting (scrambled) order read as the given order (app batch 5, item 5).
export const orderMoved = (block, list) => Array.isArray(list) && JSON.stringify(list) !== JSON.stringify(initialTurn(block));
export const ORDER_HINT = 'Drag or use the arrows to put them in order.';

export function initialTurn(block) {
  const s = spec(block);
  switch (block?.form) {
    case 'pick': return s.multi ? [] : '';
    case 'number': return s.typed === true ? '' : snap(s, Number.isFinite(s.start) ? s.start : (s.min + s.max) / 2);
    case 'order': return shuffled(block);
    case 'open': return { text: '', again: '', ticks: {} };
    case 'sort': case 'fill': return {};
    case 'output': return '';
    default: return null;
  }
}

export function answerOfTurn(block) {
  const s = spec(block);
  switch (block?.form) {
    case 'pick': { const right = (s.options || []).filter((o) => o.correct === true).map((o) => o.id); return s.multi ? right : right[0] ?? ''; }
    case 'number': return s.typed === true ? fmtAmount(s.answer) : s.answer;
    case 'order': return (s.items || []).map((x) => x.id);
    case 'open': return { text: '', again: '', ticks: {} };
    case 'sort': return Object.fromEntries((s.items || []).map((x) => [x.id, x.bucket]));
    case 'fill': return Object.fromEntries((s.blanks || []).map((b) => [String(b.id), String((b.options || []).find((o) => normText(o) === normText(b.answer)) ?? b.answer)]));
    case 'output': return String(s.answer ?? '');
    default: return null;
  }
}

// A numeric blank takes a number within its tolerance, or any text it lists in accept ("1/2" for 0.5).
const blankRight = (b, v, cased) => {
  const text = b.options ? normText(b.answer) === normText(v) : [b.answer, ...(b.accept || [])].some((a) => normFill(a, cased) === normFill(v, cased));
  if (!b.numeric) return text;
  const x = num(v), a = num(b.answer);
  return text || (x != null && a != null && near(x, a, Number.isFinite(b.tolerance) ? b.tolerance : 0));
};

export function gradeTurn(block, value) {
  const s = spec(block);
  const done = (complete, marks) => ({ complete, correct: complete && Object.values(marks).every(Boolean), marks });
  switch (block?.form) {
    case 'pick': {
      const opts = s.options || [];
      if (s.multi) {
        const picked = new Set(Array.isArray(value) ? value : []);
        return done(opts.some((o) => picked.has(o.id)), Object.fromEntries(opts.map((o) => [o.id, picked.has(o.id) === (o.correct === true)])));
      }
      const o = opts.find((x) => x.id === value);
      return o ? done(true, { [o.id]: o.correct === true }) : done(false, {});
    }
    case 'number': {
      if (s.typed === true) {
        const v = parseAmount(value, s.unit);
        if (v == null) return { complete: false, correct: false, marks: {}, unreadable: !!String(value ?? '').trim() };
        const correct = inBand(s, v);
        return { complete: true, correct, marks: {}, value: v, wrong: correct ? null : commonWrong(s, v) };
      }
      const v = typeof value === 'number' ? value : num(value);
      // graded on the grid, as the slider shows it
      return Number.isFinite(v) ? { complete: true, correct: near(snap(s, v), s.answer, tolOf(s), s.step), marks: {} } : { complete: false, correct: false, marks: {} };
    }
    case 'order': {
      const ids = (s.items || []).map((x) => x.id);
      const v = Array.isArray(value) ? value : [];
      const complete = v.length === ids.length && ids.every((id) => v.includes(id));
      return done(complete, Object.fromEntries(ids.map((id) => [id, v[ids.indexOf(id)] === id])));
    }
    case 'sort': {
      const v = value && typeof value === 'object' ? value : {};
      const items = s.items || [];
      const buckets = new Set((s.buckets || []).map((b) => b.id));
      const placed = items.filter((x) => Object.prototype.hasOwnProperty.call(v, x.id) && buckets.has(v[x.id]));
      return done(placed.length === items.length && items.length > 0, Object.fromEntries(placed.map((x) => [x.id, v[x.id] === x.bucket])));
    }
    case 'fill': {
      const v = value && typeof value === 'object' ? value : {};
      const blanks = s.blanks || [];
      const filled = blanks.filter((b) => Object.prototype.hasOwnProperty.call(v, String(b.id)) && String(v[b.id] ?? '').trim());
      return done(filled.length === blanks.length && blanks.length > 0, Object.fromEntries(filled.map((b) => [String(b.id), blankRight(b, v[b.id], s.code === true)])));
    }
    case 'output': {
      const complete = !!normOutput(value).trim();
      return { complete, correct: complete && normOutput(value) === normOutput(s.answer), marks: {} };
    }
    // an open answer is never right or wrong: the learner checks it against the rubric
    case 'open': return { complete: !!String(value?.text ?? '').trim(), correct: false, marks: {} };
    default: return { complete: false, correct: false, marks: {} };
  }
}

// A code fill passed before capitals counted in code ("true" for True) stays passed: its value takes the authored
// spelling. Null when it was not such an answer.
export function recased(block, value) {
  if (block?.form !== 'fill' || spec(block).code !== true) return null;
  return gradeTurn({ ...block, spec: { ...spec(block), code: false } }, value).correct ? answerOfTurn(block) : null;
}

// ── text ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// What the learner reads (prompt, choices, explanation), never which choice is right: the tutor and the critic read it.
export function turnText(block) {
  const s = spec(block);
  const lines = [`Your turn: ${mdText(block?.prompt_md)}`];
  switch (block?.form) {
    case 'pick': lines.push(...(s.options || []).map((o) => `(${o.id}) ${mdText(o.md)}`)); if (s.multi) lines.push('(pick every one that applies)'); break;
    case 'number': lines.push(s.typed === true ? `Type a number${s.unit ? ` (in ${s.unit})` : ''}.` : `A slider from ${s.min} to ${s.max}${s.unit ? ` ${s.unit}` : ''}, in steps of ${s.step}.`); break;
    case 'open': lines.push(`Write a few sentences. Then check them against these points: ${(s.rubric || []).map((r) => mdText(r.md)).join('; ')}.`); break;
    case 'order': lines.push('Put in order:', ...shuffled(block).map((id) => `- ${mdText(s.items.find((x) => x.id === id).md)}`)); break;
    case 'sort': lines.push(`Sort into: ${(s.buckets || []).map((b) => b.label).join(' / ')}`, ...(s.items || []).map((x) => `- ${mdText(x.md)}`)); break;
    case 'fill': {
      const opts = Object.fromEntries((s.blanks || []).filter((b) => b.options).map((b) => [String(b.id), b.options]));
      const text = String(s.text ?? '').replace(/\{\{(\d+)\}\}/g, (_, k) => (opts[k] ? `[${opts[k].join(' / ')}]` : '____'));
      lines.push(s.code ? `\`\`\`\n${text}\n\`\`\`` : text);
      break;
    }
    case 'output': lines.push(`\`\`\`${s.lang || ''}\n${s.code ?? ''}\n\`\`\``, ...(s.options ? [`Choices: ${s.options.map((o) => JSON.stringify(o)).join(', ')}`] : [])); break;
    default: break;
  }
  if (has(block?.explain_md)) lines.push(`Why: ${mdText(block.explain_md)}`);
  return lines.join('\n');
}

// Words a learner reads in a turn before acting: the prompt, the option text, the items, the bucket labels, the
// sentence to fill and its menus. Code is not prose and does not count. This is what the main word cap counts.
export function turnWords(block) {
  const s = spec(block);
  const text = [block?.prompt_md];
  switch (block?.form) {
    case 'pick': for (const o of s.options || []) text.push(o.md); break;
    case 'order': for (const x of s.items || []) text.push(x.md); break;
    case 'sort': for (const b of s.buckets || []) text.push(b.label); for (const x of s.items || []) text.push(x.md); break;
    case 'fill': if (!s.code) text.push(String(s.text ?? '').replace(/\{\{\d+\}\}/g, ' ')); for (const b of s.blanks || []) text.push(...(b.options || [])); break;
    case 'output': text.push(...(s.options || [])); break;
    default: break;
  }
  return words(text.filter((x) => x != null).map(mdText).join(' '));
}

// The feedback a turn shows once the learner acts: each option's or item's why_md and the explanation. It counts
// towards no word cap (each why_md ≤ FLOW_CAPS.why, explain_md ≤ FLOW_CAPS.explain, checked by turnIssues).
export function turnFeedbackWords(block) {
  const s = spec(block);
  const text = [block?.explain_md];
  if (block?.form === 'pick') for (const o of s.options || []) text.push(o.why_md);
  if (block?.form === 'sort') for (const x of s.items || []) text.push(x.why_md);
  if (block?.form === 'number') for (const w of s.common_wrong || []) text.push(w?.why_md);
  if (block?.form === 'open') text.push(...(s.rubric || []).map((r) => r?.md), s.model_md, s.pushback?.md, s.pushback?.model_md);
  return words(text.filter((x) => x != null).map(mdText).join(' '));
}

// ── a slider's number as it is shown ──
const decs = (x) => (String(x ?? '').split('.')[1] || '').length;
// A typed number has no grid to round to: it is shown as it is (457.8, not 458).
export const fmtNum = (s, v) => (!Number.isFinite(+v) ? '' : s.typed || s.step == null ? fmtAmount(+v) : (+v).toLocaleString('en-GB', { minimumFractionDigits: Math.max(decs(s.step), decs(s.min)), maximumFractionDigits: Math.max(decs(s.step), decs(s.min)) }));
export const unitGap = (u) => (!u ? '' : /^[%°]/.test(u) ? u : ` ${u}`);
// "1 address", "1 write per second": the noun a unit counts is made singular for exactly one. Short forms (ms, GB) and
// anything written with a capital stay as they are.
export function unitFor(v, unit) {
  if (+v !== 1 || !unit) return unit || '';
  const words = String(unit).split(' ');
  const stop = words.findIndex((w) => /^(per|a|an|as|of|each)$/.test(w));
  const at = (stop < 0 ? words.length : stop) - 1;
  const w = words[at];
  if (!w || !/^[a-z-]{4,}s$/.test(w) || /(ss|us|is)$/.test(w)) return unit;
  words[at] = /ies$/.test(w) ? `${w.slice(0, -3)}y` : /(ss|x)es$/.test(w) || /[^a]ches$/.test(w) ? w.slice(0, -2) : w.slice(0, -1);
  return words.join(' ');
}
export const withUnit = (s, v) => `${fmtNum(s, v)}${unitGap(unitFor(v, s.unit))}`;
