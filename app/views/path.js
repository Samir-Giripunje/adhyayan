import { html, useState, useEffect, cx, Icon } from '../lib.js';
import { useStore, isAdopted, emit } from '../store.js';
import { matchStudied } from '../core/assemble.js';
import { probeSet } from '../core/placement.js';
import { nextFor, useRecordPlan, go, metKcs } from '../learner.js';
import { nextLine, nextButton } from './home.js';
import { ProgressLine } from './you.js';
import { Modal } from './ui.js';
import { setCtx } from './tutor.js';
import { ChangeBox, BuildingLine, useChange } from './change.js';
import { Sections } from './section.js';
import { useLessons, stateOf, LessonState, useGenerate, GenNote } from './generate.js';

const MARK = { done: '✓', current: '●', todo: '○' };
const TEST = { passed: 'Passed', taken: 'Taken · a retest comes later', todo: 'After the last topic' };

export function NextRedirect({ courseId }) {
  useStore();
  const n = courseId && nextFor(courseId);
  useEffect(() => { if (n) location.replace(n.href); else location.replace('#/'); }, []);
  return html`<div class="page v2-page narrow"><p class="muted">One moment…</p></div>`;
}

export function PathPage({ courseId }) {
  const { content, derived, state } = useStore();
  const c = content.courses.courses[courseId];
  const [picker, setPicker] = useState(null);
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: c ? c.course.title : 'Course', selection: '' }), [courseId]);
  if (!c) return html`<div class="page v2-page narrow"><p>Course not found. <a href="#/">Go home</a></p></div>`;
  if (!isAdopted(courseId)) { location.replace(`#/preview/${courseId}`); return null; }
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(courseId);
  const model = n.model;
  const onNode = !!n.item && ['learn', 'set', 'open-set'].includes(n.item.kind) && [n.item.topic, ...(n.item.topics || []).map((t) => t.id)].includes(n.path.current);
  const studied = model.order.filter((id) => metKcs(model, derived.E, id).length);
  const placed = state.events.some((e) => e.type === 'placement.result' && model.info[e.topic]);
  const canPlace = c.course.goal.level !== 'new' && !placed && !n.path.done && probeSet(model).some((p) => (content.courses.atlas.placement?.[p.topic] || []).length);
  return html`<div class="page v2-page path-page" data-testid="path" data-course=${courseId}>
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <header class="v2-head"><h1 class="display">${c.course.title}</h1><${BuildingLine} change=${change} /><${ProgressLine} path=${n.path} /></header>
    ${!onNode && html`<${NextCard} courseId=${courseId} n=${n} lessons=${lessons} />`}
    <div class="levels">${n.path.levels.map((l) => html`<${Level} key=${l.name} level=${l} courseId=${courseId} n=${n} onNode=${onNode} lessons=${lessons} />`)}</div>
    <${Sections} courseId=${courseId} />
    <nav class="path-links">
      <button class="link-quiet" data-testid="practice-anything" onClick=${() => setPicker('practice')}>Practice anything</button>
      <a class="link-quiet" href="#/you/problems">Problem list</a>
      <button class="link-quiet" onClick=${() => setPicker('log')}>Studied this elsewhere?</button>
      ${canPlace && html`<a class="link-quiet" href=${`#/placement/${courseId}`}>Know some of this already?</a>`}
    </nav>
    <${ChangeBox} courseId=${courseId} />
    ${picker === 'practice' && html`<${Modal} title="Practice anything" onClose=${() => setPicker(null)}>
      ${studied.length ? html`<ul class="pick-topics">${studied.map((id) => html`<li><a href=${`#/practice/topic/${courseId}/${id}`}>${model.info[id].title}</a></li>`)}</ul>` : html`<p>Finish your first lesson, then you can practice any topic you have read.</p>`}</${Modal}>`}
    ${picker === 'log' && html`<${LogStudied} model=${model} onClose=${() => setPicker(null)} />`}
  </div>`;
}

function NextCard({ courseId, n, lessons }) {
  const { note, asking, ask } = useGenerate(courseId);
  const state = n.unwritten ? stateOf(lessons, n.upcoming) : null;
  const offer = n.unwritten && (state === 'none' || state === 'failed');
  return html`<section class="next-card" data-testid="path-next">
    <p class="next-line" data-testid="next-line">${nextLine(n, state)}</p>
    <div class="btn-row">
      ${(!n.unwritten || n.practice) && html`<a class="btn primary" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)} <${Icon} name="arrow" size=${14} /></a>`}
      ${offer && html`<button class=${cx('btn', !n.practice && 'primary')} data-testid="next-generate" disabled=${asking} onClick=${() => ask({ topics: [n.upcoming], ...(state === 'failed' ? { retry: true } : {}) })}>${state === 'failed' ? 'Try again' : 'Generate'}</button>`}
    </div>
    <${GenNote} note=${note} />
  </section>`;
}

