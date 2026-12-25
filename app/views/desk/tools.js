// The tools a lesson can put on the desk besides the graph (tool.js): a queue with its workers, a table that comes row by
// row, and a sum with its numbers to change. Each tells the page how it stands (onState), so that what there is to try is
// ticked by itself. lit: his next move is in the tool. place: where the guide stands.
import { html, Md, useRef, useState, useMemo, useLayoutEffect } from '../../lib.js';
import { Key, on } from '../../looks/kit.js';
import { evalOutputs } from '../../core/expr.js';
import { queueParams, queueControls, queueVars, queueChart, fmtQ, fmtFine, sayRate } from '../../core/queue.js';
import { useRoom } from './small.js';
import { sayNumber } from '../../core/say-number.js';

const clean = (v) => +(+v).toFixed(6);

// One number he sets: along a line and, where one step matters (by), up and down by one. s: { min, max, step }
export function Handle({ name, says, s, value, onValue, place, by = false, at = false, stops, testid = 'desk-handle' }) {
  const step = s.step || 1;
  const set = (v) => onValue(clean(Math.max(s.min ?? -Infinity, Math.min(s.max ?? Infinity, v))));
  const line = Number.isFinite(s.min) && Number.isFinite(s.max);
  const key = (d, sign) => html`<button type="button" class="d-by" aria-label=${`${d < 0 ? 'Less' : 'More'}: ${name}`} disabled=${d < 0 ? value <= s.min : value >= s.max} onClick=${() => set(value + d * step)}>${sign}</button>`;
  return html`<div class="d-handle" data-is=${at ? 'at' : undefined} data-by=${on(by)}><span class="d-handle-name" data-place=${place}>${name}</span>
    ${by ? html`<span class="d-by-row">${key(-1, '−')}<output>${says}</output>${key(1, '+')}</span>` : html`<output>${says}</output>`}
    ${line && html`<input type="range" min=${s.min} max=${s.max} step=${step} value=${value} aria-label=${name} aria-valuetext=${String(says)} data-testid=${testid} style=${`--at:${((value - s.min) / (s.max - s.min)) * 100}%`} onInput=${(e) => set(+e.target.value)} />`}
    ${stops}</div>`;
}

