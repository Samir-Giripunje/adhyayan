import { html, render, useState, useEffect, useRef, useMemo, cx, Icon } from './lib.js';
import { loadContent } from './content.js';
import { setContent, useStore, onCelebrate, getState, getDerived, flush, todayIndex } from './store.js';
import { activeDays, dailyStreak } from './core/streak.js';
import { isDev } from './dev.js';
import { loadCourses } from './course-loader.js';
import { TutorPanel, SelectionToolbar, termPopoverHandler } from './views/tutor.js';
import { HomePage, BuildPage, refreshCourses } from './views/home.js';
import { onCourseUpdated } from './views/change.js';
import { onLessonsReady } from './views/generate.js';
import { BankPage } from './views/section.js';
import { PreviewPage } from './views/preview.js';
import { PathPage, NextRedirect } from './views/path.js';
import { LessonPage } from './views/topic.js';
import { PracticeStart, DonePractice, TopicPractice, PracticePage, RetryPage, CheckPage, MorePage, ReviewPage, HalfwayPage, RepairPage } from './views/runner.js';
import { StartPaper, TestPage, ResultPage, RevisionPage } from './views/test.js';
import { YouPage, applyTheme, plainReceipt } from './views/you.js';
import { LabPage } from './views/practice.js';
import { PlacementPage, ForkPage, SketchPage, IntakePage } from './views/intake.js';
import { MapPage } from './views/map.js';
import { TopicPage } from './views/lesson.js';
import { NotebookPage } from './views/notebook.js';
import { CourseMapPage } from './views/course.js';
import { UnitPage } from './views/unit.js';
import { KindsPage } from './views/kinds.js';
import { SheetsPage } from './views/sheets.js';
import { QueuePage, QueueChip, QueueSignal } from './views/queue.js';

function useRoute() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => { const f = () => setH(location.hash || '#/'); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean);
}

function Logo() {
  return html`<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="8" class="logo-bg" />
    <path d="M8 10h16" class="st st1" /><path d="M8 14h16" class="st st2" /><path d="M8 18h16" class="st st3" /><path d="M8 22h16" class="st st4" /></svg>`;
}

function MockBanner() {
  return html`<div class="mock-banner" role="note" data-testid="mock-banner"><b>MOCK</b><span>Dev mode. Prototype: evidence lives in this browser (localStorage), sealing is exposure-tracked only, interview judging is mocked, and tutor answers are mocked unless the tutor is running (<code>npm start</code>). <a href="?dev=0#/">Leave dev mode</a></span></div>`;
}

const MENU = [['courses', 'My courses', 'book'], ['progress', 'Progress', 'trophy'], ['notes', 'Notes and doubts', 'note'], ['problems', 'Problem list', 'list'], ['settings', 'Settings', 'gear']];
const DEV_MENU = [['#/kinds', 'Item kinds'], ['#/queue', 'Generation queue'], ['#/notebook/contract', 'Swarm contract'], ['#/notebook/bridges', 'Bridges'], ['#/new', 'Old intake'], ['#/map', 'Strata map']];

function YouMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key); };
  }, [open]);
  return html`<div class="you-menu" ref=${ref}>
    <button class="you-btn" aria-haspopup="menu" aria-expanded=${open} data-testid="you-btn" onClick=${() => setOpen(!open)}><span class="you-avatar" aria-hidden="true"><${Icon} name="user" size=${15} /></span><span>You</span></button>
    ${open && html`<nav class="you-pop" role="menu" aria-label="You" onClick=${() => setOpen(false)}>
      ${MENU.map(([id, label, icon]) => html`<a role="menuitem" href=${`#/you/${id}`}><${Icon} name=${icon} size=${15} />${label}</a>`)}
      ${isDev() && html`<div class="you-dev"><span class="kicker">Dev</span>${DEV_MENU.map(([href, label]) => html`<a role="menuitem" href=${href}>${label}</a>`)}</div>`}
    </nav>`}
  </div>`;
}

function StreakChip() {
  const { state, derived } = useStore();
  const n = state.events.length;
  const streak = useMemo(() => dailyStreak(activeDays(state.events), todayIndex()), [n, state.settings.clock_offset_days]);
  if (state.settings.plain) return null;
  return html`<a class="streak-chip" href="#/you/progress" data-testid="streak-chip" title=${`${streak.days}-day streak · ${derived.xp} XP`}><span aria-hidden="true">🔥</span> ${streak.days} · ${derived.xp.toLocaleString()} XP</a>`;
}

function Header() {
  return html`<header class="topbar">
    <a class="brand" href="#/" aria-label="Adhyayan home"><${Logo} /><span>Adhyayan</span></a>
    <div class="top-right">${isDev() && html`<${QueueChip} />`}<${StreakChip} /><${YouMenu} /></div>
  </header>`;
}

function unitCompleted(p) {
  const derived = getDerived();
  for (const ev of p.evidence) {
    if (!['proven', 'retained'].includes(ev.kind)) continue;
    for (const m of Object.values(derived.models)) {
      const u = m.info[ev.topic]?.unit;
      if (!u) continue;
      const route = m.units[u].route;
      if (route.length && route.every((id) => derived.E.topics[id]?.fullProofDay != null)) return { n: m.unitOrder.indexOf(u) + 1, title: m.units[u].title };
    }
  }
  return null;
}

function Celebrations() {
  const [toast, setToast] = useState(null);
  const [moment, setMoment] = useState(null);
  const pend = useRef({ xp: 0, label: '', timer: null });
  useEffect(() => onCelebrate((p) => {
    const plain = getState().settings.plain;
    if (!plain && p.receipts.length) {
      pend.current.xp += p.receipts.reduce((a, r) => a + r.xp, 0);
      pend.current.label = plainReceipt(p.receipts[p.receipts.length - 1]);
      clearTimeout(pend.current.timer);
      pend.current.timer = setTimeout(() => {
        const id = Math.random();
        setToast({ id, xp: pend.current.xp, label: pend.current.label });
        pend.current.xp = 0;
        setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2800);
      }, 400);
    }
    const unit = unitCompleted(p);
    if (unit) setMoment(unit);
  }), []);
  useEffect(() => { if (!moment) return undefined; const t = setTimeout(() => setMoment(null), 4500); return () => clearTimeout(t); }, [moment]);
  return html`<div class="toasts" aria-live="polite">${toast && html`<div class="toast xp" data-testid="xp-toast"><b>+${toast.xp} XP</b><span>${toast.label}</span></div>`}</div>
    ${moment && html`<div class="unit-moment" role="status" data-testid="unit-moment" onClick=${() => setMoment(null)}><div class="um-card"><span class="um-tick"><${Icon} name="check" size=${22} /></span><h2 class="display">Unit ${moment.n} complete</h2><p>${moment.title}</p></div></div>`}`;
}

const DEV_ROUTES = new Set(['kinds', 'queue', 'notebook', 'map', 't', 'new', 'sketch', 'dev', 'sheets']);

