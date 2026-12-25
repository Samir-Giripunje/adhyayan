import { html, useState, useEffect, useRef, useMemo, Md, cx, clamp } from './lib.js';
import { evalOutputs, compileExpr } from './core/expr.js';
import { queueAt, queueParams, queueControls, queueVars, queueReadouts, queueOrigin, queueSays, fmtQ, fmtFine, sayRate } from './core/queue.js';
import { ringParams, ringState, ringVars, ringArcs, ringCopies, percent } from './core/ring.js';
import { nearParams, nearState, nearVars, clampDot, sideText, distText } from './core/near.js';
import { quorumParams, quorumHears, quorumSizes, quorumTry, quorumBoard, quorumVars } from './core/quorum.js';
import { ShardBoxes } from './shard-boxes.js';
import { Rows } from './rows.js';
import { useOpens, Why } from './opens.js';
import { Lanes } from './lanes.js';
import { niceTicks, fmtNum } from './core/diagram-layout.js';
import { plotLabelled, plotMarkers } from './core/vstate.js';
import { Button } from './views/kit.js';
import { sayNumber } from './core/say-number.js';

function useReport(onState, vars, deps) {
  const first = useRef(true);
  const touched = useRef(false);
  useEffect(() => { onState?.(vars, touched.current && !first.current); first.current = false; }, deps);
  return () => { touched.current = true; };
}

const num = sayNumber;

function Calc({ params = {}, onState }) {
  const inputs = params.inputs || [];
  const outputs = params.outputs || [];
  const [vals, setVals] = useState(() => Object.fromEntries(inputs.map((i) => [i.name, i.value ?? 0])));
  const scope = evalOutputs(outputs, vals);
  const touch = useReport(onState, scope, [JSON.stringify(vals)]);
  const set = (name, v) => { touch(); setVals({ ...vals, [name]: v }); };
  return html`<div class="gv gv-calc">
    <div class="gv-inputs">${inputs.map((i) => html`<label class="gv-in">
      <span>${i.label || i.name}</span>
      <span class="gv-stepper">
        <button class="icon-btn" aria-label=${`decrease ${i.label || i.name}`} onClick=${() => set(i.name, clamp(+(vals[i.name] - (i.step || 1)).toFixed(6), i.min ?? -Infinity, i.max ?? Infinity))}>−</button>
        <input type="number" step=${i.step || 1} min=${i.min} max=${i.max} value=${vals[i.name]} onInput=${(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) set(i.name, v); }} aria-label=${i.label || i.name} />
        <button class="icon-btn" aria-label=${`increase ${i.label || i.name}`} onClick=${() => set(i.name, clamp(+(vals[i.name] + (i.step || 1)).toFixed(6), i.min ?? -Infinity, i.max ?? Infinity))}>+</button>
      </span></label>`)}</div>
    <dl class="readout">${outputs.map((o, k) => html`<div class=${cx('readout-row', k === outputs.length - 1 && 'big')}><dt>${o.label || o.name}</dt><dd>${num(scope[o.name], o.digits ?? 3)}</dd></div>`)}</dl>
  </div>`;
}

function Flow({ params = {}, onState }) {
  const steps = params.steps || [];
  const [step, setStep] = useState(-1);
  const [seen, setSeen] = useState(() => new Set());
  const touch = useReport(onState, { step, visited: seen.size }, [step, seen.size]);
  const go = (i) => { touch(); setStep(i); setSeen(new Set([...seen, i])); };
  return html`<div class="gv gv-flow">
    <ol class="flow-steps">${steps.map((s, i) => html`<li class=${cx(i === step && 'on', seen.has(i) && 'seen')}>
      <button onClick=${() => go(i)} aria-current=${i === step ? 'step' : undefined}><span class="flow-n">${i + 1}</span><span>${s.label}</span></button>
      ${i < steps.length - 1 && html`<span class="flow-arrow" aria-hidden="true">→</span>`}</li>`)}</ol>
    <div class="flow-detail">${step >= 0 ? html`<${Md} src=${steps[step].detail_md || steps[step].label} />` : html`<p class="small muted">Press <b>Next</b> or click a step to walk the flow.</p>`}</div>
    <div class="btn-row"><${Button} size="sm" disabled=${step <= 0} onClick=${() => go(step - 1)}>Back</${Button}><${Button} variant="primary" size="sm" disabled=${step >= steps.length - 1} onClick=${() => go(step + 1)}>Next</${Button}><span class="small muted">${seen.size}/${steps.length} visited</span></div>
  </div>`;
}

function TraceTable({ params = {}, onState }) {
  const rows = params.rows || [];
  const first = Math.min(1, rows.length);
  const [revealed, setRevealed] = useState(first);
  const touch = useReport(onState, { revealed }, [revealed]);
  return html`<div class="gv gv-trace">
    <div class="tbl-scroll"><table class="trace-tbl"><thead><tr>${(params.columns || []).map((c) => html`<th><${Md} src=${String(c)} inline /></th>`)}</tr></thead>
      <tbody>${rows.map((r, i) => html`<tr class=${cx(i < revealed ? 'shown' : 'hidden', i === revealed - 1 && 'latest')}>${r.map((c) => html`<td>${i < revealed ? html`<${Md} src=${String(c)} inline />` : '·'}</td>`)}</tr>`)}</tbody></table></div>
    ${params.caption && html`<p class="small muted"><${Md} src=${params.caption} inline /></p>`}
    <div class="btn-row"><${Button} variant="primary" size="sm" disabled=${revealed >= rows.length} onClick=${() => { touch(); setRevealed(revealed + 1); }}>Next row</${Button}><${Button} variant="ghost" size="sm" disabled=${revealed <= first} onClick=${() => { touch(); setRevealed(first); }}>Reset</${Button}><span class="small muted">${revealed}/${rows.length} rows</span></div>
  </div>`;
}

function ArrayViz({ params = {}, onState }) {
  const values = params.values || [];
  const [ptr, setPtr] = useState(() => Object.fromEntries((params.pointers || []).map((p) => [p.name, p.at ?? 0])));
  const vars = { ...ptr, ...Object.fromEntries(Object.entries(ptr).map(([k, v]) => [`value_${k}`, values[v]])) };
  const touch = useReport(onState, vars, [JSON.stringify(ptr)]);
  const move = (name, d) => { touch(); setPtr({ ...ptr, [name]: clamp(ptr[name] + d, 0, values.length - 1) }); };
  return html`<div class="gv gv-array">
    <div class="arr">${values.map((v, i) => html`<div class=${cx('arr-cell', Object.values(ptr).includes(i) && 'hot')}><span class="arr-v">${String(v)}</span><span class="arr-i">${i}</span>
      <span class="arr-ptrs">${Object.entries(ptr).filter(([, at]) => at === i).map(([n]) => html`<b>${n}</b>`)}</span></div>`)}</div>
    <div class="btn-row">${Object.keys(ptr).map((n) => html`<span class="seg"><button class="seg-btn" aria-label=${`move ${n} left`} onClick=${() => move(n, -1)}>◀</button><span class="seg-btn on">${n} = ${ptr[n]}</span><button class="seg-btn" aria-label=${`move ${n} right`} onClick=${() => move(n, 1)}>▶</button></span>`)}</div>
  </div>`;
}

function TreeNode({ node, depth, open, toggle, path }) {
  const isOpen = open.has(path);
  const kids = node.children || [];
  return html`<li><button class=${cx('tree-node', isOpen && 'open', !kids.length && 'leaf')} onClick=${() => toggle(path, depth)} aria-expanded=${kids.length ? isOpen : undefined}>
      ${kids.length ? html`<span class="tree-caret">${isOpen ? '▾' : '▸'}</span>` : html`<span class="tree-caret">•</span>`}<span>${node.label}</span></button>
    ${isOpen && node.detail_md && html`<div class="tree-detail"><${Md} src=${node.detail_md} /></div>`}
    ${isOpen && kids.length > 0 && html`<ul>${kids.map((c, i) => html`<${TreeNode} node=${c} depth=${depth + 1} open=${open} toggle=${toggle} path=${`${path}.${i}`} />`)}</ul>`}</li>`;
}

function Tree({ params = {}, onState }) {
  const [open, setOpen] = useState(() => new Set());
  const [depth, setDepth] = useState(0);
  const touch = useReport(onState, { expanded: open.size, depth }, [open.size, depth]);
  const toggle = (path, d) => { touch(); const n = new Set(open); if (n.has(path)) n.delete(path); else { n.add(path); setDepth(Math.max(depth, d + 1)); } setOpen(n); };
  return params.root ? html`<div class="gv gv-tree"><ul class="tree"><${TreeNode} node=${params.root} depth=${0} open=${open} toggle=${toggle} path="0" /></ul></div>` : null;
}

