// A number the way a person writes it, for a calculator and the labels beside it: 30,000 and 0.00000003, never 3.00e+4.
// digits: the places kept after the point. A number too small for them keeps its first two figures, so it never reads
// as 0; one too small or too big to count the zeros of is written with a power of ten (3 × 10⁻¹²).
const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const power = (x) => {
  const [m, e] = x.toExponential(1).split('e');
  return `${m.replace(/\.0$/, '')} × 10${e < 0 ? '⁻' : ''}${String(Math.abs(e)).replace(/\d/g, (d) => UP[d])}`;
};
export function sayNumber(x, digits = 3) {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a < 1e-12) return '0'; // what is left over from a subtraction
  if (a < 1e-9 || a >= 1e15) return power(x);
  if (a < 1e-3) return x.toLocaleString('en-US', { maximumSignificantDigits: 2 });
  return x.toLocaleString('en-US', { maximumFractionDigits: digits });
}
