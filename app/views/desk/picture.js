// The right side when the lesson shows a picture: it has the whole desk. A picture in steps goes one step at a time with
// the key at its foot (or the arrow keys), and may stop for a question or a note.
//
// The picture of the lessons is the one of names and values: which name holds which value while a program runs. It is
// drawn here, from the same measured layout as before (app/core/diagram-layout.js): names as tags, values in boxes, an
// arrow between them. The other kinds are drawn by app/views/diagram.js.
import { html, Md, useRef, useState, useMemo, useLayoutEffect, useEffect, useMeasured } from '../../lib.js';
import { Ic, Key, Surface, on } from '../../looks/kit.js';
import { layoutMemory, layoutDiagram, approxMeasure } from '../../core/diagram-layout.js';
import { playSteps, steppedFrom, pauseBefore, veilCut, diagramText, PLAYABLE } from '../../core/diagram.js';
import { targetKey } from '../../core/traceback.js';
import { pyLines } from '../../core/codehtml.js';
import { Body, measure, useFonts } from '../diagram.js';
import { turnSig, cleanTurn, freshTurn, cleanPics, pauseDone } from '../../core/kept.js';
import { phaseOf } from '../../core/stops.js';
import { faultsOf } from './fault.js';
import { useLinked } from './linked.js';
import { quietMotion } from '../../motion.js';
import { fit } from '../../core/picture-fit.js';
import { Question } from './question.js';
import { useOpens, Waiting } from '../../opens.js';
import { useRoom } from './small.js';

