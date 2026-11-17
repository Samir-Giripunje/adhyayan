const FN = { sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, log: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp, pow: Math.pow, round: Math.round, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, acos: Math.acos };
const CONST = { pi: Math.PI, e: Math.E };

function tokens(src) {
  const out = [];
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(\*\*|[-+*/^(),]))/gy;
  let m;
  re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    m = re.exec(src);
    if (!m) { if (/^\s*$/.test(src.slice(at))) break; throw new Error(`unexpected "${src.slice(at, at + 8)}"`); }
    if (m[1]) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2]) out.push({ t: 'id', v: m[2] });
    else if (m[3]) out.push({ t: 'op', v: m[3] === '**' ? '^' : m[3] });
  }
  return out;
}

export function compileExpr(src) {
  const ts = tokens(String(src));
  let i = 0;
  const peek = () => ts[i];
  const eat = (v) => { if (peek()?.v === v) { i++; return true; } return false; };
  const expect = (v) => { if (!eat(v)) throw new Error(`expected "${v}"`); };
  const expr = () => { let a = term(); for (;;) { if (eat('+')) { const l = a, r = term(); a = (s) => l(s) + r(s); } else if (eat('-')) { const l = a, r = term(); a = (s) => l(s) - r(s); } else return a; } };
  const term = () => { let a = unary(); for (;;) { if (eat('*')) { const l = a, r = unary(); a = (s) => l(s) * r(s); } else if (eat('/')) { const l = a, r = unary(); a = (s) => l(s) / r(s); } else return a; } };
  const unary = () => { if (eat('-')) { const a = unary(); return (s) => -a(s); } if (eat('+')) return unary(); return power(); };
  const power = () => { const b = atom(); if (eat('^')) { const e = unary(); return (s) => Math.pow(b(s), e(s)); } return b; };
  const atom = () => {
    const tk = ts[i++];
    if (!tk) throw new Error('unexpected end');
    if (tk.t === 'num') return () => tk.v;
    if (tk.t === 'op' && tk.v === '(') { const a = expr(); expect(')'); return a; }
    if (tk.t === 'id') {
      if (eat('(')) {
        const f = FN[tk.v];
        if (!f) throw new Error(`unknown function ${tk.v}`);
        const args = [];
        if (!eat(')')) { do args.push(expr()); while (eat(',')); expect(')'); }
        return (s) => f(...args.map((a) => a(s)));
      }
      if (tk.v in CONST) return () => CONST[tk.v];
      return (s) => { if (!(tk.v in s)) throw new Error(`unknown name ${tk.v}`); return Number(s[tk.v]); };
    }
    throw new Error(`unexpected "${tk.v}"`);
  };
  const fn = expr();
  if (i < ts.length) throw new Error(`unexpected "${ts[i].v}"`);
  return fn;
}

export function evaluate(src, scope = {}) {
  return compileExpr(src)(scope);
}

export function evalOutputs(outputs, inputs) {
  const scope = { ...inputs };
  for (const o of outputs) {
    try { scope[o.name] = evaluate(o.expr, scope); } catch { scope[o.name] = NaN; }
  }
  return scope;
}
