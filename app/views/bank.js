// Papers of a course: past papers, question sets and mock exams, taken as a test with a clock or practised question by
// question, what came of them, and what to try again. The pages are the desk's (app/views/desk/).
import { html, useState, useEffect, useRef } from '../lib.js';
import { useStore, emit, now, getDraft, setDraft, getState, getDerived } from '../store.js';
import { gradeItem, isAnswered } from '../core/items.js';
import { setItems, mockPaper, bankItem, topicMisses, sectionsOf, topicQuestions, lastAttempt, answeredBank, poolFor } from '../core/sections.js';
import { answersName, askedIn } from '../core/task.js';
import { setCtx, setCheckMode } from './tutor.js';
import { Runner, withMore } from './runner.js';
import { Nowhere } from './chrome/nowhere.js';
import { DeskPaper } from './desk/paper.js';
import { Ending } from './desk/ending.js';
import { nextWay, wayTo } from './desk/ways.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const minutesOf = (items) => Math.max(5, Math.round(items.length * 1.5));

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
  if (!paper || !paper.items.length) return html`<${Nowhere} title="This paper is not here">It may have left the course.</${Nowhere}>`;
  const at = { courseId, sectionId, setId, paper };
  if (mode === 'result') return html`<${BankResult} ...${at} />`;
  if (mode === 'test') return html`<${BankTest} ...${at} />`;
  const last = lastAttempt(state.events, courseId, sectionId, setId);
  const missed = new Set((last?.items || []).filter((r) => !r.correct).map((r) => r.item));
  return html`<${BankPractice} key=${mode} ...${at} items=${mode === 'retry' ? paper.items.filter((it) => missed.has(it.id)) : paper.items} retry=${mode === 'retry'} />`;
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
  if (!rows.length) { location.replace(`#/bank/${courseId}/${sectionId}/${setId}/result`); return null; }
  return html`<${Runner} courseId=${courseId} title=${`${retry ? 'Once more' : 'Practice'} · ${paper.title}`} rows=${rows} onAnswer=${onAnswer} onDone=${onDone} testid="bank-runner" />`;
}

// A paper with a clock, kept while it is open: the same page a unit test has (what usePart of app/views/paper.js gives it).
function BankTest({ courseId, sectionId, setId, paper }) {
  const { derived } = useStore();
  const key = `bank:${courseId}:${sectionId}:${setId}`;
  const saved = getDraft(key) || {};
  const { items } = paper;
  const [answers, setAnswers] = useState(saved.answers || {});
  const [flags, setFlags] = useState(saved.flags || []);
  const [cur, setCur] = useState(Math.min(saved.cur || 0, items.length));
  const startedAt = useRef(saved.startedAt || now());
  const minutesLeft = () => Math.max(0, paper.minutes - (now() - startedAt.current) / 60000);
  const [left, setLeft] = useState(minutesLeft);
  const given = useRef(false);
  useEffect(() => { setCheckMode(true); setCtx({ topic: null, section: 'Test', beat: null, beatTitle: '', item: null, check: true }); const t = setInterval(() => setLeft(minutesLeft()), 5000); return () => { clearInterval(t); setCheckMode(false); }; }, []);
  useEffect(() => { if (!given.current) setDraft(key, { answers, flags, cur, startedAt: startedAt.current, ids: items.map((x) => x.id) }); }, [answers, flags, cur]);
  const done = (x) => isAnswered(x, answers[x.id]);
  const handIn = () => {
    given.current = true;
    const results = Object.fromEntries(items.map((x) => { const r = done(x) ? gradeItem(x, answers[x.id]) : null; return [x.id, { correct: !!r?.correct, blank: !r }]; }));
    record(courseId, sectionId, setId, paper, 'test', results, { minutes: Math.max(1, Math.round((now() - startedAt.current) / 60000)), flags });
    setDraft(key, undefined);
    location.hash = `#/bank/${courseId}/${sectionId}/${setId}/result`;
  };
  useEffect(() => { if (left === 0) handIn(); }, [left === 0]);
  const part = {
    title: paper.title, left, p: { attempt: setId, kind: 'bank', flags }, items, answers, meta: {}, cur, it: items[cur] || null, stamp: setCur, done, unrun: [], answeredN: items.filter(done).length, laterParts: false, busy: false, problem: null, handIn,
    setAns: (id, v) => setAnswers((a) => ({ ...a, [id]: v })), onCode: () => () => {},
    note: (item, note) => setFlags([...flags.filter((f) => f.item !== item), { item, reason: 'unclear', note }]),
  };
  return html`<${DeskPaper} part=${part} courseId=${courseId} model=${derived.models[courseId]} />`;
}

