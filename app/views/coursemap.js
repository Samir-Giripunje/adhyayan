// The course map (Lamplight phase 2): a roadmap-style vertical spine of levels and units, lessons fanned left and
// right off each unit, tasks and the unit test as their own shapes, and the topic drawer that the map and the
// outline share. Plain DOM and CSS: the wires are borders, zoom is CSS zoom, nothing to build.
import { html, useState, useEffect, useLayoutEffect, useRef, cx, Icon, Md } from '../lib.js';
import { useStore, todayIndex } from '../store.js';
import { unitTestState, topicNeed, lessonNote, testShort, testLine, needWords, leftWords } from '../core/unittest.js';
import { evidenceState } from '../core/evidence.js';
import { sectionsOf } from '../core/sections.js';
import { mapModel, defaultOpen, reviewTopics, openHref, openLabel, stateWords, answerLine, learnLines, stepZoom, fitZoom, ZOOMS, SMALL_COURSE, PHONE_MAX } from '../core/mapview.js';
import { SHAPE_LABEL, hoursLabel } from '../core/steps.js';
import { hrefFor, go } from '../learner.js';
import { openProjects } from '../core/project.js';
import { MixedLine } from './practise-again.js';
import { formatOfFor } from './stepbar.js';
import { openTutor, setCtx, TutorAvatar, askWords } from './tutor.js';
import { LessonState, stateOf } from './generate.js';
import { MoreLine, ShortTag } from './more.js';
import { XP } from '../core/evidence.js';
import { useJustDone, quietMotion } from './moments.js';
import { Overlay, IconButton, Tag, Button, Tooltip, Segmented, StateNode, STATE_WORDS, useEnter, enterStyle } from './kit.js';

// ── shared bits ─────────────────────────────────────────────────────────────────────────────────────────────────
export function ViewSwitch({ view, onChange }) {
  return html`<${Segmented} size="lg" label="Show the course as" value=${view} onChange=${onChange} options=${[['map', 'Map', 'map', 'view-map'], ['outline', 'Outline', 'list', 'view-outline']]} />`;
}

// The unit test's start link: when the plan has it, or when every lesson is done and the learner is ahead of the plan.
export function testHrefFor(n, E, courseId, unitId) {
  const model = n.model;
  const it = [n.item, ...(n.plan?.items || [])].find((x) => x?.kind === 'paper' && x.ob?.kind === 'unit' && (x.ob.unit || model.info[x.ob.entries?.[0]?.id]?.unit) === unitId);
  if (it) return hrefFor(it, model, E, courseId);
  const s = unitTestState(model, E, unitId, todayIndex());
  if (s.status === 'started') return `#/test/${s.attempt}`;
  return s.status === 'due' || s.status === 'early' ? `#/test/start/${encodeURIComponent(`unit:${unitId}`)}` : null;
}

// Every node of the course as the map draws it (all units open), by key: what the drawer and the outline read.
export function useMapNodes(courseId, n) {
  const { content } = useStore();
  const formatOf = formatOfFor(content, courseId);
  const review = reviewTopics(n.model, n.plan);
  const all = mapModel(n.path, { formatOf, review, open: new Set(n.path.levels.flatMap((l) => l.units.map((u) => u.id))) });
  const byKey = {};
  for (const l of all.levels) for (const u of l.units) for (const x of [...u.left, ...u.right, ...u.foot]) byKey[x.key] = { ...x, unitTitle: u.title, unitN: u.n };
  return { byKey, formatOf, review };
}

const FIT_MIN = 0.6;
const TEST_SHORT = { passed: 'Passed', taken: 'Part still to come' };
const MARK = { lesson: 'cm-mark-round', activity: 'cm-mark-square', test: 'cm-mark-shield' };
const KIND_ICON = { code: 'terminal', written: 'pen', design: 'boxes', 'question-bank': 'target', 'mock-exam': 'clock', projects: 'boxes', 'case-study': 'note', 'build-task': 'terminal' };

