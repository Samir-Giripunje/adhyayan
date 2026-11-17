import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany, activeCourse, todayIndex, now, getDraft, setDraft } from '../store.js';
import { assemblePaper, partItems, topicMinutes, shuffledOptions, sectionOf } from '../core/blueprint.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { obligations, sizePart, partMinutes, label as paperLabel } from '../core/obligations.js';
import { analyse, trend, CAUSES } from '../core/analysis.js';
import { evidenceLabel } from '../core/evidence.js';
import { analysisMinutes } from '../core/contracts.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, fetchSealed, itemLookup, paperName } from '../plan.js';
import { ItemCard, KIND_LABEL } from './items.js';
import { Modal, Empty } from './ui.js';
import { setCtx, openTutor, setCheckMode } from './tutor.js';

const SECTION_NAME = { A: 'A · Choice', B: 'B · Predict', C: 'C · Passage, code' };
const FLAG_REASONS = ['unclear', 'wrong', 'broken', 'other'];

export function StartPaper({ obId }) {
  const { derived, content } = useStore();
  const courseId = activeCourse();
  const [err, setErr] = useState(null);
  useEffect(() => {
    (async () => {
      const { model, plan, day } = todayPlan(derived, content, courseId);
      const E = derived.E;
      const item = plan.items.find((x) => x.kind === 'paper' && x.ref === obId);
      const ob = item?.ob || obligations(model, E, day).list.find((o) => o.id === obId);
      if (!ob) { setErr('This test is not due today.'); return; }
      if (ob.attempt) { location.hash = `#/test/${ob.attempt}`; return; }
      const sealed = await fetchSealed(ob.entries.map((e) => e.id));
      const lookup = itemLookup(content, sealed);
      const attempt = `${ob.kind}-${dateOf(day)}-${Math.floor(now() / 1000) % 100000}`;
      const res = assemblePaper({ ob, model, E, sealed, items: content.courses.atlas.items, attempt });
      if (!res.manifest.topics.length) { setErr(`Fresh assessment pending: ${res.pending.map((p) => p.why).join('; ')}`); return; }
      const first = item?.part?.map((e) => e.id) || res.manifest.topics.map((t) => t.id);
      emitMany([
        ['paper.created', { attempt, blueprint: ob.blueprint, manifest: { ...res.manifest, partition: [first.filter((id) => res.manifest.topics.some((t) => t.id === id))] } }],
        ['paper.meta', { attempt, meta: { obligation: ob.obligation, unit: ob.unit, recall: !!ob.recall, minutes: topicMinutes(res.manifest, lookup), codeRetained: ob.entries.filter((e) => e.code && e.qualification === 'retained').map((e) => e.id), pending: res.pending, plannedPart: first, plannedMin: item?.min ?? null } }],
      ]);
      location.hash = `#/test/${attempt}`;
    })().catch((e) => setErr(String(e.message || e)));
  }, [obId]);
  return html`<div class="page narrow">${err ? html`<${Empty} icon="lock" title="Not available"><p>${err}</p><a href="#/">Back to Today</a></${Empty}>` : html`<p>Assembling your paper from the sealed forms…</p>`}</div>`;
}

