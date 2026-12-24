// The first page of a course he has not begun (#/preview/<id>, and the course's own page until it is begun): its whole
// drawing as it stands before the first lesson, what it leads to, what it holds, how long it takes at his pace, and two
// ways in: start it, or read its first lesson first. A door of a unit opens that unit's first lesson as a sample: nothing
// is saved, and the course does not start.
import { html, useState, useEffect, useMemo, useRef } from '../../lib.js';
import { useStore, emitMany, setSetting, adoption, getState } from '../../store.js';
import { withDepth } from '../../core/diffs.js';
import { weeksFor, hoursFor } from '../../core/estimate.js';
import { writtenLessons } from '../../core/steps.js';
import { levelsOf } from '../../core/next.js';
import { useSketchSource } from '../../sketch-source.js';
import { readDraft } from '../../course-builder.js';
import { go } from '../../learner.js';
import { storyFor } from '../../looks/data.js';
import { World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { setCtx } from '../tutor.js';
import { courseCounts, goalLineOf } from '../course-facts.js';
import { AllUnits } from './parts.js';
import { Nowhere } from '../chrome/nowhere.js';
import { Segmented, Loading, Skeleton, SkeletonText } from '../kit.js';

const DAILY = [30, 60, 90, 120];
const AIMS = [['survey', 'Understand', 'The essentials'], ['working', 'Use at work', 'A solid working knowledge'], ['deep', 'Interview', 'Everything, with every practice case']];
const minutesLabel = (m) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function PreviewPage({ id }) {
  const { content, derived } = useStore();
  const src = useSketchSource(id);
  const draft = readDraft();
  const th = useLight();
  const root = useRef();
  const [D, setD] = useState(null);
  const [depth, setDepth] = useState(null);
  const [all, setAll] = useState(false);
  const live = content.courses.courses[id];
  const view = useMemo(() => (live ? storyFor(content, derived, id) : null), [content, derived, id]);
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Course preview', selection: '' }), []);
  if (src === undefined) return html`<${Nowhere} title="We couldn’t find that course">It is not on this computer, and not in the list of courses either.</${Nowhere}>`;
  if (src?.error) return html`<${Nowhere} title="This course could not be loaded">${src.error}</${Nowhere}>`;
  const title = live?.course.title || src?.course.title;
  const atlas = content.courses.atlas.topics;
  const ready = (t) => atlas[t] && atlas[t].status !== 'stub';
  const sampleOf = (u) => { const l = u.lessons.find((x) => ready(x.id)); return l ? `#/sample/${id}/${l.id}` : undefined; };
  const onUnit = (u) => { const to = u && sampleOf(u); if (to) location.hash = to; else setAll(true); };
  return html`<div class="pg-page pg-preview" data-testid="preview" data-course=${id} aria-busy=${src ? undefined : 'true'} ref=${root}>
    <section class="pg-first">
      ${view ? html`<${World} of="home" view=${view} onUnit=${onUnit} hrefOf=${sampleOf} th=${th} />`
        : html`<${World} of="ground" th=${th} /><div class="pg-alone"><${World} of="plot" id=${id} title=${title} kind="away" lessons=${src?.architect.reduce((a, s) => a + s.topics.length, 0)} th=${th} /></div>`}
      <div class="pg-words">
        ${!src ? html`<${Loading} label="Loading the course" testid="page-loading"><${Skeleton} class="skel-hero" /><${SkeletonText} lines=${3} /></${Loading}>` : html`
        <a class="lk-word pg-back" href="#/"><${Ic} n="left" />Home</a>
        <h1 class="pg-hello" data-content data-vt=${`course:${id}`}>${title}</h1>
        <${Before} id=${id} src=${src} live=${live} draft=${draft} D=${D} setD=${setD} depth=${depth} setDepth=${setDepth} ready=${ready} />`}
      </div>
    </section>
    ${all && html`<${AllUnits} view=${view} onUnit=${onUnit} onClose=${() => setAll(false)} />`}
    <${Guide} root=${root} deps=${[id, th, !!src, D, depth]} />
  </div>`;
}

function Before({ id, src, live, draft, D, setD, depth, setDepth, ready }) {
  const { content } = useStore();
  const { course, architect } = src;
  const base = course.budget;
  const wantD = D ?? (draft?.match === id && DAILY.includes(draft.chips?.daily_min) ? draft.chips.daily_min : base.daily_min);
  const wantDepth = depth ?? course.goal.depth;
  const edited = withDepth(course, wantDepth);
  const { ids: route, hours: lessonTime } = writtenLessons(content.courses.atlas.topics, edited.committed_route.topics);
  const levels = levelsOf({ stages: course.stages, unitOrder: course.stages.flatMap((s) => s.units), target: course.goal.target }).map((l) => ({ name: l.name, n: route.filter((t) => l.units.includes(course.placements[t].unit)).length }));
  const counts = courseCounts(content, id, route, edited);
  const weeks = weeksFor(src, wantDepth, wantD), hours = lessonTime ?? hoursFor(src, wantDepth), days = base.days.length;
  const first = route[0], sample = live && first && ready(first) ? `#/sample/${id}/${first}` : null;
  const firstTitle = first && (architect.flatMap((p) => p.topics).find((t) => t.id === first)?.title || content.courses.atlas.topics[first]?.title || first);
  const started = live && adoption(getState().events, id);
  const start = () => {
    const budget = { daily_min: wantD, days: base.days, test_share: base.test_share, weekly_slot: base.weekly_slot, review_min: wantD === base.daily_min ? base.review_min : Math.max(15, Math.round(0.25 * wantD)) };
    const decided = new Set(getState().events.filter((e) => e.type === 'plan.diff').map((e) => e.diff));
    emitMany([
      ...src.diffs.filter((d) => !decided.has(d.id)).map((d) => ['plan.diff', { diff: d.id, status: 'rejected' }]),
      ['adopt', { course: id, depth: wantDepth, budget, sittings: 1, route_version: edited.committed_route.version, diffs: [] }],
    ]);
    setSetting('budgets', { ...(getState().settings.budgets || {}), [id]: budget });
    go(id, `#/c/${id}`);
  };
  // A nought is not a fact worth saying: what the course does not have is simply not listed.
  const holds = [[route.length, 'lesson'], [counts.practice, 'practice question'], [counts.handsOn, 'hands-on task'], [counts.projects, 'project of your own', 'projects of your own'], [counts.tests, 'unit test']].filter(([n]) => n);
  return html`<p class="pg-lead" data-content>${goalLineOf(course)}</p>
    <ul class="pg-holds" aria-label="What is in it">${holds.map(([n, one, many]) => html`<li key=${one}><b>${n}</b> ${n === 1 ? one : many || `${one}s`}</li>`)}</ul>
    ${levels.length > 1 && route.length > 0 && html`<ol class="pg-levels" aria-label="Your path">${levels.map((l) => html`<li key=${l.name}><b>${l.name}</b><span>${l.n ? plural(l.n, 'lesson') : 'On the way'}</span></li>`)}</ol>`}
    <${Panel} class="pg-begin">
      <p class="pg-estimate"><span data-testid="estimate">About <b>${plural(weeks, 'week')}</b> at ${minutesLabel(wantD)} a day, ${days} days a week</span><small><span data-testid="estimate-hours">${hours} h</span> ${lessonTime ? `of lessons, plus practice${counts.projects ? ' and projects' : ''}` : 'of study in all'}</small></p>
      <div class="pg-choice"><span>Time per day</span><${Segmented} label="Time per day" value=${wantD} onChange=${setD} options=${[...new Set([...DAILY, wantD])].sort((a, b) => a - b).map((m) => [m, minutesLabel(m)])} /></div>
      <div class="pg-choice"><span>Aim for</span><${Segmented} label="Aim for" value=${wantDepth} onChange=${setDepth} options=${AIMS.map(([d, label, hint]) => ({ value: d, label, title: hint }))} /></div>
      <div class="pg-go">${!live ? html`<p class="pg-plot-bad" data-testid="not-ready">The lessons for this course aren’t written yet.</p>`
        : html`${started ? html`<a class="lk-key lit" data-testid="go-on" href=${`#/c/${id}`} onClick=${(e) => { e.preventDefault(); go(id, `#/c/${id}`); }}>Continue <${Ic} n="right" /></a>`
          : html`<button type="button" class="lk-key lit" data-testid="start-course" onClick=${start}>Start course <${Ic} n="right" /></button>`}<i class="lk-perch" data-perch></i>
          ${sample && !started && html`<a class="lk-key" href=${sample} data-testid="try-lesson"><${Ic} n="play" />Try a lesson</a>`}`}</div>
    </${Panel}>
    ${first && html`<p class="pg-firstlesson">First lesson: <b data-content>${firstTitle}</b>${sample && !started ? `, about ${content.courses.atlas.topics[first].est_min || 10} min. Try it now: nothing is saved, and the course doesn’t start.` : ''}</p>`}`;
}
