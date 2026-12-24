import { html, useState, useRef, Md, cx, Icon, relTime, download } from '../lib.js';
import { useStore, setSetting, emit, exportProgress, importProgress, resetProgress, now, todayIndex } from '../store.js';
import { levelFor } from '../core/rules.js';
import { reviewAllowance } from '../core/model.js';
import { activeDays, dailyStreak } from '../core/streak.js';
import { evidenceState } from '../core/evidence.js';
import { handsOnOn } from '../core/sections.js';
import { startedCourses, go, nextFor } from '../learner.js';
import { nextLine } from './home.js';
import { TutorSettings } from './tutor-settings.js';
import { WorkerToggle } from './queue.js';
import { SheetsPage } from './sheets.js';
import { Ring, Modal } from './ui.js';
import { isDev } from '../dev.js';
import { LookSwitch } from '../looks/switch.js';
import { Button, Progress as ProgressBar, NavTabs, Card, Segmented, Switch, EmptyState, StateNode, Chip, Input } from './kit.js';
import { useDisk, openFolder } from '../disk.js';
import { BrowserCopyHow, AppVersionRow } from './desktop.js';
import { stageCourseFile, COURSE_FILE } from '../library-client.js';
import { DEFAULT_CATALOG, useCatalog, loadCatalog } from './catalog.js';

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

const RECEIPT = { review: 'Remembered', quiz: 'Quick check', redeem: 'Solved it alone', practiced: 'Topic practised', proof: 'Passed a lesson in a test', retained: 'Still remembered a week later', project: 'Project finished' };
export const plainReceipt = (r) => RECEIPT[r.kind] || 'Practice';

const TABS = [['courses', 'My courses'], ['progress', 'Progress'], ['notes', 'Notes and doubts'], ['problems', 'Problem list'], ['settings', 'Settings']];

