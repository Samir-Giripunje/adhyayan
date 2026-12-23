// The plain views: what a look shows for a screen it has not drawn itself. The same story, as lists, with the plain
// building (building.js). Colours and fonts come from the look's sheet.
import { html, useRef } from '../../lib.js';
import { go } from '../../learner.js';
import { useStore } from '../../store.js';
import { greeting, homeLead, numberWord } from '../../core/house.js';
import { useCourseStory, unitLinks, storyFor } from '../data.js';
import { Rows, rowsOf, litWords } from '../rows.js';
import { Building } from './building.js';
import { nextButton } from '../../views/home.js';

export function HomeView({ courseId, children }) {
  const view = useCourseStory(courseId);
  const { story, n } = view;
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  return html`<div class="page v2-page home returning" data-testid="home">
    <h1>${greeting(new Date().getHours())}</h1><p>${homeLead(story)}</p>
    <article class="continue-card" data-testid="continue-card" data-course=${courseId}><p data-testid="next-line">${n.copy?.title || ''}</p>
      <a class="lk-key lit" data-testid="continue" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>${nextButton(n)}</a></article>
    <${Building} story=${story} onUnit=${(u) => go(courseId, `#/c/${courseId}/u/${u.id}`)} />
    ${children}
  </div>`;
}

export function RoomView({ courseId, unitId }) {
  const view = useCourseStory(courseId);
  const unit = view.story.byId[unitId];
  if (!unit) return html`<div class="page v2-page narrow"><p>Unit not found.</p></div>`;
  return html`<div class="page v2-page narrow" data-testid="room" data-unit=${unitId}><h1>${unit.title}</h1><p>${litWords(unit)}</p><${Rows} view=${view} rows=${rowsOf(view, unit, unitLinks(view, unit))} /></div>`;
}

export function StreetView({ ids, started, heading = 'Your courses', children, first }) {
  const { content, derived } = useStore();
  return html`<div class="page v2-page" data-testid=${first ? 'home-first' : 'street'}>
    <h1>${heading}</h1>${first && children?.top}
    ${ids.map((id) => { const v = storyFor(content, derived, id); return html`<section key=${id} data-testid="house" data-course=${id}><h2><a href=${started.includes(id) ? '#/' : `#/preview/${id}`} onClick=${(e) => { e.preventDefault(); go(id, started.includes(id) ? '#/' : `#/preview/${id}`); }}>${v.story.title}</a></h2><${Building} story=${v.story} /></section>`; })}
    ${first ? children?.bottom : children?.bottom ?? children}
  </div>`;
}

export function FinishedView({ courseId, topicId }) {
  const view = useCourseStory(courseId);
  const unit = view.story.units.find((u) => u.lessons.some((l) => l.id === topicId));
  return html`<div class="page v2-page narrow" data-testid="finished"><h1>${unit?.title || view.story.title}</h1><a class="lk-key lit" href=${`#/c/${courseId}`}>Back to the course</a></div>`;
}

export function Nook({ courseId }) {
  const view = useCourseStory(courseId);
  return html`<div class="hs-nook"><${Building} story=${view.story} /></div>`;
}

// A look without a light of its own has no lamp and no sign.
export function Diya() { return null; }
export function Sign() { return null; }
export function Defs() { return null; }
