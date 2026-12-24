// The House's world of a unit: its room, a lamp for each lesson, the stove for the project, the door for the test. The
// list beside it is the shared page's (app/views/pages/unit.js).
import { html, useState, useEffect, useRef, useMemo, cx, Md } from '../../lib.js';
import { go } from '../../learner.js';
import { roomLamps } from '../../core/house.js';
import { Building } from '../plain/building.js';
import { FileCard } from './file.js';
import { ROOMS, scene } from './art.js';
import { Picture, useSize, picture } from './pictures.js';
import { Defs } from './common.js';
import { drawable } from './home.js';

// The part of a large or small room that fills the window, to the right of the list.
export function sceneBox(R, W, H) {
  const side = Math.max(430, Math.min(520, W * 0.315)) + 18, k = (W - side) / R.w, floor = R.w === 1000 ? 700 : 104;
  return { side, k, x: -side / k, y: floor + 44 / k - H / k, box: `${-side / k} ${floor + 44 / k - H / k} ${W / k} ${H / k}` };
}
const toPx = (b, x, y) => [(x - b.x) * b.k, (y - b.y) * b.k];

const roomName = (n, th, lamps) => `room|${n}|${th}|${lamps.join('')}`;

// Paint a room before it is asked for (it fills the window), so that going in costs a copy and no drawing.
export function readyRoom(unit, th) {
  const R = ROOMS[unit.n], w = window.innerWidth, h = Math.max(560, window.innerHeight), lamps = roomLamps(unit, R.lamps.length);
  const b = sceneBox(R, w, h);
  picture(roomName(unit.n, th, lamps), { viewBox: b.box, par: 'xMinYMin meet', w, h }, () => scene(unit.n, th, lamps)).catch(() => {});
}

export function RoomScene({ n, lamps, th, over, delay }) {
  const holder = useRef();
  const size = useSize(holder);
  const R = ROOMS[n];
  const b = size && sceneBox(R, size.w, size.h);
  return html`<div class="hs-scene" ref=${holder}>
    ${b && html`<${Picture} name=${roomName(n, th, lamps)} viewBox=${b.box} par="xMinYMin meet" draw=${() => scene(n, th, lamps)} />`}
    ${b && over && html`<${Picture} name=${roomName(n, th, over)} viewBox=${b.box} par="xMinYMin meet" draw=${() => scene(n, th, over)} over delay=${delay} />`}
  </div>`;
}

// A unit's world: its room, a numbered plate under each lamp, and the laptop with his report.py to read. Units 1 and 5
// have their large rooms; the others their small room made large; a course the House has not drawn, the plain building.
export function UnitWorld({ view, unit, file, th }) {
  const { story, courseId } = view;
  const holder = useRef();
  const size = useSize(holder);
  const [card, setCard] = useState(false);
  useEffect(() => setCard(false), [unit.id]);
  const art = drawable(courseId, story) ? ROOMS[unit.n] : null;
  const lamps = art ? roomLamps(unit, art.lamps.length) : [];
  const b = art && size && sceneBox(art, size.w, size.h);
  return html`<${Defs} /><div class="hs-roomworld" ref=${holder}>
    ${art ? html`<${RoomScene} n=${unit.n} lamps=${lamps} th=${th} />` : html`<div class="hs-plainroom"><${Building} story=${story} onUnit=${(u) => go(courseId, `#/c/${courseId}/u/${u.id}`)} /></div>`}
    ${b && art.plates && html`<svg class="hs-plates" viewBox=${b.box} preserveAspectRatio="xMinYMin meet" aria-hidden="true">${art.plates.map(([x, y], i) => html`<g key=${i} class=${cx('hs-plate', lamps[i] === 1 && 'on')} data-lesson=${i}><circle cx=${x} cy=${y} r="13"/><text x=${x} y=${y + 4.6}>${i + 1}</text></g>`)}</svg>`}
    ${b && art.laptop && file != null && html`<button type="button" class="hs-lap" aria-label="Read your report.py on the laptop" style=${(() => { const l = art.laptop, [x, y] = toPx(b, l.x - 14, l.y - 14); return `left:${x}px;top:${y}px;width:${(l.w + 28) * b.k}px;height:${(l.h + 22) * b.k}px`; })()} onClick=${() => setCard(!card)}></button>`}
    ${card && file != null && html`<${FileCard} name="report.py" text=${file} onClose=${() => setCard(false)} />`}
  </div>`;
}

// The list beside a small room (or the plain building) is only as long as it needs to be.
export const shortSide = (view, unit) => { const art = drawable(view.courseId, view.story) ? ROOMS[unit.n] : null; return !art || art.w !== 1000; };
