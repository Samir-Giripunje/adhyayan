import { traceCells } from './stock.js';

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

export function parseNumber(s) {
  const m = /^\s*([-+−]?\s*[\d,]*\.?\d+(?:e[-+]?\d+)?)\s*([kmgbt]?)/i.exec(String(s).replace(/−/g, '-').replace(/\s+/g, ''));
  if (!m) return NaN;
  const x = parseFloat(m[1].replace(/,/g, '').replace(/\s/g, ''));
  const mult = { '': 1, k: 1e3, m: 1e6, g: 1e9, b: 1e9, t: 1e12 }[m[2].toLowerCase()];
  return x * mult;
}

const normText = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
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
    const correct = normText(r) === normText(a.value);
    return { correct, label: normText(r) };
  }
  const x = parseNumber(r);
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
        return { key: k, ok: Number.isFinite(a) && Number.isFinite(b) && /^[-+−\d.,\s]+$/.test(String(v)) ? within(a, b, 1e-6) : normText(got) === normText(v) };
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
