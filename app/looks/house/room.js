// A unit's room: a lamp for each lesson, the stove for the project, the door for the test, and beside them the list.
// Units 1 and 5 have their large rooms; the others open with their small room made large.
import { html, useState, useEffect, useRef, useMemo, cx, Md } from '../../lib.js';
import { go } from '../../learner.js';
import { roomLamps, numberWord, cap } from '../../core/house.js';
import { useCourseStory, unitLinks } from '../data.js';
import { Rows, rowsOf, litWords } from '../rows.js';
import { Building } from '../plain/building.js';
import { ownFile } from '../../files.js';
import { ROOMS, scene } from './art.js';
import { Picture, useSize, picture } from './pictures.js';
import { useLight, Ic, Defs, Diya } from './common.js';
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

export function RoomView({ courseId, unitId }) {
  const view = useCourseStory(courseId);
  const { story } = view;
  const th = useLight();
  const root = useRef();
  const size = useSize(root);
  const unit = story.byId[unitId];
  const [file, setFile] = useState(null);
  const [card, setCard] = useState(false);
  useEffect(() => { let live = true; ownFile('report.py').then((t) => live && setFile(t)); return () => { live = false; }; }, [unitId]);
  if (!unit) return html`<div class="page v2-page narrow"><p>Unit not found. <a href=${`#/c/${courseId}`}>Back to the course</a></p></div>`;
  const art = drawable(courseId, story) ? ROOMS[unit.n] : null;
  const links = unitLinks(view, unit);
  const rows = rowsOf(view, unit, links);
  const lamps = art ? roomLamps(unit, art.lamps.length) : [];
  const current = rows.some((r) => r.cur);
  const here = story.byId[story.stands?.unit];
  const b = art && size && sceneBox(art, size.w, size.h);
  const small = art && art.w !== 1000;
  const away = !current && here && here.id !== unit.id;
  const open = (h) => (e) => { e.preventDefault(); go(courseId, h); };
  return html`<div class="hs-page hs-room" data-testid="room" data-unit=${unitId} ref=${root}>
    <${Defs} />
    ${art ? html`<${RoomScene} n=${unit.n} lamps=${lamps} th=${th} />` : html`<div class="hs-plainroom"><${Building} story=${story} onUnit=${(u) => go(courseId, `#/c/${courseId}/u/${u.id}`)} /></div>`}
    ${b && art.plates && html`<svg class="hs-plates" viewBox=${b.box} preserveAspectRatio="xMinYMin meet" aria-hidden="true">${art.plates.map(([x, y], i) => html`<g key=${i} class=${cx('hs-plate', lamps[i] === 1 && 'on')} data-lesson=${i}><circle cx=${x} cy=${y} r="13"/><text x=${x} y=${y + 4.6}>${i + 1}</text></g>`)}</svg>`}
    ${b && art.laptop && file != null && html`<button type="button" class="hs-lap" aria-label="Read your report.py on the laptop" style=${(() => { const l = art.laptop, [x, y] = toPx(b, l.x - 14, l.y - 14); return `left:${x}px;top:${y}px;width:${(l.w + 28) * b.k}px;height:${(l.h + 22) * b.k}px`; })()} onClick=${() => setCard(!card)}></button>`}
    ${card && file != null && html`<div class="lk-panel hs-file" role="dialog" aria-label="Your report.py"><div class="lk-face"><div class="lk-head"><b>report.py</b><button type="button" class="lk-iconkey" aria-label="Close" onClick=${() => setCard(false)}><${Ic} n="close" /></button></div><pre class="lk-codebox">${file}</pre></div></div>`}
    <aside class=${cx('lk-panel hs-side', (small || !art) && 'short')}><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
      <div class="hs-in">
        <a class="lk-word" href="#/" onClick=${(e) => { e.preventDefault(); go(courseId, '#/'); }}><${Ic} n="house" />${art ? 'The whole house' : 'Home'}</a>
        <h1>${unit.title}</h1>
        <p class="hs-lead">${unit.lit || unit.half ? `${litWords(unit)}${unit.project ? (unit.project.state === 'done' ? ' The stove is burning too.' : ' The stove waits for your project.') : ''}` : `Unit ${unit.n} of ${story.units.length}. This room is not lit yet: ${numberWord(unit.total)} lessons will light it.`}</p>
      </div>
      <${Rows} view=${view} rows=${rows} />
      ${away && html`<div class="hs-ahead"><p>You are looking ahead. Your lamp stands in ${here.title}.</p><div><a class="lk-key lit" href=${`#/c/${courseId}/u/${here.id}`} onClick=${open(`#/c/${courseId}/u/${here.id}`)}>Back to your lamp <${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div></div>`}
      <div class="hs-more"><a class="lk-word" href=${`#/c/${courseId}`} onClick=${open(`#/c/${courseId}`)}>The whole course, step by step</a></div>
    </div></aside>
    <${Diya} root=${root} deps=${[unitId, th, size?.w, rows.length]} />
  </div>`;
}
