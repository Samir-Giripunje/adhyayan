import { traceCells } from './stock.js';
import { rng, shuffle } from './util.js';

export const RENDERERS = ['choice', 'value', 'order', 'match', 'grid', 'parts', 'code', 'text'];
export const COMPLEXITY_CLASSES = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n²)', 'O(n³)', 'O(2ⁿ)'];

export const rendererFor = (item, profiles) => profiles.kinds[item.kind]?.renderer || null;

export function registered(kind, profiles, renderers = RENDERERS) {
  const r = profiles.kinds[kind]?.renderer;
  return !!r && renderers.includes(r);
}

export function emptyResponse(item) {
  switch (item.kind) {
    case 'multi': return [];
    case 'order': return null;
    case 'match': case 'trace': return {};
    case 'complexity': return { time: '', space: '' };
    case 'passage': return {};
    default: return '';
  }
}

export function isAnswered(item, r) {
  if (r == null) return false;
  switch (item.kind) {
    case 'multi': return r.length > 0;
    case 'order': return Array.isArray(r) && r.length === (item.options || []).length;
    case 'match': return leftRows(item).every((l) => r[l.id]);
    case 'trace': return traceCells(item.context_md).blanks.every((k) => String(r[k] ?? '').trim() !== '');
    case 'complexity': return !!(r.time && r.space);
    case 'passage': return (item.parts || []).every((p) => isAnswered(p, r[p.id]));
    case 'code': case 'debug': return typeof r === 'string' && r.trim() !== '';
    default: return String(r).trim() !== '';
  }
}

export const leftRows = (item) => (item.options || []).filter((o) => /^l\d+$/.test(o.id));
export const rightChoices = (item) => (item.options || []).filter((o) => /^r\d+$/.test(o.id));

// A practice answer typed as a number, read with the item's unit the way a lesson's typed turn reads it (turn.js
// parseAmount): "20,000", "2e4", "20k", "1.5 million" and "3G" are numbers with a scale; the item's own unit after the
// number is ignored ("40 ms" is 40 when the answer is in ms, "87.5%", "600 reads per second"), and so is any plain unit
// word ("12 servers"). A time unit is converted to the item's: "0.025 s" is 25 for an answer in ms, "40 ms" is 0.04
// for one in seconds. A lone "m" stays "million" (as it always has) unless the item's unit is a time.
const TIME = { ns: 1e-9, us: 1e-6, 'µs': 1e-6, ms: 1e-3, millisecond: 1e-3, milliseconds: 1e-3, s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, day: 86400, days: 86400 };
const SCALE_WORD = { thousand: 1e3, million: 1e6, mn: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12, k: 1e3 };
const SCALE_LETTER = { k: 1e3, m: 1e6, g: 1e9, b: 1e9, t: 1e12 };
const squash = (x) => String(x ?? '').toLowerCase().replace(/\s+/g, '');
export const timeFactor = (u) => TIME[squash(u)] ?? null;

export function parseNumber(s, unit = '') {
  const t = String(s ?? '').replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, '');
  const m = /^([-+]?[\d,]*\.?\d+(?:e[-+]?\d+)?)(.*)$/i.exec(t);
  if (!m) return NaN;
  const x = parseFloat(m[1].replace(/,/g, ''));
  const rest = m[2].toLowerCase().replace(/\.$/, '');
  const u = squash(unit);
  const scaled = (k) => +(x * k).toPrecision(15);
  if (rest === '' || rest === u || rest === '%') return x;
  const given = TIME[rest], want = timeFactor(unit);
  if (given != null) return want != null ? scaled(given / want) : x;
  if (rest === 'm' && want != null) return scaled(TIME.min / want);
  if (SCALE_LETTER[rest] != null) return scaled(SCALE_LETTER[rest]);
  for (const [w, k] of Object.entries(SCALE_WORD)) if (rest.startsWith(w) && /^[a-z/%]*$/.test(rest.slice(w.length))) return scaled(k);
  for (const [l, k] of Object.entries(SCALE_LETTER)) if (u && rest === l + u) return scaled(k);
  if (/^[a-z][a-z/%.-]*$/.test(rest)) return x; // a plain unit word: "12 servers", "600 reads/s"
  return NaN;
}

