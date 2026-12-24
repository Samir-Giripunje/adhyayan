// The whole course on one page, written once for every look: every unit with its lessons, practice, project and test, and
// beside them the look's own small drawing of the course (the House: the house; Code: the program's outline), where a
// press goes to a unit. What each step holds, and what a test still waits for, says the panel of a step (about.js).
import { html, useState, useEffect, useRef, cx } from '../../lib.js';
import { useStore, todayIndex } from '../../store.js';
import { go } from '../../learner.js';
import { lessonNote, testShort, unitTestState } from '../../core/unittest.js';
import { openProjects } from '../../core/project.js';
import { hoursOf, hoursLabel } from '../../core/steps.js';
import { useCourseStory, unitLinks } from '../../looks/data.js';
import { rowsOf } from '../../looks/rows.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { useLessons, stateOf, LessonState, useGenerate, GenNote } from '../generate.js';
import { MoreLine, ShortTag } from '../more.js';
import { useJustDone } from '../moments.js';
import { MixedLine } from '../practise-again.js';
import { nextLine, nextButton } from './next-words.js';
import { AboutStep } from './about.js';
import { opener } from './parts.js';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-still');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The one next thing, on one line, with the page's lit key. A lesson that is not written yet can be asked for here.
function NextRow({ courseId, n, lessons, voice }) {
  const { note, asking, ask } = useGenerate(courseId);
  const state = n.unwritten ? stateOf(lessons, n.upcoming) : null;
  const offer = n.unwritten && (state === 'none' || state === 'failed');
  const leads = !n.unwritten || n.practice;
  return html`<${Panel} class="pg-nextrow" data-testid="path-next">
    <div class="pg-nextrow-say"><p data-testid="next-line">${nextLine(n, state)}</p><${GenNote} note=${note} /></div>
    ${leads && html`<a class="lk-key lit" data-testid="continue" href=${n.href} onClick=${opener(courseId)(n.href)}>${nextButton(n)} <${Ic} n="right" /></a>`}
    ${offer && html`<button type="button" class=${cx('lk-key', !leads && 'lit')} data-testid="next-generate" disabled=${asking} onClick=${() => ask({ topics: [n.upcoming], ...(state === 'failed' ? { retry: true } : {}) })}>${state === 'failed' ? 'Try again' : 'Generate'}</button>`}
    <i class="lk-perch" data-perch></i>
  </${Panel}>`;
}

// One step of a unit: its sign, its name (it opens it), a word about it, and the key that tells more.
function Step({ courseId, r, unit, fresh, fact, lessons, onAbout }) {
  const key = r.key === 'project' || r.key === 'test' ? `${r.key}:${unit}` : r.key; // core/step.js nodeKey
  const is = r.cur ? 'here' : r.lamp === 1 ? 'done' : r.lamp === 0.5 ? 'half' : 'todo';
  const id = r.key.slice(r.key.indexOf(':') + 1);
  return html`<li class="pg-stepline" data-testid="step" data-step=${r.key} data-kind=${r.kind} data-mark=${r.mark} data-is=${is} data-state=${fact?.state} data-fresh=${fresh ? '' : undefined} data-unwritten=${fact?.unwritten ? '' : undefined}>
    <span class=${cx('lk-bulb', is === 'done' ? 'on' : is === 'half' && 'half')} aria-hidden="true">${r.icon ? html`<${Ic} n=${r.icon} />` : html`<span>${is === 'done' ? html`<${Ic} n="tick" />` : r.mark}</span>`}</span>
    ${fact?.unwritten ? html`<span class="pg-stepname" data-content>${r.title}</span>` : html`<a class="pg-stepname" data-content href=${r.href} aria-current=${r.cur ? 'step' : undefined} onClick=${(e) => { e.preventDefault(); if (r.asks) onAbout(key); else go(courseId, r.href); }}>${r.title}</a>`}
    <span class="pg-stepsays">${fact?.short && html`<${ShortTag} />`}${fact?.unwritten ? html`<${LessonState} courseId=${courseId} id=${id} state=${stateOf(lessons, id)} />` : is === 'done' ? html`<span class="pg-unseen">done</span>` : fact?.says}</span>
    ${r.kind !== 'practice' && html`<button type="button" class="lk-iconkey pg-more-about" data-testid="row-details" data-node-key=${key} data-content aria-haspopup="dialog" aria-label=${`About ${r.title}`} onClick=${() => onAbout(key)}><${Ic} n="about" /></button>`}
  </li>`;
}

