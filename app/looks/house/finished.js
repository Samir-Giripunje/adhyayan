// The finished moment: the learner is back in the room, the lamp of the lesson just done comes on, and what they can
// now do is said in the course's own words. Shown only as far as the progress really goes.
import { html, useRef, Md } from '../../lib.js';
import { go } from '../../learner.js';
import { roomLamps } from '../../core/house.js';
import { useCourseStory } from '../data.js';
import { nextButton } from '../../views/home.js';
import { useStore } from '../../store.js';
import { RoomScene } from './room.js';
import { ROOMS } from './art.js';
import { drawable } from './home.js';
import { useLight, Ic, Defs, Diya } from './common.js';

export function FinishedView({ courseId, topicId }) {
  const view = useCourseStory(courseId);
  const { content } = useStore();
  const { story, n } = view;
  const th = useLight();
  const root = useRef();
  const unit = story.units.find((u) => u.lessons.some((l) => l.id === topicId));
  if (!unit) return html`<div class="page v2-page narrow"><p>That lesson is not part of this course. <a href=${`#/c/${courseId}`}>Back to the course</a></p></div>`;
  const i = unit.lessons.findIndex((l) => l.id === topicId), lesson = unit.lessons[i];
  const art = drawable(courseId, story) ? ROOMS[unit.n] : null;
  const after = art ? roomLamps(unit, art.lamps.length) : [];
  const before = art && lesson.lamp > 0 ? after.map((v, k) => (art.lamps.length === unit.lessons.length + 2 ? (k === i ? 0 : v) : Math.max(0, v - 1 / art.lamps.length))) : after;
  const can = (content.courses.atlas.topics[topicId]?.kcs || []).map((k) => k.statement).filter(Boolean).slice(0, 4);
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const open = (h) => (e) => { e.preventDefault(); go(courseId, h); };
  const lit = lesson.lamp === 1;
  return html`<div class="hs-page hs-room hs-done" data-testid="finished" ref=${root}>
    <${Defs} />
    ${art && html`<${RoomScene} n=${unit.n} lamps=${before} th=${th} over=${lit || lesson.lamp === 0.5 ? after : null} delay=${300} />`}
    <aside class="lk-panel hs-side short"><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i><div class="hs-in">
      <p class="hs-kicker">${unit.title}, lesson ${i + 1} of ${unit.lessons.length}</p>
      <h1>${lit ? `Lamp ${i + 1} is lit` : lesson.lamp === 0.5 ? `Lamp ${i + 1} is half way` : `Lamp ${i + 1} is still dark`}</h1>
      <p class="hs-lead">${lit ? lesson.title : `${lesson.title}. ${lesson.lamp === 0.5 ? 'Its practice lights the rest of it.' : 'Read the lesson to light it.'}`}</p>
      ${lit && can.length > 0 && html`<ul class="hs-can">${can.map((c) => html`<li key=${c}><${Ic} n="tick" /><${Md} src=${c} /></li>`)}</ul>`}
      <div class="hs-ways-end">
        <div><a class="lk-key lit" data-testid="continue" href=${href} onClick=${open(href)}>${nextButton(n)} <${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div>
        <a class="lk-word" href=${`#/c/${courseId}/u/${unit.id}`} onClick=${open(`#/c/${courseId}/u/${unit.id}`)}>Back to the room</a>
      </div>
    </div></div></aside>
    <${Diya} root=${root} deps=${[topicId, th]} />
  </div>`;
}