export function ExamHall({ attempt }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const p = E.papers[attempt];
  const courseId = activeCourse();
  const model = derived.models[courseId];
  const [sealed, setSealed] = useState(null);
  useEffect(() => { if (p) fetchSealed(p.manifest.topics.map((t) => t.id)).then(setSealed); }, [attempt]);
  useEffect(() => { setCheckMode(true); return () => setCheckMode(false); }, []);
  if (!p) return html`<div class="page narrow"><${Empty} icon="shield" title="Paper not found"><a href="#/">Back to Today</a></${Empty}></div>`;
  if (!sealed) return html`<div class="page"><p>Opening the exam hall…</p></div>`;
  const lookup = itemLookup(content, sealed);
  const day = todayIndex();
  const open = p.parts.findIndex((x) => x.startedDay != null && x.submittedDay == null);
  const remaining = p.manifest.topics.filter((t) => !p.parts.some((x) => x.topics.includes(t.id)));
  useEffect(() => {
    if (open >= 0 && p.parts[open].startedDay < day) closeStale(p, open, lookup);
    else if (open < 0 && remaining.length && p.status === 'open') {
      const planned = p.parts.length === 0 && p.meta?.plannedPart ? remaining.filter((t) => p.meta.plannedPart.includes(t.id)) : null;
      const entries = remaining.map((t) => ({ id: t.id, qualification: t.qualification, minutes: p.meta?.minutes?.[t.id] }));
      const { plan } = todayPlan(derived, content, courseId);
      const M = Math.min(60, Math.max(10, plan.D_day - (plan.items.find((x) => x.kind === 'review')?.min || 0) - plan.debrief));
      const part = planned?.length ? planned.map((t) => entries.find((e) => e.id === t.id)) : sizePart(entries, model.info, M);
      const topics = (part.length ? part : entries.slice(0, 1)).map((e) => e.id);
      const ids = partItems(p.manifest, topics, lookup, attempt);
      emitMany([['paper.cut', { attempt, part: p.parts.length, topics, minutes: partMinutes(entries.filter((e) => topics.includes(e.id)), model.info), items: ids }], ['paper.started', { attempt, part: p.parts.length }]]);
    }
  }, [attempt, open, remaining.length]);
  if (p.status === 'done' || (open < 0 && !remaining.length)) return html`<div class="page narrow"><${Empty} icon="shield" title="Paper complete"><p>Every part is submitted.</p><a class="btn primary" href=${`#/analysis/${attempt}`}>Open the analysis</a></${Empty}></div>`;
  if (open < 0) return html`<div class="page narrow">${p.parts.length && p.parts[p.parts.length - 1].submittedDay === day ? html`<${Empty} icon="clock" title="Part submitted"><p>The next part is planned for your next study day (parts run on consecutive study days).</p><a class="btn" href="#/">Back to Today</a></${Empty}>` : html`<p>Preparing the part…</p>`}</div>`;
  return html`<${Hall} key=${`${attempt}:${open}`} p=${p} partNo=${open} lookup=${lookup} model=${model} />`;
}

function closeStale(p, partNo, lookup) {
  const part = p.parts[partNo];
  const saved = getDraft(`paper:${p.attempt}:${partNo}`) || {};
  submitPart(p, partNo, part, lookup, saved.answers || {}, saved.meta || {}, { stale: true });
}

function submitPart(p, partNo, part, lookup, answers, meta, { timeout = false, stale = false } = {}) {
  const evs = [];
  let blanks = 0;
  for (const id of part.items) {
    const it = lookup[id];
    if (!it) continue;
    const resp = answers[id];
    const m = meta[id] || {};
    const res = it.class === 'code' ? (m.code ? { correct: !!m.code.correct } : null) : isAnswered(it, resp) ? gradeItem(it, resp) : null;
    const blank = !res;
    if (blank) blanks++;
    evs.push(['graded', { item: id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'paper', ref: p.attempt, slot: null, correct: !!res?.correct, blank, ...(blank && (timeout || stale) ? { timeout: true } : {}), first: true, assisted: false, revealed: false, confidence: m.confidence || 'think', hints: 0, seconds: Math.round((m.ms || 0) / 1000), changes: m.changes || 0, misconception: res?.misconception || null, marked: !!m.marked }]);
  }
  const minutes = Math.round(Object.values(meta).reduce((a, m) => a + (m.ms || 0), 0) / 60000);
  evs.push(['paper.submitted', { attempt: p.attempt, part: partNo, answered: part.items.length - blanks, blanks, minutes }]);
  emitMany(evs);
  setDraft(`paper:${p.attempt}:${partNo}`, undefined);
}

