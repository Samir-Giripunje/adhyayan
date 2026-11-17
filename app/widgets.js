import { html, useState, useEffect, useRef, useMemo, fmt, cx, clamp, Icon } from './lib.js';
import * as A from './algos.js';

function svgPoint(svg, e) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

function useDrag(svgRef, onPoint) {
  const dragging = useRef(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const move = (e) => { if (dragging.current) { e.preventDefault(); onPoint(dragging.current, svgPoint(svg, e)); } };
    const up = () => { dragging.current = null; svg.classList.remove('is-dragging'); };
    svg.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { svg.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [onPoint]);
  return (id) => (e) => {
    e.preventDefault();
    dragging.current = id;
    svgRef.current.classList.add('is-dragging');
    try { e.target.setPointerCapture?.(e.pointerId); } catch {}
    onPoint(id, svgPoint(svgRef.current, e));
  };
}

function useReport(onState, vars, deps) {
  const first = useRef(true);
  const touched = useRef(false);
  useEffect(() => {
    onState?.(vars, touched.current && !first.current);
    first.current = false;
  }, deps);
  return () => { touched.current = true; };
}

function Readout({ rows }) {
  return html`<dl class="readout">${rows.map(([k, v, cls]) => html`<div class=${cx('readout-row', cls)}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
}

// ───────────────────────── cosine dial ─────────────────────────
function CosineDial({ params = {}, onState }) {
  const R = 3.5, S = 50, W = R * S * 2 + 20, C = W / 2;
  const [a, setA] = useState(params.a || [2, 1]);
  const [b, setB] = useState(params.b || [1, 2]);
  const [normalized, setNormalized] = useState(false);
  const svgRef = useRef();
  const unit = (v) => { const n = Math.hypot(v[0], v[1]) || 1; return [v[0] / n, v[1] / n]; };
  const va = normalized ? unit(a) : a, vb = normalized ? unit(b) : b;
  const dot = va[0] * vb[0] + va[1] * vb[1];
  const la = Math.hypot(...va), lb = Math.hypot(...vb);
  const cos = la && lb ? dot / (la * lb) : 0;
  const ang = Math.acos(clamp(cos, -1, 1)) * 180 / Math.PI;
  const euclid = Math.hypot(va[0] - vb[0], va[1] - vb[1]);
  const touch = useReport(onState, { cos, dot, len_a: la, len_b: lb, len_ratio: Math.max(la, lb) / Math.max(1e-9, Math.min(la, lb)), angle_deg: ang, euclid, normalized: normalized ? 1 : 0, dot_minus_cos: Math.abs(dot - cos) }, [a[0], a[1], b[0], b[1], normalized]);
  const onPoint = (id, p) => {
    touch();
    const v = [clamp(Math.round(((p.x - C) / S) * 10) / 10, -R, R), clamp(Math.round(((C - p.y) / S) * 10) / 10, -R, R)];
    if (Math.hypot(...v) < 0.2) return;
    (id === 'a' ? setA : setB)(v);
  };
  const start = useDrag(svgRef, onPoint);
  const px = (v) => [C + v[0] * S, C - v[1] * S];
  const [ax, ay] = px(va), [bx, by] = px(vb);
  const a0 = Math.atan2(va[1], va[0]), a1 = Math.atan2(vb[1], vb[0]);
  const arcR = 34;
  let d = a1 - a0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
  const arc = `M ${C + arcR * Math.cos(a0)} ${C - arcR * Math.sin(a0)} A ${arcR} ${arcR} 0 0 ${d > 0 ? 0 : 1} ${C + arcR * Math.cos(a0 + d)} ${C - arcR * Math.sin(a0 + d)}`;
  const grid = [];
  for (let i = -Math.floor(R); i <= Math.floor(R); i++) {
    grid.push(html`<line class=${i === 0 ? 'axis' : 'grid'} x1=${C + i * S} y1=${C - R * S} x2=${C + i * S} y2=${C + R * S} />`);
    grid.push(html`<line class=${i === 0 ? 'axis' : 'grid'} x1=${C - R * S} y1=${C + i * S} x2=${C + R * S} y2=${C + i * S} />`);
  }
  return html`<div class="w-split">
    <svg ref=${svgRef} class="w-svg dial" viewBox="0 0 ${W} ${W}" role="img" aria-label="Two draggable vectors">
      ${grid}
      ${normalized && html`<circle class="unit-circle" cx=${C} cy=${C} r=${S} />`}
      <path class="angle-arc" d=${arc} />
      <line class="dist-line" x1=${ax} y1=${ay} x2=${bx} y2=${by} />
      <line class="vec vec-a" x1=${C} y1=${C} x2=${ax} y2=${ay} marker-end="url(#arrA)" />
      <line class="vec vec-b" x1=${C} y1=${C} x2=${bx} y2=${by} marker-end="url(#arrB)" />
      <defs>
        <marker id="arrA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrow-a" /></marker>
        <marker id="arrB" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrow-b" /></marker>
      </defs>
      <circle class="handle handle-a" cx=${ax} cy=${ay} r="11" onPointerDown=${start('a')} tabindex="0" aria-label="vector a" />
      <circle class="handle handle-b" cx=${bx} cy=${by} r="11" onPointerDown=${start('b')} tabindex="0" aria-label="vector b" />
      <text class="vlabel a" x=${ax + 12} y=${ay - 10}>a</text>
      <text class="vlabel b" x=${bx + 12} y=${by - 10}>b</text>
    </svg>
    <div class="w-side">
      <${Readout} rows=${[
        ['a', `[${fmt(va[0], 2)}, ${fmt(va[1], 2)}]`, 'ca'],
        ['b', `[${fmt(vb[0], 2)}, ${fmt(vb[1], 2)}]`, 'cb'],
        ['a · b', `${fmt(va[0], 2)}×${fmt(vb[0], 2)} + ${fmt(va[1], 2)}×${fmt(vb[1], 2)} = ${fmt(dot, 2)}`],
        ['‖a‖ · ‖b‖', `${fmt(la, 2)} × ${fmt(lb, 2)}`],
        ['cos θ', fmt(cos, 3), 'big'],
        ['θ', `${fmt(ang, 1)}°`],
        ['distance', fmt(euclid, 2)],
      ]} />
      ${params.showNormalize && html`<label class="switch"><input type="checkbox" checked=${normalized} onChange=${(e) => { touch(); setNormalized(e.target.checked); }} /><span>Normalize to length 1</span></label>`}
      <p class="w-hint">Drag the round handles. Values snap to 0.1.</p>
    </div>
  </div>`;
}

// ───────────────────────── embedding map ─────────────────────────
const MAP_POINTS = [
  ['dog', 0.32, 0.72, 'animal'], ['puppy', 0.22, 0.5, 'animal'], ['cat', 0.1, 0.78, 'animal'], ['kitten', 0.05, 0.47, 'animal'], ['wolf', 0.5, 0.9, 'animal'],
  ['car', 0.85, -0.08, 'vehicle'], ['automobile', 0.62, -0.12, 'vehicle'], ['truck', 0.92, -0.32, 'vehicle'], ['bicycle', 0.42, -0.04, 'vehicle'],
  ['pizza', -0.78, -0.32, 'food'], ['pasta', -0.6, -0.52, 'food'], ['bread', -0.4, -0.25, 'food'], ['sushi', -0.82, -0.1, 'food'],
  ['bank', -0.5, 0.52, 'finance'], ['loan', -0.72, 0.42, 'finance'], ['mortgage', -0.82, 0.62, 'finance'], ['money', -0.3, 0.3, 'finance'],
];

function EmbeddingMap({ params = {}, onState }) {
  const W = 420, C = W / 2, S = 180;
  const pts = params.points || MAP_POINTS;
  const [q, setQ] = useState(params.query || [0.55, 0.35]);
  const [metric, setMetric] = useState('cosine');
  const svgRef = useRef();
  const score = (m, p) => (m === 'cosine' ? A.cosine(q, [p[1], p[2]]) : -Math.hypot(q[0] - p[1], q[1] - p[2]));
  const rank = (m) => pts.map((p) => [p, score(m, p)]).sort((x, y) => y[1] - x[1]);
  const ranked = rank(metric);
  const top1cos = rank('cosine')[0][0][0], top1euc = rank('euclidean')[0][0][0];
  const touch = useReport(onState, { metric, top1: ranked[0][0][0], agree: top1cos === top1euc ? 1 : 0, query_x: q[0], query_y: q[1] }, [q[0], q[1], metric]);
  const start = useDrag(svgRef, (id, p) => { touch(); setQ([clamp((p.x - C) / S, -1.1, 1.1), clamp((C - p.y) / S, -1.1, 1.1)]); });
  const px = (x, y) => [C + x * S, C - y * S];
  const [qx, qy] = px(q[0], q[1]);
  const ray = Math.hypot(q[0], q[1]) > 0.01 ? px((q[0] / Math.hypot(...q)) * 1.25, (q[1] / Math.hypot(...q)) * 1.25) : [qx, qy];
  return html`<div class="w-split">
    <svg ref=${svgRef} class="w-svg map" viewBox="0 0 ${W} ${W}" role="img" aria-label="Meaning map with draggable query">
      <line class="axis" x1=${C} y1="8" x2=${C} y2=${W - 8} /><line class="axis" x1="8" y1=${C} x2=${W - 8} y2=${C} />
      <circle class="origin" cx=${C} cy=${C} r="3" />
      ${metric === 'cosine' && html`<line class="ray" x1=${C} y1=${C} x2=${ray[0]} y2=${ray[1]} />`}
      ${ranked.slice(0, 3).map(([p], i) => { const [x, y] = px(p[1], p[2]); return html`<line class=${cx('nn-line', i === 0 && 'first')} x1=${qx} y1=${qy} x2=${x} y2=${y} />`; })}
      ${pts.map((p) => { const [x, y] = px(p[1], p[2]); const top = ranked.findIndex((r) => r[0] === p); return html`<g class=${cx('pt', `g-${p[3]}`, top < 3 && 'hot')}><circle cx=${x} cy=${y} r=${top === 0 ? 6.5 : 4.5} /><text x=${x + 8} y=${y + 4}>${p[0]}</text></g>`; })}
      <g class="query" onPointerDown=${start('q')}><circle cx=${qx} cy=${qy} r="13" class="q-halo" /><circle cx=${qx} cy=${qy} r="7" class="q-dot" /><text x=${qx + 14} y=${qy - 12}>query</text></g>
    </svg>
    <div class="w-side">
      <div class="seg" role="radiogroup" aria-label="Metric">
        ${['cosine', 'euclidean'].map((m) => html`<button class=${cx('seg-btn', metric === m && 'on')} onClick=${() => { touch(); setMetric(m); }}>${m}</button>`)}
      </div>
      <ol class="rank-list">
        ${ranked.slice(0, 5).map(([p, s], i) => html`<li class=${i === 0 ? 'top' : ''}><span class=${`dot g-${p[3]}`}></span>${p[0]}<span class="num">${metric === 'cosine' ? fmt(s, 3) : `d=${fmt(-s, 2)}`}</span></li>`)}
      </ol>
      <p class=${cx('agree-badge', top1cos === top1euc ? 'ok' : 'warn')}>${top1cos === top1euc ? `Both metrics agree: ${top1cos}` : `They disagree: cosine → ${top1cos}, Euclidean → ${top1euc}`}</p>
      <p class="w-hint">Drag the query pin. The dashed ray shows that, under cosine, only direction from the origin matters.</p>
    </div>
  </div>`;
}

// ───────────────────────── one-hot → dense ─────────────────────────
const OH_WORDS = ['dog', 'puppy', 'cat', 'kitten', 'car', 'truck'];
const FEAT = { dog: [1, 1, 0, 0, 0.5], puppy: [1, 1, 0.5, 0, 0.2], cat: [1, 0, 0, 0, 0.3], kitten: [1, 0, 0.5, 0, 0.1], car: [0, 0, 0, 1, 0.4], truck: [0, 0, 0, 1, 1] };
const FEAT_NAMES = ['animal', 'canine', 'young', 'vehicle', 'size'];
function learned() {
  const mean = FEAT_NAMES.map((_, j) => OH_WORDS.reduce((s, w) => s + FEAT[w][j], 0) / OH_WORDS.length);
  const Rm = [[0.5, -0.5, 0.5, -0.5, 0.3], [0.5, 0.5, -0.5, -0.5, -0.2], [0.5, -0.5, -0.5, 0.5, 0.4], [-0.5, -0.5, -0.5, -0.5, 0.6]];
  return Object.fromEntries(OH_WORDS.map((w) => [w, Rm.map((row) => row.reduce((s, r, j) => s + r * (FEAT[w][j] - mean[j]), 0))]));
}
const LEARNED = learned();

function OnehotDense({ onState }) {
  const [stage, setStage] = useState(0);
  const [pick, setPick] = useState(null);
  const vecs = stage === 0 ? Object.fromEntries(OH_WORDS.map((w, i) => [w, OH_WORDS.map((_, j) => (i === j ? 1 : 0))])) : stage === 1 ? FEAT : LEARNED;
  const sim = (a, b) => A.cosine(vecs[a], vecs[b]);
  const pickSim = pick ? sim(pick[0], pick[1]) : null;
  const touch = useReport(onState, { stage, picked_pair: pick ? [...pick].sort().join('|') : '', picked_sim: pickSim ?? 0 }, [stage, pick && pick.join()]);
  const cols = stage === 0 ? OH_WORDS.map((w) => `is_${w}`) : stage === 1 ? FEAT_NAMES : ['d1', 'd2', 'd3', 'd4'];
  const STAGES = ['One-hot', 'Hand-made features', 'Learned dimensions', 'Real scale'];
  const heat = (v) => (v >= 0 ? `color-mix(in oklab, var(--accent) ${Math.round(v * 85)}%, transparent)` : `color-mix(in oklab, var(--l5) ${Math.round(-v * 85)}%, transparent)`);
  return html`<div class="onehot">
    <div class="stepper">${STAGES.map((s, i) => html`<button class=${cx('step-pill', stage === i && 'on', stage > i && 'done')} onClick=${() => { touch(); setStage(i); setPick(null); }}>${i + 1}. ${s}</button>`)}</div>
    ${stage < 3 ? html`<div class="w-split">
      <div class="tbl-wrap"><table class="vec-table"><thead><tr><th></th>${cols.map((c) => html`<th>${c}</th>`)}</tr></thead>
        <tbody>${OH_WORDS.map((w) => html`<tr><th>${w}</th>${vecs[w].map((x) => html`<td class=${x === 0 ? 'zero' : ''}>${Number.isInteger(x) ? x : fmt(x, 2)}</td>`)}</tr>`)}</tbody></table>
        <p class="w-hint">${stage === 0 ? 'Each word owns one column. Any two different words share no non-zero column.' : stage === 1 ? 'We chose 5 features by hand. Similar animals now share columns.' : 'A trained model invents its own columns. They have no names, and values can be negative.'}</p>
      </div>
      <div>
        <div class="heat" role="grid" aria-label="cosine similarity heat map">
          <div class="heat-row"><span></span>${OH_WORDS.map((w) => html`<span class="heat-h">${w}</span>`)}</div>
          ${OH_WORDS.map((r) => html`<div class="heat-row"><span class="heat-h">${r}</span>${OH_WORDS.map((c) => { const v = sim(r, c); const on = pick && pick[0] === r && pick[1] === c; return html`<button class=${cx('heat-cell', on && 'on', r === c && 'diag')} style=${`background:${heat(v)}`} onClick=${() => { if (r !== c) { touch(); setPick([r, c]); } }} title=${`${r} · ${c}: ${fmt(v, 2)}`}>${fmt(v, 2)}</button>`; })}</div>`)}
        </div>
        <p class="pick-out">${pick ? html`cos(<b>${pick[0]}</b>, <b>${pick[1]}</b>) = <b>${fmt(pickSim, 3)}</b>` : 'Click a cell to inspect a pair.'}</p>
      </div>
    </div>` : html`<div class="scale">
      <p>A real model does the same thing with <b>384</b> (all-MiniLM-L6-v2), <b>1,536</b> (text-embedding-3-small) or <b>3,072</b> (text-embedding-3-large) unnamed columns. Here are the first 48 of 384, drawn as colour (illustrative values):</p>
      ${['puppy', 'dog', 'truck'].map((w, wi) => html`<div class="strip"><span>${w}</span>${Array.from({ length: 48 }, (_, i) => { const r = A.mulberry(i * 7 + (w === 'truck' ? 991 : 17))(); const base = Math.sin(i * 1.7 + (w === 'truck' ? 2.4 : 0)) * 0.6 + (r - 0.5) * (wi === 1 ? 0.5 : 0.4); return html`<i style=${`background:${heat(clamp(base, -1, 1))}`}></i>`; })}</div>`)}
      <p class="w-hint">puppy and dog have similar colour patterns; truck's is different. That pattern similarity is exactly what cosine measures.</p>
    </div>`}
  </div>`;
}

// ───────────────────────── contrastive ─────────────────────────
function Contrastive({ onState }) {
  const init = { a: 90, p: 215, n: [120, 60, 300] };
  const [st, setSt] = useState(init);
  const [lr, setLr] = useState(0.3);
  const [steps, setSteps] = useState(0);
  const [hist, setHist] = useState([]);
  const tau = 0.25;
  const rad = (d) => (d * Math.PI) / 180;
  const cosA = (x) => Math.cos(rad(x - st.a));
  const cp = cosA(st.p), cn = st.n.map(cosA);
  const exps = [cp, ...cn].map((c) => Math.exp(c / tau));
  const Z = exps.reduce((s, x) => s + x, 0);
  const loss = -Math.log(exps[0] / Z);
  const touch = useReport(onState, { steps, cos_pos: cp, max_cos_neg: Math.max(...cn), loss, lr }, [steps, lr, st.p]);
  const diff = (to, from) => { let d = ((to - from + 540) % 360) - 180; return d; };
  const step = (k = 1) => {
    touch();
    let s = st, h = hist.slice();
    for (let i = 0; i < k; i++) {
      const c = (x) => Math.cos(rad(x - s.a));
      const e = [c(s.p), ...s.n.map(c)].map((x) => Math.exp(x / tau));
      const z = e.reduce((u, x) => u + x, 0);
      const pPos = e[0] / z;
      const p = s.p + lr * (1 - pPos) * diff(s.a, s.p) * 1.2;
      const n = s.n.map((x, j) => { const pn = e[j + 1] / z; const dd = diff(x, s.a); return x + lr * pn * 140 * Math.sign(dd || 1) * (1 - Math.abs(dd) / 180); });
      s = { a: s.a, p, n };
      const c2 = (x) => Math.cos(rad(x - s.a));
      const e2 = [c2(s.p), ...s.n.map(c2)].map((x) => Math.exp(x / tau));
      h.push(-Math.log(e2[0] / e2.reduce((u, x) => u + x, 0)));
    }
    setSt(s); setHist(h.slice(-40)); setSteps((x) => x + k);
  };
  const reset = () => { touch(); setSt(init); setHist([]); setSteps(0); };
  const W = 300, C = 150, Rr = 110;
  const pos = (deg) => [C + Rr * Math.cos(rad(deg)), C - Rr * Math.sin(rad(deg))];
  const maxL = Math.max(1, ...hist, loss);
  return html`<div class="w-split">
    <svg class="w-svg contrast" viewBox="0 0 ${W} ${W}" role="img" aria-label="Anchor, positive and negatives on a circle">
      <circle class="unit-circle" cx=${C} cy=${C} r=${Rr} />
      ${[['anchor', st.a, 'anc'], ['positive', st.p, 'pos'], ...st.n.map((x, i) => [`neg ${i + 1}`, x, 'neg'])].map(([label, deg, cls]) => { const [x, y] = pos(deg); return html`<g class=${`cpt ${cls}`}><line x1=${C} y1=${C} x2=${x} y2=${y} /><circle cx=${x} cy=${y} r="8" /><text x=${x + (x > C ? 11 : -11)} y=${y + 4} text-anchor=${x > C ? 'start' : 'end'}>${label}</text></g>`; })}
    </svg>
    <div class="w-side">
      <${Readout} rows=${[['cos(anchor, positive)', fmt(cp, 3), 'big'], ['max cos(anchor, negative)', fmt(Math.max(...cn), 3)], ['InfoNCE loss', fmt(loss, 3)], ['steps', steps]]} />
      <svg class="spark" viewBox="0 0 200 50" preserveAspectRatio="none" aria-label="loss curve">
        <polyline points=${[...hist].map((v, i) => `${(i / Math.max(1, hist.length - 1)) * 200},${48 - (v / maxL) * 44}`).join(' ')} />
      </svg>
      <label class="slider"><span>learning rate <b>${fmt(lr, 2)}</b></span><input type="range" min="0.05" max="1.8" step="0.05" value=${lr} onInput=${(e) => { touch(); setLr(+e.target.value); }} /></label>
      <div class="btn-row"><button class="btn primary sm" onClick=${() => step(1)}>Train step</button><button class="btn sm" onClick=${() => step(10)}>×10</button><button class="btn ghost sm" onClick=${reset}>Reset</button></div>
    </div>
  </div>`;
}

// ───────────────────────── chunker ─────────────────────────
function Chunker({ params = {}, onState }) {
  const words = useMemo(() => (params.text || '').split(/\s+/).filter(Boolean), [params.text]);
  const ansWords = (params.answer || '').split(/\s+/).filter(Boolean);
  const aStart = useMemo(() => { for (let i = 0; i + ansWords.length <= words.length; i++) if (ansWords.every((w, j) => words[i + j] === w)) return i; return -1; }, [words]);
  const aEnd = aStart + ansWords.length - 1;
  const [size, setSize] = useState(params.size || 16);
  const [overlap, setOverlap] = useState(params.overlap || 0);
  const chunks = A.chunkWords(words, size, Math.min(overlap, size - 1));
  const holder = chunks.findIndex(([s, e]) => s <= aStart && e >= aEnd);
  const touch = useReport(onState, { size, overlap: Math.min(overlap, size - 1), n_chunks: chunks.length, answer_intact: holder >= 0 ? 1 : 0 }, [size, overlap]);
  const hue = (i) => `var(--chunk-${i % 6})`;
  return html`<div class="chunker">
    <div class="chunk-controls">
      <label class="slider"><span>chunk size <b>${size}</b> words</span><input type="range" min="6" max="40" value=${size} onInput=${(e) => { touch(); setSize(+e.target.value); }} /></label>
      <label class="slider"><span>overlap <b>${Math.min(overlap, size - 1)}</b> words</span><input type="range" min="0" max="15" value=${overlap} onInput=${(e) => { touch(); setOverlap(+e.target.value); }} /></label>
      <div class=${cx('intact-badge', holder >= 0 ? 'ok' : 'bad')}>${holder >= 0 ? html`<${Icon} name="check" /> answer intact in chunk ${holder + 1}` : html`<${Icon} name="x" /> answer split across chunks`}</div>
      <div class="chunk-count">${chunks.length} chunks to embed</div>
    </div>
    <div class="ruler" aria-hidden="true">
      <div class="ruler-ans" style=${`left:${(aStart / words.length) * 100}%;width:${(ansWords.length / words.length) * 100}%`}></div>
      ${chunks.map(([s, e], i) => html`<div class="ruler-chunk" style=${`left:${(s / words.length) * 100}%;width:${((e - s + 1) / words.length) * 100}%;top:${(i % 2) * 12}px;background:${hue(i)}`}></div>`)}
    </div>
    <div class="chunk-list">
      ${chunks.map(([s, e], i) => html`<div class=${cx('chunk-card', i === holder && 'holder')} style=${`--c:${hue(i)}`}>
        <span class="chunk-n">#${i + 1}</span>
        ${words.slice(s, e + 1).map((w, j) => { const k = s + j; const ov = i > 0 && k <= chunks[i - 1][1]; return html`<span class=${cx(k >= aStart && k <= aEnd && 'ans', ov && 'ov')}>${w} </span>`; })}
      </div>`)}
    </div>
    <p class="w-hint">Question: <i>${params.question}</i> The answer sentence is underlined. Faded words are overlap repeated from the previous chunk.</p>
  </div>`;
}

// ───────────────────────── IVF ─────────────────────────
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'; }

function Ivf({ params = {}, onState }) {
  const pts = useMemo(() => A.blobs(params.points || 400, 5, A.IVF_CENTERS, 0.09), []);
  const [cells, setCells] = useState(params.cells || 8);
  const [nprobe, setNprobe] = useState(params.nprobe || 1);
  const [q, setQ] = useState([0.47, 0.4]);
  const km = useMemo(() => A.kmeans(pts, cells, 3), [cells]);
  const res = A.ivfSearch(q, pts, km, Math.min(nprobe, cells), 10);
  const canvasRef = useRef();
  const touch = useReport(onState, { nprobe, ncells: cells, recall: res.recall, scanned_pct: (res.scannedCount / pts.length) * 100, missed_true_nn: res.missedTrueNN ? 1 : 0 }, [q[0], q[1], cells, nprobe]);
  const SZ = 380;
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = SZ * dpr; cv.height = SZ * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const palette = [0, 1, 2, 3, 4, 5].map((i) => cssVar(`--chunk-${i}`));
    const N = 76, cs = SZ / N;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = A.nearestIndex([(i + 0.5) / N, 1 - (j + 0.5) / N], km.centroids);
      g.globalAlpha = res.probed.has(c) ? 0.42 : 0.12;
      g.fillStyle = palette[c % 6];
      g.fillRect(i * cs, j * cs, cs + 0.5, cs + 0.5);
    }
    g.globalAlpha = 1;
    const ink = cssVar('--ink'), faint = cssVar('--ink-3'), accent = cssVar('--accent'), good = cssVar('--good');
    const found = new Set(res.found);
    pts.forEach((p, i) => {
      const scanned = res.probed.has(km.assign[i]);
      g.beginPath(); g.arc(p[0] * SZ, (1 - p[1]) * SZ, found.has(i) ? 3.4 : 2.2, 0, 7);
      g.fillStyle = found.has(i) ? accent : scanned ? ink : faint;
      g.globalAlpha = scanned ? 0.95 : 0.35; g.fill();
    });
    g.globalAlpha = 1;
    km.centroids.forEach((c) => { g.strokeStyle = ink; g.lineWidth = 1.5; const x = c[0] * SZ, y = (1 - c[1]) * SZ; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); });
    const t = pts[res.truth[0]];
    g.strokeStyle = good; g.lineWidth = 2; g.beginPath(); g.arc(t[0] * SZ, (1 - t[1]) * SZ, 8, 0, 7); g.stroke();
    g.fillStyle = accent; g.strokeStyle = cssVar('--surface'); g.lineWidth = 3;
    g.beginPath(); g.arc(q[0] * SZ, (1 - q[1]) * SZ, 7, 0, 7); g.stroke(); g.fill();
  });
  const onPtr = (e) => {
    if (e.type === 'pointerdown') { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.dataset.drag = '1'; }
    if (e.type === 'pointerup') { e.currentTarget.dataset.drag = ''; return; }
    if (e.type === 'pointermove' && !e.currentTarget.dataset.drag) return;
    const r = e.currentTarget.getBoundingClientRect();
    touch();
    setQ([clamp((e.clientX - r.left) / r.width, 0, 1), clamp(1 - (e.clientY - r.top) / r.height, 0, 1)]);
  };
  return html`<div class="w-split">
    <canvas ref=${canvasRef} class="w-canvas" style=${`width:${SZ}px;height:${SZ}px`} onPointerDown=${onPtr} onPointerMove=${onPtr} onPointerUp=${onPtr} role="img" aria-label="IVF cells with query"></canvas>
    <div class="w-side">
      <label class="slider"><span>cells (nlist) <b>${cells}</b></span><input type="range" min="4" max="16" value=${cells} onInput=${(e) => { touch(); setCells(+e.target.value); }} /></label>
      <label class="slider"><span>probe (nprobe) <b>${Math.min(nprobe, cells)}</b></span><input type="range" min="1" max=${cells} value=${Math.min(nprobe, cells)} onInput=${(e) => { touch(); setNprobe(+e.target.value); }} /></label>
      <${Readout} rows=${[['scanned', `${res.scannedCount} / ${pts.length} (${fmt((res.scannedCount / pts.length) * 100, 0)}%)`], ['recall@10', fmt(res.recall, 2), 'big'], ['true nearest found?', res.missedTrueNN ? 'no, missed' : 'yes', res.missedTrueNN ? 'bad' : 'good']]} />
      <p class="w-hint">Click or drag to move the query. × = centroid. Green ring = true nearest neighbour. Orange = what IVF returned.</p>
    </div>
  </div>`;
}