// The state in words for screen readers (the name comes from the node's own text, so titles stay content).
const nodeState = (x, note) => (x.unwritten ? 'Not written yet' : note || SHAPE_LABEL[x.shape] || '');

function Mark({ x, fresh }) {
  if (x.type === 'test') {
    return html`<span class=${cx('cm-mark', 'cm-mark-shield', `sh-${x.shape}`, fresh && 'just-done')} aria-hidden="true"><svg viewBox="0 0 20 20"><path class="shield" d="M10 1.8 3.2 4.4v5.2c0 4.3 2.9 7 6.8 8.6 3.9-1.6 6.8-4.3 6.8-8.6V4.4z" /><path class="tick" d="m6.6 10.2 2.4 2.4 4.5-5" /></svg></span>`;
  }
  // a project has its own sign: an empty square reads as one more box to tick
  if (x.type === 'project') return html`<span class=${cx('cm-mark', 'cm-mark-project', `shape-${x.shape}`, fresh && 'just-done')} aria-hidden="true"><${Icon} name="trophy" size=${16} /></span>`;
  return html`<span class=${cx('cm-mark', MARK[x.type], `shape-${x.shape}`, fresh && 'just-done')} aria-hidden="true"></span>`;
}

function Node({ x, fresh, onOpen, selected, formatOf, enter, note, test }) {
  const meta = x.type === 'test' ? TEST_SHORT[x.state] || test || '' : [x.type === 'lesson' && x.n ? `Lesson ${x.n}` : x.tag, x.unwritten ? 'not written yet' : x.short ? 'short version for now' : note ? note : x.min ? `${x.min} min` : null].filter(Boolean).join(' · ');
  const icon = x.type === 'activity' ? KIND_ICON[formatOf(x.id)] || KIND_ICON[x.kind] || 'spark' : null;
  return html`<button type="button" class=${cx('cm-node', `cm-${x.type}`, `st-${x.shape}`, x.unwritten && 'unwritten', selected && 'sel', 'enter-item')} style=${enterStyle(enter)}
    data-node-key=${x.key} data-map-item data-testid="map-node" data-type=${x.type} data-shape=${x.shape} aria-current=${x.shape === 'current' ? 'step' : undefined} aria-haspopup="dialog"
    onClick=${() => onOpen(x.key)}>
    <${Mark} x=${x} fresh=${fresh} />
    <span class="cm-text"><span class="cm-title" data-content data-vt=${x.type === 'lesson' ? `lesson:${x.id}` : undefined}>${x.title}</span><span class="cm-sub">${icon && html`<${Icon} name=${icon} size=${12} />`}${meta}</span><span class="sr-only">, ${nodeState(x, note)}</span></span>
  </button>`;
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function CourseMap({ courseId, n, onOpen, selected, lessons }) {
  const { content, derived } = useStore();
  const formatOf = formatOfFor(content, courseId);
  const review = reviewTopics(n.model, n.plan);
  const day = todayIndex();
  const unfinished = openProjects(n.model, derived.E);
  const noteOf = (x) => (x.type === 'lesson' && x.state !== 'done' ? lessonNote(n.model, derived.E, x.id) : x.type === 'project' && unfinished.includes(x.id) ? 'not done yet' : null);
  const testOf = (x) => (x.type === 'test' && x.state === 'todo' ? testShort(unitTestState(n.model, derived.E, x.unit, day), day) : null);
  const [open, setOpen] = useState(() => defaultOpen(n.path));
  const [zoom, setZoom] = useState(1);
  const [ping, setPing] = useState(null);
  const scrollRef = useRef();
  const canvasRef = useRef();
  const pendingFind = useRef(false);
  const m = mapModel(n.path, { formatOf, review, open });
  const fresh = useJustDone(courseId, n.path);
  const big = m.levels.reduce((a, l) => a + l.units.length, 0) > SMALL_COURSE;
  const phone = typeof window !== 'undefined' && window.innerWidth < PHONE_MAX;

  const toggle = (id) => setOpen((s) => { const t = new Set(s); if (t.has(id)) t.delete(id); else t.add(id); return t; });
  const scrollTo = (el) => el?.scrollIntoView({ block: 'center', inline: 'center', behavior: quietMotion() ? 'auto' : 'smooth' });
  const findCurrent = () => {
    if (!m.current) return;
    const unit = m.levels.flatMap((l) => l.units).find((u) => u.current);
    if (unit && unit.collapsed) { pendingFind.current = true; setOpen((s) => new Set([...s, unit.id])); return; }
    const el = canvasRef.current?.querySelector(`[data-node-key="${m.current}"]`);
    if (!el) return;
    scrollTo(el);
    el.focus({ preventScroll: true });
    setPing(m.current);
  };
  useEffect(() => { if (pendingFind.current) { pendingFind.current = false; findCurrent(); } });
  useEffect(() => { if (!ping) return undefined; const t = setTimeout(() => setPing(null), 1600); return () => clearTimeout(t); }, [ping]);

  const fit = () => {
    const canvas = canvasRef.current;
    const box = scrollRef.current;
    if (!canvas || !box) return;
    const lv = canvas.querySelector('.cm-level.current') || canvas.querySelector('.cm-level');
    const w = canvas.getBoundingClientRect().width / zoom;
    const h = lv ? lv.getBoundingClientRect().height / zoom : null;
    const vw = box.clientWidth - 8;
    const vh = Math.max(240, window.innerHeight - 190);
    // The level you are in, as much of it as fits, never below a readable 60%; never wider than the screen.
    const z = Math.min(fitZoom(w, null, vw, null), Math.max(FIT_MIN, fitZoom(w, h, vw, vh)));
    setZoom(z);
    // Scroll the level's heading to just below the sticky map controls.
    requestAnimationFrame(() => { if (lv) window.scrollTo({ top: lv.getBoundingClientRect().top + window.scrollY - ((document.querySelector('.cmap-bar')?.getBoundingClientRect().height || 90) + 80), behavior: quietMotion() ? 'auto' : 'smooth' }); });
  };

  // Arrow keys walk the map in reading order (unit, its left lessons, its right lessons, its unit test), Home and End
  // jump to the ends. Tab works too: every node is a button.
  const onKey = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const items = [...canvasRef.current.querySelectorAll('[data-map-item]')];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1)));
    items[j].focus();
    items[j].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  // the nodes rise in once, in reading order (kit Enter: 30 ms apart, at most 8)
  const enter = useEnter();
  const order = {};
  { let k = 0; for (const l of m.levels) for (const u of l.units) if (!u.collapsed) for (const x of [...u.left, ...u.right, ...u.foot]) order[x.key] = k++; }
  const node = (x) => html`<${Node} key=${x.key} x=${x} fresh=${fresh.has(x.key)} onOpen=${onOpen} selected=${selected === x.key || ping === x.key} formatOf=${formatOf} enter=${order[x.key] ?? 0} note=${noteOf(x)} test=${testOf(x)} />`;
  const unit = (u) => {
    const pct = u.total ? Math.round((u.done / u.total) * 100) : 0;
    const allDone = u.total > 0 && u.done === u.total;
    const going = [...u.left, ...u.right].filter((x) => noteOf(x)).length;
    const openProject = allDone && [...u.left, ...u.right, ...u.foot].some((x) => x.type === 'project' && x.state !== 'done');
    const facts = openProject ? `${u.total} lessons done, project still open` : `${u.done} of ${u.total} done${going ? ` · ${going} in progress` : ''}${u.hours ? ` · about ${hoursLabel(u.hours)}` : ''}`;
    const card = u.collapsed
      ? html`<button type="button" class=${cx('cm-hub-card', 'folded', u.current && 'current', allDone && 'all-done')} data-map-item data-testid="map-unit" data-unit=${u.id} aria-expanded="false" onClick=${() => toggle(u.id)}>
          <span class="cm-unit-n">Unit ${u.n}<span class="cm-dots" aria-hidden="true">${u.dots.map((d) => html`<${StateNode} state=${d.shape} label=${false} class=${d.type !== 'lesson' && 'sq'} />`)}</span></span>
          <span class="cm-unit-title" data-content>${u.title}</span>
          <span class="cm-fold-foot"><span class="cm-unit-facts">${facts}</span><span class="cm-unfold">Show ${u.dots.length} steps <${Icon} name="down" size=${14} /></span></span>
        </button>`
      : html`<div class=${cx('cm-hub-card', u.current && 'current', allDone && 'all-done')} data-unit=${u.id}>
          <span class="cm-unit-n">Unit ${u.n}${allDone && !openProject ? html` <span class="cm-unit-done"><${Icon} name="check" size=${12} /> done</span>` : ''}</span>
          <h3 class="cm-unit-title" data-content>${u.title}</h3>
          <span class="cm-bar" aria-hidden="true"><i style=${`width:${pct}%`}></i></span>
          <span class="cm-unit-facts">${facts}</span>
          ${big && html`<button type="button" class="cm-fold" data-map-item aria-expanded="true" aria-label=${`Fold unit ${u.n}`} onClick=${() => toggle(u.id)}><${Icon} name="down" size=${14} /></button>`}
        </div>`;
    return html`<div class=${cx('cm-unit', u.collapsed && 'is-folded', allDone && 'all-done', u.current && 'current')} key=${u.id} data-unit-block=${u.id}>
      <div class=${cx('cm-row', u.left.length && 'has-left', u.right.length && 'has-right')}>
        <div class="cm-hub">${card}</div>
        ${!u.collapsed && html`<div class="cm-side left">${u.left.map((x) => html`<div class="cm-branch">${node(x)}</div>`)}</div>
        <div class="cm-side right">${u.right.map((x) => html`<div class="cm-branch">${node(x)}</div>`)}</div>`}
      </div>
      ${!u.collapsed && u.foot.length > 0 && html`<div class="cm-foot">${u.foot.map(node)}</div>`}
      ${!u.collapsed && html`<${OptionalLessons} courseId=${courseId} model=${n.model} unit=${u.id} />`}
      ${!u.collapsed && html`<${MixedLine} courseId=${courseId} model=${n.model} unit=${u.id} />`}
      ${!u.collapsed && u.more > 0 && html`<div class="cm-more"><${MoreLine} courseId=${courseId} unit=${u.id} ids=${n.model.waiting.filter((id) => n.model.info[id]?.unit === u.id)} lessons=${lessons} /></div>`}
    </div>`;
  };

  return html`<section class="cmap" data-testid="course-map" aria-label="Course map">
    <div class="cmap-bar">
      <div class="cmap-tools" role="toolbar" aria-label="Map controls">
        ${!phone && html`<${Tooltip} text="Zoom out" below><${Button} size="sm" class="icon-sq" icon="minus" iconSize=${16} aria-label="Zoom out" data-testid="zoom-out" disabled=${zoom <= ZOOMS[0]} onClick=${() => setZoom(stepZoom(zoom, -1))} /></${Tooltip}>
        <span class="cmap-zoom" aria-live="polite" data-testid="zoom-level">${Math.round(zoom * 100)}%</span>
        <${Tooltip} text="Zoom in" below><${Button} size="sm" class="icon-sq" icon="plus" iconSize=${16} aria-label="Zoom in" data-testid="zoom-in" disabled=${zoom >= ZOOMS[ZOOMS.length - 1]} onClick=${() => setZoom(stepZoom(zoom, 1))} /></${Tooltip}>
        <${Tooltip} text="Fit the level you are in" below><${Button} size="sm" icon="fit" iconSize=${15} data-testid="zoom-fit" onClick=${fit}>Fit</${Button}></${Tooltip}>`}
        ${m.current && html`<${Button} size="sm" icon="locate" iconSize=${15} data-testid="find-current" onClick=${findCurrent}>Find current</${Button}>`}
      </div>
      <${Legend} />
    </div>
    <div class="cmap-scroll" ref=${scrollRef}>
      <div class=${cx('cmap-canvas', enter && 'enter-on')} ref=${canvasRef} style=${`--zoom:${zoom}`} onKeyDown=${onKey}>
        <div class="cm-start" aria-hidden="true"><span>Start</span></div>
        ${m.levels.map((l) => html`<section class=${cx('cm-level', l.current && 'current', l.done === l.total && 'all-done')} data-level=${l.name} key=${l.name}>
          <h2 class="cm-level-name"><span class="cm-ln">${l.name}</span><span class="cm-lv-facts">${l.done} of ${l.total} topics${l.hours ? ` · about ${hoursLabel(l.hours)}` : ''}</span></h2>
          ${l.units.map(unit)}
        </section>`)}
        <div class=${cx('cm-finish', n.path.done === n.path.total && 'all-done')} aria-hidden="true"><span>${n.path.done === n.path.total ? 'Course done' : 'Finish'}</span></div>
      </div>
    </div>
  </section>`;
}

