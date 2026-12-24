import { unmark } from '../core/util.js';
import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, now, getDraft, setDraft, getState, getDerived } from '../store.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { setItems, mockPaper, bankItem, topicMisses, sectionsOf, topicQuestions, lastAttempt, answeredBank, poolFor, marksOf } from '../core/sections.js';
import { KINDS, statusOf } from '../kinds/index.js';
import { ItemBody } from './items.js';
import { Modal } from './ui.js';
import { setCtx, setCheckMode } from './tutor.js';
import { RunnerHead, Runner, ResultView, Dots } from './runner.js';
import { go } from '../learner.js';
import { useLessons, sectionStateOf, LessonState } from './generate.js';
import { SkipBar, CodeTask, AnswerTask } from './tryit.js';
import { StepBar, courseNext } from './stepbar.js';
import { Button, Chip, Field, Textarea } from './kit.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const minutesOf = (items) => Math.max(5, Math.round(items.length * 1.5));

const focusChange = () => {
  document.querySelector('[data-testid="change-box"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const input = document.getElementById('change-input');
  if (input && !input.disabled) input.focus({ preventScroll: true });
};

function SectionState({ courseId, section }) {
  const lessons = useLessons(courseId);
  return html`<div class="section-state" data-testid="section-writing"><${LessonState} courseId=${courseId} id=${section.id} state=${sectionStateOf(lessons, section.id)} what=${{ section: section.id }} failedLine="Couldn’t write this section" /></div>`;
}

const mark = (courseId, section, part, check, on) => emit('activity.mark', { course: courseId, activity: section.id, kind: section.kind, part, check, on });

function Tick({ courseId, section, part, label }) {
  const { state } = useStore();
  const on = marksOf(state.events, courseId, section.id).has(part);
  return html`<label class="pick activity-tick" data-testid="activity-tick"><input type="checkbox" class="tick-box" checked=${on} onChange=${(e) => mark(courseId, section, part, null, e.target.checked)} /> ${label}</label>`;
}

function Checks({ courseId, section, part, checks }) {
  const { state } = useStore();
  const m = marksOf(state.events, courseId, section.id);
  return html`<ul class="done-checks" data-testid="done-checks">${checks.map((x, i) => html`<li><label class="pick"><input type="checkbox" class="tick-box" data-testid="done-check" checked=${m.has(part, i)} onChange=${(e) => mark(courseId, section, part, i, e.target.checked)} /> <${Md} src=${x} inline /></label></li>`)}</ul>`;
}

const UI = { html, Md, cx, useStore, emit, SectionState, Tick, Checks, focusChange, SkipBar, CodeTask, AnswerTask };
const BODY = {};
const bodyOf = (kind) => (BODY[kind] ||= KINDS[kind]?.view(UI) || null);

function statusFor(content, state, courseId, s) {
  return statusOf(s, { events: state.events, course: courseId, content, pool: () => poolFor(content, courseId, getDerived().E) });
}

export function ActivityBody({ courseId, section }) {
  const { content } = useStore();
  const Body = bodyOf(section.kind);
  return Body ? html`<${Body} courseId=${courseId} section=${section} content=${content} />` : null;
}

export function Sections({ courseId, after = 'end', list: given = null }) {
  const { content, state } = useStore();
  const list = given || sectionsOf(content, courseId).filter((s) => s.after === after);
  if (!list.length) return null;
  return html`<div class="course-sections">${list.map((s) => {
    const st = statusFor(content, state, courseId, s);
    return html`<section class=${cx('course-section', st.done && 'done')} data-testid="course-section" data-kind=${s.kind} data-section=${s.id} data-done=${st.done ? 'yes' : 'no'}>
      <h2 class="cs-title"><span class="cs-mark" aria-hidden="true">${st.done ? '✓' : '◆'}</span>${s.title}</h2>
      <p class="small muted cs-blurb">${s.blurb}${st.done ? html` · <span data-testid="activity-done">Done</span>` : ''}</p>
      <${ActivityBody} courseId=${courseId} section=${s} />
    </section>`;
  })}</div>`;
}

export function ActivityPage({ courseId, sectionId }) {
  const { content, state } = useStore();
  const s = sectionsOf(content, courseId).find((x) => x.id === sectionId);
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: s?.title || 'Course', selection: '' }), [courseId, sectionId]);
  if (!s) return html`<div class="page v2-page narrow"><p>This could not be found. <a href=${`#/c/${courseId}`}>Back to your course</a></p></div>`;
  const done = statusFor(content, state, courseId, s).done;
  const title = content.courses.courses[courseId]?.course.title || 'Your course';
  // Done: Next is the course's real next step (marigold). Not done yet: Next quietly opens the next step on the path.
  const next = done ? (() => { const x = courseNext(courseId); return { label: x.label, href: x.href, primary: true }; })() : null;
  const bar = html`<${StepBar} courseId=${courseId} here=${{ type: 'activity', id: s.id }} next=${next} />`;
  if (s.kind === 'try-it' && s.tryit) {
    // A Try it is a place to work: the task beside the editor or the draft, wide, not a reading column.
    return html`<div class="page work-page activity-page" data-testid="activity-page" data-section=${s.id}>
      <div class="work-top"><a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${title}</a>
        ${done && html`<span class="done-pill"><${Icon} name="check" size=${13} /> <span data-testid="activity-done">Done</span></span>`}</div>
      <${ActivityBody} courseId=${courseId} section=${s} />
      ${bar}
    </div>`;
  }
  return html`<div class="page v2-page narrow activity-page" data-testid="activity-page" data-section=${s.id}>
    <a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${title}</a>
    <${Sections} courseId=${courseId} list=${[s]} />
    ${bar}
  </div>`;
}

