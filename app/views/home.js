import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { useStore, getState, getContent, replaceCourses } from '../store.js';
import { buildStatus, startBuild, cancelBuild, getBridge } from '../tutor-client.js';
import { providerOf, effortFor, PROVIDER_IDS } from '../core/tutor.js';
import { matchCatalogue, intentFor, parseChips, courseIdFor, architectCommand } from '../core/intake.js';
import { loadCourses, forgetCourseIndex } from '../course-loader.js';
import { startedCourses, nextFor, useRecordPlan, go } from '../learner.js';
import { ProgressLine } from './you.js';
import { setCtx } from './tutor.js';
import { ExploreRow, ExploreCard, Emblem, shortTitle, unstarted, gridCols, spanOf } from './explore.js';
import { formatOfFor } from './stepbar.js';
import { tagOf } from '../core/steps.js';
import { useChange, BuildingLine } from './change.js';
import { useLessons, stateOf } from './generate.js';
import { nextLessonLine } from '../core/genstate.js';
import { Button, StateNode, Input, Chip, Card, Tag, Loading, Skeleton, SkeletonText } from './kit.js';
import { pollMs } from '../core/poll.js';
import { openProjects } from '../core/project.js';
import { useCatalog, CatalogSection, UpdatesLine } from './catalog.js';

export const DRAFT = 'adhy.intake.v1';
export const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || null; } catch { return null; } };
const writeDraft = (d) => { try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* private mode */ } };

const MINE = 'adhy.mine.v1';
export const myBuilds = () => { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } };
const remember = (id) => { try { localStorage.setItem(MINE, JSON.stringify([...new Set([...myBuilds(), id])])); } catch { /* private mode */ } };
const forget = (id) => { try { localStorage.setItem(MINE, JSON.stringify(myBuilds().filter((x) => x !== id))); } catch { /* private mode */ } };

const LIVE = new Set(['running', 'cancelling']);
const SHOWN = new Set(['running', 'cancelling', 'failed', 'interrupted', 'quota']);
let buildNow;
let pollGen = 0;
let pollTimer = null;
const buildSubs = new Set();
const setBuild = (b) => { buildNow = b; for (const f of buildSubs) f(b); };

async function pollBuild() {
  const gen = ++pollGen;
  clearTimeout(pollTimer);
  const b = await buildStatus();
  if (gen !== pollGen) return;
  setBuild(b);
  if (buildSubs.size) pollTimer = setTimeout(pollBuild, pollMs(!!b && (LIVE.has(b.state) || b.stocking === 'running')));
}

export function useBuild() {
  const [b, set] = useState(buildNow);
  useEffect(() => {
    buildSubs.add(set);
    pollBuild();
    return () => { buildSubs.delete(set); if (!buildSubs.size) { pollGen++; clearTimeout(pollTimer); } };
  }, []);
  return b;
}

let refreshing = null;
export function refreshCourses() {
  refreshing ||= (async () => {
    try { forgetCourseIndex(); replaceCourses(await loadCourses()); } finally { refreshing = null; }
  })();
  return refreshing;
}

function useCourseRefresh(b) {
  const known = b?.id && !!getContent().courses.courses[b.id];
  useEffect(() => { if (b?.id && b.state === 'ready' && !known) refreshCourses(); }, [b?.id, b?.state, known]);
  useEffect(() => { if (b?.id && b.state === 'ready' && ['done', 'paused', 'stopped'].includes(b.stocking)) refreshCourses(); }, [b?.id, b?.stocking]);
  useEffect(() => {
    if (!(b?.state === 'ready' && b.stocking === 'running')) return undefined;
    const t = setInterval(refreshCourses, 60e3);
    return () => clearInterval(t);
  }, [b?.state, b?.stocking]);
}

export async function makeCourse(text) {
  const id = courseIdFor(text);
  writeDraft({ goal: text, chips: parseChips(text).chips, match: null, fresh: true });
  if (!(await buildStatus())) return { offline: true, id };
  try {
    const settings = getState().settings;
    const efforts = Object.fromEntries(PROVIDER_IDS.map((p) => [p, effortFor(getBridge().health, p, null, settings)]));
    const b = await startBuild({ goal: text, id, provider: providerOf(settings), efforts });
    remember(id);
    writeDraft({ ...readDraft(), fresh: false });
    setBuild(b);
    pollBuild();
    return { ok: true, id };
  } catch (e) {
    if (e.code === 'exists') { remember(id); return { exists: true, id }; }
    if (e.code === 'busy') { if (e.build) setBuild(e.build); return { busy: true, id }; }
    return { error: e.message, id };
  }
}