export function CourseView({ courseId, tools, building, children, show = null }) {
  const view = useCourseStory(courseId);
  const { derived, content } = useStore();
  const { story, n } = view;
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const lessons = useLessons(courseId);
  const [about, setAbout] = useState(show);
  const [find, setFind] = useState('');
  const [seen, setSeen] = useState(null);
  const unfinished = openProjects(n.model, derived.E);
  const day = todayIndex();
  const fresh = useJustDone(courseId, n.path); // what turned done since he last saw this page
  const path = Object.fromEntries(n.path.levels.flatMap((l) => l.units.map((u) => [u.id, u])));
  const q = find.trim().toLowerCase();

  const factsOf = (u) => {
    const out = {};
    for (const x of path[u.id]?.nodes || []) {
      if (x.type === 'lesson') out[`lesson:${x.id}`] = { state: x.state, short: x.short, unwritten: !!x.unwritten && x.state !== 'done', says: lessonNote(n.model, derived.E, x.id) || (x.min ? `${x.min} min` : '') };
      if (x.type === 'project') out.project = { state: x.state, says: unfinished.includes(u.id) ? 'not done yet' : x.state === 'later' ? 'left for later' : '' };
      if (x.type === 'test') out.test = { state: x.state, says: x.state === 'taken' ? 'part still to come' : testShort(unitTestState(n.model, derived.E, u.id, day), day) };
      if (x.type === 'activity') out[`activity:${x.id}`] = { state: x.state, says: x.state === 'waiting' ? 'not ready yet' : x.state === 'skipped' ? 'skipped' : x.min ? `${x.min} min` : '' };
    }
    for (const l of u.lessons) if (l.unwritten && l.lamp < 1) out[`lesson:${l.id}`] = { ...out[`lesson:${l.id}`], unwritten: true };
    return out;
  };
  const units = story.stages.flatMap((s) => s.units);
  // a lesson still being written is no step: its unit says at its end how many are to come
  const rows = Object.fromEntries(units.map((u) => { const on = new Set((path[u.id]?.nodes || []).filter((x) => x.type === 'lesson').map((x) => `lesson:${x.id}`)); return [u.id, rowsOf(view, u, unitLinks(view, u), voice).filter((r) => r.kind !== 'lesson' || on.has(r.key))]; }));
  const hit = (u) => !q || u.title.toLowerCase().includes(q);
  const shownRows = (u) => (hit(u) ? rows[u.id] : rows[u.id].filter((r) => r.title.toLowerCase().includes(q)));
  const shown = q ? units.filter((u) => shownRows(u).length) : units;

  // which unit is under his eyes: the small drawing marks it
  useEffect(() => {
    const seenNow = new Set();
    const o = new IntersectionObserver((list) => {
      for (const e of list) { if (e.isIntersecting) seenNow.add(e.target.dataset.unit); else seenNow.delete(e.target.dataset.unit); }
      const first = units.find((u) => seenNow.has(u.id));
      if (first) setSeen(first.id);
    }, { rootMargin: '-15% 0px -55% 0px' });
    root.current?.querySelectorAll('.pg-room').forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, [courseId, shown.length]);
  const to = (id) => {
    const el = root.current?.querySelector(`.pg-room[data-unit="${id}"]`);
    if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 96, behavior: still() ? 'auto' : 'smooth' });
    el.querySelector('.pg-room-in')?.focus({ preventScroll: true });
  };
  const goTo = (u) => { if (q) { setFind(''); setTimeout(() => to(u.id), 60); } else to(u.id); };
  const close = (opts = {}) => { const key = about; setAbout(null); if (!opts.keepFocus && key) requestAnimationFrame(() => root.current?.querySelector(`[data-node-key="${key}"]`)?.focus()); };

  const left = units.reduce((a, u) => a + (path[u.id]?.nodes || []).reduce((b, x) => b + (x.type === 'lesson' && x.state !== 'done' && x.min ? x.min : 0), 0), 0);
  const ends = n.path.end.map((a) => (view.course.sections || []).find((x) => x.id === a.id)).filter(Boolean);
  const elsewhere = n.path.waiting > 0 ? n.model.waiting.filter((id) => !path[n.model.info[id]?.unit]) : [];
  const Unit = (u) => {
    const facts = factsOf(u), node = path[u.id], h = node ? hoursOf(node.nodes.filter((x) => x.state !== 'done')) : 0;
    const off = (node?.nodes || []).filter((x) => x.type === 'activity' && x.state === 'off');
    const href = `#/c/${courseId}/u/${u.id}`;
    return html`<li class="pg-room" key=${u.id} data-testid="course-unit" data-unit=${u.id} data-is=${u.done ? 'done' : story.stands?.unit === u.id ? 'here' : u.lit || u.half ? 'begun' : 'todo'}>
      <a class="pg-room-in" href=${href} onClick=${opener(courseId)(href)}>
        <${World} of="room" view=${view} unit=${u} th=${th} />
        <b class="pg-roomname" data-content><span class="pg-roomno">${u.n}</span>${u.title}</b>
        <small class="pg-roomsays">${u.total ? `${u.lit} of ${u.total}` : ''}${h && !u.done ? ` · about ${hoursLabel(h)}` : ''}</small></a>
      <ol class="pg-steplist">${shownRows(u).map((r) => html`<${Step} key=${r.key} courseId=${courseId} r=${r} unit=${u.id} fresh=${fresh.has(r.key === 'test' ? `test:test-${u.id}` : r.key === 'project' ? `project:${path[u.id]?.nodes.find((x) => x.type === 'project')?.id}` : r.key)} fact=${facts[r.key]} lessons=${lessons} onAbout=${setAbout} />`)}</ol>
      ${!q && html`<${Extra} courseId=${courseId} model=${n.model} unit=${u.id} off=${off} />
      <${MixedLine} courseId=${courseId} model=${n.model} unit=${u.id} />
      ${node?.more > 0 && html`<${MoreLine} courseId=${courseId} unit=${u.id} ids=${n.model.waiting.filter((id) => n.model.info[id]?.unit === u.id)} lessons=${lessons} />`}`}
    </li>`;
  };
  return html`<div class="pg-page pg-course" data-long data-testid="path" data-course=${courseId} ref=${root}>
    <${World} of="ground" name="course" th=${th} />
    <header class="pg-top">
      <nav class="pg-trail"><a class="lk-word pg-back" href="#/" onClick=${opener(courseId)('#/')}><${Ic} n="house" />${voice.back}</a></nav>
      <h1 data-content>${story.title}</h1>
      <p class="pg-lead">${voice.courseLead(story, left ? hoursLabel(Math.max(0.5, Math.round(left / 30) / 2)) : '')}</p>
      ${building}
      <div class="pg-tools">
        <label class="pg-find"><${Ic} n="find" /><input type="search" data-testid="find-lesson" placeholder="Find a lesson" aria-label="Find a lesson" value=${find} onInput=${(e) => setFind(e.target.value)} /></label>
        ${tools}
      </div>
    </header>
    <div class="pg-whole-course">
      <aside class="pg-plan" aria-label=${voice.planName}>
        <${World} of="plan" view=${view} th=${th} seen=${seen} onUnit=${goTo} />
        ${story.stands && html`<button type="button" class="lk-key lk-quiet" data-testid="find-current" onClick=${() => goTo(story.byId[story.stands.unit])}><${Ic} n="lamp" />Where I am</button>`}
      </aside>
      <div class="pg-floors">
        <${NextRow} courseId=${courseId} n=${n} lessons=${lessons} voice=${voice} />
        ${story.stages.filter((s) => s.units.some((u) => shown.includes(u))).map((s) => html`<section class="pg-floor" key=${s.id} data-stage=${s.id} data-is=${s.passed ? 'done' : 'todo'}>
          <header class="pg-beam"><span class="pg-beamno" data-extra>${s.n}</span><h2 data-content>${s.title || `Part ${s.n}`}</h2><small>${s.units.reduce((a, u) => a + u.lit, 0)} of ${plural(s.units.reduce((a, u) => a + u.total, 0), 'lesson')}</small></header>
          <ul class="pg-rooms">${s.units.filter((u) => shown.includes(u)).map(Unit)}</ul>
        </section>`)}
        ${q && !shown.length && html`<p class="pg-none" role="status">No lesson of this course has “${find.trim()}” in its name.</p>`}
        ${!q && ends.length > 0 && html`<ul class="pg-endings">${ends.map((s) => html`<li key=${s.id} data-testid="course-section" data-kind=${s.kind} data-section=${s.id}><a href=${`#/c/${courseId}/a/${s.id}`}>${s.title}</a><span>${s.blurb}</span></li>`)}</ul>`}
        ${!q && elsewhere.length > 0 && html`<${MoreLine} courseId=${courseId} ids=${elsewhere} whole lessons=${lessons} />`}
        ${children}
      </div>
    </div>
    <${AboutStep} courseId=${courseId} view=${view} n=${n} step=${about} lessons=${lessons} onClose=${close} />
    <${Guide} root=${root} deps=${[courseId, th, q]} />
  </div>`;
}

// What a unit has beside its way: lessons one may read or leave, and tasks turned off in the settings.
function Extra({ courseId, model, unit, off }) {
  const u = model.units[unit];
  const ids = (u?.topics || []).filter((id) => !model.route.has(id) && model.info[id] && model.info[id].status !== 'stub');
  const list = (items) => items.map(([href, title], i) => html`${i > 0 ? ' · ' : ''}<a data-content href=${href}>${title}</a>`);
  return html`${ids.length > 0 && html`<p class="pg-beside" data-testid="optional-lessons">Also here, if you like: ${list(ids.map((id) => [`#/c/${courseId}/t/${id}`, model.info[id].title]))}</p>`}
    ${off.length > 0 && html`<p class="pg-beside" data-testid="tasks-off">Hands-on tasks are turned off in your settings: ${list(off.map((x) => [`#/c/${courseId}/a/${x.id}`, x.title]))}</p>`}`;
}