function paperFor(content, courseId, sectionId, setId, mode = null) {
  const sections = sectionsOf(content, courseId);
  const titleOf = (t) => content.courses.atlas.topics[t]?.title || t;
  if (sectionId === 'topic') {
    const rows = topicQuestions(sections, setId);
    return { title: `Asked before · ${titleOf(setId)}`, items: rows.map((r) => bankItem(r.section, r.q, r.set)), minutes: minutesOf(rows) };
  }
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return null;
  if (section.kind === 'mock-exam') {
    const n = Number(/^mock-(\d+)$/.exec(setId)?.[1] || 0);
    if (!n) return null;
    const sat = mode === 'test' ? getDraft(`bank:${courseId}:${sectionId}:${setId}`)?.ids : lastAttempt(getState().events, courseId, sectionId, setId)?.items.map((r) => r.item);
    const p = mockPaper(section, n, poolFor(content, courseId, getDerived().E), sat || null);
    return { title: p.title, items: p.items, minutes: p.minutes, pass: section.mock.pass_pct || null };
  }
  const set = section.sets?.find((x) => x.id === setId);
  return set ? { title: set.title, items: setItems(section, setId), minutes: set.minutes, set } : null;
}

export function BankPage({ courseId, sectionId, setId, mode }) {
  const { content, state } = useStore();
  const [paper] = useState(() => paperFor(content, courseId, sectionId, setId, mode));
  if (!paper || !paper.items.length) return html`<div class="page v2-page narrow"><p>This paper could not be found. <a href=${`#/c/${courseId}`}>Back to your course</a></p></div>`;
  if (mode === 'result') return html`<${BankResult} courseId=${courseId} sectionId=${sectionId} setId=${setId} paper=${paper} />`;
  if (mode === 'test') return html`<${BankTest} courseId=${courseId} sectionId=${sectionId} setId=${setId} paper=${paper} />`;
  const last = lastAttempt(state.events, courseId, sectionId, setId);
  const missed = new Set((last?.items || []).filter((r) => !r.correct).map((r) => r.item));
  const items = mode === 'retry' ? paper.items.filter((it) => missed.has(it.id)) : paper.items;
  return html`<${BankPractice} key=${mode} courseId=${courseId} sectionId=${sectionId} setId=${setId} paper=${paper} items=${items} retry=${mode === 'retry'} />`;
}

