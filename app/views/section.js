import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, now, getDraft, setDraft, getState } from '../store.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { setItems, mockPaper, bankItem, bankStats, topicMisses, sectionsOf, banksOf, topicQuestions, lastAttempt, answeredBank } from '../core/sections.js';
import { ItemBody } from './items.js';
import { Modal } from './ui.js';
import { setCtx, setCheckMode } from './tutor.js';
import { RunnerHead, Runner, ResultView, Dots } from './runner.js';
import { go } from '../learner.js';
import { useLessons, sectionStateOf, LessonState } from './generate.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const minutesOf = (items) => Math.max(5, Math.round(items.length * 1.5));

function sourceLine(src) {
  if (!src) return null;
  if (src.kind === 'own-file') return html`<span>From your file “${src.title}”</span>`;
  return html`<span>From ${src.publisher}${src.year ? ` · ${src.year}` : ''} · <a href=${src.url} target="_blank" rel="noopener noreferrer" data-testid="source-link">source</a></span>`;
}

function PaperRow({ courseId, section, set, last }) {
  const flagged = set.questions.filter((id) => !section.questions.find((q) => q.id === id)?.check.agree).length;
  return html`<article class="paper-row" data-testid="paper-row" data-set=${set.id}>
    <div class="pr-main">
      <h3 class="pr-title" data-content>${set.title}</h3>
      <p class="small muted pr-meta">${plural(set.questions.length, 'question')} · about ${set.minutes} min${last ? html` · <span data-testid="paper-last">last time ${last.correct} of ${last.total}</span>` : ''}</p>
      <p class="small muted pr-source" data-testid="paper-source">${sourceLine(set.source)}${flagged ? html` · <span data-testid="paper-flagged">${plural(flagged, 'answer')} to check</span>` : ''}</p>
    </div>
    <div class="pr-actions">
      <a class="btn sm" data-testid="paper-test" href=${`#/bank/${courseId}/${section.id}/${set.id}/test`}>Take as a test</a>
      <a class="link-quiet small" data-testid="paper-practice" href=${`#/bank/${courseId}/${section.id}/${set.id}/practice`}>Practise</a>
    </div>
  </article>`;
}

const addPapers = () => {
  document.querySelector('[data-testid="change-box"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const input = document.getElementById('change-input');
  if (input && !input.disabled) input.focus({ preventScroll: true });
};

function QuestionBank({ courseId, section }) {
  const { state } = useStore();
  if (!section.sets.length) return html`<div class="section-empty"><p class="small muted" data-testid="bank-empty">No papers yet. Attach a past paper or a link in “Change this course” below to add one.</p><button class="btn sm gen-btn" data-testid="add-papers" onClick=${addPapers}>Add papers</button></div>`;
  return html`<div class="paper-list">${section.sets.map((set) => html`<${PaperRow} key=${set.id} courseId=${courseId} section=${section} set=${set} last=${lastAttempt(state.events, courseId, section.id, set.id)} />`)}</div>`;
}

function MockExam({ courseId, section, content }) {
  const { state } = useStore();
  const papers = Array.from({ length: section.mock.papers }, (_, i) => mockPaper(section, i + 1, poolFor(content, courseId)));
  if (!papers[0].items.length) return html`<div class="section-empty"><p class="small muted" data-testid="mock-empty">Mocks appear once there are questions to mix: add papers, or read a few lessons.</p>${lessonsWithoutPractice(content, courseId).length > 0 && html`<${SectionState} courseId=${courseId} section=${section} />`}</div>`;
  return html`<div class="paper-list">${papers.map((p) => {
    const last = lastAttempt(state.events, courseId, section.id, p.id);
    return html`<article class="paper-row" data-testid="mock-row" data-set=${p.id}>
      <div class="pr-main"><h3 class="pr-title">${p.title}</h3><p class="small muted pr-meta">${plural(p.items.length, 'question')} · ${p.minutes} min, timed${section.mock.pass_pct ? ` · pass mark ${section.mock.pass_pct}%` : ''}${last ? ` · last time ${last.correct} of ${last.total}` : ''}</p></div>
      <div class="pr-actions"><a class="btn sm" data-testid="mock-start" href=${`#/bank/${courseId}/${section.id}/${p.id}/test`}>Start</a></div>
    </article>`;
  })}</div>`;
}

function SectionState({ courseId, section }) {
  const lessons = useLessons(courseId);
  return html`<div class="section-state" data-testid="section-writing"><${LessonState} courseId=${courseId} id=${section.id} state=${sectionStateOf(lessons, section.id)} what=${{ section: section.id }} failedLine="Couldn’t write this section" /></div>`;
}

function lessonsWithoutPractice(content, courseId) {
  const course = content.courses.courses[courseId].course;
  const route = new Set(course.committed_route.topics);
  return Object.keys(course.placements).filter((t) => route.has(t) && content.courses.atlas.topics[t] && content.courses.atlas.topics[t].status !== 'stub' && !(content.courses.atlas.items[t] || []).some((x) => x.use === 'set'));
}

function Cases({ courseId, section }) {
  if (section.status === 'writing' && !section.cases.length) return html`<${SectionState} courseId=${courseId} section=${section} />`;
  return html`<div class="case-list">${section.cases.map((c) => html`<details class="case" data-testid="case"><summary><span class="case-title" data-content>${c.title}</span><span class="small muted">about ${c.minutes} min</span></summary>
    <div data-content><${Md} src=${c.brief_md} /><ol>${c.questions.map((q) => html`<li><${Md} src=${q} inline /></li>`)}</ol></div></details>`)}</div>`;
}

function Projects({ courseId, section }) {
  if (section.status === 'writing' && !section.projects.length) return html`<${SectionState} courseId=${courseId} section=${section} />`;
  return html`<div class="case-list">${section.projects.map((p) => html`<details class="case" data-testid="project"><summary><span class="case-title" data-content>${p.title}</span><span class="small muted">about ${p.minutes} min</span></summary>
    <div data-content><${Md} src=${p.brief_md} /><h4>Steps</h4><ol>${p.steps.map((x) => html`<li><${Md} src=${x} inline /></li>`)}</ol><h4>Done when</h4><ul>${p.done_when.map((x) => html`<li><${Md} src=${x} inline /></li>`)}</ul></div></details>`)}</div>`;
}

const BODY = { 'question-bank': QuestionBank, 'mock-exam': MockExam, 'case-study': Cases, projects: Projects };

export function Sections({ courseId, after = 'end' }) {
  const { content } = useStore();
  const list = sectionsOf(content, courseId).filter((s) => s.after === after);
  if (!list.length) return null;
  return html`<div class="course-sections">${list.map((s) => {
    const Body = BODY[s.kind];
    return html`<section class="course-section" data-testid="course-section" data-kind=${s.kind} data-section=${s.id}>
      <h2 class="cs-title"><span class="cs-mark" aria-hidden="true">◆</span>${s.title}</h2>
      <p class="small muted cs-blurb">${s.blurb}</p>
      <${Body} courseId=${courseId} section=${s} content=${content} />
    </section>`;
  })}</div>`;
}

function poolFor(content, courseId) {
  const course = content.courses.courses[courseId];
  const topics = Object.keys(course.course.placements).filter((t) => content.courses.atlas.topics[t]?.status !== 'stub');
  return { banks: banksOf(course.sections || []), courseItems: topics.flatMap((t) => content.courses.atlas.items[t] || []) };
}

function paperFor(content, courseId, sectionId, setId) {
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
    const p = mockPaper(section, n, poolFor(content, courseId));
    return { title: p.title, items: p.items, minutes: p.minutes, pass: section.mock.pass_pct || null };
  }
  const set = section.sets?.find((x) => x.id === setId);
  return set ? { title: set.title, items: setItems(section, setId), minutes: set.minutes, set } : null;
}

export function BankPage({ courseId, sectionId, setId, mode }) {
  const { content, state } = useStore();
  const [paper] = useState(() => paperFor(content, courseId, sectionId, setId));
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
  return emit('bank.paper', { course: courseId, section: sectionId, set: setId, mode, title: paper.title, items: rows, correct: rows.filter((r) => r.correct).length, total: rows.length, ...extra });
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
  useEffect(() => { setDraft(key, { answers, flags, startedAt: startedAt.current }); }, [answers, flags]);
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
        <button class="btn ghost" disabled=${cur === 0} onClick=${() => setCur(cur - 1)}>Back</button>
        <span class="grow"></span>
        ${last ? html`<button class="btn primary" data-testid="submit-test" onClick=${() => (answeredN < items.length ? setConfirm(true) : finish())}>Submit test</button>` : html`<button class="btn primary" data-testid="test-next" onClick=${() => setCur(cur + 1)}>Next</button>`}
      </footer>
    </article>`}
    <button class="fab flag-fab" data-testid="flag-fab" aria-label="Flag question" onClick=${() => setFlag(true)}><${Icon} name="shield" size=${18} /><span>Flag question</span></button>
    ${flag && html`<${FlagBank} n=${cur + 1} onClose=${() => setFlag(false)} onSave=${(reason, note) => { setFlags([...flags.filter((f) => f.item !== it.id), { item: it.id, reason, note }]); setFlag(false); }} />`}
    ${confirm && html`<${Modal} title="Submit your test?" onClose=${() => setConfirm(false)}><p>${answeredN} of ${items.length} answered. A question you leave blank just counts as not answered.</p><div class="btn-row"><button class="btn primary" data-testid="confirm-submit" onClick=${finish}>Submit</button><button class="btn ghost" onClick=${() => setConfirm(false)}>Keep going</button></div></${Modal}>`}
  </div>`;
}

function FlagBank({ n, onClose, onSave }) {
  const [reason, setReason] = useState('unclear');
  const [note, setNote] = useState('');
  return html`<${Modal} title=${`Flag question ${n}`} onClose=${onClose}>
    <div class="flag-form" data-testid="flag-form"><p class="small muted">Your tutor stays out of tests. We keep this flag so you can look at it after you submit.</p>
      <div class="btn-row">${FLAG_REASONS.map(([r, l]) => html`<button class=${cx('chip', reason === r && 'on')} onClick=${() => setReason(r)}>${l}</button>`)}</div>
      <textarea class="short-in" rows="2" placeholder="Anything to add? (optional)" value=${note} onInput=${(e) => setNote(e.target.value)}></textarea>
      <div class="btn-row"><button class="btn primary" data-testid="flag-save" onClick=${() => onSave(reason, note)}>Flag</button></div></div>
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
  const back = html`<a class=${cx(wrong ? 'link-quiet' : 'btn primary big')} data-testid="bank-back" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>Back to your course</a>`;
  const flagged = done.filter((it) => it.bank?.flagged);
  const more = html`${misses.length > 0 && html`<section class="revisit" data-testid="bank-revisit"><p class="small muted">Lessons to revisit</p><ul>${misses.slice(0, 3).map((m) => html`<li>${stocked(m.topic) ? html`<a href=${`#/c/${courseId}/t/${m.topic}`} data-content>${m.title}</a>` : html`<span data-content>${m.title}</span> <span class="small muted">· coming up</span>`} <span class="small muted">· ${m.wrong} of ${m.total} missed</span></li>`)}</ul></section>`}
    ${flagged.length > 0 && html`<p class="small muted" data-testid="bank-flag-note">${plural(flagged.length, 'answer')} in this paper ${flagged.length === 1 ? 'is' : 'are'} marked “Check this answer”: our own check chose differently from the source.</p>`}`;
  return html`<${ResultView} title=${`${paper.title} · result`} score=${`${last.correct} of ${last.total} right`} takeaway=${takeaway} testid="bank-result"
    primary=${wrong ? html`<a class="btn primary big" data-testid="retry-missed" href=${`#/bank/${courseId}/${sectionId}/${setId}/retry`}>Retry missed</a>` : back}
    secondary=${wrong ? back : null} more=${more} />`;
}

export function AskedBefore({ courseId, topicId }) {
  const { content, state } = useStore();
  const rows = topicQuestions(sectionsOf(content, courseId), topicId);
  if (!rows.length) return null;
  const right = answeredBank(state.events);
  const fresh = rows.filter((r) => !right.has(bankItem(r.section, r.q, r.set).id)).length;
  const label = (r) => r.set?.source?.year ? `${r.set.source.publisher || ''} ${r.set.source.year}`.trim() : r.set?.label || '';
  return html`<section class="asked-before" data-testid="asked-before">
    <h3 class="h-sm">Asked before</h3>
    <ul>${rows.slice(0, 3).map((r) => html`<li><span data-content>${r.q.stem_md.replace(/[*_`]/g, '').slice(0, 110)}${r.q.stem_md.length > 110 ? '…' : ''}</span>${label(r) && html` <span class="small muted">· ${label(r)}</span>`}</li>`)}</ul>
    <a class="link-quiet" data-testid="asked-practice" href=${`#/bank/${courseId}/topic/${topicId}/practice`}>Practise ${rows.length === 1 ? 'it' : `these ${rows.length}`}${fresh < rows.length ? ` · ${fresh} new` : ''}</a>
  </section>`;
}

export function bankRowsFor(content, events, courseId, topicId, n = 3) {
  const right = answeredBank(events);
  return topicQuestions(sectionsOf(content, courseId), topicId).map((r) => bankItem(r.section, r.q, r.set)).filter((it) => !right.has(it.id)).slice(0, n);
}