const normText = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
// A printed list, tuple, dict or set, read as a value: spaces beside brackets, commas and colons don't count, and straight,
// curly, single and double quotes are one quote. What is inside a quoted text is kept exactly, and so is everything else.
const QUOTED = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|‘([^’\n]*)’|“([^”\n]*)”/g;
function normValue(s) {
  const text = normText(s);
  const plain = (x) => x.replace(/ ?([()[\]{},:]) ?/g, '$1');
  let out = '', at = 0;
  // the spacing inside a quoted text is read from what was typed, so quotes are cut out before anything is collapsed
  const raw = String(s ?? '').trim();
  for (const m of raw.matchAll(QUOTED)) {
    out += `${plain(raw.slice(at, m.index).replace(/\s+/g, ' '))}\u0001${(m[1] ?? m[2] ?? m[3] ?? m[4]).replace(/\\(['"])/g, '$1').replace(/[‘’]/g, "'")}\u0001`;
    at = m.index + m[0].length;
  }
  return at ? (out + plain(raw.slice(at).replace(/\s+/g, ' '))).replace(/ ?\u0001 (?=[()[\]{},:])/g, '\u0001').replace(/([()[\]{},:]) \u0001/g, '$1\u0001') : plain(text);
}
// A typed output or cell against the key: as a value when the key prints brackets, else as text.
const sameOutput = (got, key) => (/[()[\]{}]/.test(String(key)) ? normValue(got) === normValue(key) : normText(got) === normText(key));
export function normBigO(s) {
  const t = String(s || '').toLowerCase().replace(/\s+/g, '').replace(/[*×⋅]/g, '·').replace(/\^2|²/g, '²').replace(/\^3|³/g, '³');
  const m = /^o\((.*)\)$/.exec(t);
  if (!m) return t;
  return `o(${m[1].split('+').map((term) => term.split('·').sort().join('·')).sort().join('+')})`;
}

function within(x, key, tol) {
  return Math.abs(x - key) <= (tol || 0) + 1e-9 * Math.max(1, Math.abs(key));
}

function gradeValue(item, r) {
  const a = item.answer || {};
  if (item.kind === 'predict_output' && typeof a.value === 'string') {
    // `accept`: other ways of typing the same answer (`pip install x` and `python -m pip install x`)
    const correct = [a.value, ...(a.accept || [])].some((v) => sameOutput(r, v));
    return { correct, label: normText(r) };
  }
  const x = parseNumber(r, a.unit);
  if (!Number.isFinite(x)) return null;
  const correct = within(x, a.value, a.tolerance);
  const cw = !correct && (item.common_wrong || []).find((w) => typeof w.value === 'number' && within(x, w.value, Math.max(a.tolerance || 0, Math.abs(w.value) * 0.005)));
  return { correct, label: String(x), value: x, ...(cw ? { commonWrong: cw, misconception: cw.tag } : {}) };
}

const STOP = new Set(['about', 'after', 'also', 'answer', 'because', 'before', 'being', 'between', 'both', 'each', 'explain', 'explains', 'from', 'have', 'into', 'more', 'must', 'names', 'only', 'other', 'should', 'some', 'states', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your']);
const words = (s) => String(s).toLowerCase().match(/[a-z0-9][a-z0-9-]{3,}/g) || [];

export function mockJudge(item, text) {
  const sentences = String(text).split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
  const answerStems = words(text).map((w) => w.slice(0, 5));
  const criteria = (item.rubric?.criteria || []).map((c) => {
    const keys = [...new Set(words(c.text).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)))];
    const hits = keys.filter((k) => answerStems.includes(k));
    const covered = keys.length > 0 && hits.length >= Math.max(1, Math.ceil(0.4 * keys.length));
    const quote = covered ? sentences.find((s) => words(s).some((w) => hits.includes(w.slice(0, 5)))) || '' : '';
    return { id: c.id, text: c.text, weight: c.weight, covered, quote: quote.slice(0, 220) };
  });
  const total = criteria.reduce((a, c) => a + c.weight, 0) || 1;
  const coverage = criteria.filter((c) => c.covered).reduce((a, c) => a + c.weight, 0) / total;
  return { judged: true, mock: true, correct: null, coverage, criteria, label: `${Math.round(coverage * 100)}% of the rubric` };
}

