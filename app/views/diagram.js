// The diagram card: a typed lesson diagram (app/core/diagram.js) laid out by app/core/diagram-layout.js and drawn as
// themed inline SVG. Every colour is a CSS variable (app/css/diagrams.css), so a theme change needs no re-render.
// The card re-lays itself out at its own width (a flow turns vertical on a phone), offers Play steps for flow,
// sequence and memory diagrams, lights the matching element when a numbered step in the lesson text is hovered or
// focused (and the other way round), zooms to a full-screen Overlay, and carries a text version.
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo, cx, Icon, Md, iconPaths } from '../lib.js';
import { layoutDiagram, FONT, approxMeasure } from '../core/diagram-layout.js';
import { playSteps, stepTargets, stepOfKey, diagramText, KIND_WORD, PLAYABLE } from '../core/diagram.js';
import { Button, IconButton, Overlay } from './kit.js';

// ── text measuring with the real fonts ─────────────────────────────────────────────────────────────────────────────
let canvas = null;
let fontsReady = false;
const fontWaiters = new Set();
if (typeof document !== 'undefined' && document.fonts?.ready) document.fonts.ready.then(() => { fontsReady = true; fontWaiters.forEach((f) => f()); });
const families = {};
function family(mono) {
  const k = mono ? 'mono' : 'sans';
  if (!families[k]) families[k] = getComputedStyle(document.documentElement).getPropertyValue(mono ? '--mono' : '--sans').trim() || (mono ? 'monospace' : 'sans-serif');
  return families[k];
}
function measure(text, f = {}) {
  try {
    canvas ||= document.createElement('canvas').getContext('2d');
    canvas.font = `${f.weight || 400} ${f.size || 13}px ${family(f.mono)}`;
    return canvas.measureText(String(text ?? '')).width;
  } catch { return approxMeasure(text, f); }
}
function useFonts() {
  const [, bump] = useState(0);
  useEffect(() => { if (fontsReady) return undefined; const f = () => bump((n) => n + 1); fontWaiters.add(f); return () => fontWaiters.delete(f); }, []);
  return fontsReady;
}
function useWidth(ref, fallback = 680) {
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => { const x = Math.floor(el.clientWidth); if (x > 0) setW((old) => (Math.abs(old - x) > 1 ? x : old)); };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}
const quiet = () => (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) || document.body.classList.contains('plain-mode');

// ── SVG bits ───────────────────────────────────────────────────────────────────────────────────────────────────────
function Lines({ x, y, lines, lh, cls, anchor = 'middle' }) {
  return html`<text class=${cls} x=${x} y=${y} text-anchor=${anchor}>${lines.map((l, i) => html`<tspan x=${x} dy=${i ? lh : 0}>${l}</tspan>`)}</text>`;
}
const pts = (p) => p.map(([x, y]) => `${x},${y}`).join(' ');
function Badge({ x, y, n }) {
  return html`<g class="dg-badge" aria-hidden="true"><circle cx=${x} cy=${y} r="9" /><text x=${x} y=${y + 4} text-anchor="middle">${n}</text></g>`;
}
const itemProps = (key, ctx, i) => ({
  class: cx('dg-item', ctx.lit.has(key) && 'is-lit'),
  'data-key': key,
  'data-step': ctx.stepOf(key) ?? undefined,
  style: `--i:${Math.min(i, 12)}`,
  onMouseEnter: () => ctx.hover(key), onMouseLeave: () => ctx.hover(null),
});