export async function startGoal(goal, catalogue) {
  const text = goal.trim();
  if (!text) return null;
  const match = matchCatalogue(text, catalogue);
  if (match) {
    writeDraft({ goal: text, chips: parseChips(text).chips, match: match.id, fresh: false });
    location.hash = `#/preview/${match.id}`;
    return null;
  }
  const r = await makeCourse(text);
  if (r.ok) location.hash = '#/';
  else if (r.exists) { if (!getContent().courses.courses[r.id]) await refreshCourses(); location.hash = `#/preview/${r.id}`; }
  else if (r.offline) location.hash = `#/build/${r.id}`;
  return r;
}

const GOAL_IDEAS = ['SQL', 'DSA for interviews', 'Machine learning'];

function GoalBox({ compact, courses = [] }) {
  const { content } = useStore();
  const [goal, setGoal] = useState('');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState(null);
  const ref = useRef();
  const catalogue = content.courses.catalogue || [];
  const fill = (x) => { setGoal(x); ref.current?.focus(); };
  const submit = async (e) => {
    e.preventDefault();
    setNote(null);
    setSending(true);
    const r = await startGoal(goal, catalogue).finally(() => setSending(false));
    if (r?.ok) setGoal('');
    else if (r?.busy) setNote('Another course is being built. One course is built at a time.');
    else if (r?.error) setNote(r.error);
  };
  return html`<form class=${cx('goal-box-v2', compact && 'compact')} onSubmit=${submit} data-testid="goal-form">
    <label class="sr-only" for="goal-input">What do you want to learn?</label>
    <div class="goal-row">
      <${Input} id="goal-input" inputRef=${ref} class="goal-input" data-testid="goal-input" autocomplete="off" placeholder="e.g. System design for interviews" value=${goal} onInput=${(e) => setGoal(e.target.value)} />
      <${Button} variant=${compact ? 'secondary' : 'primary'} size="lg" type="submit" data-testid="make-course" disabled=${!goal.trim() || sending} loading=${sending}>${compact ? 'Start' : 'Make my course'}</${Button}>
    </div>
    ${note && html`<p class="goal-note small" data-testid="goal-note" role="status">${note}</p>`}
    ${!compact && html`<div class="examples" data-testid="examples">
      ${courses.length > 0 && html`<div class="ex-row"><span class="ex-label">Ready to start</span>
        ${courses.map((id) => html`<${Chip} class="course-chip" data-course=${id} href=${`#/preview/${id}`} icon="book">${shortTitle(content.courses.courses[id].course.title)}</${Chip}>`)}</div>`}
      <div class="ex-row"><span class="ex-label">Make a new one</span>
        ${GOAL_IDEAS.map((x) => html`<${Chip} class="archetype idea-chip" icon="plus" onClick=${() => fill(x)}>${x}</${Chip}>`)}</div></div>`}
  </form>`;
}

export function HomePage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Home', selection: '' }), []);
  const b = useBuild();
  useCourseRefresh(b);
  const { cat } = useCatalog();
  const ids = startedCourses();
  const building = b?.id && SHOWN.has(b.state) ? b : null;
  const built = myBuilds().filter((id) => content.courses.courses[id] && !ids.includes(id) && id !== building?.id);
  // Courses here that the catalogue section already shows (with Start) are not repeated below it.
  const inCatalog = new Set(cat?.ok ? cat.courses.map((c) => c.id) : []);
  const explore = unstarted(content, ids).filter((id) => !built.includes(id) && id !== building?.id && !inCatalog.has(id));
  const nMine = (building ? 1 : 0) + built.length;
  const mine = (building || built.length > 0) && html`<div class=${`explore-grid my-grid cols-${gridCols(nMine)}`}>
    ${building && html`<${BuildCard} key=${building.id} b=${building} />`}
    ${built.map((id) => html`<${ExploreCard} key=${id} courseId=${id} index=${content.courses.ids.indexOf(id)} testid="my-course-card" />`)}
  </div>`;
  if (!ids.length) {
    return html`<div class="page v2-page home first" data-testid="home-first">
      <section class="hero">
        <h1 class="display">What do you want to learn?</h1>
        <p class="lede">Type a subject. You get a step-by-step course, from the basics to interview level.</p>
        <${GoalBox} courses=${explore} />
      </section>
      <${UpdatesLine} />
      ${mine && html`<section class="my-courses" data-testid="my-courses"><h2 class="h-sm">Your courses</h2>${mine}</section>`}
      <${CatalogSection} />
      <${ExploreRow} ids=${explore} />
    </div>`;
  }
  const [first, ...rest] = ids;
  return html`<div class="page v2-page home returning" data-testid="home">
    <p class="kicker">Welcome back</p>
    <${UpdatesLine} />
    <${ContinueCard} courseId=${first} title=${content.courses.courses[first].course.title} />
    ${(rest.length > 0 || mine) && html`<section class="other-courses my-courses" data-testid="my-courses"><h2 class="h-sm">Your courses</h2>
      ${rest.map((id) => html`<${CourseRow} key=${id} courseId=${id} title=${content.courses.courses[id].course.title} />`)}${mine}</section>`}
    <section class="learn-new"><h2 class="h-sm">Learn something new</h2><${GoalBox} compact courses=${explore} /></section>
    <${CatalogSection} hideStarted />
    <${ExploreRow} ids=${explore} />
  </div>`;
}