export function gradeItem(item, r, { code } = {}) {
  if (!isAnswered(item, r) && !['code', 'debug'].includes(item.kind)) return null;
  switch (item.kind) {
    case 'single': case 'pattern_id': case 'case': case 'assert_reason': {
      const o = item.options.find((x) => x.id === r);
      return o ? { correct: !!o.correct, misconception: o.misconception, label: o.id } : null;
    }
    case 'multi': {
      const want = new Set(item.options.filter((o) => o.correct).map((o) => o.id));
      const got = new Set(r);
      const wrong = item.options.find((o) => got.has(o.id) && !o.correct);
      return { correct: want.size === got.size && [...want].every((x) => got.has(x)), misconception: wrong?.misconception, label: [...got].sort().join(',') };
    }
    case 'numeric': case 'estimate': case 'predict_output': return gradeValue(item, r);
    case 'complexity': {
      const t = normBigO(r.time) === normBigO(item.answer.time), s = normBigO(r.space) === normBigO(item.answer.space);
      return { correct: t && s, parts: { time: t, space: s }, label: `${r.time} / ${r.space}` };
    }
    case 'order': return { correct: item.answer.sequence.every((id, i) => r[i] === id), label: r.join('→') };
    case 'match': {
      const rows = leftRows(item).map((l) => ({ id: l.id, ok: r[l.id] === item.answer.rows[l.id] }));
      return { correct: rows.every((x) => x.ok), rows, partial: rows.filter((x) => x.ok).length / rows.length, label: rows.map((x) => `${x.id}:${r[x.id]}`).join(' ') };
    }
    case 'trace': {
      const cells = Object.entries(item.answer.cells).map(([k, v]) => {
        const got = String(r[k] ?? '').trim();
        const a = parseNumber(got), b = parseNumber(v);
        return { key: k, ok: Number.isFinite(a) && Number.isFinite(b) && /^[-+−\d.,\s]+$/.test(String(v)) ? within(a, b, 1e-6) : sameOutput(got, v) };
      });
      return { correct: cells.every((c) => c.ok), cells, partial: cells.filter((c) => c.ok).length / cells.length, label: `${cells.filter((c) => c.ok).length}/${cells.length} cells` };
    }
    case 'passage': {
      const parts = item.parts.map((p) => ({ id: p.id, result: gradeItem(p, r[p.id]) }));
      const n = parts.filter((p) => p.result?.correct).length;
      return { correct: n === parts.length, parts, partial: n / parts.length, label: `${n}/${parts.length} parts` };
    }
    case 'code': case 'debug': {
      if (!code) return null;
      const visible = code.visible || [], held = code.held || [];
      const correct = code.submitted ? visible.every(Boolean) && held.length > 0 && held.every(Boolean) : null;
      return { correct, visible, held, label: `${visible.filter(Boolean).length}/${visible.length} visible${code.submitted ? ` · ${held.filter(Boolean).length}/${held.length} held-out` : ''}` };
    }
    case 'design': case 'explain': return mockJudge(item, r);
    default: return null;
  }
}

export const countsTowardProof = (item) => !['design', 'explain'].includes(item.kind);

// Where several answers may be right, every option gets its own sentence once the question is marked, so this says
// which of the four cases it was.
// How high the box for a printed answer stands: the same for every question, so it tells nothing of the answer, and it
// grows with what the learner types.
export const answerRows = (typed) => Math.min(14, Math.max(3, String(typed ?? '').split('\n').length + 1));

// A note written for a right option often opens "Right." or "Yes:", which reads wrong to someone who picked another. Only
// a complete opening is left out; before a comma, a word that leans on the "yes" keeps it ("Yes, but").
const OPENING = /^\s*(\*\*)?(?:Right|Correct|Yes|Exactly)(\*\*)?\s*([.!:,])(\*\*)?(?=\s|$)\s*/;
const LEANS = /^(?:but|and|or|though|although|yet|so|only|if|unless|except|until|however|not|because|which)\b/i;
export function unopened(md) {
  const text = String(md || ''), m = OPENING.exec(text);
  if (!m || !m[1] !== !(m[2] || m[4])) return text;          // bold that does not close with the word: left alone
  const rest = text.slice(m[0].length);
  if (m[3] === ',' && (!rest || LEANS.test(rest))) return text;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
// picked: the learner chose this option themselves. said: the page already says "Right." for them, so the note does not
export const noteFor = (md, picked, said = false) => (picked && !said ? String(md || '') : unopened(md));
export const optionVerdict = (correct, picked) => (correct ? (picked ? 'Right pick' : 'You missed this one') : picked ? 'Not one of them' : 'Rightly left out');

// A program the question's own text already shows in a code block is not drawn a second time.
const bare = (src) => String(src || '').split('\n').map((l) => l.trimEnd()).join('\n').trim();
export function shownCode(item) {
  if (!item.code) return null;
  const fenced = [...String(item.prompt_md || '').matchAll(/```[^\n]*\n([\s\S]*?)```/g)].some((m) => bare(m[1]) === bare(item.code));
  return fenced ? null : item.code;
}

// ── how a choice is laid out ── the same order for the same learner and question
export const AR = { a: 'Both true, and R explains A', b: 'Both true, but R does not explain A', c: 'A is true, R is false', d: 'A is false, R is true' };
// Choices that are nothing but the names of things that have their own order (A, B, C, D; Script A to D) stand in it.
const LETTERED = /^[*`\s]*((?:[A-Z][a-z]+ )?)([A-Z])[*`\s.]*$/;
export function lettered(options) {
  const all = (options || []).map((o) => LETTERED.exec(o.md || ''));
  return all.length > 1 && all.every((m) => m && m[1] === all[0][1]) ? all.map((m) => m[2]) : null;
}
export function displayOptions(item, seed) {
  const at = lettered(item.options);
  if (at) return item.options.map((o, i) => [at[i], o]).sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]);
  return item.kind === 'assert_reason' ? item.options : shuffle(item.options, rng(seed ? `opts:${seed}:${item.id}` : `opts:${item.id}`));
}
