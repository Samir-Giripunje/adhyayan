import { html, useState, useEffect, useMemo, cx, Icon } from '../lib.js';
import { useStore, emit, setNote, activeCourse, todayIndex } from '../store.js';
import { mergeSheets, PATTERNS, COMPLEXITIES } from '../core/sheets.js';
import { foldTracker, status, nextRevisit, revisitsDue, recognitionStats, listProgress, attemptEvent, OUTCOMES, TARGET_MIN, WEEKLY_REVISIONS } from '../core/tracker.js';
import { shortDate } from '../core/cal.js';
import { LogStudied } from './practice.js';
import { setCtx } from './tutor.js';

const OUTCOME_LABEL = { 'solved-clean': 'Solved clean', 'solved-hint-1': 'With hint 1', 'solved-hint-2': 'With hint 2', 'solved-hint-3': 'With hint 3', 'looked-up': 'Looked it up', 'gave-up': 'Gave up' };
const STATUS_GLYPH = { new: '○', attempted: '◔', solved: '◑', mastered: '●' };
const DIFF_CLASS = { Easy: 'd-easy', Medium: 'd-med', Hard: 'd-hard' };
const pname = (p) => PATTERNS[p] || p;

function useRecords() {
  const { content } = useStore();
  return useMemo(() => mergeSheets(content.courses.sheets || []), [content]);
}

function AttemptPanel({ record, mixed, onClose }) {
  const { state } = useStore();
  const [stage, setStage] = useState('name');
  const [pattern, setPattern] = useState('');
  const [complexity, setComplexity] = useState('');
  const [t0] = useState(Date.now());
  const [named, setNamed] = useState(null);
  const [hints, setHints] = useState(0);
  const [outcome, setOutcome] = useState(null);
  const [minutes, setMinutes] = useState(null);
  const [seen, setSeen] = useState(false);
  const [note, setNoteText] = useState(state.notes[`problem:${record.key}`]?.text || '');
  const [result, setResult] = useState(null);
  if (stage === 'name') {
    return html`<div class="attempt-panel" data-testid="attempt-panel"><div class="kicker">Before you code</div>
      <p class="small">Name the pattern and the target complexity first. ${mixed ? 'This is a revisit: the pattern label stays hidden.' : 'Our pattern label stays hidden until you have named yours.'}</p>
      <div class="intake-row"><span class="kicker">Pattern</span><select class="pat-sel" data-testid="name-pattern" value=${pattern} onChange=${(e) => setPattern(e.target.value)}><option value="">choose…</option>${Object.entries(PATTERNS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select></div>
      <div class="intake-row"><span class="kicker">Complexity</span><div class="seg">${COMPLEXITIES.map((c) => html`<button class=${cx('seg-btn', complexity === c && 'on')} onClick=${() => setComplexity(c)}>${c}</button>`)}</div></div>
      <div class="btn-row"><button class="btn primary sm" data-testid="lock-pattern" disabled=${!pattern || !complexity} onClick=${() => { setNamed(Math.round((Date.now() - t0) / 1000)); setStage('solve'); }}>Lock in, then open the problem</button><button class="btn ghost sm" onClick=${onClose}>Cancel</button></div>
    </div>`;
  }
  if (stage === 'solve') {
    return html`<div class="attempt-panel"><div class="kicker">Solve it on the platform</div>
      <p class="small">You named <b>${pname(pattern)}</b>, ${complexity}. The statement lives on LeetCode; nothing of it is stored here. Target: ${TARGET_MIN[record.difficulty_label]} min.</p>
      <div class="btn-row"><a class="btn sm" href=${record.url} target="_blank" rel="noopener noreferrer"><${Icon} name="globe" size=${13} /> Open on LeetCode ↗</a></div>
      <div class="hint-ladder">${record.hints.filter(Boolean).map((h, i) => (i < hints ? html`<p class="small hint-line"><b>Hint ${i + 1}</b> ${h}</p>` : i === hints ? html`<button class="btn ghost sm" onClick=${() => setHints(hints + 1)}>Show hint ${i + 1} (our words)</button>` : null))}</div>
      <div class="btn-row"><button class="btn primary sm" data-testid="done-solving" onClick=${() => { setMinutes(Math.max(1, Math.round((Date.now() - t0) / 60000))); setOutcome(hints ? `solved-hint-${Math.min(3, hints)}` : 'solved-clean'); setStage('report'); }}>I’m done</button></div>
    </div>`;
  }
  if (stage === 'report') {
    const save = () => {
      const ev = attemptEvent(record, { minutes: Number(minutes), pattern, complexity, outcome, namingSeconds: named, seenBefore: seen });
      emit('bank.attempt', ev);
      if (note.trim()) setNote(`problem:${record.key}`, note, { key: record.key });
      setResult(ev);
      setStage('done');
    };
    return html`<div class="attempt-panel"><div class="kicker">How did it go?</div>
      <div class="seg" data-testid="outcome">${OUTCOMES.map((o) => html`<button class=${cx('seg-btn', outcome === o && 'on')} onClick=${() => setOutcome(o)}>${OUTCOME_LABEL[o]}</button>`)}</div>
      <div class="intake-row"><span class="kicker">Minutes</span><input type="number" min="1" class="num-in" data-testid="minutes" value=${minutes} onInput=${(e) => setMinutes(e.target.value)} /><label class="small"><input type="checkbox" checked=${seen} onChange=${(e) => setSeen(e.target.checked)} /> I had seen this problem before</label></div>
      <textarea class="short-in" rows="2" placeholder="Notes (your words: the trick, the bug, the edge case)" value=${note} onInput=${(e) => setNoteText(e.target.value)}></textarea>
      <div class="btn-row"><button class="btn primary sm" data-testid="save-attempt" disabled=${!outcome || !(Number(minutes) > 0)} onClick=${save}>Save attempt</button><span class="small muted">Self-reported: it schedules revisits and never changes evidence or pays XP.</span></div>
    </div>`;
  }
  const ok = record.patterns.includes(result.predicted.pattern);
  return html`<div class="attempt-panel done" data-testid="attempt-done">
    <p><b>Our pattern:</b> <span class="chip pattern-chip" data-testid="revealed-pattern">${record.patterns.map(pname).join(' · ')}</span> · you named ${pname(result.predicted.pattern)} <span class=${ok ? 'ok-text' : 'bad-text'}>${ok ? '✓ recognised' : '✗ not this time'}</span>${result.recognised_at_glance ? ' at a glance' : ''}</p>
    <p class="small" data-testid="revisit-date">Next revisit: <b>${shortDate(nextRevisit(foldTracker([{ type: 'bank.attempt', ts: Date.now(), ...result }], [record])[record.key]) ?? todayIndex())}</b> (one card per problem, rated from your outcome)</p>
    <button class="btn ghost sm" onClick=${onClose}>Close</button>
  </div>`;
}

