import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany, todayIndex, now, getDraft, setDraft, getState } from '../store.js';
import { assemblePaper, partItems, topicMinutes } from '../core/blueprint.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { obligations, sizePart, partMinutes, papersFor, retestOf, secondTryOf } from '../core/obligations.js';
import { unitTestState, testLine, needWords } from '../core/unittest.js';
import { UnitRunner } from './unitrunner.js';
import { UnitResult, PartDone } from './unitresult.js';
import { analyse } from '../core/analysis.js';
import { isUnitPaper2, READ_RULE } from '../core/evidence.js';
import { analysisMinutes } from '../core/contracts.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, fetchSealed, itemLookup } from '../plan.js';
import { stepCopy, earlierWords } from '../core/next.js';
import { ItemBody } from './items.js';
import { CodeTask } from './codetask.js';
import { Modal } from './ui.js';
import { setCtx, openTutor, setCheckMode } from './tutor.js';
import { RunnerHead, Runner, ResultView, NextLink, nextWay, Dots } from './runner.js';
import { courseOfTopic, go, onwardFrom } from '../learner.js';
import { topicOnDesk } from './desk/frame.js';
import { DeskIntro } from './desk/paper-end.js';
import { Button, Chip, Field, Textarea } from './kit.js';

const courseOfPaper = (content, p) => courseOfTopic(content, p.manifest.topics[0]?.id) || getState().settings.course;

// The end of a unit, a retest after it, and the second try at a lesson's writing: no clock and no hand-in by itself,
// stopping between lessons is normal, and the page says so.
export const GENTLE = new Set(['unit', 'retest', 'lab-check']);
export const isGentle = (p) => GENTLE.has(p?.kind);

