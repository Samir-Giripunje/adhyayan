// A graph with sliders (a `visual` block of the kind "plot"), worked out for a box of a given size: where its curves,
// ticks and marks go, and what a curve is worth at a point. Pure; it is drawn by app/views/desk/tool.js.
import { compileExpr } from './expr.js';
import { niceTicks } from './diagram-layout.js';
import { plotMarkers, plotLabelled } from './vstate.js';

const N = 120;
export const amount = (v) => (!Number.isFinite(v) ? '–' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : String(+v.toPrecision(3)));

// an author who counts whole things says so: x.step (1 for servers), and the line across the graph stops only there
const stepOf = (x) => { if (x.step > 0) return x.step; const raw = (x.max - x.min) / 100; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999); };

export function plotModel(params = {}, vals = {}, { w = 800, h = 400 } = {}) {
  const X = params.x || { min: 0, max: 1 };
  const first = Object.fromEntries((params.sliders || []).map((s) => [s.name, s.value]));
  const worth = (expr) => { let f; try { f = compileExpr(expr); } catch { return () => NaN; } return (v, x) => { try { return f({ ...v, x }); } catch { return NaN; } }; };
  const made = (params.curves || []).map((c, k) => ({ k, label: c.label, of: worth(c.expr) }));
  const xs = Array.from({ length: N + 1 }, (_, i) => X.min + ((X.max - X.min) * i) / N);
  const now = made.map((c) => xs.map((x) => c.of(vals, x)));
  const was = made.map((c) => xs.map((x) => c.of(first, x)));
  const flat = now.flat().filter(Number.isFinite);
  const lo = params.y?.min ?? Math.min(0, ...flat), hi = params.y?.max ?? Math.max(1, ...flat);
  const say = (t) => (Math.abs(t) >= 1000 ? t.toLocaleString('en-US') : String(+t.toPrecision(6)));
  const pct = /\(%\)\s*$/.test(params.y?.label || '') ? '%' : '';
  const inside = (a, b) => (t) => t >= a - 1e-9 && t <= b + 1e-9;
  const yv = niceTicks(lo, hi, h > 150 ? 5 : 3).filter(inside(lo, hi)), xv = niceTicks(X.min, X.max, 8).filter(inside(X.min, X.max));
  // (the last number under the axis stands centred on its mark: half of it needs room to the right of the graph)
  const l = Math.max(...yv.map((t) => (say(t) + pct).length)) * 8 + 16, r = w - Math.max(14, say(xv.at(-1) ?? X.max).length * 4 + 4), t = 34, b = h - 58;
  const xOf = (x) => l + ((x - X.min) / (X.max - X.min || 1)) * (r - l);
  const yOf = (y) => (Number.isFinite(y) ? b - ((Math.max(lo, Math.min(hi, y)) - lo) / (hi - lo || 1)) * (b - t) : null);
  const path = (ys) => ys.map((y, i) => (Number.isFinite(y) ? `${i && Number.isFinite(ys[i - 1]) ? 'L' : 'M'}${xOf(xs[i]).toFixed(1)} ${yOf(y).toFixed(1)}` : '')).join('');
  const step = stepOf(X);
  const snap = (x) => +Math.max(X.min, Math.min(X.max, X.min + Math.round((x - X.min) / step) * step)).toFixed(6);
  // How far the nearest curve (or the dotted one it was) stays from a line of small type of that width at (x0, base line y).
  const lines = [...now, ...was];
  const gap = (x0, wide, y) => Math.min(...lines.flatMap((ys) => ys.map((v, i) => {
    const x = xOf(xs[i]), c = yOf(v);
    return c == null || x < x0 - 6 || x > x0 + wide + 6 ? Infinity : Math.max(y - 12 - c, c - y - 4, 0);
  })));
  // A mark's name. A level line's stands over or under it, at the start, the end or between: where no curve strikes it.
  const marks = plotMarkers(params).map((m) => {
    if (m.axis === 'x') return { d: `M${xOf(m.at)} ${t}V${b}`, x: xOf(m.at) + (xOf(m.at) > w / 2 ? -7 : 7), y: t + 12, anchor: xOf(m.at) > w / 2 ? 'end' : 'start', label: m.label };
    const level = yOf(m.at), wide = String(m.label).length * 7.5;
    const starts = [l + 10, r - 10 - wide, (l + r - wide) / 2, l + (r - l) / 4, l + ((r - l) * 3) / 4 - wide];
    const ways = [-7, 17].flatMap((d) => starts.map((x0) => ({ x0, y: level + d, free: gap(x0, wide, level + d) })));
    const best = ways.find((o) => o.free >= 3) || ways.sort((o, u) => u.free - o.free)[0];
    const at = best.x0 === starts[1] ? { x: r - 10, anchor: 'end' } : { x: best.x0, anchor: 'start' };
    return { d: `M${l} ${level}H${r}`, ...at, y: best.y, label: m.label };
  });
  // the points an author named: a ring on the curve, its name and what it is worth on the side with more room, above or below where no curve runs
  const points = plotLabelled(params, vals, amount).map((q) => {
    const x = xOf(q.x), y = yOf(q.y), left = x > (l + r) / 2;
    const { label } = q, wide = label.length * 7.5, tx = x + (left ? -9 : 9);
    const ways = [-12, 22, -28, 38, -44, 54, -60, 70, -76, 86, -92, 102, -110, 120].map((d) => y + d).filter((ty) => ty > t + 10 && ty < b - 6).map((ty) => ({ ty, free: gap(left ? tx - wide : tx, wide, ty) }));
    const { ty } = ways.find((o) => o.free >= 3) || ways.sort((o, u) => u.free - o.free)[0] || { ty: y - 12 };
    return { k: q.k, x, y, label, tx, ty, anchor: left ? 'end' : 'start' };
  });
  return {
    points,
    w, h, l, r, t, b, xOf, yOf, marks,
    xAt: (px) => snap(X.min + ((px - l) / (r - l)) * (X.max - X.min)),
    start: snap(X.min + (X.max - X.min) * 0.4),
    xName: X.label || 'x', yName: params.y?.label || '',
    xTicks: xv.map((v) => ({ v, x: xOf(v), say: say(v) })), yTicks: yv.map((v) => ({ v, y: yOf(v), say: say(v) + pct })),
    curves: made.map((c, i) => ({ k: c.k, label: c.label, f: (x) => c.of(vals, x), d: path(now[i]), was: path(was[i]), moved: now[i].some((y, j) => Math.abs(y - was[i][j]) > 1e-9) })),
  };
}
plotModel.step = stepOf;