function record(courseId, sectionId, setId, paper, mode, results, extra = {}) {
  const rows = paper.items.filter((it) => results[it.id]).map((it) => ({ item: it.id, topic: it.topic, correct: !!results[it.id].correct, blank: !!results[it.id].blank }));
  return emit('activity.paper', { course: courseId, activity: sectionId, set: setId, mode, title: paper.title, items: rows, correct: rows.filter((r) => r.correct).length, total: rows.length, ...extra });
}

function BankPractice({ courseId, sectionId, setId, paper, items, retry }) {
  const results = useRef({});
  useEffect(() => setCtx({ topic: null, course: courseId, section: paper.title, beat: null, beatTitle: '', item: null }), []);
  const rows = items.map((it) => ({ key: `bank:${it.id}`, item: it, seed: `bank:${setId}`, label: it.bank?.flagged ? 'Check this answer' : null }));
  const onAnswer = (row, r) => { results.current[row.item.id] = { correct: !!r.correct }; return []; };
  const onDone = () => { record(courseId, sectionId, setId, { ...paper, items }, retry ? 'retry' : 'practice', results.current); location.hash = `#/bank/${courseId}/${sectionId}/${setId}/result`; };
  return html`<${Runner} title=${retry ? `Retry missed · ${paper.title}` : paper.title} rows=${rows} onAnswer=${onAnswer} onDone=${onDone} leave=${`#/c/${courseId}`} testid="bank-runner" />`;
}

const FLAG_REASONS = [['unclear', 'Unclear'], ['wrong', 'Answer looks wrong'], ['other', 'Other']];