function GraphSvg({ L, ctx }) {
  const arch = L.kind === 'architecture';
  return html`
    ${L.groups.map((g) => html`<g class="dg-group" key=${g.key}><rect x=${g.x} y=${g.y} width=${g.w} height=${g.h} rx="14" /></g>`)}
    ${L.edges.map((e, k) => html`<g ...${itemProps(e.key, ctx, L.nodes.length + k)} class=${cx('dg-item dg-edge', e.dashed && 'dashed', ctx.lit.has(e.key) && 'is-lit')} key=${e.key}>
      <path class="dg-wire" d=${e.d} />${e.head && html`<polygon class="dg-head" points=${pts(e.head)} />`}${e.tail && html`<polygon class="dg-head" points=${pts(e.tail)} />`}
      ${e.label && html`<g class="dg-elabel"><rect x=${e.label.x} y=${e.label.y} width=${e.label.w} height=${e.label.h} rx="6" />${Lines({ x: e.label.x + e.label.w / 2, y: e.label.y + 15, lines: e.label.lines, lh: 15, cls: 'dg-etext' })}</g>`}
      ${e.step && html`<${Badge} x=${e.label ? e.label.x : (e.head?.[0]?.[0] ?? 0)} y=${e.label ? e.label.y : (e.head?.[0]?.[1] ?? 0)} n=${e.step} />`}
    </g>`)}
    ${L.nodes.map((n, k) => {
      const stack = Math.min(2, Math.max(0, (n.count || 1) - 1));
      const tx = arch ? n.x + 54 : n.x + n.w / 2;
      const textH = n.lines.length * 18 + (n.sub ? 16 : 0);
      const ty = n.y + (n.h - textH) / 2 + 14;
      return html`<g ...${itemProps(n.key, ctx, k)} class=${cx('dg-item dg-node', arch && `t-${n.type}`, n.shape === 'pill' && 'pill', ctx.lit.has(n.key) && 'is-lit')} key=${n.key}>
        ${Array.from({ length: stack }, (_, s) => html`<rect class="dg-box dg-stack" x=${n.x + 4 * (stack - s)} y=${n.y - 4 * (stack - s)} width=${n.w} height=${n.h} rx=${n.shape === 'pill' ? n.h / 2 : 10} />`)}
        <rect class="dg-box" x=${n.x} y=${n.y} width=${n.w} height=${n.h} rx=${n.shape === 'pill' ? n.h / 2 : 10} />
        ${arch && html`<rect class="dg-tile" x=${n.x + 12} y=${n.y + (n.h - 30) / 2} width="30" height="30" rx="8" /><g class="dg-icon" transform=${`translate(${n.x + 17},${n.y + (n.h - 30) / 2 + 5}) scale(0.833)`} dangerouslySetInnerHTML=${{ __html: iconPaths(n.type) }} />`}
        ${Lines({ x: tx, y: ty, lines: n.lines, lh: 18, cls: 'dg-label', anchor: arch ? 'start' : 'middle' })}
        ${n.sub && html`<text class="dg-sub" x=${tx} y=${ty + n.lines.length * 18 - 1} text-anchor=${arch ? 'start' : 'middle'}>${n.sub}</text>`}
        ${n.count > 1 && html`<text class="dg-count" x=${n.x + n.w - 12} y=${n.y + n.h / 2 + 4} text-anchor="end">×${n.count}</text>`}
        ${n.step && html`<${Badge} x=${n.x} y=${n.y} n=${n.step} />`}
      </g>`;
    })}
    ${L.groups.map((g) => html`<text class="dg-glabel" key=${`${g.key}t`} x=${g.x + 12} y=${g.y + 16}>${g.label}</text>`)}`;
}

