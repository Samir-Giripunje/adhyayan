import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { useStore, isAdopted, emit } from '../store.js';
import { matchStudied } from '../core/assemble.js';
import { probeSet } from '../core/placement.js';
import { nextTarget, lessonNumber } from '../core/next.js';
import { nextLessonLine } from '../core/genstate.js';
import { nextFor, useRecordPlan, go, metKcs } from '../learner.js';
import { nextLine, nextButton } from './home.js';
import { ProgressLine } from './you.js';
import { Modal } from './ui.js';
import { setCtx } from './tutor.js';
import { ChangeBox, BuildingLine, useChange } from './change.js';
import { Sections } from './section.js';
import { useLessons, stateOf, LessonState, useGenerate, GenNote } from './generate.js';
import { PreviewPage } from './preview.js';
import { exportCourse } from '../library-client.js';
import { formatOfFor } from './stepbar.js';
import { tagOf, shapeOf, rowFacts, hoursOf, hoursLabel, unitsOf } from '../core/steps.js';
import { XP } from '../core/evidence.js';
import { defaultView } from '../core/mapview.js';
import { CourseMap, TopicDrawer, ViewSwitch } from './coursemap.js';
import { uiPref, setUiPref, useJustDone } from './moments.js';
import { Button, Menu, Card, Tag, StateNode, Field, Textarea, Loading, SkeletonText, useEnter, enterStyle } from './kit.js';

