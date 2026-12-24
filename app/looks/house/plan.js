// The House's drawings on the page of the whole course: the house itself, small, as the way around; and over each unit its
// room, as its lamps are lit now. Beside them the sky the other pages stand under.
import { html, useRef, useState, useEffect, cx } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { Picture } from './pictures.js';
import { houseOf, lightOf, lightKey, drawHouse } from './houses.js';
import { scene, FH } from './art.js';
import { Defs, skyBody } from './common.js';

const pc = (v, of) => `${((100 * v) / of).toFixed(3)}%`;

export function Ground({ th }) {
  return html`<${Defs} /><${Picture} name=${`sky|${th}|ground`} viewBox="0 0 1440 900" par="xMidYMax slice" draw=${() => skyBody(th, { village: false, moon: 470 })} cls="hs-sky" />`;
}

export function PlanWorld({ view, th, seen, onUnit }) {
  const { story } = view;
  const H = houseOf(view.courseId, story);
  if (!H) return null;
  const at = H.box, st = lightOf(H, story, false);
  return html`<div class="hs-plan" style=${`aspect-ratio:${at.w} / ${at.h}`} role="group" aria-label="The house, a room for each unit">
    <${Picture} name=${`house|${H.key}|${th}|plan|${lightKey(st)}`} viewBox=${H.viewBox} draw=${() => drawHouse(H, th, st)} />
    ${story.units.map((u) => { const p = H.place[u.n]; return p && html`<button type="button" key=${u.id} class="hs-planroom" data-content data-unit=${u.id} data-is=${cx(seen === u.id && 'seen', story.stands?.unit === u.id && 'here') || undefined} aria-label=${`Go to unit ${u.n}: ${u.title}`} title=${`${u.n}. ${u.title}`}
      style=${`left:${pc(p.x - at.x, at.w)};top:${pc(p.y - at.y, at.h)};width:${pc(p.w, at.w)};height:${pc(FH, at.h)}`} onClick=${() => onUnit(u)}></button>`; })}
  </div>`;
}

// A room as wide as its place, painted when it comes near: the page may have thirty of them.
export function RoomSign({ view, unit, th }) {
  const holder = useRef();
  const [near, setNear] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) { setNear(true); o.disconnect(); } }, { rootMargin: '700px 0px' });
    o.observe(holder.current);
    return () => o.disconnect();
  }, []);
  const H = houseOf(view.courseId, view.story), R = H?.rooms[unit.n];
  const lamps = R ? roomLamps(unit, R.lamps.length) : [];
  const box = R && (R.w === 1000 ? '20 262 960 420' : `0 0 ${R.w} ${FH + 6}`);
  return html`<div class="hs-roomsign" ref=${holder} aria-hidden="true">${near && R && html`<${Picture} name=${`sign|${H.key}|${unit.n}|${th}|${lamps.join('_')}`} viewBox=${box} par="xMidYMax slice" draw=${() => scene(R, th, lamps)} />`}</div>`;
}