// ── a queue ── jobs waiting, second by second; a wall of work that grows while the peak lasts and is worked off after it
const Q = { workers: ['Workers', ''], job_s: ['Seconds per job', ' s'], arrivals: ['Arrivals a second', ' a second'], cap: ['The next step takes', ' a second'], limit: ['Jobs that may wait', ''] };
// The workers one by one when the next step takes only so many: who can work, who is held back. Too many to count
// become two lengths of one bar.
const CREW_DOTS = 120;
function Crew({ crew, most }) {
  const all = crew.busy + crew.waiting;
  return html`<div class="d-crew" data-testid="desk-crew">
    ${most <= CREW_DOTS ? html`<span class="d-crew-row" aria-hidden="true">${Array.from({ length: all }, (_, i) => html`<i key=${i} data-held=${on(i >= crew.busy)}></i>`)}</span>`
    : html`<span class="d-crew-bar" aria-hidden="true" style=${`--at:${(crew.busy / all) * 100}%`}></span>`}
    <span class="d-crew-says"><b>${fmtQ(crew.busy)}</b> worker${crew.busy === 1 ? '' : 's'} can work${crew.waiting > 0 && html` · <b data-held>${fmtQ(crew.waiting)}</b> held back by the next step`}</span></div>`;
}
export function Queue({ block, onState, place }) {
  const { params } = block;
  const P = useMemo(() => queueParams(params), [params]);
  const [v, setV] = useState({ workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value, limit: P.limit?.value, cap: P.cap?.value });
  const [answered, setAnswered] = useState(0);
  const box = useRef();
  const room = useRoom(box);
  const m = useMemo(() => queueChart(P, params, v, { w: Math.max(320, Math.min(room.w, 1100)), h: Math.max(160, Math.min(room.h, 620)) }), [P, v, room]);
  const tell = (x, a) => onState(queueVars(P, { ...x, answered: a }));
  const set = (k, x) => { const next = { ...v, [k]: x }; setV(next); tell(next, answered); };
  return html`<div class="d-drawing d-graph" data-kind="queue" ref=${box}>${room.w > 0 && html`<svg viewBox=${`0 0 ${m.w} ${m.h}`} width=${m.w} height=${m.h} role="img" aria-label=${`${block.alt} Now: ${m.says}. ${m.reads.map((r) => `${r.label} ${r.value}`).join('. ')}`}>
      <g class="d-graph-grid">${m.yTicks.map((t) => html`<path key=${`y${t.v}`} d=${`M${m.l} ${t.y}H${m.r}`} /><text x=${m.l - 10} y=${t.y + 4.5} text-anchor="end">${t.say}</text>`)}
        ${m.xTicks.map((t) => html`<text key=${`x${t.v}`} x=${t.x} y=${m.b + 19} text-anchor="middle">${t.say}</text>`)}</g>
      <text class="d-graph-axis" x="0" y=${m.t - 12}>${m.yName}</text><text class="d-graph-axis" x=${m.r} y=${m.h - 3} text-anchor="end">${m.xName}</text>
      <g class="d-curve" data-series="1" data-moved=${on(m.moved)}><path data-under d=${m.area} />${m.moved && html`<path data-was d=${m.was} />`}<path d=${m.line} /></g>
      <path class="d-graph-base" d=${`M${m.l} ${m.b}H${m.r}`} />
      ${m.roof && html`<g class="d-graph-roof">${m.roof.y != null && html`<path class="d-roof-line" d=${`M${m.l} ${m.roof.y}H${m.r}`} />`}${m.roof.full && html`<path class="d-roof-full" d=${m.roof.full} />`}
        <text x=${m.r} y=${m.roof.y == null ? m.t - 12 : m.roof.y - 7} text-anchor="end">${m.roof.says}</text></g>`}
      ${m.marks.map((k) => html`<g class="d-graph-mark" key=${k.id} data-mark=${k.id} data-warn=${on(k.warn)}>${k.to != null && html`<path d=${`M${k.x} ${k.y - 12}V${k.to}`} />`}<text x=${k.tx} y=${k.y} text-anchor=${k.anchor}>${k.text}</text></g>`)}
      ${m.marks.filter((k) => k.to != null && k.id !== 'peak').map((k) => html`<g class="d-graph-point d-curve" data-series="1" key=${`${k.id}.`}><circle cx=${k.x} cy=${k.to} r="5" /></g>`)}
    </svg>`}</div>
    <p class="d-tool-sum">${m.says}</p>
    ${m.crew && html`<${Crew} crew=${m.crew} most=${Number.isFinite(P.workers.max) ? P.workers.max : v.workers} />`}
    <dl class="d-worth" data-testid="desk-worth">${m.reads.filter((r) => r.value).map((r) => html`<div key=${r.id} data-warn=${on(r.warn)} data-readout=${r.id}><dt>${r.label}</dt><dd>${r.value}</dd></div>`)}</dl>
    <div class="d-handles">${queueControls(P).map(([k, c], i) => html`<${Handle} key=${k} name=${c.label || Q[k][0]} says=${k === 'arrivals' || k === 'cap' ? sayRate(v[k], Q[k][1]) : `${(k === 'job_s' ? fmtFine : fmtQ)(v[k])}${Q[k][1]}`} s=${c} value=${v[k]} onValue=${(x) => set(k, x)} by place=${i ? undefined : place} />`)}
      ${params.answer && html`<div class="d-tool-answer"><${Key} name="hand" data-testid="desk-tool-answer" onClick=${() => { setAnswered(v.workers); tell(v, v.workers); }}>${typeof params.answer === 'string' ? params.answer : 'This is my answer'}</${Key}>
        ${answered > 0 && html`<span class="d-soft">Your answer: ${fmtQ(answered)} worker${answered === 1 ? '' : 's'}</span>`}</div>`}</div>`;
}