export function StartPaper({ obId }) {
  const { derived, content, state } = useStore();
  // the address says which course: its unit or lesson. A link can be opened before any course has been chosen.
  const about = obId.slice(obId.indexOf(':') + 1);
  const courseId = Object.keys(derived.models).find((c) => derived.models[c].units[about] || derived.models[c].info[about]) || state.settings.course || Object.keys(derived.models)[0];
  const [err, setErr] = useState(null);
  const [left, setLeft] = useState([]); // asked for before it is open: the lessons still to do
  const [ready, setReady] = useState(null); // a gentle paper, assembled and not yet started
  const begin = ({ ob, res, lookup, attempt, early, first, plannedMin }) => {
    emitMany([
      ['paper.created', { attempt, blueprint: ob.blueprint, manifest: { ...res.manifest, partition: [first.filter((id) => res.manifest.topics.some((t) => t.id === id))] } }],
      ['paper.meta', { attempt, meta: { obligation: ob.obligation, unit: ob.unit ?? derived.models[courseId].info[res.manifest.topics[0]?.id]?.unit, ...(early ? { early: true } : {}), ...(ob.chance ? { chance: true } : {}), recall: !!ob.recall, minutes: topicMinutes(res.manifest, lookup), codeRetained: ob.entries.filter((e) => e.code && e.qualification === 'retained').map((e) => e.id), pending: res.pending, plannedPart: first, plannedMin } }],
    ]);
    location.replace(`#/test/${attempt}`);
  };
  useEffect(() => {
    (async () => {
      const { model, plan, day } = todayPlan(derived, content, courseId);
      const E = derived.E;
      const item = plan.items.find((x) => x.kind === 'paper' && x.ref === obId);
      let ob = item?.ob || obligations(model, E, day).list.find((o) => o.id === obId);
      let early = false;
      // every lesson of the unit is done and the learner is ahead of the plan: they may take the test now
      if (!ob && obId.startsWith('unit:')) { const t = unitTestState(model, E, obId.slice(5), day); if (t.ob) { ob = t.ob; early = t.status === 'early'; } }
      // a second try, or questions that come back, are never locked: the plan only suggests a day
      if (!ob && /^(retest|lab):/.test(obId)) {
        const id = obId.slice(obId.indexOf(':') + 1);
        const o = obId.startsWith('lab:') ? secondTryOf(model, E, id, day) : retestOf(model, E, id, day);
        if (o) { ob = o; early = o.dueDay > day || o.ready === false; }
      }
      if (!ob) {
        const t = obId.startsWith('unit:') && model.units[about] ? unitTestState(model, E, about, day) : null;
        if (t?.status === 'missing') setLeft(t.missing.map((x) => ({ id: x.id, title: model.info[x.id].title, say: needWords(model, E, x.id, x.need) })));
        setErr(t && t.status !== 'taken' ? testLine(t, day) : 'This test is not waiting for you today.');
        return;
      }
      if (ob.attempt) { location.replace(`#/test/${ob.attempt}`); return; }
      const open = papersFor(E, ob.obligation).find((p) => p.status === 'open');
      if (open) { location.replace(`#/test/${open.attempt}`); return; }
      const sealed = await fetchSealed(ob.entries.map((e) => e.id));
      const lookup = itemLookup(content, sealed);
      const attempt = `${ob.kind}-${dateOf(day)}-${Math.floor(now() / 1000) % 100000}`;
      const res = assemblePaper({ ob, model, E, sealed, items: content.courses.atlas.items, attempt });
      if (!res.manifest.topics.length) {
        emit('paper.none', { obligation: ob.obligation, ...(ob.kind === 'lab-check' && res.pending.some((x) => x.why === 'no task for this lesson') ? { noTask: true } : {}) });
        setErr('There is nothing to ask here yet: the questions are still being written. Nothing waits for it.');
        return;
      }
      const first = item?.part?.map((e) => e.id) || res.manifest.topics.map((t) => t.id);
      const made = { ob, res, lookup, attempt, early, first, plannedMin: item?.min ?? null, model };
      if (GENTLE.has(ob.kind)) setReady(made); else begin(made);
    })().catch((e) => setErr(String(e.message || e)));
  }, [obId]);
  if (err) return html`<div class="page v2-page narrow"><h1 class="display">Not ready yet</h1><p class="lede">${err}</p>${left.length > 0 && html`<ul class="intro-list" data-testid="still-to-do">${left.map((x) => html`<li key=${x.id}><b>${x.title}</b><span class="muted"> · ${x.say}</span></li>`)}</ul>`}<p><${NextLink} courseId=${courseId} primary /></p></div>`;
  if (!ready) return html`<div class="page v2-page narrow"><p class="muted">Getting it ready…</p></div>`;
  if (ready.res.manifest.topics.every((t) => topicOnDesk(content.courses.courses[courseId], t.id))) return html`<${DeskIntro} ...${introOf({ ...ready, courseId, content })} courseId=${courseId} model=${ready.model} onStart=${() => begin(ready)} />`;
  return html`<${Intro} ...${ready} courseId=${courseId} content=${content} onStart=${() => begin(ready)} />`;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What is coming, how long it honestly takes, and that nothing about it is a race.
function introOf({ ob, res, lookup, model, courseId, content }) {
  const topics = res.manifest.topics;
  const minutes = Math.max(1, Math.round(Object.values(topicMinutes(res.manifest, lookup)).reduce((a, b) => a + b, 0)));
  const what = (t) => {
    const code = t.items.filter((id) => lookup[id]?.class === 'code').length;
    const q = t.items.length - code;
    return [q ? count(q, 'question') : null, code ? `${code === 1 ? 'something' : `${code} things`} to write` : null].filter(Boolean).join(' and ');
  };
  const second = ob.kind === 'lab-check';
  const unit = ob.unit ?? model.info[topics[0].id]?.unit;
  const title = ob.kind === 'unit' ? model.units[unit]?.title : model.info[topics[0].id]?.title;
  const id = topics[0].id;
  const practise = second && (content.courses.atlas.items[id] || []).some((x) => x.use === 'set' && x.class === 'code') ? `#/practice/one/${courseId}/${id}` : `#/practice/topic/${courseId}/${id}`;
  const writing = topics.some((t) => t.items.some((i) => lookup[i]?.class === 'code'));
  const lead = ob.kind === 'unit' ? (writing ? 'Lesson by lesson, in the order you learned them: a few questions, and where the lesson teaches you to write something, you write it.' : 'Lesson by lesson, in the order you learned them: a few questions on each.')
    : ob.chance ? `The test before this one did not ask enough about ${model.info[id].title} to say what you can do. This is one short go, once.`
      : second ? 'You can read this. Writing it is the next step, with a new task.' : 'A few new questions on the part to go back to.';
  return { ob, topics, minutes, what, second, title, lead, practise, unit };
}
function Intro({ onStart, courseId, model, ...rest }) {
  const { ob, topics, minutes, what, second, title, lead, practise } = introOf({ courseId, model, ...rest });
  return html`<div class="page v2-page narrow intro-page" data-testid="paper-intro">
    <p class="kicker">${ob.kind === 'unit' ? 'The end of the unit' : second ? 'Second try' : 'One more go'}</p>
    <h1 class="display">${title}</h1>
    <p class="lede">${lead}</p>
    ${second && html`<p class="intro-tip" data-testid="practise-first">A tip first: write one practice task from this lesson before you start. Writing is a different skill from reading, and one warm-up makes this go much easier. <a href=${practise} onClick=${(e) => { e.preventDefault(); go(courseId, practise); }}>Practise one task</a></p>`}
    <ul class="intro-list">${topics.map((t) => html`<li key=${t.id}><b>${model.info[t.id].title}</b>${t.extra ? html` <span class="small muted">(extra)</span>` : ''}<span class="muted"> · ${what(t)}</span></li>`)}</ul>
    <p data-testid="intro-time">About ${count(minutes, 'minute')}, reading slowly. There is no clock: stop between lessons or in the middle, and come back when you like. What you have done is kept.</p>
    <p class="small muted">No hints here, and the tutor waits until you have handed in.</p>
    <div class="cta-row"><${Button} variant="primary" size="lg" data-testid="start-paper" onClick=${onStart}>${second ? 'Start now' : 'Start'}</${Button}>
      <${Button} variant="quiet" href="#/">Not now</${Button}></div>
  </div>`;
}

function closeStale(p, partNo, lookup) {
  const saved = getDraft(`paper:${p.attempt}:${partNo}`) || {};
  submitPart(p, partNo, p.parts[partNo], lookup, saved.answers || {}, saved.meta || {}, { stale: true });
}

export function submitPart(p, partNo, part, lookup, answers, meta, { timeout = false, stale = false, code = null } = {}) {
  const evs = [];
  let blanks = 0;
  if (code) evs.push(['paper.meta', { attempt: p.attempt, meta: { [`part${partNo}`]: { answers, checks: code } } }]);
  for (const id of part.items) {
    const it = lookup[id];
    if (!it) continue;
    const m = meta[id] || {};
    const res = it.class === 'code' ? (code ? (code[id] ? { correct: !!code[id].correct } : null) : m.code ? { correct: !!m.code.correct } : null) : isAnswered(it, answers[id]) ? gradeItem(it, answers[id]) : null;
    if (!res) blanks++;
    evs.push(['graded', { item: id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'paper', ref: p.attempt, slot: null, correct: !!res?.correct, blank: !res, ...(!res && (timeout || stale) ? { timeout: true } : {}), first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: Math.round((m.ms || 0) / 1000), changes: m.changes || 0, misconception: res?.misconception || null, marked: false }]);
  }
  evs.push(['paper.submitted', { attempt: p.attempt, part: partNo, rule: READ_RULE, answered: part.items.length - blanks, blanks, minutes: Math.round(Object.values(meta).reduce((a, m) => a + (m.ms || 0), 0) / 60000) }]);
  emitMany(evs);
  setDraft(`paper:${p.attempt}:${partNo}`, undefined);
}

export function TestPage({ attempt }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const p = E.papers[attempt];
  const courseId = p ? courseOfPaper(content, p) : null;
  const model = courseId && derived.models[courseId];
  const [sealed, setSealed] = useState(null);
  useEffect(() => { if (p) fetchSealed(p.manifest.topics.map((t) => t.id)).then(setSealed); }, [attempt]);
  useEffect(() => { setCheckMode(true); return () => setCheckMode(false); }, []);
  const lookup = sealed && itemLookup(content, sealed);
  const day = todayIndex();
  const open = p ? p.parts.findIndex((x) => x.startedDay != null && x.submittedDay == null) : -1;
  const remaining = p ? p.manifest.topics.filter((t) => !p.parts.some((x) => x.topics.includes(t.id))) : [];
  useEffect(() => {
    if (!p || !lookup) return;
    if (open >= 0 && p.parts[open].startedDay < day && !isGentle(p)) closeStale(p, open, lookup);
    else if (open < 0 && remaining.length && p.status === 'open') {
      const planned = p.parts.length === 0 && p.meta?.plannedPart ? remaining.filter((t) => p.meta.plannedPart.includes(t.id)) : null;
      const entries = remaining.map((t) => ({ id: t.id, qualification: t.qualification, minutes: p.meta?.minutes?.[t.id] }));
      const { plan } = todayPlan(derived, content, courseId);
      const M = Math.min(60, Math.max(10, plan.D_day - (plan.items.find((x) => x.kind === 'review')?.min || 0) - plan.debrief));
      const part = planned?.length ? planned.map((t) => entries.find((e) => e.id === t.id)) : sizePart(entries, model.info, M);
      const topics = (part.length ? part : entries.slice(0, 1)).map((e) => e.id);
      emitMany([['paper.cut', { attempt, part: p.parts.length, topics, minutes: partMinutes(entries.filter((e) => topics.includes(e.id)), model.info), items: partItems(p.manifest, topics, lookup, attempt) }], ['paper.started', { attempt, part: p.parts.length }]]);
    }
  }, [attempt, open, remaining.length, !!lookup]);
  if (!p || !model) return html`<div class="page v2-page narrow"><p>This test could not be found. <a href="#/">Go home</a></p></div>`;
  if (!sealed) return html`<div class="page v2-page narrow"><p class="muted">Opening your test…</p></div>`;
  if (p.status === 'done' || (open < 0 && !remaining.length)) { location.replace(`#/analysis/${attempt}`); return null; }
  if (open >= 0 && isGentle(p)) return html`<${UnitRunner} key=${`${attempt}:${open}`} p=${p} partNo=${open} lookup=${lookup} model=${model} />`;
  if (open < 0) return html`<div class="page v2-page narrow"><p class="muted">Getting the next part ready…</p></div>`;
  return html`<${TestRunner} key=${`${attempt}:${open}`} p=${p} partNo=${open} lookup=${lookup} model=${model} />`;
}

function paperTitle(p, model) {
  return stepCopy({ kind: 'paper', ob: { kind: p.kind, unit: p.meta?.unit } }, model).title;
}

function TestRunner({ p, partNo, lookup, model }) {
  const { content } = useStore();
  const part = p.parts[partNo];
  const key = `paper:${p.attempt}:${partNo}`;
  const saved = getDraft(key) || {};
  const [answers, setAnswers] = useState(saved.answers || {});
  const [meta, setMeta] = useState(saved.meta || {});
  const [cur, setCur] = useState(0);
  const [flag, setFlag] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [, setTick] = useState(0);
  const enter = useRef(now());
  const startedAt = useRef(saved.startedAt || now());
  const items = part.items.map((id) => lookup[id]).filter(Boolean);
  const it = items[cur];
  const left = Math.max(0, part.minutes * 60 - Math.round((now() - startedAt.current) / 1000));
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 15000); return () => clearInterval(i); }, []);
  useEffect(() => { setDraft(key, { answers, meta, startedAt: startedAt.current }); }, [answers, meta]);
  useEffect(() => { setCtx({ topic: null, section: 'Test', beat: null, beatTitle: '', item: null, check: true }); }, []);
  useEffect(() => { if (left === 0) finish(true); }, [left === 0]);
  const stamp = (i) => { const id = it?.id; const ms = now() - enter.current; enter.current = now(); if (id) setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), ms: (m[id]?.ms || 0) + ms, visited: true } })); setCur(i); };
  const setAns = (id, v) => { setAnswers((a) => ({ ...a, [id]: v })); setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), changes: (m[id]?.changes || 0) + 1 } })); };
  const onCode = (c) => { const r = gradeItem(it, answers[it.id] ?? emptyResponse(it), { code: c }); setMeta((m) => ({ ...m, [it.id]: { ...(m[it.id] || {}), code: c.submitted ? { correct: !!r?.correct } : m[it.id]?.code } })); };
  const finish = (timeout = false) => {
    const id = items[cur]?.id;
    const m = { ...meta, [id]: { ...(meta[id] || {}), ms: (meta[id]?.ms || 0) + (now() - enter.current) } };
    submitPart(p, partNo, part, lookup, answers, m, { timeout });
    location.hash = `#/analysis/${p.attempt}`;
  };
  const answeredN = items.filter((x) => (x.class === 'code' ? !!meta[x.id]?.code : isAnswered(x, answers[x.id]))).length;
  const last = cur >= items.length - 1;
  const submit = () => (answeredN < items.length ? setConfirm(true) : finish(false));
  return html`<div class=${cx('page runner-page test-page', it?.class === 'code' && 'is-code')} data-testid="test-runner">
    <${RunnerHead} title=${paperTitle(p, model)} step=${cur + 1} total=${items.length} label="Save and leave" />
    <p class="test-note small muted" data-testid="test-note">No hints in a test. About ${Math.max(1, Math.ceil(left / 60))} min left.</p>
    ${it && html`<article class="runner-card" data-testid="runner-card">
      <div class="rc-meta"><${Dots} level=${it.level} /></div>
      <div class=${cx('q', 'item-card', 'bare', 'embedded', `k-${it.kind}`)} data-item=${it.id} data-kind=${it.kind}>
        ${it.class === 'code' ? html`<${CodeTask} key=${it.id} item=${it} exam=${{ value: typeof answers[it.id] === 'string' ? answers[it.id] : '', onChange: (v) => setAns(it.id, v), onResult: onCode }} />`
          : html`<${ItemBody} key=${it.id} item=${it} profiles=${content.courses.profiles} value=${answers[it.id] ?? emptyResponse(it)} set=${(v) => setAns(it.id, v)} seed=${p.attempt} onCode=${onCode} labelCtx=${{ paperKind: p.kind, ctx: 'paper' }} />`}
      </div>
      <footer class="rc-foot">
        <${Button} variant="ghost" disabled=${cur === 0} onClick=${() => stamp(cur - 1)}>Back</${Button}>
        <span class="grow"></span>
        ${last ? html`<${Button} variant="primary" data-testid="submit-test" onClick=${submit}>Submit test</${Button}>` : html`<${Button} variant="primary" data-testid="test-next" onClick=${() => stamp(cur + 1)}>Next</${Button}>`}
      </footer>
    </article>`}
    <${Button} class="fab flag-fab" data-testid="flag-fab" aria-label="Flag question" icon="shield" iconSize=${18} onClick=${() => setFlag(true)}><span>Flag question</span></${Button}>
    ${flag && html`<${FlagModal} attempt=${p.attempt} item=${it.id} n=${cur + 1} onClose=${() => setFlag(false)} />`}
    ${confirm && html`<${Modal} title="Submit your test?" onClose=${() => setConfirm(false)}><p>${answeredN} of ${items.length} answered. A question you leave blank just counts as not answered.</p><div class="btn-row"><${Button} variant="primary" data-testid="confirm-submit" onClick=${() => finish(false)}>Submit</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Keep going</${Button}></div></${Modal}>`}
  </div>`;
}

