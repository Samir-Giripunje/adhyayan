// Home (#/): what is next in the course he is in, drawn by the look (pages/home.js), and under it his other courses, a box
// to ask for a new one, and what there is to get. Before he has begun anything it is the street with the box on top.
// And the page of a course that cannot be made now because the app that makes it is not running (#/build/<id>).
import { html, useState, useEffect, useRef, cx } from '../lib.js';
import { useStore } from '../store.js';
import { cancelBuild } from '../tutor-client.js';
import { intentFor, architectCommand } from '../core/intake.js';
import { startedCourses } from '../learner.js';
import { useBuild, useCourseRefresh, refreshCourses, makeCourse, startGoal, myBuilds, forget, setBuild, pollBuild, readDraft, LIVE, SHOWN } from '../course-builder.js';
import { useCatalog } from '../catalogue.js';
import { viewOf } from '../looks/index.js';
import { Panel } from '../looks/kit.js';
import { Ic } from '../looks/icons.js';
import { setCtx } from './tutor.js';
import { CatalogSection, UpdatesLine } from './pages/catalogue.js';
import { Plots, Plot, Named, ReadyPlot, ReadyCourses } from './pages/plots.js';
import { Owned } from './pages/owned.js';
import { Nowhere } from './chrome/nowhere.js';
import { Input, Chip } from './kit.js';

const GOAL_IDEAS = ['SQL', 'DSA for interviews', 'Machine learning'];

function GoalBox({ compact, onTyped }) {
  const { content } = useStore();
  const [goal, setGoal] = useState('');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState(null);
  const ref = useRef();
  const typed = !!goal.trim();
  useEffect(() => { onTyped?.(typed); }, [typed]);
  const submit = async (e) => {
    e.preventDefault();
    setNote(null);
    setSending(true);
    const r = await startGoal(goal, content.courses.catalogue || []).finally(() => setSending(false));
    if (r?.ok) setGoal('');
    else if (r?.busy) setNote('Another course is being built. One course is built at a time.');
    else if (r?.error) setNote(r.error);
  };
  return html`<form class=${cx('pg-goal', compact && 'compact')} onSubmit=${submit} data-testid="goal-form">
    <label class="sr-only" for="goal-input">What do you want to learn?</label>
    <div class="pg-goal-row">
      <${Input} id="goal-input" inputRef=${ref} class="goal-input" data-testid="goal-input" autocomplete="off" placeholder="e.g. System design for interviews" value=${goal} onInput=${(e) => setGoal(e.target.value)} />
      <button type="submit" class=${`lk-key ${typed && !compact ? 'lit' : ''}`} data-testid="make-course" disabled=${!typed || sending} aria-busy=${sending}>${compact ? 'Start' : 'Make my course'}</button>
    </div>
    ${note && html`<p class="pg-part-note" data-testid="goal-note" role="status">${note}</p>`}
    ${!compact && html`<div class="pg-ideas" data-testid="examples">
      <p><span>Make a new one</span>${GOAL_IDEAS.map((x) => html`<${Chip} class="idea-chip" onClick=${() => { setGoal(x); ref.current?.focus(); }}>${x}</${Chip}>`)}</p></div>`}
  </form>`;
}

