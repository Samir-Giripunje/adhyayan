import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { useStore, getState } from '../store.js';
import { buildStatus, startBuild, cancelBuild } from '../tutor-client.js';
import { providerOf, PROVIDERS } from '../core/tutor.js';
import { matchCatalogue, intentFor, parseChips, courseIdFor, architectCommand } from '../core/intake.js';
import { startedCourses, nextFor, useRecordPlan, go } from '../learner.js';
import { ProgressLine } from './you.js';
import { setCtx } from './tutor.js';
import { ExploreRow, shortTitle, unstarted } from './explore.js';

export const DRAFT = 'adhy.intake.v1';
export const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || null; } catch { return null; } };
const writeDraft = (d) => { try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* private mode */ } };

export function startGoal(goal, catalogue) {
  const text = goal.trim();
  if (!text) return;
  const match = matchCatalogue(text, catalogue);
  writeDraft({ goal: text, chips: parseChips(text).chips, match: match?.id || null, fresh: !match });
  location.hash = match ? `#/preview/${match.id}` : `#/build/${courseIdFor(text)}`;
}

const GOAL_IDEAS = ['SQL', 'DSA for interviews', 'Machine learning'];

function GoalBox({ compact, courses = [] }) {
  const { content } = useStore();
  const [goal, setGoal] = useState('');
  const ref = useRef();
  const catalogue = content.courses.catalogue || [];
  const fill = (x) => { setGoal(x); ref.current?.focus(); };
  const submit = (e) => { e.preventDefault(); startGoal(goal, catalogue); };
  return html`<form class=${cx('goal-box-v2', compact && 'compact')} onSubmit=${submit} data-testid="goal-form">
    <label class="sr-only" for="goal-input">What do you want to learn?</label>
    <div class="goal-row">
      <input id="goal-input" ref=${ref} class="goal-input" data-testid="goal-input" autocomplete="off" placeholder="e.g. System design for interviews" value=${goal} onInput=${(e) => setGoal(e.target.value)} />
      <button class=${cx('btn', compact ? '' : 'primary', 'big')} type="submit" data-testid="make-course" disabled=${!goal.trim()}>${compact ? 'Start' : 'Make my course'}</button>
    </div>
    ${!compact && html`<div class="examples" data-testid="examples"><span class="small muted">Try:</span>
      ${courses.map((id) => html`<a class="chip course-chip" data-course=${id} href=${`#/preview/${id}`}><${Icon} name="book" size=${12} />${shortTitle(content.courses.courses[id].course.title)}</a>`)}
      ${GOAL_IDEAS.map((x) => html`<button type="button" class="chip idea-chip" onClick=${() => fill(x)}>${x}</button>`)}</div>`}
  </form>`;
}

export function HomePage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, course: null, layer: null, beat: null, beatTitle: '', section: 'Home', selection: '' }), []);
  const ids = startedCourses();
  const explore = unstarted(content, ids);
  if (!ids.length) {
    return html`<div class="page v2-page home first" data-testid="home-first">
      <section class="hero">
        <h1 class="display">What do you want to learn?</h1>
        <p class="lede">Type a subject. You get a step-by-step course, from the basics to interview level.</p>
        <${GoalBox} courses=${explore} />
      </section>
      <${ExploreRow} ids=${explore} />
    </div>`;
  }
  const [first, ...rest] = ids;
  return html`<div class="page v2-page home" data-testid="home">
    <p class="kicker">Welcome back</p>
    <${ContinueCard} courseId=${first} title=${content.courses.courses[first].course.title} />
    ${rest.length > 0 && html`<section class="other-courses"><h2 class="h-sm">Your other courses</h2>
      ${rest.map((id) => html`<${CourseRow} key=${id} courseId=${id} title=${content.courses.courses[id].course.title} />`)}</section>`}
    <section class="learn-new"><h2 class="h-sm">Learn something new</h2><${GoalBox} compact /></section>
    <${ExploreRow} ids=${explore} />
  </div>`;
}