function SequenceSvg({ L, ctx }) {
  return html`
    ${L.frames.map((f) => html`<g class="dg-frame" key=${f.key}><rect x=${f.x} y=${f.y} width=${f.w} height=${f.h} rx="10" /></g>`)}
    ${L.lifelines.map((l) => html`<line class="dg-life" key=${l.key} x1=${l.x} y1=${l.y1} x2=${l.x} y2=${l.y2} />`)}
    ${L.frames.map((f) => html`<g class="dg-frame" key=${`${f.key}t`}><path class="dg-frame-tab" d=${`M${f.x},${f.y + 20}h${Math.min(f.w - 10, 16 + ((f.kind === 'group' ? 0 : f.kind.length + 1) + f.label.length) * 7.4)}l8,-8V${f.y}H${f.x + 10}a10,10 0 0 0 -10,10Z`} /><text x=${f.x + 10} y=${f.y + 14}>${f.kind !== 'group' && html`<tspan class="dg-frame-kind">${f.kind} </tspan>`}<tspan class=${f.kind === 'group' ? 'dg-frame-kind' : ''}>${f.label}</tspan></text></g>`)}
    ${L.participants.map((p, k) => {
      const th = p.lines.length * L.lh.label + (p.sub ? L.lh.sub : 0);
      const ty = p.box.y + (p.box.h - th) / 2 + L.lh.label - 4;
      return html`<g ...${itemProps(p.key, ctx, k)} class=${cx('dg-item dg-node dg-part', ctx.lit.has(p.key) && 'is-lit')} key=${p.key}>
      <rect class="dg-box" x=${p.box.x} y=${p.box.y} width=${p.box.w} height=${p.box.h} rx="10" />
      ${Lines({ x: p.x, y: ty, lines: p.lines, lh: L.lh.label, cls: 'dg-label' })}
      ${p.sub && html`<text class="dg-sub" x=${p.x} y=${ty + p.lines.length * L.lh.label - 1} text-anchor="middle">${p.sub}</text>`}
    </g>`; })}
    ${L.messages.map((m, k) => (m.kind === 'note'
      ? html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-note', ctx.lit.has(m.key) && 'is-lit')} key=${m.key}><rect x=${m.box.x} y=${m.box.y} width=${m.box.w} height=${m.box.h} rx="6" />${Lines({ x: m.textX, y: m.box.y + 6 + L.lh.edge - 3, lines: m.lines, lh: L.lh.edge, cls: 'dg-ntext' })}${m.step && html`<${Badge} x=${m.box.x + 15} y=${m.box.y + m.box.h / 2} n=${m.step} />`}</g>`
      : html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-msg', `k-${m.kind}`, ctx.lit.has(m.key) && 'is-lit')} key=${m.key}>
        <path class="dg-wire" d=${m.d} />
        ${m.kind === 'sync' ? html`<polygon class="dg-head" points=${pts(m.head)} />` : html`<polyline class="dg-head open" points=${pts([m.head[1], m.head[0], m.head[2]])} />`}
        ${Lines({ x: m.label.x, y: m.label.y + L.lh.edge - 3, lines: m.label.lines, lh: L.lh.edge, cls: 'dg-mtext', anchor: m.label.anchor })}
        ${m.step && html`<${Badge} x=${m.label.anchor === 'middle' ? m.label.x - m.label.w / 2 - 14 : m.label.x - 14} y=${m.label.y + 8} n=${m.step} />`}
      </g>`))}`;
}

