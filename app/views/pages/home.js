// Home, written once for every look: the greeting, the one next thing, what else is open today, and the look's own world
// of the course (the House: the house with a room per unit; Code: the course as a program of numbered lines). Everything
// shown comes from the story (app/core/house.js, gathered by app/looks/data.js).
import { html, useState, useRef } from '../../lib.js';
import { go } from '../../learner.js';
import { greeting } from '../../core/house.js';
import { useCourseStory } from '../../looks/data.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { NextCard, Also, AllUnits, useOwnFiles } from './parts.js';
import { useFileRuns } from './ran.js';

export function HomeView({ courseId, children }) {
  const view = useCourseStory(courseId);
  const { story } = view;
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const [all, setAll] = useState(false);
  const files = useOwnFiles(courseId);
  const runs = useFileRuns(courseId);
  const onUnit = (u) => (u ? go(courseId, `#/c/${courseId}/u/${u.id}`) : setAll(true));
  const done = story.units.reduce((a, u) => a + u.lit, 0);
  return html`<div class="pg-page pg-home home returning" data-testid="home" data-started=${story.started ? '' : undefined} ref=${root}>
    <section class="pg-first">
      <${World} of="home" view=${view} onUnit=${onUnit} th=${th} />
      <div class="pg-words">
        <h1 class="pg-hello">${greeting(new Date().getHours())}</h1>
        <p class="pg-lead">${voice.lead(story)}</p>
        <dl class="pg-facts" data-extra>
          <div><dt>${done === 1 ? 'lesson done' : 'lessons done'}</dt><dd>${done}</dd></div>
          <div><dt>of the course</dt><dd>${story.total ? Math.round((100 * done) / story.total) : 0}%</dd></div>
          <div><dt>${files.length === 1 ? 'file of your own' : 'files of your own'}</dt><dd>${files.length}</dd></div>
        </dl>
        <${NextCard} view=${view} voice=${voice} files=${files} runs=${runs} />
        <${Also} view=${view} voice=${voice} files=${files} runs=${runs} />
      </div>
    </section>
    ${all && html`<${AllUnits} view=${view} onClose=${() => setAll(false)} />`}
    <${Guide} root=${root} deps=${[courseId, th, story.current?.id, story.current?.spot, files.length]} />
    ${children}
  </div>`;
}
