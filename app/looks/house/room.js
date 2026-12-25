// The House's world of a unit: its room, a lamp for each lesson, the stove for the project, the door for the test. The
// list beside it is the shared page's (app/views/pages/unit.js).
import { html, useState, useEffect, useRef, cx } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { FileCard } from './file.js';
import { scene } from './art.js';
import { highWall } from './high.js';
import { houseOf } from './houses.js';
import { Picture, useSize, picture } from './pictures.js';
import { Defs } from './common.js';

// How much of a window the list beside a room takes: its own width (pages.css .pg-side) and the margin at its left.
export const sideOf = (W) => Math.max(480, Math.min(600, W * 0.38)) + 18;

// The part of a large or small room that fills the window, to the right of the list.
export function sceneBox(R, W, H) {
  const side = sideOf(W), k = (W - side) / R.w, floor = R.w === 1000 ? 700 : 104;
  return { side, k, x: -side / k, y: floor + 44 / k - H / k, box: `${-side / k} ${floor + 44 / k - H / k} ${W / k} ${H / k}` };
}
const toPx = (b, x, y) => [(x - b.x) * b.k, (y - b.y) * b.k];

const roomName = (H, n, th, lamps) => `room|${H.key}|${n}|${th}|${lamps.join('')}`;

// Paint a room before it is asked for (it fills the window), so that going in costs a copy and no drawing.
export function readyRoom(H, unit, th) {
  const R = H.rooms[unit.n];
  if (!R) return;
  const w = window.innerWidth, h = Math.max(560, window.innerHeight), lamps = roomLamps(unit, R.lamps.length);
  const b = sceneBox(R, w, h);
  picture(roomName(H, unit.n, th, lamps), { viewBox: b.box, par: 'xMinYMin meet', w, h }, () => scene(R, th, lamps, highWall(R, unit.n, b.y))).catch(() => {});
}

export function RoomScene({ house: H, n, lamps, th, over, delay }) {
  const holder = useRef();
  const size = useSize(holder);
  const R = H.rooms[n];
  const b = size && sceneBox(R, size.w, size.h);
  return html`<div class="hs-scene" ref=${holder}>
    ${b && html`<${Picture} name=${roomName(H, n, th, lamps)} viewBox=${b.box} par="xMinYMin meet" draw=${() => scene(R, th, lamps, highWall(R, n, b.y))} />`}
    ${b && over && html`<${Picture} name=${roomName(H, n, th, over)} viewBox=${b.box} par="xMinYMin meet" draw=${() => scene(R, th, over, highWall(R, n, b.y))} over delay=${delay} />`}
  </div>`;
}

// A unit's world: its room. Python's first has a numbered plate under each lamp, and a laptop with his report.py to read.
export function UnitWorld({ view, unit, file, th }) {
  const { story, courseId } = view;
  const holder = useRef();
  const size = useSize(holder);
  const [card, setCard] = useState(false);
  useEffect(() => setCard(false), [unit.id]);
  const H = houseOf(courseId, story), art = H?.rooms[unit.n];
  const lamps = art ? roomLamps(unit, art.lamps.length) : [];
  const b = art && size && sceneBox(art, size.w, size.h);
  return html`<${Defs} /><div class="hs-roomworld" ref=${holder}>
    ${art && html`<${RoomScene} house=${H} n=${unit.n} lamps=${lamps} th=${th} />`}
    ${b && art.plates && html`<svg class="hs-plates" viewBox=${b.box} preserveAspectRatio="xMinYMin meet" aria-hidden="true">${art.plates.map(([x, y], i) => html`<g key=${i} class=${cx('hs-plate', lamps[i] === 1 && 'on')} data-lesson=${i}><circle cx=${x} cy=${y} r="13"/><text x=${x} y=${y + 4.6}>${i + 1}</text></g>`)}</svg>`}
    ${b && art.laptop && file != null && html`<button type="button" class="hs-lap" aria-label="Read your report.py on the laptop" style=${(() => { const l = art.laptop, [x, y] = toPx(b, l.x - 14, l.y - 14); return `left:${x}px;top:${y}px;width:${(l.w + 28) * b.k}px;height:${(l.h + 22) * b.k}px`; })()} onClick=${() => setCard(!card)}></button>`}
    ${card && file != null && html`<${FileCard} name="report.py" text=${file} onClose=${() => setCard(false)} />`}
  </div>`;
}

// The list beside a small room is only as long as it needs to be.
export const shortSide = (view, unit) => { return houseOf(view.courseId, view.story)?.rooms[unit.n]?.w !== 1000; };
