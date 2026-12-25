// A typed lesson picture (app/core/diagram.js) laid out by app/core/diagram-layout.js and drawn as themed inline SVG. Every
// colour is a CSS variable (app/css/diagrams.css), so a theme change needs no re-render. The frame around it, its keys and
// its questions are the desk's (app/views/desk/picture.js).
import { pyLines } from '../core/codehtml.js';
import { html, useState, useEffect, useMemo, cx, iconPaths } from '../lib.js';
import { layoutDiagram, TALL, bigOf, BIG, approxMeasure } from '../core/diagram-layout.js';
import { playSteps, stepTargets, stepOfKey, veiledKeys } from '../core/diagram.js';
import { SvgPicture } from './svg-picture.js';
import { parseTraceback, sourceOf, sourceLines, baseName, labelKey } from '../core/traceback.js';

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
      const side = arch && !L.tall;                   // the sign beside the name, or over it
      const tile = L.tall ? { x: n.x + (n.w - TALL.tile) / 2, y: n.y + TALL.top, s: TALL.tile } : { x: n.x + 12, y: n.y + (n.h - 30) / 2, s: 30 };
      const tx = side ? n.x + 54 : n.x + n.w / 2;
      const textH = n.lines.length * 18 + (n.sub ? 16 : 0);
      const ty = arch && L.tall ? tile.y + tile.s + 8 + 14 : n.y + (n.h - textH) / 2 + 14;
      return html`<g ...${itemProps(n.key, ctx, k)} class=${cx('dg-item dg-node', arch && `t-${n.type}`, n.shape === 'pill' && 'pill', ctx.lit.has(n.key) && 'is-lit')} key=${n.key}>
        ${Array.from({ length: stack }, (_, s) => html`<rect class="dg-box dg-stack" x=${n.x + 4 * (stack - s)} y=${n.y - 4 * (stack - s)} width=${n.w} height=${n.h} rx=${n.shape === 'pill' ? n.h / 2 : 10} />`)}
        <rect class="dg-box" x=${n.x} y=${n.y} width=${n.w} height=${n.h} rx=${n.shape === 'pill' ? n.h / 2 : 10} />
        ${arch && html`<rect class="dg-tile" x=${tile.x} y=${tile.y} width=${tile.s} height=${tile.s} rx=${tile.s * 0.27} /><g class="dg-icon" transform=${`translate(${tile.x + tile.s / 6},${tile.y + tile.s / 6}) scale(${tile.s / 36})`} dangerouslySetInnerHTML=${{ __html: iconPaths(n.type) }} />`}
        ${Lines({ x: tx, y: ty, lines: n.lines, lh: 18, cls: 'dg-label', anchor: side ? 'start' : 'middle' })}
        ${n.sub && html`<text class="dg-sub" x=${tx} y=${ty + n.lines.length * 18 - 1} text-anchor=${side ? 'start' : 'middle'}>${n.sub}</text>`}
        ${n.count > 1 && html`<text class="dg-count" x=${n.x + n.w - (side ? 12 : 9)} y=${side ? n.y + n.h / 2 + 4 : n.y + 18} text-anchor="end">×${n.count}</text>`}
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
      ? html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-note', ctx.lit.has(m.key) && 'is-lit', skipped(m) && 'is-skipped')} key=${m.key}><rect x=${m.box.x} y=${m.box.y} width=${m.box.w} height=${m.box.h} rx="6" />${Lines({ x: m.textX, y: m.textY + L.lh.edge - 3, lines: m.lines, lh: L.lh.edge, cls: 'dg-ntext' })}${m.step && html`<${Badge} x=${m.box.x + 15} y=${m.box.y + m.box.h / 2} n=${m.step} />`}</g>`
      : html`<g ...${itemProps(m.key, ctx, L.participants.length + k)} class=${cx('dg-item dg-msg', `k-${m.kind}`, ctx.lit.has(m.key) && 'is-lit', skipped(m) && 'is-skipped')} key=${m.key}>
        <path class="dg-wire" d=${m.d} />
        ${m.kind === 'sync' ? html`<polygon class="dg-head" points=${pts(m.head)} />` : html`<polyline class="dg-head open" points=${pts([m.head[1], m.head[0], m.head[2]])} />`}
        ${Lines({ x: m.label.x, y: m.label.y + L.lh.edge - 3, lines: m.label.lines, lh: L.lh.edge, cls: 'dg-mtext', anchor: m.label.anchor })}
        ${m.step && html`<${Badge} x=${m.label.anchor === 'middle' ? m.label.x - m.label.w / 2 - 14 : m.label.x - 14} y=${m.label.y + 8} n=${m.step} />`}
      </g>`))}
    ${(L.faults || []).map((f) => html`<${FaultMark} key=${f.key} f=${f} on=${ctx.fault === f.id} onPick=${ctx.onFault} />`)}`;
}

export function ChartSvg({ L, ctx, spec }) {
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
    ${L.xTicks.map((t) => html`<g class="dg-grid x" key=${`x${t.x}`}><line x1=${t.x} x2=${t.x} y1=${p.y + p.h} y2=${p.y + p.h + 4} />${Lines({ x: t.x, y: p.y + p.h + 18, lines: t.lines, lh: 15 })}</g>`)}
    <line class="dg-axis" x1=${p.x} x2=${p.x + p.w} y1=${L.baseline} y2=${L.baseline} />
    <text class="dg-atitle" x=${p.x - 4 < 0 ? 0 : 2} y="16">${L.yTitle}</text>
    <text class="dg-atitle" x=${p.x + p.w} y=${L.height - 6} text-anchor="end">${L.xTitle}</text>
    ${(L.ghosts || []).map((g, i) => html`<g class=${cx('dg-series dg-ghost-run', `s-${g.k % 4}`)} key=${`g${i}`} aria-hidden="true">
      ${g.d && html`<path class="dg-line" d=${g.d} />`}
      ${g.bars && g.bars.map((b) => html`<rect x=${b.x} y=${b.y} width=${b.w} height=${b.h} rx="3" />`)}
    </g>`)}
    ${L.series.map((s, k) => html`<g ...${itemProps(s.key, ctx, k)} class=${cx('dg-item dg-series', `s-${k % 4}`, ctx.lit.has(s.key) && 'is-lit')} key=${s.key}>
      ${s.area && html`<path class="dg-area" d=${s.area} />`}
      ${s.d && html`<path class="dg-line" d=${s.d} />`}
      ${s.bars && s.bars.map((b) => html`<path class="dg-bar" d=${`M${b.x},${b.y + b.h}V${b.y + Math.min(4, b.h)}q0,-4 4,-4h${Math.max(0, b.w - 8)}q4,0 4,4V${b.y + b.h}Z`} />`)}
      ${s.last && html`<circle class="dg-dot" cx=${s.last.x} cy=${s.last.y} r="4" />`}
      ${s.end && html`<text class="dg-slabel" x=${s.end.x} y=${s.end.y + 4}>${s.label}</text>`}
    </g>`)}
    ${L.annotations.map((a, k) => html`<g ...${itemProps(a.key, ctx, L.series.length + k)} class=${cx('dg-item dg-ann', ctx.lit.has(a.key) && 'is-lit')} key=${a.key}>
      ${!a.bar && html`<circle class="dg-ann-dot" cx=${a.x} cy=${a.y} r="5" />`}
      ${a.leader && html`<line class="dg-leader" x1=${a.leader.x} y1=${a.leader.y} x2=${a.leader.x2} y2=${a.leader.y2} />`}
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

