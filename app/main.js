import { TopBar } from './views/chrome/bar.js';
import { Notices } from './views/chrome/notices.js';
import { Nowhere } from './views/chrome/nowhere.js';
import { DEV_MENU } from './views/chrome/dev-menu.js';
import { html, render, useState, useEffect, useLayoutEffect, cx } from './lib.js';
import { loadContent } from './content.js';
import { setContent, useStore, flush } from './store.js';
import { isDev } from './dev.js';
import { courseOfRoute } from './core/py-course.js';
import { openCourse } from './py-open.js';
import { DevRunPage } from './views/devrun.js';
import { DeskPage } from './views/desk/page.js';
import { DevTermPage } from './views/devterm.js';
import { loadCourses } from './course-loader.js';
import { TutorPanel, SelectionToolbar, TermPopover } from './views/tutor.js';
import { changeRoute, routeCommitted, initRoute } from './motion.js';
import { HomePage, BuildPage, refreshCourses } from './views/home.js';
import { onCourseUpdated } from './views/change.js';
import { onLessonsReady } from './views/generate.js';
import { BankPage, ActivityPage } from './views/section.js';
import { PreviewPage } from './views/preview.js';
import { PathPage, NextRedirect } from './views/path.js';
import { LessonPage } from './views/topic.js';
import { PracticeStart, DonePractice, TopicPractice, PracticePage, RetryPage, CheckPage, MorePage, ReviewPage, HalfwayPage, RepairPage, LeftPage, OnePage } from './views/runner.js';
import { StartPaper, TestPage, ResultPage, RevisionPage } from './views/test.js';
import { YouPage } from './views/you.js';
import { applyTheme } from './looks/theme.js';
import { LabPage } from './views/practice.js';
import { PlacementPage, ForkPage, SketchPage, IntakePage } from './views/intake.js';
import { MapPage } from './views/map.js';
import { TopicPage } from './views/lesson.js';
import { NotebookPage } from './views/notebook.js';
import { CourseMapPage } from './views/course.js';
import { UnitPage } from './views/unit.js';
import { ProjectPage, ProjectLastPage } from './views/project.js';
import { KindsPage } from './views/kinds.js';
import { SheetsPage } from './views/sheets.js';
import { QueuePage, QueueSignal } from './views/queue.js';
import { StyleGuidePage } from './views/styleguide.js';
import { connectDisk } from './disk.js';
import { DesktopWelcome, AppUpdate } from './views/desktop.js';
import { LibraryPage } from './views/library.js';
import { applyLook, viewOf } from './looks/index.js';
import { FramePage } from './views/frame.js';
import { startedCourses } from './learner.js';
import { ExplorePage, loadCatalog } from './views/catalog.js';

