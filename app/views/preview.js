import { html, useState, useEffect, cx, Icon } from '../lib.js';
import { useStore, emitMany, setSetting, adoption, getState } from '../store.js';
import { withDepth } from '../core/diffs.js';
import { closedForm, components, courseShape } from '../core/closedform.js';
import { levelsOf } from '../core/next.js';
import { useSketchSource } from './intake.js';
import { readDraft } from './home.js';
import { go } from '../learner.js';
import { setCtx } from './tutor.js';
import { Emblem, courseCounts } from './explore.js';
import { Button, Card, Segmented, Tag, Loading, Skeleton, SkeletonText, EmptyState } from './kit.js';

const DAILY = [30, 60, 90, 120];
const AIMS = [['survey', 'Understand', 'The essentials'], ['working', 'Use at work', 'A solid working knowledge'], ['deep', 'Interview', 'Everything, with every practice case']];
export const minutesLabel = (m) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const goalLineOf = (course) => (course.outcomes.length ? `By the end, you can ${lower(course.outcomes[course.outcomes.length - 1].text)}.` : course.goal.text);

function weeksRaw(src, depth, D) {
  const { course, forecast, architect, coursePass } = src;
  const days = course.budget.days.length;
  const gate = depth === course.goal.depth ? [forecast, ...(src.grid || [])].find((x) => x?.source === 'gate' && x.D === D && x.days === days) : null;
  return gate ? gate.weeks : closedForm(components(courseShape(withDepth(course, depth), architect, coursePass)), { D, days, s: course.budget.test_share }).weeks;
}
export function weeksFor(src, depth, D) {
  return Math.max(1, Math.round(weeksRaw(src, depth, D)));
}
// One time estimate everywhere a course is compared: total hours of study at the course's depth. It does not depend on
// the time-per-day choice, so a catalogue card and the preview always agree (weeks are shown only once you pick a pace).
export const HOURS_DAILY = 60;
export function hoursFor(src, depth) {
  return Math.max(1, Math.round(weeksRaw(src, depth, HOURS_DAILY) * src.course.budget.days.length * (HOURS_DAILY / 60)));
}