function BankTest({ courseId, sectionId, setId, paper }) {
  const { content } = useStore();
  const key = `bank:${courseId}:${sectionId}:${setId}`;
  const saved = getDraft(key) || {};
  const [answers, setAnswers] = useState(saved.answers || {});
  const [flags, setFlags] = useState(saved.flags || []);
  const [cur, setCur] = useState(0);
  const [flag, setFlag] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [, setTick] = useState(0);
  const startedAt = useRef(saved.startedAt || now());
  const items = paper.items;
  const it = items[cur];
  const left = Math.max(0, paper.minutes * 60 - Math.round((now() - startedAt.current) / 1000));
  useEffect(() => { setCheckMode(true); setCtx({ topic: null, section: 'Test', beat: null, beatTitle: '', item: null, check: true }); const i = setInterval(() => setTick((x) => x + 1), 15000); return () => { clearInterval(i); setCheckMode(false); }; }, []);
  useEffect(() => { setDraft(key, { answers, flags, startedAt: startedAt.current, ids: items.map((x) => x.id) }); }, [answers, flags]);
  useEffect(() => { if (left === 0) finish(); }, [left === 0]);
  const finish = () => {
    const results = Object.fromEntries(items.map((x) => { const a = answers[x.id]; const r = isAnswered(x, a) ? gradeItem(x, a) : null; return [x.id, { correct: !!r?.correct, blank: !r }]; }));
    record(courseId, sectionId, setId, paper, 'test', results, { minutes: Math.max(1, Math.round((now() - startedAt.current) / 60000)), flags });
    setDraft(key, undefined);
    location.hash = `#/bank/${courseId}/${sectionId}/${setId}/result`;
  };
  const answeredN = items.filter((x) => isAnswered(x, answers[x.id])).length;
  const last = cur >= items.length - 1;
  return html`<div class="page runner-page test-page" data-testid="bank-test">
    <${RunnerHead} title=${paper.title} step=${cur + 1} total=${items.length} leave=${`#/c/${courseId}`} label="Save and leave" />
    <p class="test-note small muted" data-testid="test-note">No hints in a test. About ${Math.max(1, Math.ceil(left / 60))} min left.</p>
    ${it && html`<article class="runner-card" data-testid="runner-card">
      <div class="rc-meta"><${Dots} level=${it.level} /></div>
      <div class=${cx('q', 'item-card', 'bare', 'embedded', `k-${it.kind}`)} data-item=${it.id} data-kind=${it.kind}>
        <${ItemBody} key=${it.id} item=${it} profiles=${content.courses.profiles} value=${answers[it.id] ?? emptyResponse(it)} set=${(v) => setAnswers((a) => ({ ...a, [it.id]: v }))} seed=${setId} labelCtx=${{ ctx: 'paper' }} />
      </div>
      <footer class="rc-foot">
        <${Button} variant="ghost" disabled=${cur === 0} onClick=${() => setCur(cur - 1)}>Back</${Button}>
        <span class="grow"></span>
        ${last ? html`<${Button} variant="primary" data-testid="submit-test" onClick=${() => (answeredN < items.length ? setConfirm(true) : finish())}>Submit test</${Button}>` : html`<${Button} variant="primary" data-testid="test-next" onClick=${() => setCur(cur + 1)}>Next</${Button}>`}
      </footer>
    </article>`}
    <${Button} class="fab flag-fab" data-testid="flag-fab" aria-label="Flag question" icon="shield" iconSize=${18} onClick=${() => setFlag(true)}><span>Flag question</span></${Button}>
    ${flag && html`<${FlagBank} n=${cur + 1} onClose=${() => setFlag(false)} onSave=${(reason, note) => { setFlags([...flags.filter((f) => f.item !== it.id), { item: it.id, reason, note }]); setFlag(false); }} />`}
    ${confirm && html`<${Modal} title="Submit your test?" onClose=${() => setConfirm(false)}><p>${answeredN} of ${items.length} answered. A question you leave blank just counts as not answered.</p><div class="btn-row"><${Button} variant="primary" data-testid="confirm-submit" onClick=${finish}>Submit</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Keep going</${Button}></div></${Modal}>`}
  </div>`;
}

function FlagBank({ n, onClose, onSave }) {
  const [reason, setReason] = useState('unclear');
  const [note, setNote] = useState('');
  return html`<${Modal} title=${`Flag question ${n}`} onClose=${onClose}>
    <div class="flag-form" data-testid="flag-form"><p class="small muted">Your tutor stays out of tests. We keep this flag so you can look at it after you submit.</p>
      <div class="btn-row" role="group" aria-label="What is wrong with it?">${FLAG_REASONS.map(([r, l]) => html`<${Chip} on=${reason === r} onClick=${() => setReason(r)}>${l}</${Chip}>`)}</div>
      <${Field} label="Anything to add? (optional)">${(fp) => html`<${Textarea} rows="2" value=${note} onInput=${(e) => setNote(e.target.value)} ...${fp} />`}</${Field}>
      <div class="btn-row"><${Button} variant="primary" data-testid="flag-save" onClick=${() => onSave(reason, note)}>Flag</${Button}></div></div>
  </${Modal}>`;
}

function BankResult({ courseId, sectionId, setId, paper }) {
  const { state, content } = useStore();
  const last = lastAttempt(state.events, courseId, sectionId, setId);
  useEffect(() => setCtx({ topic: null, course: courseId, section: `${paper.title} result`, beat: null, beatTitle: '', check: false }), []);
  if (!last) { location.replace(`#/c/${courseId}`); return null; }
  const titleOf = (t) => content.courses.atlas.topics[t]?.title || t;
  const results = Object.fromEntries(last.items.map((r) => [r.item, r]));
  const done = paper.items.filter((it) => results[it.id]);
  const misses = topicMisses(done, results, titleOf);
  const wrong = last.items.filter((r) => !r.correct).length;
  const pct = last.total ? Math.round((100 * last.correct) / last.total) : 0;
  const pass = paper.pass && last.mode === 'test' ? (pct >= paper.pass ? ` That clears the ${paper.pass}% pass mark.` : ` The pass mark is ${paper.pass}%.`) : '';
  const stocked = (t) => content.courses.atlas.topics[t] && content.courses.atlas.topics[t].status !== 'stub';
  const takeaway = !wrong ? `Full marks. You are ready for questions like these.${pass}` : misses.length ? `Shaky on ${misses[0].title}. ${stocked(misses[0].topic) ? 'Read that lesson again, then retry what you missed.' : 'Its lesson is coming up on your path.'}${pass}` : `You missed ${wrong}.${pass}`;
  const back = html`<${Button} variant=${wrong ? 'quiet' : 'primary'} size=${wrong ? 'md' : 'lg'} data-testid="bank-back" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>Back to your course</${Button}>`;
  const flagged = done.filter((it) => it.bank?.flagged);
  const more = html`${misses.length > 0 && html`<section class="revisit" data-testid="bank-revisit"><p class="small muted">Lessons to revisit</p><ul>${misses.slice(0, 3).map((m) => html`<li>${stocked(m.topic) ? html`<a href=${`#/c/${courseId}/t/${m.topic}`} data-content>${m.title}</a>` : html`<span data-content>${m.title}</span> <span class="small muted">· coming up</span>`} <span class="small muted">· ${m.wrong} of ${m.total} missed</span></li>`)}</ul></section>`}
    ${flagged.length > 0 && html`<p class="small muted" data-testid="bank-flag-note">${plural(flagged.length, 'answer')} in this paper ${flagged.length === 1 ? 'is' : 'are'} marked “Check this answer”: our own check chose differently from the source.</p>`}`;
  return html`<${ResultView} title=${`${paper.title} · result`} score=${`${last.correct} of ${last.total} right`} takeaway=${takeaway} testid="bank-result"
    primary=${wrong ? html`<${Button} variant="primary" size="lg" data-testid="retry-missed" href=${`#/bank/${courseId}/${sectionId}/${setId}/retry`}>Retry missed</${Button}>` : back}
    secondary=${wrong ? back : null} more=${more} />`;
}

