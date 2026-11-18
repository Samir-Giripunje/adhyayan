import { html, render, useState, useEffect, useRef, cx, Icon } from './lib.js';
import { loadContent } from './content.js';
import { setContent, useStore, setSetting, onCelebrate, getState, flush, activeCourse } from './store.js';
import { levelFor, weekly, LAYER_META } from './core/rules.js';
import { EVIDENCE_TEXT } from './core/evidence.js';
import { reviewAllowance } from './core/model.js';
import { WEEKDAYS } from './core/cal.js';
import { TodayPage } from './views/today.js';
import { MapPage } from './views/map.js';
import { TopicPage } from './views/lesson.js';
import { PracticePage, ReviewPage, LabPage } from './views/practice.js';
import { StartPaper, ExamHall, AnalysisPage, RevisionPage } from './views/exam.js';
import { NotebookPage } from './views/notebook.js';
import { TutorPanel, SelectionToolbar, termPopoverHandler } from './views/tutor.js';
import { Modal, Ring } from './views/ui.js';
import { loadCourses } from './course-loader.js';
import { CoursesPage, CourseMapPage } from './views/course.js';
import { UnitPage } from './views/unit.js';
import { LessonPage } from './views/topic.js';
import { KindsPage } from './views/kinds.js';
import { IntakePage, ForkPage, SketchPage, PlacementPage } from './views/intake.js';
import { SheetsPage } from './views/sheets.js';
import { QueuePage, QueueChip, WorkerToggle } from './views/queue.js';

function useRoute() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => { const f = () => setH(location.hash || '#/'); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean);
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

function Logo() {
  return html`<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="8" class="logo-bg" />
    <path d="M8 10h16" class="st st1" /><path d="M8 14h16" class="st st2" /><path d="M8 18h16" class="st st3" /><path d="M8 22h16" class="st st4" /></svg>`;
}

function MockBanner() {
  return html`<div class="mock-banner" role="note" data-testid="mock-banner"><b>MOCK</b><span>Prototype: evidence lives in this browser (localStorage), sealing is exposure-tracked only, and tutor answers and interview judging are mocked. Authoritative proof needs the engine's Referee.</span></div>`;
}

function Header({ route }) {
  const { derived, state, content, now: t } = useStore();
  const [settings, setSettings] = useState(false);
  const lv = levelFor(derived.xp);
  const wk = weekly(derived, t, state.settings.weekly_target);
  const at = route[0] || 'today';
  const nav = [['today', 'Today', '#/', 'home'], ['c', 'Course', '#/c', 'map'], ['practice', 'Abhyas', '#/practice', 'sheet', 'Practice (Abhyas)'], ['sheets', 'Sheets', '#/sheets', 'layers', 'Curated problems: tracker and revisits'], ['kinds', 'Items', '#/kinds', 'target'], ['notebook', 'Notebook', '#/notebook/doubts', 'book']];
  const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
  return html`<header class="topbar">
    <a class="brand" href="#/" aria-label="Adhyayan"><${Logo} /><span>Adhyayan</span><small class="wordmark-deva" lang="hi">अध्ययन</small></a>
    <nav class="mainnav">${nav.map(([id, label, href, icon, title]) => html`<a class=${cx(at === id || (id === 'practice' && ['review', 'dpp'].includes(at)) || (id === 'today' && ['test', 'analysis', 'revision'].includes(at)) ? 'on' : '')} href=${href} title=${title || label}><${Icon} name=${icon} size=${16} /><span>${label}</span></a>`)}</nav>
    <div class="top-right">
      <${QueueChip} />
      ${state.settings.clock_offset_days ? html`<button class="chip warn" onClick=${() => setSettings(true)} title="Demo clock is ahead of real time"><${Icon} name="clock" size=${12} /> +${state.settings.clock_offset_days}d</button>` : null}
      ${!state.settings.plain && html`<a class="week-mini" href="#/" title=${`${wk.thisWeek}/${wk.target} study days this week · ${wk.streak}-week streak`}>${wk.days.map((d) => html`<i class=${cx(d.active && 'on', d.today && 'today')}></i>`)}<span>${wk.streak}w</span></a>
      <a class="lv-pill" href="#/" title=${`${derived.xp} XP · ${lv.span - lv.into} to next level`}><${Ring} frac=${lv.into / lv.span} size=${26} stroke=${3}><b>${lv.level}</b></${Ring}><span>${derived.xp.toLocaleString()} XP</span></a>`}
      <button class="icon-btn" aria-label="toggle theme" onClick=${() => { const next = dark ? 'light' : 'dark'; setSetting('theme', next); applyTheme(next); }}><${Icon} name=${dark ? 'sun' : 'moon'} /></button>
      <button class="icon-btn" aria-label="settings" onClick=${() => setSettings(true)}><${Icon} name="gear" /></button>
    </div>
    ${settings && html`<${Settings} onClose=${() => setSettings(false)} />`}
  </header>`;
}