// ── a table that comes row by row ── he says what the next row will be, then looks. The first row is filled in from
// the start, so it shows what a row is before anything is asked of him.
export function Rows({ block, onState, again, lit, place }) {
  const { columns = [], rows = [], caption } = block.params;
  const first = Math.min(1, rows.length);
  const [n, setN] = useState(again ? rows.length : first);
  const box = useRef();
  const go = (k) => { setN(k); onState({ revealed: k }); if (k) requestAnimationFrame(() => box.current?.querySelector(`tbody tr:nth-child(${Math.min(k + 1, rows.length)})`)?.scrollIntoView({ block: 'nearest' })); };
  const cell = (c) => html`<${Md} inline src=${String(c)} />`;
  return html`<div class="d-tool-rows d-table" ref=${box} tabindex="0" data-testid="desk-rows"><table><thead><tr>${columns.map((c) => html`<th scope="col">${cell(c)}</th>`)}</tr></thead>
      <tbody>${rows.map((r, i) => html`<tr key=${i} data-is=${i >= n ? (i === n ? 'next' : 'later') : undefined} data-now=${on(i === n - 1)}>${r.map((c, k) => html`<td>${i < n ? cell(c) : html`<i aria-hidden="true">${i === n && !k ? '?' : ''}</i>`}</td>`)}</tr>`)}</tbody></table></div>
    <footer class="d-picture-foot"><button type="button" class="d-quiet d-step-back" disabled=${n <= first} data-testid="desk-rows-again" onClick=${() => go(first)}>Start again</button>
      <p class="d-picture-says" aria-live="polite"><span class="d-picture-count">Row ${n} of ${rows.length}</span> ${caption && html`<${Md} inline src=${caption} />`}</p>
      <${Key} name="step" after="down" lit=${lit} place=${place} disabled=${n >= rows.length} data-testid="desk-row" onClick=${() => go(n + 1)}>Next row</${Key}></footer>`;
}

// A short tool in a tall panel: when what it says fills less than two thirds of the room, it takes more of it (data-roomy:
// each look draws its figures larger, with more air). Measured as it stands small, so the two do not take turns.
function useRoomy(ref) {
  useLayoutEffect(() => {
    const el = ref.current?.closest('.d-tool');
    if (!el) return undefined;
    const look = () => {
      el.removeAttribute('data-roomy');
      const tall = [...el.children].filter((c) => !c.hidden && getComputedStyle(c).position !== 'absolute')
        .reduce((n, c) => n + (c.matches('.d-sum') ? [...c.children].reduce((a, x) => a + x.offsetHeight, 0) : c.offsetHeight), 0);
      el.toggleAttribute('data-roomy', el.clientHeight > 0 && tall < (el.clientHeight * 2) / 3);
    };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
}

// ── a sum ── the numbers that go in, and what comes out, line under line. The last line is what it is all for.
export function Sum({ block, onState, place }) {
  const { inputs = [], outputs = [] } = block.params;
  const [vals, setVals] = useState(() => Object.fromEntries(inputs.map((i) => [i.name, i.value ?? 0])));
  const out = useMemo(() => evalOutputs(outputs, vals), [outputs, vals]);
  const set = (k, x) => { const next = { ...vals, [k]: x }; setVals(next); onState(evalOutputs(outputs, next)); };
  const sum = useRef();
  useRoomy(sum);
  return html`<div class="d-handles d-sum-in">${inputs.map((s, i) => html`<${Handle} key=${s.name} name=${s.label || s.name} says=${sayNumber(+vals[s.name], 6)} s=${s} value=${vals[s.name]} onValue=${(x) => set(s.name, x)} by place=${i ? undefined : place} />`)}</div>
    <dl class="d-sum" ref=${sum} data-testid="desk-sum" aria-live="polite">${outputs.map((o, i) => html`<div key=${o.name} data-last=${on(i === outputs.length - 1)}><dt>${o.label || o.name}</dt><dd>${sayNumber(out[o.name], o.digits ?? 3)}</dd></div>`)}</dl>`;
}