function Legend() {
  const item = (cls, label, extra = null) => html`<li><i class=${cx('lg-mark', cls)}>${extra}</i>${label}</li>`;
  const state = (s) => html`<li><${StateNode} state=${s} label=${false} />${STATE_WORDS[s]}</li>`;
  return html`<ul class="cmap-legend" aria-label="What the shapes mean">
    ${['new', 'current', 'done', 'review', 'skipped'].map(state)}
    <li class="lg-sep" aria-hidden="true"></li>
    ${item('lg-lesson', 'Lesson')}${item('lg-task', 'Task')}${item('lg-test', 'Unit test')}
  </ul>`;
}

// The lessons of a unit that the route leaves out: not counted, but not hidden either.
export function OptionalLessons({ courseId, model, unit }) {
  const u = model.units[unit];
  const ids = (u?.topics || []).filter((id) => !model.route.has(id) && model.info[id]?.status !== 'stub');
  if (!ids.length) return null;
  return html`<p class="small muted unit-optional" data-testid="optional-lessons">Optional, if you like: ${ids.map((id, i) => html`${i > 0 ? ' · ' : ''}<a href=${`#/c/${courseId}/t/${id}`} data-content>${model.info[id].title}</a>`)}</p>`;
}

// ── the topic drawer ────────────────────────────────────────────────────────────────────────────────────────────
function kcStatementsOf(content, ids) {
  const out = [];
  const all = Object.values(content.courses.atlas.topics);
  for (const id of ids || []) for (const t of all) { const k = (t.kcs || []).find((x) => x.id === id); if (k) { out.push(k.statement); break; } }
  return out;
}