function CompareViz({ params = {}, onState }) {
  const variants = params.variants || [];
  const [i, setI] = useState(0);
  const v = variants[i] || {};
  const touch = useReport(onState, { variant: i, ...(v.metrics || {}) }, [i]);
  const maxOf = (k) => Math.max(...variants.map((x) => Math.abs(x.metrics?.[k] ?? 0)), 1e-9);
  return html`<div class="gv gv-compare">
    <div class="seg" role="tablist">${variants.map((x, k) => html`<button role="tab" aria-selected=${k === i} class=${cx('seg-btn', k === i && 'on')} onClick=${() => { touch(); setI(k); }}>${x.label}</button>`)}</div>
    <div class="cmp-body"><${Md} src=${v.md} />
      ${v.metrics && html`<div class="cmp-metrics">${Object.entries(v.metrics).map(([k, val]) => html`<div class="cmp-m"><span>${k}</span><span class="bar"><i style=${`width:${Math.round((Math.abs(val) / maxOf(k)) * 100)}%`}></i></span><b>${num(val)}</b></div>`)}</div>`}</div>
  </div>`;
}

function Graph({ params = {}, onState }) {
  const nodes = params.nodes || [];
  const edges = params.edges || [];
  const [sel, setSel] = useState(-1);
  const [seen, setSeen] = useState(() => new Set());
  const touch = useReport(onState, { selected: sel, visited: seen.size }, [sel, seen.size]);
  const idx = Object.fromEntries(nodes.map((n, i) => [n.id, i]));
  const near = new Set(sel < 0 ? [] : edges.filter((e) => idx[e[0]] === sel || (!params.directed && idx[e[1]] === sel)).map((e) => (idx[e[0]] === sel ? idx[e[1]] : idx[e[0]])));
  const P = (n) => [20 + n.x * 3.6, 16 + n.y * 2.2];
  return html`<div class="gv gv-graph"><svg class="w-svg" viewBox="0 0 400 252" role="img" aria-label="graph">
    ${params.directed && html`<defs><marker id="gv-arrow" viewBox="0 0 10 10" refX="16" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="gv-arrow" /></marker></defs>`}
    ${edges.map((e) => { const a = nodes[idx[e[0]]], b = nodes[idx[e[1]]]; if (!a || !b) return null; const [x1, y1] = P(a), [x2, y2] = P(b); const hot = idx[e[0]] === sel || idx[e[1]] === sel; return html`<line class=${cx('gv-edge', hot && 'hot')} x1=${x1} y1=${y1} x2=${x2} y2=${y2} marker-end=${params.directed ? 'url(#gv-arrow)' : undefined} />`; })}
    ${nodes.map((n, i) => { const [x, y] = P(n); return html`<g class=${cx('gv-node', i === sel && 'sel', near.has(i) && 'near', seen.has(i) && 'seen')} onClick=${() => { touch(); setSel(i); setSeen(new Set([...seen, i])); }} tabindex="0" role="button" aria-label=${n.label}><circle cx=${x} cy=${y} r="12" /><text x=${x} y=${y + 27}>${n.label}</text></g>`; })}
  </svg><p class="small muted">${sel >= 0 ? `${nodes[sel].label}: ${near.size} neighbour${near.size === 1 ? '' : 's'}` : 'Click a node to see its neighbours.'} · ${seen.size}/${nodes.length} visited</p></div>`;
}

function Matrix({ params = {}, onState }) {
  const values = params.values || [];
  const [cell, setCell] = useState(null);
  const flat = values.flat().filter(Number.isFinite);
  const lo = Math.min(...flat), hi = Math.max(...flat);
  const v = cell ? values[cell[0]][cell[1]] : null;
  const touch = useReport(onState, cell ? { row: cell[0], col: cell[1], value: v } : {}, [cell?.[0], cell?.[1]]);
  return html`<div class="gv gv-matrix"><div class="tbl-scroll"><table class="mx"><thead><tr><th></th>${(params.cols || []).map((c) => html`<th>${c}</th>`)}</tr></thead>
    <tbody>${values.map((r, i) => html`<tr><th>${params.rows?.[i]}</th>${r.map((x, j) => html`<td><button class=${cx('mx-cell', cell && cell[0] === i && cell[1] === j && 'sel')} style=${`--h:${hi > lo ? (x - lo) / (hi - lo) : 0}`} onClick=${() => { touch(); setCell([i, j]); }}>${num(x, 2)}</button></td>`)}</tr>`)}</tbody></table></div>
    <p class="small muted">${cell ? `${params.rows?.[cell[0]]} × ${params.cols?.[cell[1]]} = ${num(v)}` : 'Click a cell.'}</p></div>`;
}

function Plot({ params = {}, onState }) {
  const sliders = params.sliders || [];
  const [vals, setVals] = useState(() => Object.fromEntries(sliders.map((s) => [s.name, s.value])));
  const touch = useReport(onState, vals, [JSON.stringify(vals)]);
  const X = params.x || { min: 0, max: 1 };
  const fns = (params.curves || []).map((c) => { try { return { ...c, f: compileExpr(c.expr) }; } catch { return { ...c, f: () => NaN }; } });
  const xs = Array.from({ length: 121 }, (_, i) => X.min + ((X.max - X.min) * i) / 120);
  const series = fns.map((c) => xs.map((x) => { try { return c.f({ ...vals, x }); } catch { return NaN; } }));
  const ys = series.flat().filter(Number.isFinite);
  const yMin = params.y?.min ?? Math.min(...ys, 0), yMax = params.y?.max ?? Math.max(...ys, 1);
  const pct = /\(%\)\s*$/.test(params.y?.label || '');
  const labelled = plotLabelled(params, vals, (v) => (pct ? `${num(v, 1)}%` : num(v, 2)));
  const markers = plotMarkers(params);
  // The plot fills its card, with the same axes, grid and line colours as the charts (app/views/diagram.js).
  const W = 880, H = 340, L = 60, R = W - 16, T = 30, B = H - 48;
  const px = (x) => L + ((x - X.min) / (X.max - X.min || 1)) * (R - L), py = (y) => B - ((y - yMin) / (yMax - yMin || 1)) * (B - T);
  const within = (lo, hi) => (t) => t >= lo - 1e-9 && t <= hi + 1e-9;
  const xT = niceTicks(X.min, X.max, 6).filter(within(X.min, X.max)), yT = niceTicks(yMin, yMax, 5).filter(within(yMin, yMax));
  const aria = markers.length ? `plot; marked: ${markers.map((m) => `${m.label} (${m.axis} = ${num(m.at, 2)})`).join('; ')}` : 'plot';
  // Labels never sit on each other, and avoid the curves where they can: each takes the first free place of a few.
  const taken = [], LH = 16;
  const at = (x, y, text, cw, anchor) => { const w = text.length * cw; const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x; return { x, y, anchor, x0, x1: x0 + w, y0: y - LH + 4, y1: y + 4 }; };
  const cost = (b) => (b.x0 < L + 2 || b.x1 > R || b.y0 < T - 20 || b.y1 > B ? 1000 : 0)
    + 100 * taken.filter((o) => b.x0 < o.x1 + 4 && b.x1 > o.x0 - 4 && b.y0 < o.y1 && b.y1 > o.y0).length
    + series.reduce((n, s) => n + s.filter((y, i) => Number.isFinite(y) && px(xs[i]) > b.x0 && px(xs[i]) < b.x1 && py(clamp(y, yMin, yMax)) > b.y0 && py(clamp(y, yMin, yMax)) < b.y1).length, 0);
  const place = (cands) => { let best = cands[0], c = Infinity; for (const b of cands) { const k = cost(b); if (k < c) { best = b; c = k; } } taken.push(best); return best; };
  const dots = labelled.map((q) => { const x = px(q.x), y = py(clamp(q.y, yMin, yMax)); return { ...q, cx: x, cy: y }; });
  dots.forEach((d) => taken.push({ x0: d.cx - 5, x1: d.cx + 5, y0: d.cy - 5, y1: d.cy + 5 }));
  const dotLabels = dots.map((d) => place([at(d.cx - 10, d.cy - 9, d.label, 8, 'end'), at(d.cx + 10, d.cy - 9, d.label, 8, 'start'), at(d.cx - 10, d.cy + 20, d.label, 8, 'end'), at(d.cx + 10, d.cy + 20, d.label, 8, 'start'), at(d.cx, d.cy - 24, d.label, 8, 'middle'), at(d.cx, d.cy + 34, d.label, 8, 'middle')]));
  // An author's marker (item 6): a dashed line across the plot at a fixed x (or y) with its label, drawn under the
  // curves so a curve that crosses it stays readable.
  const marks = markers.map((m) => {
    if (m.axis === 'x') { const x0 = px(m.at); return { m, line: [x0, T, x0, B], b: place([at(x0 - 6, T + 12, m.label, 7, 'end'), at(x0 + 6, T + 12, m.label, 7, 'start'), at(x0 - 6, B - 8, m.label, 7, 'end'), at(x0 + 6, B - 8, m.label, 7, 'start')]) }; }
    const y0 = py(clamp(m.at, yMin, yMax)); return { m, line: [L, y0, R, y0], b: place([at(R - 4, y0 - 6, m.label, 7, 'end'), at(L + 8, y0 - 6, m.label, 7, 'start'), at(R - 4, y0 + 16, m.label, 7, 'end'), at(L + 8, y0 + 16, m.label, 7, 'start'), at((L + R) / 2, y0 - 6, m.label, 7, 'middle')]) };
  });
  return html`<div class="gv gv-plot"><svg class="w-svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${aria}>
    ${yT.map((t) => html`<g key=${`y${t}`}><line class="grid" x1=${L} y1=${py(t)} x2=${R} y2=${py(t)} /><text class="gv-tick" x=${L - 8} y=${py(t) + 4} text-anchor="end">${fmtNum(t)}</text></g>`)}
    ${xT.map((t) => html`<text class="gv-tick" key=${`x${t}`} x=${px(t)} y=${B + 18} text-anchor="middle">${fmtNum(t)}</text>`)}
    ${marks.map(({ m, line, b }, i) => html`<g class="gv-mark" key=${`m${i}`} data-testid="plot-marker" data-axis=${m.axis}><line class="gv-mark-line" x1=${line[0]} y1=${line[1]} x2=${line[2]} y2=${line[3]} />
      <text class="gv-mark-label" x=${b.x} y=${b.y} text-anchor=${b.anchor}>${m.label}</text></g>`)}
    <line class="axis" x1=${L} y1=${B} x2=${R} y2=${B} />
    ${params.y?.label && html`<text class="gv-axis-label" x="4" y="14">${params.y.label}</text>`}
    <text class="gv-axis-label" x=${R} y=${H - 8} text-anchor="end">${X.label || 'x'}</text>
    ${series.map((s, k) => html`<path class=${`gv-curve c${k}`} d=${s.map((y, i) => (Number.isFinite(y) ? `${i && Number.isFinite(s[i - 1]) ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(clamp(y, yMin, yMax)).toFixed(1)}` : '')).join('')} />`)}
    ${dots.map((d, i) => html`<g class="gv-pt" key=${i} data-testid="plot-point"><circle class=${`gv-dot c${d.k}`} cx=${d.cx} cy=${d.cy} r="5" />
      <text class="gv-pt-label" x=${dotLabels[i].x} y=${dotLabels[i].y} text-anchor=${dotLabels[i].anchor}>${d.label}</text></g>`)}
  </svg>
  <div class="gv-legend">${fns.map((c, k) => html`<span><i class=${`c${k}`}></i>${c.label}</span>`)}</div>
  <div class="gv-sliders">${sliders.map((s) => html`<label><span>${s.label || s.name} = <b>${vals[s.name]}</b></span><input type="range" min=${s.min} max=${s.max} step=${s.step} value=${vals[s.name]} onInput=${(e) => { touch(); setVals({ ...vals, [s.name]: parseFloat(e.target.value) }); }} /></label>`)}</div></div>`;
}