// ───────────────────────── HNSW ─────────────────────────
function Hnsw({ params = {}, onState }) {
  const g = useMemo(() => A.buildHnsw(A.blobs(params.points || 150, 7, A.HNSW_CENTERS, 0.08), { M: params.M || 4, seed: 7 }), []);
  const [q, setQ] = useState([0.62, 0.42]);
  const [ef, setEf] = useState(params.ef || 1);
  const [i, setI] = useState(0);
  const trace = useMemo(() => A.hnswTrace(g, q, ef), [q[0], q[1], ef]);
  const total = trace.steps.length;
  const done = i >= total;
  const cur = trace.steps[Math.min(i, total) - 1];
  const layer = done ? 0 : (trace.steps[Math.min(i, total - 1)] || {}).layer ?? g.top;
  const shownLayer = i === 0 ? g.top : cur ? cur.layer : 0;
  const dc = cur ? cur.dc : 1;
  const touch = useReport(onState, { ef, done: done ? 1 : 0, found_true_nn: done && trace.found ? 1 : 0, distance_computations: done ? trace.dc : dc, step: i }, [i, ef, q[0], q[1]]);
  const svgRef = useRef();
  const W = 380;
  const start = useDrag(svgRef, (id, p) => { touch(); setQ([clamp(p.x / W, 0, 1), clamp(1 - p.y / W, 0, 1)]); setI(0); });
  const P = (k) => [g.points[k][0] * W, (1 - g.points[k][1]) * W];
  const path = trace.steps.slice(0, i).map((s) => s.cur);
  const adj = g.layers[shownLayer].adj;
  const edges = [];
  for (const [a, set] of adj) for (const b of set) if (a < b) edges.push([a, b]);
  const members = new Set(g.layers[shownLayer].members);
  const beam = new Set(cur?.beam || []);
  const nbrs = new Set(cur?.nbrs || []);
  return html`<div class="w-split">
    <svg ref=${svgRef} class="w-svg hnsw" viewBox="0 0 ${W} ${W}" role="img" aria-label="HNSW graph walk">
      ${edges.map(([a, b]) => { const [x1, y1] = P(a), [x2, y2] = P(b); return html`<line class=${cx('edge', `l${shownLayer}`)} x1=${x1} y1=${y1} x2=${x2} y2=${y2} />`; })}
      ${g.points.map((_, k) => { const [x, y] = P(k); return html`<circle class=${cx('node', members.has(k) ? 'in' : 'out', g.level[k] > 0 && 'upper', nbrs.has(k) && 'nbr', beam.has(k) && 'beam')} cx=${x} cy=${y} r=${g.level[k] > 0 && members.has(k) ? 4.5 : 3} />`; })}
      ${path.length > 0 && html`<polyline class="walk" points=${path.map((k) => P(k).join(',')).join(' ')} />`}
      ${cur && html`<circle class="cur" cx=${P(cur.cur)[0]} cy=${P(cur.cur)[1]} r="9" />`}
      ${done && html`<circle class="truth" cx=${P(trace.truth)[0]} cy=${P(trace.truth)[1]} r="11" />`}
      <g class="query" onPointerDown=${start('q')}><circle cx=${q[0] * W} cy=${(1 - q[1]) * W} r="13" class="q-halo" /><circle cx=${q[0] * W} cy=${(1 - q[1]) * W} r="6" class="q-dot" /></g>
    </svg>
    <div class="w-side">
      <div class="layer-stack">${[...Array(g.top + 1).keys()].reverse().map((l) => html`<div class=${cx('layer-chip', shownLayer === l && !done && 'on', done && l === 0 && 'on')}>layer ${l} <small>${g.layers[l].members.length} nodes</small></div>`)}</div>
      <label class="slider"><span>ef (beam width) <b>${ef}</b></span><input type="range" min="1" max="10" value=${ef} onInput=${(e) => { touch(); setEf(+e.target.value); setI(0); }} /></label>
      <div class="btn-row"><button class="btn primary sm" disabled=${done} onClick=${() => { touch(); setI(i + 1); }}>Step</button><button class="btn sm" disabled=${done} onClick=${() => { touch(); setI(total); }}>Run to end</button><button class="btn ghost sm" onClick=${() => { touch(); setI(0); }}>Reset</button></div>
      <${Readout} rows=${[['step', `${Math.min(i, total)} / ${total}`], ['distances computed', `${done ? trace.dc : dc} (brute force: ${g.points.length})`], ...(done ? [['result', trace.found ? 'true nearest neighbour ✓' : 'local minimum: missed it', trace.found ? 'good' : 'bad']] : [['now on', `layer ${shownLayer}`]])]} />
      <p class="w-hint">Drag the query (resets the walk). Bigger dots live on upper layers. Ring = current node, faint fill = its neighbours, orange = the beam.</p>
    </div>
  </div>`;
}

