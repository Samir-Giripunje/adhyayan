// The right side when a screen has something to try out: sliders and the graph they move, large, with one thing to try at
// a time at its foot. When he has done it, what it shows is said there, and the next one comes.
//
// A graph is drawn here, a queue, a sum and a table that comes row by row in tools.js, all for the two looks. The other tools
// (a hash ring, a tree …) are those of app/visuals.js and app/widgets.js, set into the same frame.
import { html, Md, useRef, useState, useMemo, useEffect } from '../../lib.js';
import { Ic, Mark, Surface, on } from '../../looks/kit.js';
import { useStore, emit } from '../../store.js';
import { evalPredicate } from '../../core/predicate.js';
import { plotModel, amount } from '../../core/plot.js';
import { WIDGETS } from '../../widgets.js';
import { useRoom } from './small.js';
import { Handle, Queue, Rows, Sum } from './tools.js';
import { GraphWalk } from './graph.js';
import { useOpens, Waiting } from '../../opens.js';

// Which of its tasks he has done: kept with everything else he did (never for a sample lesson).
export function useTried(topic, sample) {
  const { derived } = useStore();
  const [here, setHere] = useState({});
  const key = (b, t) => `${b.id}:${t.id}`;
  const did = (b, t) => !!here[key(b, t)] || (!sample && derived.vt.has(key(b, t)));
  return {
    open: (b) => (b.tasks || []).find((t) => !did(b, t)) || null,
    done: (b) => (b.tasks || []).filter((t) => did(b, t)),
    // vars: how the tool stands now. The tasks come one after the other, so only the open one can be done.
    look(b, vars) {
      const t = (b.tasks || []).find((x) => !did(b, x));
      if (!t || !evalPredicate(t.when, vars)) return;
      setHere((h) => ({ ...h, [key(b, t)]: true }));
      if (!sample) emit('visual_task', { visual: b.id, task: t.id, topic: topic.id, layer: null });
    },
  };
}

// ── a graph ── He holds a point of it: a line across the graph, and beside each curve's name what it is worth there.
// Curves stand as they were, thin, once a slider has moved them.
const HAIR = 26;
function Graph({ block, vals, at, setAt }) {
  const box = useRef();
  const room = useRoom(box);
  const m = useMemo(() => (room.w > 0 ? plotModel(block.params, vals, { w: Math.min(room.w, 1100), h: Math.min(room.h, 620) }) : null), [block, vals, room]);
  const drag = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId); else if (!e.buttons) return;
    setAt(m.xAt(((e.clientX - r.left) / r.width) * m.w));
  };
  return html`<div class="d-drawing d-graph" ref=${box}>${m && html`<svg viewBox=${`0 0 ${m.w} ${m.h}`} width=${m.w} height=${m.h} role="img" aria-label=${block.alt} onPointerDown=${drag} onPointerMove=${drag}>
    <g class="d-graph-grid">${m.yTicks.map((t) => html`<path key=${`y${t.v}`} d=${`M${m.l} ${t.y}H${m.r}`} /><text x=${m.l - 10} y=${t.y + 4.5} text-anchor="end">${t.say}</text>`)}
      ${m.xTicks.map((t) => html`<text key=${`x${t.v}`} x=${t.x} y=${m.b + 24} text-anchor="middle">${t.say}</text>`)}</g>
    <text class="d-graph-axis" x="0" y="15">${m.yName}</text><text class="d-graph-axis" x=${m.r} y=${m.h - 5} text-anchor="end">${m.xName}</text>
    ${m.marks.map((k, i) => html`<g class="d-graph-mark" key=${i}><path d=${k.d} /><text x=${k.x} y=${k.y} text-anchor=${k.anchor}>${k.label}</text></g>`)}
    ${m.curves.map((c) => html`<g key=${c.k} class="d-curve" data-series=${c.k + 1} data-moved=${on(c.moved)}>${c.moved && html`<path data-was d=${c.was} />`}<path d=${c.d} /></g>`)}
    ${m.points.map((p, i) => html`<g class="d-graph-point d-curve" key=${i} data-series=${p.k + 1}><circle cx=${p.x} cy=${p.y} r="4.5" />${p.label && html`<text x=${p.tx} y=${p.ty} text-anchor=${p.anchor}>${p.label}</text>`}</g>`)}
    <path class="d-graph-base" d=${`M${m.l} ${m.b}H${m.r}`} />
    <g class="d-graph-at"><path d=${`M${m.xOf(at)} ${m.t}V${m.b}`} />${m.curves.map((c) => { const y = m.yOf(c.f(at)); return y != null && html`<circle key=${c.k} class="d-curve" data-series=${c.k + 1} cx=${m.xOf(at)} cy=${y} r="6.5" />`; })}
      <g transform=${`translate(${m.xOf(at)} ${m.b})`}><rect x=${-HAIR} y="-11" width=${HAIR * 2} height="22" rx="11" /><text y="4.5" text-anchor="middle">${amount(at)}</text></g></g>
  </svg>`}</div>`;
}

