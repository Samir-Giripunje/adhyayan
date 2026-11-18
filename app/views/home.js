import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { useStore, getState, getContent, replaceCourses } from '../store.js';
import { buildStatus, startBuild, cancelBuild, getBridge } from '../tutor-client.js';
import { providerOf, effortFor, PROVIDER_IDS } from '../core/tutor.js';
import { matchCatalogue, intentFor, parseChips, courseIdFor, architectCommand } from '../core/intake.js';
import { loadCourses, forgetCourseIndex } from '../course-loader.js';
import { startedCourses, nextFor, useRecordPlan, go } from '../learner.js';
import { ProgressLine } from './you.js';
import { setCtx } from './tutor.js';
import { ExploreRow, ExploreCard, COVERS, shortTitle, unstarted } from './explore.js';
import { useChange, BuildingLine } from './change.js';
import { useLessons, stateOf } from './generate.js';
import { nextLessonLine } from '../core/genstate.js';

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
  if (buildSubs.size) pollTimer = setTimeout(pollBuild, b && (LIVE.has(b.state) || b.stocking === 'running') ? 1500 : 15000);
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
      <input id="goal-input" ref=${ref} class="goal-input" data-testid="goal-input" autocomplete="off" placeholder="e.g. System design for interviews" value=${goal} onInput=${(e) => setGoal(e.target.value)} />
      <button class=${cx('btn', compact ? '' : 'primary', 'big')} type="submit" data-testid="make-course" disabled=${!goal.trim() || sending}>${compact ? 'Start' : 'Make my course'}</button>
    </div>
    ${note && html`<p class="goal-note small" data-testid="goal-note" role="status">${note}</p>`}
    ${!compact && html`<div class="examples" data-testid="examples"><span class="small muted">Try:</span>
      ${courses.map((id) => html`<a class="chip course-chip" data-course=${id} href=${`#/preview/${id}`}><${Icon} name="book" size=${12} />${shortTitle(content.courses.courses[id].course.title)}</a>`)}
      ${GOAL_IDEAS.map((x) => html`<button type="button" class="chip idea-chip" onClick=${() => fill(x)}>${x}</button>`)}</div>`}
  </form>`;
}

export function HomePage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Home', selection: '' }), []);
  const b = useBuild();
  useCourseRefresh(b);
  const ids = startedCourses();
  const building = b?.id && SHOWN.has(b.state) ? b : null;
  const built = myBuilds().filter((id) => content.courses.courses[id] && !ids.includes(id) && id !== building?.id);
  const explore = unstarted(content, ids).filter((id) => !built.includes(id) && id !== building?.id);
  const mine = (building || built.length > 0) && html`<div class="explore-grid my-grid">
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
      ${mine && html`<section class="my-courses" data-testid="my-courses"><h2 class="h-sm">Your courses</h2>${mine}</section>`}
      <${ExploreRow} ids=${explore} />
    </div>`;
  }
  const [first, ...rest] = ids;
  return html`<div class="page v2-page home" data-testid="home">
    <p class="kicker">Welcome back</p>
    <${ContinueCard} courseId=${first} title=${content.courses.courses[first].course.title} />
    ${(rest.length > 0 || mine) && html`<section class="other-courses my-courses" data-testid="my-courses"><h2 class="h-sm">Your courses</h2>
      ${rest.map((id) => html`<${CourseRow} key=${id} courseId=${id} title=${content.courses.courses[id].course.title} />`)}${mine}</section>`}
    <section class="learn-new"><h2 class="h-sm">Learn something new</h2><${GoalBox} compact courses=${explore} /></section>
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
  return html`<article class=${cx('explore-card build-card', `cover-${b.id.length % COVERS.length}`, live && 'live')} data-testid="build-card" data-course=${b.id} data-state=${b.state} aria-busy=${live ? 'true' : 'false'}>
    <div class="ec-cover" aria-hidden="true">${COVERS[b.id.length % COVERS.length]}</div>
    <div class="ec-body">
      <h3 class="ec-title">${b.goal}</h3>
      <p class="build-line" data-testid="build-line" role="status">${b.state === 'running' && html`<span class="build-dot" aria-hidden="true"></span>`}${buildLine(b)}${failed && html` <button class="link-btn" data-testid="build-retry" disabled=${asked} onClick=${retry}>Try again</button>`}</p>
      ${b.state !== 'cancelling' && html`<div class="build-actions"><button class="link-quiet small" data-testid="build-cancel" disabled=${asked} onClick=${cancel}>Cancel</button></div>`}
    </div>
  </article>`;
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
    ${note ? html`<p class="lede" data-testid="build-note">${note}</p><a class="btn" href="#/">Back home</a>`
      : b === null ? html`<p class="lede" data-testid="build-offline">Adhyayan makes new courses on your computer, with your own AI subscription. Start it, and this course starts building.</p>
        <details class="how-to"><summary>How do I start it?</summary>
          <p class="small">Open a terminal in the Adhyayan folder and run <code>npm start</code>. Or paste this to make just this course:</p>
          <pre class="cmd">${cmd}</pre>
          <button class="btn sm" onClick=${() => { navigator.clipboard?.writeText(cmd); setCopied(true); }}>${copied ? 'Copied' : 'Copy'}</button>
        </details>`
      : html`<p class="muted">One moment…</p>`}
  </div>`;
}


export function nextLine(n, state = 'none') {
  if (n.finished) return 'You have finished every topic. Reviews keep it fresh.';
  if (n.unwritten) return nextLessonLine(state, !!n.practice);
  if (!n.item) return n.later ? `Done for today. Next time: ${n.later.title}` : 'Done for today.';
  return `Next: ${n.copy.title}${n.copy.min ? ` · ${n.copy.min} min` : ''}`;
}

export const nextButton = (n) => (n.item ? 'Continue' : n.practice ? 'Practice' : n.later ? 'Keep going' : 'Open course');

function ContinueCard({ courseId, title }) {
  useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(n.unwritten ? courseId : null);
  return html`<article class="continue-card" data-testid="continue-card" data-course=${courseId}>
    <div class="cc-head"><h1 class="display">${title}</h1><span class="small muted">${n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`}</span></div>
    <${BuildingLine} change=${change} />
    <${ProgressLine} path=${n.path} />
    <p class="next-line" data-testid="next-line">${nextLine(n, stateOf(lessons, n.upcoming))}</p>
    <div class="cc-actions"><a class="btn primary big" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)} <${Icon} name="arrow" size=${15} /></a>
      <a class="link-quiet" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>See the whole path</a></div>
  </article>`;
}

function CourseRow({ courseId, title }) {
  useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(n.unwritten ? courseId : null);
  return html`<article class="course-row" data-course=${courseId}>
    <div class="cr-main"><h3><a href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>${title}</a></h3>${change?.state === 'applying' || change?.state === 'writing' ? html`<${BuildingLine} change=${change} />` : html`<span class="small muted">${nextLine(n, stateOf(lessons, n.upcoming))}</span>`}</div>
    <a class="btn" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)}</a>
  </article>`;
}