// A topic drawer: a side panel on desktop, a bottom sheet on a phone (the kit's Overlay: Escape closes it, the exit
// plays, and on a phone it is modal with a backdrop). Same for a map node and an outline row. Always rendered by the
// path page; nodeKey null means closed. instant skips the exit (the drawer hands over to the tutor).
// No "Done" button: done comes from checked work, never from a tick.
export function TopicDrawer({ courseId, n, nodeKey, lessons, onClose, instant }) {
  const last = useRef(nodeKey);
  if (nodeKey) last.current = nodeKey;
  const key = nodeKey || last.current;
  if (!key) return null;
  return html`<${Overlay} open=${!!nodeKey} onClose=${() => onClose()} variant="drawer" sheetBelow=${PHONE_MAX} exit=${!instant} returnFocus=${false} initialFocus=${false}
      panelTag="aside" class="tdrawer" rootClass="tdrawer-wrap" backdropClass="tdrawer-back" labelledby="tdrawer-title"
      rootProps=${{ 'data-testid': 'drawer-wrap' }} panelProps=${{ 'data-testid': 'topic-drawer', 'data-node': key, 'data-vt-scope': '' }}>
    <${DrawerBody} courseId=${courseId} n=${n} nodeKey=${key} lessons=${lessons} onClose=${onClose} />
  </${Overlay}>`;
}

