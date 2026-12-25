// The lanes widget (app/core/lanes.js): a clock from left to right and a line for each party. It fills the room it is
// given: the lanes grow and share what is left over. The learner looks, steps through it, switches between sets, or
// moves one time and reads the lesson's sentence for it. Nothing moves unless he does something; app/css/lanes.css
// holds what must hold in any look, and each look draws it (looks/<look>/lanes.css).
import { html, useState, useEffect, useMemo, useRef, useLayoutEffect, Md, cx, useMeasured } from './lib.js';
import { lanesParams, viewOf, saysAt, lanesVars, laneWords, layout, ticks, timeText, counts, METRICS } from './core/lanes.js';
import { useOpens } from './opens.js';
import { useFonts } from './views/diagram.js';

// flat: it is shown again in a box that gives it no height (beside a question), so it takes its own: the close drawing
export function Lanes({ params = {}, onState, again, flat }) {
  const [P, wrong] = useMemo(() => { try { return [lanesParams(params), null]; } catch (e) { return [null, e.message]; } }, [params]);
  if (!P) return html`<p class="small warn-text">These lanes cannot be drawn (${wrong}).</p>`;
  return html`<${LanesBody} P=${P} onState=${onState} again=${again} flat=${flat} />`;
}

// The room the widget has: its own width and height, which its parent decides.
function useSize(ref) {
  const [size, set] = useMeasured({ w: 0, h: 0 }, { same: (a, b) => Math.abs(a.w - b.w) < 2 && Math.abs(a.h - b.h) < 2, best: (a, b) => (a.h <= b.h ? a : b) });
  useLayoutEffect(() => {
    const el = ref.current;
    const look = () => set({ w: el.clientWidth, h: el.clientHeight });
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
  return size;
}

// Words are measured in the font they are drawn in.
let canvas;
const measurer = (el, size) => {
  canvas ||= document.createElement('canvas').getContext('2d');
  const family = getComputedStyle(el).fontFamily;
  return (s) => { canvas.font = `600 ${size}px ${family}`; return canvas.measureText(s).width; };
};

const HEAD_TICKS = 28, GRIP = 32, SIDE = 14;
// One lane alone has the panel to itself: larger letters and a taller bar.
const LONE = { ...METRICS, size: 16, line: 21, railH: 20, barH: 44, spanH: 32, padY: 12, labelMax: 210 };

function LanesBody({ P, onState, again, flat }) {
  const [set, setSet] = useState(0);
  const [seen, setSeen] = useState(() => new Set([0]));
  const [at, setAt] = useState(P.probe?.start ?? null);
  const [step, setStep] = useState(again ? P.stepsMax : 0);
  const [his, setHis] = useState(false);
  const o = useOpens();
  const box = useRef(), stage = useRef(), plot = useRef(), says = useRef();
  const room = useSize(stage);
  const fonts = useFonts();
  const report = useRef(onState);
  report.current = onState;
  useEffect(() => { report.current?.(lanesVars(P, set, at, step, seen.size), his); }, [set, at, step, seen.size]);
  const touch = () => setHis(true);
  const pick = (k) => { touch(); setSet(k); setSeen((s) => new Set([...s, k])); };
  const move = (t) => {
    if (!P.probe) return;
    const { from, to, every } = P.probe;
    const snapped = Math.min(to, Math.max(from, Math.round((from + Math.round((t - from) / every) * every) * 1e6) / 1e6));
    if (snapped !== at) { touch(); setAt(snapped); }
  };
  const walk = (d) => { touch(); setStep((s) => Math.min(P.stepsMax, Math.max(0, s + d))); };

  // every set is laid out, so that switching moves nothing but what differs
  const layouts = useMemo(() => {
    const el = box.current;
    if (!el || room.w <= 0) return null;
    const count = Math.max(1, P.sets.length);
    const views = Array.from({ length: count }, (_, k) => viewOf(P, k, at));
    const lone = views.every((v) => v.lanes.length === 1);
    const base = lone ? LONE : METRICS;
    const measure = measurer(el, base.size);
    const names = [...new Set(views.flatMap((v) => v.lanes.map((l) => l.label)))];
    const same = names.length === views[0].lanes.length && views.every((v) => v.lanes.map((l) => l.label).join('|') === names.join('|'));
    const nameW = Math.ceil(Math.min(150, Math.max(56, ...names.map((n) => Math.min(150, measure(n) + 4)))));
    // the last mark of the clock stands centred on its place, so the right side keeps half of it free
    const right = Math.max(SIDE, Math.ceil(measure(timeText(P, P.to)) / 2) + 4);
    const width = Math.max(200, room.w - nameW - SIDE - right);
    const make = (m) => views.map((v) => layout(P, v, width, measure, m));
    let m = base, got = make(m);
    // with the same lanes, each takes the largest height it has in any set, so that a switch moves only what differs
    const needs = () => got.map((L, k) => (same ? views[0].lanes.map((_, i) => Math.max(...got.map((x) => x.lanes[i].h))) : L.lanes.map((l) => l.h)));
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const headOf = () => Math.max(...got.map((L) => L.headTiers * L.headLine));
    const footOf = () => Math.max(...got.map((L) => L.foot?.h || 0));
    const tall = () => Math.max(...needs().map(sum));
    const spare = () => room.h - HEAD_TICKS - (P.probe ? GRIP : 8) - headOf() - footOf() - tall();
    // the bars take some of a large room, the air between the lanes the rest
    const lanesN = Math.max(...views.map((v) => v.lanes.length));
    const rows = Math.max(1, ...got.map((L) => sum(L.lanes.map((l) => l.rows))));
    if (flat) { m = { ...base, barH: 26, padY: 6, gap: 4 }; got = make(m); }
    else if (spare() > rows * 8) { m = { ...base, barH: Math.min(lone ? 120 : lanesN < 3 ? 52 : 40, base.barH + Math.floor((spare() * (lone ? 0.4 : 0.55)) / rows)) }; got = make(m); }
    // a full set is drawn closer before it is made to scroll
    else for (const tight of [{ barH: 26, padY: 6, gap: 4 }, { barH: 22, padY: 3, gap: 3 }]) if (spare() < 0) { m = { ...m, ...tight }; got = make(m); }
    const total = tall() + (flat ? 0 : Math.min(Math.max(0, spare()), lone ? 180 : lanesN * (lanesN === 2 ? 90 : 56)));
    const heights = needs().map((n) => n.map((h) => h + (total - sum(n)) / n.length));
    const head = headOf() + HEAD_TICKS;
    const foot = footOf();
    const h = head + total + foot + (P.probe ? GRIP : 8);
    return { got, width, nameW, heights, head, foot, total, h, m, lone, measure };
  }, [P, at, room.w, room.h, fonts]);

  const view = viewOf(P, set, at);
  const L = layouts?.got[set];
  const x0 = (layouts?.nameW || 0) + SIDE;
  const see = (item) => (item.step || 0) <= step;
  const tops = [];
  const heights = L ? layouts.heights[set] : [];
  if (L) heights.reduce((y, h) => { tops.push(y); return y + h; }, layouts.head);
  const lanesBottom = L ? layouts.head + layouts.total : 0;
  const probeLane = P.probe?.lane == null ? -1 : view.lanes.findIndex((l) => l.label === P.probe.lane);
  const scale = (t) => ((t - P.from) / (P.to - P.from)) * layouts.width;
  const marks = L ? ticks(P, layouts.width, (P.clock ? (P.secs ? 82 : 64) : 56) + (layouts.lone ? 12 : 0)) : [];

  // ── the probe ──
  const drag = (e) => {
    if (!P.probe || (e.type === 'pointerdown' && e.button !== 0)) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId); else if (!(e.buttons & 1)) return;
    const r = plot.current.getBoundingClientRect();
    move(P.from + ((e.clientX - r.left - x0) / layouts.width) * (P.to - P.from));
  };
  const keys = (e) => {
    const { every, from, to } = P.probe;
    const d = { ArrowLeft: -every, ArrowRight: every, ArrowDown: -every, ArrowUp: every, PageDown: -every * 10, PageUp: every * 10 }[e.key];
    if (d != null) move(at + d); else if (e.key === 'Home') move(from); else if (e.key === 'End') move(to); else return;
    e.preventDefault(); e.stopPropagation();
  };

  // the tallest of what may be said keeps the room, so that nothing jumps
  const sentences = [...(P.probe ? P.probe.says.map((s) => s.md) : []), ...(P.sets.length ? P.sets.map((s) => `${P.steps.at(-1) || ''} ${s.says}`) : P.steps)].filter((x) => x.trim());
  // what a set says is its outcome: not before the learner has walked there
  const walked = step >= P.stepsMax || again;
  const said = [P.steps.length && step > 0 && !again ? P.steps[step - 1] : null, P.probe ? saysAt(P, at) : null, walked ? view.says : null].filter(Boolean).join(' ');
  const lay = (lane, laneL, i) => {
    const bars = laneL.bars.filter((b) => see(b) && !o.shut(b));
    const top = tops[i] + (heights[i] - laneL.h) / 2;
    return html`<div key=${i} class="ln-lane" data-lane=${i} style=${`top:${tops[i]}px;height:${heights[i]}px`}>
      <div class="ln-name" style=${`width:${layouts.nameW}px`}>${lane.label}</div>
      <div class="ln-track" style=${`left:${x0}px;width:${layouts.width}px;top:${top - tops[i]}px;height:${laneL.h}px`}>
        ${laneL.moments.length > 0 && html`<i class="ln-rail" style=${`top:${laneL.railY}px`}></i>`}
        ${bars.map((b) => html`<div key=${`b${b.i}`} class="ln-bar" data-tone=${b.tone} data-row=${b.row} data-woke=${o.woke(b) ? '' : undefined} style=${`left:${b.x}px;width:${b.w}px;top:${b.y}px;height:${layouts.m.barH}px`} title=${b.label || undefined}>${b.at_ === 'in' ? html`<span>${b.label}</span>` : null}</div>`)}
        ${bars.filter((b) => b.at_ === 'after').map((b) => html`<span key=${`a${b.i}`} class="ln-after" data-tone=${b.tone} style=${`left:${b.x + b.w + 6}px;top:${b.y}px;height:${layouts.m.barH}px`}>${b.label}</span>`)}
        ${bars.filter((b) => b.at_ === 'above').map((b) => html`<i key=${`t${b.i}`} class="ln-lead" data-tone=${b.tone} style=${`left:${b.x + Math.min(2, b.w / 2)}px;top:${b.label_.y + b.label_.lines.length * layouts.m.line}px;height:${Math.max(0, b.y - b.label_.y - b.label_.lines.length * layouts.m.line)}px`}></i>`)}
        ${bars.filter((b) => b.at_ === 'above').map((b) => html`<span key=${`l${b.i}`} class="ln-label" data-tone=${b.tone} style=${`left:${b.label_.x}px;top:${b.label_.y}px;width:${b.label_.w}px`}>${b.label_.lines.map((t) => html`<em>${t}</em>`)}</span>`)}
        ${laneL.clusters.filter((c) => bars.some((b) => b.row === c.row && b.at_ === 'listed')).map((c, k) => c.at_ === 'after'
          ? html`<span key=${`c${k}`} class="ln-after" data-tone=${c.tone} style=${`left:${c.x}px;top:${c.y}px;height:${layouts.m.barH}px`}>${c.label}</span>`
          : html`<span key=${`c${k}`} class="ln-label" data-tone=${c.tone} style=${`left:${c.label_.x}px;top:${c.label_.y}px;width:${c.label_.w}px`}>${c.label_.lines.map((t) => html`<em>${t}</em>`)}</span>`)}
        ${laneL.moments.filter((m) => see(m)).map((m) => html`<div key=${`m${m.i}`} class="ln-moment" data-tone=${m.tone} data-woke=${o.woke(m) ? '' : undefined}>
          <i class="ln-dot" style=${`left:${m.x}px;top:${laneL.railY}px`}></i>
          ${m.label && !o.shut(m) && html`<i class="ln-lead" style=${`left:${m.x}px;top:${m.label_.y + m.label_.lines.length * layouts.m.line}px;height:${Math.max(0, laneL.railY - m.label_.y - m.label_.lines.length * layouts.m.line - 4)}px`}></i>
          <span class="ln-label" style=${`left:${m.label_.x}px;top:${m.label_.y}px;width:${m.label_.w}px`}>${m.label_.lines.map((t) => html`<em>${t}</em>`)}</span>`}</div>`)}
        ${laneL.spans.filter((s) => see(s) && !o.shut(s)).map((s, k) => html`<${Span} key=${`s${k}`} s=${s} />`)}
      </div>
    </div>`;
  };

  return html`<div class="gv ln" data-testid="lanes" data-lone=${layouts?.lone ? '' : undefined} ref=${box} data-set=${set} data-step=${step} data-probe=${at ?? undefined}>
    ${P.sets.length > 0 && html`<div class="ln-sets" role="radiogroup" aria-label="Which version">${P.sets.map((s, k) => html`<button type="button" key=${k} role="radio" aria-checked=${k === set} tabindex=${k === set ? 0 : -1} disabled=${o.shut(s)} data-testid="ln-set" onClick=${() => pick(k)}
      onKeyDown=${(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const n = (set + d + P.sets.length) % P.sets.length; pick(n); e.currentTarget.parentNode.children[n].focus(); }}>${s.label}${o.shut(s) ? html` <small>${o.why}</small>` : ''}</button>`)}</div>`}
    <div class="ln-stage" ref=${stage}>
      ${L && html`<div class="ln-plot" ref=${plot} style=${`height:${layouts.h}px`} data-movable=${P.probe ? '' : undefined} onPointerDown=${P.probe ? drag : undefined} onPointerMove=${P.probe ? drag : undefined}>
        <div class="ln-grid" style=${`left:${x0}px;width:${layouts.width}px;top:${layouts.head}px;height:${lanesBottom - layouts.head + layouts.foot}px`}>
          ${marks.map((t) => html`<i key=${t.v} style=${`left:${scale(t.line ?? t.v)}px`}></i>`)}
        </div>
        <div class="ln-ticks" style=${`left:${x0}px;width:${layouts.width}px;top:${layouts.head - HEAD_TICKS}px`}>
          ${marks.map((t) => html`<span key=${t.v} style=${`left:${scale(t.v)}px`}>${t.say}</span>`)}
        </div>
        ${!P.clock && !counts(P) && html`<div class="ln-axis" style=${`width:${layouts.nameW}px;top:${layouts.head - HEAD_TICKS + 4}px`}>${P.axis || P.unit}</div>`}
        ${L.bands.filter((b) => see(b) && !o.shut(b)).map((b, i) => html`<div key=${`bd${i}`}>
          <i class="ln-band" style=${`left:${x0 + b.x}px;width:${b.w}px;top:${layouts.head}px;height:${lanesBottom - layouts.head}px`}></i>
          ${b.label && html`<span class="ln-headname" data-band style=${`left:${x0 + b.lx}px;width:${b.lw}px;top:${b.tier * L.headLine}px`}>${b.label}</span>`}</div>`)}
        ${L.lines.filter((l) => see(l) && !o.shut(l)).map((l, i) => {
          // from its name down; where a mark of the clock stands in the way, from under the clock
          const top = l.label && !marks.some((t) => Math.abs(scale(t.v) - l.x) < layouts.measure(t.say) / 2 + 6) ? l.tier * L.headLine + L.headLine : layouts.head;
          return html`<i key=${`v${i}`} class="ln-line" style=${`left:${x0 + l.x}px;top:${top}px;height:${lanesBottom - top}px`}></i>`;
        })}
        ${P.probe && html`<i class="ln-probe-line" style=${`left:${x0 + scale(at)}px;top:${layouts.head}px;height:${lanesBottom + layouts.foot - layouts.head}px`}></i>`}
        ${view.lanes.map((lane, i) => lay(lane, L.lanes[i], i))}
        ${L.foot && html`<div class="ln-track ln-foot" style=${`left:${x0}px;width:${layouts.width}px;top:${lanesBottom}px;height:${L.foot.h}px`}>${L.foot.spans.filter((s) => see(s) && !o.shut(s)).map((s, k) => html`<${Span} key=${k} s=${s} />`)}</div>`}
        ${L.lines.filter((l) => see(l) && !o.shut(l) && l.label).map((l, i) => html`<span key=${`n${i}`} class="ln-headname" style=${`left:${x0 + l.lx}px;width:${l.lw}px;top:${l.tier * L.headLine}px`}>${l.label}</span>`)}
        ${P.probe && html`<div class="ln-probe">
          ${probeLane >= 0 && html`<i class="ln-probe-dot" style=${`left:${x0 + scale(at)}px;top:${tops[probeLane] + (heights[probeLane] - L.lanes[probeLane].h) / 2 + (L.lanes[probeLane].moments.length ? L.lanes[probeLane].railY : L.lanes[probeLane].barTop + layouts.m.barH / 2)}px`}></i>`}
          <div class="ln-grip" role="slider" tabindex="0" data-testid="ln-probe" aria-label=${P.probe.label} aria-valuemin=${P.probe.from} aria-valuemax=${P.probe.to} aria-valuenow=${at} aria-valuetext=${timeText(P, at)} onKeyDown=${keys}
            style=${`left:${Math.max(x0 - 6, Math.min(x0 + scale(at), x0 + layouts.width))}px;top:${lanesBottom + layouts.foot + 3}px`}>
            <b>${P.probe.label}</b> ${timeText(P, at)}</div>
        </div>`}
      </div>`}
    </div>
    ${sentences.length > 0 && html`<div class="ln-says" aria-live="polite" ref=${says}>
      ${sentences.map((s, i) => html`<div key=${i} aria-hidden="true" class="ln-ghost"><${Md} inline src=${s} /></div>`)}
      <div class="ln-said" data-testid="ln-said">${said && html`<${Md} inline src=${said} />`}</div></div>`}
    <div class="ln-foot-row">
      ${P.stepsMax > 0 && html`<button type="button" class="ln-key" disabled=${step === 0} data-testid="ln-back" onClick=${() => walk(-1)}>Back</button>
        <button type="button" class="ln-key" data-primary disabled=${step >= P.stepsMax} data-testid="ln-next" onClick=${() => walk(1)}>Next</button>
        <span class="ln-count">${step} of ${P.stepsMax}</span>`}
      <details class="ln-words"><summary>In words</summary><ul>${laneWords(P, view, step, (x) => !o.shut(x)).map((s, i) => html`<li key=${i}>${s}</li>`)}</ul></details>
    </div>
  </div>`;
}

// A measured length: a line with a tick at each end, and what it measures.
function Span({ s }) {
  return html`<div class="ln-span" data-woke=${undefined}>
    <i style=${`left:${s.x}px;width:${s.w}px;top:${s.y + 3}px`}></i>
    <span style=${`left:${s.lx}px;width:${s.lw}px;top:${s.y + 9}px`}>${s.say}</span></div>`;
}
