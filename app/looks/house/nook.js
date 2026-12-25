// The small picture beside a lesson: the unit's room as it is lit now. { courseId, topicId }.
import { html, useRef, useState } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { useCourseStory, unitOfLesson } from '../data.js';
import { scene } from './art.js';
import { houseOf } from './houses.js';
import { highWall } from './high.js';
import { wallBox, noWires, oneWindow } from './far.js';
import { HALL } from './rooms.js';
import { Picture, useSize } from './pictures.js';
import { useLight, Defs } from './common.js';

// A small room is fitted to its place, never cut: in a wide place its walls go on at both sides, in a tall one the high wall
// shows. A place the size of a sign shows the middle of the room.
function whole(R, { w, h }) {
  if (R.w === 1000 || h < 160) return null;
  const W = Math.min(Math.max(R.w, (104 * w) / h), R.w * 2.1), H = (W * h) / w;
  return `${(R.w - W) / 2} ${106 - H} ${W} ${H}`;
}

// burn: 'all' shows the room with every lamp lit (the sign of the unit) · a number is how bright this lesson's lamp is:
// hall: the learner is being tested here, so the hall stands in the unit's room's place (rooms.js).
// tall: a high place, so the room is seen from a step back (R.tall in art.js, where the room has one).
// when it grows, the new light comes up over the old one. children: what is drawn over the room, in its own measures.
export function Nook({ courseId, topicId, cover, tall, burn, hall, back, children }) {
  const view = useCourseStory(courseId), holder = useRef(), size = useSize(holder);
  const { story } = view;
  const th = useLight();
  const unit = unitOfLesson(view, topicId) || story.here;
  if (!unit) return null;
  const H = houseOf(courseId, story), R = hall ? H && HALL : H?.rooms[unit.n];
  if (!R) return null;
  const floor = R.w === 1000 ? 700 : 104, h = R.w * 0.62;
  const mine = unit.lessons.findIndex((l) => l.id === topicId);
  // by night a room nothing has lit yet still has one low lamp at the lesson's place; finished lessons add to it
  const low = th !== 'day' ? (i) => (i === Math.max(0, Math.min(mine, R.lamps.length - 1)) ? 0.4 : 0) : () => 0;
  const lit = (b) => (hall ? R.lamps.map(() => (typeof b === 'number' ? b : 1)) : roomLamps(unit, R.lamps.length).map((v, i) => (b === 'all' ? 1 : Math.max(v, typeof b === 'number' && i === mine ? b : 0, low(i)))));
  const way = back != null && !hall && R.w !== 1000 && size?.h >= 160 ? Math.round(back * 6) / 6 : null;
  const wall = way != null && wallBox(size);
  const fit = wall ? `${(R.w - wall.W) / 2} ${wall.y} ${wall.W} ${wall.H}` : cover && size && whole(R, size);
  const viewBox = fit || (tall && R.tall ? R.tall : `0 ${floor - h + h * 0.06} ${R.w} ${h}`);
  const par = cover ? 'xMidYMid slice' : undefined;
  // one window on the wall is lit as much as the room it is part of, so the light does not jump from screen to screen
  const share = (b) => { const v = lit(b); return v.reduce((a, x) => a + x, 0) / (v.length || 1); };
  const pic = (b, over) => html`<${Picture} key=${`${b}${over ? '+' : ''}`} name=${`nook|${H.key}|${hall ? 'hall' : unit.n}|${th}|${lit(b).join('_')}|${wall ? way : ''}`} viewBox=${viewBox} par=${par} draw=${() => scene(wall ? noWires(R) : R, th, wall ? R.lamps.map(() => share(b)) : lit(b), wall ? oneWindow(R.w / 2, wall.H, unit.n, way, unit.id) : fit ? highWall(R, unit.n, +fit.split(' ')[1] - 14) : undefined)} over=${over} />`;
  const [first, setFirst] = useState(burn);
  if (typeof burn === 'number' ? burn < first : burn !== first) setFirst(burn);
  return html`<div class="hs-nook" ref=${holder} data-testid="nook" data-unit=${unit.id} data-hall=${hall ? '' : undefined} data-back=${way != null ? '' : undefined}><${Defs} />
    ${size && pic(first)}${size && burn !== first && pic(burn, true)}${children?.({ R, viewBox, par })}</div>`;
}