function ChartSvg({ L, ctx, spec }) {
  const [tip, setTip] = useState(null);
  const p = L.plot;
  const all = L.series.flatMap((s) => (s.bars ? s.bars.map((b) => ({ x: b.x + b.w / 2, y: b.y, s, v: b.v, xv: spec.x?.categories?.[b.xi] ?? b.xi })) : s.points.map((q, i) => ({ x: q.x, y: q.y, s, v: s.data[i][1], xv: s.data[i][0] }))));
  const onMove = (e) => {
    const r = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    const sc = L.width / r.width;
    const x = (e.clientX - r.left) * sc;
    let best = null;
    for (const q of all) if (!best || Math.abs(q.x - x) < Math.abs(best.x - x)) best = q;
    const same = all.filter((q) => Math.abs(q.x - best.x) < 0.5);
    setTip(best ? { x: best.x, items: same } : null);
  };
  const u = (a) => (a?.unit ? ` ${a.unit}` : '');
  return html`
    ${L.yTicks.map((t) => html`<g class="dg-grid" key=${`y${t.y}`}><line x1=${p.x} x2=${p.x + p.w} y1=${t.y} y2=${t.y} /><text x=${p.x - 8} y=${t.y + 4} text-anchor="end">${t.label}</text></g>`)}
    ${L.xTicks.map((t) => html`<g class="dg-grid x" key=${`x${t.x}`}><line x1=${t.x} x2=${t.x} y1=${p.y + p.h} y2=${p.y + p.h + 4} /><text x=${t.x} y=${p.y + p.h + 18} text-anchor="middle">${t.label}</text></g>`)}
    <line class="dg-axis" x1=${p.x} x2=${p.x + p.w} y1=${L.baseline} y2=${L.baseline} />
    <text class="dg-atitle" x=${p.x - 4 < 0 ? 0 : 2} y="16">${L.yTitle}</text>
    <text class="dg-atitle" x=${p.x + p.w} y=${L.height - 6} text-anchor="end">${L.xTitle}</text>
    ${L.series.map((s, k) => html`<g ...${itemProps(s.key, ctx, k)} class=${cx('dg-item dg-series', `s-${k % 4}`, ctx.lit.has(s.key) && 'is-lit')} key=${s.key}>
      ${s.area && html`<path class="dg-area" d=${s.area} />`}
      ${s.d && html`<path class="dg-line" d=${s.d} />`}
      ${s.bars && s.bars.map((b) => html`<path class="dg-bar" d=${`M${b.x},${b.y + b.h}V${b.y + Math.min(4, b.h)}q0,-4 4,-4h${Math.max(0, b.w - 8)}q4,0 4,4V${b.y + b.h}Z`} />`)}
      ${s.last && html`<circle class="dg-dot" cx=${s.last.x} cy=${s.last.y} r="4" />`}
      ${s.end && html`<text class="dg-slabel" x=${s.end.x} y=${s.end.y + 4}>${s.label}</text>`}
    </g>`)}
    ${L.annotations.map((a, k) => html`<g ...${itemProps(a.key, ctx, L.series.length + k)} class=${cx('dg-item dg-ann', ctx.lit.has(a.key) && 'is-lit')} key=${a.key}>
      <circle class="dg-ann-dot" cx=${a.x} cy=${a.y} r="5" />
      ${Lines({ x: a.label.x, y: a.label.y + 12, lines: a.label.lines, lh: 15, cls: 'dg-atext', anchor: a.label.anchor })}
      ${a.step && html`<${Badge} x=${a.label.bx + 9} y=${a.label.y + 8} n=${a.step} />`}
    </g>`)}
    ${tip && html`<g class="dg-tip" aria-hidden="true"><line x1=${tip.x} x2=${tip.x} y1=${p.y} y2=${p.y + p.h} />
      ${(() => { const w = 150, h = 20 + tip.items.length * 17; const x = tip.x + 10 + w > p.x + p.w ? tip.x - 10 - w : tip.x + 10; return html`<rect x=${x} y=${p.y + 2} width=${w} height=${h} rx="8" /><text x=${x + 10} y=${p.y + 18} class="dg-tip-h">${tip.items[0].xv}${u(spec.x)}</text>${tip.items.map((q, i) => html`<text x=${x + 10} y=${p.y + 35 + i * 17}><tspan class=${`dg-tip-sw s-${q.s.k % 4}`}>●</tspan> ${q.v}${u(spec.y)}</text>`)}`; })()}</g>`}
    <rect class="dg-hit" x=${p.x} y=${p.y} width=${p.w} height=${p.h} onPointerMove=${onMove} onPointerLeave=${() => setTip(null)} />`;
}