function Hall({ p, partNo, lookup, model }) {
  const { derived, content } = useStore();
  const part = p.parts[partNo];
  const key = `paper:${p.attempt}:${partNo}`;
  const saved = getDraft(key) || {};
  const [answers, setAnswers] = useState(saved.answers || {});
  const [meta, setMeta] = useState(saved.meta || {});
  const [cur, setCur] = useState(0);
  const [flag, setFlag] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [help, setHelp] = useState(false);
  const [tick, setTick] = useState(0);
  const enter = useRef(now());
  const startedAt = useRef(saved.startedAt || now());
  const items = part.items.map((id) => lookup[id]).filter(Boolean);
  const it = items[cur];
  const secs = [...new Set(items.map(sectionOf))];
  const limit = part.minutes * 60;
  const elapsed = Math.round((now() - startedAt.current) / 1000);
  const left = Math.max(0, limit - elapsed);
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { setDraft(key, { answers, meta, startedAt: startedAt.current }); }, [answers, meta]);
  useEffect(() => { setCtx({ topic: null, section: `${paperName(p.kind)} · exam hall`, beat: null, beatTitle: '', item: null, check: true }); }, []);
  useEffect(() => { if (left === 0) finish(true); }, [left === 0]);
  const stamp = (i) => { const id = items[cur]?.id; if (!id) return; const ms = now() - enter.current; enter.current = now(); setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), ms: (m[id]?.ms || 0) + ms, visited: true } })); setCur(i); };
  const setAns = (id, v) => { setAnswers((a) => ({ ...a, [id]: v })); setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), changes: (m[id]?.changes || 0) + 1, visited: true } })); };
  const setM = (id, patch) => setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), ...patch } }));
  const state = (x) => { const a = x.class === 'code' ? !!meta[x.id]?.code : isAnswered(x, answers[x.id]); const mk = !!meta[x.id]?.marked; return a && mk ? 'am' : a ? 'a' : mk ? 'm' : meta[x.id]?.visited || x === it ? 'n' : 'v'; };
  const finish = (timeout = false) => {
    const id = items[cur]?.id;
    const m = { ...meta, [id]: { ...(meta[id] || {}), ms: (meta[id]?.ms || 0) + (now() - enter.current) } };
    submitPart(p, partNo, part, lookup, answers, m, { timeout });
    location.hash = `#/analysis/${p.attempt}`;
  };
  const getHelp = () => { emit('paper.assist', { attempt: p.attempt, part: partNo }); finish(false); };
  const answeredN = items.filter((x) => ['a', 'am'].includes(state(x))).length;
  const mm = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const total = p.manifest.topics.length;
  return html`<div class="page hall-page" data-testid="exam-hall">
    <header class="hall-head">
      <div><div class="kicker">${paperName(p.kind)}${p.parts.length > 1 || total > part.topics.length ? ` · part ${partNo + 1}` : ''} · ${p.blueprint}</div>
        <h1 class="display">${p.kind === 'lab-check' ? `Lab check · ${model.info[part.topics[0]]?.title}` : `${paperName(p.kind)}${p.meta?.unit ? ` · ${model.units[p.meta.unit]?.title}` : ''}`}</h1>
        <p class="small muted">${items.length} items · ${part.minutes} planned min · unseen items, no help, no negative marking. Blanks are allowed; “Guessing” carries “don't know”.</p></div>
      <div class=${cx('hall-timer', left < 60 && 'low')} aria-label="time left"><span class="small muted">time left</span><b>${mm(left)}</b></div>
    </header>
    <div class="hall-grid">
      <main class="hall-main">
        ${secs.length > 1 && html`<div class="seg sec-tabs" role="tablist">${secs.map((s) => html`<button role="tab" class=${cx('seg-btn', sectionOf(it) === s && 'on')} onClick=${() => stamp(items.findIndex((x) => sectionOf(x) === s))}>${SECTION_NAME[s]}</button>`)}</div>`}
        ${it && html`<div class="hall-q" data-item=${it.id}>
          <div class="hall-q-head"><span class="q-n">Q${cur + 1}</span><span class="chip">${KIND_LABEL[it.kind]}</span><span class="grow"></span>
            <button class=${cx('chip', meta[it.id]?.marked && 'on')} onClick=${() => setM(it.id, { marked: !meta[it.id]?.marked })}>◇ ${meta[it.id]?.marked ? 'Marked' : 'Mark for review'}</button></div>
          ${it.class === 'code'
            ? html`<${ItemCard} key=${it.id} item=${it} profiles=${content.courses.profiles} label="Held-out code item" optSeed=${p.attempt} onResult=${(r) => setM(it.id, { code: { correct: !!r.correct }, submits: (meta[it.id]?.submits || 0) + 1 })} />`
            : html`<${ItemCard} key=${it.id} item=${it} embedded optSeed=${p.attempt} labelCtx=${{ paperKind: p.kind, ctx: 'paper' }} value=${answers[it.id] ?? emptyResponse(it)} onChange=${(v) => setAns(it.id, v)} />`}
          <div class="conf"><span>How sure?</span>${[['sure', 'Sure'], ['think', 'Think so'], ['guess', 'Guessing']].map(([k, l]) => html`<button class=${cx('chip', (meta[it.id]?.confidence || 'think') === k && 'on')} onClick=${() => setM(it.id, { confidence: k })}>${l}</button>`)}</div>
          <div class="hall-nav"><button class="btn sm" disabled=${cur === 0} onClick=${() => stamp(cur - 1)}>← Previous</button><button class="btn ghost sm" onClick=${() => { setAns(it.id, emptyResponse(it)); }}>Clear answer</button><button class="btn sm primary" disabled=${cur >= items.length - 1} onClick=${() => stamp(cur + 1)}>Save & next →</button></div>
        </div>`}
      </main>
      <aside class="hall-side">
        <div class="palette" aria-label="question palette">${items.map((x, i) => html`<button class=${cx('pal', `pal-${state(x)}`, i === cur && 'cur')} onClick=${() => stamp(i)} title=${{ a: 'answered', am: 'answered and marked', m: 'marked', n: 'not answered', v: 'not visited' }[state(x)]}>${i + 1}</button>`)}</div>
        <ul class="pal-legend small"><li><i class="pal pal-a"></i> answered</li><li><i class="pal pal-am"></i> answered and marked</li><li><i class="pal pal-m"></i> marked</li><li><i class="pal pal-n"></i> not answered</li><li><i class="pal pal-v"></i> not visited</li></ul>
        <p class="small">${answeredN}/${items.length} answered</p>
        <button class="btn primary" data-testid="submit-paper" onClick=${() => setConfirm(true)}>Submit ${total > part.topics.length || p.parts.length > 1 ? 'this part' : 'paper'}</button>
        <button class="btn ghost sm danger" onClick=${() => setHelp(true)}>Get help (ends this attempt as assisted)</button>
      </aside>
    </div>
    <button class="fab flag-fab" data-testid="flag-fab" aria-label="Flag this question" onClick=${() => setFlag(true)}><${Icon} name="shield" size=${18} /><span>Flag this question</span></button>
    ${flag && html`<${FlagModal} attempt=${p.attempt} item=${it.id} n=${cur + 1} onClose=${() => setFlag(false)} />`}
    ${confirm && html`<${Modal} title="Submit?" onClose=${() => setConfirm(false)}><p>${answeredN} of ${items.length} answered. Unanswered items score 0; nothing is ever negative.</p><div class="btn-row"><button class="btn primary" data-testid="confirm-submit" onClick=${() => finish(false)}>Submit</button><button class="btn ghost" onClick=${() => setConfirm(false)}>Keep working</button></div></${Modal}>`}
    ${help && html`<${Modal} title="End this attempt as assisted?" onClose=${() => setHelp(false)}><p>Tests and checks take no hints. Getting help closes the attempt: no evidence for any topic in it, its items are exposed, and a retest follows.</p><div class="btn-row"><button class="btn danger" onClick=${getHelp}>End and get help</button><button class="btn ghost" onClick=${() => setHelp(false)}>Keep going</button></div></${Modal}>`}
  </div>`;
}