function useRoute() {
  const [h, setH] = useState(() => { initRoute(location.hash || '#/'); return location.hash || '#/'; });
  // Route changes go through app/motion.js: a short cross-fade (a View Transition) where it is allowed, else at once.
  useEffect(() => { const f = () => changeRoute(location.hash || '#/', setH); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean);
}

function MockBanner() {
  return html`<div class="mock-banner" role="note" data-testid="mock-banner"><b>MOCK</b><span>Dev mode. Prototype: evidence lives in this browser (localStorage), sealing is exposure-tracked only, interview judging is mocked, and tutor answers are mocked unless the tutor is running (<code>npm start</code>). <a href="?dev=0#/">Leave dev mode</a></span></div>`;
}

// The screens that fill the window with the house: the bar lies over them, see-through.
export const isHousePage = (r) => !r[0] || r[0] === 'street' || r[0] === 'lamp' || (r[0] === 'c' && r[2] === 'u' && !r[4] && !isDev());

const DEV_ROUTES = new Set(['kinds', 'queue', 'notebook', 'map', 't', 'new', 'sketch', 'dev', 'sheets']);

function route(r) {
  const [a, b, c, d, e, g] = r;
  if (!a) return html`<${HomePage} />`;
  if (a === 'street') return html`<${StreetRoute} />`;
  if (a === 'lamp' && b && c) return html`<${LampRoute} key=${`${b}/${c}`} courseId=${b} topicId=${c} />`;
  if (a === 'dev' && b === 'frame' && isDev()) return html`<${FramePage} />`;
  if (a === 'preview') return html`<${PreviewPage} key=${b} id=${b} />`;
  if (a === 'build') return html`<${BuildPage} key=${b} id=${b} />`;
  if (a === 'next') return html`<${NextRedirect} key=${b} courseId=${b} />`;
  if (a === 'c' && !b) { location.replace('#/you/courses'); return null; }
  if (a === 'c' && c === 't') return html`<${LessonPage} key=${d} courseId=${b} topicId=${d} stop=${e} />`;
  if (a === 'sample') return html`<${LessonPage} key=${`sample/${c}`} courseId=${b} topicId=${c} stop=${d} sample />`;
  if (a === 'c' && c === 'u' && e === 'lab') return html`<${LabPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'u' && e === 'project' && g === 'last') return html`<${ProjectLastPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'u' && e === 'project') return html`<${ProjectPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'u' && isDev()) return html`<${UnitPage} key=${d} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'u' && !e) return html`<${RoomRoute} key=${`${b}/${d}`} courseId=${b} unitId=${d} />`;
  if (a === 'c' && c === 'a' && d) return html`<${ActivityPage} key=${d} courseId=${b} sectionId=${d} />`;
  if (a === 'c') return html`<${PathPage} key=${b} courseId=${b} />`;
  if (a === 'check') return html`<${CheckPage} key=${c} courseId=${b} topicId=${c} />`;
  if (a === 'more') return html`<${MorePage} key=${c} courseId=${b} topicId=${c} />`;
  if (a === 'practice' && b === 'start') return html`<${PracticeStart} key=${c} courseId=${c} />`;
  if (a === 'practice' && b === 'done') return html`<${DonePractice} key=${c} courseId=${c} />`;
  if (a === 'practice' && b === 'topic') return html`<${TopicPractice} key=${d} courseId=${c} topicId=${d} />`;
  if (a === 'practice' && b === 'one') return html`<${OnePage} key=${d} courseId=${c} topicId=${d} />`;
  if (a === 'practice' && b === 'left') return html`<${LeftPage} key=${d} courseId=${c} topicId=${d} />`;
  if (a === 'practice' && b === 'halfway') return html`<${HalfwayPage} key=${c} unit=${c} />`;
  if (a === 'practice' && b === 'repair') return html`<${RepairPage} key=${c} ref_=${decodeURIComponent(c || '')} />`;
  if (a === 'practice' && b && c === 'retry') return html`<${RetryPage} key=${b} id=${b} />`;
  if (a === 'practice' && b) return html`<${PracticePage} key=${b} id=${b} />`;
  if (a === 'review') return html`<${ReviewPage} />`;
  if (a === 'test' && b === 'start') return html`<${StartPaper} key=${c} obId=${decodeURIComponent(c || '')} />`;
  if (a === 'test') return html`<${TestPage} key=${b} attempt=${b} />`;
  if (a === 'analysis') return html`<${ResultPage} key=${`${b}/${c || ''}/${d || ''}`} attempt=${b} retry=${c === 'retry'} only=${d} />`;
  if (a === 'revision') return html`<${RevisionPage} obId=${decodeURIComponent(b || '')} />`;
  if (a === 'bank' && b && c && d) return html`<${BankPage} key=${r.join('/')} courseId=${b} sectionId=${c} setId=${d} mode=${['test', 'practice', 'retry', 'result'].includes(e) ? e : 'practice'} />`;
  if (a === 'library') return html`<${LibraryPage} key=${`${b || ''}/${c || ''}`} openId=${b === 'open' ? c : null} />`;
  if (a === 'explore') return html`<${ExplorePage} />`;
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
    if (a === 'dev' && b === 'kit') return html`<${StyleGuidePage} />`;
    if (a === 'dev' && b === 'run') return html`<${DevRunPage} />`;
    if (a === 'dev' && b === 'desk') return html`<${DeskPage} at=${c} trial=${d} />`;
    if (a === 'dev' && b === 'terminal') return html`<${DevTermPage} />`;
  }
  return html`<${Nowhere} />`;
}