const short = (t) => (t.length > 110 ? `${t.slice(0, 110)}…` : t);
export function AskedBefore({ courseId, topicId }) {
  const { content, state } = useStore();
  const rows = topicQuestions(sectionsOf(content, courseId), topicId);
  if (!rows.length) return null;
  const right = answeredBank(state.events);
  const fresh = rows.filter((r) => !right.has(bankItem(r.section, r.q, r.set).id)).length;
  const label = (r) => r.set?.source?.year ? `${r.set.source.publisher || ''} ${r.set.source.year}`.trim() : r.set?.label || '';
  return html`<section class="asked-before" data-testid="asked-before">
    <h3 class="h-sm">Asked before</h3>
    <ul>${rows.slice(0, 3).map((r) => html`<li><span data-content>${short(unmark(r.q.stem_md))}</span>${label(r) && html` <span class="small muted">· ${label(r)}</span>`}</li>`)}</ul>
    <${Button} variant="quiet" data-testid="asked-practice" href=${`#/bank/${courseId}/topic/${topicId}/practice`}>Practise ${rows.length === 1 ? 'it' : `these ${rows.length}`}${fresh < rows.length ? ` · ${fresh} new` : ''}</${Button}>
  </section>`;
}

export function bankRowsFor(content, events, courseId, topicId, n = 3) {
  const right = answeredBank(events);
  return topicQuestions(sectionsOf(content, courseId), topicId).map((r) => bankItem(r.section, r.q, r.set)).filter((it) => !right.has(it.id)).slice(0, n);
}