function FlagModal({ attempt, item, n, onClose }) {
  const [reason, setReason] = useState('unclear');
  const [note, setNote] = useState('');
  return html`<${Modal} title=${`Flag question ${n}`} onClose=${onClose}>
    <div class="flag-form" data-testid="flag-form"><p class="small muted">Nothing reaches the tutor during a test. The flag stays on this device and becomes a doubt, with its context, after you submit.</p>
      <div class="btn-row">${FLAG_REASONS.map((r) => html`<button class=${cx('chip', reason === r && 'on')} onClick=${() => setReason(r)}>${r}</button>`)}</div>
      <textarea class="short-in" rows="2" placeholder="Optional note" value=${note} onInput=${(e) => setNote(e.target.value)}></textarea>
      <div class="btn-row"><button class="btn primary" data-testid="flag-save" onClick=${() => { emit('paper.flag', { attempt, item, reason, note }); onClose(); }}>Flag</button></div></div>
  </${Modal}>`;
}

export function AnalysisPage({ attempt }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const p = E.papers[attempt];
  const courseId = activeCourse();
  const model = derived.models[courseId];
  const [sealed, setSealed] = useState(null);
  const [accepted, setAccepted] = useState({});
  useEffect(() => { if (p) fetchSealed(p.manifest.topics.map((t) => t.id)).then(setSealed); setCtx({ topic: null, section: 'Analysis', beat: null, beatTitle: '', check: false }); }, [attempt]);
  if (!p) return html`<div class="page narrow"><${Empty} icon="target" title="Analysis not found"><a href="#/">Back to Today</a></${Empty}></div>`;
  if (!sealed) return html`<div class="page"><p>Loading the analysis…</p></div>`;
  if (p.status !== 'done') return html`<div class="page narrow"><${Empty} icon="clock" title="Part submitted"><p>${p.parts.filter((x) => x.submittedDay != null).length} part${p.parts.length > 1 ? 's' : ''} done. The analysis opens after the last part; the next part is planned for your next study day.</p><a class="btn primary" href="#/">Back to Today</a></${Empty}></div>`;
  const lookup = itemLookup(content, sealed);
  const day = todayIndex();
  const a = analyse({ paper: p, lookup, model, E, day });
  const lost = a._losses;
  const pendingPass = lost.filter((l) => p.reviewPass[l.item] == null && !p.voided.has(l.item));
  const tr = trend(E, p);
  const finish = () => {
    const actions = a.actions.map((x, i) => (x.auto ? x : { ...x, accepted: !!accepted[i] }));
    emitMany([
      ...a.actions.map((x, i) => [x, i]).filter(([x]) => !x.auto).map(([, i]) => ['plan.diff', { diff: `${attempt}-a${i}`, status: accepted[i] ? 'accepted' : 'rejected' }]),
      ['analysis.done', { attempt, minutes: analysisMinutes(p.parts.reduce((s, x) => s + x.minutes, 0)), actions }],
    ]);
  };
  const flags = p.flags;
  return html`<div class="page analysis-page" data-testid="analysis">
    <div class="crumbs"><a href="#/">Today</a><span>›</span><span>Analysis</span></div>
    <header class="page-head"><div class="kicker">${paperName(p.kind)} · ${p.blueprint}</div><h1 class="display">Analysis</h1>
      <div class="score-row"><div><b>${a.score.correct}/${a.score.items}</b><span>marks (+1 / 0, never negative)</span></div><div><b>${a.score.attempted ? Math.round((a.score.correct / a.score.attempted) * 100) : 0}%</b><span>accuracy (${a.score.correct}/${a.score.attempted} attempted)</span></div><div><b>${Math.round((a.score.attempted / Math.max(1, a.score.items)) * 100)}%</b><span>attempt rate</span></div><div><b>${a.score.minutes}′</b><span>time used</span></div></div></header>
    ${pendingPass.length > 0 ? html`<section class="card review-pass" data-testid="review-pass"><h3><${Icon} name="undo" /> Review pass first</h3>
      <p class="small">Re-attempt every wrong or skipped item, untimed, before any solution is shown. ${pendingPass.length} left.</p>
      ${pendingPass.slice(0, 1).map((l) => { const it = lookup[l.item]; return it && html`<${ItemCard} key=${it.id} item=${it} profiles=${content.courses.profiles} optSeed=${`${attempt}:review`} label="Review pass" onResult=${(r) => emit('review.pass', { attempt, item: it.id, correct: !!r.correct })} />`; })}
    </section>` : html`
    <section class="card"><h3><${Icon} name="layers" /> Topics</h3>
      <table class="an-table"><thead><tr><th>Topic</th><th>Contract</th><th>n</th><th>✓</th><th>✗</th><th>skipped</th><th>time ratio</th><th>evidence</th></tr></thead>
      <tbody>${a._topics.map((t) => html`<tr class=${cx(/→ (Proven|Retained)|kept/.test(t.evidence_change) && 'gold-row')}><td><span class="mono">${model.info[t.topic]?.label}</span> ${model.info[t.topic]?.title}</td><td class="small">${t.qualification}</td><td>${t.n}</td><td>${t.correct}</td><td>${t.wrong}</td><td>${t.skipped}</td><td>${t.time_ratio}</td><td class="small">${t.evidence_change}</td></tr>`)}</tbody></table>
      <p class="small muted">Full contract: ${a.coverage.full.length} topic${a.coverage.full.length === 1 ? '' : 's'} · sampled: ${a.coverage.sampled.length}. By rung: ${Object.entries(a.by_rung).map(([r, x]) => `L${r} ${x.correct}/${x.n}`).join(' · ')} · by kind: ${Object.entries(a.by_kind).map(([k, x]) => `${KIND_LABEL[k] || k} ${x.correct}/${x.n}`).join(' · ')}${tr.length ? ` · trend: ${tr.map((x) => `${Math.round(x.accuracy * 100)}%`).join(' → ')} → ${Math.round((a.score.correct / Math.max(1, a.score.items)) * 100)}%` : ''}. No rank.</p></section>
    ${lost.length > 0 && html`<section class="card causes" data-testid="causes"><h3><${Icon} name="target" /> Cause per lost item</h3>
      <ol class="loss-list">${lost.map((l) => { const it = lookup[l.item]; const c = p.causes[l.item] || l.suggested; return html`<li><div class="loss-top"><span class="mono">${it?.id}</span><span class="small muted">${model.info[l.topic]?.label} · ${KIND_LABEL[it?.kind] || ''} · review pass ${p.reviewPass[l.item] ? '✓' : '✗'}</span></div>
        <div class="cause-chips">${CAUSES.map((k) => html`<button class=${cx('chip', c === k && 'on', k === l.suggested && 'suggested')} onClick=${() => emit('analysis.confirm', { attempt, item: l.item, cause: k })}>${k}${k === l.suggested ? ' · suggested' : ''}</button>`)}</div>
        <div class="btn-row"><button class="btn ghost sm" onClick=${() => { setCtx({ topic: l.topic, section: `Analysis · ${it?.id}`, item: it?.id, check: false, beat: null, beatTitle: '' }); openTutor({ text: `About ${it?.id}: ` }); }}>Ask about this item</button>${!p.voided.has(l.item) && html`<button class="btn ghost sm" onClick=${() => emit('void', { attempt, item: l.item, reason: 'disputed key' })}>Dispute the key</button>`}</div>
        ${it?.solution_md && html`<details><summary class="small">Worked solution</summary><${Md} src=${it.solution_md} /></details>`}</li>`; })}</ol></section>`}
    ${flags.length > 0 && html`<section class="card"><h3><${Icon} name="shield" /> Your flags, now doubts</h3><ul>${flags.map((f) => html`<li class="small">${f.item} · ${f.reason}${f.note ? `: ${f.note}` : ''} <button class="btn ghost sm" onClick=${() => { setCtx({ topic: lookup[f.item]?.topic, section: `Flag · ${f.item}`, item: f.item, check: false, beat: null, beatTitle: '' }); openTutor({ text: `I flagged ${f.item} (${f.reason}). ` }); }}>Ask about it</button></li>`)}</ul></section>`}
    <section class="card actions-card" data-testid="actions"><h3><${Icon} name="bridge" /> ${a.actions.length ? `${a.actions.length} action${a.actions.length > 1 ? 's' : ''}` : 'No actions'} · Today changes</h3>
      ${a.actions.length ? html`<ol>${a.actions.map((x, i) => html`<li><b>${x.kind}</b> · ${model.info[x.target]?.label || ''} ${x.minutes ? `· ${x.minutes} min` : ''}<div class="small muted">${x.reason}${x.auto ? ' · auto-accepted (inside the scaffold)' : ''}</div>
        ${!x.auto && !p.analysisDone && html`<label class="pick small"><input type="checkbox" checked=${!!accepted[i]} onChange=${(e) => setAccepted({ ...accepted, [i]: e.target.checked })} /> Accept this diff (it adds time beyond the 30-minute scaffold)</label>`}</li>`)}</ol>` : html`<p class="small muted">Nothing to repair.</p>`}
      <p class="small muted">${a.narrative_md.replace(/\*/g, '')}</p>
      ${p.analysisDone ? html`<p class="ok-text">Analysis done. Today’s plan has been rebuilt.</p><a class="btn primary" href="#/">See Today</a>` : html`<button class="btn primary" data-testid="finish-analysis" onClick=${finish}>Accept and update Today</button>`}
    </section>`}
  </div>`;
}