function UnitHead({ courseId, unit, lessons }) {
  const { note, asking, ask } = useGenerate(courseId);
  const open = unit.topics.filter((t) => t.unwritten && t.state !== 'done' && ['none', 'failed'].includes(stateOf(lessons, t.id)));
  return html`<div class="unit-head"><h3 class="unit-title">${unit.title}</h3>
    ${open.length > 0 && html`<button class="link-quiet small gen-unit" data-testid="generate-unit" disabled=${asking} onClick=${() => ask({ unit: unit.id, ...(open.some((t) => stateOf(lessons, t.id) === 'failed') ? { retry: true } : {}) })}>Generate this unit</button>`}
    <${GenNote} note=${note} /></div>`;
}

function Level({ level, courseId, n, onNode, lessons }) {
  const open = level.current || (!n.path.current && level === n.path.levels[n.path.levels.length - 1]);
  const all = level.done === level.total;
  const body = html`${level.units.map((u) => html`<div class="unit-block" data-unit=${u.id}>
    <${UnitHead} courseId=${courseId} unit=${u} lessons=${lessons} />
    <ol class="topic-list">${u.topics.map((t) => t.unwritten && t.state !== 'done' ? html`<li class=${cx('topic-node', 'unwritten', t.state === 'current' && 'up-next')} data-topic=${t.id} data-testid="unwritten">
      <span class="tn-mark" aria-hidden="true">${MARK.todo}</span>
      <span class="tn-title" data-content>${t.title}</span>
      <${LessonState} courseId=${courseId} id=${t.id} state=${stateOf(lessons, t.id)} />
    </li>` : html`<li class=${cx('topic-node', t.state)} data-topic=${t.id}>
      <span class="tn-mark" aria-hidden="true">${MARK[t.state]}</span>
      <a class="tn-title" data-content href=${`#/c/${courseId}/t/${t.id}`}>${t.title}</a>
      ${t.state === 'current' && (onNode ? html`<span class="tn-next"><span class="small muted" data-testid="next-line">${n.copy.group === 'lesson' ? (n.copy.resume ? 'Pick up the lesson' : 'Lesson') : 'Practice'}${n.copy.min ? ` · ${n.copy.min} min` : ''}</span><a class="btn primary sm" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>Continue</a></span>` : html`<span class="small muted">You are here</span>`)}
      ${t.state === 'done' && html`<span class="sr-only">done</span>`}
    </li>`)}
      <li class=${cx('test-node', u.test)} data-testid="unit-test-node"><span class="tn-mark" aria-hidden="true">◇</span><span>Unit test</span><span class="small muted">${TEST[u.test]}</span></li></ol>
  </div>`)}`;
  return html`<section class=${cx('level', open && 'open', all && 'all-done')} data-level=${level.name}>
    ${open ? html`<h2 class="level-name"><span class="ln">${level.name}</span><span class="small muted">${level.done} of ${level.total}</span></h2>${body}`
      : html`<details><summary class="level-name"><span class="ln">${all ? '✓ ' : ''}${level.name}</span><span class="small muted">${all ? `all ${level.total} done` : `${level.total} topic${level.total === 1 ? '' : 's'}`}</span></summary>${body}</details>`}
  </section>`;
}

export function LogStudied({ model, onClose }) {
  const [text, setText] = useState('');
  const [matches, setMatches] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [saved, setSaved] = useState(false);
  return html`<${Modal} title="Studied this elsewhere?" onClose=${onClose}>
    <div class="log-studied" data-testid="log-studied">
      <p class="small muted">A video, a book chapter or a class. Tell us what it covered and those topics join your practice. Your path doesn't skip them.</p>
      <textarea class="short-in" rows="3" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="e.g. a video on cosine similarity"></textarea>
      <div class="btn-row"><button class="btn sm" data-testid="log-match" onClick=${() => { const m = matchStudied(text, model); setMatches(m); setChosen(m.slice(0, 3)); }}>Find topics</button></div>
      ${matches && (matches.length ? html`<ul class="match-list">${matches.map((id) => html`<li><label class="pick"><input type="checkbox" checked=${chosen.includes(id)} onChange=${(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} /> ${model.info[id].title}</label></li>`)}</ul>` : html`<p class="small">No topic in this course matched.</p>`)}
      ${matches?.length > 0 && html`<div class="btn-row">${saved ? html`<span class="ok-text">Added ${chosen.length} topic${chosen.length > 1 ? 's' : ''} to your practice.</span>` : html`<button class="btn primary sm" data-testid="log-confirm" disabled=${!chosen.length} onClick=${() => { emit('study.claim', { topics: chosen, text: text.trim() || 'studied elsewhere', source: 'external' }); setSaved(true); }}>Add ${chosen.length}</button>`}</div>`}
    </div>
  </${Modal}>`;
}