export function YouPage({ tab, sub }) {
  const t = TABS.some(([id]) => id === tab) ? tab : 'courses';
  return html`<div class="page v2-page you-page" data-testid="you">
    <header class="v2-head"><h1 class="display">You</h1></header>
    <${NavTabs} class="you-tabs" label="You" value=${t} tabs=${TABS.map(([id, label]) => [id, label, `#/you/${id}`])} />
    <section class="you-body" data-testid=${`you-${t}`}>
      ${t === 'courses' && html`<${MyCourses} />`}
      ${t === 'progress' && html`<${Progress} />`}
      ${t === 'notes' && html`<${NotesAndDoubts} />`}
      ${t === 'problems' && html`<${SheetsPage} tab=${sub || 'problems'} base="#/you/problems" embedded />`}
      ${t === 'settings' && html`<${Settings} />`}
    </section>
  </div>`;
}

function MyCourses() {
  const { content, derived } = useStore();
  const ids = startedCourses();
  return html`<div class="stack">
    ${ids.length ? ids.map((id) => { const n = nextFor(id); return html`<article class="course-row" data-course=${id}>
      <div class="cr-main"><h3>${content.courses.courses[id].course.title}</h3><${ProgressLine} path=${n.path} /><span class="cr-next">${nextLine(n)}</span></div>
      <div class="btn-row cr-actions"><${Button} variant="ghost" href=${`#/c/${id}`} onClick=${(e) => { e.preventDefault(); go(id, `#/c/${id}`); }}><${Icon} name="map" size=${15} /> View path</${Button}>
        <${Button} href=${n.href} onClick=${(e) => { e.preventDefault(); go(id, n.href); }}>Continue <${Icon} name="arrow" size=${14} /></${Button}></div></article>`; })
      : html`<${EmptyState} title="No courses yet" action=${html`<${Button} variant="primary" href="#/">Find a course</${Button}>`}>Pick one on Home, or describe what you want to learn.</${EmptyState}>`}
    ${ids.length > 0 && html`<p><${Button} variant="ghost" href="#/"><${Icon} name="spark" size=${14} /> Learn something new</${Button}></p>`}
  </div>`;
}

export function ProgressLine({ path }) {
  const frac = path.total ? path.done / path.total : 0;
  return html`<div class="progress-line"><${ProgressBar} value=${frac} label=${`${path.done} of ${path.total} topics`} /><span class="small muted tnum">${path.done} of ${path.total} topics</span></div>`;
}

function topicTitle(derived, id) {
  for (const m of Object.values(derived.models)) if (m.info[id]) return m.info[id].title;
  return null;
}

function kcStatement(derived, kc) {
  for (const m of Object.values(derived.models)) for (const info of Object.values(m.info)) { const i = info.kcs.indexOf(kc); if (i >= 0) return info.kcStatements[i]; }
  return null;
}

function missed(events) {
  const by = {};
  for (const e of events) {
    if (!['graded', 'answer'].includes(e.type) || e.correct == null || !(e.kcs || []).length) continue;
    if (!e.correct) { const m = (by[e.kcs[0]] ||= { kc: e.kcs[0], topic: e.topic, count: 0 }); m.count++; m.last = e.ts ?? e.t; m.clean = 0; }
    else for (const k of e.kcs) if (by[k]) by[k].clean++;
  }
  return Object.values(by).filter((m) => m.clean < 2).sort((a, b) => b.last - a.last);
}

// The headline is what you can show for your work: topics studied, tests passed, recall due, topics still
// remembered. XP sits beside it, quieter, with its history (only verified work earns it). Plain mode is one switch.
export function learningTotals(derived, ids, dueOf = () => 0) {
  let studied = 0, passed = 0, remembered = 0, due = 0;
  for (const id of ids) {
    const m = derived.models[id];
    for (const t of Object.keys(m.info)) {
      const st = evidenceState(derived.E, t, m.info[t]);
      if (st !== 'new') studied++;
      if (['proven', 'partial', 'retained'].includes(st)) passed++;
      if (st === 'retained') remembered++;
    }
    due += dueOf(id);
  }
  return { studied, passed, remembered, due };
}

function Tile({ n, label, top, mark, href, cls, testid }) {
  const body = html`<span class="yh-top"><${StateNode} state=${mark} label=${false} />${top}</span><b class="yh-n">${n}</b><span class="yh-l">${label}</span>`;
  return html`<${Card} variant=${href ? 'interactive' : 'raised'} href=${href || undefined} class=${cx('yh-tile', cls)} data-testid=${testid}>${body}</${Card}>`;
}

const dayLabel = (t, today) => { const d = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }); };

export function PlainSwitch() {
  const { state } = useStore();
  const on = !!state.settings.plain;
  return html`<${Card} class="plain-card" data-testid="plain-switch"><div><b id="plain-label">Plain mode</b><span class="small muted">Hides XP, the streak and Diya, and stops the motion. Your progress is kept either way.</span></div>
    <${Switch} checked=${on} onChange=${(v) => setSetting('plain', v)} label="Plain mode" hideLabel /></${Card}>`;
}

function Progress() {
  const { derived, state, content } = useStore();
  const plain = !!state.settings.plain;
  const lv = levelFor(derived.xp);
  const streak = dailyStreak(activeDays(state.events), todayIndex());
  const ids = startedCourses();
  const nexts = Object.fromEntries(ids.map((id) => [id, nextFor(id)]));
  const tot = learningTotals(derived, ids, (id) => nexts[id].plan.items.find((x) => x.kind === 'review')?.kcs.length || 0);
  const ledger = [...derived.ledger].reverse().slice(0, 30);
  const days = [];
  for (const r of ledger) { const d = dayLabel(r.t, now()); if (!days.length || days[days.length - 1].d !== d) days.push({ d, rows: [] }); days[days.length - 1].rows.push(r); }
  const mistakes = missed(state.events).slice(0, 12);
  const label = (m) => kcStatement(derived, m.kc) || content.kc?.[m.kc]?.statement || topicTitle(derived, m.topic) || 'a recent question';
  return html`<div class="stack">
    <div class="you-hero" data-testid="you-hero">
      <${Tile} testid="stat-studied" n=${tot.studied} top="Studied" label="topics you have started" mark="new" />
      <${Tile} testid="stat-passed" n=${tot.passed} top="Tests passed" label="topics proven in a test" mark="done" />
      <${Tile} testid="stat-due" n=${tot.due} top="Recall due" label=${tot.due ? 'quick questions today' : 'nothing due today'} mark="review" href=${tot.due ? '#/review' : null} cls="due" />
      <${Tile} testid="stat-remembered" n=${tot.remembered} top="Remembered" label="topics still there a week later" mark="done" />
    </div>
    ${ids.length > 0 && html`<section><h3 class="you-section-h">By course</h3><div class="course-progress">${ids.map((id) => {
      const m = derived.models[id];
      const st = Object.keys(m.info).map((t) => evidenceState(derived.E, t, m.info[t]));
      const c = (xs) => st.filter((x) => xs.includes(x)).length;
      return html`<div class="cp-row" data-course=${id}><b>${m.title}</b><${Button} variant="quiet" class="small" href=${`#/c/${id}`}>View path</${Button}><${ProgressLine} path=${nexts[id].path} />
        <span class="cp-strip"><span><${StateNode} state="new" label=${false} />${c(['learning', 'practiced', 'partial', 'proven', 'retained', 'kept', 'claimed'])} learned</span><span><${StateNode} state="done" label=${false} />${c(['practiced', 'partial', 'proven', 'retained'])} checked by practice</span><span><${StateNode} state="done" label=${false} />${c(['proven', 'partial', 'retained'])} passed a test</span><span><${StateNode} state="done" label=${false} />${c(['retained'])} kept a week later</span></span></div>`;
    })}</div></section>`}
    <section><h3 class="you-section-h">Mistakes to revisit</h3>${mistakes.length ? html`<ul class="plain-list">${mistakes.map((m) => html`<li><span><span class="not-yet">Not yet:</span> <span data-content>${label(m)}</span></span><span class="small muted">${m.count}× · ${relTime(m.last, now())}</span></li>`)}</ul>` : html`<${EmptyState} compact mood="pleased">Nothing yet. Questions you miss land here until you get them right twice.</${EmptyState}>`}</section>
    ${plain ? html`<${PlainSwitch} />` : html`<section data-testid="xp-section"><h3 class="you-section-h">XP <span class="small muted">only checked work earns it: answers, tests, recall</span></h3>
      <div class="xp-panel">
        <div class="xp-sum"><${Ring} frac=${lv.into / lv.span} size=${64} stroke=${6}><b>${lv.level}</b></${Ring}><div><b>Level ${lv.level} · ${derived.xp.toLocaleString()} XP</b><span class="small muted" style="display:block">${lv.span - lv.into} XP to the next level · ${streak.days}-day streak, one missed day a week is covered</span></div></div>
        <div>${days.length ? days.map((g) => html`<p class="xp-day">${g.d}</p><ul class="plain-list xp-list">${g.rows.map((r) => html`<li><b>+${r.xp} XP</b><span>${plainReceipt(r)}${r.topic && topicTitle(derived, r.topic) ? html` · <span data-content>${topicTitle(derived, r.topic)}</span>` : ''}</span><span class="small muted">${relTime(r.t, now())}</span></li>`)}</ul>`) : html`<p class="small muted">XP comes from answering questions, not from reading.</p>`}</div>
      </div>
      <div class="xp-plain"><${PlainSwitch} /></div></section>`}
  </div>`;
}

// An empty list on the You pages (the kit's EmptyState, compact).
export function Empty({ text, mood = 'idle', title }) {
  useStore();
  return html`<${EmptyState} compact mood=${mood} title=${title}>${text}</${EmptyState}>`;
}

function NotesAndDoubts() {
  const { derived, state, now: t } = useStore();
  const doubts = [...derived.doubts].reverse();
  const notes = Object.entries(state.notes).sort((a, b) => b[1].t - a[1].t);
  return html`<div class="stack">
    <section><h3>Doubts</h3>${doubts.length ? html`<ul class="plain-list doubts">${doubts.map((d) => html`<li class=${cx('doubt-row', d.status)}>
      <div><b>${d.text || 'Explain the highlighted text'}</b><div class="small muted">${d.ctx?.beatTitle || d.ctx?.section || ''} · ${relTime(d.t, t)}${d.status === 'open' ? ' · open' : ' · resolved'}</div>
        <details><summary class="small">Answer</summary><div data-content><${Md} src=${d.answer || '_No answer yet._'} />${(d.turns || []).map((x) => html`<p class="small"><b>Follow-up:</b> ${x.q}</p><${Md} src=${x.a || '_No answer yet._'} />`)}</div></details></div>
      ${d.status === 'open' && html`<${Button} variant="ghost" size="sm" onClick=${() => emit('doubt_resolve', { doubt: d.id, by: 'self', topic: d.topic })}>Mark resolved</${Button}>`}</li>`)}</ul>` : html`<${Empty} text="Stuck on something? Use Ask Diya in any lesson. Every question you ask is kept here." />`}</section>
    <section><h3>Notes</h3>${notes.length ? html`<ul class="plain-list">${notes.map(([, n]) => html`<li class="note-row"><div><div class="small muted">${n.title || ''} · ${relTime(n.t, t)}</div><div data-content><${Md} src=${n.text} /></div></div></li>`)}</ul>` : html`<${Empty} text="Highlight any sentence in a lesson and choose Note to keep it here." />`}</section>
  </div>`;
}

const DAILY = [[30, '30 min'], [60, '1 h'], [90, '90 min'], [120, '2 h']];

function Settings() {
  const { state, derived } = useStore();
  const s = state.settings;
  const setDaily = (id, x) => setSetting('budgets', { ...(s.budgets || {}), [id]: { ...(s.budgets?.[id] || {}), daily_min: x, review_min: reviewAllowance(x) } });
  return html`<div class="stack settings-v2" data-testid="settings">
    <${PlainSwitch} />
    <div class="set-row" data-testid="look-setting"><div><b>Look</b><span class="small muted">House: the course as a house lit lesson by lesson. Code: the course as a program, line by line. The same app either way.</span></div><${LookSwitch} at="set" /></div>
    <div class="set-row"><div><b>Theme</b><span class="small muted">Light, dark, or follow your system</span></div><${Segmented} label="Theme" value=${s.theme} onChange=${(th) => { setSetting('theme', th); applyTheme(th); }} options=${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} /></div>
    ${startedCourses().map((id) => { const D = derived.models[id].budget.D; return html`<div class="set-row" data-testid="daily-time"><div><b>Time per day</b><span class="small muted">${derived.models[id].title}</span></div><${Segmented} label=${`Time per day for ${derived.models[id].title}`} value=${D} onChange=${(x) => setDaily(id, x)} options=${DAILY} /></div>`; })}
    ${startedCourses().map((id) => { const on = handsOnOn(s, id); return html`<div class="set-row" data-testid="handson-switch" data-course=${id}><div><b>Hands-on tasks</b><span class="small muted">${derived.models[id].title}: short tasks to write code, explain or design. Off hides them from Next and folds them on the path.</span></div><${Switch} checked=${on} onChange=${(v) => setSetting('handson', { ...(s.handson || {}), [id]: v })} label=${`Hands-on tasks for ${derived.models[id].title}`} hideLabel /></div>`; })}
    <${TutorSettings} />
    <${Backup} />
    <${AppVersionRow} />
    <${Advanced} />
    ${isDev() && html`<div class="set-group dev-only"><div class="kicker">Dev</div><div class="set-row"><${WorkerToggle} compact /></div>
      <div class="set-row"><div><b>Demo clock</b><span class="small muted">Jump ahead to see reviews and tests come due.</span></div><div class="btn-row"><${Chip}>${s.clock_offset_days ? `+${s.clock_offset_days} days` : 'real time'}</${Chip}><${Button} size="sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 1)}>+1 day</${Button}><${Button} size="sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 7)}>+7 days</${Button}><${Button} variant="ghost" size="sm" onClick=${() => setSetting('clock_offset_days', 0)}>Reset</${Button}></div></div></div>`}
  </div>`;
}

// Settings → Advanced: where the course catalogue is read from (empty: the published one), and installing a course
// from a file (for a course file someone gave you, or no internet). Neither is needed to get courses.
const okSource = (v) => !v || /^https:\/\/\S+$/i.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(v);
function Advanced() {
  const { state } = useStore();
  const { cat } = useCatalog();
  const saved = String(state.settings.catalog_url || '');
  const [v, setV] = useState(saved);
  const [msg, setMsg] = useState('');
  const [fileMsg, setFileMsg] = useState('');
  const fileRef = useRef();
  const save = (e) => {
    e.preventDefault();
    const x = v.trim();
    if (!okSource(x)) { setMsg('Use an address that starts with https://'); return; }
    setSetting('catalog_url', x);
    setMsg(x ? 'Saved. Courses come from this address now.' : 'Saved. Courses come from the usual catalogue.');
    setTimeout(() => loadCatalog({ force: true }), 0);
  };
  const reset = () => { setV(''); setSetting('catalog_url', ''); setMsg('Back to the usual catalogue.'); setTimeout(() => loadCatalog({ force: true }), 0); };
  const pick = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFileMsg('');
    if (!COURSE_FILE.test(f.name)) { setFileMsg('That is not an Adhyayan course file (it ends in .adhy).'); return; }
    try { location.hash = `#/library/open/${(await stageCourseFile(f)).id}`; } catch (err) { setFileMsg(err.code === 'offline' ? 'Installing a file needs the Adhyayan app on this computer.' : `That file can’t be installed: ${err.message}`); }
  };
  return html`<details class="set-group advanced" data-testid="advanced"><summary class="kicker">Advanced</summary>
    <form class="adv-row" data-testid="catalog-source" onSubmit=${save}><b>Course catalogue</b>
      <p class="small muted">Where Adhyayan finds courses to get and their updates. Leave it empty for the usual one.</p>
      <div class="goal-row"><${Input} class="lib-source-input" type="url" inputmode="url" aria-label="Course catalogue address" placeholder=${cat?.defaultUrl || DEFAULT_CATALOG} value=${v} data-testid="catalog-source-input" onInput=${(e) => { setV(e.target.value); setMsg(''); }} />
        <${Button} type="submit" data-testid="catalog-source-save" disabled=${v.trim() === saved}>Save</${Button}>${saved && html`<${Button} variant="ghost" data-testid="catalog-source-reset" onClick=${reset}>Use the usual one</${Button}>`}</div>
      ${msg && html`<p class="small" role="status" data-testid="catalog-source-msg">${msg}</p>`}
    </form>
    <div class="adv-row" data-testid="install-file"><b>Install from a file</b>
      <p class="small muted">For a course file (.adhy) someone gave you, or when there is no internet. You see what it holds before anything is installed.</p>
      <div class="btn-row"><${Button} size="sm" icon="upload" data-testid="install-file-pick" onClick=${() => fileRef.current.click()}>Choose a course file</${Button}></div>
      <input type="file" accept=".adhy,application/x-adhyayan-course" ref=${fileRef} style="display:none" data-testid="install-file-input" onChange=${pick} />
      ${fileMsg && html`<p class="small" role="status" data-testid="install-file-msg">${fileMsg}</p>`}
    </div>
  </details>`;
}

// Where the progress files are, when the local app saves them (app/disk.js); else the browser-only line.
function SavedHere() {
  const disk = useDisk();
  const [copied, setCopied] = useState('');
  const [opened, setOpened] = useState('');
  if (!disk.on) return html`<p class="small muted" data-testid="saved-in-browser">Your progress lives in this browser. Save a copy to move it or keep it safe.</p>`;
  const path = disk.info?.me;
  const copy = async () => {
    try { await navigator.clipboard.writeText(path); setCopied('Copied.'); } catch { setCopied('Select the folder name above and copy it.'); }
  };
  const open = async () => setOpened((await openFolder('me')) ? '' : 'The folder could not be opened from here. Copy its name instead.');
  const state = { saving: 'Saving…', offline: 'Not saved yet: the app on this computer is not answering. Your progress is safe in this browser meanwhile.', error: 'The last change could not be saved to this computer. It is safe in this browser and will be tried again.' }[disk.status];
  return html`<div class="saved-here" data-testid="saved-on-disk">
    <p class="small">Your progress is saved on this computer, and kept in this browser too. A copy from each of the last ${disk.info?.keep || 14} days is kept in the backups folder.</p>
    ${path && html`<div class="saved-path"><code data-testid="progress-folder">${path}</code></div>`}
    <div class="btn-row">
      <${Button} size="sm" onClick=${open} disabled=${!path} data-testid="open-folder"><${Icon} name="folder" size=${14} /> Open folder</${Button}>
      <${Button} size="sm" variant="ghost" onClick=${copy} disabled=${!path} data-testid="copy-path"><${Icon} name="copy" size=${14} /> Copy path</${Button}>
      ${(copied || opened) && html`<span class="small muted" role="status">${opened || copied}</span>`}
    </div>
    ${state && html`<p class="small muted" role="status" data-testid="disk-status">${state}</p>`}
  </div>`;
}

function Backup() {
  const disk = useDisk();
  const fileRef = useRef();
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const doImport = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { importProgress(await f.text()); setMsg('Progress restored from the file.'); } catch (err) { setMsg(`That file could not be read: ${err.message}`); }
    e.target.value = '';
  };
  return html`<div class="set-group" data-testid="backup"><div class="kicker">Back up my progress</div>
    <${SavedHere} />
    <${BrowserCopyHow} />
    <div class="btn-row"><${Button} onClick=${() => download(`adhyayan-progress-${new Date().toISOString().slice(0, 10)}.json`, exportProgress())}><${Icon} name="download" size=${14} /> Save a copy</${Button}>
      <${Button} variant="ghost" onClick=${() => fileRef.current.click()}><${Icon} name="upload" size=${14} /> Restore from a file</${Button}>
      <input type="file" accept="application/json,.json" ref=${fileRef} style="display:none" data-testid="restore-file" onChange=${doImport} />
      <${Button} variant="ghost" class="danger" onClick=${() => setConfirm(true)}>Start over</${Button}></div>
    ${msg && html`<p class="small">${msg}</p>`}
    ${confirm && html`<${Modal} title="Start over?" onClose=${() => setConfirm(false)}><p>${disk.on ? 'This clears your courses, answers and notes in this browser and on this computer. A copy of them is kept in the backups folder.' : 'This clears your courses, answers and notes in this browser. Save a copy first if you want to keep them.'}</p><div class="btn-row"><${Button} variant="danger" onClick=${() => { resetProgress(); setConfirm(false); setMsg('Everything was cleared.'); }}>Start over</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Cancel</${Button}></div></${Modal}>`}
  </div>`;
}