// ── the diagram itself ───────────────────────────────────────────────────────
// What a screen reader is told of a picture that is holding its later steps back (its own description tells the whole story).
const veiledAlt = (block) => `${block.title}. A picture in steps: what comes after the question is hidden until you answer it.`;

// The height of a chart that has `h` of a pane, drawn `at` wide and shown `width` wide: what is left under its legend,
// never so low that it cannot be read, and never so tall that the lines stand on end.
const LEGEND = 40, LOWEST = 200;
function chartHeight(spec, at, width, h) {
  const scale = Math.min(BIG, width / at);
  const free = Math.floor((h - ((spec?.series?.length || 0) > 1 ? LEGEND : 0)) / scale);
  return Math.max(LOWEST, Math.min(free, Math.round(at * 0.75)));
}

// room { w, h }: the drawing fills it (up to bigOf times its size; what is too tall for it scrolls), as on the lesson desk.
function DiagramSvg({ block, width, room, play, hotKeys, onHover, zoom, svgRef, fault = null, onFault = null, cut = null }) {
  const fonts = useFonts();
  const L = useMemo(() => {
    const at = Math.max(260, room ? Math.min(680, width) : width);
    // a chart with a pane to itself takes its height, not one that follows the width alone
    const height = room && block.kind === 'chart' ? chartHeight(block.spec, at, width, room.h) : 0;
    try { return layoutDiagram(block, { width: at, height, measure: fonts ? measure : approxMeasure, room }); } catch (e) { return { error: e.message }; }
  }, [block, Math.round(width / 4), room && Math.round(room.h / 8), fonts]);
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
  const scale = room ? Math.min(bigOf(L), width / L.width, Math.max(1, room.h / L.height)) : zoom ? 1 : Math.min(1, width / L.width);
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
  return html`<svg class=${cx('dg-heads', dim && 'dg-dim', L.compact && 'dg-compact')} viewBox=${`0 0 ${L.width} ${h}`} width=${Math.round(L.width * scale)} height=${Math.round(h * scale)} style=${`margin-bottom:-${Math.round(h * scale)}px; --dg-lift:${Math.max(0, Math.floor(Math.min(...L.participants.map((p) => p.box.y)) * scale) - 1)}px`} aria-hidden="true">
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

function CodePanel({ code, line }) {
  return html`<pre class="dg-code cm-s-adhy" aria-label="The program">${pyLines(code).map((l, i) => html`<span class=${cx('dg-cl', line === i + 1 && 'on')}><i>${i + 1}</i><span dangerouslySetInnerHTML=${{ __html: l || ' ' }}></span></span>`)}</pre>`;
}
function Output({ lines, fresh }) {
  return html`<div class="dg-out" aria-label="Printed output"><span class="dg-out-h">Printed</span>${lines.length ? lines.map((l, i) => html`<code class=${cx(i >= lines.length - fresh && 'new')}>${l}</code>`) : html`<span class="small muted">nothing yet</span>`}</div>`;
}

export function Body({ block, at, width, room, hotKeys, onHover, zoom, svgRef, fault, onFault, tb, cut = null }) {
  const frames = useMemo(() => playSteps(block), [block]);
  const s = block.spec || {};
  // Eager: a lesson shows one screen at a time and a picture is small, so it is there when its screen is (and in a
  // full-page render or print of "show all", where a lazy picture off screen would stay blank).
  if (block.kind === 'image') {
    if (/\.svg$/i.test(s.src || '')) return html`<${SvgPicture} src=${s.src} alt=${block.alt} width=${s.width} height=${s.height} />`;
    return html`<img class="dg-img" src=${s.src} alt=${block.alt} width=${s.width} height=${s.height} decoding="async" />`;
  }
  if (block.kind === 'traceback') return html`<${TracebackView} spec=${s} width=${width} ...${tb || {}} />`;
  const svg = html`<${DiagramSvg} block=${block} width=${width} room=${room} play=${at} hotKeys=${hotKeys} onHover=${onHover} zoom=${zoom} svgRef=${svgRef} fault=${fault} onFault=${onFault} cut=${cut} />`;
  if (block.kind === 'chart' && (s.series || []).length > 1) return html`<div class="dg-legend" data-type=${s.type || 'line'} aria-hidden="true">${s.series.map((x, k) => html`<span><i class=${`dg-sw s-${k % 4}`}></i>${x.label}</span>`)}</div>${svg}`;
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