const Missing = () => html`<${Nowhere} title="This course is not here">It may have been taken out of your courses, or it was never on this computer.</${Nowhere}>`;
function RoomRoute({ courseId, unitId }) {
  const { content, state } = useStore();
  if (!content.courses.courses[courseId]) return html`<${Missing} />`;
  const Room = viewOf('RoomView', state.settings);
  return html`<${Room} courseId=${courseId} unitId=${unitId} />`;
}
function LampRoute({ courseId, topicId }) {
  const { content, state } = useStore();
  if (!content.courses.courses[courseId]) return html`<${Missing} />`;
  const Done = viewOf('FinishedView', state.settings);
  return html`<${Done} courseId=${courseId} topicId=${topicId} />`;
}
function StreetRoute() {
  const { content, state } = useStore();
  const Street = viewOf('StreetView', state.settings);
  return html`<${Street} ids=${content.courses.ids} started=${startedCourses()} />`;
}

function App() {
  const r = useRoute();
  const { content, state } = useStore();
  // The course catalogue: asked when the app opens, then again every hour; the app on this computer reads the network
  // at most once a day and answers from its cache in between (bridge/catalog.mjs).
  useEffect(() => { loadCatalog(); const t = setInterval(() => loadCatalog(), 3600e3); return () => clearInterval(t); }, [state.settings.catalog_url || '']);
  useEffect(() => applyTheme(state.settings.theme), [state.settings.theme]);
  useLayoutEffect(() => applyLook(state.settings), [state.settings.look]);
  useLayoutEffect(() => { document.body.classList.toggle('house-page', isHousePage(r)); }, [r.join('/')]);
  // Plain mode is the quiet desk: no lamp glow and no motion anywhere (body-level, so it reaches the fixed chrome too).
  useEffect(() => { document.body.classList.toggle('plain-mode', !!state.settings.plain); }, [state.settings.plain]);
  // a new route starts at the top; then the page change (if any) may take its "after" picture
  useLayoutEffect(() => { window.scrollTo({ top: 0 }); routeCommitted(); }, [r.join('/')]);
  // which Python the course on screen gets (app/py-open.js)
  useEffect(() => { const c = courseOfRoute(r); if (content && c !== undefined) openCourse(content.courses, c); }, [r.join('/'), content]);
  if (!content) return null;
  return html`<${TopBar} route=${r} />${isDev() && html`<${MockBanner} />`}<div class=${cx('app-body', state.settings.plain && 'plain')}>${route(r)}</div>
    ${isDev() && html`<footer class="foot"><span>Adhyayan · dev mode</span><span>${DEV_MENU.map(([href, label]) => html`<a href=${href}>${label}</a> `)}</span></footer>`}
    <${QueueSignal} /><${TutorPanel} /><${SelectionToolbar} /><${TermPopover} /><${Notices} /><${DesktopWelcome} /><${AppUpdate} />`;
}

async function boot() {
  const root = document.getElementById('app');
  try {
    // Progress saved on this computer is reconciled before the first render; a slow local server never holds the page
    // up for more than a moment (the reconcile then lands when it is ready).
    const [content, courses] = await Promise.all([loadContent(), loadCourses(), Promise.race([connectDisk(), new Promise((r) => setTimeout(r, 2500))])]);
    content.courses = courses;
    setContent(content);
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