function MemorySvg({ L, ctx, snap }) {
  const S = L.steps[snap] || L.steps[L.steps.length - 1];
  const lit = (k) => ctx.lit.has(k);
  const row = (r, x, w) => html`<g class=${cx('dg-row', lit(r.key) && 'is-lit')} key=${r.key}>
    <text class="dg-vname" x=${x + 12} y=${r.y + 4}>${r.name}</text>
    ${r.ref ? html`<circle class="dg-ref" cx=${r.dotX} cy=${r.y} r="4.5" />` : html`<text class="dg-vval" x=${x + w - 12} y=${r.y + 4} text-anchor="end">${r.value}</text>`}
  </g>`;
  return html`
    <text class="dg-colhead" x=${L.columns.frames.x} y="18">Frames</text>
    <text class="dg-colhead" x=${L.columns.objects.x} y="18">Objects</text>
    ${S.frames.map((f, k) => html`<g ...${itemProps(f.key, ctx, k)} class=${cx('dg-item dg-frame-box', lit(f.key) && 'is-lit')} key=${f.key}>
      <rect class="dg-box" x=${f.x} y=${f.y} width=${f.w} height=${f.h} rx="10" />
      <path class="dg-boxhead" d=${`M${f.x + 1},${f.y + 26}h${f.w - 2}`} />
      <text class="dg-fname" x=${f.x + 12} y=${f.y + 17}>${f.name}</text>
      ${f.rows.map((r) => row(r, f.x, f.w))}
    </g>`)}
    ${S.objects.map((o, k) => html`<g ...${itemProps(o.key, ctx, S.frames.length + k)} class=${cx('dg-item dg-obj', `o-${o.type}`, lit(o.key) && 'is-lit')} key=${o.key}>
      <rect class="dg-box" x=${o.x} y=${o.y} width=${o.w} height=${o.h} rx="10" />
      ${o.rows.length > 0 && html`<path class="dg-boxhead" d=${`M${o.x + 1},${o.y + 26}h${o.w - 2}`} />`}
      <text class="dg-otype" x=${o.x + 12} y=${o.y + 17}>${o.type}</text>
      <text class="dg-olabel" x=${o.x + o.w - 12} y=${o.y + 17} text-anchor="end">${o.label}</text>
      ${o.rows.map((r) => row(r, o.x, o.w))}
    </g>`)}
    ${S.arrows.map((a, k) => html`<g class=${cx('dg-item dg-arrow', lit(a.key) && 'is-lit')} style=${`--i:${Math.min(12, S.frames.length + S.objects.length + k)}`} key=${a.key}><path class="dg-wire" d=${a.d} /><polygon class="dg-head" points=${pts(a.head)} /></g>`)}`;
}

// ── the diagram itself (used inline and in the zoom overlay) ───────────────────────────────────────────────────────
function DiagramSvg({ block, width, play, hotKeys, onHover, zoom, svgRef }) {
  const fonts = useFonts();
  const L = useMemo(() => {
    try { return layoutDiagram(block, { width: Math.max(260, width), measure: fonts ? measure : approxMeasure }); } catch (e) { return { error: e.message }; }
  }, [block, Math.round(width / 4), fonts]);
  const frames = useMemo(() => playSteps(block), [block]);
  const targets = useMemo(() => stepTargets(block), [block]);
  if (L.error) return html`<p class="small warn-text">This diagram could not be drawn (${L.error}).</p>`;
  const frame = play >= 0 ? frames[play] : null;
  let lit = new Set(hotKeys || []);
  if (frame) lit = new Set([...frame.keys, ...(block.kind === 'memory' ? L.steps[frame.snapshot]?.changed || [] : [])]);
  const ctx = { lit, stepOf: (k) => stepOfKey(block, k), hover: onHover || (() => {}) };
  const snap = block.kind === 'memory' ? (frame ? frame.snapshot : L.steps.length - 1) : 0;
  const scale = zoom ? 1 : Math.min(1, width / L.width);
  const dim = lit.size > 0 && block.kind !== 'memory';
  return html`<svg ref=${svgRef} class=${cx('dg-svg', `dg-${block.kind}`, dim && 'dg-dim', L.compact && 'dg-compact')} viewBox=${`0 0 ${L.width} ${L.height}`} width=${Math.round(L.width * scale)} height=${Math.round(L.height * scale)} role="img" aria-label=${block.alt} data-scale=${scale.toFixed(2)} data-targets=${targets.size}>
    <title>${block.title}</title><desc>${block.alt}</desc>
    ${(block.kind === 'flow' || block.kind === 'architecture') && html`<${GraphSvg} L=${L} ctx=${ctx} />`}
    ${block.kind === 'sequence' && html`<${SequenceSvg} L=${L} ctx=${ctx} />`}
    ${block.kind === 'chart' && html`<${ChartSvg} L=${L} ctx=${ctx} spec=${block.spec} />`}
    ${block.kind === 'memory' && html`<${MemorySvg} L=${L} ctx=${ctx} snap=${snap} />`}
  </svg>`;
}

