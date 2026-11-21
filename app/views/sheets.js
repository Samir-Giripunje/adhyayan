import { html, useState, useEffect, useMemo, cx, Icon } from '../lib.js';
import { useStore, emit, setNote, activeCourse, todayIndex } from '../store.js';
import { mergeSheets, PATTERNS, COMPLEXITIES } from '../core/sheets.js';
import { foldTracker, status, nextRevisit, revisitsDue, recognitionStats, listProgress, attemptEvent, OUTCOMES, TARGET_MIN, WEEKLY_REVISIONS } from '../core/tracker.js';
import { shortDate } from '../core/cal.js';
import { LogStudied } from './path.js';
import { setCtx } from './tutor.js';
import { Button, Card, Chip, Segmented, Select, NavTabs, Field, Input, Textarea, Progress, EmptyState } from './kit.js';
import { useCatalog, ListRows } from './catalog.js';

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
      <div class="intake-row"><span class="kicker" id=${`pat-${record.key}`}>Pattern</span><${Select} data-testid="name-pattern" aria-labelledby=${`pat-${record.key}`} value=${pattern} onChange=${(e) => setPattern(e.target.value)} placeholder="choose…" options=${Object.entries(PATTERNS)} /></div>
      <div class="intake-row"><span class="kicker">Complexity</span><${Segmented} label="Target complexity" value=${complexity} onChange=${setComplexity} options=${COMPLEXITIES.map((c) => [c, c])} /></div>
      <div class="btn-row"><${Button} variant="primary" size="sm" data-testid="lock-pattern" disabled=${!pattern || !complexity} onClick=${() => { setNamed(Math.round((Date.now() - t0) / 1000)); setStage('solve'); }}>Lock in, then open the problem</${Button}><${Button} variant="ghost" size="sm" onClick=${onClose}>Cancel</${Button}></div>
    </div>`;
  }
  if (stage === 'solve') {
    return html`<div class="attempt-panel"><div class="kicker">Solve it on the platform</div>
      <p class="small">You named <b>${pname(pattern)}</b>, ${complexity}. The statement lives on LeetCode; nothing of it is stored here. Target: ${TARGET_MIN[record.difficulty_label]} min.</p>
      <div class="btn-row"><${Button} size="sm" href=${record.url} target="_blank" rel="noopener noreferrer"><${Icon} name="globe" size=${13} /> Open on LeetCode ↗</${Button}></div>
      <div class="hint-ladder">${record.hints.filter(Boolean).map((h, i) => (i < hints ? html`<p class="small hint-line"><b>Hint ${i + 1}</b> ${h}</p>` : i === hints ? html`<${Button} variant="ghost" size="sm" onClick=${() => setHints(hints + 1)}>Show hint ${i + 1} (our words)</${Button}>` : null))}</div>
      <div class="btn-row"><${Button} variant="primary" size="sm" data-testid="done-solving" onClick=${() => { setMinutes(Math.max(1, Math.round((Date.now() - t0) / 60000))); setOutcome(hints ? `solved-hint-${Math.min(3, hints)}` : 'solved-clean'); setStage('report'); }}>I’m done</${Button}></div>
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
      <${Segmented} testid="outcome" label="How it went" value=${outcome} onChange=${setOutcome} options=${OUTCOMES.map((o) => [o, OUTCOME_LABEL[o]])} />
      <div class="intake-row"><${Field} label="Minutes" class="minutes-field">${(p) => html`<${Input} type="number" min="1" class="num-in" data-testid="minutes" value=${minutes} onInput=${(e) => setMinutes(e.target.value)} ...${p} />`}</${Field}><label class="pick small"><input type="checkbox" class="tick-box" checked=${seen} onChange=${(e) => setSeen(e.target.checked)} /> I had seen this problem before</label></div>
      <${Field} label="Notes">${(p) => html`<${Textarea} rows="2" placeholder="Your words: the trick, the bug, the edge case" value=${note} onInput=${(e) => setNoteText(e.target.value)} ...${p} />`}</${Field}>
      <div class="btn-row"><${Button} variant="primary" size="sm" data-testid="save-attempt" disabled=${!outcome || !(Number(minutes) > 0)} onClick=${save}>Save attempt</${Button}><span class="small muted">This schedules your next revisit. It doesn't change your XP.</span></div>
    </div>`;
  }
  const ok = record.patterns.includes(result.predicted.pattern);
  return html`<div class="attempt-panel done" data-testid="attempt-done">
    <p><b>Our pattern:</b> <${Chip} class="pattern-chip" data-testid="revealed-pattern">${record.patterns.map(pname).join(' · ')}</${Chip}> · you named ${pname(result.predicted.pattern)} <span class=${ok ? 'ok-text' : 'bad-text'}>${ok ? '✓ recognised' : '✗ not this time'}</span>${result.recognised_at_glance ? ' at a glance' : ''}</p>
    <p class="small" data-testid="revisit-date">Next revisit: <b>${shortDate(nextRevisit(foldTracker([{ type: 'bank.attempt', ts: Date.now(), ...result }], [record])[record.key]) ?? todayIndex())}</b></p>
    <${Button} variant="ghost" size="sm" onClick=${onClose}>Close</${Button}>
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
      <${Chip} class=${cx('diff', DIFF_CLASS[r.difficulty_label])}>${r.difficulty_label}</${Chip}>
      ${r.lists.map((m) => html`<${Chip} class="list-chip" title=${`${m.section} · #${m.pos}`}>${m.id === 'blind-75' ? 'Blind 75' : m.id === 'neetcode-150' ? 'NeetCode 150' : m.id}</${Chip}>`)}
      <span class="prob-pattern" data-testid="pattern-label">${hidden ? html`<span class="muted small">${mixed ? 'pattern hidden (revisit)' : 'pattern hidden until you name it'}</span>` : r.patterns.map((p) => html`<${Chip} class="pattern-chip">${pname(p)}</${Chip}>`)}</span>
      ${due != null && s !== 'mastered' && html`<span class="small muted" data-testid="row-revisit">revisit ${shortDate(due)}</span>`}
      <${Button} size="sm" data-testid="start" onClick=${() => setOpen(open ? null : r.key)}>${s === 'new' ? 'Start' : 'Again'}</${Button}>
    </div>
    ${!hidden && r.gist && html`<p class="small muted prob-gist">${r.gist}</p>`}
    ${open && html`<${AttemptPanel} record=${r} mixed=${mixed} onClose=${() => setOpen(null)} />`}
  </li>`;
}

// No problem lists on this computer yet: the ones the course catalogue offers, to get.
function NoLists({ embedded }) {
  const { cat, jobs } = useCatalog();
  const lists = cat?.ok ? cat.lists || [] : [];
  return html`<div class=${cx('sheets-page', embedded ? 'embedded' : 'page')} data-testid="no-lists">
    <p class="lede">Well-known coding problems, as links, with your notes. Get a problem list to start.</p>
    ${lists.length ? html`<${ListRows} lists=${lists} running=${jobs} />` : html`<${EmptyState} compact title="No problem lists yet">They come from the course catalogue. <a href="#/explore">Explore courses</a></${EmptyState}>`}
  </div>`;
}

export function SheetsPage({ tab = 'problems', base = '#/sheets', embedded = false }) {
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
  if (!records.length) return html`<${NoLists} embedded=${embedded} />`;
  return html`<div class=${cx('sheets-page', embedded ? 'embedded' : 'page')}>
    <p class="lede">Well-known coding problems, as links, with your notes. Name the pattern before you code; we bring each problem back for a revisit based on how it went. Your own solves here don't change your course progress or XP.</p>
    <div class="list-cards">${Object.values(progress).map((l) => { const name = l.id === 'blind-75' ? 'Blind 75' : l.id === 'neetcode-150' ? 'NeetCode 150' : l.id; return html`<${Card} variant="interactive" selected=${list === l.id} class="list-card" data-testid=${`list-${l.id}`} onClick=${() => setList(list === l.id ? 'all' : l.id)}>
      <b>${name}</b><span class="small muted">${l.total} problems in this subset</span>
      <${Progress} value=${l.solved / l.total} label=${`${name}: ${l.solved} of ${l.total} solved`} /><span class="small">${l.attempted} tried · ${l.solved} solved · ${l.mastered} mastered</span></${Card}>`; })}
      <${Card} class="list-card stat"><b data-testid="records">${records.length}</b><span class="small muted">problems (${records.filter((r) => r.lists.length > 1).length} are in both lists)</span></${Card}>
      <${Card} class="list-card stat"><b data-testid="glance">${rec.atGlance == null ? '–' : `${Math.round(rec.atGlance * 100)}%`}</b><span class="small muted">recognised at a glance (${rec.named} named)</span></${Card}></div>
    <${NavTabs} class="sheet-tabs" label="Problem list" value=${tab} tabs=${[['problems', 'Problems'], ['revisits', `Revisits (${due.length})`], ['patterns', 'Patterns']].map(([k, l]) => [k, l, `${base}/${k}`, `tab-${k}`])} />
    ${tab === 'problems' && html`<div class="intake-row"><span class="kicker" id="pat-filter">Pattern</span><${Select} aria-labelledby="pat-filter" value=${pattern} onChange=${(e) => setPattern(e.target.value)} options=${[['all', 'all (only tried problems show their pattern)'], ...Object.entries(PATTERNS)]} /><span class="small muted">${shown.length} shown</span></div>
      <ul class="prob-list" data-testid="problems">${shown.map((r) => html`<${ProblemRow} key=${r.key} r=${r} t=${tracker[r.key]} open=${open === r.key} setOpen=${setOpen} />`)}</ul>`}
    ${tab === 'revisits' && html`<p class="small muted">Due revisits, at most ${WEEKLY_REVISIONS} a week. Pattern labels are hidden here: you name the pattern again, cold.</p>
      ${due.length ? html`<ul class="prob-list" data-testid="revisits">${due.map((t) => { const r = records.find((x) => x.key === t.key); return html`<${ProblemRow} key=${r.key} r=${r} t=${t} mixed open=${open === r.key} setOpen=${setOpen} />`; })}</ul>` : html`<${EmptyState} compact mood="pleased" testid="no-revisits">Nothing due this week.</${EmptyState}>`}`}
    ${tab === 'patterns' && html`<table class="pat-table" data-testid="pattern-stats"><thead><tr><th>Pattern</th><th>Named</th><th>Recognised</th><th>At a glance</th></tr></thead><tbody>${rec.byPattern.map((p) => html`<tr><td>${pname(p.pattern)}</td><td>${p.attempts}</td><td>${Math.round((100 * p.recognised) / p.attempts)}%</td><td>${Math.round((100 * p.atGlance) / p.attempts)}%</td></tr>`)}</tbody></table>
      ${!rec.byPattern.length && html`<p class="small muted">No attempts yet.</p>`}`}
    <section class="sheet-foot"><${Button} variant="quiet" onClick=${() => setLogOpen(true)}>Studied something elsewhere?</${Button}></section>
    ${logOpen && derived.models[courseId] && html`<${LogStudied} model=${derived.models[courseId]} onClose=${() => setLogOpen(false)} />`}
  </div>`;
}
