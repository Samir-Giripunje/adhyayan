import { evalOutputs, compileExpr } from './expr.js';
import { evalPredicate } from './predicate.js';
import { queueParams, queueControls, queueVars } from './queue.js';
import { ringParams, ringVars, ringLayouts } from './ring.js';
import { nearParams, nearStart, nearReach } from './near.js';
import { shardParams, shardVars, shardReach } from './shards.js';
import { quorumParams, quorumReach, quorumVars, quorumTry } from './quorum.js';
import { rowsParams, rowsState, rowsVars, rowsReach } from './rows.js';
import { lanesParams, lanesVars, lanesReach } from './lanes.js';

export const GENERIC_KINDS = ['calc', 'flow', 'trace-table', 'array', 'tree', 'compare', 'graph', 'matrix', 'plot', 'timeline', 'lanes', 'queue-sim', 'hash-ring', 'quorum-boxes', 'near-cells', 'shard-boxes', 'rows'];
export const BESPOKE = ['cosine-dial', 'embedding-map', 'onehot-dense', 'contrastive', 'chunker', 'ivf', 'hnsw', 'rrf', 'memory-calc', 'search-pipeline'];
const LIMIT = 4000;

const range = (lo, hi, step) => { const out = []; for (let v = lo, k = 0; v <= hi + 1e-9 && k < 400; v += step, k++) out.push(+v.toFixed(6)); return out; };

function grid(specs) {
  const axes = specs.map((s) => {
    const step = s.step || 1;
    const lo = s.min ?? (s.value ?? 0) - 20 * step, hi = s.max ?? (s.value ?? 0) + 20 * step;
    const n = Math.floor((hi - lo) / step + 1e-9) + 1;
    if (n <= 41) return range(lo, hi, step);
    const pick = Array.from({ length: 41 }, (_, i) => +(lo + Math.round((i * (n - 1)) / 40) * step).toFixed(6));
    return [...new Set([...pick, s.value ?? lo])];
  });
  let combos = [{}];
  specs.forEach((s, i) => {
    const next = [];
    for (const c of combos) for (const v of axes[i]) { next.push({ ...c, [s.name]: v }); if (next.length > LIMIT) break; }
    combos = next;
  });
  return combos;
}

const countNodes = (n) => 1 + (n.children || []).reduce((a, c) => a + countNodes(c), 0);
const maxDepth = (n) => 1 + Math.max(0, ...(n.children || []).map(maxDepth));