function CodePanel({ code, line }) {
  return html`<pre class="dg-code" aria-label="The program">${code.split('\n').map((l, i) => html`<span class=${cx('dg-cl', line === i + 1 && 'on')}><i>${i + 1}</i>${l || ' '}</span>`)}</pre>`;
}
function Output({ lines, fresh }) {
  return html`<div class="dg-out" aria-label="Printed output"><span class="dg-out-h">Printed</span>${lines.length ? lines.map((l, i) => html`<code class=${cx(i >= lines.length - fresh && 'new')}>${l}</code>`) : html`<span class="small muted">nothing yet</span>`}</div>`;
}

// Play controls: Previous · Step n of N · caption · Next · Done. Arrow keys work from anywhere in the card.
function PlayBar({ frames, at, setAt, onDone, testid }) {
  const f = frames[at];
  return html`<div class="dg-play" data-testid=${testid}>
    <${IconButton} icon="chevl" label="Previous step" disabled=${at <= 0} onClick=${() => setAt(at - 1)} data-testid="dg-prev" />
    <div class="dg-play-text" aria-live="polite"><span class="dg-play-n tnum">Step ${at + 1} of ${frames.length}</span><span class="dg-play-cap">${f?.run && html`<code>${f.run}</code> `}${f?.caption}</span></div>
    <${IconButton} icon="chev" label="Next step" disabled=${at >= frames.length - 1} onClick=${() => setAt(at + 1)} data-testid="dg-next" />
    <${Button} size="sm" variant="ghost" onClick=${onDone} data-testid="dg-done">Show all</${Button}>
  </div>`;
}

function useStepKeys(playable, at, setAt, total, stop) {
  return (e) => {
    if (!playable || e.target.closest('a, input, textarea, summary')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); setAt(at < 0 ? 0 : Math.min(total - 1, at + 1)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (at > 0) setAt(at - 1); }
    else if (e.key === 'Home' && at >= 0) { e.preventDefault(); setAt(0); }
    else if (e.key === 'End' && at >= 0) { e.preventDefault(); setAt(total - 1); }
    else if (e.key === 'Escape' && at >= 0) { e.preventDefault(); stop(); }
  };
}

function Body({ block, at, width, hotKeys, onHover, zoom, svgRef }) {
  const frames = useMemo(() => playSteps(block), [block]);
  const s = block.spec || {};
  if (block.kind === 'image') return html`<img class="dg-img" src=${s.src} alt=${block.alt} width=${s.width} height=${s.height} loading="lazy" />`;
  const svg = html`<${DiagramSvg} block=${block} width=${width} play=${at} hotKeys=${hotKeys} onHover=${onHover} zoom=${zoom} svgRef=${svgRef} />`;
  if (block.kind === 'chart' && (s.series || []).length > 1) return html`<div class="dg-legend" aria-hidden="true">${s.series.map((x, k) => html`<span><i class=${`dg-sw s-${k % 4}`}></i>${x.label}</span>`)}</div>${svg}`;
  if (block.kind !== 'memory') return svg;
  const steps = s.steps || [];
  const snap = at >= 0 ? frames[at].snapshot : steps.length - 1;
  const cur = steps[snap] || {};
  const prevOut = (steps[snap - 1]?.output || []).length;
  return html`<div class="dg-mem">${s.code && html`<${CodePanel} code=${s.code} line=${cur.line} />`}${svg}</div>${steps.some((x) => (x.output || []).length) && html`<${Output} lines=${cur.output || []} fresh=${at >= 0 ? Math.max(0, (cur.output || []).length - prevOut) : 0} />`}`;
}

