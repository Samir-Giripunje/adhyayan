// The small picture beside a lesson's last screen: the unit's room as it is lit now. The next lesson page draws it
// with viewOf('Nook', settings) and { courseId, topicId }; a look without one gets the plain building.
import { html, useState } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { useCourseStory } from '../data.js';
import { Building } from '../plain/building.js';
import { ROOMS, scene } from './art.js';
import { Picture } from './pictures.js';
import { useLight, Defs } from './common.js';
import { drawable } from './home.js';

// burn: 'all' shows the room with every lamp lit (the sign of the unit) · a number is how bright this lesson's lamp is:
// tall: a high place, so the room is seen from a step back (R.tall in art.js, where the room has one).
// when it grows, the new light comes up over the old one. children: what is drawn over the room, in its own measures.
export function Nook({ courseId, topicId, cover, tall, burn, children }) {
  const { story } = useCourseStory(courseId);
  const th = useLight();
  const unit = story.units.find((u) => u.lessons.some((l) => l.id === topicId)) || story.here;
  if (!unit) return null;
  const R = drawable(courseId, story) ? ROOMS[unit.n] : null;
  if (!R) return html`<div class="hs-nook"><${Building} story=${story} /></div>`;
  const floor = R.w === 1000 ? 700 : 104, h = R.w * 0.62;
  const mine = unit.lessons.findIndex((l) => l.id === topicId);
  const lit = (b) => roomLamps(unit, R.lamps.length).map((v, i) => (b === 'all' ? 1 : typeof b === 'number' && i === mine ? Math.max(v, b) : v));
  const viewBox = tall && R.tall ? R.tall : `0 ${floor - h + h * 0.06} ${R.w} ${h}`;
  const par = cover ? 'xMidYMid slice' : undefined;
  const pic = (b, over) => html`<${Picture} key=${`${b}${over ? '+' : ''}`} name=${`nook|${unit.n}|${th}|${lit(b).join('_')}`} viewBox=${viewBox} par=${par} draw=${() => scene(unit.n, th, lit(b))} over=${over} />`;
  const [first, setFirst] = useState(burn);
  if (typeof burn === 'number' ? burn < first : burn !== first) setFirst(burn);
  return html`<div class="hs-nook" data-testid="nook" data-unit=${unit.id}><${Defs} />
    ${pic(first)}${burn !== first && pic(burn, true)}${children?.({ R, viewBox, par })}</div>`;
}
