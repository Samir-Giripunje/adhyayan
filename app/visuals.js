import { html, useState, useEffect, useRef, Md, cx, Icon, fmt, clamp } from './lib.js';
import { evalOutputs, compileExpr } from './core/expr.js';
import { Button } from './views/kit.js';

function useReport(onState, vars, deps) {
  const first = useRef(true);
  const touched = useRef(false);
  useEffect(() => { onState?.(vars, touched.current && !first.current); first.current = false; }, deps);
  return () => { touched.current = true; };
}

const num = (x, d = 3) => (Number.isFinite(x) ? (Math.abs(x) >= 1e4 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(2) : String(Math.round(x * 10 ** d) / 10 ** d)) : '—');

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
  const [revealed, setRevealed] = useState(0);
  const touch = useReport(onState, { revealed }, [revealed]);
  return html`<div class="gv gv-trace">
    <div class="tbl-scroll"><table class="trace-tbl"><thead><tr>${(params.columns || []).map((c) => html`<th><${Md} src=${String(c)} inline /></th>`)}</tr></thead>
      <tbody>${rows.map((r, i) => html`<tr class=${cx(i < revealed ? 'shown' : 'hidden', i === revealed - 1 && 'latest')}>${r.map((c) => html`<td>${i < revealed ? html`<${Md} src=${String(c)} inline />` : '·'}</td>`)}</tr>`)}</tbody></table></div>
    ${params.caption && html`<p class="small muted"><${Md} src=${params.caption} inline /></p>`}
    <div class="btn-row"><${Button} variant="primary" size="sm" disabled=${revealed >= rows.length} onClick=${() => { touch(); setRevealed(revealed + 1); }}>Next row</${Button}><${Button} variant="ghost" size="sm" disabled=${!revealed} onClick=${() => { touch(); setRevealed(0); }}>Reset</${Button}><span class="small muted">${revealed}/${rows.length} rows</span></div>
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
    ${nodes.map((n, i) => { const [x, y] = P(n); return html`<g class=${cx('gv-node', i === sel && 'sel', near.has(i) && 'near', seen.has(i) && 'seen')} onClick=${() => { touch(); setSel(i); setSeen(new Set([...seen, i])); }} tabindex="0" role="button" aria-label=${n.label}><circle cx=${x} cy=${y} r="13" /><text x=${x} y=${y + 27}>${n.label}</text></g>`; })}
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
  const W = 400, H = 220, px = (x) => 36 + ((x - X.min) / (X.max - X.min || 1)) * (W - 48), py = (y) => H - 26 - ((y - yMin) / (yMax - yMin || 1)) * (H - 40);
  return html`<div class="gv gv-plot"><svg class="w-svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="plot">
    <line class="axis" x1="36" y1=${H - 26} x2=${W - 8} y2=${H - 26} /><line class="axis" x1="36" y1="10" x2="36" y2=${H - 26} />
    <text class="gv-tick" x="36" y=${H - 8}>${num(X.min, 2)}</text><text class="gv-tick" x=${W - 8} y=${H - 8} text-anchor="end">${num(X.max, 2)}</text>
    <text class="gv-tick" x="30" y="16" text-anchor="end">${num(yMax, 2)}</text><text class="gv-tick" x="30" y=${H - 26} text-anchor="end">${num(yMin, 2)}</text>
    ${series.map((s, k) => html`<path class=${`gv-curve c${k}`} d=${s.map((y, i) => (Number.isFinite(y) ? `${i && Number.isFinite(s[i - 1]) ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(clamp(y, yMin, yMax)).toFixed(1)}` : '')).join('')} />`)}
  </svg>
  <div class="gv-legend">${fns.map((c, k) => html`<span><i class=${`c${k}`}></i>${c.label}</span>`)}<span class="small muted">${X.label || 'x'} →</span></div>
  <div class="gv-sliders">${sliders.map((s) => html`<label><span>${s.label || s.name} = <b>${vals[s.name]}</b></span><input type="range" min=${s.min} max=${s.max} step=${s.step} value=${vals[s.name]} onInput=${(e) => { touch(); setVals({ ...vals, [s.name]: parseFloat(e.target.value) }); }} /></label>`)}</div></div>`;
}

function Timeline({ params = {}, onState }) {
  const events = params.events || [];
  const [step, setStep] = useState(-1);
  const touch = useReport(onState, { step }, [step]);
  return html`<div class="gv gv-timeline"><ol class="tl">${events.map((ev, i) => html`<li class=${cx(i <= step && 'shown', i === step && 'on')}><span class="tl-dot"></span><div><b>${ev.label}</b>${i <= step && ev.md && html`<${Md} src=${ev.md} />`}</div></li>`)}</ol>
    <div class="btn-row"><${Button} size="sm" disabled=${step < 0} onClick=${() => { touch(); setStep(step - 1); }}>Back</${Button}><${Button} variant="primary" size="sm" disabled=${step >= events.length - 1} onClick=${() => { touch(); setStep(step + 1); }}>Next</${Button}><span class="small muted">${step + 1}/${events.length}</span></div></div>`;
}

export const GENERIC = {
  calc: { Component: Calc, vars: { '<input>': 'each input by name', '<output>': 'each output by name' }, params: 'inputs: [{name, label, value, step?, min?, max?}], outputs: [{name, label, expr, digits?}]', generic: true },
  flow: { Component: Flow, vars: { step: 'current step (0-based, −1 before start)', visited: 'steps visited' }, params: 'steps: [{label, detail_md?}]', generic: true },
  'trace-table': { Component: TraceTable, vars: { revealed: 'rows shown' }, params: 'columns, rows, caption?', generic: true },
  array: { Component: ArrayViz, vars: { '<pointer>': 'pointer index by name', 'value_<pointer>': 'value under the pointer' }, params: 'values, pointers: [{name, at}]', generic: true },
  tree: { Component: Tree, vars: { expanded: 'nodes open', depth: 'deepest level opened' }, params: 'root: {label, detail_md?, children}', generic: true },
  compare: { Component: CompareViz, vars: { variant: 'index of the shown variant', '<metric>': 'each metric of the shown variant' }, params: 'variants: [{label, md, metrics?}]', generic: true },
  graph: { Component: Graph, vars: { selected: 'selected node index', visited: 'nodes visited' }, params: 'nodes: [{id, label, x, y}], edges: [[from, to]], directed?', generic: true },
  matrix: { Component: Matrix, vars: { row: 'clicked row', col: 'clicked column', value: 'clicked value' }, params: 'rows, cols, values', generic: true },
  plot: { Component: Plot, vars: { '<slider>': 'each slider by name' }, params: 'x: {label, min, max}, y?: {min, max}, sliders, curves: [{label, expr}]', generic: true },
  timeline: { Component: Timeline, vars: { step: 'current event (0-based)' }, params: 'events: [{label, md?}]', generic: true },
};