export function buildLine(b) {
  if (b.state === 'quota') return 'Paused — will continue when your limit resets';
  if (b.state === 'failed' || b.state === 'interrupted') return 'Couldn’t finish building this course.';
  if (b.state === 'cancelling') return 'Stopping…';
  return 'Being built';
}

function BuildCard({ b }) {
  const [asked, setAsked] = useState(false);
  const live = LIVE.has(b.state);
  const failed = b.state === 'failed' || b.state === 'interrupted';
  const cancel = async () => { setAsked(true); try { setBuild(await cancelBuild()); forget(b.id); pollBuild(); } finally { setAsked(false); } };
  const retry = async () => { setAsked(true); try { await makeCourse(b.goal); } finally { setAsked(false); } };
  return html`<${Card} as="article" class=${cx('explore-card build-card', live && 'live')} data-testid="build-card" data-course=${b.id} data-state=${b.state} aria-busy=${live ? 'true' : 'false'}>
    <div class="ec-top"><${Emblem} title=${b.goal} index=${b.id.length} /></div>
    <div class="ec-body">
      <h3 class="ec-title">${b.goal}</h3>
      <p class="build-line" data-testid="build-line" role="status">${b.state === 'running' && html`<span class="build-dot" aria-hidden="true"></span>`}${buildLine(b)}${failed && html` <${Button} variant="link" type="submit" data-testid="build-retry" disabled=${asked} onClick=${retry}>Try again</${Button}>`}</p>
      ${b.state !== 'cancelling' && html`<div class="build-actions"><${Button} variant="quiet" class="small" type="submit" data-testid="build-cancel" disabled=${asked} onClick=${cancel}>Cancel</${Button}></div>`}
    </div>
  </${Card}>`;
}

export function BuildPage({ id }) {
  const b = useBuild();
  const draft = readDraft();
  const goal = draft?.goal || id.replace(/-/g, ' ');
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState(null);
  useEffect(() => {
    if (!b) return;
    if (b.id === id && SHOWN.has(b.state)) { location.replace('#/'); return; }
    if (b.id === id && b.state === 'ready') { refreshCourses().then(() => location.replace(`#/preview/${id}`)); return; }
    if (draft?.fresh && draft.goal) makeCourse(draft.goal).then((r) => { if (r.ok) location.replace('#/'); else if (r.exists) refreshCourses().then(() => location.replace(`#/preview/${id}`)); else setNote(r.busy ? 'Another course is being built. One course is built at a time.' : r.error); });
  }, [b?.id, b?.state]);
  const cmd = architectCommand(intentFor(goal, draft?.chips || {}), { id });
  return html`<div class="page v2-page narrow build-page" data-testid="build">
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <h1 class="display">${goal}</h1>
    ${note ? html`<p class="lede" data-testid="build-note">${note}</p><${Button} href="#/">Back home</${Button}>`
      : b === null ? html`<p class="lede" data-testid="build-offline">Adhyayan makes new courses on your computer, with your own AI subscription. Start it, and this course starts building.</p>
        <details class="how-to"><summary>How do I start it?</summary>
          <p class="small">Open a terminal in the Adhyayan folder and run <code>npm start</code>. Or paste this to make just this course:</p>
          <pre class="cmd">${cmd}</pre>
          <${Button} size="sm" type="submit" onClick=${() => { navigator.clipboard?.writeText(cmd); setCopied(true); }}>${copied ? 'Copied' : 'Copy'}</${Button}>
        </details>`
      : html`<${Loading} label="Checking the course builder" testid="page-loading"><${SkeletonText} lines=${2} /></${Loading}>`}
  </div>`;
}