// ── the card ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function DiagramCard({ block, testid = 'diagram' }) {
  const card = useRef();
  const stage = useRef();
  const svgRef = useRef();
  const width = useWidth(stage);
  const frames = useMemo(() => playSteps(block), [block]);
  const targets = useMemo(() => stepTargets(block), [block]);
  const playable = PLAYABLE.has(block.kind) && frames.length > 1;
  const [at, setAt] = useState(-1);
  const [hover, setHover] = useState(null);
  const [textStep, setTextStep] = useState(null);
  const [zoom, setZoom] = useState(false);
  const [entered, setEntered] = useState(false);
  // enter animation, once, when the card first comes into view (CSS keyframes; off under reduced motion / plain mode)
  useEffect(() => {
    if (quiet() || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setEntered(true); io.disconnect(); } });
    io.observe(card.current);
    return () => io.disconnect();
  }, []);
  // the numbered steps in the lesson text beside it ⇄ the diagram's tagged elements
  const playStep = at >= 0 ? frames[at]?.step ?? null : null;
  const hoverStep = hover ? stepOfKey(block, hover) : null;
  const litStep = textStep ?? hoverStep ?? playStep;
  useEffect(() => {
    if (!targets.size) return undefined;
    const scope = card.current?.closest('[data-diagram-scope]');
    if (!scope) return undefined;
    const list = [...scope.querySelectorAll('.md ol')].find((ol) => !card.current.contains(ol));
    if (!list) return undefined;
    const items = [...list.children].filter((x) => x.tagName === 'LI');
    items.forEach((li, i) => { if (targets.has(i + 1)) { li.dataset.step = String(i + 1); li.tabIndex = 0; li.classList.add('dg-tstep'); } });
    const on = (e) => { const li = e.target.closest?.('li[data-step]'); if (li && list.contains(li)) setTextStep(+li.dataset.step); };
    const off = (e) => { const li = e.target.closest?.('li[data-step]'); if (li && !li.contains(e.relatedTarget)) setTextStep(null); };
    list.addEventListener('mouseover', on); list.addEventListener('mouseout', off); list.addEventListener('focusin', on); list.addEventListener('focusout', off);
    return () => { list.removeEventListener('mouseover', on); list.removeEventListener('mouseout', off); list.removeEventListener('focusin', on); list.removeEventListener('focusout', off); };
  }, [targets]);
  useEffect(() => {
    const scope = card.current?.closest('[data-diagram-scope]');
    if (!scope) return;
    scope.querySelectorAll('li.dg-tstep').forEach((li) => li.classList.toggle('is-step-lit', +li.dataset.step === litStep));
  }, [litStep]);
  const hotKeys = textStep != null ? targets.get(textStep) || [] : hoverStep != null ? targets.get(hoverStep) || [] : hover ? [hover] : [];
  const stop = () => setAt(-1);
  const keys = useStepKeys(playable, at, setAt, frames.length, stop);
  const scaled = () => +(svgRef.current?.getAttribute('data-scale') || 1) < 0.92;
  const lines = useMemo(() => diagramText(block), [block]);
  return html`<figure ref=${card} class=${cx('dg-card', `dg-k-${block.kind}`, entered && 'dg-in', at >= 0 && 'is-playing')} id=${block.id} data-testid=${testid} data-kind=${block.kind} onKeyDown=${keys}>
    <header class="dg-head">
      <div class="dg-titles"><span class="dg-kicker">${KIND_WORD[block.kind]}</span><h4 class="dg-title">${block.title}</h4></div>
      <div class="dg-tools">
        ${playable && at < 0 && html`<${Button} size="sm" variant="ghost" icon="play" onClick=${() => setAt(0)} data-testid="dg-play">Play steps</${Button}>`}
        ${block.kind !== 'image' && html`<${IconButton} icon="expand" size=${16} label="Zoom in on the diagram" onClick=${() => setZoom(true)} data-testid="dg-zoom" />`}
      </div>
    </header>
    <div class="dg-stage" ref=${stage} tabindex=${playable ? 0 : undefined} role=${playable ? 'group' : undefined} aria-label=${playable ? `${block.title}. Use the left and right arrow keys to step through it.` : undefined}
      onClick=${(e) => { if (block.kind !== 'image' && !e.target.closest('button') && scaled()) setZoom(true); }}>
      <${Body} block=${block} at=${at} width=${width} hotKeys=${hotKeys} onHover=${setHover} svgRef=${svgRef} />
    </div>
    ${at >= 0 && html`<${PlayBar} frames=${frames} at=${at} setAt=${setAt} onDone=${stop} testid="dg-playbar" />`}
    ${(block.caption_md || block.kind === 'image') && html`<figcaption class="dg-cap">${block.caption_md && html`<${Md} src=${block.caption_md} inline />`}${block.kind === 'image' && html`<span class="dg-credit">${block.spec.credit} · ${block.spec.licence}</span>`}</figcaption>`}
    ${lines.length > 0 && html`<details class="dg-text"><summary>Text version</summary><ol>${lines.map((l) => html`<li>${l}</li>`)}</ol></details>`}
    <${ZoomView} open=${zoom} block=${block} at=${at} setAt=${setAt} onClose=${() => setZoom(false)} />
  </figure>`;
}

