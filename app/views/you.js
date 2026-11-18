import { html, useState, useRef, Md, cx, Icon, relTime, download } from '../lib.js';
import { useStore, setSetting, emit, exportProgress, importProgress, resetProgress, now, todayIndex } from '../store.js';
import { levelFor } from '../core/rules.js';
import { reviewAllowance } from '../core/model.js';
import { activeDays, dailyStreak } from '../core/streak.js';
import { evidenceState } from '../core/evidence.js';
import { coursePath } from '../core/next.js';
import { startedCourses, go } from '../learner.js';
import { TutorSettings } from './tutor-settings.js';
import { WorkerToggle } from './queue.js';
import { SheetsPage } from './sheets.js';
import { Ring, Modal } from './ui.js';
import { isDev } from '../dev.js';

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

const RECEIPT = { review: 'Remembered', quiz: 'Quick check', redeem: 'Solved it alone', practiced: 'Practice done', proof: 'Test passed', retained: 'Still remembered a week later' };
export const plainReceipt = (r) => RECEIPT[r.kind] || 'Practice';

const TABS = [['courses', 'My courses'], ['progress', 'Progress'], ['notes', 'Notes and doubts'], ['problems', 'Problem list'], ['settings', 'Settings']];

export function YouPage({ tab, sub }) {
  const t = TABS.some(([id]) => id === tab) ? tab : 'courses';
  return html`<div class="page v2-page you-page" data-testid="you">
    <header class="v2-head"><h1 class="display">You</h1></header>
    <nav class="you-tabs" aria-label="You">${TABS.map(([id, label]) => html`<a class=${cx(id === t && 'on')} href=${`#/you/${id}`} aria-current=${id === t ? 'page' : null}>${label}</a>`)}</nav>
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
    ${ids.length ? ids.map((id) => html`<article class="course-row" data-course=${id}>
      <div class="cr-main"><h3>${content.courses.courses[id].course.title}</h3><${ProgressLine} path=${coursePath(derived.models[id], derived.E)} /></div>
      <a class="btn" href=${`#/c/${id}`} onClick=${(e) => { e.preventDefault(); go(id, `#/c/${id}`); }}>Open</a></article>`)
      : html`<p class="muted">No courses yet.</p>`}
    <p><a class="btn ghost" href="#/"><${Icon} name="spark" size=${14} /> Learn something new</a></p>
  </div>`;
}

