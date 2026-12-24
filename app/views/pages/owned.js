// A course he has begun, with its own drawing as it stands now, and what is next in it: in "You", and under Home for the
// courses beside the one Home is about.
import { html } from '../../lib.js';
import { useStore } from '../../store.js';
import { nextFor, useRecordPlan } from '../../learner.js';
import { usePages, World } from '../../looks/pages.js';
import { storyFor } from '../../looks/data.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { useChange, isBuilding, BuildingLine } from '../change.js';
import { useLessons, stateOf } from '../generate.js';
import { nextLine } from './next-words.js';
import { opener } from './parts.js';

// How far, as a line that fills. n of total.
export const Line = ({ n, total }) => html`<i class="pg-line" aria-hidden="true" style=${`--far:${total ? n / total : 0}`}></i>`;

export function Owned({ id, lit }) {
  const { content, derived } = useStore();
  const { voice } = usePages();
  const th = useLight();
  const n = nextFor(id);
  useRecordPlan(id, n);
  const change = useChange(id);
  const lessons = useLessons(n.unwritten ? id : null);
  const { story } = storyFor(content, derived, id), open = opener(id);
  // a next lesson that is not written yet opens the prompt that asks for it
  const href = n.unwritten && !n.practice ? `#/next/${id}` : n.href;
  return html`<li><${Panel} as="article" class="pg-owned" data-course=${id} data-testid="my-course">
    <div class="pg-owned-front"><${World} of="course" id=${id} story=${story} th=${th} /></div>
    <div class="pg-owned-say">
      <h2 data-content>${story.title}</h2>
      <p class="pg-owned-far">${story.lit} of ${story.total} lesson${story.total === 1 ? '' : 's'} done</p>
      <${Line} n=${story.lit} total=${story.total} />
      ${isBuilding(change) ? html`<${BuildingLine} change=${change} />` : html`<p class="pg-owned-next" data-content>${nextLine(n, stateOf(lessons, n.upcoming))}</p>`}
      <div class="pg-go"><a class=${`lk-key ${lit ? 'lit' : ''}`} data-testid="go-on" href=${href} onClick=${open(href)}>Continue <${Ic} n="right" /></a>${lit && html`<i class="lk-perch" data-perch></i>`}
        <a class="lk-word" href=${`#/c/${id}`} onClick=${open(`#/c/${id}`)}>${voice.wholeCourse}</a></div>
    </div></${Panel}></li>`;
}
