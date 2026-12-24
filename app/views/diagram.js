// The diagram card: a typed lesson diagram (app/core/diagram.js) laid out by app/core/diagram-layout.js and drawn as
// themed inline SVG. Every colour is a CSS variable (app/css/diagrams.css), so a theme change needs no re-render.
// The card re-lays itself out at its own width (a flow turns vertical on a phone), offers Play steps for flow,
// sequence and memory diagrams, lights the matching element when a numbered step in the lesson text is hovered or
// focused (and the other way round), zooms to a full-screen Overlay, and carries a text version.
import { pyLines } from '../core/codehtml.js';
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo, cx, Icon, Md, iconPaths } from '../lib.js';
import { layoutDiagram, FONT, approxMeasure } from '../core/diagram-layout.js';
import { playSteps, stepTargets, stepOfKey, diagramText, KIND_WORD, PLAYABLE, steppedFrom, pauseBefore, keepsState, veilCut, veiledKeys } from '../core/diagram.js';
import { parseTraceback, sourceOf, sourceLines, baseName, readTarget, targetKey, labelKey } from '../core/traceback.js';
import { Button, IconButton, Overlay } from './kit.js';
import { Turn, GuessCard, Mark, attempted, turnSig, cleanTurn, cleanGuess, freshTurn } from './turns.js';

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
export function measure(text, f = {}) {
  try {
    canvas ||= document.createElement('canvas').getContext('2d');
    canvas.font = `${f.weight || 400} ${f.size || 13}px ${family(f.mono)}`;
    return canvas.measureText(String(text ?? '')).width;
  } catch { return approxMeasure(text, f); }
}
export function useFonts() {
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
  'data-veil': ctx.veil.has(key) ? '' : undefined,
  'data-past': ctx.past.has(key) ? '' : undefined,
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

// A fault point on a sequence: a crash (a cross on the lifeline), a slow step (a clock) or a cut link (a break across
// the line between two lifelines). The one in place is drawn in full; the others are faint rings the learner can press.
function FaultMark({ f, on, onPick }) {
  const r = on ? 10 : 7;
  const glyph = f.kind === 'crash' ? html`<path class="dg-fz-glyph" d=${`M${f.x - 4.5},${f.y - 4.5}l9,9m0,-9l-9,9`} />`
    : f.kind === 'slow' ? html`<path class="dg-fz-glyph" d=${`M${f.x},${f.y - 5}v5l3.5,2.5`} />`
    : html`<path class="dg-fz-glyph" d=${`M${f.x - 6},${f.y + 5}l4,-10m4,10l4,-10`} />`;
  return html`<g class=${cx('dg-fz', `k-${f.kind}`, on && 'is-on')} data-key=${f.key} data-fault=${f.id} aria-hidden="true" onClick=${onPick ? () => onPick(f.id) : undefined}>
    ${f.kind === 'cut' && on && html`<line class="dg-fz-link" x1=${f.x1} x2=${f.x2} y1=${f.y} y2=${f.y} />`}
    <circle class="dg-fz-dot" cx=${f.x} cy=${f.y} r=${r} />${on ? glyph : null}
    <circle class="dg-fz-hit" cx=${f.x} cy=${f.y} r="14" />
  </g>`;
}

function SequenceSvg({ L, ctx }) {
  const skipped = (m) => ctx.skip?.has(m.i + 1);
  return html`
    ${L.frames.map((f) => html`<g class="dg-frame" key=${f.key} data-veil=${ctx.veil.has(f.key) ? '' : undefined}><rect x=${f.x} y=${f.y} width=${f.w} height=${f.h} rx="10" /></g>`)}
    ${L.lifelines.map((l) => html`<line class="dg-life" key=${l.key} x1=${l.x} y1=${l.y1} x2=${l.x} y2=${l.y2} />`)}
    ${L.frames.map((f) => html`<g class="dg-frame" key=${`${f.key}t`} data-veil=${ctx.veil.has(f.key) ? '' : undefined}><path class="dg-frame-tab" d=${`M${f.x},${f.y + 20}h${Math.min(f.w - 10, 16 + ((f.kind === 'group' ? 0 : f.kind.length + 1) + f.label.length) * 7.4)}l8,-8V${f.y}H${f.x + 10}a10,10 0 0 0 -10,10Z`} /><text x=${f.x + 10} y=${f.y + 14}>${f.kind !== 'group' && html`<tspan class="dg-frame-kind">${f.kind} </tspan>`}<tspan class=${f.kind === 'group' ? 'dg-frame-kind' : ''}>${f.label}</tspan></text></g>`)}
    ${L.participants.map((p, k) => {
      const th = p.lines.length * L.lh.label + (p.sub ? L.lh.sub : 0);
      const ty = p.box.y + (p.box.h - th) / 2 + L.lh.label - 4;
      return html`<g ...${itemProps(p.key, ctx, k)} class=${cx('dg-item dg-node dg-part', ctx.lit.has(p.key) && 'is-lit')} key=${p.key}>
      <rect class="dg-box" x=${p.box.x} y=${p.box.y} width=${p.box.w} height=${p.box.h} rx="10" />
      ${Lines({ x: p.x, y: ty, lines: p.lines, lh: L.lh.label, cls: 'dg-label' })}
      ${p.sub && html`<text class="dg-sub" x=${p.x} y=${ty + p.lines.length * L.lh.label - 1} text-anchor="middle">${p.sub}</text>`}
    </g>`; })}
    ${L.messages.map((m, k) => (m.kind === 'note'
      ? html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-note', ctx.lit.has(m.key) && 'is-lit', skipped(m) && 'is-skipped')} key=${m.key}><rect x=${m.box.x} y=${m.box.y} width=${m.box.w} height=${m.box.h} rx="6" />${Lines({ x: m.textX, y: m.box.y + 6 + L.lh.edge - 3, lines: m.lines, lh: L.lh.edge, cls: 'dg-ntext' })}${m.step && html`<${Badge} x=${m.box.x + 15} y=${m.box.y + m.box.h / 2} n=${m.step} />`}</g>`
      : html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-msg', `k-${m.kind}`, ctx.lit.has(m.key) && 'is-lit', skipped(m) && 'is-skipped')} key=${m.key}>
        <path class="dg-wire" d=${m.d} />
        ${m.kind === 'sync' ? html`<polygon class="dg-head" points=${pts(m.head)} />` : html`<polyline class="dg-head open" points=${pts([m.head[1], m.head[0], m.head[2]])} />`}
        ${Lines({ x: m.label.x, y: m.label.y + L.lh.edge - 3, lines: m.label.lines, lh: L.lh.edge, cls: 'dg-mtext', anchor: m.label.anchor })}
        ${m.step && html`<${Badge} x=${m.label.anchor === 'middle' ? m.label.x - m.label.w / 2 - 14 : m.label.x - 14} y=${m.label.y + 8} n=${m.step} />`}
      </g>`))}
    ${(L.faults || []).map((f) => html`<${FaultMark} key=${f.key} f=${f} on=${ctx.fault === f.id} onPick=${ctx.onFault} />`)}`;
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
    <text class="dg-colhead" x=${L.columns.frames.x} y="18">${L.labels.names}</text>
    <text class="dg-colhead" x=${L.columns.objects.x} y="18">${L.labels.values}</text>
    ${S.frames.map((f, k) => html`<g ...${itemProps(f.key, ctx, k)} class=${cx('dg-item dg-frame-box', lit(f.key) && 'is-lit')} key=${f.key}>
      <rect class="dg-box" x=${f.x} y=${f.y} width=${f.w} height=${f.h} rx="10" />
      <path class="dg-boxhead" d=${`M${f.x + 1},${f.y + 26}h${f.w - 2}`} />
      <text class="dg-fname" x=${f.x + 12} y=${f.y + 17}>${f.name}</text>
      ${f.rows.map((r) => row(r, f.x, f.w))}
    </g>`)}
    ${(S.ghosts || []).map((g) => html`<g class="dg-item dg-frame-box dg-ghost" key=${g.key} data-key=${g.key}>
      <rect class="dg-box" x=${g.x} y=${g.y} width=${g.w} height=${g.h} rx="10" />
      <text class="dg-fname" x=${g.x + 12} y=${g.y + 17}>${g.name}</text>
      <text class="dg-ghost-note" x=${g.x + 12} y=${g.y + 38}>call finished</text>
    </g>`)}
    ${S.objects.map((o, k) => html`<g ...${itemProps(o.key, ctx, S.frames.length + k)} class=${cx('dg-item dg-obj', `o-${o.type}`, lit(o.key) && 'is-lit')} key=${o.key}>
      <rect class="dg-box" x=${o.x} y=${o.y} width=${o.w} height=${o.h} rx="10" />
      ${o.rows.length > 0 && html`<path class="dg-boxhead" d=${`M${o.x + 1},${o.y + 26}h${o.w - 2}`} />`}
      ${!o.hideType && html`<text class="dg-otype" x=${o.x + 2} y=${o.y - 6}>${o.type}</text>`}
      <text class="dg-olabel" x=${o.x + 12} y=${o.y + 17}>${o.label}</text>
      ${o.rows.map((r) => row(r, o.x, o.w))}
    </g>`)}
    ${S.arrows.map((a, k) => html`<g class=${cx('dg-item dg-arrow', lit(a.key) && 'is-lit')} style=${`--i:${Math.min(12, S.frames.length + S.objects.length + k)}`} key=${a.key}><path class="dg-wire" d=${a.d} /><polygon class="dg-head" points=${pts(a.head)} /></g>`)}`;
}

// ── the diagram itself (used inline and in the zoom overlay) ───────────────────────────────────────────────────────
// What a screen reader is told of a picture that is holding its later steps back (its own description tells the whole story).
const veiledAlt = (block) => `${block.title}. A picture in steps: what comes after the question is hidden until you answer it.`;

// room { w, h }: the drawing fills it (up to BIG times its size; what is too tall for it scrolls), as on the lesson desk.
const BIG = 1.42;
function DiagramSvg({ block, width, room, play, hotKeys, onHover, zoom, svgRef, fault = null, onFault = null, cut = null }) {
  const fonts = useFonts();
  const L = useMemo(() => {
    try { return layoutDiagram(block, { width: Math.max(260, room ? Math.min(680, width) : width), measure: fonts ? measure : approxMeasure }); } catch (e) { return { error: e.message }; }
  }, [block, Math.round(width / 4), fonts]);
  const frames = useMemo(() => playSteps(block), [block]);
  const targets = useMemo(() => stepTargets(block), [block]);
  if (L.error) return html`<p class="small warn-text">This diagram could not be drawn (${L.error}).</p>`;
  const frame = play >= 0 ? frames[play] : null;
  let lit = new Set(hotKeys || []);
  if (frame) lit = new Set([...frame.keys, ...(block.kind === 'memory' ? L.steps[frame.snapshot]?.changed || [] : [])]);
  const fp = fault ? (block.spec?.faults?.points || []).find((p) => p.id === fault) : null;
  const veil = veiledKeys(block, cut);
  const alt = cut == null ? block.alt : veiledAlt(block);
  // what was shown in earlier steps stays readable, only quieter than the newest
  const past = new Set(frame ? frames.slice(0, play).flatMap((f) => f.keys) : []);
  const ctx = { lit, past, veil, stepOf: (k) => stepOfKey(block, k), hover: onHover || (() => {}), fault, onFault, skip: new Set(fp?.skip || []) };
  const snap = block.kind === 'memory' ? (frame ? frame.snapshot : L.steps.length - 1) : 0;
  const scale = room ? Math.min(BIG, width / L.width, Math.max(1, room.h / L.height)) : zoom ? 1 : Math.min(1, width / L.width);
  const dim = lit.size > 0 && block.kind !== 'memory';
  const svg = html`<svg ref=${svgRef} class=${cx('dg-svg', `dg-${block.kind}`, dim && 'dg-dim', L.compact && 'dg-compact', fault && 'has-fault')} viewBox=${`0 0 ${L.width} ${L.height}`} width=${Math.round(L.width * scale)} height=${Math.round(L.height * scale)} role="img" aria-label=${alt} data-scale=${scale.toFixed(2)} data-targets=${targets.size}>
    <title>${block.title}</title><desc>${alt}</desc>
    ${(block.kind === 'flow' || block.kind === 'architecture') && html`<${GraphSvg} L=${L} ctx=${ctx} />`}
    ${block.kind === 'sequence' && html`<${SequenceSvg} L=${L} ctx=${ctx} />`}
    ${block.kind === 'chart' && html`<${ChartSvg} L=${L} ctx=${ctx} spec=${block.spec} />`}
    ${block.kind === 'memory' && html`<${MemorySvg} L=${L} ctx=${ctx} snap=${snap} />`}
  </svg>`;
  if (block.kind !== 'sequence') return svg;
  return html`<div class="dg-seq"><${SequenceHeads} L=${L} ctx=${ctx} scale=${scale} dim=${dim} />${svg}</div>`;
}

// The names of a sequence once more, laid over its own: they stay at the top of the window while the messages below
// them are read. A picture only: the names a reader or a pointer meets are the ones in the drawing.
function SequenceHeads({ L, ctx, scale, dim }) {
  const h = Math.ceil(Math.max(...L.participants.map((p) => p.box.y + p.box.h)) + 4);
  return html`<svg class=${cx('dg-heads', dim && 'dg-dim', L.compact && 'dg-compact')} viewBox=${`0 0 ${L.width} ${h}`} width=${Math.round(L.width * scale)} height=${Math.round(h * scale)} style=${`margin-bottom:-${Math.round(h * scale)}px`} aria-hidden="true">
    ${L.participants.map((p) => {
      const th = p.lines.length * L.lh.label + (p.sub ? L.lh.sub : 0);
      const ty = p.box.y + (p.box.h - th) / 2 + L.lh.label - 4;
      return html`<g class=${cx('dg-hpart', ctx.lit.has(p.key) && 'is-lit')} key=${p.key}>
        <rect class="dg-box" x=${p.box.x} y=${p.box.y} width=${p.box.w} height=${p.box.h} rx="10" />
        ${Lines({ x: p.x, y: ty, lines: p.lines, lh: L.lh.label, cls: 'dg-label' })}
        ${p.sub && html`<text class="dg-sub" x=${p.x} y=${ty + p.lines.length * L.lh.label - 1} text-anchor="middle">${p.sub}</text>`}
      </g>`; })}
  </svg>`;
}

// The step bar floats at the foot of the window only over a picture too tall to see with it, and only once the top of
// the picture has risen clear: otherwise it would lie over the first names and lines as the picture comes into view.
// A picture that fits keeps its bar under it, where it covers nothing.
const PIN = { top: 112, clear: 160, chrome: 210 };
function useBarPin(stage) {
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const look = () => { const r = el.getBoundingClientRect(); setPinned(r.height > innerHeight - PIN.chrome && r.top + PIN.top < innerHeight - PIN.clear); };
    look();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    ro?.observe(el);
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => { ro?.disconnect(); removeEventListener('scroll', look); removeEventListener('resize', look); };
  }, []);
  return pinned;
}

function CodePanel({ code, line }) {
  return html`<pre class="dg-code cm-s-adhy" aria-label="The program">${pyLines(code).map((l, i) => html`<span class=${cx('dg-cl', line === i + 1 && 'on')}><i>${i + 1}</i><span dangerouslySetInnerHTML=${{ __html: l || ' ' }}></span></span>`)}</pre>`;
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

// also drawn on the lesson desk (app/views/desk/picture.js), which puts its own frame and keys round it
export function Body({ block, at, width, room, hotKeys, onHover, zoom, svgRef, fault, onFault, tb, cut = null }) {
  const frames = useMemo(() => playSteps(block), [block]);
  const s = block.spec || {};
  // Eager: a lesson shows one screen at a time and a picture is small, so it is there when its screen is (and in a
  // full-page render or print of "show all", where a lazy picture off screen would stay blank).
  if (block.kind === 'image') return html`<img class="dg-img" src=${s.src} alt=${block.alt} width=${s.width} height=${s.height} decoding="async" />`;
  if (block.kind === 'traceback') return html`<${TracebackView} spec=${s} width=${width} ...${tb || {}} />`;
  const svg = html`<${DiagramSvg} block=${block} width=${width} room=${room} play=${at} hotKeys=${hotKeys} onHover=${onHover} zoom=${zoom} svgRef=${svgRef} fault=${fault} onFault=${onFault} cut=${cut} />`;
  if (block.kind === 'chart' && (s.series || []).length > 1) return html`<div class="dg-legend" aria-hidden="true">${s.series.map((x, k) => html`<span><i class=${`dg-sw s-${k % 4}`}></i>${x.label}</span>`)}</div>${svg}`;
  if (block.kind !== 'memory') return svg;
  const steps = s.steps || [];
  const snap = at >= 0 ? frames[at].snapshot : steps.length - 1;
  const cur = steps[snap] || {};
  const prevOut = (steps[snap - 1]?.output || []).length;
  return html`<div class="dg-mem">${s.code && html`<${CodePanel} code=${s.code} line=${cur.line} />`}${svg}</div>${steps.some((x) => (x.output || []).length) && html`<${Output} lines=${cur.output || []} fresh=${at >= 0 ? Math.max(0, (cur.output || []).length - prevOut) : 0} />`}`;
}

// ── a traceback beside its numbered source ─────────────────────────────────────────────────────────────────────────
// Every line exactly as Python printed it (the markers stay under the code they mark), grouped into its parts: the
// header, one entry per call, the error line. Pointing at an entry (hover or focus) lights the line it names in the
// source; a gutter label (A, B, …) sits outside the text. With a tap question, the parts (or the source lines) are
// the answer: tapping one picks its option in the question below, which is also the keyboard way to answer.
const TB_KIND = { header: 'The header', error: 'The error line' };
function TracebackView({ spec, width, picked = null, verdict = null, tappable = null, onTap = null }) {
  const T = useMemo(() => parseTraceback(spec.text), [spec.text]);
  const [point, setPoint] = useState(null);
  const sources = spec.sources || [];
  const last = T.entries.at(-1);
  // the entry in view: the one pointed at, else the one picked, else where Python stopped
  const pickedEntry = picked?.startsWith('tb:e') ? T.entries[+picked.slice(4) - 1] : null;
  const shown = point?.startsWith('tb:e') ? T.entries[+point.slice(4) - 1] : pickedEntry || last;
  // the file in view: the one pointed at (an entry's file or a line's), else the tab chosen, else the file of the line
  // picked or of the lines a question asks about, else the file where Python stopped
  const fileOf = (k) => k.slice(4, k.lastIndexOf(':'));
  const lineTargets = tappable ? [...tappable].filter((k) => k.startsWith('src:')) : [];
  const fileOfEntry = (e) => (e && sourceOf(spec, e.file) ? baseName(sourceOf(spec, e.file).file) : null);
  const pointFile = point?.startsWith('src:') ? fileOf(point) : point?.startsWith('tb:e') ? fileOfEntry(shown) : null;
  const homeFile = picked?.startsWith('src:') ? fileOf(picked) : lineTargets.length ? fileOf(lineTargets[0]) : fileOfEntry(shown) || baseName(sources[0]?.file);
  const [tab, setTab] = useState(null);
  const cur = sources.find((x) => baseName(x.file) === (pointFile || tab || homeFile)) || sources[0];
  const lineKey = (src, n) => `src:${baseName(src.file)}:${n}`;
  const entryOfLine = (src, n) => T.entries.find((e) => sourceOf(spec, e.file) === src && e.line === n);
  const litLine = point?.startsWith('src:') ? point : shown && sourceOf(spec, shown.file) ? lineKey(sourceOf(spec, shown.file), shown.line) : null;
  const litEntry = point?.startsWith('src:') ? (() => { const e = entryOfLine(sources.find((x) => baseName(x.file) === fileOf(point)), +point.slice(point.lastIndexOf(':') + 1)); return e ? `tb:e${e.n}` : null; })() : point || (shown ? `tb:e${shown.n}` : null);
  const labels = Object.fromEntries((spec.labels || []).map((l) => [labelKey(l), l.text]));
  const tapParts = !!tappable && [...tappable].some((k) => k.startsWith('tb:'));
  const tapLines = !!tappable && [...tappable].some((k) => k.startsWith('src:'));
  const hasRefs = !!cur && sourceLines(cur).some((_, i) => entryOfLine(cur, (Number.isInteger(cur.first) ? cur.first : 1) + i));
  const part = (key, from, to, aria) => {
    const lit = key === litEntry;
    const isPicked = key === picked;
    const can = tapParts && tappable.has(key) && !!onTap;
    const body = T.lines.slice(from, to + 1).map((l, i) => html`<span class=${cx('tb-l', from + i === T.error?.at && 'tb-err', /^ +[\^~]+ *$/.test(l) && 'tb-marks')}>${l || ' '}</span>`);
    const common = { class: cx('tb-part', lit && 'is-lit', isPicked && 'is-picked', isPicked && verdict && `v-${verdict}`, can && 'can-tap'), 'data-key': key, 'aria-label': aria,
      onMouseEnter: () => setPoint(key), onMouseLeave: () => setPoint(null), onFocus: () => setPoint(key), onBlur: () => setPoint(null) };
    return html`<div class="tb-row" key=${key}>
      <span class="tb-gutter" aria-hidden="true">${labels[key] && html`<b class="tb-label">${labels[key]}</b>`}</span>
      ${can ? html`<button type="button" ...${common} aria-pressed=${isPicked} onClick=${() => onTap(key)}>${body}</button>` : html`<div ...${common} tabindex="0">${body}</div>`}
    </div>`;
  };
  const wide = width >= 820;
  return html`<div class=${cx('tb', wide && 'tb-wide', tappable && 'is-asking')} data-testid="traceback">
    <div class="tb-trace" role="group" aria-label="The traceback">
      <div class="tb-pre">
        ${T.header != null && part('tb:header', T.header, T.header, TB_KIND.header)}
        ${T.entries.map((e) => part(`tb:e${e.n}`, e.from, e.to, `Entry ${e.n}: ${baseName(e.file)} line ${e.line}${e.func ? `, in ${e.func}` : ''}`))}
        ${T.error && part('tb:error', T.error.at, T.error.at, `${TB_KIND.error}: ${T.lines[T.error.at]}`)}
      </div>
    </div>
    ${sources.length > 0 && html`<div class="tb-src" aria-label="The program, with line numbers">
      ${sources.length > 1 ? html`<div class="tb-tabs" role="tablist">${sources.map((x) => html`<button type="button" role="tab" aria-selected=${x === cur} class=${cx('tb-tab', x === cur && 'on')} onClick=${() => setTab(baseName(x.file))}>${baseName(x.file)}</button>`)}</div>`
        : html`<p class="tb-file">${baseName(cur.file)}</p>`}
      <div class="tb-code">${sourceLines(cur).map((l, i) => {
        const n = (Number.isInteger(cur.first) ? cur.first : 1) + i;
        const key = lineKey(cur, n);
        const named = entryOfLine(cur, n);
        const can = tapLines && tappable.has(key) && !!onTap;
        const cls = cx('tb-line', named && 'is-named', key === litLine && 'is-lit', key === picked && 'is-picked', key === picked && verdict && `v-${verdict}`, can && 'can-tap');
        // the entry tag lives in the gutter, left of the line number (a column on every line of a source that has one), so it
        // never sits over the code, however long the line is (app batch 5, item 8)
        const inner = html`<span class="tb-gut">${hasRefs && html`<span class="tb-ref" aria-hidden="true">${named ? `entry ${named.n}` : ''}</span>`}<i class="tb-n">${n}</i></span><span class="tb-t">${l || ' '}</span>`;
        return can ? html`<button type="button" class=${cls} data-key=${key} aria-pressed=${key === picked} aria-label=${`Line ${n}: ${l.trim()}`} onClick=${() => onTap(key)} onMouseEnter=${() => setPoint(key)} onMouseLeave=${() => setPoint(null)}>${inner}</button>`
          : html`<div class=${cls} data-key=${key} onMouseEnter=${named ? () => setPoint(key) : undefined} onMouseLeave=${named ? () => setPoint(null) : undefined}>${inner}</div>`;
      })}</div>
    </div>`}
  </div>`;
}

// The tap question under a traceback: a pick turn whose options are the parts (or lines) to tap.
function TapAsk({ ask, rec, onChange }) {
  const kinds = new Set(Object.values(ask.targets || {}).map((t) => readTarget(t)?.kind));
  return html`<div class="tb-ask" data-testid="tb-ask">
    <p class="tb-ask-h small muted"><${Icon} name="eye" size=${13} /> Tap ${kinds.has('line') ? 'the line in the program' : 'the part of the traceback'}, or choose it in the list.</p>
    <${Turn} block=${ask.turn} rec=${rec} onChange=${onChange} testid="tb-turn" />
  </div>`;
}

// Fault toggles under a sequence: one chip per place the fault can go (and "No fault" when the author gives the
// outcome without one). With predict, the outcome stays hidden until the learner says what will happen there.
const FAULT_ICON = { crash: 'x', slow: 'clock', cut: 'unlink' };
function FaultPanel({ faults, pics, onPlace, onPick }) {
  const points = faults.points || [];
  const choices = [...(faults.ok != null ? [{ id: null, label: 'No fault', kind: 'none' }] : []), ...points];
  const p = points.find((x) => x.id === pics.fault) || null;
  const outcome = p ? p.outcome : pics.fault == null ? faults.ok ?? null : null;
  const guessed = p ? pics.picks[p.id] : null;
  const hidden = !!p && faults.predict && !guessed;
  const keys = (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const i = choices.findIndex((c) => c.id === (pics.fault ?? null));
    const j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
    onPlace(choices[j].id);
    requestAnimationFrame(() => e.currentTarget?.querySelectorAll('[role="radio"]')[j]?.focus());
  };
  return html`<div class="dg-faults" data-testid="dg-faults" data-fault=${pics.fault ?? ''}>
    ${faults.prompt_md ? html`<${Md} src=${faults.prompt_md} class="dg-faults-h" />` : html`<p class="dg-faults-h">Put the fault somewhere, then see what happens.</p>`}
    <div class="dg-fchips" role="radiogroup" aria-label="Where the fault is" onKeyDown=${keys}>
      ${choices.map((c) => { const on = (pics.fault ?? null) === c.id; return html`<button type="button" role="radio" aria-checked=${on} tabindex=${on || (pics.fault == null && c === choices[0] && !choices.some((x) => x.id === null)) ? 0 : -1} class=${cx('dg-fchip', `k-${c.kind}`, on && 'on')} data-testid="dg-fchip" data-id=${c.id ?? ''} onClick=${() => onPlace(c.id)}>
        ${c.kind !== 'none' && html`<${Icon} name=${FAULT_ICON[c.kind]} size=${13} />`}<span>${c.label}</span></button>`; })}
    </div>
    <div class="dg-fout" aria-live="polite" data-testid="dg-fout" data-state=${!outcome ? 'none' : hidden ? 'ask' : 'shown'}>
      ${!outcome ? html`<p class="small muted">Pick a place for the fault.</p>`
        : hidden ? html`<p class="dg-fout-q">What happens now?</p><div class="dg-fouts">${faults.outcomes.map((o) => html`<button type="button" class="dg-fo can-pick" data-testid="dg-fpredict" onClick=${() => onPick(p.id, o)}>${o}</button>`)}</div>`
        : html`<div class="dg-fouts" role="list" aria-label="Outcomes">${faults.outcomes.map((o) => html`<span role="listitem" class=${cx('dg-fo', o === outcome && 'on')} aria-current=${o === outcome ? 'true' : undefined}>${o === outcome && html`<${Icon} name="check" size=${12} />`}${o}</span>`)}</div>
          ${guessed && html`<p class="dg-fout-mark"><${Mark} ok=${guessed === outcome} yes="As you said" no=${`You said ${guessed}`} /></p>`}
          ${p ? html`<${Md} src=${p.md} class="dg-fout-md" />` : html`<p class="dg-fout-md small muted">Nothing goes wrong: every message arrives.</p>`}`}
    </div>
  </div>`;
}

// ── the card ───────────────────────────────────────────────────────────────────────────────────────────────────────
// A stepped picture's saved state (block.start, block.pauses): { at (the frame shown, 0-based), ask (the step whose
// pause question is open, or null), pauses: { [before]: a turn or guess record with its content signature, or
// { seen: true } for a note once shown } }, made to fit the picture as it is now. A record comes back only onto the
// same question (turnSig), as a lesson turn does.
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// A sequence with fault toggles adds { fault (the place in use, or null), picks: { [place]: the outcome predicted } };
// a traceback with a tap question adds { tap: its turn record }.
export function cleanPics(block, raw) {
  if (!keepsState(block)) return null;
  const d = isObj(raw) ? raw : {};
  const out = {};
  const start = steppedFrom(block);
  if (start) {
    const n = playSteps(block).length;
    const at = Number.isInteger(d.at) ? Math.max(0, Math.min(n - 1, d.at)) : Math.min(n - 1, start - 1);
    const pauses = {};
    for (const p of block.pauses || []) {
      const rec = isObj(d.pauses) ? d.pauses[p.before] : null;
      if (!p?.turn && p?.note_md) { if (isObj(rec) && rec.seen === true) pauses[p.before] = { seen: true }; continue; }
      if (!p?.turn || !isObj(rec) || rec.sig !== turnSig(p.turn)) continue;
      const c = p.guess ? cleanGuess(p.turn, rec) : cleanTurn(p.turn, rec);
      if (c) pauses[p.before] = { ...c, sig: rec.sig };
    }
    const ask = Number.isInteger(d.ask) && d.ask === at + 2 && pauseBefore(block, at + 1) ? d.ask : null;
    Object.assign(out, { at, ask, pauses });
  }
  const f = block.kind === 'sequence' ? block.spec?.faults : null;
  if (f) {
    const ids = (f.points || []).map((p) => p.id);
    out.fault = d.fault === null || ids.includes(d.fault) ? d.fault : ids.includes(f.start) ? f.start : null;
    out.picks = Object.fromEntries(Object.entries(isObj(d.picks) ? d.picks : {}).filter(([k, v]) => ids.includes(k) && (f.outcomes || []).includes(v)));
  }
  const q = block.kind === 'traceback' ? block.spec?.ask?.turn : null;
  if (q) {
    const c = isObj(d.tap) && d.tap.sig === turnSig(q) ? cleanTurn(q, d.tap) : null;
    out.tap = c ? { ...c, sig: d.tap.sig } : null;
  }
  return out;
}
export const pauseDone = (p, rec) => !!rec && (!p.turn ? rec.seen === true : p.guess ? rec.s !== 'idle' : attempted(rec));
// What a stepped picture counts. A memory picture counts steps, not lines: one line can take two steps (x = x + 1:
// work out the right side, then move the arrow), so "Line 3 of 4" would be wrong for a three-line program.
const STEP_WORD = { memory: 'Step', sequence: 'Message', flow: 'Arrow' };

// The question (or note) a stepped picture stops for, above its controls.
function PauseCard({ block, pause, rec, onChange, testid = 'dg-pause' }) {
  const set = (r) => onChange({ ...r, sig: turnSig(pause.turn) });
  return html`<div class="dg-pause" data-testid=${testid} data-before=${pause.before} data-guess=${pause.guess ? '' : undefined} data-note=${pause.turn ? undefined : ''}>
    <p class="dg-pause-h"><${Icon} name="eye" size=${13} /> Before step ${pause.before}</p>
    ${!pause.turn ? html`<div class="dg-pause-note" data-testid="dg-pause-note"><${Md} src=${pause.note_md} /></div>` : pause.guess ? html`<${GuessCard} block=${pause.turn} rec=${rec} onChange=${set} answered=${false} />` : html`<${Turn} block=${pause.turn} rec=${rec} onChange=${set} testid="dg-pause-turn" />`}
  </div>`;
}

// "Show the whole lesson": every step of a stepped picture, in order, and each pause (a question or a note) at its place, so
// the learner who opens everything meets what Next would have stopped for. The answers are the picture's own (the same
// record), so a question answered here shows answered in the stepper too.
function AllSteps({ block, pics, setPics, cut = null }) {
  const all = playSteps(block);
  const frames = cut == null ? all : all.slice(0, cut);
  const word = STEP_WORD[block.kind] || 'Step';
  const put = (p) => (r) => setPics({ ...pics, pauses: { ...pics.pauses, [p.before]: r } });
  const rows = [];
  frames.forEach((f, i) => {
    for (const p of (block.pauses || []).filter((x) => x.before === i + 1)) rows.push(html`<li class="dg-all-pause" key=${`p${p.before}`} data-testid="dg-all-pause" data-before=${p.before}>${pics.ask === p.before ? html`<p class="small muted">Before step ${p.before}: asked above, where the picture has stopped.</p>` : html`<${PauseCard} block=${block} pause=${p} rec=${pics.pauses[p.before]} onChange=${put(p)} testid="dg-all-pause-card" />`}</li>`);
    rows.push(html`<li class="dg-all-step" key=${`s${i}`} data-step=${i + 1}><span class="dg-all-n tnum">${word} ${i + 1} of ${all.length}</span> ${f.run && html`<code>${f.run}</code> `}${f.caption}</li>`);
  });
  if (cut != null) {
    const p = (block.pauses || []).find((x) => x.before === cut + 1);
    rows.push(html`<li class="dg-all-pause" key="ask" data-testid="dg-all-pause" data-before=${p.before}>${pics.ask === p.before ? html`<p class="small muted">Before step ${p.before}: asked above, where the picture has stopped.</p>` : html`<${PauseCard} block=${block} pause=${p} rec=${pics.pauses[p.before]} onChange=${put(p)} testid="dg-all-pause-card" />`}</li>`);
    rows.push(html`<li class="dg-all-held" key="held" data-testid="dg-all-held"><p class="small muted">The rest shows once you answer.</p></li>`);
  }
  return html`<div class="dg-all" data-testid="dg-all"><p class="dg-all-h">Every step</p><ol class="dg-all-list">${rows}</ol></div>`;
}

// Back · Step n of N (Message, Arrow) and the step's caption · Next step. Next stops at a pause until its question is answered (or
// skipped: then the button says so).
function StepperBar({ block, frames, at, onBack, onNext, waiting, testid }) {
  const f = frames[at];
  const word = STEP_WORD[block.kind] || 'Step';
  return html`<div class="dg-play dg-stepper" data-testid=${testid}>
    <${Button} size="sm" variant="ghost" icon="chevl" disabled=${at <= 0} onClick=${onBack} data-testid="dg-back">Back</${Button}>
    <div class="dg-play-text" aria-live="polite"><span class="dg-play-n tnum">${word} ${at + 1} of ${frames.length}</span><span class="dg-play-cap">${f?.run && html`<code>${f.run}</code> `}${f?.caption}</span></div>
    <${Button} size="sm" variant="secondary" iconRight=${waiting ? undefined : 'chev'} disabled=${at >= frames.length - 1} onClick=${onNext} data-testid="dg-next-line" data-skip=${waiting ? '' : undefined}>${waiting ? 'Skip this one' : `Next ${word.toLowerCase()}`}</${Button}>
  </div>`;
}

// state/onState: a stepped picture's place and pause answers, kept by the lesson page (cleanPics); without them the
// card keeps its own while it is on screen. A picture with no `start` ignores both and behaves as before.
// all: "Show the whole lesson" is on: a stepped picture also lists every step and each pause question under it, so nothing
// is hidden behind Next (app batch 5, items 6 and 12).
export function DiagramCard({ block, testid = 'diagram', state = null, onState = null, all = false }) {
  const card = useRef();
  const stage = useRef();
  const svgRef = useRef();
  const width = useWidth(stage);
  const frames = useMemo(() => playSteps(block), [block]);
  const targets = useMemo(() => stepTargets(block), [block]);
  const playable = PLAYABLE.has(block.kind) && frames.length > 1;
  const stepped = playable && !!steppedFrom(block);
  const kept = keepsState(block);
  const [ownPics, setOwnPics] = useState(() => cleanPics(block, null));
  const pics = kept ? (onState ? cleanPics(block, state) : ownPics || cleanPics(block, null)) : null;
  const setPics = (n) => (onState ? onState(n) : setOwnPics(n));
  const [free, setAt] = useState(-1);
  const at = stepped ? pics.at : free;
  const pending = stepped ? pauseBefore(block, at + 1) : null;
  const asking = stepped && pending && pics.ask === pending.before ? pending : null;
  const waiting = !!asking && !pauseDone(asking, pics.pauses[asking.before]);
  const cut = stepped ? veilCut(block, at, (p) => pauseDone(p, pics.pauses[p.before])) : null;
  // The question a picture stops for opens under it, which on a laptop is often behind the step bar: bring it, and the
  // buttons under it, into view when Next step has just opened it (not when a saved lesson comes back with it open).
  const reveal = useRef(false);
  useEffect(() => {
    if (!reveal.current || !asking) return;
    reveal.current = false;
    const q = card.current?.querySelector('.dg-pause'), bar = card.current?.querySelector('.dg-stepper');
    if (!q || !bar) return;
    const behavior = quiet() ? 'auto' : 'smooth';
    const tall = bar.getBoundingClientRect().bottom - q.getBoundingClientRect().top > innerHeight * 0.75;
    (tall ? q : bar).scrollIntoView({ behavior, block: tall ? 'start' : 'nearest' });
  }, [asking]);
  const next = () => {
    if (!stepped || at >= frames.length - 1) return;
    if (pending && !asking && !pauseDone(pending, pics.pauses[pending.before])) {
      // a note is shown once: it counts as seen the moment Next stops for it, so the next Next goes on
      reveal.current = true;
      setZoom(false); setPics({ ...pics, ask: pending.before, pauses: pending.turn ? pics.pauses : { ...pics.pauses, [pending.before]: { seen: true } } }); return;
    }
    setPics({ ...pics, at: at + 1, ask: null });
  };
  const back = () => { if (stepped && at > 0) setPics({ ...pics, at: at - 1, ask: null }); };
  const moveTo = (k) => (k > at ? next() : k < at ? back() : null);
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
  const keys = useStepKeys(playable, at, stepped ? moveTo : setAt, frames.length, stepped ? () => {} : stop);
  const scaled = () => +(svgRef.current?.getAttribute('data-scale') || 1) < 0.92;
  // fault toggles (a sequence) and a tap question (a traceback)
  const faults = block.kind === 'sequence' ? block.spec?.faults || null : null;
  const placeFault = (id) => setPics({ ...pics, fault: id });
  const ask = block.kind === 'traceback' ? block.spec?.ask || null : null;
  const tapRec = ask ? cleanTurn(ask.turn, pics.tap) || freshTurn(ask.turn) : null;
  const tb = block.kind !== 'traceback' ? null : {
    picked: ask && tapRec.v ? targetKey(block.spec, ask.targets?.[tapRec.v]) : null,
    verdict: ask ? tapRec.s : null,
    tappable: ask ? new Set(Object.values(ask.targets || {}).map((t) => targetKey(block.spec, t)).filter(Boolean)) : null,
    onTap: ask && tapRec.s === 'idle' ? (key) => {
      const id = Object.keys(ask.targets || {}).find((o) => targetKey(block.spec, ask.targets[o]) === key);
      if (id) setPics({ ...pics, tap: { ...tapRec, v: id, sig: turnSig(ask.turn) } });
    } : null,
  };
  const lines = useMemo(() => diagramText(block, cut), [block, cut]);
  const pinned = useBarPin(stage);
  return html`<figure ref=${card} class=${cx('dg-card', `dg-k-${block.kind}`, entered && 'dg-in', at >= 0 && 'is-playing')} id=${block.id} data-testid=${testid} data-kind=${block.kind} onKeyDown=${keys}>
    <header class="dg-head">
      <div class="dg-titles"><span class="dg-kicker">${KIND_WORD[block.kind]}</span><h4 class="dg-title">${block.title}</h4></div>
      <div class="dg-tools">
        ${playable && !stepped && at < 0 && html`<${Button} size="sm" variant="ghost" icon="play" onClick=${() => setAt(0)} data-testid="dg-play">Play steps</${Button}>`}
        ${!['image', 'traceback'].includes(block.kind) && html`<${IconButton} icon="expand" size=${16} label="Zoom in on the diagram" onClick=${() => setZoom(true)} data-testid="dg-zoom" />`}
      </div>
    </header>
    ${faults && html`<${FaultPanel} faults=${faults} pics=${pics} onPlace=${placeFault} onPick=${(id, o) => setPics({ ...pics, picks: { ...pics.picks, [id]: o } })} />`}
    <div class=${cx('dg-live', !ask && !asking && pinned && 'sticks')}><div class="dg-stage" ref=${stage} tabindex=${playable ? 0 : undefined} role=${playable ? 'group' : undefined} aria-label=${playable ? `${block.title}. Use the left and right arrow keys to step through it.` : undefined}
      onClick=${(e) => { if (!['image', 'traceback'].includes(block.kind) && !e.target.closest('button, .dg-fz') && scaled()) setZoom(true); }}>
      <${Body} block=${block} at=${at} width=${width} hotKeys=${hotKeys} onHover=${setHover} svgRef=${svgRef} fault=${faults ? pics.fault : null} onFault=${faults ? placeFault : null} tb=${tb} cut=${cut} />
    </div>
    ${ask && html`<${TapAsk} ask=${ask} rec=${pics.tap} onChange=${(r) => setPics({ ...pics, tap: { ...r, sig: turnSig(ask.turn) } })} />`}
    ${asking && html`<${PauseCard} block=${block} pause=${asking} rec=${pics.pauses[asking.before]} onChange=${(r) => setPics({ ...pics, pauses: { ...pics.pauses, [asking.before]: r } })} />`}
    ${stepped ? html`<${StepperBar} block=${block} frames=${frames} at=${at} onBack=${back} onNext=${next} waiting=${waiting} testid="dg-stepper" />`
      : at >= 0 && html`<${PlayBar} frames=${frames} at=${at} setAt=${setAt} onDone=${stop} testid="dg-playbar" />`}</div>
    ${(block.caption_md || block.kind === 'image') && html`<figcaption class="dg-cap">${block.caption_md && html`<${Md} src=${block.caption_md} inline />`}${block.kind === 'image' && html`<span class="dg-credit">${block.spec.credit} · ${block.spec.licence}</span>`}</figcaption>`}
    ${stepped && all && html`<${AllSteps} block=${block} pics=${pics} setPics=${setPics} cut=${cut} />`}
    ${lines.length > 0 && html`<details class="dg-text"><summary>Text version</summary><ol>${lines.map((l) => html`<li>${l}</li>`)}</ol>${cut != null && html`<p class="small muted">The rest shows once you answer.</p>`}</details>`}
    <${ZoomView} open=${zoom} block=${block} cut=${cut} at=${at} setAt=${stepped ? moveTo : setAt} stepped=${stepped} onClose=${() => setZoom(false)} />
  </figure>`;
}

// The zoomed diagram: laid out for the room the overlay gives it, and never narrower than a desktop card, so on a
// phone it is the full-size drawing to pan around (the inline card is the one that reflows).
function ZoomBody({ block, at, keys, cut }) {
  const box = useRef();
  const w = useWidth(box, 680);
  return html`<div class="dg-zoom-body" ref=${box} tabindex="0" onKeyDown=${keys} data-testid="dg-zoom-body"><${Body} block=${block} at=${at} width=${Math.max(680, w - 48)} zoom cut=${cut} /></div>`;
}

function ZoomView({ open, block, at, setAt, onClose, stepped = false, cut = null }) {
  const frames = useMemo(() => playSteps(block), [block]);
  const playable = PLAYABLE.has(block.kind) && frames.length > 1;
  const keys = useStepKeys(playable, at, setAt, frames.length, stepped ? () => {} : () => setAt(-1));
  return html`<${Overlay} open=${open} onClose=${onClose} variant="modal" label=${`${block.title} (zoomed)`} class="dg-zoom" rootClass="dg-zoom-root">
    <div class="dg-zoom-head"><div class="dg-titles"><span class="dg-kicker">${KIND_WORD[block.kind]}</span><h3 class="dg-title">${block.title}</h3></div>
      ${playable && !stepped && at < 0 && html`<${Button} size="sm" variant="ghost" icon="play" onClick=${() => setAt(0)}>Play steps</${Button}>`}
      <${IconButton} icon="close" label="Close" onClick=${onClose} data-testid="dg-zoom-close" /></div>
    ${open && html`<${ZoomBody} block=${block} at=${at} keys=${keys} cut=${cut} />`}
    ${stepped ? html`<${StepperBar} block=${block} frames=${frames} at=${at} onBack=${() => setAt(at - 1)} onNext=${() => setAt(at + 1)} testid="dg-zoom-stepper" />`
      : at >= 0 && html`<${PlayBar} frames=${frames} at=${at} setAt=${setAt} onDone=${() => setAt(-1)} testid="dg-zoom-playbar" />`}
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