const focusChange = () => {
  document.querySelector('[data-testid="change-box"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const input = document.getElementById('change-input');
  if (input && !input.disabled) input.focus({ preventScroll: true });
};

const TEST = { passed: 'Passed', taken: 'Taken · a retest comes later', todo: 'After the last topic' };
const ACT = { done: 'Done', waiting: 'Not ready yet', skipped: 'Skipped · open it any time' };

let cameFrom = '';
window.addEventListener('hashchange', (e) => { const i = (e.oldURL || '').indexOf('#'); cameFrom = i < 0 ? '' : e.oldURL.slice(i); });

// "What's next" for a course. It opens the next step; nextTarget never points it at itself or back at the screen
// that sent the learner here, so it cannot loop. When the next lesson isn't written yet there is nothing to open:
// it shows the course with a prompt to generate that lesson.
export function NextRedirect({ courseId }) {
  const { content } = useStore();
  const n = content.courses.courses[courseId] ? nextFor(courseId) : null;
  const t = nextTarget(n, courseId, cameFrom);
  const [waiting] = useState(t.prompt || null);
  useEffect(() => { if (!waiting) location.replace(t.to); }, []);
  if (!waiting) return html`<div class="page v2-page narrow"><${Loading} label="Opening your next step" testid="page-loading"><${SkeletonText} lines=${3} /></${Loading}></div>`;
  return html`<${PathPage} courseId=${courseId} /><${NextPrompt} courseId=${courseId} topic=${waiting} practice=${n.practice} />`;
}

const SOON = 'It opens here as soon as it is ready.';
const PROMPT_HINT = { none: `Generate it now. ${SOON}`, failed: 'You can try again, or go back to the course.' };

function NextPrompt({ courseId, topic, practice }) {
  const { derived } = useStore();
  const lessons = useLessons(courseId);
  const { note, asking, ask } = useGenerate(courseId);
  const model = derived.models[courseId];
  const written = !!model.info[topic]?.stocked;
  const raw = stateOf(lessons, topic);
  const state = written || raw === 'ready' ? 'writing' : raw;
  const course = `#/c/${courseId}`;
  useEffect(() => { if (written) location.replace(`${course}/t/${topic}`); }, [written]);
  return html`<${Modal} title="Next lesson" onClose=${() => location.replace(course)}>
    <div class="next-prompt" data-testid="next-prompt" data-topic=${topic} data-state=${state}>
      <p class="np-topic" data-content>Lesson ${lessonNumber(model, topic)} · ${model.info[topic]?.title || ''}</p>
      <p class="np-line" data-testid="prompt-line" role="status">${state === 'writing' && html`<span class="build-dot" aria-hidden="true"></span>`}${nextLessonLine(state, false)}</p>
      <p class="small muted">${PROMPT_HINT[state] || SOON}</p>
      <div class="btn-row">
        ${(state === 'none' || state === 'failed') && html`<${Button} variant="primary" data-testid="prompt-generate" disabled=${asking} onClick=${() => ask({ topics: [topic], ...(state === 'failed' ? { retry: true } : {}) })}>${state === 'failed' ? 'Try again' : 'Generate'}</${Button}>`}
        <${Button} data-testid="prompt-back" href=${course} onClick=${(e) => { e.preventDefault(); location.replace(course); }}>Back to the course</${Button}>
        ${practice && html`<${Button} variant="quiet" data-testid="prompt-practice" href=${practice}>Practice what you have learned</${Button}>`}
      </div>
      <${GenNote} note=${note} />
    </div>
  </${Modal}>`;
}

// The course page. A wrapper so a course that has not been started shows its preview right here, in the same frame,
// instead of rendering nothing while it redirects (the old blank page).
export function PathPage({ courseId }) {
  const { content } = useStore();
  const c = content.courses.courses[courseId];
  if (!c) return html`<div class="page v2-page narrow"><p>Course not found. <a href="#/">Go home</a></p></div>`;
  if (!isAdopted(courseId)) return html`<${PreviewPage} id=${courseId} />`;
  return html`<${CoursePath} courseId=${courseId} />`;
}

// Course views, behind the Map / Outline switch: the map (a roadmap-style spine of units and topic nodes) is the
// default on desktop, the outline on a phone, and the learner's pick is remembered. Both open the same topic drawer.
const VIEWS = { map: (p) => html`<${CourseMap} ...${p} />`, outline: (p) => html`<${CourseOutline} ...${p} />` };

function CoursePath({ courseId }) {
  const { content, derived, state } = useStore();
  const c = content.courses.courses[courseId];
  const [picker, setPicker] = useState(null);
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: c.course.title, selection: '' }), [courseId]);
  const n = nextFor(courseId);
  useRecordPlan(courseId, n);
  const change = useChange(courseId);
  const lessons = useLessons(courseId);
  const model = n.model;
  const onNode = !!n.item && ['learn', 'set', 'open-set'].includes(n.item.kind) && [n.item.topic, ...(n.item.topics || []).map((t) => t.id)].includes(n.path.current);
  const studied = model.order.filter((id) => metKcs(model, derived.E, id).length);
  const placed = state.events.some((e) => e.type === 'placement.result' && model.info[e.topic]);
  const canPlace = c.course.goal.level !== 'new' && !placed && !n.path.done && probeSet(model).some((p) => (content.courses.atlas.placement?.[p.topic] || []).length);
  const left = hoursOf(n.path.levels.flatMap((l) => l.units.flatMap((u) => u.nodes.filter((x) => x.type === 'lesson' && x.state !== 'done'))));
  const [view, setView] = useState(() => defaultView(typeof window === 'undefined' ? null : window.innerWidth, uiPref('pathView')));
  const [drawer, setDrawer] = useState(null);
  const [handoff, setHandoff] = useState(false);
  const pick = (v) => { setView(v); setUiPref('pathView', v); };
  const openDrawer = (key) => { setHandoff(false); setDrawer(key); };
  // Closing hands focus back to the node or row that opened it (unless the drawer handed off to the tutor, which
  // also skips the exit animation so the two never overlap).
  const closeDrawer = (opts = {}) => {
    const key = drawer;
    setHandoff(!!opts.keepFocus);
    setDrawer(null);
    if (!opts.keepFocus && key) requestAnimationFrame(() => document.querySelector(`.path-page [data-node-key="${key}"]`)?.focus());
  };
  const View = VIEWS[view] || VIEWS.outline;
  return html`<div class=${cx('page v2-page path-page', view === 'map' && 'is-map', drawer && 'has-drawer')} data-testid="path" data-course=${courseId} data-view=${view}>
    <a class="back" href="#/"><${Icon} name="back" size=${14} /> Home</a>
    <header class="v2-head path-head">
      <div class="ph-top"><h1 class="display" data-vt=${`course:${courseId}`}>${c.course.title}</h1>
        <${CourseTools} courseId=${courseId} canPlace=${canPlace} onPick=${setPicker} /></div>
      <${BuildingLine} change=${change} />
      <div class="ph-facts"><${ProgressLine} path=${n.path} />${left ? html`<span class="small muted">about ${hoursLabel(left)} to go</span>` : ''}<${ViewSwitch} view=${view} onChange=${pick} /></div>
    </header>
    ${!onNode && html`<${NextCard} courseId=${courseId} n=${n} lessons=${lessons} />`}
    <${View} courseId=${courseId} n=${n} onNode=${onNode} lessons=${lessons} onOpen=${openDrawer} selected=${drawer} />
    <${TopicDrawer} courseId=${courseId} n=${n} nodeKey=${drawer} lessons=${lessons} onClose=${closeDrawer} instant=${handoff} />
    <${Sections} courseId=${courseId} list=${n.path.end.map((a) => (c.sections || []).find((x) => x.id === a.id)).filter(Boolean)} />
    <${ChangeBox} courseId=${courseId} />
    ${picker === 'practice' && html`<${Modal} title="Practice anything" onClose=${() => setPicker(null)}>
      ${studied.length ? html`<ul class="pick-topics">${studied.map((id) => html`<li><a href=${`#/practice/topic/${courseId}/${id}`}>${model.info[id].title}</a></li>`)}</ul>` : html`<p>Finish your first lesson, then you can practice any topic you have read.</p>`}</${Modal}>`}
    ${picker === 'log' && html`<${LogStudied} model=${model} onClose=${() => setPicker(null)} />`}
    ${picker === 'export' && html`<${ExportCourse} courseId=${courseId} title=${c.course.title} onClose=${() => setPicker(null)} />`}
  </div>`;
}

