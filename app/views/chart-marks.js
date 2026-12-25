// A chart of a lesson, drawn from what app/core/chart-parts.js laid out, as themed SVG (colours: app/css/charts.css), and
// its legend. app/views/diagram.js stands them in the picture.
import { html, useState, cx } from '../lib.js';
import { useOpens } from '../opens.js';
import { itemProps, Badge, Lines } from './diagram.js';

// The place of each series among those of today: it gives the colour, the same for a pale bar and its partner.
const colourOf = (series, k) => (series[k].before ? null : series.slice(0, k).filter((s) => !s.before).length);

export function ChartLegend({ spec }) {
  const series = spec.series || [];
  if (series.length < 2 && spec.rest == null) return null;
  return html`<div class="dg-legend" data-type=${spec.type || 'line'} data-stacked=${spec.stacked ? '' : undefined} aria-hidden="true">${series.map((x, k) => html`<span><i class=${cx('dg-sw', x.before ? 'dg-was' : `s-${colourOf(series, k) % 4}`)}></i>${x.label}</span>`)}${spec.rest != null && html`<span><i class="dg-sw dg-rest-sw"></i>${spec.rest}</span>`}</div>`;
}

export function ChartSvg({ L, ctx, spec }) {
  const [tip, setTip] = useState(null);
  const opens = useOpens();
  const p = L.plot;
  const series = spec.series || [];
  const all = L.type === 'bar' ? [] : L.series.flatMap((s) => s.points.map((q, i) => ({ x: q.x, y: q.y, s, v: s.data[i][1], xv: s.data[i][0] })));
  const onMove = (e) => {
    const r = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    const x = (e.clientX - r.left) * (L.width / r.width);
    let best = null;
    for (const q of all) if (!best || Math.abs(q.x - x) < Math.abs(best.x - x)) best = q;
    setTip(best ? { x: best.x, items: all.filter((q) => Math.abs(q.x - best.x) < 0.5) } : null);
  };
  const u = (a) => (a?.unit ? ` ${a.unit}` : '');
  const bar = (b) => html`<rect class=${cx('dg-bar', b.asleep && 'dg-asleep')} x=${b.x} y=${b.y} width=${b.w} height=${b.h} rx=${L.stacked ? 0 : 3} />`;
  const wokeOf = (a) => (a.opens && opens.woke({ opens: a.opens }) ? '' : undefined);
  return html`
    ${L.yTicks.map((t) => html`<g class="dg-grid" key=${`y${t.y}`}><line x1=${p.x} x2=${p.x + p.w} y1=${t.y} y2=${t.y} /><text x=${p.x - 8} y=${t.y + 4} text-anchor="end">${t.label}</text></g>`)}
    ${L.xTicks.map((t) => (L.lying
      ? html`<g class="dg-grid" key=${`x${t.x}`}><line x1=${t.x} x2=${t.x} y1=${p.y} y2=${p.y + p.h} /><text x=${t.x} y=${p.y + p.h + 18} text-anchor="middle">${t.label}</text></g>`
      : html`<g class="dg-grid x" key=${`x${t.x}`}><line x1=${t.x} x2=${t.x} y1=${p.y + p.h} y2=${p.y + p.h + 4} />${Lines({ x: t.x, y: p.y + p.h + 18, lines: t.lines, lh: 15 })}</g>`))}
    ${(L.rows || []).map((r) => html`<g class="dg-grid dg-row" key=${`r${r.y}`}>${Lines({ x: p.x - 10, y: r.y - (r.lines.length - 1) * 7.5 + 4, lines: r.lines, lh: 15, anchor: 'end' })}</g>`)}
    ${L.lying ? html`<line class="dg-axis" x1=${L.baseline} x2=${L.baseline} y1=${p.y} y2=${p.y + p.h} />` : html`<line class="dg-axis" x1=${p.x} x2=${p.x + p.w} y1=${L.baseline} y2=${L.baseline} />`}
    <text class="dg-atitle" x="2" y="16">${L.yTitle}</text>
    <text class="dg-atitle" x=${p.x + p.w} y=${L.height - 6} text-anchor="end">${L.xTitle}</text>
    ${(L.ghosts || []).map((g, i) => html`<g class=${cx('dg-series dg-ghost-run', `s-${g.k % 4}`)} key=${`g${i}`} aria-hidden="true">
      ${g.d && html`<path class="dg-line" d=${g.d} />`}
      ${g.bars && g.bars.map((b) => html`<rect x=${b.x} y=${b.y} width=${b.w} height=${b.h} rx="3" />`)}
    </g>`)}
    ${L.series.map((s, k) => { const colour = L.type === 'bar' ? colourOf(series, k) : k; return html`<g ...${itemProps(s.key, ctx, k)} class=${cx('dg-item dg-series', colour == null ? 'dg-before' : `s-${colour % 4}`, L.stacked && 'dg-part-of', ctx.lit.has(s.key) && 'is-lit')} key=${s.key}>
      ${s.area && html`<path class="dg-area" d=${s.area} />`}
      ${s.d && html`<path class="dg-line" d=${s.d} />`}
      ${s.bars && s.bars.map(bar)}
      ${s.last && html`<circle class="dg-dot" cx=${s.last.x} cy=${s.last.y} r="4" />`}
      ${s.end && html`<text class="dg-slabel" x=${s.end.x} y=${s.end.y + 4}>${s.label}</text>`}
    </g>`; })}
    ${(L.rests || []).map((b) => html`<rect class="dg-remains" x=${b.x} y=${b.y} width=${b.w} height=${b.h} />`)}
    ${(L.marks || []).map((m, i) => html`<g class="dg-limit" key=${`m${i}`}><line x1=${m.line.x1} x2=${m.line.x2} y1=${m.line.y1} y2=${m.line.y2} />
      ${Lines({ x: m.label.x, y: m.label.y + 12, lines: m.label.lines, lh: 15, anchor: m.label.anchor })}</g>`)}
    ${(L.leaders || []).map((l, i) => html`<line class="dg-leader" key=${`l${i}`} x1=${l.x} y1=${l.y} x2=${l.x2} y2=${l.y2} />`)}
    ${(L.values || []).map((v, i) => html`<text class=${cx('dg-val', v.soft && 'dg-val-soft', v.in && 'dg-val-in')} key=${`v${i}`} x=${v.x} y=${v.y} text-anchor=${v.anchor}>${v.text}</text>`)}
    ${L.annotations.map((a, k) => html`<g ...${itemProps(a.key, ctx, L.series.length + k)} class=${cx('dg-item dg-ann', a.bar && 'dg-ann-bar', ctx.lit.has(a.key) && 'is-lit')} key=${a.key} data-woke=${wokeOf(a)}>
      ${!a.bar && html`<circle class="dg-ann-dot" cx=${a.x} cy=${a.y} r="5" />`}
      ${a.leader && html`<line class="dg-leader" x1=${a.leader.x} y1=${a.leader.y} x2=${a.leader.x2} y2=${a.leader.y2} />`}
      ${Lines({ x: a.label.x, y: a.label.y + 12, lines: a.label.lines, lh: 15, cls: 'dg-atext', anchor: a.label.anchor })}
      ${a.step && html`<${Badge} x=${a.label.bx + 9} y=${a.label.y + 8} n=${a.step} />`}
    </g>`)}
    ${tip && html`<g class="dg-tip" aria-hidden="true"><line x1=${tip.x} x2=${tip.x} y1=${p.y} y2=${p.y + p.h} />
      ${(() => { const w = 150, h = 20 + tip.items.length * 17; const x = tip.x + 10 + w > p.x + p.w ? tip.x - 10 - w : tip.x + 10; return html`<rect x=${x} y=${p.y + 2} width=${w} height=${h} rx="8" /><text x=${x + 10} y=${p.y + 18} class="dg-tip-h">${tip.items[0].xv}${u(spec.x)}</text>${tip.items.map((q, i) => html`<text x=${x + 10} y=${p.y + 35 + i * 17}><tspan class=${`dg-tip-sw s-${q.s.k % 4}`}>●</tspan> ${q.v}${u(spec.y)}</text>`)}`; })()}</g>`}
    ${L.type !== 'bar' && html`<rect class="dg-hit" x=${p.x} y=${p.y} width=${p.w} height=${p.h} onPointerMove=${onMove} onPointerLeave=${() => setTip(null)} />`}`;
}