function ProblemRow({ r, t, mixed, open, setOpen }) {
  const s = status(t);
  const hidden = mixed || s === 'new';
  const due = nextRevisit(t);
  return html`<li class=${cx('prob-row', `st-${s}`)} data-key=${r.key}>
    <div class="prob-main">
      <span class="prob-glyph" title=${s}>${STATUS_GLYPH[s]}</span>
      <a class="prob-title" href=${r.url} target="_blank" rel="noopener noreferrer">${r.number ? `${r.number}. ` : ''}${r.title}</a>
      <span class=${cx('chip', 'diff', DIFF_CLASS[r.difficulty_label])}>${r.difficulty_label}</span>
      ${r.lists.map((m) => html`<span class="chip list-chip" title=${`${m.section} · #${m.pos}`}>${m.id === 'blind-75' ? 'Blind 75' : m.id === 'neetcode-150' ? 'NeetCode 150' : m.id}</span>`)}
      <span class="prob-pattern" data-testid="pattern-label">${hidden ? html`<span class="muted small">${mixed ? 'pattern hidden (revisit)' : 'pattern hidden until you name it'}</span>` : r.patterns.map((p) => html`<span class="chip pattern-chip">${pname(p)}</span>`)}</span>
      ${due != null && s !== 'mastered' && html`<span class="small muted" data-testid="row-revisit">revisit ${shortDate(due)}</span>`}
      <button class="btn sm" data-testid="start" onClick=${() => setOpen(open ? null : r.key)}>${s === 'new' ? 'Start' : 'Again'}</button>
    </div>
    ${!hidden && r.gist && html`<p class="small muted prob-gist">${r.gist}</p>`}
    ${open && html`<${AttemptPanel} record=${r} mixed=${mixed} onClose=${() => setOpen(null)} />`}
  </li>`;
}