// Everything the graph needs to be worked with: the curves' names with their worth, the graph, the handles.
function Plot({ block, onState, place }) {
  const { x, sliders = [] } = block.params;
  const [vals, setVals] = useState(() => Object.fromEntries(sliders.map((s) => [s.name, s.value])));
  const [at, setAt] = useState(() => plotModel(block.params, vals).start);
  const { curves } = useMemo(() => plotModel(block.params, vals), [block, vals]);
  const set = (name, v) => { const next = { ...vals, [name]: v }; setVals(next); onState(next); };
  // the numbers under a slider: every stop when they have room, else evenly every few, always with both ends
  const stops = (s) => {
    const n = Math.round((s.max - s.min) / s.step);
    if (!(n > 0 && n <= 12)) return false;
    const all = Array.from({ length: n + 1 }, (_, k) => amount(s.min + k * s.step));
    const wide = Math.max(...all.map((x) => String(x).length)) + 1;
    const every = all.map((_, k) => k).find((k) => k && n % k === 0 && (n / k + 1) * wide <= 26) || n;
    return html`<span class="d-handle-stops" aria-hidden="true">${all.filter((_, k) => k % every === 0).map((x) => html`<i key=${x}>${x}</i>`)}</span>`;
  };
  return html`<dl class="d-worth" data-testid="desk-worth">${curves.map((c) => html`<div key=${c.k} class="d-curve" data-series=${c.k + 1}><dt>${c.label}</dt><dd>${amount(c.f(at))}</dd></div>`)}</dl>
    <${Graph} block=${block} vals=${vals} at=${at} setAt=${setAt} />
    <div class="d-handles">${sliders.map((s, i) => html`<${Handle} key=${s.name} name=${s.label || s.name} says=${amount(vals[s.name])} s=${s} value=${vals[s.name]} onValue=${(v) => set(s.name, v)} place=${i ? undefined : place} stops=${stops(s)} />`)}
      <${Handle} at name=${x.label} says=${amount(at)} s=${{ min: x.min, max: x.max, step: plotModel.step(x) }} value=${at} onValue=${setAt} testid="desk-handle-at" /></div>`;
}

const DRAWN = { plot: Plot, 'queue-sim': Queue, 'trace-table': Rows, calc: Sum, graph: GraphWalk };

// again: it is shown again beside later words, as it was at the end: nothing in it is a task.
// tried: useTried. shown: it stands in front (false: another tab does)
export function Tool(props) {
  const o = useOpens();
  const { block, shown = true, children } = props;
  if (o.shut(block)) return html`<${Surface} name="tool" aria-label=${block.title} data-testid="desk-tool" hidden=${!shown}>${children}<h2 class="d-picture-name">${block.title}</h2><${Waiting} why=${o.why} /></${Surface}>`;
  return html`<${Worked} ...${props} woke=${o.woke(block)} />`;
}

function Worked({ block, tried, shown = true, lit, again, narrow, flat, woke, children }) {
  const open = tried.open(block);
  const done = tried.done(block);
  const [fresh, setFresh] = useState(null);           // the one he has just done: what it shows stays until he goes on
  const [first] = useState(() => done.length);
  useEffect(() => { if (done.length > first) setFresh(done.at(-1).id); }, [done.length]);
  const all = again ? [] : block.tasks || [];
  const says = done.find((t) => t.id === fresh) || (open ? null : done.at(-1));
  const next = (!again && open) || null;
  const Drawn = DRAWN[block.widget];
  const W = !Drawn && WIDGETS[block.widget]?.Component;
  const look = (vars, his) => { if (his !== false) tried.look(block, vars); };
  return html`<${Surface} name="tool" data-woke=${on(woke)} data-narrow=${on(narrow)} data-kind=${block.widget} aria-label=${block.title} data-testid="desk-tool" hidden=${!shown}>${children}
    <h2 class="d-picture-name">${block.title}</h2>${block.goal_md && !again && html`<div class="d-tool-goal"><${Md} src=${block.goal_md} /></div>`}
    ${Drawn ? html`<${Drawn} block=${block} onState=${look} again=${again} narrow=${narrow} lit=${lit && !!next} place=${next ? 'try' : undefined} />`
    : html`<div class="d-tool-stage" data-place=${next ? 'try' : undefined}>${W && html`<${W} params=${block.params || {}} onState=${look} again=${again} narrow=${narrow} flat=${flat} />`}</div>`}
    ${all.length > 0 && html`<div class="d-tries" aria-live="polite">
      ${says && html`<div class="d-try" data-done data-testid="desk-aha"><${Mark} is="ok" /><p><${Md} inline src=${says.aha_md} /></p></div>`}
      ${next && html`<div class="d-try" data-testid="desk-try"><${Ic} n="pen" /><p>${all.length > 1 && html`<b>${all.indexOf(next) + 1} of ${all.length}</b> `}<${Md} inline src=${next.prompt} /></p></div>`}
    </div>`}
    ${block.caption_md && !narrow && html`<p class="d-picture-more"><${Md} inline src=${block.caption_md} /></p>`}
  </${Surface}>`;
}
