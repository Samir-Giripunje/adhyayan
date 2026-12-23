// The small picture beside a lesson's last screen: the unit's room as it is lit now. The next lesson page draws it
// with viewOf('Nook', settings) and { courseId, topicId }; a look without one gets the plain building.
import { html } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { useCourseStory } from '../data.js';
import { Building } from '../plain/building.js';
import { ROOMS, scene } from './art.js';
import { Picture } from './pictures.js';
import { useLight, Defs } from './common.js';
import { drawable } from './home.js';

// burn: 'all' shows the room with every lamp lit (the sign of the unit) · 'here' adds the lamp of this lesson, he is in it
export function Nook({ courseId, topicId, cover, burn }) {
  const { story } = useCourseStory(courseId);
  const th = useLight();
  const unit = story.units.find((u) => u.lessons.some((l) => l.id === topicId)) || story.here;
  if (!unit) return null;
  const R = drawable(courseId, story) ? ROOMS[unit.n] : null;
  if (!R) return html`<div class="hs-nook"><${Building} story=${story} /></div>`;
  const floor = R.w === 1000 ? 700 : 104, h = R.w * 0.62;
  const mine = unit.lessons.findIndex((l) => l.id === topicId);
  const lamps = roomLamps(unit, R.lamps.length).map((v, i) => (burn === 'all' ? 1 : burn === 'here' && i === mine ? Math.max(v, 0.85) : v));
  return html`<div class="hs-nook" data-testid="nook" data-unit=${unit.id}><${Defs} />
    <${Picture} name=${`nook|${unit.n}|${th}|${lamps.join('')}`} viewBox=${`0 ${floor - h + h * 0.06} ${R.w} ${h}`} par=${cover ? 'xMidYMid slice' : undefined} draw=${() => scene(unit.n, th, lamps)} /></div>`;
}