// Whether the box cuts off the end of its drawing: then the page says so, and offers the whole.
function useGoesOn(box) {
  // (the line that says so takes its height from the drawing, so it may not agree with itself: then it stays said)
  const [on_, set] = useMeasured(false, { best: () => true });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const look = () => set(el.scrollHeight > el.clientHeight + 4);
    const watch = new ResizeObserver(look);
    for (const x of [el, ...el.children]) watch.observe(x);
    look();
    return () => watch.disconnect();
  });
  return on_;
}
const COUNT = { memory: 'Step', sequence: 'Message', flow: 'Arrow' };
const BIG = 1.42;     // a drawing is never blown up further than this
const isText = (v) => /^[rbf]?['"]/.test(String(v));

// Where he is in a picture, and where it can go. state: what the lesson kept (cleanPics).
export function pictureAt(block, state) {
  const whole = playSteps(block);
  const stepped = PLAYABLE.has(block.kind) && whole.length > 1;
  const pics = cleanPics(block, state) || { at: whole.length - 1, ask: null, pauses: {} };
  // The lesson wants it walked through. Once every stop is passed and he has put a fault in it, the walk is the fault's.
  const stops = () => (block.pauses || []).every((x) => pauseDone(x, pics.pauses?.[x.before]));
  const leads = stepped && !!steppedFrom(block) && !(pics.fault && stops());
  const fault = leads ? null : pics.fault ?? null;
  const frames = playSteps(block, fault);
  const at = leads ? pics.at : Number.isInteger(state?.free) ? Math.min(state.free, frames.length - 1) : frames.length - 1;
  const pending = leads ? pauseBefore(block, at + 1) : null;
  const asking = pending && pics.ask === pending.before ? pending : null;
  const open = !!asking?.turn && !pauseDone(asking, pics.pauses[asking.before]);
  return { frames, stepped, leads, fault, pics, at, pending, asking, open, last: at >= frames.length - 1 };
}
// for move(): 'step' while there are steps to see, the phase of its question, null when it has been seen
export function picturePhase(block, state) {
  const ask = askOf(block);
  if (ask) { const ph = phaseOf(ask.turn, false, cleanPics(block, state).tap); return ph === 'done' ? null : ph; }
  const p = pictureAt(block, state);
  if (!p.leads) return null;
  if (p.open) return phaseOf(p.asking.turn, p.asking.guess, p.pics.pauses[p.asking.before]);
  return p.last ? null : 'step';
}
// A traceback may ask one question: its parts, or the lines of the program, are the answers. It stands among the words
// (screen.js), so that the traceback and its program have the whole desk.
const askOf = (block) => (block.kind === 'traceback' ? block.spec?.ask || null : null);
export function tapping(block, state, onState) {
  const ask = askOf(block);
  if (!ask) return null;
  const rec = cleanTurn(ask.turn, cleanPics(block, state).tap) || freshTurn(ask.turn);
  const key = (id) => targetKey(block.spec, ask.targets?.[id]);
  const ids = Object.keys(ask.targets || {});
  const set = (r) => onState({ ...cleanPics(block, state), tap: { ...r, sig: turnSig(ask.turn) } });
  return { turn: ask.turn, rec, set, tb: { picked: rec.v ? key(rec.v) : null, verdict: rec.s, tappable: new Set(ids.map(key).filter(Boolean)), onTap: rec.s === 'idle' ? (k) => { const id = ids.find((o) => key(o) === k); if (id) set({ ...rec, v: id }); } : null } };
}
const nextState = (block, p) => {
  if (!p.leads) return { free: Math.min(p.frames.length - 1, p.at + 1) };
  if (p.pending && !p.asking && !pauseDone(p.pending, p.pics.pauses[p.pending.before])) {
    return { ...p.pics, ask: p.pending.before, pauses: p.pending.turn ? p.pics.pauses : { ...p.pics.pauses, [p.pending.before]: { seen: true } } };
  }
  return { ...p.pics, at: Math.min(p.frames.length - 1, p.at + 1), ask: null };
};

// ── names and values ──
const tag = (x, y, w, h) => `M${x + 9} ${y}H${x + w - 4}q4 0 4 4V${y + h - 4}q0 4 -4 4H${x + 9}L${x} ${y + h / 2}z`;

// the layout is the same at every step: the drawing's own size is the largest it ever gets
function useLayoutOf(block) {
  const fonts = useFonts();
  return useMemo(() => (block.kind === 'memory' ? layoutMemory(block.spec, { measure: (t, f) => (fonts ? measure : approxMeasure)(t, f?.mono ? { ...f, size: 13, weight: 600 } : f), width: 680, tag: 14, tight: !!block.spec.code }) : null), [block, fonts]);
}

function Memory({ block, at, room, L }) {
  const S = L.steps[at];
  const now = new Set(at > 0 ? S.changed : []);
  const k = Math.min(BIG, room.w / L.width, room.h / L.height);
  const tagW = (name) => measure(name, { size: 13, mono: true, weight: 600 }) + 26;
  const Value = ({ r, x, w }) => (r.ref ? html`<circle class="d-mem-dot" cx=${r.dotX} cy=${r.y} r="3.6" />` : html`<text class="d-mem-plain" data-type=${isText(r.value) ? 'text' : 'number'} x=${x + w - 12} y=${r.y + 4.5} text-anchor="end">${r.value}</text>`);
  return html`<svg class="d-mem" viewBox=${`0 0 ${L.width} ${L.height}`} width=${Math.round(L.width * k)} height=${Math.round(L.height * k)} role="img" aria-label=${block.alt}>
    <text class="d-mem-head" x=${L.columns.frames.x} y="17">${L.labels.names}</text><text class="d-mem-head" x=${L.columns.objects.x} y="17">${L.labels.values}</text>
    ${S.ghosts.map((g) => html`<g class="d-mem-frame" key=${g.key} data-gone><rect x=${g.x} y=${g.y} width=${g.w} height=${g.h} rx="10" /><text class="d-mem-title" x=${g.x + 12} y=${g.y + 18}>${g.name}</text><text class="d-mem-note" x=${g.x + 12} y=${g.y + 38}>the call is over</text></g>`)}
    ${S.frames.map((f) => html`<g class="d-mem-frame" key=${f.key} data-now=${on(now.has(f.key))}><rect x=${f.x} y=${f.y} width=${f.w} height=${f.h} rx="10" /><text class="d-mem-title" x=${f.x + 12} y=${f.y + 18}>${f.name}</text>
      ${f.rows.map((r) => html`<g class="d-mem-name" key=${r.key} data-now=${on(now.has(r.key))}><path d=${tag(f.x + 8, r.y - 10.5, tagW(r.name), 21)} /><text x=${f.x + 25} y=${r.y + 4.5}>${r.name}</text><${Value} r=${r} x=${f.x} w=${f.w} /></g>`)}</g>`)}
    ${S.objects.map((o) => html`<g class="d-mem-value" key=${o.key} data-now=${on(now.has(o.key))} data-type=${isText(o.label) || o.type === 'str' ? 'text' : /^(int|float|bool)$/.test(o.type) ? 'number' : 'thing'}>
      <rect x=${o.x} y=${o.y} width=${o.w} height=${o.rows.length ? o.h : 28} rx="8" />${o.rows.length > 0 && html`<path class="d-mem-rule" d=${`M${o.x + 1} ${o.y + 26}h${o.w - 2}`} />`}
      ${!o.hideType && html`<text class="d-mem-type" x=${o.x + 2} y=${o.y - 5}>${o.type}</text>`}<text class="d-mem-label" x=${o.x + 12} y=${o.y + 18}>${o.label}</text>
      ${o.rows.map((r) => html`<g class="d-mem-part" key=${r.key} data-now=${on(now.has(r.key))}><text x=${o.x + 12} y=${r.y + 4.5}>${r.name}</text><${Value} r=${r} x=${o.x} w=${o.w} /></g>`)}</g>`)}
    ${S.arrows.map((a) => html`<g class="d-mem-arrow" key=${`${a.key}>${a.to}`} data-now=${on(now.has(a.key))}><path d=${a.d} pathLength="1" /><polygon points=${a.head.map((p) => p.join()).join(' ')} /></g>`)}
  </svg>`;
}

// The program of the picture: the line that has just run is lit, what ran before it is quieter.
function Listing({ code, line, ran }) {
  const lines = useMemo(() => pyLines(code), [code]);
  // where the program is longer than its room, the line that has just run stays in view
  const list = useRef();
  useLayoutEffect(() => {
    const el = list.current, li = el?.children[line - 1];
    if (!li) return;
    // measured each time: the lines wrap anew when the column changes its width
    const look = () => { const top = li.offsetTop - el.offsetTop; if (top < el.scrollTop || top + li.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 2); };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    return () => sized.disconnect();
  }, [line]);
  return html`<ol ref=${list} class="d-listing cm-s-dark cm-s-desk">${lines.map((l, i) => html`<li key=${i} data-now=${on(line === i + 1)} data-ran=${on(ran.has(i + 1))}><code dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol>`;
}

// The drawing's box in a picture that has a program too (core/picture-fit.js), measured on the panel. What comes and
// goes from step to step (a longer caption) is taken from the program, not from the drawing.
const sameFit = (a, b) => !!a && !!b && a.beside === b.beside && Math.abs((a.w || 0) - (b.w || 0)) < 3 && Math.abs((a.h || 0) - (b.h || 0)) < 3;
const lessFit = (a, b) => (!a || (b.w || b.h) < (a.w || a.h) ? b : a); // two that take turns: the smaller drawing
function useFit(ref, L, code, prints) {
  const [at, set] = useMeasured(null, { same: sameFit, best: lessFit });
  useLayoutEffect(() => {
    const panel = ref.current?.closest('.d-picture');
    if (!L || !code || !panel) return undefined;
    const tall = (el) => { if (!el) return 0; const c = getComputedStyle(el); return el.offsetHeight + parseFloat(c.marginTop) + parseFloat(c.marginBottom); };
    const look = () => {
      const list = panel.querySelector(':scope > .d-listing');
      const box = getComputedStyle(ref.current);
      const px = (...k) => k.reduce((n, x) => n + parseFloat(box[x]), 0);
      const fixed = [...panel.children].filter((el) => !el.matches('.d-listing, .d-drawing, .d-niche, .d-in-words[open]') && getComputedStyle(el).position !== 'absolute');
      const around = getComputedStyle(list);
      const next = fit({ w: L.width, h: L.height, big: BIG, lines: code.split('\n').length, line: list.firstElementChild?.offsetHeight || 30,
        room: { w: panel.clientWidth - px('marginLeft', 'marginRight'), h: panel.clientHeight - fixed.reduce((n, el) => n + tall(el), 0) - px('marginTop', 'marginBottom') - parseFloat(around.marginTop) - parseFloat(around.marginBottom) },
        pad: { x: px('paddingLeft', 'paddingRight'), y: px('paddingTop', 'paddingBottom') } });
      set(next);
    };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(panel);
    return () => sized.disconnect();
  }, [L, code, prints]);
  return at;
}

// What a picture asks on the way, before it goes on. It stands among the words, as every question does, so that the
// picture keeps its room while he thinks about it.
export function PictureAsks({ block, state, onState, move, lit }) {
  const { asking, pics } = pictureAt(block, state);
  const box = useRef();
  const before = asking?.before;
  useEffect(() => { if (before != null) box.current.scrollIntoView({ block: 'nearest', behavior: quietMotion() ? 'auto' : 'smooth' }); }, [before]);
  if (!asking) return null;
  return html`<div class="d-block d-pause" ref=${box}>${asking.turn
    ? html`<${Question} key=${before} block=${asking.turn} rec=${pics.pauses[before]} guess=${!!asking.guess} asked=${move === 'guess'} lit=${lit === 'answer'} onChange=${(r) => onState({ ...pics, pauses: { ...pics.pauses, [before]: { ...r, sig: turnSig(asking.turn) } } })} />`
    : html`<div class="d-callout d-block" data-is="tip"><${Md} src=${asking.note_md} /></div>`}</div>`;
}

// Whether the drawing stays clear with `asks` px of a question under it: as tall as it is drawn when nothing presses on it.
// Pressed into less, its boxes close up until the arrows run through them. A kind whose height cannot be known says no.
export function clearUnder(panel, block, asks) {
  const drawing = panel?.querySelector(':scope > .d-drawing');
  if (!drawing || block.kind === 'traceback' || (block.kind === 'memory' && block.spec.code)) return false;
  const px = (c, ...k) => k.reduce((n, x) => n + parseFloat(c[x] || 0), 0);
  const c = getComputedStyle(drawing);
  const w = drawing.clientWidth - px(c, 'paddingLeft', 'paddingRight');
  if (w <= 0) return false;
  const spec = block.spec || {};
  const many = (spec.nodes?.length || 0) > 5; // few boxes are enlarged into spare room, and need only their own size
  const L = layoutDiagram(block, { width: Math.max(260, Math.min(680, w)), measure, room: many ? { w, h: 1e5 } : undefined });
  if (!L.width) return false;
  // what stays in the panel beside the two: the tabs, the foot. The title and the line about more give their room up.
  const rest = [...panel.children].filter((el) => !el.matches('.d-drawing, .d-picture-asks, .d-picture-name, .d-picture-more, .d-niche') && getComputedStyle(el).position !== 'absolute')
    .reduce((n, el) => n + el.offsetHeight + px(getComputedStyle(el), 'marginTop', 'marginBottom'), 0);
  const left = panel.clientHeight - rest - Math.min(asks + 16, panel.clientHeight * 0.56) - px(c, 'paddingTop', 'paddingBottom', 'marginTop', 'marginBottom');
  return left >= L.height * Math.min(1, w / L.width);
}

// lit: the key is his next move. shown: it stands in front (false: another tab does)
// again: it is shown again beside later words: it can be walked through, but nothing in it is changed.
// under: the screen's question, where the words are too long to have it in sight under them (screen.js).
export function Picture(props) {
  const o = useOpens();
  const { block, shown = true, children } = props;
  if (o.shut(block)) return html`<${Surface} name="picture" aria-label=${block.title || 'Picture'} data-testid="desk-picture-waits" hidden=${!shown}>${children}${block.title && html`<h2 class="d-picture-name">${block.title}</h2>`}<${Waiting} why=${o.why} /></${Surface}>`;
  return html`<${Drawing} ...${props} woke=${o.woke(block)} />`;
}

function Drawing({ block, state, onState, lit, shown = true, again, under = null, woke, children }) {
  // (a picture to look back at is finished, whatever it asked for on its own screen: it can be walked through again)
  const p = pictureAt(again ? { ...block, start: undefined } : block, again && state?.free == null ? undefined : state);
  const box = useRef();
  const room = useRoom(box);
  const goesOn = useGoesOn(box);
  const { spec } = block;
  const L = useLayoutOf(block);
  const [large, setLarge] = useState(false);               // a wide drawing with small words may take the whole window
  const cut = p.leads ? veilCut(block, p.at) : null;
  // walking through it leaves a fault where he put it; looking back at it beside later words leaves his own walk as it was
  const go = (x) => onState(again ? { ...state, ...x } : faultsOf(block) && x.free != null ? { ...cleanPics(block, state), ...x } : x);
  const next = () => { if (!p.last) go(nextState(block, p)); };
  const back = () => { if (p.at > 0) go(p.leads ? { ...p.pics, at: p.at - 1, ask: null } : { free: p.at - 1 }); };
  const keys = useRef();
  keys.current = (e) => {
    if (large && e.key === 'Escape') { e.preventDefault(); setLarge(false); return; }
    if (!shown || !p.stepped || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [role="radio"], [role="tab"], .CodeMirror, .d-read[tabindex]:focus, pre')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  };
  useEffect(() => { const k = (e) => keys.current(e); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const f = p.frames[p.at];
  const faults = faultsOf(block);
  const pics = faults && cleanPics(block, state);
  const walked = p.stepped && (p.leads || state?.free != null);
  // a fault he puts further down is brought into view
  useEffect(() => { if (pics?.fault && room.w > 0) box.current.querySelector('.dg-fz.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [pics?.fault, room.w > 0]);
  // walked through a drawing taller than its room: the arrow he is at stays in view (the names of a sequence stay on top)
  useEffect(() => {
    if (!walked || block.kind === 'memory' || !box.current) return;
    const el = box.current, m = el.querySelector('svg:not(.dg-heads) .is-lit:has(.dg-mtext, .dg-ntext, .dg-atext)');
    if (!m) return;
    const r = m.getBoundingClientRect(), b = el.getBoundingClientRect(), heads = el.querySelector('.dg-heads')?.getBoundingClientRect().height || 0;
    if (r.bottom > b.bottom - 8) el.scrollTop += r.bottom - b.bottom + 24;
    else if (r.top < b.top + heads) el.scrollTop -= b.top + heads - r.top + 8;
  }, [p.at, room.h, goesOn]);
  // the names of a sequence take a ground of their own only while messages pass under them: at rest they stand on the pane's
  useEffect(() => {
    const el = box.current;
    if (!el || block.kind !== 'sequence') return undefined;
    const look = () => el.toggleAttribute('data-under', el.scrollTop > 2);
    look();
    el.addEventListener('scroll', look, { passive: true });
    return () => el.removeEventListener('scroll', look);
  }, [block]);
  const linked = useLinked(block, box, { step: walked ? f?.step ?? null : null, shown });
  const memory = block.kind === 'memory';
  const step = memory ? spec.steps[p.at] : null;
  const ran = useMemo(() => new Set(memory ? spec.steps.slice(0, p.at).map((x) => x.line).filter(Boolean) : []), [block, p.at]);
  const prints = memory && spec.steps.some((x) => (x.output || []).length);
  const place = useFit(box, L, memory ? spec.code : null, prints);
  const printed = useRef();
  useLayoutEffect(() => { const el = printed.current?.querySelector('.d-rows'); if (el) el.scrollTop = el.scrollHeight; }, [p.at]);
  const opens = useOpens(); // a marked part that waits for the answer is not told in words either (a whole picture: Picture)
  const shut = (spec.annotations || []).some((a) => opens.shut(a));
  const lines = useMemo(() => diagramText(block, cut, shut, p.fault), [block, cut, shut, p.fault]);
  const tap = tapping(block, state, onState);
  const resting = p.stepped && !p.leads && state?.free == null; // it may be walked through, and need not be
  const drawn = block.kind === 'chart' && spec.series?.length > 1 ? 34 : 0;
  return html`<${Surface} name="picture" data-woke=${on(woke)} data-kind=${block.kind} data-code=${on(memory && spec.code)} data-fit=${place ? (place.beside ? 'beside' : 'under') : undefined} data-large=${on(large)} aria-label=${block.title} data-testid="desk-picture" hidden=${!shown}>${children}
    <h2 class="d-picture-name">${block.title}</h2>
    ${memory && spec.code && html`<${Listing} code=${spec.code} line=${step.line} ran=${ran} />`}
    <div class="d-drawing" ref=${box} style=${place ? (place.beside ? `width:${place.w}px` : `height:${place.h}px`) : undefined}>${room.w > 0 && (memory ? html`<${Memory} block=${block} at=${p.at} room=${room} L=${L} />` : html`<${Body} block=${block} at=${p.leads || state?.free != null ? p.at : -1} width=${Math.min(room.w, 960)} room=${room} tb=${tap?.tb} cut=${cut} told=${p.fault} ...${linked} fault=${pics?.fault ?? null} onFault=${faults && !again ? (id) => onState({ ...pics, fault: id }) : null} />`)}</div>
    ${prints && html`<div class="d-printed d-picture-printed" ref=${printed} data-testid="desk-picture-printed"><p class="d-printed-name" data-extra><span>Printed</span></p>
      ${(step.output || []).length ? html`<ol class="d-rows">${step.output.map((l, i) => html`<li key=${i} data-new=${on(i >= (spec.steps[p.at - 1]?.output || []).length)}><span>${l}</span></li>`)}</ol>` : html`<p class="d-soft">Printed nothing yet</p>`}</div>`}
    <footer class="d-picture-foot">
      ${p.stepped && !resting ? html`<button type="button" class="d-quiet d-step-back" disabled=${p.at <= 0} data-testid="desk-step-back" onClick=${back}><${Ic} n="left" />Step back</button>
        <p class="d-picture-says" aria-live="polite"><span class="d-picture-count">${f?.fault ? 'The fault' : `${COUNT[block.kind] || 'Step'} ${p.frames.slice(0, p.at + 1).filter((x) => !x.fault).length} of ${p.frames.filter((x) => !x.fault).length}`}</span> <span>${f?.caption}</span></p>
        <${Key} name="step" after="right" lit=${lit === 'step'} place="step" disabled=${p.last} data-testid="desk-step" onClick=${next}>${p.open ? 'Skip this one' : `Next ${(COUNT[block.kind] || 'Step').toLowerCase()}`}</${Key}>`
      : html`<p class="d-picture-says">${block.caption_md && html`<${Md} inline src=${block.caption_md} />`}${block.kind === 'image' && html` <span class="d-soft">${[spec.credit, spec.licence].filter(Boolean).join(' · ')}</span>`}</p>
        ${resting && html`<${Key} name="step" after="right" data-testid="desk-step-through" onClick=${() => go({ free: 0 })}>Step through it</${Key}>`}`}
      ${(large || (block.kind === 'image' && spec.width > room.w * 1.08)) && html`<${Key} name="larger" data-testid="desk-larger" onClick=${() => setLarge(!large)}>${large ? 'Back to the lesson' : 'Larger'}</${Key}>`}
    </footer>
    ${under && html`<div class="d-picture-asks" data-testid="desk-under-picture">${under}</div>`}
    ${goesOn && !large && block.kind !== 'image' && html`<p class="d-picture-more" data-testid="desk-goes-on">The picture goes on below. <button type="button" class="d-link" data-testid="desk-see-whole" onClick=${() => setLarge(true)}>See it whole</button></p>`}
    ${p.stepped && !resting && block.caption_md && html`<p class="d-picture-more"><${Md} inline src=${block.caption_md} /></p>`}
    ${lines.length > 0 && html`<details class="d-in-words"><summary>In words</summary><ol>${lines.map((l) => html`<li>${l}</li>`)}</ol></details>`}
  </${Surface}>`;
}
