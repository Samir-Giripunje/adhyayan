import { html, useState, useEffect, cx, Icon } from '../lib.js';
import { useStore, emitMany, setSetting, adoption, getState } from '../store.js';
import { withDepth } from '../core/diffs.js';
import { closedForm, components, courseShape } from '../core/closedform.js';
import { levelsOf } from '../core/next.js';
import { useSketchSource } from './intake.js';
import { readDraft } from './home.js';
import { go } from '../learner.js';
import { setCtx } from './tutor.js';

const DAILY = [30, 60, 90, 120];
const AIMS = [['survey', 'Understand', 'The essentials'], ['working', 'Use at work', 'A solid working knowledge'], ['deep', 'Interview', 'Everything, with every practice case']];
export const minutesLabel = (m) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const goalLineOf = (course) => (course.outcomes.length ? `By the end, you can ${lower(course.outcomes[course.outcomes.length - 1].text)}.` : course.goal.text);

export function weeksFor(src, depth, D) {
  const { course, forecast, architect, coursePass } = src;
  const days = course.budget.days.length;
  const gate = depth === course.goal.depth ? [forecast, ...(src.grid || [])].find((x) => x?.source === 'gate' && x.D === D && x.days === days) : null;
  const weeks = gate ? gate.weeks : closedForm(components(courseShape(withDepth(course, depth), architect, coursePass)), { D, days, s: course.budget.test_share }).weeks;
  return Math.max(1, Math.round(weeks));
}

export function PreviewPage({ id }) {
  const { content } = useStore();
  const src = useSketchSource(id);
  const draft = readDraft();
  const [D, setD] = useState(null);
  const [depth, setDepth] = useState(null);
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Course preview', selection: '' }), []);
  if (src === undefined) return html`<div class="page v2-page narrow"><p>We couldn't find that course. <a href="#/">Go home</a></p></div>`;
  if (!src) return html`<div class="page v2-page narrow"><p class="muted">Loading your course…</p></div>`;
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
  return html`<div class="page v2-page preview-page" data-testid="preview" data-course=${id}>
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <header class="v2-head"><h1 class="display">${course.title}</h1><p class="lede">${goalLine}</p></header>
    <ol class="level-path" aria-label="Your path">${levels.map((l, i) => html`<li class="lp-step"><span class="lp-dot">${i + 1}</span><div><b>${l.name}</b><span class="small muted">${l.n} topic${l.n === 1 ? '' : 's'}</span><span class="lp-about small">${l.about[0]}</span></div></li>`)}</ol>
    ${first && html`<p class="first-lesson"><span class="small muted">First lesson</span><b>${stubs[first]?.title || content.courses.atlas.topics[first]?.title || first}</b></p>`}
    <section class="preview-pick">
      <p class="estimate" data-testid="estimate">About <b>${weeks} week${weeks === 1 ? '' : 's'}</b> at ${minutesLabel(wantD)} a day, ${days} days a week</p>
      <div class="pick-row"><span class="pick-label">Time per day</span><div class="seg" role="group" aria-label="Time per day">${[...new Set([...DAILY, wantD])].sort((a, b) => a - b).map((m) => html`<button class=${cx('seg-btn', wantD === m && 'on')} aria-pressed=${wantD === m} onClick=${() => setD(m)}>${minutesLabel(m)}</button>`)}</div></div>
      <div class="pick-row"><span class="pick-label">Aim for</span><div class="seg" role="group" aria-label="Aim for">${AIMS.map(([d, label, hint]) => html`<button class=${cx('seg-btn', wantDepth === d && 'on')} aria-pressed=${wantDepth === d} title=${hint} onClick=${() => setDepth(d)}>${label}</button>`)}</div></div>
    </section>
    <div class="cta-row">${!live
      ? html`<button class="btn primary big" disabled>Start course</button><p class="small muted" data-testid="not-ready">The lessons for this course aren't written yet.</p>`
      : started
        ? html`<a class="btn primary big" href=${`#/c/${entry.course}`} onClick=${(e) => { e.preventDefault(); go(entry.course, `#/c/${entry.course}`); }}>Continue</a>`
        : html`<button class="btn primary big" data-testid="start-course" onClick=${start}>Start course</button>`}</div>
  </div>`;
}