function BankResult({ courseId, sectionId, setId, paper }) {
  const { state, content } = useStore();
  const last = lastAttempt(state.events, courseId, sectionId, setId);
  useEffect(() => setCtx({ topic: null, course: courseId, section: `${paper.title} result`, beat: null, beatTitle: '', check: false }), []);
  if (!last) { location.replace(`#/c/${courseId}`); return null; }
  const topics = content.courses.atlas.topics;
  const results = Object.fromEntries(last.items.map((r) => [r.item, r]));
  const done = paper.items.filter((it) => results[it.id]);
  const misses = topicMisses(done, results, (t) => topics[t]?.title || t);
  const wrong = last.items.filter((r) => !r.correct).length;
  const pct = last.total ? Math.round((100 * last.correct) / last.total) : 0;
  const pass = paper.pass && last.mode === 'test' ? (pct >= paper.pass ? ` ${paper.pass}% is a pass, so this one passed.` : ` ${paper.pass}% is a pass.`) : '';
  const stocked = (t) => topics[t] && topics[t].status !== 'stub';
  const flagged = done.filter((it) => it.bank?.flagged);
  const next = nextWay(courseId);
  const again = { words: 'Try the missed questions again', href: `#/bank/${courseId}/${sectionId}/${setId}/retry`, testid: 'retry-missed' };
  const on = wayTo(courseId, next.label, next.href, 'result-next');
  const notes = last.flags || [];
  const row = (it) => { const r = results[it.id]; return withMore(it, { id: it.id, is: r.correct ? 'ok' : r.blank ? 'wait' : 'ne', title: askedIn(it), say: r.correct ? 'Right.' : r.blank ? 'Left empty.' : 'Not right.' }); };
  return html`<${Ending} courseId=${courseId} topicId=${null} place=${{ no: null, name: paper.title }} testid="bank-result" title=${`${last.correct} of ${last.total} right`}
    says=${[!wrong ? `Everything was right.${pass}` : `${misses.length ? `Most worth another look: ${misses[0].title}.` : `You missed ${wrong}.`}${pass}`,
      flagged.length > 0 && html`<p data-testid="bank-flag-note">${plural(flagged.length, 'answer')} in this paper ${flagged.length === 1 ? 'is' : 'are'} marked “Check this answer”: our own check chose differently from the source.</p>`,
      notes.length > 0 && html`<p data-testid="your-notes">You left ${notes.length === 1 ? 'a note' : `${notes.length} notes`}: ${notes.map((f) => `question ${paper.items.findIndex((x) => x.id === f.item) + 1}${f.note ? ` (“${f.note}”)` : ''}`).join(', ')}.</p>`]}
    visits=${misses.filter((m) => stocked(m.topic)).slice(0, 3).map((m) => ({ title: m.title, say: `${m.wrong} of ${m.total} missed.`, ...wayTo(courseId, 'Open the lesson', `#/c/${courseId}/t/${m.topic}`) }))}
    onward=${wrong ? again : on} others=${wrong ? [on] : []} answers=${done.map(row)} name=${answersName(done.length)} />`;
}

export function bankRowsFor(content, events, courseId, topicId, n = 3) {
  const right = answeredBank(events);
  return topicQuestions(sectionsOf(content, courseId), topicId).map((r) => bankItem(r.section, r.q, r.set)).filter((it) => !right.has(it.id)).slice(0, n);
}