export function visualStates(widget, params = {}) {
  switch (widget) {
    case 'calc': {
      const inputs = params.inputs || [];
      const at = (vals) => evalOutputs(params.outputs || [], vals);
      return { initial: at(Object.fromEntries(inputs.map((i) => [i.name, i.value ?? 0]))), reachable: grid(inputs.map((i) => ({ ...i, value: i.value ?? 0 }))).map(at) };
    }
    case 'flow': {
      const n = (params.steps || []).length;
      const reach = [];
      for (let s = 0; s < n; s++) for (let v = 1; v <= n; v++) reach.push({ step: s, visited: v });
      return { initial: { step: -1, visited: 0 }, reachable: reach };
    }
    case 'trace-table': { const n = (params.rows || []).length, first = Math.min(1, n); return { initial: { revealed: first }, reachable: range(first, n, 1).map((r) => ({ revealed: r })) }; }
    case 'timeline': return { initial: { step: -1 }, reachable: range(-1, (params.events || []).length - 1, 1).map((s) => ({ step: s })) };
    case 'array': {
      const values = params.values || [];
      const ptrs = params.pointers || [];
      const vars = (p) => ({ ...p, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [`value_${k}`, values[v]])) });
      const specs = ptrs.map((p) => ({ name: p.name, min: 0, max: Math.max(0, values.length - 1), step: 1, value: p.at ?? 0 }));
      return { initial: vars(Object.fromEntries(ptrs.map((p) => [p.name, p.at ?? 0]))), reachable: grid(specs).map(vars) };
    }
    case 'tree': {
      if (!params.root) return { initial: { expanded: 0, depth: 0 }, reachable: [] };
      const n = countNodes(params.root), d = maxDepth(params.root);
      const reach = [];
      for (let e = 1; e <= n; e++) for (let k = 1; k <= Math.min(d, e); k++) reach.push({ expanded: e, depth: k });
      return { initial: { expanded: 0, depth: 0 }, reachable: reach };
    }
    case 'compare': {
      const vs = params.variants || [];
      const at = (i) => ({ variant: i, ...(vs[i]?.metrics || {}) });
      return { initial: at(0), reachable: vs.map((_, i) => at(i)) };
    }
    case 'graph': {
      const n = (params.nodes || []).length;
      const reach = [];
      for (let s = 0; s < n; s++) for (let v = 1; v <= n; v++) reach.push({ selected: s, visited: v });
      return { initial: { selected: -1, visited: 0 }, reachable: reach };
    }
    case 'matrix': {
      const vals = params.values || [];
      return { initial: {}, reachable: vals.flatMap((r, i) => r.map((v, j) => ({ row: i, col: j, value: v }))) };
    }
    case 'plot': {
      const sliders = params.sliders || [];
      for (const c of params.curves || []) compileExpr(c.expr);
      const bad = [...plotPointIssues(params), ...plotMarkerIssues(params)];
      if (bad.length) throw new Error(bad.join('; '));
      return { initial: Object.fromEntries(sliders.map((s) => [s.name, s.value])), reachable: grid(sliders) };
    }
    case 'queue-sim': {
      // every setting of the controls the author opens up (each on its own grid, all of it: a task at 75 workers must
      // be reachable at exactly 75), with and without "This is my answer" pressed there
      const P = queueParams(params);
      const ctrls = queueControls(P);
      for (const [k, c] of ctrls) {
        if (!(c.value >= c.min && c.value <= c.max)) throw new Error(`${k} starts at ${c.value}, outside ${c.min} to ${c.max}`);
        if (!['arrivals', 'limit'].includes(k) && c.min <= 0) throw new Error(`${k} must stay above 0 (min ${c.min})`);
      }
      if (!(P.workers.value > 0)) throw new Error('workers must be above 0');
      const axes = ctrls.map(([k, c]) => [k, range(c.min, c.max, c.step || 1)]);
      let combos = [{ workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value }];
      // a queue with a limit or a cap has up to five controls: room for all of their settings
      const room = P.limit || P.cap ? 100 * LIMIT : LIMIT;
      for (const [k, vals] of axes) { const next = []; for (const x of combos) for (const v of vals) if (next.length < room) next.push({ ...x, [k]: v }); combos = next; }
      const at = (c, answered = 0) => queueVars(P, { ...c, answered });
      return { initial: at({ workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value }), reachable: combos.flatMap((c) => [at(c), at(c, c.workers)]) };
    }
    case 'lanes': {
      const P = lanesParams(params);
      return { initial: lanesVars(P, 0, P.probe?.start ?? null, 0, 1), reachable: lanesReach(P) };
    }
    case 'hash-ring': {
      const P = ringParams(params);
      const chosen = ['', ...P.keys.map((k) => k.id)];
      return { initial: ringVars(P, P.servers.map((x) => x.id)), reachable: ringLayouts(P).flatMap((on) => { const v = ringVars(P, on); return chosen.map((c) => ({ ...v, chosen_key: c })); }) };
    }
    case 'near-cells': {
      const P = nearParams(params);
      return { initial: nearStart(P), reachable: nearReach(P) };
    }
    case 'quorum-boxes': {
      const P = quorumParams(params);
      return { initial: quorumVars(P.saved, P.asked, quorumTry({}, P.saved, P.asked)), reachable: quorumReach(P) };
    }
    case 'rows': {
      const P = rowsParams(params);
      return { initial: rowsVars(P, rowsState(P, [])), reachable: rowsReach(P) };
    }
    case 'shard-boxes': {
      const P = shardParams(params);
      return { initial: shardVars(P, P.rules[0].id, null), reachable: shardReach(P) };
    }
    default: return null;
  }
}

// A slider plot may label named points on its curves: params.points = [{ curve (a curve's label, or its number from 0), x (a number
// in the x range, "start" or "end"), label? }], at most 6. The page marks each with a dot and "label: value" read from the curve at
// the sliders' current values, so the number never has to be written into the question.
export const PLOT_POINTS_MAX = 6;
export function plotPointIssues(params = {}) {
  const pts = params.points;
  if (pts == null) return [];
  if (!Array.isArray(pts)) return ['points must be a list'];
  const out = [];
  const curves = params.curves || [];
  const X = params.x || {};
  if (pts.length > PLOT_POINTS_MAX) out.push(`${pts.length} labelled points (at most ${PLOT_POINTS_MAX})`);
  pts.forEach((p, i) => {
    const at = `point ${i + 1}`;
    if (!p || typeof p !== 'object') { out.push(`${at} is not an object`); return; }
    const c = typeof p.curve === 'number' ? curves[p.curve] : p.curve == null ? (curves.length === 1 ? curves[0] : undefined) : curves.find((q) => q.label === p.curve);
    if (!c) out.push(`${at} names curve ${JSON.stringify(p.curve)}, which is not one of: ${curves.map((q) => q.label).join(', ')}`);
    if (!(p.x === 'start' || p.x === 'end' || (Number.isFinite(p.x) && p.x >= X.min && p.x <= X.max))) out.push(`${at}: x must be "start", "end" or a number from ${X.min} to ${X.max}`);
    if (p.label != null && String(p.label).trim().split(/\s+/).length > 6) out.push(`${at}: label is over 6 words`);
  });
  return out;
}