function Timeline({ params = {}, onState }) {
  const events = params.events || [];
  const [step, setStep] = useState(-1);
  const touch = useReport(onState, { step }, [step]);
  return html`<div class="gv gv-timeline"><ol class="tl">${events.map((ev, i) => html`<li class=${cx(i <= step && 'shown', i === step && 'on')}><span class="tl-dot"></span><div><b>${ev.label}</b>${i <= step && ev.md && html`<${Md} src=${ev.md} />`}</div></li>`)}</ol>
    <div class="btn-row"><${Button} size="sm" disabled=${step < 0} onClick=${() => { touch(); setStep(step - 1); }}>Back</${Button}><${Button} variant="primary" size="sm" disabled=${step >= events.length - 1} onClick=${() => { touch(); setStep(step + 1); }}>Next</${Button}><span class="small muted">${step + 1}/${events.length}</span></div></div>`;
}

// ── queue simulator ────────────────────────────────────────────────────────────────────────────────────────────────
// Backlog over time for a queue whose arrivals follow a peak (app/core/queue.js: closed form, never stepped). Controls:
// any of workers, seconds per job and the steady arrival rate the author opens up (min and max). The curve has two
// markers: the last job of the peak starts, and no jobs are waiting again; a marker past the right edge becomes an
// arrow with its time. Readouts below in the lesson's words, "never" included.
const Q_LABEL = { workers: 'Workers', job_s: 'Seconds per job', arrivals: 'Arrivals a second', cap: 'The next step takes', limit: 'Jobs that may wait' };
const Q_UNIT = { workers: '', job_s: ' s', arrivals: '/s', cap: '/s', limit: '' };
function QueueSim({ params = {}, onState }) {
  let P;
  try { P = queueParams(params); } catch (e) { return html`<p class="small warn-text">This queue cannot be drawn (${e.message}).</p>`; }
  return html`<${QueueSimBody} P=${P} params=${params} onState=${onState} />`;
}
function QueueSimBody({ P, params, onState }) {
  const [v, setV] = useState({ workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value, limit: P.limit?.value, cap: P.cap?.value });
  const [answered, setAnswered] = useState(0);
  const vars = queueVars(P, { ...v, answered });
  const touch = useReport(onState, vars, [v.workers, v.job_s, v.arrivals, v.limit, v.cap, answered]);
  const set = (k, x, c) => { touch(); setV({ ...v, [k]: clamp(+(+x).toFixed(6), c.min, c.max) }); };
  const m = queueAt(P, v);
  const H0 = P.horizon;
  const peakWord = params.peak_word || 'the peak';
  // the y axis is fixed, so moving a control never rescales the picture: the worst the controls allow, or the author's
  const yTop = useMemo(() => {
    if (Number.isFinite(params.y_max)) return params.y_max;
    const lo = (c) => (Number.isFinite(c.min) ? c.min : c.value), hi = (c) => (Number.isFinite(c.max) ? c.max : c.value);
    const worst = queueAt(P, { arrivals: hi(P.arrivals), workers: lo(P.workers), job_s: hi(P.jobS), limit: P.limit ? hi(P.limit) : undefined, cap: P.cap ? lo(P.cap) : undefined });
    return Math.max(1, P.limit && !(P.limit.max > P.limit.min) ? P.limit.value : 0, ...worst.curve(H0).map(([, y]) => y));
  }, [params]);
  const yT = niceTicks(0, yTop, 4);
  // one clock for the chart and the readouts: seconds from `origin` (the start, the end of the peak, or a time the author names)
  const org = queueOrigin(P.origin, m.peakEnd) ?? 0;
  const yMax = yT.at(-1), xT = niceTicks(org > 0 ? -org : 0, H0 - org, 6).filter((t) => t + org <= H0 && t + org >= 0);
  const clock = (t) => t - org;
  const W = 640, H = 310, L = 64, R = 18, T = 80, B = 40;
  const px = (t) => L + (t / H0) * (W - L - R), py = (y) => T + (1 - Math.min(y, yMax) / yMax) * (H - T - B);
  const pts = m.curve(H0);
  const line = pts.map(([t, y], i) => `${i ? 'L' : 'M'}${px(t).toFixed(1)},${py(y).toFixed(1)}`).join('');
  const area = `${line}L${px(H0).toFixed(1)},${py(0)}L${px(0)},${py(0)}Z`;
  const row = (k) => 15 + k * 17;
  const marks = [];
  const tWord = P.origin == null || org === 0 ? 't = ' : '';
  const lastT = m.peakEnd + m.waitLast;
  const lastWord = params.last_label || `last job of ${peakWord} starts`;
  if (m.peakEnd > 0 && m.waitLast > 0) marks.push(lastT <= H0 ? { id: 'last', t: lastT, y: m.backlogAt(lastT), text: `${lastWord} · ${tWord}${fmtQ(clock(lastT))} s`, row: 1 } : { id: 'last', off: true, text: `${lastWord} at ${tWord}${fmtQ(clock(lastT))} s →`, row: 1 });
  if (m.clear.kind === 'clears') { const t = m.peakEnd + m.clear.after; marks.push(t <= H0 ? { id: 'clear', t, y: 0, text: `no jobs waiting · ${tWord}${fmtQ(clock(t))} s`, row: 2 } : { id: 'clear', off: true, text: `no jobs waiting at ${tWord}${fmtQ(clock(t))} s →`, row: 2 }); }
  if (['stays', 'grows', 'full'].includes(m.clear.kind)) marks.push({ id: 'never', off: true, warn: true, text: m.clear.kind === 'stays' ? 'never empties: stays level →' : m.clear.kind === 'full' ? 'never empties: stays full →' : 'never empties: keeps growing →', row: 2 });
  const anchorAt = (x) => (x > W * 0.62 ? 'end' : 'start');
  const ctrls = queueControls(P);
  const drainText = queueSays(v, m);
  const ro = queueReadouts(m, { peakWord, origin: queueOrigin(P.origin, m.peakEnd), horizon: H0 });
  return html`<div class="gv gv-queue" data-testid="queue-sim" data-workers=${v.workers}>
    <svg class="qs-svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Jobs waiting over ${fmtQ(H0)} seconds with ${drainText}. ${ro.map((r) => `${r.label}: ${r.value}`).join('. ')}.`}>
      ${yT.map((t) => html`<g class="qs-grid"><line x1=${L} x2=${W - R} y1=${py(t)} y2=${py(t)} /><text x=${L - 8} y=${py(t) + 4} text-anchor="end">${fmtQ(t)}</text></g>`)}
      ${xT.map((t) => html`<text class="qs-tick" x=${px(t + org)} y=${H - B + 18} text-anchor="middle">${fmtQ(t)}</text>`)}
      <text class="qs-axis" x="2" y=${T - 12} text-anchor="start">${params.y_label || 'jobs waiting'}</text>
      <text class="qs-axis" x=${W - R} y=${H - 4} text-anchor="end">${params.x_label || (P.origin == null || org === 0 ? 'seconds since the start' : org === m.peakEnd ? `seconds after ${peakWord} ends` : 'seconds')} →</text>
      ${m.peakEnd > 0 && html`<g class="qs-peak"><line x1=${px(m.peakEnd)} x2=${px(m.peakEnd)} y1=${row(0) + 4} y2=${py(0)} /><text x=${px(m.peakEnd) + 5} y=${row(0)}>${params.peak_label || `${peakWord} ends`}</text></g>`}
      <path class="qs-area" d=${area} /><path class="qs-line" d=${line} />
      <line class="qs-base" x1=${L} x2=${W - R} y1=${py(0)} y2=${py(0)} />
      ${P.limit && m.limit <= yMax && html`<line class="qs-roof" x1=${L} x2=${W - R} y1=${py(m.limit)} y2=${py(m.limit)} />`}
      ${P.limit && html`<text class="qs-mark-t" x=${W - R} y=${m.limit <= yMax ? py(m.limit) - 6 : T - 12} text-anchor="end">${`limit: ${fmtQ(m.limit)} may wait`}</text>`}
      ${marks.map((k) => (k.off
        ? html`<text class=${cx('qs-mark-t', k.warn && 'warn')} data-mark=${k.id} x=${W - R} y=${row(k.row)} text-anchor="end">${k.text}</text>`
        : html`<g class="qs-mark" data-mark=${k.id}><line class="qs-lead" x1=${px(k.t)} x2=${px(k.t)} y1=${row(k.row) + 4} y2=${py(k.y) - 6} /><circle cx=${px(k.t)} cy=${py(k.y)} r="5" /><text class="qs-mark-t" x=${px(k.t) + (anchorAt(px(k.t)) === 'end' ? -5 : 5)} y=${row(k.row)} text-anchor=${anchorAt(px(k.t))}>${k.text}</text></g>`))}
    </svg>
    <div class="qs-controls">${ctrls.map(([k, c]) => html`<label class="qs-ctl">
      <span class="qs-ctl-l">${c.label || Q_LABEL[k]} <b class="tnum">${k === 'arrivals' || k === 'cap' ? sayRate(v[k], Q_UNIT[k]) : `${(k === 'job_s' ? fmtFine : fmtQ)(v[k])}${Q_UNIT[k]}`}</b></span>
      <span class="qs-ctl-r">
        <button type="button" class="icon-btn" aria-label=${`fewer ${(c.label || Q_LABEL[k]).toLowerCase()}`} disabled=${v[k] <= c.min} onClick=${() => set(k, v[k] - (c.step || 1), c)}>−</button>
        <input type="range" min=${c.min} max=${c.max} step=${c.step || 1} value=${v[k]} aria-label=${c.label || Q_LABEL[k]} onInput=${(e) => set(k, e.target.value, c)} />
        <button type="button" class="icon-btn" aria-label=${`more ${(c.label || Q_LABEL[k]).toLowerCase()}`} disabled=${v[k] >= c.max} onClick=${() => set(k, v[k] + (c.step || 1), c)}>+</button>
      </span></label>`)}
      <p class="small muted qs-drain tnum">${drainText}</p>
    </div>
    <dl class="readout qs-readout">${ro.map((r) => html`<div class=${cx('readout-row', r.warn && 'bad')} data-readout=${r.id}><dt>${r.label}</dt>${r.value && html`<dd class="tnum">${r.value}</dd>`}</div>`)}</dl>
    ${params.answer && html`<div class="btn-row"><${Button} size="sm" onClick=${() => { touch(); setAnswered(v.workers); }} data-testid="qs-answer">${typeof params.answer === 'string' ? params.answer : 'This is my answer'}</${Button}>${answered > 0 && html`<span class="small muted">Your answer: ${answered} workers</span>`}</div>`}
  </div>`;
}

// ── hash ring ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Servers and keys on a circle (app/core/ring.js); each server owns the arc that ends at it, so a key belongs to the
// first server clockwise. Switching a server on or off shows which keys move compared with the ring it started as
// (a ring around the key, and the list), and, optionally, how many would move under "hash mod N".
const ringAngle = (pos, size) => (pos / size) * 2 * Math.PI - Math.PI / 2;
function HashRing({ params = {}, onState }) {
  let P;
  try { P = ringParams(params); } catch (e) { return html`<p class="small warn-text">This ring cannot be drawn (${e.message}).</p>`; }
  return html`<${HashRingBody} P=${P} onState=${onState} />`;
}
// The ring is drawn in a square of RING units and scaled to the room there is. From outside in: how it started (only
// once it differs), the pieces with a mark at each point, the keys, and in the middle the key being followed.
const RING = 412, MID = RING / 2, BAND = 172, KEYS = 130, LABELS = 108;
function HashRingBody({ P, onState }) {
  const startOn = P.servers.map((s) => s.id);
  const [on, setOn] = useState(startOn);
  const [chosen, setChosen] = useState('');
  const vars = ringVars(P, on, chosen);
  const touch = useReport(onState, vars, [on.join(','), chosen]);
  const st = ringState(P, on);
  const color = Object.fromEntries(P.all.map((s, i) => [s.id, i]));
  const tint = (id) => `hr-c${color[id] % 8}`;
  const name = (id) => P.all.find((s) => s.id === id)?.label || id;
  const at = (pos, r) => { const a = ringAngle(pos, P.size); return [MID + r * Math.cos(a), MID + r * Math.sin(a)].map((n) => +n.toFixed(1)); };
  // an arc clockwise from one position to another; a whole turn stops just short so that it is still drawn
  const sweep = (from, to, r) => {
    const span = Math.min(to - from, P.size - 0.01);
    return `M${at(from, r)}A${r},${r} 0 ${span / P.size > 0.5 ? 1 : 0} 1 ${at(from + span, r)}`;
  };
  const moved = new Set(st.moved);
  const changed = on.length !== startOn.length || startOn.some((id) => !on.includes(id));
  const toggle = (id) => { if (on.includes(id) && on.length === 1) return; touch(); setOn(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]); };
  const reset = () => { touch(); setOn(startOn); setChosen(''); };
  const choose = (id) => { touch(); setChosen(chosen === id ? '' : id); };
  const press = (e, id) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); choose(id); } };
  const key = P.keys.find((k) => k.id === chosen);
  const walk = key ? ringCopies(st.active, key.pos, P.copies || 1) : null;
  const last = walk && walk.chosen.at(-1);
  const reach = last ? (last.pos - key.pos + P.size) % P.size : 0;
  const kept = walk ? walk.chosen.map((c) => name(c.id)) : [];
  const passed = walk ? walk.skipped.length : 0;
  // the numbers stand on the pieces; one that would cover its neighbour is drawn a step further in
  const picks = [];
  for (const p of walk?.chosen || []) {
    const near = picks.length && ((p.pos - picks.at(-1).pos + P.size) % P.size) / P.size * 2 * Math.PI * BAND < 28;
    picks.push({ ...p, r: near && picks.at(-1).r === BAND ? BAND - 27 : BAND });
  }
  // a letter stands in the middle of its piece; with one point each, a switched-off server's square may be there
  const squares = P.many ? [] : P.all.filter((s) => !on.includes(s.id)).map((s) => s.pos);
  const letterAt = (a) => [0.5, 0.32, 0.68].map((t) => a.from + t * (a.to - a.from))
    .find((pos) => squares.every((q) => { const d = Math.abs(pos - q) % P.size; return (Math.min(d, P.size - d) / P.size) * 2 * Math.PI * BAND > 28; })) ?? (a.from + a.to) / 2;
  const state = (s) => (on.includes(s.id) ? (P.servers.includes(s) ? 'on' : 'added') : P.servers.includes(s) ? 'removed' : 'off');
  const pieces = ringArcs(st.active, P.size);
  return html`<div class="gv gv-ring" data-testid="hash-ring" data-moved=${vars.moved} data-many=${P.many ? '' : undefined}>
    <div class="hr-wrap">
      <svg class="hr-svg" viewBox=${`0 0 ${RING} ${RING}`} role="group" aria-label=${`A ring of ${P.size} positions with ${st.active.length} servers and ${P.keys.length} keys. Shares of the ring: ${st.active.map((s) => `${name(s.id)} ${percent(st.shares[s.id])}%`).join(', ')}. ${vars.moved} of ${P.keys.length} keys moved since the start.`}>
        <circle class="hr-ring" cx=${MID} cy=${MID} r=${BAND} />
        ${changed && ringArcs(P.servers, P.size).map((a) => html`<path class=${`hr-was ${tint(a.id)}`} d=${sweep(a.from, a.to, BAND + 30)} />`)}
        ${pieces.map((a) => html`<path class=${`hr-arc ${tint(a.id)}`} data-arc=${a.id} d=${sweep(a.from, a.to, BAND)} />`)}
        ${pieces.map((a) => html`<path class="hr-cut" d=${`M${at(a.to, BAND - 17)}L${at(a.to, BAND + 17)}`} />`)}
        ${pieces.filter((a) => ((a.to - a.from) / P.size) * 2 * Math.PI * BAND >= (P.many ? 20 : 46)).map((a) => { const [x, y] = at(letterAt(a), BAND); return html`<text class="hr-in" x=${x} y=${y} text-anchor="middle" dominant-baseline="central">${name(a.id)}</text>`; })}
        ${P.all.flatMap((s) => (s.points || [s.pos]).map((pos) => { const live = on.includes(s.id); const [x, y] = at(pos, P.many ? BAND + 19 : BAND); return html`<g class=${cx('hr-server', tint(s.id), !live && 'is-off')} data-server=${s.id}>
          ${P.many ? html`<circle cx=${x} cy=${y} r="5" />` : html`<rect x=${x - 14} y=${y - 14} width="28" height="28" rx="7" /><text class="hr-slabel" x=${x} y=${y} text-anchor="middle" dominant-baseline="central">${name(s.id)}</text>`}
          <title>${`${name(s.id)}, position ${pos}`}</title></g>`; }))}
        ${walk && html`<g class="hr-walk"><path d=${sweep(key.pos, key.pos + reach, KEYS + 14)} />${walk.skipped.map((p) => { const [x, y] = at(p.pos, BAND); return html`<g class="hr-skip" data-skipped=${p.id}><circle cx=${x} cy=${y} r="11" /><path d=${`M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10`} /></g>`; })}
          ${picks.map((p, i) => { const [x, y] = at(p.pos, p.r); return html`<g class=${`hr-pick ${tint(p.id)}`} data-pick=${p.id}><circle cx=${x} cy=${y} r="13" /><text x=${x} y=${y} text-anchor="middle" dominant-baseline="central">${i + 1}</text></g>`; })}</g>`}
        ${P.keys.map((k) => { const [x, y] = at(k.pos, KEYS); const [lx, ly] = at(k.pos, LABELS); const o = st.owners[k.id]; const label = k.label || k.id; return html`<g class=${cx('hr-key', tint(o), moved.has(k.id) && 'is-moved', chosen === k.id && 'is-chosen')} data-key=${k.id} role="button" tabindex="0" aria-pressed=${chosen === k.id} aria-label=${`Key ${label}, on ${name(o)}`} onClick=${() => choose(k.id)} onKeyDown=${(e) => press(e, k.id)}>
          <path class="hr-tether" d=${`M${at(k.pos, KEYS)}L${at(k.pos, BAND - 17)}`} />${moved.has(k.id) && html`<circle class="hr-halo" cx=${x} cy=${y} r="13" />`}<circle class="hr-hit" cx=${x} cy=${y} r="17" /><circle class="hr-dot" cx=${x} cy=${y} r="7.5" />
          <text class="hr-klabel" x=${lx} y=${ly} text-anchor="middle" dominant-baseline="central">${label}</text><title>${`${label} (position ${k.pos}) → ${name(o)}`}</title></g>`; })}
        <g class="hr-mid" aria-hidden="true">${walk ? html`<text class="hr-mid-key" x=${MID} y=${MID - 16} text-anchor="middle">${key.label || key.id}</text><text class="hr-mid-on" x=${MID} y=${MID + 16} text-anchor="middle">${kept.join(' · ')}</text>`
    : html`<text class="hr-mid-hint" x=${MID} y=${MID} text-anchor="middle" dominant-baseline="central">Tap a key</text>`}</g>
      </svg>
      <div class="hr-side">
        <div class="hr-toggles" role="group" aria-label="Servers on the ring, and the share of the ring each holds">${P.all.map((s) => { const live = on.includes(s.id); const share = percent(st.shares[s.id] || 0), was = percent(st.was[s.id] || 0); return html`<div class=${`hr-row ${tint(s.id)}`} data-share=${s.id} data-top=${live && share === vars.busiest ? '' : undefined}>
          <button type="button" class=${cx('hr-tog', live && 'on')} aria-pressed=${live} aria-label=${`${s.label || s.id}: ${state(s)}`} data-testid="hr-toggle" data-id=${s.id} onClick=${() => toggle(s.id)}>
            <i></i>${s.label || s.id}<span class="small muted">${state(s)}</span></button>
          <span class="hr-pct tnum"><b>${share}%</b>${changed && was !== share && html`<span class="small muted">was ${was}%</span>`}</span>
          <span class="hr-bar" aria-hidden="true"><i style=${`width:${(st.shares[s.id] || 0) * 100}%`}></i>${changed && html`<u style=${`left:${(st.was[s.id] || 0) * 100}%`}></u>`}</span></div>`; })}</div>
        <p class="small hr-kept" aria-live="polite" data-testid="hr-kept">${walk ? (P.copies ? html`<b>${key.label || key.id}</b> is kept on ${kept.map((n, i) => `${i ? ', then ' : ''}${n}`)}.${passed > 0 && ` Passed over ${passed === 1 ? 'one point' : `${passed} points`} of a server that already had it.`}` : html`<b>${key.label || key.id}</b> belongs to ${kept[0]}, the first server clockwise.`) : ''}</p>
        <dl class="readout hr-readout">
          <div class="readout-row big" data-readout="moved"><dt>Keys moved since the start</dt><dd class="tnum">${vars.moved} of ${P.keys.length}</dd></div>
          ${P.mod && html`<div class="readout-row" data-readout="mod"><dt>With hash mod ${st.active.length}, keys moved</dt><dd class="tnum">${vars.mod_moved} of ${P.keys.length}</dd></div>`}
          <div class="readout-row" data-readout="load"><dt>Most keys on one server</dt><dd class="tnum">${vars.max_load}</dd></div>
        </dl>
        <p class="small hr-moved" aria-live="polite">${st.moved.length ? html`Moved: ${st.moved.map((id, i) => { const k = P.keys.find((x) => x.id === id); return html`${i ? ', ' : ''}<b>${k.label || k.id}</b> ${name(st.before[id])} → ${name(st.owners[id])}`; })}` : html`<span class="muted">No key has moved.</span>`}</p>
        <${Button} size="sm" variant="ghost" icon="undo" disabled=${!changed && !chosen} onClick=${reset}>Start again</${Button}>
      </div>
    </div>
  </div>`;
}

// ── near cells ─────────────────────────────────────────────────────────────────────────────────────────────────────
// A small map of places (app/core/near.js): a dot the learner drags, the squares a search asks, and what it finds and
// misses. It states no rule. A place's state is told by its shape as well as its colour: given (large, solid), missed
// (a ring in the warning colour), looked at but too far (small, solid), not looked at (a faint speck).
const NC_U = 100;                                      // drawing units in a km
const NC_DOT = { given: 6.5, far: 5.5, out: 3, missed: 7.5 };
// A nearest place this close (km) is under the dot, so a glass shows it large: under 100 m always, and under 200 m when
// it is missed, which is the moment the lesson is about.
const NC_CLOSE = 0.1, NC_CLOSE_MISSED = 0.2;
const ncSizeName = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km} km`);