function Settings({ onClose }) {
  const { state } = useStore();
  const s = state.settings;
  return html`<${Modal} title="Settings" onClose=${onClose}>
    <div class="settings">
      <div class="set-row"><div><b>Theme</b><span class="small muted">Light, dark, or follow the system</span></div><div class="seg">${['system', 'light', 'dark'].map((th) => html`<button class=${cx('seg-btn', s.theme === th && 'on')} onClick=${() => { setSetting('theme', th); applyTheme(th); }}>${th}</button>`)}</div></div>
      <div class="set-row"><div><b>Plain mode</b><span class="small muted">Hide XP, levels, streaks and celebrations. Evidence and recall stay.</span></div><label class="switch"><input type="checkbox" checked=${s.plain} onChange=${(e) => setSetting('plain', e.target.checked)} /><span></span></label></div>
      <div class="set-row"><div><b>Weekly target</b><span class="small muted">Study days per week that count toward your streak</span></div><div class="seg">${[3, 4, 5, 6, 7].map((n) => html`<button class=${cx('seg-btn', s.weekly_target === n && 'on')} onClick=${() => setSetting('weekly_target', n)}>${n}</button>`)}</div></div>
      <div class="set-row"><div><b>AI tutor</b><span class="small muted">Your own subscription via a local bridge. <b>Mocked in this prototype.</b></span></div><div class="seg">${[['claude-code', 'Claude Code'], ['codex', 'Codex']].map(([k, l]) => html`<button class=${cx('seg-btn', s.tutor === k && 'on')} onClick=${() => setSetting('tutor', k)}>${l}</button>`)}</div></div>
      <div class="set-row" data-testid="settings-worker"><${WorkerToggle} compact /></div>
      <${BudgetSettings} />
      <div class="set-row demo"><div><b>Demo clock</b><span class="small muted">For evaluating the prototype: jump ahead to see memory fade, reviews come due, proof checks unlock and redemptions open.</span></div>
        <div class="btn-row"><span class="chip">${s.clock_offset_days ? `+${s.clock_offset_days} days` : 'real time'}</span><button class="btn sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 1)}>+1 day</button><button class="btn sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 7)}>+7 days</button><button class="btn ghost sm" onClick=${() => setSetting('clock_offset_days', 0)}>Reset</button></div></div>
    </div>
  </${Modal}>`;
}

function BudgetSettings() {
  const { state, derived } = useStore();
  const id = activeCourse();
  const m = derived.models[id];
  if (!m) return null;
  const b = state.settings.budgets?.[id] || {};
  const D = b.daily_min ?? m.budget.D;
  const days = b.days ?? WEEKDAYS.filter((_, i) => m.budget.study.has(i));
  const R = b.review_min ?? reviewAllowance(D);
  const s = b.test_share ?? m.budget.s;
  const slot = b.weekly_slot ?? WEEKDAYS[m.budget.slot];
  const save = (patch) => setSetting('budgets', { ...(state.settings.budgets || {}), [id]: { daily_min: D, days, test_share: s, weekly_slot: slot, ...(b.review_min != null ? { review_min: b.review_min } : {}), ...patch } });
  const maxR = Math.max(15, Math.floor(D / 2));
  return html`<div class="set-group" data-testid="budget-settings"><div class="kicker">Study budget · ${m.title}</div>
    <div class="set-row"><div><b>Daily budget D</b><span class="small muted">Minutes a study day, over any sittings. Today can change it for one day.</span></div><div class="seg">${[30, 60, 90, 120, 180].map((x) => html`<button class=${cx('seg-btn', D === x && 'on')} onClick=${() => save({ daily_min: x, ...(b.review_min != null ? { review_min: Math.min(Math.max(15, Math.floor(x / 2)), Math.max(15, b.review_min)) } : {}) })}>${x}</button>`)}</div></div>
    <div class="set-row"><div><b>Study days</b><span class="small muted">${Math.round((D * days.length) / 6) / 10} h a week, shown, never capped</span></div><div class="days-pick">${WEEKDAYS.map((w) => html`<button class=${cx('chip', days.includes(w) && 'on')} onClick=${() => { const next = days.includes(w) ? days.filter((x) => x !== w) : WEEKDAYS.filter((x) => x === w || days.includes(x)); if (next.length) save({ days: next, weekly_slot: next.includes(slot) ? slot : next[next.length - 1] }); }}>${w}</button>`)}</div></div>
    <div class="set-row"><div><b>Review allowance R</b><span class="small muted">Default max(15, 25% of D) = ${reviewAllowance(D)}; 15 … ${maxR}. Review more stays opt-in.</span></div><div class="seg">${[...new Set([15, reviewAllowance(D), maxR])].sort((x, y) => x - y).map((x) => html`<button class=${cx('seg-btn', R === x && 'on')} onClick=${() => save({ review_min: x })}>${x}</button>`)}</div></div>
    <div class="set-row"><div><b>Test share s</b><span class="small muted">Of studied minutes, trailing 14 days. A lower share leaves more hands-on time and a slower forecast.</span></div><div class="seg">${[0.3, 0.35, 0.4].map((x) => html`<button class=${cx('seg-btn', Math.abs(s - x) < 1e-9 && 'on')} onClick=${() => save({ test_share: x })}>${Math.round(x * 100)}%</button>`)}</div></div>
    <div class="set-row"><div><b>Weekly slot</b><span class="small muted">The day that carries this week's test.</span></div><div class="days-pick">${days.map((w) => html`<button class=${cx('chip', slot === w && 'on')} onClick=${() => save({ weekly_slot: w })}>${w}</button>`)}</div></div>
  </div>`;
}