// ───────────────────────── RRF ─────────────────────────
const RRF_DOCS = {
  D1: 'E1234: PDF export fails with font error', D2: 'Error code reference (E1000–E1999)', D3: 'Fixing PDF export errors (E1234, E1240)',
  D4: 'Why exports fail: troubleshooting guide', D5: 'E1234 in the billing API', D6: 'Exporting reports to PDF', D7: 'Release notes 4.2 (mentions E1234)', D8: 'Printing and export settings',
};
const BM25 = ['D1', 'D3', 'D5', 'D2', 'D7'];
const VEC = ['D4', 'D3', 'D6', 'D1', 'D8'];
function Rrf({ params = {}, onState }) {
  const [k, setK] = useState(params.k ?? 60);
  const fused = A.rrf([BM25, VEC], k);
  const touch = useReport(onState, { k, top1: fused[0][0] }, [k]);
  const List = ({ title, ids, cls }) => html`<div class=${`rrf-col ${cls}`}><h5>${title}</h5><ol>${ids.map((id) => html`<li><b>${id}</b> ${RRF_DOCS[id]}</li>`)}</ol></div>`;
  return html`<div class="rrf">
    <div class="rrf-cols"><${List} title="BM25 (lexical)" ids=${BM25} cls="bm" /><${List} title="Vector (semantic)" ids=${VEC} cls="vec" />
      <div class="rrf-col fused"><h5>Fused (RRF, k = ${k})</h5><ol>${fused.slice(0, 6).map(([id, s], i) => html`<li class=${i === 0 ? 'top' : ''}><b>${id}</b> ${RRF_DOCS[id]}<span class="num">${s.toFixed(4)}</span></li>`)}</ol></div></div>
    <label class="slider wide"><span>k = <b>${k}</b></span><input type="range" min="1" max="100" value=${k} onInput=${(e) => { touch(); setK(+e.target.value); }} /></label>
    <p class="w-hint">score(d) = Σ 1 / (k + rank). D1 is #1 in BM25 and #4 in vector. D3 is #2 in both.</p>
  </div>`;
}

