// The House's world on home: the night (or morning) sky, and the course as a house with a room for each unit, whose
// lamps are the learner's lessons. The words beside it are the shared page's (app/views/pages/home.js).
import { html, useState, useEffect, useMemo, useRef, cx } from '../../lib.js';
import { tonight } from '../../core/house.js';
import { Picture } from './pictures.js';
import { houseOf, lightOf, lightKey, drawHouse } from './houses.js';
import { FH } from './art.js';
import { readyRoom } from './room.js';
import { Ic, Defs, skyBody } from './common.js';

const pc = (v, of) => `${((100 * v) / of).toFixed(3)}%`;

function HouseDrawing({ view, onUnit, th }) {
  const { story } = view;
  const [all, setAll] = useState(false);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [tip, setTip] = useState(null);
  const box = useRef();
  const H = houseOf(view.courseId, story), at = H.box;
  const now = useMemo(() => lightOf(H, story, false), [story]);
  const full = useMemo(() => lightOf(H, story, true), [story]);
  // The finished house is painted while nothing else happens, so that the click costs nothing.
  useEffect(() => { const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  const sig = lightKey(now);
  // The room the learner is most likely to open is painted while nothing else happens; any other when it is pointed at.
  useEffect(() => { if (!story.here) return undefined; const t = setTimeout(() => readyRoom(H, story.here, th), 1400); return () => clearTimeout(t); }, [story, th]);
  const point = (u) => (e) => { readyRoom(H, u, th); setTip({ u, r: e.currentTarget.getBoundingClientRect() }); };
  const into = (u) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !box.current) return onUnit(u);
    const el = box.current, p = H.place[u.n], w = el.offsetWidth, side = Math.max(430, Math.min(520, innerWidth * 0.315)) + 18;
    const q = w / at.w, k = (innerWidth - side) / (p.w * q), r = el.getBoundingClientRect(), fy = (p.y + 94 - at.y) * q;
    setTip(null);
    setZoom(`translate(${side - (p.x - at.x) * q * k - r.left}px,${innerHeight - 44 - fy * k - r.top}px) scale(${k})`);
    setTimeout(() => onUnit(u), 420);
    return undefined;
  };
  return html`<div class=${cx('hs-house', zoom && 'zoom')} ref=${box} style=${`--house-w:${at.w};--house-h:${at.h};${zoom ? `transform:${zoom}` : ''}`} role="group" aria-label=${`The house: ${story.units.length} rooms, one for each unit`}>
    <${Picture} name=${`house|${H.key}|${th}|${sig}`} viewBox=${H.viewBox} draw=${() => drawHouse(H, th, now)} cls="hs-now" />
    ${ready && html`<${Picture} name=${`house|${H.key}|${th}|full`} viewBox=${H.viewBox} draw=${() => drawHouse(H, th, full)} cls=${cx('hs-full', all && 'show')} />`}
    ${H.floors.filter((f) => f.stage != null).map((f) => { const s = story.stages[f.stage]; return html`<span key=${s.id} class="hs-stname" style=${`left:${pc(f.x + 5 - at.x, at.w)};top:${pc(f.y - 11 - at.y, at.h)}`}>${s.n}<span>${s.title}</span></span>`; })}
    ${story.units.map((u) => { const p = H.place[u.n]; return p && html`<button type="button" key=${u.id} class="hs-door" data-unit=${u.id} aria-label=${`Unit ${u.n}: ${u.title}`} style=${`left:${pc(p.x - at.x, at.w)};top:${pc(p.y - at.y, at.h)};width:${pc(p.w, at.w)};height:${pc(FH, at.h)}`}
      onClick=${() => into(u)} onPointerEnter=${point(u)} onPointerLeave=${() => setTip(null)} onFocus=${(e) => e.currentTarget.matches(':focus-visible') && point(u)(e)} onBlur=${() => setTip(null)}></button>`; })}
  </div>
  ${tip && html`<div class="hs-tip" role="status" style=${`${tip.r.right + 330 > innerWidth ? `right:${innerWidth - tip.r.left + 10}px` : `left:${tip.r.right + 10}px`};top:${tip.r.top + tip.r.height / 2}px`}>
    <small>Unit ${tip.u.n}<span>${tip.u.lit ? `${tip.u.lit} of ${tip.u.total} lessons done` : `${tip.u.total} lessons`}</span></small><h3>${tip.u.title}</h3></div>`}
  <div class="hs-foot">
    <button type="button" class="lk-key lk-quiet" data-testid="house-done" aria-pressed=${all} onClick=${() => { setReady(true); setAll(!all); }}><${Ic} n="lamp" /><span>${all ? `Back to ${tonight(new Date().getHours())}` : 'See the house when you are done'}</span></button>
    <button type="button" class="lk-key lk-quiet" data-testid="all-units" onClick=${() => onUnit(null)}><${Ic} n="list" />All ${story.units.length} units</button>
  </div>`;
}

// On home: the sky, and the house.
export function HomeWorld({ view, onUnit, th }) {
  return html`<${Defs} />
    <${Picture} name=${`sky|${th}|home`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th)} cls="hs-sky" />
    ${houseOf(view.courseId, view.story) && html`<${HouseDrawing} key=${view.courseId} view=${view} onUnit=${onUnit} th=${th} />`}`;
}