const FLAG_REASONS = [['unclear', 'Unclear'], ['wrong', 'Answer looks wrong'], ['broken', 'Something is broken'], ['other', 'Other']];

export function FlagModal({ attempt, item, n, onClose }) {
  const [reason, setReason] = useState('unclear');
  const [note, setNote] = useState('');
  return html`<${Modal} title=${`Flag question ${n}`} onClose=${onClose}>
    <div class="flag-form" data-testid="flag-form"><p class="small muted">Your tutor stays out of tests. We keep this flag and you can ask about it after you submit.</p>
      <div class="btn-row" role="group" aria-label="What is wrong with it?">${FLAG_REASONS.map(([r, l]) => html`<${Chip} on=${reason === r} onClick=${() => setReason(r)}>${l}</${Chip}>`)}</div>
      <${Field} label="Anything to add? (optional)">${(fp) => html`<${Textarea} rows="2" value=${note} onInput=${(e) => setNote(e.target.value)} ...${fp} />`}</${Field}>
      <div class="btn-row"><${Button} variant="primary" data-testid="flag-save" onClick=${() => { emit('paper.flag', { attempt, item, reason, note }); onClose(); }}>Flag</${Button}></div></div>
  </${Modal}>`;
}

function useAnalysis(attempt) {
  const { derived, content } = useStore();
  const p = derived.E.papers[attempt];
  const [sealed, setSealed] = useState(null);
  useEffect(() => { if (p) fetchSealed(p.manifest.topics.map((t) => t.id)).then(setSealed); setCtx({ topic: null, section: 'Test result', beat: null, beatTitle: '', check: false }); }, [attempt]);
  if (!p || !sealed) return { p, ready: false };
  const courseId = courseOfPaper(content, p);
  const model = derived.models[courseId];
  const lookup = itemLookup(content, sealed);
  if (p.status !== 'done') return { p, ready: true, courseId, model, lookup };
  const a = analyse({ paper: p, lookup, model, E: derived.E, day: todayIndex() });
  return { p, ready: true, courseId, model, lookup, E: derived.E, a, pending: a._losses.filter((l) => p.reviewPass[l.item] == null && !p.voided.has(l.item)) };
}