function DrawerBody({ courseId, n, nodeKey, lessons, onClose }) {
  const { content, derived, state } = useStore();
  const { byKey } = useMapNodes(courseId, n);
  const x = byKey[nodeKey];
  const headRef = useRef();
  // focus is on the title the moment the drawer paints (a quick Enter then Escape still closes it)
  useLayoutEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [nodeKey]);
  if (!x) return null;
  const model = n.model;
  const topic = x.type === 'lesson' ? content.courses.atlas.topics[x.id] : null;
  const ev = x.type === 'lesson' ? evidenceState(derived.E, x.id, model.info[x.id]) : null;
  const section = x.type === 'activity' ? sectionsOf(content, courseId).find((s) => s.id === x.id) : null;
  const unit = n.path.levels.flatMap((l) => l.units).find((u) => u.id === x.unit);
  const day = todayIndex();
  const test = x.type === 'test' ? unitTestState(model, derived.E, x.unit, day) : null;
  const href = openHref(x, courseId, x.type === 'test' ? testHrefFor(n, derived.E, courseId, x.unit) : null);
  const note = x.type === 'lesson' && x.state !== 'done' ? lessonNote(model, derived.E, x.id) : null;
  const need = x.type === 'lesson' && !x.unwritten ? topicNeed(model, derived.E, x.id) : null;
  // a test the plan has not listed but the learner may take says so; a passed or taken one says that
  const words = test ? (test.status === 'taken' ? stateWords(x) : testShort(test, day)) : note || stateWords(x, ev);
  // what a lesson concludes is for after it: before that, the title says what it is about
  const read = x.type === 'lesson' ? x.state === 'done' || derived.E.topics[x.id]?.studiedDay != null : x.state === 'done';
  const learn = !read ? [] : x.type === 'lesson' ? (topic ? learnLines(topic) : (model.info[x.id]?.kcStatements || [])) : x.type === 'activity' ? kcStatementsOf(content, section?.brief?.kcs) : [];
  const teaser = read && topic && !x.unwritten ? answerLine(topic) : null;
  // before it: the headings of its screens say what comes, without saying how it ends
  const heads = !read && x.type === 'lesson' ? (topic?.screens || []).map((s) => s.title).filter(Boolean) : [];
  const anchor = x.anchor ? model.info[x.anchor]?.title : null;
  const ask = askWords(!!state.settings.plain);
  const askDiya = () => {
    setCtx({ topic: x.type === 'lesson' ? x.id : x.anchor || null, course: courseId, layer: null, beat: null, beatTitle: '', section: x.type === 'test' ? `Unit ${x.unitN} · ${x.unitTitle}` : x.title, selection: '' });
    onClose({ keepFocus: true });
    openTutor({});
  };
  const open = (e) => { e.preventDefault(); go(courseId, href); };
  return html`
      <header class="td-head">
        <${Tag} tone=${x.type === 'test' ? 'test' : x.type === 'activity' || x.type === 'project' ? 'task' : null}>${x.tag}</${Tag}>
        ${x.type === 'lesson' && x.n ? html`<span class="td-pos">Lesson ${x.n} of ${n.path.total}</span>` : ''}
        <${IconButton} icon="close" label="Close" class="td-close" data-testid="drawer-close" onClick=${() => onClose()} />
      </header>
      <div class="td-body">
        <h2 class="td-title" id="tdrawer-title" tabindex="-1" ref=${headRef} data-content data-vt=${x.type === 'lesson' ? `lesson:${x.id}` : undefined}>${x.type === 'test' ? 'Test yourself on this unit' : x.title}</h2>
        <p class="td-facts">
          <span class="td-state"><${Mark} x=${x} /><span data-testid="drawer-state">${words}</span></span>
          ${x.short && html`<${ShortTag} />`}
          ${x.min ? html`<span class="td-min"><${Icon} name="clock" size=${14} /> ${x.type === 'activity' ? 'about ' : ''}${x.min} min</span>` : ''}
          ${unit && html`<span class="td-unit">Unit ${x.unitN} · <span data-content>${unit.title}</span></span>`}
        </p>
        ${x.type === 'project' && html`<p class="td-blurb">The task you do on your own, after the lessons of this unit. Your answer is saved, and nothing is locked behind it. Finishing earns ${XP.project} XP.</p>`}
        ${teaser && html`<div class="td-teaser"><span class="td-h">In one line</span><p data-content>${teaser}</p></div>`}
        ${section?.blurb && html`<p class="td-blurb" data-content>${section.blurb}</p>`}
        ${anchor && html`<p class="small muted">Comes after the lesson <span data-content>${anchor}</span>.</p>`}
        ${heads.length > 1 && html`<section class="td-sec" data-testid="drawer-ahead"><h3 class="td-h">In this lesson</h3>
          <ul class="td-learn">${heads.map((h) => html`<li data-content><${Md} inline src=${h} /></li>`)}</ul></section>`}
        ${learn.length > 0 && html`<section class="td-sec"><h3 class="td-h">${x.type === 'activity' ? 'What you practised' : 'What you learnt'}</h3>
          <ul class="td-learn">${learn.map((l) => html`<li data-content><${Md} inline src=${l} /></li>`)}</ul></section>`}
        ${test && test.status !== 'taken' && html`<p class="td-blurb" data-testid="test-line">${testLine(test, day)}</p>`}
        ${test?.status === 'missing' && html`<section class="td-sec" data-testid="test-missing"><h3 class="td-h">Still to do</h3>
          <ul class="td-learn">${test.missing.map((m) => html`<li><a href=${m.need === 'lesson' || m.need === 'unwritten' ? `#/c/${courseId}/t/${m.id}` : `#/practice/topic/${courseId}/${m.id}`} data-content>${model.info[m.id].title}</a>: ${needWords(model, derived.E, m.id, m.need)}</li>`)}</ul></section>`}
        ${test?.shaky?.length > 0 && html`<p class="small muted" data-testid="test-shaky">Still to finish: ${test.shaky.map((id, i) => html`${i > 0 ? '; ' : ''}<a href=${`#/practice/topic/${courseId}/${id}`} data-content>${model.info[id].title}</a> (${leftWords(model, derived.E, id)})`)}. The test asks about ${test.shaky.length === 1 ? 'it' : 'them'} too, so you can take it first if you like.</p>`}
        ${x.type === 'test' && unit && test?.status !== 'missing' && html`<section class="td-sec"><h3 class="td-h">What it covers</h3>
          <ul class="td-learn">${unit.topics.map((t) => html`<li class=${cx(t.state === 'done' && 'done')}><span data-content>${t.title}</span>${t.state === 'done' ? html`<span class="sr-only"> (done)</span>` : ''}</li>`)}</ul>
          <p class="small muted">No hints during a test, and questions wait until it is over. A miss costs nothing: each lesson says what to do next.</p></section>`}
        ${x.unwritten && html`<p class="small muted td-gen-note">This lesson is not written yet. Generate writes it for you, from the ideas above; it opens here as soon as it is ready.</p>`}
      </div>
      <footer class="td-foot">
        ${x.unwritten && html`<div class="td-gen" data-testid="drawer-generate"><${LessonState} courseId=${courseId} id=${x.id} state=${stateOf(lessons, x.id)} /></div>`}
        ${href ? html`<${Button} variant="primary" data-testid="drawer-open" href=${href} onClick=${open} iconRight="arrow" iconSize=${15}>${test?.status === 'early' ? 'Take it now' : test?.status === 'started' ? 'Carry on' : openLabel(x)}</${Button}>`
          : x.type === 'test' && x.state === 'passed' ? html`<span class="small muted td-wait">Passed. A recall test comes back later.</span>` : ''}
        ${(need === 'practice' || need === 'again' || need === 'shaky') && html`<${Button} data-testid="drawer-practise" href=${`#/practice/topic/${courseId}/${x.id}`}>${need === 'practice' ? 'Practise it' : 'Finish it'}</${Button}>`}
        <${Button} class="td-ask" data-testid="drawer-ask" aria-label=${`${ask.label} about this`} onClick=${askDiya}><${TutorAvatar} size=${22} />${ask.text}</${Button}>
      </footer>`;
}
