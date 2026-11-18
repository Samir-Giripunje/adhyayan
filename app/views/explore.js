import { html } from '../lib.js';
import { useStore } from '../store.js';
import { withDepth } from '../core/diffs.js';
import { levelsOf } from '../core/next.js';
import { useSketchSource } from './intake.js';
import { weeksFor, goalLineOf } from './preview.js';

const SAMPLE_DAILY = 60;
export const shortTitle = (title) => title.split(':')[0].trim();
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export function briefGoal(course) {
  const last = course.outcomes[course.outcomes.length - 1]?.text;
  return last ? `By the end, you can ${lower(last.split(/:\s| via | — /)[0].trim())}.` : goalLineOf(course);
}
export const unstarted = (content, started) => (content.courses.ids || []).filter((id) => !started.includes(id));

export function cardFacts(src, atlas) {
  const { course, architect } = src;
  const depth = course.goal.depth;
  const route = withDepth(course, depth).committed_route.topics;
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const first = route[0];
  const lesson = first && atlas[first];
  return {
    title: shortTitle(course.title),
    goal: briefGoal(course),
    levels: levelsOf({ stages: course.stages, unitOrder: course.stages.flatMap((s) => s.units), target: course.goal.target }).map((l) => l.name),
    topics: route.length,
    weeks: weeksFor(src, depth, SAMPLE_DAILY),
    first: first ? { id: first, title: stubs[first]?.title || lesson?.title || first, ready: !!lesson && lesson.status !== 'stub' } : null,
  };
}

export const COVERS = [
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-line"><path d="M40 60 L112 30 L186 54 L262 22 L300 48" /><path d="M112 30 L150 76" /><path d="M186 54 L226 80" /></g><g class="cv-node"><circle cx="40" cy="60" r="5" /><circle cx="112" cy="30" r="6" /><circle cx="186" cy="54" r="5" /><circle cx="262" cy="22" r="6" /><circle cx="300" cy="48" r="4" /><circle cx="150" cy="76" r="3.5" /><circle cx="226" cy="80" r="3.5" /></g></svg>`,
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-dot">${Array.from({ length: 40 }, (_, i) => html`<circle cx=${18 + (i % 10) * 32} cy=${14 + Math.floor(i / 10) * 20} r="2" />`)}</g><g class="cv-line"><path d="M210 74 L274 18" /><path d="M210 74 L292 54" /></g><g class="cv-node"><circle cx="274" cy="18" r="5" /><circle cx="292" cy="54" r="5" /><circle cx="210" cy="74" r="3.5" /></g></svg>`,
  html`<svg viewBox="0 0 320 88" preserveAspectRatio="xMidYMid slice"><g class="cv-line"><rect x="196" y="10" width="108" height="68" rx="14" /><rect x="214" y="22" width="72" height="44" rx="10" /><rect x="232" y="34" width="36" height="20" rx="6" /></g><g class="cv-node"><circle cx="250" cy="44" r="4" /></g><g class="cv-dot"><circle cx="40" cy="30" r="2" /><circle cx="64" cy="58" r="2" /><circle cx="96" cy="26" r="2" /></g></svg>`,
];

export function ExploreCard({ courseId, index, testid = 'explore-card' }) {
  const { content } = useStore();
  const src = useSketchSource(courseId);
  const cover = index % COVERS.length;
  const head = html`<div class="ec-cover" aria-hidden="true">${COVERS[cover]}</div>`;
  if (!src || src.error) return html`<article class=${`explore-card loading cover-${cover}`} data-course=${courseId} aria-busy="true">${head}<div class="ec-body"><h3 class="ec-title">${shortTitle(content.courses.courses[courseId].course.title)}</h3></div></article>`;
  const f = cardFacts(src, content.courses.atlas.topics);
  const href = `#/preview/${courseId}`;
  return html`<article class=${`explore-card cover-${cover}`} data-testid=${testid} data-course=${courseId}>
    ${head}
    <div class="ec-body">
      <h3 class="ec-title"><a class="ec-open" href=${href} data-testid="explore-open">${f.title}</a></h3>
      <p class="ec-goal">${f.goal}</p>
      <ol class="ec-levels" aria-label="Levels">${f.levels.map((l) => html`<li>${l}</li>`)}</ol>
      <p class="ec-meta small" data-testid="explore-meta">${f.topics} topics · about ${f.weeks} week${f.weeks === 1 ? '' : 's'} at 1 h/day</p>
      ${f.first && html`<p class="ec-first small"><span>First lesson</span><b>${f.first.title}</b></p>`}
      ${f.first?.ready && html`<a class="ec-sample" href=${`#/sample/${courseId}/${f.first.id}`} data-testid="sample-lesson">See a sample lesson</a>`}
    </div>
  </article>`;
}

export function ExploreRow({ ids }) {
  const { content } = useStore();
  if (!ids.length) return null;
  return html`<section class="explore" data-testid="explore" aria-labelledby="explore-h">
    <h2 class="h-sm" id="explore-h">Explore a course</h2>
    <div class="explore-grid">${ids.map((id) => html`<${ExploreCard} key=${id} courseId=${id} index=${content.courses.ids.indexOf(id)} />`)}</div>
  </section>`;
}