// A slider plot may draw author-set markers (app batch 7, item 6): params.markers = [{ x (a number in the x range): a
// vertical line, or y (a number in the y range): a horizontal line; label (1–6 words) }], at most 4. A marker stays put
// as the sliders move, so it can name a fixed place the learner steers the curve towards ("330 s worst case").
export const PLOT_MARKERS_MAX = 4;
export function plotMarkerIssues(params = {}) {
  const ms = params.markers;
  if (ms == null) return [];
  if (!Array.isArray(ms)) return ['markers must be a list'];
  const out = [];
  const X = params.x || {};
  const Y = params.y || {};
  if (ms.length > PLOT_MARKERS_MAX) out.push(`${ms.length} markers (at most ${PLOT_MARKERS_MAX})`);
  ms.forEach((m, i) => {
    const at = `marker ${i + 1}`;
    if (!m || typeof m !== 'object') { out.push(`${at} is not an object`); return; }
    const hasX = m.x != null, hasY = m.y != null;
    if (hasX === hasY) out.push(`${at}: give x (a vertical line) or y (a horizontal line), not ${hasX ? 'both' : 'neither'}`);
    else if (hasX && !(Number.isFinite(m.x) && m.x >= X.min && m.x <= X.max)) out.push(`${at}: x must be a number from ${X.min} to ${X.max}`);
    else if (hasY && !(Number.isFinite(m.y) && (Y.min == null || m.y >= Y.min) && (Y.max == null || m.y <= Y.max))) out.push(`${at}: y must be a number${Y.min != null && Y.max != null ? ` from ${Y.min} to ${Y.max}` : ''}`);
    const words = typeof m.label === 'string' ? m.label.trim().split(/\s+/).filter(Boolean).length : 0;
    if (!words) out.push(`${at}: needs a label`);
    else if (words > 6) out.push(`${at}: label is over 6 words`);
  });
  return out;
}
// The markers a plot draws: [{ axis: 'x' | 'y', at, label }]; none when any marker is wrong (the gate names it).
export function plotMarkers(params = {}) {
  if (plotMarkerIssues(params).length) return [];
  return (params.markers || []).map((m) => (m.x != null ? { axis: 'x', at: m.x, label: m.label.trim() } : { axis: 'y', at: m.y, label: m.label.trim() }));
}

// The labelled points of a plot at the sliders' current values: [{ k (the curve's number), x, y, label: "name: value" }].
// A point whose curve does not evaluate there (NaN) is left out.
export function plotLabelled(params = {}, vals = {}, fmtY = (v) => String(Math.round(v * 1000) / 1000)) {
  if (plotPointIssues(params).length) return [];
  const curves = params.curves || [];
  const X = params.x || { min: 0, max: 1 };
  return (params.points || []).flatMap((p) => {
    const k = typeof p.curve === 'number' ? p.curve : p.curve == null ? 0 : curves.findIndex((q) => q.label === p.curve);
    const x = p.x === 'start' ? X.min : p.x === 'end' ? X.max : p.x;
    let y;
    try { y = compileExpr(curves[k].expr)({ ...vals, x }); } catch { y = NaN; }
    return Number.isFinite(y) ? [{ k, x, y, label: p.label ? `${p.label}: ${fmtY(y)}` : fmtY(y) }] : [];
  });
}

export function checkVisual(block, { bespoke = BESPOKE, fallback = {} } = {}) {
  const issues = [];
  const where = `visual ${block.id || block.widget}`;
  if (bespoke.includes(block.widget)) return (block.tasks || []).length ? [] : [`${where}: no tasks`];
  let st;
  try { st = visualStates(block.widget, block.params); } catch (e) { return [`${where}: params do not evaluate (${e.message})`]; }
  if (!st) return [`${where}: widget "${block.widget}" is neither registered nor a generic kind (${GENERIC_KINDS.join(', ')})${fallback[block.widget] ? `; use "${fallback[block.widget]}" (framework/visual-fallback.json) and request the widget` : ''}`];
  if (!(block.tasks || []).length && block.widget !== 'rows' && block.widget !== 'lanes') issues.push(`${where}: no tasks`); // (rows and lanes may stand as a picture one works)
  for (const t of block.tasks || []) {
    if (evalPredicate(t.when, st.initial)) issues.push(`${where} task ${t.id}: true at the initial params (must start false)`);
    if (!st.reachable.some((s) => evalPredicate(t.when, s))) issues.push(`${where} task ${t.id}: not reachable by any input the widget allows`);
  }
  return issues;
}