function finishAnalysis(p, a) {
  if (p.analysisDone) return;
  emitMany([
    ...a.actions.map((x, i) => [x, i]).filter(([x]) => !x.auto).map(([, i]) => ['plan.diff', { diff: `${p.attempt}-a${i}`, status: 'accepted' }]),
    ['analysis.done', { attempt: p.attempt, minutes: analysisMinutes(p.parts.reduce((s, x) => s + x.minutes, 0)), actions: a.actions.map((x) => (x.auto ? x : { ...x, accepted: true })) }],
  ]);
}

export function ResultPage({ attempt, retry, only }) {
  const r = useAnalysis(attempt);
  if (!r.p) return html`<div class="page v2-page narrow"><p>This test could not be found. <a href="#/">Go home</a></p></div>`;
  if (!r.ready) return html`<div class="page v2-page narrow"><p class="muted">Marking your test…</p></div>`;
  const { p, a, model, courseId } = r;
  // a unit paper of the new rule, and a second try, are told as the learner's work, lesson by lesson
  const theirWork = isUnitPaper2(p) || p.kind === 'lab-check';
  if (p.status !== 'done' && isGentle(p)) return html`<${PartDone} p=${p} model=${model} lookup=${r.lookup} partNo=${p.parts.reduce((n, x, i) => (x.submittedDay != null ? i : n), 0)} courseId=${courseId} way=${nextWay(courseId)} next=${html`<${NextLink} courseId=${courseId} />`} />`;
  if (p.status !== 'done') return html`<${ResultView} title="Part done" score="Saved" takeaway="The rest of this test is planned for your next study day." primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  if (retry) return html`<${ReviewPass} key=${attempt} r=${r} only=${only} />`;
  const lost = a._losses;
  const weak = a._topics.filter((t) => !/→ (Proven|Retained)|kept/.test(t.evidence_change) && t.wrong + t.skipped > 0);
  // only a fix-up with work in it is put in the plan
  const fix = a.actions.some((x) => x.minutes > 0);
  const pendingQ = r.pending.filter((l) => !l.code);
  const takeaway = !lost.length ? 'Full marks. This unit is locked in.' : weak.length ? `Shaky on ${model.info[weak[0].topic]?.title || 'one topic'}. ${fix ? 'A short fix-up comes next.' : 'It comes back in a later check.'}` : `You missed ${lost.length}, but every topic held up.`;
  // A fix-up still to be accepted comes first, and a plan kept now would be kept without it.
  const { n, ahead } = p.analysisDone || !fix ? onwardFrom(courseId, p.manifest.topics.map((t) => t.id), { peek: true, analysed: attempt }) : { n: null, ahead: null };
  const on = (to) => (e) => { e.preventDefault(); finishAnalysis(p, a); go(courseId, to); };
  const to = ahead ? ahead.href : `#/next/${courseId}`;
  const way = { words: ahead ? ahead.label : n?.item && n.copy?.title ? `Next: ${n.copy.title}` : 'Go on', href: to, onClick: on(to), testid: 'result-next' };
  const others = [...(pendingQ.length ? [{ words: 'Try the missed questions again', href: `#/analysis/${attempt}/retry`, testid: 'retry-missed' }] : []), ...(ahead ? [{ words: earlierWords(n), href: `#/next/${courseId}`, onClick: on(`#/next/${courseId}`), testid: 'result-plan' }] : [])];
  const next = html`<${Button} variant=${r.pending.length ? 'quiet' : 'primary'} size=${r.pending.length ? 'md' : 'lg'} data-testid="result-next" href=${to} iconRight=${r.pending.length ? null : 'arrow'} iconSize=${15} onClick=${on(to)}>${ahead ? ahead.label : r.pending.length ? 'Skip to what’s next' : 'Next'}</${Button}>
    ${ahead && html`<${Button} variant="quiet" data-testid="result-plan" href=${`#/next/${courseId}`} onClick=${on(`#/next/${courseId}`)}>${earlierWords(n)}</${Button}>`}`;
  const flags = p.flags || [];
  const more = flags.length > 0 && html`<section class="flags"><p class="small muted">You flagged ${flags.length} question${flags.length > 1 ? 's' : ''}.</p>${flags.map((f) => html`<${Button} variant="ghost" size="sm" onClick=${() => { setCtx({ topic: r.lookup[f.item]?.topic, section: 'Flagged question', item: f.item, check: false, beat: null, beatTitle: '' }); openTutor({ text: `I flagged a test question (${f.reason}). ` }); }}>Ask about question ${p.parts.flatMap((x) => x.items).indexOf(f.item) + 1}</${Button}>`)}</section>`;
  if (theirWork) return html`<${UnitResult} p=${p} model=${model} courseId=${courseId} E=${r.E} lookup=${r.lookup} title=${`${p.kind === 'lab-check' ? 'Second try' : paperTitle(p, model)} · how it went`} next=${next} way=${way} others=${others} seen=${() => finishAnalysis(p, a)} more=${html`${pendingQ.length > 0 && html`<p><${Button} variant="quiet" data-testid="retry-missed" href=${`#/analysis/${attempt}/retry`}>Try the same missed questions again</${Button}></p>`}${more}`} />`;
  return html`<${ResultView} title=${`${paperTitle(p, model)} · result`} score=${`${a.score.correct} of ${a.score.items} right`} takeaway=${takeaway}
    primary=${r.pending.length ? html`<${Button} variant="primary" size="lg" data-testid="retry-missed" href=${`#/analysis/${attempt}/retry`}>Retry missed</${Button}>` : next}
    secondary=${r.pending.length ? next : null} more=${more} />`;
}

// `only`: the missed questions of one lesson, as its row on the result offers them.
function ReviewPass({ r, only }) {
  const { content } = useStore();
  const [rows] = useState(() => r.pending.filter((l) => !(isUnitPaper2(r.p) && l.code) && (!only || r.lookup[l.item]?.topic === only)).map((l) => ({ key: `pass:${l.item}`, item: r.lookup[l.item], seed: `${r.p.attempt}:review` })).filter((x) => x.item));
  const onAnswer = (row, res) => { emit('review.pass', { attempt: r.p.attempt, item: row.item.id, correct: !!res.correct }); return []; };
  if (!rows.length) { location.replace(`#/analysis/${r.p.attempt}`); return null; }
  return html`<${Runner} title="Retry missed" rows=${rows} mode="retry" onAnswer=${onAnswer} onDone=${() => location.replace(`#/analysis/${r.p.attempt}`)} leave=${`#/analysis/${r.p.attempt}`} testid="review-pass" />`;
}

export function RevisionPage({ obId }) {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  const { plan } = todayPlan(derived, content, courseId);
  const it = plan.items.find((x) => x.kind === 'paper' && x.ref === obId);
  const topics = (it?.part || it?.ob?.entries || []).map((e) => e.id);
  const done = () => { emit('revision.done', { ref: obId, minutes: 6 }); go(courseId, `#/next/${courseId}`); };
  return html`<div class="page v2-page narrow revision-page" data-testid="revision">
    <p class="kicker">Before your test</p><h1 class="display">Quick recap</h1>
    <p class="lede">The key idea and the usual trap for each topic in the test.</p>
    ${topics.map((id) => { const t = content.courses.atlas.topics[id]; const rc = t?.recap || {}; return t && html`<section class="recap-v2"><h3>${t.title}</h3><div data-content>${rc.formula && html`<${Md} src=${rc.formula} />`}${rc.pitfall && html`<p class="watch"><b>Watch out:</b> <${Md} src=${rc.pitfall} inline /></p>`}</div></section>`; })}
    <div class="cta-row"><${Button} variant="primary" size="lg" data-testid="revision-done" onClick=${done}>Start the test</${Button}></div>
  </div>`;
}