export function RevisionPage({ obId }) {
  const { derived, content } = useStore();
  const courseId = activeCourse();
  const { model, plan } = todayPlan(derived, content, courseId);
  const it = plan.items.find((x) => x.kind === 'paper' && x.ref === obId);
  const topics = (it?.part || it?.ob?.entries || []).map((e) => e.id);
  return html`<div class="page narrow revision-page" data-testid="revision"><div class="crumbs"><a href="#/">Today</a><span>›</span><span>Revision sheet</span></div>
    <h1 class="display">Revision sheet</h1><p class="lede">Six minutes: each covered topic's recap card, plus your notes.</p>
    ${topics.map((id) => { const t = content.courses.atlas.topics[id]; const r = t?.recap || {}; return t && html`<section class="recap-card"><div class="kicker">${model.info[id].label} ${t.title}</div>${r.formula && html`<div class="recap-row"><b>Formula</b><${Md} src=${r.formula} inline /></div>`}${r.template && html`<div class="recap-row"><b>Template</b><${Md} src=${r.template} inline /></div>`}${r.pitfall && html`<div class="recap-row pitfall"><b>Pitfall</b><${Md} src=${r.pitfall} inline /></div>`}</section>`; })}
    <div class="btn-row"><button class="btn primary" onClick=${() => { emit('revision.done', { ref: obId, minutes: 6 }); location.hash = '#/'; }}>Done: back to Today</button></div></div>`;
}