// "⋯ Course tools": the course-wide extras, out of the way of the path. The change box stays on the page (at the end);
// "Change this course" here takes you to it.
function CourseTools({ courseId, canPlace, onPick }) {
  const items = [
    { label: 'Practice anything', hint: 'Any topic you have read', icon: 'target', testid: 'practice-anything', onSelect: () => onPick('practice') },
    { label: 'Problem list', hint: 'Problems you saved or keep missing', icon: 'list', href: '#/you/problems' },
    { label: 'Studied this elsewhere?', hint: 'A video, a book, a class', icon: 'book', onSelect: () => onPick('log') },
    canPlace && { label: 'Know some of this already?', hint: 'A short check moves you ahead', icon: 'check', href: `#/placement/${courseId}` },
    { label: 'Change this course', hint: 'Skip parts, add a deadline, add your papers', icon: 'pen', testid: 'tools-change', onSelect: focusChange },
    { label: 'Export this course', hint: 'Save it as a course file to share', icon: 'download', testid: 'tools-export', onSelect: () => onPick('export') },
  ];
  return html`<${Menu} class="tools-menu" popClass="tools-pop" label="Course tools" testid="course-tools" items=${items}
    button=${{ class: 'btn sm tools-btn', children: html`<${Icon} name="more" size=${16} /> Course tools` }} />`;
}

// "Export this course": the course as a .adhy file, made and checked by the app on this computer, then downloaded.
function ExportCourse({ courseId, title, onClose }) {
  const [st, setSt] = useState({ busy: true });
  useEffect(() => {
    exportCourse(courseId).then((r) => setSt({ done: r }), (e) => setSt({ error: e }));
  }, [courseId]);
  return html`<${Modal} title="Export this course" onClose=${onClose}>
    <div data-testid="export-course-modal">
    ${st.busy && html`<${Loading} label="Making the course file"><p>Checking ${title} and packing it into one file…</p></${Loading}>`}
    ${st.done && html`<p data-testid="export-done">Saved <b>${st.done.name}</b>. Send it to a friend, or put it online for your Library (see Library → Get more courses).</p>
      <p class="small muted">It holds the lessons and questions only: no progress, notes or doubts, no files you uploaded, and no questions taken from your own files. Share only what you have the right to share.</p>`}
    ${st.error && html`<p class="lib-note bad" data-testid="export-error">${st.error.code === 'offline' ? 'Exporting needs the Adhyayan app on this computer.' : `This course could not be exported: ${st.error.message}`}</p>
      ${st.error.details?.length > 0 && html`<ul class="plain-list small">${st.error.details.slice(0, 6).map((d) => html`<li><code>${d}</code></li>`)}</ul>`}`}
    <div class="btn-row"><${Button} variant=${st.busy ? 'ghost' : 'secondary'} onClick=${onClose}>${st.busy ? 'Cancel' : 'Close'}</${Button}><${Button} variant="ghost" href="#/library">Open the Library</${Button}></div>
    </div></${Modal}>`;
}