export function HomePage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Home', selection: '' }), []);
  const [typed, setTyped] = useState(false);
  const b = useBuild();
  useCourseRefresh(b);
  const { cat } = useCatalog();
  const ids = startedCourses();
  const building = b?.id && SHOWN.has(b.state) ? b : null;
  const built = myBuilds().filter((id) => content.courses.courses[id] && !ids.includes(id) && id !== building?.id);
  // Courses here that the catalogue below already shows (with Start) are not said twice.
  const inCatalog = new Set(cat?.ok ? cat.courses.map((c) => c.id) : []);
  const ready = (content.courses.ids || []).filter((id) => !ids.includes(id) && !built.includes(id) && id !== building?.id && !inCatalog.has(id));
  const [first, ...rest] = ids;
  const mine = (building || built.length > 0 || rest.length > 0) && html`<section class="pg-part" data-testid="my-courses">
    <header class="pg-part-head"><h2>Your courses</h2></header>
    ${rest.length > 0 && html`<ul class="pg-mine">${rest.map((id) => html`<${Owned} key=${id} id=${id} />`)}</ul>`}
    ${(building || built.length > 0) && html`<${Plots}>${building && html`<${BuildPlot} key=${building.id} b=${building} />`}${built.map((id, i) => html`<${ReadyPlot} key=${id} id=${id} i=${i} testid="my-course-card" />`)}</${Plots}>`}
  </section>`;
  if (!first) {
    // nobody has started a course: the street, with a house for each, and above it the box that asks what to learn
    const Street = viewOf('StreetView');
    return html`<${Street} first lit=${!typed} ids=${content.courses.ids} started=${[]} heading="What do you want to learn?">${{
      top: html`<p class="pg-lead">Type a subject. You get a step-by-step course, from the basics to interview level.</p><${GoalBox} onTyped=${setTyped} />`,
      bottom: html`<div class="pg-more"><${UpdatesLine} />${mine}<${CatalogSection} hideHere /></div>`,
    }}</${Street}>`;
  }
  const Home = viewOf('HomeView');
  return html`<${Home} courseId=${first}><div class="pg-more">
    <${UpdatesLine} />
    ${mine}
    <section class="pg-part pg-ask" data-testid="learn-new"><header class="pg-part-head"><h2>Learn something new</h2></header><${GoalBox} compact /></section>
    <${CatalogSection} hideStarted />
    <${ReadyCourses} ids=${ready} />
  </div></${Home}>`;
}

export function buildLine(b) {
  if (b.state === 'quota') return 'Paused — will continue when your limit resets';
  if (b.state === 'failed' || b.state === 'interrupted') return 'Couldn’t finish building this course.';
  if (b.state === 'cancelling') return 'Stopping…';
  return 'Being built';
}

// A course that is being made for him.
function BuildPlot({ b }) {
  const [asked, setAsked] = useState(false);
  const failed = b.state === 'failed' || b.state === 'interrupted';
  const act = (f) => async () => { setAsked(true); try { await f(); } finally { setAsked(false); } };
  const cancel = act(async () => { setBuild(await cancelBuild()); forget(b.id); pollBuild(); });
  return html`<${Plot} id=${b.id} title=${b.goal} kind="making" data-testid="build-card" data-state=${b.state} aria-busy=${LIVE.has(b.state) ? 'true' : 'false'}>
    <${Named} id=${b.id} title=${b.goal} />
    <p class="pg-making" data-testid="build-line" role="status">${b.state === 'running' && html`<i class="build-dot" aria-hidden="true"></i>`}${buildLine(b)}</p>
    <div class="pg-go">${failed && html`<button type="button" class="lk-key" data-testid="build-retry" disabled=${asked} onClick=${act(() => makeCourse(b.goal))}>Try again</button>`}
      ${b.state !== 'cancelling' && html`<button type="button" class="lk-word" data-testid="build-cancel" disabled=${asked} onClick=${cancel}>Cancel</button>`}</div>
  </${Plot}>`;
}

export function BuildPage({ id }) {
  const b = useBuild();
  const draft = readDraft();
  const goal = draft?.goal || id.replace(/-/g, ' ');
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState(null);
  const toPreview = () => refreshCourses().then(() => location.replace(`#/preview/${id}`));
  useEffect(() => {
    if (!b) return;
    if (b.id === id && SHOWN.has(b.state)) location.replace('#/');
    else if (b.id === id && b.state === 'ready') toPreview();
    else if (draft?.fresh && draft.goal) makeCourse(draft.goal).then((r) => { if (r.ok) location.replace('#/'); else if (r.exists) toPreview(); else setNote(r.busy ? 'Another course is being built. One course is built at a time.' : r.error); });
  }, [b?.id, b?.state]);
  const cmd = architectCommand(intentFor(goal, draft?.chips || {}), { id });
  const copy = () => { navigator.clipboard?.writeText(cmd); setCopied(true); };
  return html`<div data-testid="build"><${Nowhere} title=${goal} at=${null}>${note ? html`<span data-testid="build-note">${note}</span>`
    : b === null ? html`<span data-testid="build-offline">Adhyayan makes new courses on your computer, with your own AI subscription. Start it, and this course starts building.</span>
      <details class="pg-how"><summary>How do I start it?</summary><p>Open a terminal in the Adhyayan folder and run <code>npm start</code>. Or paste this to make just this course:</p><pre>${cmd}</pre><button type="button" class="lk-key" onClick=${copy}>${copied ? 'Copied' : 'Copy'}</button></details>`
    : html`<span role="status">Asking the course builder…</span>`}</${Nowhere}></div>`;
}
