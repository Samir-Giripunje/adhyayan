// The House's world on home: the night (or morning) sky, and the course as a house with a room for each unit, whose
// lamps are the learner's lessons. The words beside it are the shared page's (app/views/pages/home.js).
import { html, useState, useEffect, useMemo, useRef, cx } from '../../lib.js';
import { roomLamps, tonight, numberWord } from '../../core/house.js';
import { Building } from '../plain/building.js';
import { ROOMS, house, PLACE, FH, floorTop } from './art.js';
import { Picture } from './pictures.js';
import { readyRoom } from './room.js';
import { Ic, Defs, skyBody } from './common.js';

export const drawable = (courseId, story) => courseId === 'python' && story.stages.map((s) => s.units.length).join() === '3,4,5,3,2,4';

const BOX = '-40 -872 900 900';
const stateKey = (st) => st.map((v) => v.join('')).join('.');

// The inside of the house's drawing. The names of the floors are words of the page, not of the picture (they stay
// sharp and are read aloud), so the drawing's own are left out.
export function houseBody(th, lamps, exams) {
  return house(th, { unit: (n) => lamps[n - 1], exam: (i) => exams[i], title: () => '' }).replace(/<text class="stname"[\s\S]*?<\/text>/g, '');
}

export function houseState(story, full) {
  const lamps = Array.from({ length: 21 }, (_, i) => { const u = story.units[i]; const count = ROOMS[i + 1].lamps.length; return full ? Array(count).fill(1) : roomLamps(u, count); });
  const exams = story.stages.map((s) => (full || s.passed ? 1 : 0));
  return { lamps, exams };
}

function HouseDrawing({ view, onUnit, th }) {
  const { story } = view;
  const [all, setAll] = useState(false);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [tip, setTip] = useState(null);
  const box = useRef();
  const now = useMemo(() => houseState(story, false), [story]);
  const full = useMemo(() => houseState(story, true), [story]);
  // The finished house is painted while nothing else happens, so that the click costs nothing.
  useEffect(() => { const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  const sig = stateKey(now.lamps) + now.exams.join('');
  // The room the learner is most likely to open is painted while nothing else happens; any other when it is pointed at.
  useEffect(() => { if (!story.here) return undefined; const t = setTimeout(() => readyRoom(story.here, th), 1400); return () => clearTimeout(t); }, [story, th]);
  const point = (u) => (e) => { readyRoom(u, th); setTip({ u, r: e.currentTarget.getBoundingClientRect() }); };
  const into = (u) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !box.current) return onUnit(u);
    const H = box.current, p = PLACE[u.n], w = H.offsetWidth, side = Math.max(430, Math.min(520, innerWidth * 0.315)) + 18;
    const q = w / 900, k = (innerWidth - side) / (p.w * q), r = H.getBoundingClientRect(), fy = (p.y + 94 + 872) * q;
    setTip(null);
    setZoom(`translate(${side - (p.x + 40) * q * k - r.left}px,${innerHeight - 44 - fy * k - r.top}px) scale(${k})`);
    setTimeout(() => onUnit(u), 420);
    return undefined;
  };
  return html`<div class=${cx('hs-house', zoom && 'zoom')} ref=${box} style=${zoom ? `transform:${zoom}` : ''} role="group" aria-label=${`The house: ${story.units.length} rooms, one for each unit`}>
    <${Picture} name=${`house|${th}|${sig}`} viewBox=${BOX} draw=${() => houseBody(th, now.lamps, now.exams)} cls="hs-now" />
    ${ready && html`<${Picture} name=${`house|${th}|full`} viewBox=${BOX} draw=${() => houseBody(th, full.lamps, full.exams)} cls=${cx('hs-full', all && 'show')} />`}
    ${story.stages.map((s, i) => { const x = (i >= 4 ? 133 : -17) + 22, y = floorTop(i) - 11; return html`<span key=${s.id} class="hs-stname" style=${`left:${(x + 40) / 9}%;top:${(y + 872) / 9}%`}>${s.n}<span>${s.title}</span></span>`; })}
    ${story.units.map((u) => { const p = PLACE[u.n]; return html`<button type="button" key=${u.id} class="hs-door" data-unit=${u.id} aria-label=${`Unit ${u.n}: ${u.title}`} style=${`left:${(p.x + 40) / 9}%;top:${(p.y + 872) / 9}%;width:${p.w / 9}%;height:${FH / 9}%`}
      onClick=${() => into(u)} onPointerEnter=${point(u)} onPointerLeave=${() => setTip(null)} onFocus=${(e) => e.currentTarget.matches(':focus-visible') && point(u)(e)} onBlur=${() => setTip(null)}></button>`; })}
  </div>
  ${tip && html`<div class="hs-tip" role="status" style=${`${tip.r.right + 330 > innerWidth ? `right:${innerWidth - tip.r.left + 10}px` : `left:${tip.r.right + 10}px`};top:${tip.r.top + tip.r.height / 2}px`}>
    <small>Unit ${tip.u.n}<span>${tip.u.lit ? `${tip.u.lit} of ${tip.u.total} lessons done` : `${tip.u.total} lessons`}</span></small><h3>${tip.u.title}</h3></div>`}
  <div class="hs-foot">
    <button type="button" class="lk-key lk-quiet" data-testid="house-done" aria-pressed=${all} onClick=${() => { setReady(true); setAll(!all); }}><${Ic} n="lamp" /><span>${all ? `Back to ${tonight(new Date().getHours())}` : 'See the house when you are done'}</span></button>
    <button type="button" class="lk-key lk-quiet" data-testid="all-units" onClick=${() => onUnit(null)}><${Ic} n="list" />All ${story.units.length} units</button>
  </div>`;
}

// On home: the sky, and the house (or, for a course it has not drawn, the plain building and the list of its units).
export function HomeWorld({ view, onUnit, th }) {
  const { story, courseId } = view;
  return html`<${Defs} />
    <${Picture} name=${`sky|${th}|home`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th)} cls="hs-sky" />
    ${drawable(courseId, story) ? html`<${HouseDrawing} view=${view} onUnit=${onUnit} th=${th} />` : html`<div class="hs-plain"><${Building} story=${story} onUnit=${onUnit} /><button type="button" class="lk-key lk-quiet" data-testid="all-units" onClick=${() => onUnit(null)}><${Ic} n="list" />All ${numberWord(story.units.length)} units</button></div>`}`;
}