// ───────────────────────── memory calculator ─────────────────────────
const NS = [1e4, 1e5, 1e6, 1e7, 1e8, 1e9];
const DIMS = [256, 384, 768, 1024, 1536, 3072];
const BYTES = { float32: 4, float16: 2, int8: 1, binary: 1 / 8 };
const human = (n) => (n >= 1e9 ? `${n / 1e9}B` : n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K`);
function MemoryCalc({ params = {}, onState }) {
  const [ni, setNi] = useState(Math.max(0, NS.indexOf(params.n || 1e6)));
  const [dims, setDims] = useState(params.dims || 1536);
  const [dtype, setDtype] = useState(params.dtype || 'float32');
  const [links, setLinks] = useState(false);
  const n = NS[ni];
  const per = dims * BYTES[dtype] + (links ? 128 : 0);
  const gb = (n * per) / 1e9;
  const touch = useReport(onState, { n, dims, dtype, gb, hnsw: links ? 1 : 0 }, [ni, dims, dtype, links]);
  const cap = 64;
  return html`<div class="memcalc">
    <div class="mem-controls">
      <label class="slider"><span>vectors <b>${human(n)}</b></span><input type="range" min="0" max=${NS.length - 1} value=${ni} onInput=${(e) => { touch(); setNi(+e.target.value); }} /></label>
      <div class="field"><span>dimensions</span><div class="seg">${DIMS.map((d) => html`<button class=${cx('seg-btn', dims === d && 'on')} onClick=${() => { touch(); setDims(d); }}>${d}</button>`)}</div></div>
      <div class="field"><span>stored as</span><div class="seg">${Object.keys(BYTES).map((t) => html`<button class=${cx('seg-btn', dtype === t && 'on')} onClick=${() => { touch(); setDtype(t); }}>${t}</button>`)}</div></div>
      <label class="switch"><input type="checkbox" checked=${links} onChange=${(e) => { touch(); setLinks(e.target.checked); }} /><span>add HNSW links (≈ 128 B/vector at M = 16, approx.)</span></label>
    </div>
    <div class="mem-result">
      <div class="mem-big">${gb >= 1 ? `${fmt(gb, gb >= 100 ? 0 : 1)} GB` : `${fmt(gb * 1000, 0)} MB`}</div>
      <div class="mem-formula">${human(n)} × ${dims} × ${BYTES[dtype] >= 1 ? `${BYTES[dtype]} B` : '1 bit'}${links ? ' + links' : ''}</div>
      <div class="mem-bar"><div class=${cx('mem-fill', gb > cap && 'over')} style=${`width:${Math.min(100, (gb / cap) * 100)}%`}></div><span class="mem-cap">64 GB server</span></div>
      <p class=${cx('mem-verdict', gb > cap ? 'bad' : 'good')}>${gb > cap ? `Doesn't fit: ${fmt(gb / cap, 1)}× a 64 GB box. Shard or compress.` : 'Fits in one 64 GB server.'}</p>
    </div>
  </div>`;
}

// ───────────────────────── search pipeline ─────────────────────────
const PIPE = [
  { lane: 'off', title: 'Documents', body: '“Reset your password from the sign-in page…”, “Track your parcel…”, 10,000 help articles' },
  { lane: 'off', title: 'Chunk', body: 'Split by heading into ~300-token passages, with the title prepended' },
  { lane: 'off', title: 'Embed', body: 'chunk_0412 → [0.021, −0.113, 0.064, … 384 numbers]' },
  { lane: 'off', title: 'Index', body: 'Store (id, vector, metadata). Build an ANN index once the corpus is large' },
  { lane: 'on', title: 'Query', body: '“can’t log in to my account”' },
  { lane: 'on', title: 'Embed query', body: 'Same model, same prefix → [0.034, −0.087, 0.051, …]' },
  { lane: 'on', title: 'Score + top-k', body: '1. Reset your password (0.83) · 2. Account locked after failed logins (0.79) · 3. Two-factor setup (0.61)' },
];
function SearchPipeline({ onState }) {
  const [step, setStep] = useState(0);
  const touch = useReport(onState, { step }, [step]);
  return html`<div class="pipe">
    <div class="pipe-lanes">
      ${['off', 'on'].map((lane) => html`<div class="pipe-lane"><span class="lane-label">${lane === 'off' ? 'Offline · once' : 'Online · per query'}</span>
        <div class="pipe-row">${PIPE.map((p, i) => p.lane === lane && html`<button class=${cx('pipe-node', i === step && 'on', i < step && 'done')} onClick=${() => { touch(); setStep(i); }}><small>${i + 1}</small>${p.title}</button>`)}</div></div>`)}
    </div>
    <div class="pipe-detail"><b>${step + 1}. ${PIPE[step].title}</b><p>${PIPE[step].body}</p></div>
    <div class="btn-row"><button class="btn sm" disabled=${step === 0} onClick=${() => { touch(); setStep(step - 1); }}>Back</button><button class="btn primary sm" disabled=${step === PIPE.length - 1} onClick=${() => { touch(); setStep(step + 1); }}>Next step</button></div>
  </div>`;
}

export const WIDGETS = {
  'cosine-dial': { Component: CosineDial, vars: { cos: 'cosine similarity', dot: 'dot product', len_a: '‖a‖', len_b: '‖b‖', len_ratio: 'longer ÷ shorter length', angle_deg: 'angle in degrees', euclid: 'Euclidean distance', normalized: '1 if the normalize switch is on', dot_minus_cos: '|dot − cos|' }, params: 'a, b: [x, y] start vectors; showNormalize: bool' },
  'embedding-map': { Component: EmbeddingMap, vars: { metric: '"cosine" | "euclidean"', top1: 'top result label', agree: '1 if cosine and Euclidean top-1 agree', query_x: 'query x', query_y: 'query y' }, params: 'points: [[label, x, y, group]], query: [x, y]' },
  'onehot-dense': { Component: OnehotDense, vars: { stage: '0 one-hot · 1 features · 2 learned · 3 scale', picked_pair: 'sorted "w1|w2" of the clicked cell', picked_sim: 'cosine of the clicked pair' }, params: 'none' },
  contrastive: { Component: Contrastive, vars: { steps: 'training steps taken', cos_pos: 'cos(anchor, positive)', max_cos_neg: 'max cos(anchor, negative)', loss: 'InfoNCE loss', lr: 'learning rate' }, params: 'none' },
  chunker: { Component: Chunker, vars: { size: 'chunk size (words)', overlap: 'overlap (words)', n_chunks: 'number of chunks', answer_intact: '1 if the answer sentence sits inside one chunk' }, params: 'text, answer, question, size, overlap' },
  ivf: { Component: Ivf, vars: { nprobe: 'cells probed', ncells: 'nlist', recall: 'recall@10 vs exact', scanned_pct: '% of points scanned', missed_true_nn: '1 if the true nearest neighbour was missed' }, params: 'points, cells, nprobe' },
  hnsw: { Component: Hnsw, vars: { ef: 'beam width', done: '1 when the walk finished', found_true_nn: '1 if the result is the true nearest', distance_computations: 'distances computed so far', step: 'step index' }, params: 'points, M, ef' },
  rrf: { Component: Rrf, vars: { k: 'RRF constant', top1: 'top fused doc id' }, params: 'k' },
  'memory-calc': { Component: MemoryCalc, vars: { n: 'vector count', dims: 'dimensions', dtype: '"float32" | "float16" | "int8" | "binary"', gb: 'total GB', hnsw: '1 if link overhead is on' }, params: 'n, dims, dtype' },
  'search-pipeline': { Component: SearchPipeline, vars: { step: 'current step 0–6' }, params: 'none' },
};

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