function NextCard({ courseId, n, lessons }) {
  const { note, asking, ask } = useGenerate(courseId);
  const state = n.unwritten ? stateOf(lessons, n.upcoming) : null;
  const offer = n.unwritten && (state === 'none' || state === 'failed');
  return html`<${Card} as="section" class="next-card" data-testid="path-next">
    <div class="nc-text"><span class="kicker">Up next</span><p class="next-line" data-testid="next-line">${nextLine(n, state)}</p></div>
    <div class="btn-row">
      ${(!n.unwritten || n.practice) && html`<${Button} variant="primary" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>${nextButton(n)} <${Icon} name="arrow" size=${14} /></${Button}>`}
      ${offer && html`<${Button} variant=${n.practice ? 'secondary' : 'primary'} data-testid="next-generate" disabled=${asking} loading=${asking} onClick=${() => ask({ topics: [n.upcoming], ...(state === 'failed' ? { retry: true } : {}) })}>${state === 'failed' ? 'Try again' : 'Generate'}</${Button}>`}
    </div>
    <${GenNote} note=${note} />
  </${Card}>`;
}

function UnitHead({ courseId, unit, lessons, n }) {
  const { note, asking, ask } = useGenerate(courseId);
  const open = unit.topics.filter((t) => t.unwritten && t.state !== 'done' && ['none', 'failed'].includes(stateOf(lessons, t.id)));
  const done = unit.topics.filter((t) => t.state === 'done').length;
  const h = hoursOf(unit.nodes);
  return html`<div class="unit-head"><span class="unit-n">Unit ${n}</span><h3 class="unit-title">${unit.title}</h3>
    <span class="unit-facts small muted">${done} of ${unit.topics.length} done${h ? ` · about ${hoursLabel(h)}` : ''}</span>
    ${open.length > 0 && html`<${Button} variant="quiet" class="small gen-unit" data-testid="generate-unit" disabled=${asking} onClick=${() => ask({ unit: unit.id, ...(open.some((t) => stateOf(lessons, t.id) === 'failed') ? { retry: true } : {}) })}>Generate this unit</${Button}>`}
    <${GenNote} note=${note} /></div>`;
}

const Meta = ({ tag, tone, min, xp }) => html`<span class="row-meta"><${Tag} tone=${tone}>${tag}</${Tag}>${min ? html`<span class="rm-min">${min} min</span>` : ''}${xp ? html`<span class="xp-chip rm-xp">+${xp} XP</span>` : ''}</span>`;

// The typed outline: every unit, every step with its state shape, type tag, minutes and (where verified work earns it)
// XP. The current level is open; other levels show their units folded, with counts.
function CourseOutline({ courseId, n, onNode, lessons, onOpen = () => {} }) {
  const { content } = useStore();
  const formatOf = formatOfFor(content, courseId);
  const unitNo = Object.fromEntries(unitsOf(n.path).map((u, i) => [u.id, i + 1]));
  const fresh = useJustDone(courseId, n.path);
  const enter = useEnter();
  return html`<div class=${cx('levels outline', enter && 'enter-on')} data-testid="course-outline">${n.path.levels.map((l) => html`<${Level} key=${l.name} level=${l} courseId=${courseId} n=${n} onNode=${onNode} lessons=${lessons} formatOf=${formatOf} unitNo=${unitNo} onOpen=${onOpen} fresh=${fresh} />`)}</div>`;
}

// A row opens the topic drawer: a click anywhere but its links and buttons, or its "About" button (the keyboard path).
const rowClick = (onOpen, key) => (e) => { if (!e.target.closest('a, button, details, summary, input, textarea')) onOpen(key); };
// Its name is "About" plus the row's title (aria-labelledby), so the title stays the course's own words.
const More = ({ onOpen, k }) => html`<button type="button" class="row-more" id=${`rm-${k}`} data-node-key=${k} data-testid="row-details" aria-haspopup="dialog" aria-labelledby=${`rm-${k} rt-${k}`} title="About this step" onClick=${() => onOpen(k)}><span class="sr-only">About</span><${Icon} name="chev" size=${18} /></button>`;

