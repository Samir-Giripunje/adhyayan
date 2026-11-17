export function evalPredicate(when, vars) {
  if (!when || !vars) return false;
  const test = (c) => {
    const v = vars[c.var];
    if (v === undefined) return false;
    switch (c.op) {
      case '<': return v < c.value;
      case '<=': return v <= c.value;
      case '>': return v > c.value;
      case '>=': return v >= c.value;
      case '==': return typeof c.value === 'number' ? Math.abs(v - c.value) < 1e-9 : v === c.value;
      case '!=': return v !== c.value;
      case 'between': return v >= c.value[0] && v <= c.value[1];
      default: return false;
    }
  };
  return when.all ? when.all.every(test) : when.any ? when.any.some(test) : false;
}