export function nextLine(n) {
  if (n.finished) return 'You have finished every topic. Reviews keep it fresh.';
  if (!n.item) return n.later ? `Done for today. Next time: ${n.later.title}` : 'Done for today.';
  return `Next: ${n.copy.title}${n.copy.min ? ` · ${n.copy.min} min` : ''}`;
}

export const nextButton = (n) => (n.item ? 'Continue' : n.later ? 'Keep going' : 'Open course');

function ContinueCard({ courseId, title }) {
  useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  return html`<article class="continue-card" data-testid="continue-card" data-course=${courseId}>
    <div class="cc-head"><h1 class="display">${title}</h1><span class="small muted">${n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`}</span></div>
    <${ProgressLine} path=${n.path} />
    <p class="next-line" data-testid="next-line">${nextLine(n)}</p>
    <div class="cc-actions"><a class="btn primary big" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)} <${Icon} name="arrow" size=${15} /></a>
      <a class="link-quiet" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>See the whole path</a></div>
  </article>`;
}

function CourseRow({ courseId, title }) {
  useStore();
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  return html`<article class="course-row" data-course=${courseId}>
    <div class="cr-main"><h3><a href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>${title}</a></h3><span class="small muted">${nextLine(n)}</span></div>
    <a class="btn" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)}</a>
  </article>`;
}

const STEP_COPY = {
  sources: ['Find good sources on the subject', 'Sources found'],
  outline: ['Plan the path, from the basics up', 'Outline ready'],
  lesson: ['Write the first lesson', 'First lesson ready'],
};
const LIVE = new Set(['running', 'cancelling']);
const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function buildHeadline(b) {
  if (!b || b.state === 'idle') return 'Ready to build';
  if (b.state === 'ready' || b.steps?.lesson === 'done') return 'First lesson ready';
  if (b.state === 'cancelling') return 'Stopping…';
  if (b.state === 'cancelled') return 'Stopped';
  if (b.state === 'quota') return 'Paused: usage limit reached';
  if (b.state === 'failed' || b.state === 'interrupted') return 'This build stopped';
  if (b.steps?.outline === 'done') return 'Outline ready…';
  return 'Building your course…';
}

function providerLine(b) {
  const used = b.provider?.used;
  if (!used) return null;
  const name = PROVIDERS[used]?.label || used;
  return b.provider.note ? `Using ${name}: ${PROVIDERS[b.provider.picked]?.label || b.provider.picked} can't plan courses yet.` : `Using ${name}, your AI tutor setting.`;
}