export function nextLine(n, state = 'none') {
  if (n.finished && !['activity', 'project'].includes(n.item?.kind)) return 'You have finished every topic. Reviews keep it fresh.';
  if (n.unwritten) return nextLessonLine(state, !!n.practice);
  if (!n.item) return n.later ? `Done for today. Next time: ${n.later.title}` : 'Done for today.';
  return `Next: ${n.copy.title}${n.copy.min ? ` · ${n.copy.min} min` : ''}`;
}

export const nextButton = (n) => (n.item ? 'Continue' : n.practice ? 'Practice' : n.unwritten ? 'Continue' : n.later ? 'Keep going' : 'Open course');
// From Home, an unwritten next lesson opens the prompt to generate it; the course page offers Generate itself.
const homeHref = (n, courseId) => (n.unwritten && !n.practice ? `#/next/${courseId}` : n.href);

const GROUP_TAG = { lesson: 'Lesson', practice: 'Practice', test: 'Test', recall: 'Recall', handson: 'Hands-on', project: 'Project', fixup: 'Fix-up', other: 'Next step' };

// The returning learner's front door: the exact next step, its type and time, one marigold Continue, and the recall
// that is due today (when it is not already the next step).
function ContinueCard({ courseId, title }) {
  const { content, derived } = useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(n.unwritten ? courseId : null);
  const sec = n.item?.kind === 'activity' ? (content.courses.courses[courseId].sections || []).find((x) => x.id === n.item.ref) : null;
  const tag = n.item ? (sec ? tagOf({ type: 'activity', kind: sec.kind, id: sec.id }, formatOfFor(content, courseId)) : GROUP_TAG[n.copy.group] || 'Next step') : n.unwritten ? 'Lesson' : null;
  const review = n.item?.kind !== 'review' ? n.plan.items.find((x) => x.kind === 'review') : null;
  const index = content.courses.ids.indexOf(courseId);
  // a project whose lessons are done stays in sight until it is done, unless it is already the next step
  const waiting = openProjects(n.model, derived.E).filter((u) => !(n.item?.kind === 'project' && n.item.ref === u)).pop();
  return html`<${Card} as="article" class="continue-card" data-testid="continue-card" data-course=${courseId} data-vt-scope>
    <div class="cc-top"><${Emblem} title=${title} index=${index} size=${56} />
      <div class="cc-head"><h1 class="display" data-vt=${`course:${courseId}`}>${title}</h1><span class="small muted">${n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`}</span></div></div>
    <${BuildingLine} change=${change} />
    <${ProgressLine} path=${n.path} />
    <div class="cc-next">
      ${tag && html`<${Tag} tone="next" class="cc-tag">${tag}</${Tag}>`}
      <p class="next-line" data-testid="next-line">${nextLine(n, stateOf(lessons, n.upcoming))}</p>
      ${n.copy?.note && html`<p class="small muted next-why" data-testid="next-why">${n.copy.note}</p>`}
      ${waiting && html`<p class="small muted" data-testid="project-open">Not done yet: the project <a href=${`#/c/${courseId}/u/${waiting}/project`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}/u/${waiting}/project`); }}>${n.model.units[waiting].project}</a>.</p>`}
    </div>
    <div class="cc-actions"><${Button} variant="primary" size="lg" data-testid="continue" href=${homeHref(n, courseId)} onClick=${(e) => { e.preventDefault(); go(courseId, homeHref(n, courseId)); }}>${nextButton(n)} <${Icon} name="arrow" size=${15} /></${Button}>
      <${Button} variant="ghost" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}><${Icon} name="list" size=${15} /> View path</${Button}>
      ${review && html`<${Button} variant="quiet" class="cc-recall" href="#/review" data-testid="recall-due"><${StateNode} state="review" label=${false} /> ${review.kcs.length} recall question${review.kcs.length === 1 ? '' : 's'} due today</${Button}>`}</div>
  </${Card}>`;
}

function CourseRow({ courseId, title }) {
  useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(n.unwritten ? courseId : null);
  return html`<article class="course-row" data-course=${courseId} data-vt-scope>
    <div class="cr-main"><h3 data-vt=${`course:${courseId}`}><a href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>${title}</a></h3>${change?.state === 'applying' || change?.state === 'writing' ? html`<${BuildingLine} change=${change} />` : html`<span class="small muted">${nextLine(n, stateOf(lessons, n.upcoming))}</span>`}</div>
    <${Button} href=${homeHref(n, courseId)} onClick=${(e) => { e.preventDefault(); go(courseId, homeHref(n, courseId)); }}>${nextButton(n)}</${Button}>
  </article>`;
}