export function ProgressLine({ path }) {
  const frac = path.total ? path.done / path.total : 0;
  return html`<div class="progress-line"><span class="pbar" aria-hidden="true"><i style=${`width:${Math.round(frac * 100)}%`}></i></span><span class="small muted">${path.done} of ${path.total} topics</span></div>`;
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

function Progress() {
  const { derived, state, content } = useStore();
  const lv = levelFor(derived.xp);
  const streak = dailyStreak(activeDays(state.events), todayIndex());
  const ledger = [...derived.ledger].reverse().slice(0, 30);
  const mistakes = missed(state.events).slice(0, 12);
  const label = (m) => kcStatement(derived, m.kc) || content.kc?.[m.kc]?.statement || topicTitle(derived, m.topic) || 'a recent question';
  return html`<div class="stack">
    <div class="you-stats">
      <div class="stat"><${Ring} frac=${lv.into / lv.span} size=${64} stroke=${6}><b>${lv.level}</b></${Ring}><div><b>Level ${lv.level}</b><span class="small muted">${derived.xp.toLocaleString()} XP · ${lv.span - lv.into} to the next level</span></div></div>
      <div class="stat"><span class="big-emoji" aria-hidden="true">🔥</span><div><b>${streak.days}-day streak</b><span class="small muted">One missed day a week is covered for you.</span></div></div>
    </div>
    <section><h3>Mastery</h3>${startedCourses().map((id) => { const m = derived.models[id]; const p = coursePath(m, derived.E); const st = Object.keys(m.info).map((t) => evidenceState(derived.E, t, m.info[t])); return html`<div class="mastery-row"><b>${m.title}</b><${ProgressLine} path=${p} /><span class="small muted">${st.filter((s) => ['proven', 'partial', 'retained'].includes(s)).length} passed a test · ${st.filter((s) => s === 'retained').length} still remembered a week later</span></div>`; })}</section>
    <section><h3>Mistakes to revisit</h3>${mistakes.length ? html`<ul class="plain-list">${mistakes.map((m) => html`<li><span>Shaky on: ${label(m)}</span><span class="small muted">${m.count}× · ${relTime(m.last, now())}</span></li>`)}</ul>` : html`<p class="small muted">Nothing yet. Questions you miss land here until you get them right twice.</p>`}</section>
    <section><h3>XP history</h3>${ledger.length ? html`<ul class="plain-list xp-list">${ledger.map((r) => html`<li><b>+${r.xp}</b><span>${plainReceipt(r)}${r.topic && topicTitle(derived, r.topic) ? ` · ${topicTitle(derived, r.topic)}` : ''}</span><span class="small muted">${relTime(r.t, now())}</span></li>`)}</ul>` : html`<p class="small muted">XP comes from answering questions, not from reading.</p>`}</section>
  </div>`;
}

function NotesAndDoubts() {
  const { derived, state, now: t } = useStore();
  const doubts = [...derived.doubts].reverse();
  const notes = Object.entries(state.notes).sort((a, b) => b[1].t - a[1].t);
  return html`<div class="stack">
    <section><h3>Doubts</h3>${doubts.length ? html`<ul class="plain-list doubts">${doubts.map((d) => html`<li class=${cx('doubt-row', d.status)}>
      <div><b>${d.text || 'Explain the highlighted text'}</b><div class="small muted">${d.ctx?.beatTitle || d.ctx?.section || ''} · ${relTime(d.t, t)}${d.status === 'open' ? ' · open' : ' · resolved'}</div>
        <details><summary class="small">Answer</summary><div data-content><${Md} src=${d.answer || '_No answer yet._'} />${(d.turns || []).map((x) => html`<p class="small"><b>Follow-up:</b> ${x.q}</p><${Md} src=${x.a || '_No answer yet._'} />`)}</div></details></div>
      ${d.status === 'open' && html`<button class="btn ghost sm" onClick=${() => emit('doubt_resolve', { doubt: d.id, by: 'self', topic: d.topic })}>Mark resolved</button>`}</li>`)}</ul>` : html`<p class="small muted">Stuck on something? Use “Raise a doubt” at the bottom right of any lesson.</p>`}</section>
    <section><h3>Notes</h3>${notes.length ? html`<ul class="plain-list">${notes.map(([, n]) => html`<li class="note-row"><div><div class="small muted">${n.title || ''} · ${relTime(n.t, t)}</div><div data-content><${Md} src=${n.text} /></div></div></li>`)}</ul>` : html`<p class="small muted">Highlight any sentence in a lesson and choose “Note” to keep it here.</p>`}</section>
  </div>`;
}

const DAILY = [[30, '30 min'], [60, '1 h'], [90, '90 min'], [120, '2 h']];

function Settings() {
  const { state, derived } = useStore();
  const s = state.settings;
  const setDaily = (id, x) => setSetting('budgets', { ...(s.budgets || {}), [id]: { ...(s.budgets?.[id] || {}), daily_min: x, review_min: reviewAllowance(x) } });
  return html`<div class="stack settings-v2" data-testid="settings">
    <div class="set-row"><div><b>Theme</b><span class="small muted">Light, dark, or follow your system</span></div><div class="seg">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([th, l]) => html`<button class=${cx('seg-btn', s.theme === th && 'on')} aria-pressed=${s.theme === th} onClick=${() => { setSetting('theme', th); applyTheme(th); }}>${l}</button>`)}</div></div>
    ${startedCourses().map((id) => { const D = derived.models[id].budget.D; return html`<div class="set-row" data-testid="daily-time"><div><b>Time per day</b><span class="small muted">${derived.models[id].title}</span></div><div class="seg">${DAILY.map(([x, l]) => html`<button class=${cx('seg-btn', D === x && 'on')} aria-pressed=${D === x} onClick=${() => setDaily(id, x)}>${l}</button>`)}</div></div>`; })}
    <div class="set-row"><div><b>Show XP and streak</b><span class="small muted">Turn off for a quieter screen. Your progress is kept either way.</span></div><label class="switch"><input type="checkbox" checked=${!s.plain} onChange=${(e) => setSetting('plain', !e.target.checked)} aria-label="Show XP and streak" /><span></span></label></div>
    <${TutorSettings} />
    <${Backup} />
    ${isDev() && html`<div class="set-group dev-only"><div class="kicker">Dev</div><div class="set-row"><${WorkerToggle} compact /></div>
      <div class="set-row"><div><b>Demo clock</b><span class="small muted">Jump ahead to see reviews and tests come due.</span></div><div class="btn-row"><span class="chip">${s.clock_offset_days ? `+${s.clock_offset_days} days` : 'real time'}</span><button class="btn sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 1)}>+1 day</button><button class="btn sm" onClick=${() => setSetting('clock_offset_days', (s.clock_offset_days || 0) + 7)}>+7 days</button><button class="btn ghost sm" onClick=${() => setSetting('clock_offset_days', 0)}>Reset</button></div></div></div>`}
  </div>`;
}

function Backup() {
  const fileRef = useRef();
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const doImport = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { importProgress(await f.text()); setMsg('Progress restored from the file.'); } catch (err) { setMsg(`That file could not be read: ${err.message}`); }
    e.target.value = '';
  };
  return html`<div class="set-group"><div class="kicker">Back up my progress</div>
    <p class="small muted">Your progress lives in this browser. Save a copy to move it or keep it safe.</p>
    <div class="btn-row"><button class="btn" onClick=${() => download(`adhyayan-progress-${new Date().toISOString().slice(0, 10)}.json`, exportProgress())}><${Icon} name="download" size=${14} /> Save a copy</button>
      <button class="btn ghost" onClick=${() => fileRef.current.click()}><${Icon} name="upload" size=${14} /> Restore from a file</button>
      <input type="file" accept="application/json,.json" ref=${fileRef} style="display:none" onChange=${doImport} />
      <button class="btn ghost danger" onClick=${() => setConfirm(true)}>Start over</button></div>
    ${msg && html`<p class="small">${msg}</p>`}
    ${confirm && html`<${Modal} title="Start over?" onClose=${() => setConfirm(false)}><p>This clears your courses, answers and notes in this browser. Save a copy first if you want to keep them.</p><div class="btn-row"><button class="btn danger" onClick=${() => { resetProgress(); setConfirm(false); setMsg('Everything was cleared.'); }}>Start over</button><button class="btn ghost" onClick=${() => setConfirm(false)}>Cancel</button></div></${Modal}>`}
  </div>`;
}