function NearCells({ params = {}, onState }) {
  const [P, wrong] = useMemo(() => { try { return [nearParams(params), null]; } catch (e) { return [null, e.message]; } }, [params]);
  if (!P) return html`<p class="small warn-text">This map cannot be drawn (${wrong}).</p>`;
  return html`<${NearCellsBody} P=${P} onState=${onState} />`;
}

function NearCellsBody({ P, onState }) {
  const fresh = () => ({ at: P.start, around: P.around, split: P.split, size: P.size, seen: [P.size], moved: false });
  const [s, setS] = useState(fresh);
  const st = useMemo(() => nearState(P, s), [P, s]);
  const vars = nearVars(P, { ...s, sizesTried: s.seen.length }, st);
  const touch = useReport(onState, vars, [JSON.stringify(vars)]);
  const [said, setSaid] = useState('');                // for a screen reader: after a drag or a step, not at every pixel
  const [tell, setTell] = useState(0);
  const svg = useRef();
  const grab = useRef(null);                           // while dragging: where on the dot the pointer took hold
  const id = useMemo(() => `nc-${Math.random().toString(36).slice(2, 8)}`, []);
  const has = (c) => P.controls.includes(c);
  const W = P.width * NC_U, H = P.height * NC_U;
  const X = (x) => x * NC_U, Y = (y) => (P.height - y) * NC_U;
  const [dx, dy] = [X(s.at[0]), Y(s.at[1])];

  const near = st.nearest;
  const nearP = P.places[near.i];
  const fate = !near.inside ? (near.asked ? 'too far' : 'not looked at') : near.asked ? 'given' : 'missed';
  const other = fate === 'missed' ? (st.given ? `nearest you are given: ${distText(st.given.d)}` : 'you are given none') : null;
  const ownSide = s.split ? sideText(st.own) : null;
  const sentence = `Dot ${s.at[0]} km across, ${s.at[1]} km up. ${st.cells} ${st.cells === 1 ? 'square' : 'squares'} asked, ${st.looked} places looked at. Within ${sideText(P.radius)}: given ${st.found} of ${st.near}. Nearest of all: ${distText(near.d)}, ${fate}.${other ? ` ${other}.` : ''}${ownSide ? ` Your square is ${ownSide} wide.` : ''}`;
  useEffect(() => { if (tell) setSaid(sentence); }, [tell]);
  const announce = () => setTell((n) => n + 1);

  const change = (next) => { touch(); setS((old) => ({ ...old, ...next(old) })); };
  const moveTo = (to) => change((old) => { const at = clampDot(P, to); return at[0] === old.at[0] && at[1] === old.at[1] ? {} : { at, moved: true }; });

  const kmAt = (e) => {
    const p = svg.current.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(svg.current.getScreenCTM().inverse());
    return [q.x / NC_U, P.height - q.y / NC_U];
  };
  const down = (e) => {
    if (e.button || e.target.closest('.nc-glass')) return;
    const at = kmAt(e);
    const onDot = !!e.target.closest('.nc-you');
    if (!onDot && (at[0] < 0 || at[1] < 0 || at[0] > P.width || at[1] > P.height)) return;
    e.preventDefault();
    grab.current = onDot ? [s.at[0] - at[0], s.at[1] - at[1]] : [0, 0];
    try { svg.current.setPointerCapture(e.pointerId); } catch {}
    svg.current.querySelector('.nc-you').focus({ preventScroll: true, focusVisible: false });
    svg.current.dataset.dragging = '';
    if (!onDot) moveTo(at);
  };
  const move = (e) => { if (!grab.current) return; const at = kmAt(e); moveTo([at[0] + grab.current[0], at[1] + grab.current[1]]); };
  const up = () => { if (!grab.current) return; grab.current = null; delete svg.current.dataset.dragging; announce(); };

  const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  const key = (e) => {
    const d = STEP[e.key];
    if ((!d && e.key !== 'Home') || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    if (!d) moveTo(P.start);
    else { const by = e.shiftKey ? 0.5 : 0.1; change((old) => ({ at: clampDot(P, [old.at[0] + d[0] * by, old.at[1] + d[1] * by]), moved: true })); }
    announce();
  };

  const flip = (k) => { change((old) => ({ [k]: !old[k] })); announce(); };
  const pick = (size) => { change((old) => ({ size, seen: old.seen.includes(size) ? old.seen : [...old.seen, size] })); announce(); };
  const sizeKey = (e) => {
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const i = (P.sizes.indexOf(s.size) + d + P.sizes.length) % P.sizes.length;
    pick(P.sizes[i]);
    e.currentTarget.parentNode.children[i].focus();
  };
  const reset = () => { change(fresh); announce(); };
  const gate = useOpens();
  const asleep = (k) => gate.shut(P.waits[k]);
  // said once above the controls, however many sleep: said on each, it pushes the last reading off the map's side
  const someAsleep = P.controls.some((k) => asleep(k));
  const woke = (k) => (gate.woke(P.waits[k]) ? '' : undefined);
  const atStart = s.at === P.start && s.around === P.around && s.split === P.split && s.size === P.size;

  // the lines of the squares: every square of one size, or the leaves of the split
  const grid = s.split
    ? P.leaves.map((l) => `M${X(l.x0)} ${Y(l.y0)}H${X(l.x1)}V${Y(l.y1)}H${X(l.x0)}Z`).join('')
    : [...Array(Math.ceil(P.width / s.size - 1e-9) - 1)].map((_, i) => `M${X((i + 1) * s.size)} 0V${H}`).join('')
      + [...Array(Math.ceil(P.height / s.size - 1e-9) - 1)].map((_, j) => `M0 ${Y((j + 1) * s.size)}H${W}`).join('');

  // The number at the nearest place stands on a diagonal beyond it, clear of the dot and its arrows, and on the map.
  const [px, py] = [X(nearP[0]), Y(nearP[1])];
  const [vx, vy] = [px > dx + 0.5 ? 0.707 : -0.707, py > dy + 0.5 ? 0.707 : -0.707];
  const word = distText(near.d);
  const tw = word.length * 12 + 18;
  const reach = Math.max(Math.hypot(px - dx, py - dy) + 42, 80);
  const tx = clamp(dx + vx * reach, tw / 2 + 2, W - tw / 2 - 2), ty = clamp(dy + vy * reach, 18, H - 18);

  // A place a few metres off lies under you at this scale. A round glass in the far corner shows the ground round you
  // large: the lines of the squares, which side is asked, and the nearest place beside you.
  const glass = near.d < (fate === 'missed' ? NC_CLOSE_MISSED : NC_CLOSE) ? (() => {
    const R = Math.round(Math.min(W, H) * 0.17), span = Math.max(0.06, near.d * 1.7), k = R / (span * NC_U);
    const cx = dx < W / 2 ? W - R - 10 : R + 10, cy = dy < H / 2 ? H - R - 10 : R + 10;
    const gx = (x) => cx + (X(x) - dx) * k, gy = (y) => cy + (Y(y) - dy) * k;
    const seen = P.places.map((p, i) => [p, st.states[i], i]).filter(([p]) => Math.hypot(p[0] - s.at[0], p[1] - s.at[1]) < span * 1.15);
    const lines = s.split ? P.leaves.map((l) => `M${gx(l.x0)} ${gy(l.y0)}H${gx(l.x1)}V${gy(l.y1)}H${gx(l.x0)}Z`).join('')
      : [...Array(Math.ceil(P.width / s.size - 1e-9) + 1)].map((_, i) => `M${gx(Math.min(i * s.size, P.width))} ${gy(0)}V${gy(P.height)}`).join('')
        + [...Array(Math.ceil(P.height / s.size - 1e-9) + 1)].map((_, j) => `M${gx(0)} ${gy(Math.min(j * s.size, P.height))}H${gx(P.width)}`).join('');
    const [qx, qy] = [gx(nearP[0]), gy(nearP[1])];
    const far = Math.hypot(cx - dx, cy - dy), [ex, ey] = [(cx - dx) / far, (cy - dy) / far];
    // the distance, above or below the place so that it stays in the glass
    const wy = qy > cy + 6 ? qy + 38 : qy - 22;
    return { R, cx, cy, gx, gy, k, seen, lines, qx, qy, wy, stem: `M${dx + ex * 24} ${dy + ey * 24}L${cx - ex * R} ${cy - ey * R}` };
  })() : null;

  const order = { out: 0, far: 1, given: 2, missed: 3 };
  const shown = P.places.map((p, i) => [p, st.states[i], i]).sort((a, b) => order[a[1]] - order[b[1]]);

  return html`<div class="gv nc" data-testid="near-cells" data-x=${s.at[0]} data-y=${s.at[1]} data-moved=${s.moved ? '' : undefined}>
    <div class="nc-lay">
      <div class="nc-map">
        <div class="nc-plot"><svg ref=${svg} class="nc-svg" viewBox=${`-12 -12 ${W + 24} ${H + 56}`} preserveAspectRatio="xMidYMid meet" role="group"
          aria-label=${`A map ${P.width} km wide and ${P.height} km high with ${P.places.length} places. Your dot is ${s.at[0]} km across and ${s.at[1]} km up, with a circle of ${sideText(P.radius)} round it.`}
          onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}>
          <rect class="nc-ground" x="0" y="0" width=${W} height=${H} />
          <g aria-hidden="true">
            ${st.rects.map((r) => html`<rect class="nc-asked" x=${X(r.x0)} y=${Y(r.y1)} width=${X(r.x1 - r.x0)} height=${(r.y1 - r.y0) * NC_U} />`)}
            <path class="nc-grid" d=${grid} />
            ${st.rects.map((r) => html`<rect class="nc-asked-edge" x=${X(r.x0)} y=${Y(r.y1)} width=${X(r.x1 - r.x0)} height=${(r.y1 - r.y0) * NC_U} />`)}
            <clipPath id=${id}><rect x="0" y="0" width=${W} height=${H} /></clipPath>
            <circle class="nc-circle" clip-path=${`url(#${id})`} cx=${dx} cy=${dy} r=${P.radius * NC_U} />
            <circle class="nc-you-disc" cx=${dx} cy=${dy} r="17" />
            ${shown.map(([p, state, i]) => html`<circle key=${i} class="nc-place" data-state=${state} cx=${X(p[0])} cy=${Y(p[1])} r=${NC_DOT[state]} />`)}
            ${st.given && st.given.i !== near.i && html`<path class="nc-to-given" d=${`M${dx} ${dy}L${X(P.places[st.given.i][0])} ${Y(P.places[st.given.i][1])}`} />`}
          </g>
          <g class="nc-you" data-testid="nc-you" tabindex="0" role="application" aria-label="Your dot. Arrow keys move it 100 metres, with Shift 500 metres. Home puts it back." transform=${`translate(${dx} ${dy})`} onKeyDown=${key}>
            <circle class="nc-you-hit" r="34" />
            <circle class="nc-you-halo" r="29" />
            <circle class="nc-you-casing" r="17" />
            <circle class="nc-you-edge" r="17" />
            <circle class="nc-you-core" r="2.5" />
            ${!s.moved && html`<g class="nc-arrows" aria-hidden="true">${['nc-arrows-under', 'nc-arrows-over'].map((c) => html`<path class=${c} d="M-11 -44L0 -57L11 -44M-11 44L0 57L11 44M-44 -11L-57 0L-44 11M44 -11L57 0L44 11" />`)}</g>`}
          </g>
            <g class="nc-nearest" aria-hidden="true" data-fate=${fate === 'missed' ? 'missed' : undefined}>
            <path class="nc-to-near" d=${`M${dx} ${dy}L${X(nearP[0])} ${Y(nearP[1])}`} />
            ${!glass && html`<circle class="nc-ring" cx=${X(nearP[0])} cy=${Y(nearP[1])} r="12" />
              <path class="nc-lead" d=${`M${px + vx * 12} ${py + vy * 12}L${tx} ${ty}`} />
              <rect class="nc-tag" x=${tx - tw / 2} y=${ty - 15} width=${tw} height="30" rx="8" />
              <text class="nc-tag-word" x=${tx} y=${ty + 7} text-anchor="middle">${word}</text>`}
          </g>
          ${glass && html`<g class="nc-glass" data-testid="nc-glass" aria-hidden="true" data-fate=${fate === 'missed' ? 'missed' : undefined}>
            <path class="nc-glass-stem" d=${glass.stem} />
            <clipPath id=${`${id}-g`}><circle cx=${glass.cx} cy=${glass.cy} r=${glass.R} /></clipPath>
            <circle class="nc-glass-ground" cx=${glass.cx} cy=${glass.cy} r=${glass.R} />
            <g clip-path=${`url(#${id}-g)`}>
              ${st.rects.map((r) => html`<rect class="nc-asked nc-glass-asked" x=${glass.gx(r.x0)} y=${glass.gy(r.y1)} width=${(r.x1 - r.x0) * NC_U * glass.k} height=${(r.y1 - r.y0) * NC_U * glass.k} />`)}
              <path class="nc-glass-lines" d=${glass.lines} />
              <path class="nc-to-near" d=${`M${glass.cx} ${glass.cy}L${glass.qx} ${glass.qy}`} />
              ${glass.seen.map(([p, state, i]) => html`<circle key=${i} class="nc-glass-place" data-state=${state} cx=${glass.gx(p[0])} cy=${glass.gy(p[1])} r=${NC_DOT[state] * 1.7} />`)}
              <circle class="nc-glass-you" cx=${glass.cx} cy=${glass.cy} r="13" />
              <circle class="nc-you-core" cx=${glass.cx} cy=${glass.cy} r="4" />
              <text class="nc-glass-word" x=${glass.cx} y=${glass.cy + (glass.qy > glass.cy + 6 ? -22 : 36)} text-anchor="middle">you</text>
              <text class="nc-glass-word nc-glass-dist" x=${glass.qx} y=${glass.wy} text-anchor="middle">${word}</text>
            </g>
            <circle class="nc-glass-rim" cx=${glass.cx} cy=${glass.cy} r=${glass.R} />
          </g>`}
          <g class="nc-scale" aria-hidden="true" transform=${`translate(${W - NC_U - 60} ${H + 24})`}><path d=${`M0 -7V7M0 0H${NC_U}M${NC_U} -7V7`} /><text x=${NC_U + 12} y="6">1 km</text></g>
        </svg></div>
        <ul class="nc-key" aria-label="What the places look like">${[['given', 'given'], ['missed', 'missed'], ['far', 'looked at, too far'], ['out', 'not looked at']].map(([state, name]) => html`<li key=${state}><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="nc-place" data-state=${state} r=${NC_DOT[state] * (state === 'out' ? 1 : 0.9)} /></svg>${name}</li>`)}</ul>
      </div>
      <div class="nc-side">
        <p class="nc-hint" data-testid="nc-hint" data-gone=${s.moved ? '' : undefined}>Drag the dot, or use the arrow keys</p>
        ${P.controls.length > 0 && html`<div class="nc-controls">
          ${someAsleep && html`<p class="nc-why"><${Why} why=${gate.why} /></p>`}
          ${has('around') && html`<button type="button" class="nc-switch" aria-pressed=${s.around} data-testid="nc-around" data-woke=${woke('around')} disabled=${asleep('around')} onClick=${() => flip('around')}><i aria-hidden="true"></i>the squares around</button>`}
          ${has('split') && html`<button type="button" class="nc-switch" aria-pressed=${s.split} data-testid="nc-split" data-woke=${woke('split')} disabled=${asleep('split')} onClick=${() => flip('split')}><i aria-hidden="true"></i>split crowded squares</button>`}
          ${has('size') && !s.split && html`<div class="nc-sizes"><span class="nc-name" id=${`${id}-size`}>Side of a square</span>
            <div class="nc-steps" role="radiogroup" aria-labelledby=${`${id}-size`}>${P.sizes.map((z) => html`<button type="button" role="radio" aria-checked=${z === s.size} tabindex=${z === s.size ? 0 : -1} data-testid="nc-size" data-size=${z} data-woke=${woke('size')} disabled=${asleep('size')} onClick=${() => pick(z)} onKeyDown=${sizeKey}>${ncSizeName(z)}</button>`)}</div></div>`}
        </div>`}
        <dl class="nc-read" data-testid="nc-read">
          <div data-read="cells"><dt>Squares asked</dt><dd>${st.cells}</dd></div>
          <div data-read="looked"><dt>Places looked at</dt><dd>${st.looked}</dd></div>
          <div data-read="found" data-short=${st.found < st.near ? '' : undefined}><dt>Within ${sideText(P.radius)}: given</dt><dd>${st.found} <small>of ${st.near}</small></dd></div>
          <div data-read="nearest" data-short=${fate === 'missed' ? '' : undefined}><dt>Nearest of all</dt><dd>${distText(near.d)}, ${fate}</dd>${other && html`<dd class="nc-other">${other.replace(/ (k?m)$/, '\u00a0$1')}</dd>`}</div>
          ${s.split && html`<div data-read="own"><dt>Your square is</dt><dd>${ownSide} wide</dd></div>`}
        </dl>
        <button type="button" class="nc-again" data-testid="nc-again" disabled=${atStart && !s.moved} onClick=${reset}>Start again</button>
        <p class="sr-only" aria-live="polite" data-testid="nc-said">${said}</p>
      </div>
    </div>
  </div>`;
}

// ── quorum boxes ───────────────────────────────────────────────────────────────────────────────────────────────────
// Copies of one value side by side (app/core/quorum.js). The learner taps which of them got a save and which a read
// asks, sees at once what the read hears, and a board keeps count of what they have tried. It states no rule: the
// finding is theirs. Each column is one copy, so a box and its two keys stand under each other.
const PIPS_MAX = 36;
function QuorumBoxes({ params = {}, onState }) {
  let P;
  try { P = quorumParams(params); } catch (e) { return html`<p class="small warn-text">These copies cannot be drawn (${e.message}).</p>`; }
  return html`<${QuorumBody} P=${P} onState=${onState} />`;
}
function QuorumBody({ P, onState }) {
  const start = () => ({ saved: P.saved, asked: P.asked, log: quorumTry({}, P.saved, P.asked) });
  const [s, setS] = useState(start);
  const vars = quorumVars(s.saved, s.asked, s.log);
  const touch = useReport(onState, vars, [s.saved.join(), s.asked.join(), vars.tried]);
  const tap = (which, name) => {
    touch();
    setS((was) => {
      const next = { ...was, [which]: P.copies.filter((c) => (c === name ? !was[which].includes(c) : was[which].includes(c))) };
      return { ...next, log: quorumTry(was.log, next.saved, next.asked) };
    });
  };
  const reset = () => { touch(); setS(start()); };
  const hears = quorumHears(s.saved, s.asked);
  const is = !s.asked.length ? 'none' : hears.new && hears.old ? 'both' : hears.new ? 'new' : 'old';
  const said = { none: 'Nobody was asked.', both: `${P.new} and ${P.old}`, new: `only ${P.new}`, old: `only ${P.old}` }[is];
  const holds = (c) => (s.saved.includes(c) ? P.new : P.old);
  const board = quorumBoard(P, s.log);
  const atStart = s.saved.join() === P.saved.join() && s.asked.join() === P.asked.join() && board.length <= 1 && (board[0]?.tried ?? 0) <= 1;
  const row = (which, label, on, off) => html`<span class="qb-label" data-row=${which}>${label}</span>
    ${P.copies.map((c) => { const yes = s[which].includes(c); return html`<button type="button" class="qb-tap" key=${`${which}-${c}`} data-row=${which} data-id=${c} data-testid=${`qb-${which === 'saved' ? 'save' : 'ask'}`} aria-pressed=${yes} aria-label=${`${label}: ${c}`} onClick=${() => tap(which, c)}><i class="qb-tick" aria-hidden="true"></i><span aria-hidden="true">${yes ? on : off}</span></button>`; })}`;
  return html`<div class="gv gv-quorum" data-testid="quorum-boxes" data-hears=${is} style=${`--cols:${P.copies.length}`}>
    <div class="qb-grid">
      <span class="qb-label qb-head">Copies now</span>
      ${P.copies.map((c) => html`<div class="qb-copy" key=${c} data-testid="qb-copy" data-id=${c} data-got=${s.saved.includes(c) ? '' : undefined} data-asked=${s.asked.includes(c) ? '' : undefined}>
        <span class="qb-name">${c}</span><b class="qb-value">${holds(c)}</b><span class="qb-age">${s.saved.includes(c) ? 'new' : 'old'}</span></div>`)}
      ${row('saved', P.saveLabel, 'got it', 'didn’t')}
      ${row('asked', P.askLabel, 'asked', 'not asked')}
    </div>
    <div class="qb-answer" data-hears=${is} data-testid="qb-hears" role="status" aria-live="polite" aria-atomic="true">
      <span class="qb-answer-l">${P.hearsLabel}</span>
      <strong class="qb-answer-v">${said}</strong>
      <span class="qb-from">${s.asked.map((c) => html`<span class="qb-chip" key=${c} data-new=${s.saved.includes(c) ? '' : undefined}>${c} says <b>${holds(c)}</b></span>`)}</span>
    </div>
    <div class="qb-board" data-testid="qb-board">
      <div class="qb-board-head"><h3>What you have tried</h3>
        ${board.length > 0 && html`<p class="qb-legend" aria-hidden="true"><span class="qb-pips"><i data-pick="new"></i>heard ${P.new}</span><span class="qb-pips"><i data-pick="old"></i>only ${P.old}</span></p>`}
        <${Button} size="sm" variant="ghost" icon="undo" data-testid="qb-reset" disabled=${atStart} onClick=${reset}>Start again</${Button}></div>
      ${board.length === 0 ? html`<p class="qb-empty">Ask a copy and it is noted here.</p>` : html`<ul>${board.map((l) => {
    const verdict = l.onlyOld ? `only ${P.old} in ${l.onlyOld}` : l.tried === l.total ? `never only ${P.old}` : `no “only ${P.old}” yet`;
    return html`<li key=${l.size} data-testid="qb-line" data-size=${l.size} data-now=${s.asked.length && l.size === quorumSizes(s.saved, s.asked) ? '' : undefined} data-missed=${l.onlyOld ? '' : undefined} data-all=${l.tried === l.total ? '' : undefined}>
          <span class="qb-pair">save on ${l.saved}, asked ${l.asked}</span>
          <span class="qb-pips" aria-hidden="true">${l.total <= PIPS_MAX ? Array.from({ length: l.total }, (_, i) => html`<i data-pick=${i >= l.tried ? undefined : l.picks[i] ? 'new' : 'old'}></i>`) : html`<span class="qb-bar" style=${`--at:${(l.tried / l.total) * 100}%`}></span>`}</span>
          <span class="qb-count">${l.tried} of ${l.total}</span>
          <span class="qb-verdict">${verdict}</span></li>`;
  })}</ul>`}
    </div>
  </div>`;
}

export const GENERIC = {
  rows: { Component: Rows, vars: { last: 'the id of the last button pressed', looked: 'records looked at by the last read or walk', found: 'records that answer it', empty: 'empty places looked at (lie)', twice: 'records returned twice', missed: 'records not seen', rows: 'records there now', 'did_<act>': '1 once that button has been pressed' }, params: 'lists (1 to 4: {id?, label?, columns?, sorted_by?, places?, rows: [{id, cells, count?, more?, tone?, full?, opens?}]}), marks?, acts?, columns?, sorted_by?, places?, lie?, row_word?', generic: true },
  calc: { Component: Calc, vars: { '<input>': 'each input by name', '<output>': 'each output by name' }, params: 'inputs: [{name, label, value, step?, min?, max?}], outputs: [{name, label, expr, digits?}]', generic: true },
  flow: { Component: Flow, vars: { step: 'current step (0-based, −1 before start)', visited: 'steps visited' }, params: 'steps: [{label, detail_md?}]', generic: true },
  'trace-table': { Component: TraceTable, vars: { revealed: 'rows shown' }, params: 'columns, rows, caption?', generic: true },
  array: { Component: ArrayViz, vars: { '<pointer>': 'pointer index by name', 'value_<pointer>': 'value under the pointer' }, params: 'values, pointers: [{name, at}]', generic: true },
  tree: { Component: Tree, vars: { expanded: 'nodes open', depth: 'deepest level opened' }, params: 'root: {label, detail_md?, children}', generic: true },
  compare: { Component: CompareViz, vars: { variant: 'index of the shown variant', '<metric>': 'each metric of the shown variant' }, params: 'variants: [{label, md, metrics?}]', generic: true },
  graph: { Component: Graph, vars: { selected: 'selected node index', visited: 'nodes visited' }, params: 'nodes: [{id, label, x, y}], edges: [[from, to]], directed?', generic: true },
  matrix: { Component: Matrix, vars: { row: 'clicked row', col: 'clicked column', value: 'clicked value' }, params: 'rows, cols, values', generic: true },
  plot: { Component: Plot, vars: { '<slider>': 'each slider by name' }, params: 'x: {label, min, max}, y?: {min, max}, sliders, curves: [{label, expr}], points?: [{curve, x, label?}] (named points, shown with their value at the sliders\' current settings)', generic: true },
  lanes: { Component: Lanes, vars: { at: 'where the movable time stands', set: 'which set is shown (0 the first)', sets_seen: 'how many sets have been shown', step: 'steps walked' }, params: 'from, to, unit|clock, lanes, lines?, bands?, spans?, steps?, sets?, probe?', generic: true },
  timeline: { Component: Timeline, vars: { step: 'current event (0-based)' }, params: 'events: [{label, md?}]', generic: true },
  'queue-sim': { Component: QueueSim, vars: { workers: 'workers', job_s: 'seconds per job', arrivals: 'arrivals a second after the peak', drain: 'jobs started a second', backlog_end: 'jobs waiting when the peak ends', wait_last: 'seconds the last job of the peak waits', clears_after: 'seconds after the peak until no job waits (0 never builds up, −1 never)', grows: '1 if the backlog grows for ever', stays: '1 if it never shrinks', answered: 'workers at the last “This is my answer” (0 before)', refused: 'with a limit: jobs turned away', held: 'with a cap: jobs a second the workers could start and the cap stops' }, params: 'profile: [{until, rate}], arrivals, workers, job_s (each a number or {value, min, max, step, label}), horizon, origin? ("start", "peak_end" or seconds: the one time zero for the chart, its markers and the readouts), y_max?, peak_word?, peak_label?, last_label?, x_label?, y_label?, answer?, limit?, cap? (a number or {value, min, max, step, label})', generic: true },
  'hash-ring': { Component: HashRing, vars: { servers: 'servers on', moved: 'keys moved since the start', moved_pct: 'moved as % of keys', mod_moved: 'keys hash mod N would move', max_load: 'most keys on one server', added: 'spare servers switched on', removed: 'starting servers switched off', busiest: 'the largest share of the ring, in percent', chosen_key: 'the id of the key the learner has chosen ("" before)' }, params: 'size, servers: [{id, label?, pos | points: [pos, …]}], spare?: [...], keys: [{id, label?, pos}], compare_mod?, copies? (keep each key on the next that many different servers)', generic: true },
  'near-cells': { Component: NearCells, vars: { around: '1 if the squares around are asked', split: '1 if crowded squares are split', size: 'side of a square in km', cells_asked: 'squares asked', looked: 'places looked at', near: 'places within the radius', found: 'places within the radius that you are given', missed: 'near minus found', nearest_lost: '1 if the nearest place of all is not in an asked square', own_side: 'side in km of the square the dot is in', sizes_tried: 'how many sizes have been shown', moved: '1 once the dot has moved' }, params: 'width, height (km), radius, sizes, size, capacity, around?, split?, controls: [around|size|split], start: [x, y], places: [[x, y], …]', generic: true },
  'quorum-boxes': { Component: QuorumBoxes, vars: { saved: 'copies that got the save', asked: 'copies the read asks', hears_new: '1 if the read hears the new value', hears_old: '1 if the read hears the old value', tried: 'different choices tried at the present pair of sizes', missed: '1 if one of those heard only the old value' }, params: 'copies (3 to 5 names), old, new, saved?, asked?, save_label?, ask_label?, hears_label?', generic: true },
  'shard-boxes': { Component: ShardBoxes, vars: { rule: 'the id of the rule shown', question: 'the id of the question chosen ("" when none)', chip: 'the id of the chip tapped ("" when none)', asked: 'boxes asked (0 before a question)', boxes: 'boxes there under this rule', asked_all: '1 if every box there is asked', alone: '1 if the boxes asked hold nothing but the chips asked for', tried: 'rules under which the present question has been shown', seen: 'rules shown so far', moved: 'chips not where they stood under the first rule', most: 'the most chips (or the largest load) in one box', over: 'boxes over the limit' }, params: 'boxes (2 to 8 names), chips (1 to 24: a name or {id, label?, note?, size?}), rules (2 to 6: {id?, label, how?, holds: {box: [chips]}, without?: [boxes]}), questions? ({id, label, chips, every?}), box_word?, chip_word?, unit?, limit?, count_moves?', generic: true },
};