function Level({ level, courseId, n, onNode, lessons, formatOf, unitNo, onOpen, fresh }) {
  const model = n.model;
  const open = level.current || (!n.path.current && level === n.path.levels[n.path.levels.length - 1]);
  const all = level.done === level.total;
  const xpOf = (id) => (model.info[id]?.n != null ? XP.firstPass(model.info[id]) : null);
  // the rows of an open level rise in once, in reading order (kit Enter: 30 ms apart, at most 8)
  const order = {};
  if (open) { let k = 0; for (const u of level.units) for (const x of u.nodes) order[`${x.type}:${x.id}`] = k++; }
  const rowOf = (type, id) => ({ class: 'enter-item', style: enterStyle(order[`${type}:${id}`] ?? 0) });
  const mark = (key, shape) => html`<${StateNode} state=${shape} label=${false} fresh=${fresh.has(key)} class="tn-mark" />`;
  const lesson = (t) => (t.unwritten && t.state !== 'done' ? html`<li class=${cx('topic-node', 'row', 'unwritten', t.state === 'current' && 'up-next', rowOf('lesson', t.id).class)} style=${rowOf('lesson', t.id).style} data-topic=${t.id} data-testid="unwritten" onClick=${rowClick(onOpen, `lesson:${t.id}`)}>
      ${mark(`lesson:${t.id}`, 'new')}
      <div class="row-main"><span class="tn-title" id=${`rt-lesson:${t.id}`} data-content>${t.title}</span><${Meta} tag="Lesson" /></div>
      <${LessonState} courseId=${courseId} id=${t.id} state=${stateOf(lessons, t.id)} />
      <${More} onOpen=${onOpen} k=${`lesson:${t.id}`} title=${t.title} />
    </li>` : html`<li class=${cx('topic-node', 'row', t.state, rowOf('lesson', t.id).class)} style=${rowOf('lesson', t.id).style} data-topic=${t.id} aria-current=${t.state === 'current' ? 'step' : undefined} onClick=${rowClick(onOpen, `lesson:${t.id}`)} data-vt-scope>
      ${mark(`lesson:${t.id}`, t.state === 'todo' ? 'new' : t.state)}
      <div class="row-main"><a class="tn-title" id=${`rt-lesson:${t.id}`} data-content data-vt=${`lesson:${t.id}`} href=${`#/c/${courseId}/t/${t.id}`}>${t.title}</a><${Meta} tag="Lesson" tone=${t.state === 'current' ? 'next' : null} min=${t.min} xp=${xpOf(t.id)} /></div>
      ${t.state === 'current' && (onNode ? html`<span class="tn-next"><span class="small muted" data-testid="next-line">${n.copy.group === 'lesson' ? (n.copy.resume ? 'Pick up the lesson' : 'Lesson') : 'Practice'}${n.copy.min ? ` · ${n.copy.min} min` : ''}</span><${Button} variant="primary" size="sm" data-testid="continue" href=${n.href} onClick=${(e) => { e.preventDefault(); go(courseId, n.href); }}>Continue</${Button}></span>` : html`<span class="small here-label">You are here</span>`)}
      ${t.state === 'done' && html`<span class="sr-only">done</span>`}
      <${More} onOpen=${onOpen} k=${`lesson:${t.id}`} title=${t.title} />
    </li>`);
  const NODE = {
    lesson,
    test: (x) => html`<li class=${cx('test-node', 'row', x.state, rowOf('test', x.id).class)} style=${rowOf('test', x.id).style} data-testid="unit-test-node" onClick=${rowClick(onOpen, `test:${x.id}`)}>
      ${mark(`test:${x.id}`, x.state === 'passed' ? 'done' : x.state === 'taken' ? 'review' : 'new')}
      <div class="row-main"><span class="tn-title" id=${`rt-test:${x.id}`}>Test yourself on this unit</span><span class="row-meta"><${Tag} tone="test">Unit test</${Tag}><span class="small muted">${TEST[x.state]}</span></span></div>
      <${More} onOpen=${onOpen} k=${`test:${x.id}`} title="Unit test" />
    </li>`,
    activity: (x) => {
      const tag = tagOf(x, formatOf);
      if (x.state === 'off') return html`<li class=${cx('activity-node row off', rowOf('activity', x.id).class)} style=${rowOf('activity', x.id).style} data-testid="activity-node" data-kind=${x.kind} data-section=${x.id} data-state="off">
        ${mark(`activity:${x.id}`, 'off')}
        <details class="act-off"><summary class="small muted">Hands-on task · turned off</summary><${Button} variant="quiet" class="small" data-content href=${`#/c/${courseId}/a/${x.id}`}>${x.title}</${Button}> <span class="small muted">· turn hands-on tasks back on in You → Settings</span></details>
      </li>`;
      const f = rowFacts(x, formatOf);
      return html`<li class=${cx('activity-node', 'row', x.state, rowOf('activity', x.id).class)} style=${rowOf('activity', x.id).style} data-testid="activity-node" data-kind=${x.kind} data-section=${x.id} data-state=${x.state} onClick=${rowClick(onOpen, `activity:${x.id}`)}>
        ${mark(`activity:${x.id}`, shapeOf(x))}
        <div class="row-main"><a class="tn-title" id=${`rt-activity:${x.id}`} data-content href=${`#/c/${courseId}/a/${x.id}`}>${x.title}</a>
          <span class="row-meta"><${Tag} tone="task">${tag}</${Tag}>${x.state === 'todo' && f.min ? html`<span class="rm-min">about ${f.min} min</span>` : html`<span class="small muted">${ACT[x.state] || ''}</span>`}${f.xp && x.state === 'todo' ? html`<span class="xp-chip rm-xp">+${f.xp} XP</span>` : ''}</span></div>
        <${More} onOpen=${onOpen} k=${`activity:${x.id}`} title=${x.title} />
      </li>`;
    },
  };
  const unit = (u) => html`<div class="unit-block" data-unit=${u.id}>
    <${UnitHead} courseId=${courseId} unit=${u} lessons=${lessons} n=${unitNo[u.id]} />
    <ol class="topic-list">${u.nodes.map((x) => NODE[x.type](x))}</ol>
  </div>`;
  const h = hoursOf(level.units.flatMap((u) => u.nodes));
  const facts = html`<span class="lv-facts small muted">${all ? `all ${level.total} done` : `${level.done} of ${level.total} topic${level.total === 1 ? '' : 's'}`} · ${level.units.length} unit${level.units.length === 1 ? '' : 's'}${h ? ` · about ${hoursLabel(h)}` : ''}</span>`;
  return html`<section class=${cx('level', open && 'open', all && 'all-done')} data-level=${level.name}>
    <h2 class="level-name"><span class="ln">${all ? '✓ ' : ''}${level.name}</span>${facts}</h2>
    ${open ? level.units.map(unit) : html`<div class="folded-units">${level.units.map((u) => html`<details class="unit-fold" data-unit-fold=${u.id}>
      <summary><span class="unit-n">Unit ${unitNo[u.id]}</span><span class="uf-title">${u.title}</span><span class="small muted">${u.topics.filter((t) => t.state === 'done').length} of ${u.topics.length}${hoursOf(u.nodes) ? ` · about ${hoursLabel(hoursOf(u.nodes))}` : ''}</span><${Icon} name="down" size=${16} /></summary>
      ${unit(u)}
    </details>`)}</div>`}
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
      <${Field} label="What did it cover?">${(p) => html`<${Textarea} rows="3" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="e.g. a video on cosine similarity" ...${p} />`}</${Field}>
      <div class="btn-row"><${Button} size="sm" data-testid="log-match" onClick=${() => { const m = matchStudied(text, model); setMatches(m); setChosen(m.slice(0, 3)); }}>Find topics</${Button}></div>
      ${matches && (matches.length ? html`<ul class="match-list">${matches.map((id) => html`<li><label class="pick"><input type="checkbox" checked=${chosen.includes(id)} onChange=${(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} /> ${model.info[id].title}</label></li>`)}</ul>` : html`<p class="small">No topic in this course matched.</p>`)}
      ${matches?.length > 0 && html`<div class="btn-row">${saved ? html`<span class="ok-text">Added ${chosen.length} topic${chosen.length > 1 ? 's' : ''} to your practice.</span>` : html`<${Button} variant="primary" size="sm" data-testid="log-confirm" disabled=${!chosen.length} onClick=${() => { emit('study.claim', { topics: chosen, text: text.trim() || 'studied elsewhere', source: 'external' }); setSaved(true); }}>Add ${chosen.length}</${Button}>`}</div>`}
    </div>
  </${Modal}>`;
}