function BuildProgress({ b, onCancel, onRetry }) {
  const steps = ['sources', 'outline', 'lesson'];
  const failed = ['failed', 'interrupted', 'cancelled', 'quota'].includes(b.state);
  return html`<div class="build-live" data-testid="build-live" data-state=${b.state}>
    <p class="lede" data-testid="build-headline">${buildHeadline(b)}</p>
    <ol class="build-steps live">${steps.map((k) => {
      const st = b.steps?.[k] || 'waiting';
      return html`<li class=${cx('bstep', st)} data-step=${k} data-state=${st}><span class="bmark" aria-hidden="true">${st === 'done' ? '✓' : st === 'running' && LIVE.has(b.state) ? html`<span class="pulse"></span>` : '·'}</span> ${st === 'done' ? STEP_COPY[k][1] : STEP_COPY[k][0]}</li>`;
    })}</ol>
    ${providerLine(b) && html`<p class="small muted" data-testid="build-provider">${providerLine(b)}</p>`}
    ${b.state === 'quota' && html`<p class="heads-up small" data-testid="build-quota">Your ${PROVIDERS[b.provider?.used || 'claude']?.label || 'AI'} usage limit is reached${b.resetsAt ? `; it resets at ${timeOf(b.resetsAt)}` : ''}. What's done so far is kept. Try again after that.</p>`}
    ${(b.state === 'failed' || b.state === 'interrupted') && html`<p class="heads-up small" data-testid="build-failed">${b.message || 'Something went wrong.'}</p>`}
    ${LIVE.has(b.state) && html`<p class="small muted">This takes a while. You can leave this page; building goes on, and this page picks up where it is.</p>`}
    <div class="cta-row">
      ${b.state === 'running' && html`<button class="btn ghost" data-testid="build-cancel" onClick=${onCancel}>Stop building</button>`}
      ${failed && html`<button class="btn primary" data-testid="build-retry" onClick=${onRetry}>Try again</button>`}
    </div>
  </div>`;
}

export function BuildPage({ id }) {
  const draft = readDraft();
  const goal = draft?.goal || id.replace(/-/g, ' ');
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [b, setB] = useState(undefined);
  const [error, setError] = useState(null);
  const mine = b && b.id === id ? b : null;
  const open = () => { location.hash = `#/preview/${id}`; location.reload(); };
  const begin = async () => {
    setError(null);
    let out = null;
    try { out = await startBuild({ goal, id, provider: providerOf(getState().settings) }); setB(out); }
    catch (e) { if (e.code === 'exists') setReady(true); else { setError(e.message); if (e.build) { out = e.build; setB(out); } } }
    const d = readDraft();
    if (d?.fresh) writeDraft({ ...d, fresh: false });
    return out;
  };
  useEffect(() => {
    let stop = false;
    let timer;
    const tick = async () => {
      let s = await buildStatus();
      if (stop) return;
      setB(s);
      if (s && s.id === id && (s.state === 'ready' || s.steps?.lesson === 'done')) { setTimeout(open, 900); return; }
      if (s && !LIVE.has(s.state) && s.stocking !== 'running' && readDraft()?.fresh && readDraft()?.goal) s = (await begin()) || s;
      if (!s) { try { const r = await fetch('courses/index.json', { cache: 'no-cache' }); if (r.ok && (await r.json()).courses?.includes(id)) { setReady(true); return; } } catch { /* offline */ } }
      if (!stop) timer = setTimeout(tick, s && (LIVE.has(s.state) || s.stocking === 'running') ? 1500 : 15000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [id]);
  const cmd = architectCommand(intentFor(goal, draft?.chips || {}), { id });
  const other = b && b.id && b.id !== id && LIVE.has(b.state);
  return html`<div class="page v2-page narrow build-page" data-testid="build">
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <h1 class="display">Let’s build “${goal}”</h1>
    ${ready
      ? html`<p class="lede">Your course is ready.</p><button class="btn primary big" data-testid="build-open" onClick=${open}>See your course</button>`
      : mine
        ? html`<${BuildProgress} b=${mine} onCancel=${async () => setB(await cancelBuild())} onRetry=${begin} />`
        : other
          ? html`<p class="lede" data-testid="build-other">Another course is being built: “${b.goal}”. One course is built at a time.</p><a class="btn" href=${`#/build/${b.id}`}>See its progress</a>`
          : b
            ? html`<p class="lede">Adhyayan writes this course for you on your computer, with your own AI subscription. It takes a while: the outline first, then the first lesson.</p>
              ${error && html`<p class="heads-up small">${error}</p>`}
              <button class="btn primary big" data-testid="build-start" onClick=${begin}>Build this course</button>`
            : html`<p class="lede">There is no course for this yet, so Adhyayan writes one for you. It runs on your computer with your own Claude subscription and takes about 20 to 60 minutes.</p>
        <ol class="build-steps">
          <li>Find good sources on the subject</li>
          <li>Plan the path, from the basics to advanced</li>
          <li>Check the plan for gaps and mistakes</li>
          <li>Your course appears here, ready to start</li>
        </ol>
        <p class="waiting small muted" data-testid="build-waiting"><span class="pulse" aria-hidden="true"></span> ${b === undefined ? 'Checking…' : 'Waiting for it to start. This page checks every few seconds.'}</p>
        <details class="how-to"><summary>How do I start it?</summary>
          <p class="small">Open a terminal in the Adhyayan folder and paste this:</p>
          <pre class="cmd">${cmd}</pre>
          <button class="btn sm" onClick=${() => { navigator.clipboard?.writeText(cmd); setCopied(true); }}>${copied ? 'Copied' : 'Copy'}</button>
        </details>`}
  </div>`;
}