function Celebrations() {
  const { content } = useStore();
  const [toasts, setToasts] = useState([]);
  const [big, setBig] = useState(null);
  const canvasRef = useRef();
  const pend = useRef({ lines: [], timer: null });
  useEffect(() => onCelebrate((p) => {
    const plain = getState().settings.plain;
    const add = (tst) => { const id = Math.random(); setToasts((x) => [...x.slice(-3), { ...tst, id }]); setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), tst.ms || 3600); };
    if (!plain && p.receipts.length) {
      pend.current.lines.push(...p.receipts);
      clearTimeout(pend.current.timer);
      pend.current.timer = setTimeout(() => {
        const lines = pend.current.lines; pend.current.lines = [];
        const total = lines.reduce((s, l) => s + l.xp, 0);
        add({ kind: 'xp', lines: lines.length > 4 ? [...lines.slice(0, 3), { xp: total - lines.slice(0, 3).reduce((s, l) => s + l.xp, 0), label: `${lines.length - 3} more items` }] : lines, total: lines.length > 1 ? total : null });
      }, 220);
    }
    for (const m of p.milestones) if (!plain && !m.id.startsWith('practiced:')) add({ kind: 'ms', text: m.label, ms: 4500 });
    if (p.layerCleared) add({ kind: 'layer', text: `${LAYER_META[p.layerCleared].name} cleared`, ms: 4200 });
    const evd = p.evidence[0];
    if (evd || (p.levelUp && !plain)) {
      const id = Math.random();
      setBig({ id, level: plain ? null : p.levelUp, evidence: evd });
      if (!evd) setTimeout(() => setBig((b) => (b && b.id === id ? null : b)), 3800);
      if (!plain && !matchMedia('(prefers-reduced-motion: reduce)').matches) confetti(canvasRef.current);
    }
  }), []);
  return html`<div class="toasts" aria-live="polite">${toasts.map((tst) => html`<div class=${cx('toast', tst.kind)}>
      ${tst.kind === 'xp' ? html`<div class="receipt">${tst.lines.map((l) => html`<div class="rl"><b>+${l.xp}</b><span>${l.label}</span></div>`)}${tst.total && html`<div class="rl total"><b>+${tst.total}</b><span>verified work, this batch</span></div>`}</div>` : html`<${Icon} name=${tst.kind === 'layer' ? 'layers' : 'trophy'} /><span>${tst.text}</span>`}
    </div>`)}</div>
    <canvas class="confetti" ref=${canvasRef}></canvas>
    ${big && html`<div class="big-celebrate" onClick=${() => setBig(null)}>
      <div class="big-card" onClick=${(e) => e.stopPropagation()}>
        ${big.evidence && html`<div class="big-ev"><span class=${`badge ev-${big.evidence.kind} lg`}>${EVIDENCE_TEXT[big.evidence.kind]}</span><h2 class="display">${content.courses.atlas.topics[big.evidence.topic]?.title || content.topics[big.evidence.topic]?.title}</h2><p>${big.evidence.kind === 'practiced' ? 'Exit ticket passed and your Session Set first attempts hold up. On a later day, its unit test can make it Proven.' : big.evidence.kind === 'partial' ? 'Its prediction contract passed on unseen items. The Lab check on its held-out code item completes it.' : big.evidence.kind === 'proven' ? 'Unseen items, a later day, no help, the full contract. This one is really yours now.' : big.evidence.kind === 'kept' ? 'Your placement claim survived its audit item.' : 'A week or more later, in new contexts, and still there. That is retention.'}</p></div>`}
        ${big.level && html`<div class="big-lv"><span class="small muted">level up</span><div class="lv-num">${big.level}</div><p class="small muted">Levels count verified work and never go down. The Map shows what you still remember.</p></div>`}
        <button class="btn primary" onClick=${() => setBig(null)}>Keep going</button>
      </div>
    </div>`}`;
}