export function PreviewPage({ id }) {
  const { content } = useStore();
  const src = useSketchSource(id);
  const draft = readDraft();
  const [D, setD] = useState(null);
  const [depth, setDepth] = useState(null);
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Course preview', selection: '' }), []);
  if (src === undefined) return html`<div class="page v2-page narrow"><${EmptyState} title="We couldn't find that course" action=${html`<${Button} href="#/">Go home</${Button}>`} /></div>`;
  if (!src) return html`<div class="page v2-page preview-page"><${PreviewSkeleton} /></div>`;
  if (src.error) return html`<div class="page v2-page narrow"><p>This course could not be loaded: ${src.error}</p></div>`;
  const { course, architect, entry } = src;
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const parsedD = draft?.match === id && DAILY.includes(draft.chips?.daily_min) ? draft.chips.daily_min : null;
  const wantD = D ?? parsedD ?? course.budget.daily_min;
  const wantDepth = depth ?? course.goal.depth;
  const edited = withDepth(course, wantDepth);
  const route = edited.committed_route.topics;
  const levels = levelsOf({ stages: course.stages, unitOrder: course.stages.flatMap((s) => s.units), target: course.goal.target }).map((l) => ({ ...l, n: route.filter((t) => l.units.includes(course.placements[t].unit)).length, about: [...new Set(l.units.map((u) => course.stages.find((s) => s.units.includes(u)).title))] }));
  const first = route[0];
  const weeks = weeksFor(src, wantDepth, wantD);
  const hours = hoursFor(src, wantDepth);
  const counts = courseCounts(content, entry.course || id, route, edited);
  const firstReady = first && content.courses.atlas.topics[first] && content.courses.atlas.topics[first].status !== 'stub';
  const index = Math.max(0, (content.courses.ids || []).indexOf(entry.course || id));
  const days = course.budget.days.length;
  const goalLine = goalLineOf(course);
  const live = entry.course && content.courses.courses[entry.course];
  const started = live && adoption(getState().events, entry.course);
  const start = () => {
    const base = course.budget;
    const budget = { daily_min: wantD, days: base.days, test_share: base.test_share, weekly_slot: base.weekly_slot, review_min: wantD === base.daily_min ? base.review_min : Math.max(15, Math.round(0.25 * wantD)) };
    const decided = new Set(getState().events.filter((e) => e.type === 'plan.diff').map((e) => e.diff));
    emitMany([
      ...src.diffs.filter((d) => !decided.has(d.id)).map((d) => ['plan.diff', { diff: d.id, status: 'rejected' }]),
      ['adopt', { course: entry.course, depth: wantDepth, budget, sittings: 1, route_version: edited.committed_route.version, diffs: [] }],
    ]);
    setSetting('budgets', { ...(getState().settings.budgets || {}), [entry.course]: budget });
    go(entry.course, `#/c/${entry.course}`);
  };
  const sample = live && firstReady ? `#/sample/${entry.course}/${first}` : null;
  return html`<div class="page v2-page preview-page" data-testid="preview" data-course=${id}>
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <header class="v2-head preview-hero">
      <${Emblem} title=${course.title} index=${index} size=${64} />
      <div><p class="kicker">Course · ${route.length} lessons</p><h1 class="display" data-vt=${`course:${entry.course || id}`}>${course.title}</h1><p class="lede">${goalLine}</p></div>
    </header>
    <ul class="pv-facts" aria-label="What is in it">
      ${[[route.length, 'lessons'], [counts.practice, 'practice questions'], [counts.handsOn, 'hands-on tasks'], [counts.tests, 'unit tests'], [`${hours} h`, 'of study in all', 'estimate-hours']].map(([n, what, testid]) => html`<${Card} as="li" variant="flat" class="pv-fact"><b data-testid=${testid}>${n}</b><span>${what}</span></${Card}>`)}
    </ul>
    <ol class="level-path" aria-label="Your path">${levels.map((l, i) => html`<${Card} as="li" variant="flat" class="lp-step"><span class="lp-dot">${i + 1}</span><div><b>${l.name}</b><span class="small muted">${l.n} topic${l.n === 1 ? '' : 's'}</span><span class="lp-about small">${l.about[0]}</span></div></${Card}>`)}</ol>
    ${first && html`<${Card} variant="flat" class="first-lesson"><${Tag}>First lesson</${Tag}><b>${stubs[first]?.title || content.courses.atlas.topics[first]?.title || first}</b>${sample && html`<span class="small muted">About ${content.courses.atlas.topics[first].est_min || 10} min. Read it now; nothing is saved and the course doesn’t start.</span>`}</${Card}>`}
    <section class="preview-pick">
      <p class="estimate" data-testid="estimate">About <b>${weeks} week${weeks === 1 ? '' : 's'}</b> at ${minutesLabel(wantD)} a day, ${days} days a week</p>
      <div class="pick-row"><span class="pick-label" id="pick-daily">Time per day</span><${Segmented} label="Time per day" value=${wantD} onChange=${setD} options=${[...new Set([...DAILY, wantD])].sort((a, b) => a - b).map((m) => [m, minutesLabel(m)])} /></div>
      <div class="pick-row"><span class="pick-label" id="pick-aim">Aim for</span><${Segmented} label="Aim for" value=${wantDepth} onChange=${setDepth} options=${AIMS.map(([d, label, hint]) => ({ value: d, label, title: hint }))} /></div>
    </section>
    <div class="cta-row">${!live
      ? html`<${Button} variant="primary" size="lg" disabled>Start course</${Button}><p class="small muted" data-testid="not-ready">The lessons for this course aren't written yet.</p>`
      : started
        ? html`<${Button} variant="primary" size="lg" href=${`#/c/${entry.course}`} onClick=${(e) => { e.preventDefault(); go(entry.course, `#/c/${entry.course}`); }}>Continue</${Button}>`
        : html`<${Button} variant="primary" size="lg" data-testid="start-course" onClick=${start}>Start course <${Icon} name="arrow" size=${15} /></${Button}>`}
      ${sample && !started && html`<${Button} size="lg" href=${sample} data-testid="try-lesson"><${Icon} name="eye" size=${15} /> Try a lesson</${Button}>`}</div>
  </div>`;
}

// While the course data loads: the page's shape, quietly shimmering (not a "Loading…" line).
function PreviewSkeleton() {
  return html`<${Loading} label="Loading the course" class="preview-skel" testid="page-loading">
    <div class="preview-hero"><${Skeleton} w="64px" h="64px" round /><div class="grow"><${Skeleton} w="120px" /><${Skeleton} class="skel-hero" /><${SkeletonText} lines=${2} /></div></div>
    <div class="pv-facts">${[0, 1, 2, 3, 4].map(() => html`<div class="skel-card"><${Skeleton} class="skel-title" /><${Skeleton} w="70%" /></div>`)}</div>
    <${SkeletonText} lines=${3} />
  </${Loading}>`;
}
