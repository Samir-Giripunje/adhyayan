// The courses there are, side by side: each with its own drawing (the House: its house on the street; Code: the head of
// its program), what it is for, how long it is, and the one key that takes him further with it. Used by Explore, the
// Library, and the lower part of Home. app/css/places.css lays them out, app/looks/<look>/places.css draws them.
import { html, cx } from '../../lib.js';
import { useStore } from '../../store.js';
import { startedCourses } from '../../learner.js';
import { storyFor } from '../../looks/data.js';
import { World } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Ic } from '../../looks/icons.js';
import { useSketchSource } from '../../sketch-source.js';
import { cardFacts, shortTitle } from '../course-facts.js';
import { SkeletonText, useEnter, enterStyle } from '../kit.js';

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function Plots({ children, testid, class: klass }) {
  const enter = useEnter();
  return html`<ul class=${cx('pg-plots', klass, enter && 'enter-on')} data-testid=${testid}>${children}</ul>`;
}

// kind: open (he has begun it) · here (on this computer, not begun: closed, as on the street) · away (to get) · making (being made for him)
export function Plot({ id, title, kind, lessons, hours, size, story, i = 0, children, ...rest }) {
  const th = useLight();
  return html`<li class="pg-plot enter-item" data-is=${kind === 'here' ? 'closed' : kind} data-course=${id} style=${enterStyle(i)} data-vt-scope ...${rest}>
    <div class="pg-plot-front"><${World} of="plot" id=${id} title=${title} kind=${kind} lessons=${lessons} hours=${hours} size=${size} story=${story} th=${th} /></div>
    <div class="pg-plot-say">${children}</div>
  </li>`;
}

// What stands under the drawing: its name, what it is for, and the key.
export const Named = ({ id, title, href, testid }) => html`<h3 class="pg-plot-name" data-content data-vt=${`course:${id}`}>${href ? html`<a href=${href} data-testid=${testid}>${title}</a>` : title}</h3>`;

export function useStory(id) {
  const { content, derived } = useStore();
  return content.courses.courses[id] ? storyFor(content, derived, id).story : null;
}

// A course on this computer that he has not begun: how it ends, how long it is, its first lesson.
export function ReadyPlot({ id, i, testid = 'explore-card' }) {
  const { content } = useStore();
  const src = useSketchSource(id);
  const story = useStory(id);
  const title = shortTitle(content.courses.courses[id].course.title);
  const f = src && !src.error ? cardFacts(src, content.courses.atlas.topics) : null;
  const kind = startedCourses().includes(id) ? 'open' : 'here';
  return html`<${Plot} id=${id} title=${title} kind=${kind} lessons=${f?.topics} hours=${f?.hours} story=${story} i=${i} data-testid=${testid} aria-busy=${f ? undefined : 'true'}>
    <${Named} id=${id} title=${title} href=${`#/preview/${id}`} testid="explore-open" />
    ${!f ? html`<${SkeletonText} lines=${2} />` : html`
      <p class="pg-plot-goal" data-content>${f.goal}</p>
      <p class="pg-plot-facts" data-testid="explore-meta" data-extra>${plural(f.topics, 'lesson')} · about ${f.hours} h${f.lessonTime ? ' of lessons' : ''}</p>
      ${f.first && html`<p class="pg-plot-first">First lesson: ${f.first.ready ? html`<a href=${`#/sample/${id}/${f.first.id}`} data-content data-testid="sample-lesson">${f.first.title}</a>` : html`<b data-content>${f.first.title}</b>`}</p>`}
      <div class="pg-go"><a class="lk-key" href=${`#/preview/${id}`} tabindex="-1">Look inside <${Ic} n="right" /></a></div>`}
  </${Plot}>`;
}

export function ReadyCourses({ ids }) {
  if (!ids.length) return null;
  return html`<section class="pg-part" data-testid="explore" aria-labelledby="explore-h">
    <header class="pg-part-head"><h2 id="explore-h">Ready to start</h2><p>${plural(ids.length, 'course')} on this computer</p></header>
    <${Plots}>${ids.map((id, i) => html`<${ReadyPlot} key=${id} id=${id} i=${i} />`)}</${Plots}>
  </section>`;
}