function confetti(cv) {
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const cs = getComputedStyle(document.documentElement);
  const colors = ['--l1', '--l2', '--l3', '--l4', '--l5', '--l6'].map((v) => cs.getPropertyValue(v).trim());
  const parts = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 4, r: Math.random() * 6 + 3, c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3 }));
  let frame = 0;
  const step = () => {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.32; p.vx *= 0.99; p.a += p.va; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
    if (frame++ < 150) requestAnimationFrame(step); else g.clearRect(0, 0, innerWidth, innerHeight);
  };
  step();
}

function App() {
  const route = useRoute();
  const { content, state } = useStore();
  useEffect(() => applyTheme(state.settings.theme), []);
  if (!content) return null;
  const [a, b, c] = route;
  let page;
  if (!a) page = html`<${TodayPage} />`;
  else if (a === 'map') page = html`<${MapPage} />`;
  else if (a === 'c' && !b) page = html`<${CoursesPage} />`;
  else if (a === 'c' && c === 'u' && route[4] === 'lab') page = html`<${LabPage} key=${route[3]} courseId=${b} unitId=${route[3]} />`;
  else if (a === 'c' && c === 'u') page = html`<${UnitPage} key=${route[3]} courseId=${b} unitId=${route[3]} />`;
  else if (a === 'c' && c === 't') page = html`<${LessonPage} key=${route[3]} courseId=${b} topicId=${route[3]} />`;
  else if (a === 'c') page = html`<${CourseMapPage} key=${b} courseId=${b} />`;
  else if (a === 'new' && b === 'fork') page = html`<${ForkPage} key=${c} id=${c} />`;
  else if (a === 'new') page = html`<${IntakePage} />`;
  else if (a === 'sketch') page = html`<${SketchPage} key=${b} id=${b} />`;
  else if (a === 'placement') page = html`<${PlacementPage} key=${b} courseId=${b} />`;
  else if (a === 'sheets') page = html`<${SheetsPage} key=${b || 'problems'} tab=${b || 'problems'} />`;
  else if (a === 'kinds') page = html`<${KindsPage} />`;
  else if (a === 'queue') page = html`<${QueuePage} />`;
  else if (a === 't') page = html`<${TopicPage} topicId=${b || content.primary} layer=${c || 'basics'} />`;
  else if (a === 'practice' || a === 'dpp') page = html`<${PracticePage} key=${route.join('/')} sub=${a === 'dpp' ? null : b} arg=${c} />`;
  else if (a === 'review') page = html`<${ReviewPage} />`;
  else if (a === 'test' && b === 'start') page = html`<${StartPaper} key=${c} obId=${decodeURIComponent(c || '')} />`;
  else if (a === 'test') page = html`<${ExamHall} key=${b} attempt=${b} />`;
  else if (a === 'analysis') page = html`<${AnalysisPage} key=${b} attempt=${b} />`;
  else if (a === 'revision') page = html`<${RevisionPage} obId=${decodeURIComponent(b || '')} />`;
  else if (a === 'proof') page = html`<div class="page narrow"><div class="empty"><h4>Proof checks moved</h4><p>Proof now comes from unit tests in the exam hall, the study day after a unit's topics are Practiced. <a href="#/">Today</a> schedules them.</p></div></div>`;
  else if (a === 'notebook') page = html`<${NotebookPage} tab=${b || 'doubts'} />`;
  else page = html`<div class="page"><p>Not found. <a href="#/">Go to Today</a></p></div>`;
  return html`<${Header} route=${route} /><${MockBanner} /><div class=${cx('app-body', state.settings.plain && 'plain')}>${page}</div>
    <footer class="foot"><span>Adhyayan prototype · local-first · sample content: ${content.topics[content.primary]?.title}</span><span>Tutor responses are <b>mocked</b> · <a href="#/kinds">item kinds</a> · <a href="#/notebook/contract">swarm contract</a></span></footer>
    <${TutorPanel} /><${SelectionToolbar} /><${Celebrations} />`;
}

async function boot() {
  const root = document.getElementById('app');
  try {
    const [content, courses] = await Promise.all([loadContent(), loadCourses()]);
    content.courses = courses;
    setContent(content);
    termPopoverHandler();
    render(html`<${App} />`, root);
  } catch (e) {
    root.innerHTML = `<div class="boot-error"><h2>Couldn't load the course files</h2><p>${String(e.message || e)}</p><p>Run <code>python3 -m http.server 8000</code> in the prototype folder and open <a href="http://localhost:8000">http://localhost:8000</a>. Browsers block <code>fetch()</code> from <code>file://</code>.</p></div>`;
    console.error(e);
  }
}
window.addEventListener('pagehide', flush);
boot();