// The zoomed diagram: laid out for the room the overlay gives it, and never narrower than a desktop card, so on a
// phone it is the full-size drawing to pan around (the inline card is the one that reflows).
function ZoomBody({ block, at, keys }) {
  const box = useRef();
  const w = useWidth(box, 680);
  return html`<div class="dg-zoom-body" ref=${box} tabindex="0" onKeyDown=${keys} data-testid="dg-zoom-body"><${Body} block=${block} at=${at} width=${Math.max(680, w - 48)} zoom /></div>`;
}

function ZoomView({ open, block, at, setAt, onClose }) {
  const frames = useMemo(() => playSteps(block), [block]);
  const playable = PLAYABLE.has(block.kind) && frames.length > 1;
  const keys = useStepKeys(playable, at, setAt, frames.length, () => setAt(-1));
  return html`<${Overlay} open=${open} onClose=${onClose} variant="modal" label=${`${block.title} (zoomed)`} class="dg-zoom" rootClass="dg-zoom-root">
    <div class="dg-zoom-head"><div class="dg-titles"><span class="dg-kicker">${KIND_WORD[block.kind]}</span><h3 class="dg-title">${block.title}</h3></div>
      ${playable && at < 0 && html`<${Button} size="sm" variant="ghost" icon="play" onClick=${() => setAt(0)}>Play steps</${Button}>`}
      <${IconButton} icon="close" label="Close" onClick=${onClose} data-testid="dg-zoom-close" /></div>
    ${open && html`<${ZoomBody} block=${block} at=${at} keys=${keys} />`}
    ${at >= 0 && html`<${PlayBar} frames=${frames} at=${at} setAt=${setAt} onDone=${() => setAt(-1)} testid="dg-zoom-playbar" />`}
  </${Overlay}>`;
}

// A comparison table as a lesson visual. When every cell outside the first column is one of a few short words (You /
// Provider, Yes / No) it reads as a grid: each value gets a shape-and-tone chip, so the pattern shows at a glance.
export function CompareCard({ block }) {
  const body = (block.rows || []).flatMap((r) => r.slice(1));
  const vals = [...new Set(body.map((c) => String(c).trim()))];
  const grid = vals.length >= 2 && vals.length <= 3 && vals.every((v) => v.split(/\s+/).length <= 2 && v.length <= 14);
  const tone = (v) => vals.indexOf(String(v).trim());
  return html`<figure class=${cx('dg-card dg-k-compare', grid && 'is-grid')} data-testid="compare-visual">
    <header class="dg-head"><div class="dg-titles"><span class="dg-kicker">Compare</span><h4 class="dg-title">${block.title}</h4></div></header>
    <div class="dg-table"><table>
      <thead><tr>${block.columns.map((c) => html`<th scope="col"><${Md} src=${c} inline /></th>`)}</tr></thead>
      <tbody>${block.rows.map((r) => html`<tr>${r.map((c, i) => (i === 0 ? html`<th scope="row"><${Md} src=${c} inline /></th>` : grid ? html`<td><span class=${`dg-chip v-${tone(c)}`}>${c}</span></td>` : html`<td><${Md} src=${c} inline /></td>`))}</tr>`)}</tbody>
    </table></div>
    ${block.caption_md && html`<figcaption class="dg-cap"><${Md} src=${block.caption_md} inline /></figcaption>`}
  </figure>`;
}