export function SheetsPage({ tab = 'problems' }) {
  const { state, derived } = useStore();
  const records = useRecords();
  const tracker = useMemo(() => foldTracker(state.events, records), [state.events.length, records]);
  const [list, setList] = useState('all');
  const [pattern, setPattern] = useState('all');
  const [open, setOpen] = useState(null);
  const [logOpen, setLogOpen] = useState(false);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Sheets', selection: '' }), []);
  const progress = listProgress(records, tracker);
  const rec = recognitionStats(tracker, records);
  const day = todayIndex();
  const due = revisitsDue(tracker, day);
  const shown = records.filter((r) => (list === 'all' || r.lists.some((m) => m.id === list)) && (pattern === 'all' || (status(tracker[r.key]) !== 'new' && r.patterns.includes(pattern))));
  const courseId = activeCourse();
  return html`<div class="page sheets-page">
    <header class="page-head"><div class="kicker">Curated problems</div><h1 class="display">Sheets</h1>
      <p class="lede">Famous problems as links plus your notes. Name the pattern before you code; revisits are scheduled from how it went. Self-reported solves never prove a topic and pay no XP: proof comes from unseen, locally graded problems in unit tests.</p></header>
    <div class="list-cards">${Object.values(progress).map((l) => html`<button class=${cx('card', 'list-card', list === l.id && 'on')} data-testid=${`list-${l.id}`} onClick=${() => setList(list === l.id ? 'all' : l.id)}>
      <b>${l.id === 'blind-75' ? 'Blind 75' : l.id === 'neetcode-150' ? 'NeetCode 150' : l.id}</b><span class="small muted">${l.total} problems in this subset</span>
      <div class="bar"><i style=${`width:${(100 * l.solved) / l.total}%`}></i></div><span class="small">${l.attempted} tried · ${l.solved} solved · ${l.mastered} mastered</span></button>`)}
      <div class="card list-card stat"><b data-testid="records">${records.length}</b><span class="small muted">records after merging by key (${records.filter((r) => r.lists.length > 1).length} in both lists)</span></div>
      <div class="card list-card stat"><b data-testid="glance">${rec.atGlance == null ? '–' : `${Math.round(rec.atGlance * 100)}%`}</b><span class="small muted">recognised at a glance (${rec.named} named)</span></div></div>
    <div class="seg sheet-tabs" role="tablist">${[['problems', 'Problems'], ['revisits', `Revisits (${due.length})`], ['patterns', 'Patterns']].map(([k, l]) => html`<a role="tab" class=${cx('seg-btn', tab === k && 'on')} href=${`#/sheets/${k}`} data-testid=${`tab-${k}`}>${l}</a>`)}</div>
    ${tab === 'problems' && html`<div class="intake-row"><span class="kicker">Pattern</span><select class="pat-sel" value=${pattern} onChange=${(e) => setPattern(e.target.value)}><option value="all">all (only tried problems show their pattern)</option>${Object.entries(PATTERNS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><span class="small muted">${shown.length} shown</span></div>
      <ul class="prob-list" data-testid="problems">${shown.map((r) => html`<${ProblemRow} key=${r.key} r=${r} t=${tracker[r.key]} open=${open === r.key} setOpen=${setOpen} />`)}</ul>`}
    ${tab === 'revisits' && html`<p class="small muted">Due revisits, at most ${WEEKLY_REVISIONS} a week. Pattern labels are hidden here: you name the pattern again, cold.</p>
      ${due.length ? html`<ul class="prob-list" data-testid="revisits">${due.map((t) => { const r = records.find((x) => x.key === t.key); return html`<${ProblemRow} key=${r.key} r=${r} t=${t} mixed open=${open === r.key} setOpen=${setOpen} />`; })}</ul>` : html`<div class="empty small" data-testid="no-revisits">Nothing due this week.</div>`}`}
    ${tab === 'patterns' && html`<table class="pat-table" data-testid="pattern-stats"><thead><tr><th>Pattern</th><th>Named</th><th>Recognised</th><th>At a glance</th></tr></thead><tbody>${rec.byPattern.map((p) => html`<tr><td>${pname(p.pattern)}</td><td>${p.attempts}</td><td>${Math.round((100 * p.recognised) / p.attempts)}%</td><td>${Math.round((100 * p.atGlance) / p.attempts)}%</td></tr>`)}</tbody></table>
      ${!rec.byPattern.length && html`<p class="small muted">No attempts yet.</p>`}`}
    <section class="card sheet-foot"><h3><${Icon} name="note" /> Studied elsewhere?</h3><p class="small muted">A video walkthrough, a book chapter: logging adds those topics to practice scope as a claim, never as proof.</p><button class="btn sm" onClick=${() => setLogOpen(true)}>Log what I studied</button>
      <p class="small muted">Import a list of your own (title, URL, difficulty, section per line): <code>node tools/adhy.mjs sheet import my-list.csv --list my-list</code>. Problems merge by key across lists.</p></section>
    ${logOpen && derived.models[courseId] && html`<${LogStudied} model=${derived.models[courseId]} onClose=${() => setLogOpen(false)} />`}
  </div>`;
}