function route(r) {
  const [a, b, c, d, e] = r;
  if (!a) return html`<${HomePage} />`;
  if (a === 'preview') return html`<${PreviewPage} key=${b} id=${b} />`;
  if (a === 'build') return html`<${BuildPage} key=${b} id=${b} />`;
  if (a === 'next') return html`<${NextRedirect} courseId=${b} />`;
  if (a === 'c' && !b) { location.replace('#/you/courses'); return null; }
  if (a === 'c' && c === 't') return html`<${LessonPage} key=${d} courseId=${b} topicId=${d} />`;
  if (a === 'sample') return html`<${LessonPage} key=${`sample/${c}`} courseId=${b} topicId=${c} sample />`;
  if (a === 'c' && c === 'u' && e === 'lab') return html`<${LabPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'u' && isDev()) return html`<${UnitPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c') return html`<${PathPage} key=${b} courseId=${b} />`;
  if (a === 'check') return html`<${CheckPage} key=${c} courseId=${b} topicId=${c} />`;
  if (a === 'more') return html`<${MorePage} key=${c} courseId=${b} topicId=${c} />`;
  if (a === 'practice' && b === 'start') return html`<${PracticeStart} key=${c} courseId=${c} />`;
  if (a === 'practice' && b === 'done') return html`<${DonePractice} key=${c} courseId=${c} />`;
  if (a === 'practice' && b === 'topic') return html`<${TopicPractice} key=${d} courseId=${c} topicId=${d} />`;
  if (a === 'practice' && b === 'halfway') return html`<${HalfwayPage} key=${c} unit=${c} />`;
  if (a === 'practice' && b === 'repair') return html`<${RepairPage} key=${c} ref_=${decodeURIComponent(c || '')} />`;
  if (a === 'practice' && b && c === 'retry') return html`<${RetryPage} key=${b} id=${b} />`;
  if (a === 'practice' && b) return html`<${PracticePage} key=${b} id=${b} />`;
  if (a === 'review') return html`<${ReviewPage} />`;
  if (a === 'test' && b === 'start') return html`<${StartPaper} key=${c} obId=${decodeURIComponent(c || '')} />`;
  if (a === 'test') return html`<${TestPage} key=${b} attempt=${b} />`;
  if (a === 'analysis') return html`<${ResultPage} key=${`${b}/${c || ''}`} attempt=${b} retry=${c === 'retry'} />`;
  if (a === 'revision') return html`<${RevisionPage} obId=${decodeURIComponent(b || '')} />`;
  if (a === 'bank' && b && c && d) return html`<${BankPage} key=${r.join('/')} courseId=${b} sectionId=${c} setId=${d} mode=${['test', 'practice', 'retry', 'result'].includes(e) ? e : 'practice'} />`;
  if (a === 'you') return html`<${YouPage} key=${`${b || 'courses'}/${c || ''}`} tab=${b || 'courses'} sub=${c} />`;
  if (a === 'placement') return html`<${PlacementPage} key=${b} courseId=${b} />`;
  if (DEV_ROUTES.has(a) && isDev()) {
    if (a === 'kinds') return html`<${KindsPage} />`;
    if (a === 'queue') return html`<${QueuePage} />`;
    if (a === 'notebook') return html`<${NotebookPage} tab=${b || 'doubts'} />`;
    if (a === 'map') return html`<${MapPage} />`;
    if (a === 't') return html`<${TopicPage} topicId=${b} layer=${c || 'basics'} />`;
    if (a === 'new' && b === 'fork') return html`<${ForkPage} key=${c} id=${c} />`;
    if (a === 'new') return html`<${IntakePage} />`;
    if (a === 'sketch') return html`<${SketchPage} key=${b} id=${b} />`;
    if (a === 'sheets') return html`<${SheetsPage} key=${b || 'problems'} tab=${b || 'problems'} />`;
    if (a === 'dev' && b === 'map') return html`<${CourseMapPage} key=${c} courseId=${c} />`;
  }
  return html`<div class="page narrow v2-page"><div class="empty"><h4>Nothing here</h4><p><a href="#/">Go home</a></p></div></div>`;
}

function App() {
  const r = useRoute();
  const { content, state } = useStore();
  useEffect(() => applyTheme(state.settings.theme), []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [r.join('/')]);
  if (!content) return null;
  return html`<${Header} />${isDev() && html`<${MockBanner} />`}<div class=${cx('app-body', state.settings.plain && 'plain')}>${route(r)}</div>
    ${isDev() && html`<footer class="foot"><span>Adhyayan · dev mode</span><span>${DEV_MENU.map(([href, label]) => html`<a href=${href}>${label}</a> `)}</span></footer>`}
    <${QueueSignal} /><${TutorPanel} /><${SelectionToolbar} /><${Celebrations} />`;
}

async function boot() {
  const root = document.getElementById('app');
  try {
    const [content, courses] = await Promise.all([loadContent(), loadCourses()]);
    content.courses = courses;
    setContent(content);
    termPopoverHandler();
    onCourseUpdated(() => refreshCourses());
    onLessonsReady(() => refreshCourses());
    render(html`<${App} />`, root);
  } catch (e) {
    root.innerHTML = `<div class="boot-error"><h2>Couldn't load the course files</h2><p>${String(e.message || e)}</p><p>Run <code>npm start</code> in the prototype folder and open the address it prints. Browsers block <code>fetch()</code> from <code>file://</code>.</p></div>`;
    console.error(e);
  }
}
window.addEventListener('pagehide', flush);
boot();
