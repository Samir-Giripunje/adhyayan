// His working beside an estimate: one sum a line, and what each comes to. Pure; drawn by app/views/desk/asks.js.
//   2,100 × 0.0002        → 0.42
//   day = 24 * 3600       → 86,400, and the lines under it may use the name: 6 million / day
// A line that is no sum is a note of his: it comes to nothing, and nothing is said about it.
import { compileExpr } from './expr.js';

const BIG = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
const plain = (s) => s.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3')
  .replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)')
  .replace(/(\d+(?:\.\d+)?)\s*(k|thousand|m|million|bn?|billion)\b/gi, (_, n, w) => `(${n}*${BIG[w.toLowerCase()]})`)
  .replace(/(\d|\))\s*x\s*(?=[\d(])/gi, '$1*');
const nameOf = (s) => s.trim().toLowerCase().replace(/\s+/g, '_');

// → one entry a line: its value, or null
export function padValues(text) {
  const names = {};
  return String(text ?? '').split('\n').map((line) => {
    const [, name, sum] = /^\s*(?:([a-z][a-z0-9_ ]*?)\s*=)?(.*)$/i.exec(line);
    let src = plain(sum.replace(/=\s*$/, ''));
    for (const n of Object.keys(names).sort((a, b) => b.length - a.length)) src = src.replace(new RegExp(`\\b${n.replace(/_/g, '[ _]')}\\b`, 'gi'), n);
    let v;
    try { v = compileExpr(src)(names); } catch { return null; }
    if (!Number.isFinite(v)) return null;
    if (name) names[nameOf(name)] = v;
    return /[-+*/^()]|[a-z]/i.test(src.trim()) || name ? +v.toPrecision(12) : null; // a number alone is no sum
  });
}
// How a value is written beside its line, and as an answer
export const padSay = (v) => (Math.abs(v) >= 1e4 ? (+v.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(+v.toPrecision(5)));
