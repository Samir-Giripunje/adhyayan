import { rng, shuffle, gradeRubric } from './util.js';

export function grade(q, choice) {
  if (choice == null || choice === '' || (Array.isArray(choice) && !choice.length && q.kind !== 'order')) return null;
  switch (q.kind) {
    case 'mcq': {
      const o = q.options.find((x) => x.id === choice);
      return { correct: !!o?.correct, misconception: o?.misconception, label: o ? stripMd(o.md) : '' };
    }
    case 'multi': {
      const want = new Set(q.options.filter((o) => o.correct).map((o) => o.id));
      const got = new Set(choice);
      const correct = want.size === got.size && [...want].every((x) => got.has(x));
      const wrongPick = q.options.find((o) => got.has(o.id) && !o.correct);
      return { correct, misconception: wrongPick?.misconception, label: [...got].join(',') };
    }
    case 'numeric': {
      const x = parseFloat(String(choice).replace(/,/g, '').replace(/[^0-9eE+\-.]/g, ''));
      if (!Number.isFinite(x)) return null;
      const a = q.answer;
      const correct = Math.abs(x - a.value) <= a.tolerance + 1e-9 * Math.max(1, Math.abs(a.value));
      const cw = !correct && (a.common_wrong || []).find((w) => Math.abs(x - w.value) <= Math.max(a.tolerance, Math.abs(w.value) * 0.01, 0.005));
      return { correct, misconception: cw?.misconception, commonWrong: cw, label: String(x), value: x };
    }
    case 'order': {
      const correct = q.answer.sequence.every((id, i) => choice[i] === id);
      return { correct, label: choice.join('→') };
    }
    case 'short': {
      const r = gradeRubric(String(choice), q.answer.rubric);
      const n = r.results.filter((x) => x.covered).length;
      return { correct: n >= q.answer.pass, rubric: r, label: `${n}/${q.answer.rubric.length} points` };
    }
    default: return null;
  }
}

export const stripMd = (m) => (Array.isArray(m) ? m.join(' ') : String(m)).replace(/[*_`]/g, '').slice(0, 120);

export function initialOrder(q) {
  const r = rng(q.id);
  let s = shuffle(q.options.map((o) => o.id), r);
  if (s.every((id, i) => id === q.answer.sequence[i])) s = s.slice(1).concat(s[0]);
  return s;
}
