// Practice, a quick check, a recall, mixed practice, what is left of a lesson, a fix-up after a test: which questions they
// ask, what an answer writes down, and what is said at the end. How it all looks is the desk's (app/views/desk/).
import { html, useState, useEffect, useRef, Md } from '../lib.js';
import { useStore, emit, now, todayIndex, getDerived, getContent, getState } from '../store.js';
import { freezeHalfway, forge, reviewSession, practicePool, askable, comeBack, codeTasks } from '../core/assemble.js';
import { earlyExit } from '../core/ladder.js';
import { halfwayDue } from '../core/planner.js';
import { evidenceState, practicedParts } from '../core/evidence.js';
import { DONE_STATES, earlierWords } from '../core/next.js';
import { unitStanding, testLine, firstGo, firstGoLine, leftWords, unitTestState } from '../core/unittest.js';
import { unitEnd, projectPitch } from '../core/project.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, itemLookup, servableItems } from '../plan.js';
import { isWritten } from '../core/written.js';
import { setCtx, onTutorOpened } from './tutor.js';
import { courseOfTopic, metKcs, go, practiceable, exitsFor, freezeFor } from '../learner.js';
import { bankRowsFor } from './bank.js';
import { Nowhere } from './chrome/nowhere.js';
import { DeskRun } from './desk/task.js';
import { Ending, Again } from './desk/ending.js';
import { Note, Waiting } from './desk/note.js';
import { nextWay, wayTo } from './desk/ways.js';
import { answerRow, answersName } from '../core/task.js';

export const graded = (it, extra) => ({ item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, first: true, revealed: false, confidence: 'think', misconception: null, ...extra });

const isCode = (x) => x.class === 'code';

const placeOf = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const keepPlace = (k, at) => { try { sessionStorage.setItem(k, at); } catch { /* private mode */ } };

// A run of tasks: the queue, what was answered, and what comes back at its end. The page is the desk's (DeskRun).
// ref: what the run is (a set id, 'fix', …): a code task's unfinished text is kept under it.
// resumes: loaded again, it opens on the task he was at · aside, facts, last: app/views/desk/task.js · courseId: when a question's lesson does not say it
export function Runner({ courseId, title, rows, onAnswer, onDone, testid = 'runner', ref = testid, later = false, resumes = false, aside, facts, last }) {
  const { content } = useStore();
  const [queue, setQueue] = useState(rows);
  const stays = `adhy.run-at.${ref}`;
  const [i, setAt] = useState(() => (resumes ? Math.max(0, rows.findIndex((r) => r.key === placeOf(stays))) : 0));
  const setI = (n) => { if (resumes && queue[n]) keepPlace(stays, queue[n].key); setAt(n); };
  const [answered, setAnswered] = useState({});
  const assisted = useRef({});
  const row = queue[i];
  useEffect(() => onTutorOpened(() => { if (row && !answered[row.key]) assisted.current[row.key] = true; }), [row?.key, answered]);
  const answer = (at, r, meta) => {
    setAnswered((a) => ({ ...a, [at.key]: r }));
    // rows to ask again at the end of the run (a missed question coming back)
    const add = onAnswer(at, r, { ...meta, assisted: !!assisted.current[at.key] || meta.hints > 0 }) || [];
    if (add.length) setQueue((q) => [...q, ...add]);
  };
  return html`<${DeskRun} courseId=${courseId || courseOfTopic(content, row.item.topic)} title=${title} queue=${queue} at=${i} go=${setI} answered=${answered} onAnswered=${answer} onDone=${() => onDone({ queue, answered })} runRef=${ref} later=${later} comesBack=${later || !!row.again}
    testid=${testid} aside=${aside} facts=${facts} last=${last} />`;
}

// The end of a practice on the desk of its unit (app/views/desk/ending.js): one lit way on, the others quieter.
//   ways: the ways to offer first, before what comes next on his path · end: endOfUnit · answers: rows for the list
function PracticeEnd({ courseId, topics, model, E, title, kind = 'Practice', score, says, visits = [], ways = [], end = null, answers = [], more = null }) {
  const next = nextWay(courseId, topics);
  const all = [...ways, ...(end?.ways?.length ? end.ways : ways[0]?.only ? [] : [wayTo(courseId, next.label, next.href, 'result-next')]), ...(more ? [more] : [])];
  if (next.ahead && !end?.ways?.length && !ways[0]?.only) all.push(wayTo(courseId, earlierWords(next.n), `#/next/${courseId}`, 'result-plan'));
  const [first, ...others] = all;
  const stand = unitStandOf(courseId, model, E, topics);
  const info = model.info[topics[0]];
  return html`<${Ending} courseId=${courseId} topicId=${topics[0]} place=${{ no: topics.length > 1 && kind === 'Practice' ? 'Mixed practice' : kind, name: topics.length > 1 ? model.units[info.unit]?.title : info.title }}
    kicker=${title} title=${score} says=${[...says, ...(end?.says || []), ...(stand?.says || [])]} visits=${visits} onward=${first} others=${others} answers=${answers} name=${answersName(answers.length)} />`;
}
// What was answered in a run that keeps no record of its own: each row once, as it stood at the end.
const rowsOf = ({ queue, answered }) => queue.filter((r) => !r.again).map((r) => {
  const a = answered[r.key];
  const back = queue.some((x) => x.again && (x.orig?.id === r.item.id || (r.ctx === 'exit' && x.ctx === 'exit' && x.slot === r.slot && x.topic === r.topic)) && answered[x.key]?.correct);
  return withMore(r.item, answerRow(r.item, a && { correct: a.correct, written: !!a.written, mended: back }));
});
export const withMore = (item, row) => ({ ...row, more: () => html`<${Again} item=${item} />` });

const courseOfSet = (content, s) => courseOfTopic(content, s.manifest.scope.topics[0]?.id);

// Opens practice on these topics. False when there is nothing to practice: the caller says so on a real screen.
// It never sends the learner back to Next, which would pick this same practice again.
function startSet(courseId, topics) {
  const E = getDerived().E;
  const model = getDerived().models[courseId];
  const to = (href) => { location.replace(href); return true; };
  if (!model || !topics.length) return false;
  const open = Object.values(E.sets).find((s) => s.status === 'open' && !s.halfway && askable(s, itemLookup(getContent())) && s.manifest.scope.topics.some((t) => topics.includes(t.id)));
  if (open) return to(`#/practice/${open.manifest.id}`);
  const done = (t) => E.topics[t]?.practicedDay == null && E.topics[t]?.setDays.length;
  if (topics.length === 1 && done(topics[0]) && leftRows(model, getContent(), courseId, topics[0]).length) return to(`#/practice/left/${courseId}/${topics[0]}`);
  const manifest = freezeFor(courseId, topics);
  if (!manifest.items.length) return exitsFor(model, E, itemLookup(getContent()), topics, { retry: true }).length > 0 && to(`#/check/${courseId}/${topics[0]}`);
  emit('set.frozen', { manifest });
  return to(`#/practice/${manifest.id}`);
}

function Starting({ courseId, topics }) {
  const [none, setNone] = useState(false);
  useEffect(() => { if (!startSet(courseId, topics())) setNone(true); }, []);
  if (!none) return html`<${GettingReady} courseId=${courseId} />`;
  return html`<${NothingHere} courseId=${courseId} />`;
}

const place = (name, no = null) => ({ no, name });
const NoLesson = () => html`<${Nowhere} title="This lesson is not here">It may have left the course.</${Nowhere}>`;
const NothingHere = ({ courseId, topicId }) => html`<${Note} courseId=${courseId} topicId=${topicId} place=${place('Practice')} title="Nothing to practise here yet" testid="no-practice"
  says=${['There is nothing to ask here at the moment. Your lessons are open in the meantime.']} onward=${wayTo(courseId, 'Back to your course', `#/c/${courseId}`, 'no-practice-back')} />`;
const GettingReady = ({ courseId }) => html`<${Waiting} courseId=${courseId} place=${place('Practice')} words="Getting your practice ready …" />`;

export function PracticeStart({ courseId }) {
  const topics = () => {
    const derived = getDerived();
    if (!derived.models[courseId]) return [];
    const { model, plan } = todayPlan(derived, getContent(), courseId);
    return (plan.items.find((x) => x.kind === 'set')?.topics || []).map((t) => t.id).filter((t) => t && metKcs(model, derived.E, t).length);
  };
  return html`<${Starting} courseId=${courseId} topics=${topics} />`;
}

export function DonePractice({ courseId }) {
  const topics = () => { const { models, E } = getDerived(); return models[courseId] ? practiceable(models[courseId], E, getContent()).slice(-3) : []; };
  return html`<${Starting} courseId=${courseId} topics=${topics} />`;
}

export function TopicPractice({ courseId, topicId }) {
  return html`<${Starting} courseId=${courseId} topics=${() => (getDerived().models[courseId]?.info[topicId] ? [topicId] : [])} />`;
}

export function PracticePage({ id }) {
  const { derived, content } = useStore();
  const s = derived.E.sets[id];
  if (!s) return html`<${Nowhere} title="This practice is not here">It was made on another computer, or its lesson has left the course.</${Nowhere}>`;
  const courseId = courseOfSet(content, s);
  if (s.status === 'submitted') return html`<${PracticeResult} key=${`r:${id}`} set=${s} courseId=${courseId} />`;
  return html`<${SetRunner} key=${id} set=${s} courseId=${courseId} />`;
}

// A question from a lesson that is not the practice's own says where it is from: its unit where that differs.
function fromOf(model, topic, scope) {
  const info = model.info[topic];
  if (!info || scope.includes(topic)) return null;
  const unit = info.unit !== model.info[scope[0]]?.unit && model.units[info.unit]?.title;
  return `Review · from ${unit || info.title}`;
}

// The come-back of a missed question, to go at the end of the run. A missed quick-check slot comes back as a quick-check
// question (it is the slot that must be right); any other as a question on the same idea, or itself, in another order.
function againRow(row, model, content, used, n, setId) {
  const E = getDerived().E;
  if (row.ctx === 'exit') {
    const next = exitsFor(model, E, itemLookup(content), [row.topic], { retry: true, avoid: used }).find((x) => x.slot === row.slot);
    return next && { ...next, key: `again:${row.topic}:${row.slot}:${n}`, again: true, label: 'Once more', seed: `again:${n}:${setId}` };
  }
  const orig = row.orig || row.item;
  if (isWritten(orig) || isCode(orig)) return null;
  const item = comeBack(servableItems(content), E, orig, used);
  return { key: `again:${orig.id}:${n}`, item, orig, ctx: 'extra', again: true, label: 'Once more', seed: `again:${n}:${setId}` };
}

// Emits the answer to a come-back row.
function answerAgain(row, r, meta, setId) {
  if (row.ctx === 'exit') emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, first: false, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null }));
  else emit('graded', graded(row.item, { topic: row.orig.topic, ctx: 'extra', ref: `retry:${setId}`, slot: null, mends: row.orig.id, first: false, extra: true, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null }));
}

function SetRunner({ set, courseId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const m = set.manifest;
  const halfway = set.halfway;
  const ctx = halfway ? 'halfway' : 'set';
  useEffect(() => setCtx({ topic: m.scope.topics[0]?.id, course: courseId, section: 'Practice', beat: null, beatTitle: '', item: null }), []);
  const used = useRef(new Set(m.items.map((x) => x.item)));
  const times = useRef(0);
  const [rows] = useState(() => {
    const E = getDerived().E;
    const lookup = itemLookup(content);
    const topics = m.scope.topics.map((t) => t.id);
    // a quick-check question missed earlier comes back here too
    const pre = halfway ? [] : exitsFor(model, E, lookup, topics, { retry: true, avoid: used.current }).filter((x) => !E.sets[m.id]?.exits?.[`${x.topic}:${x.slot}`]);
    const setRows = m.items.filter((r) => lookup[r.item] && !E.lastGraded?.[`${m.id}|${r.item}`]).map((r) => ({ key: `set:${r.item}`, item: lookup[r.item], ctx, slot: r.slot, label: fromOf(model, lookup[r.item].topic, topics), labelCtx: { ctx: halfway ? 'mixed' : 'set', slot: r.slot } }));
    pre.forEach((x) => used.current.add(x.item.id));
    // what was missed before (this practice, left in the middle, or an earlier one) and is still to be put right
    const back = halfway ? [] : topics.flatMap((t) => Object.keys(E.topics[t]?.missed || {})).filter((id) => lookup[id] && !setRows.some((x) => x.item.id === id))
      .map((id) => againRow({ item: lookup[id], ctx: 'extra' }, model, content, used.current, times.current++, m.id)).filter(Boolean);
    const slots = halfway ? [] : Object.values(E.sets[m.id]?.exits || {}).filter((x) => x.correct === false && !E.topics[x.topic]?.exitSlots?.[x.slot]?.correct)
      .map((x) => againRow({ ctx: 'exit', topic: x.topic, slot: x.slot }, model, content, used.current, times.current++, m.id)).filter(Boolean);
    return [...pre, ...setRows, ...slots, ...back];
  });
  const firsts = useRef({});
  const again = (row) => {
    const next = againRow(row, model, content, used.current, times.current++, m.id);
    if (next) used.current.add(next.item.id);
    return next ? [{ ...next, round: (row.round || 0) + 1 }] : [];
  };
  const onAnswer = (row, r, meta) => {
    const missed = r.correct != null && !r.correct;
    // twice more in one sitting at most: then it waits, still to be put right, and the practice can end
    if (row.again) { answerAgain(row, r, meta, m.id); return missed && (row.round || 1) < 2 ? again(row) : []; }
    if (row.ctx === 'exit') {
      emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, in: m.id, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null }));
      return missed && !isWritten(row.item) ? again(row) : [];
    }
    const it = row.item;
    if (isWritten(it)) { emit('written.checked', { item: it.id, topic: it.topic, ref: m.id, ...r.written }); return []; }
    emit('graded', graded(it, { ctx, ref: m.id, slot: row.slot, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, ...(meta.tries ? { tries: meta.tries } : {}), misconception: r.misconception || null }));
    const back = missed && !halfway && !isCode(it) ? again(row) : [];
    // five right and quick at the start of a topic raise its level; every question is still asked
    if (ctx === 'set' && row.slot === 'current' && !isCode(it)) {
      const mine = (firsts.current[it.topic] ||= []);
      mine.push({ item: it.id, correct: !!r.correct, first: true, assisted: meta.assisted, revealed: false, seconds: meta.seconds });
      if (mine.length === 5 && earlyExit(mine, Object.fromEntries(rows.filter((x) => x.item.topic === it.topic).map((x) => [x.item.id, x.item.est_seconds || 60])))) {
        const r0 = getDerived().E.topics[it.topic]?.ladder.rung ?? 2;
        if (r0 < 5) emit('ladder.move', { topic: it.topic, from: r0, to: r0 + 1, why: 'first 5 correct, unaided and fast' });
      }
    }
    return back;
  };
  const title = halfway ? 'Mixed practice' : `Practice · ${m.scope.topics.length > 1 ? `${m.scope.topics.length} topics` : model.info[m.scope.topics[0].id]?.title}`;
  // nothing to ask and nothing answered (its questions have left the course) is not a practice: nothing is saved
  if (!rows.length) return Object.keys(set.answers).length || set.exits ? html`<${Finish} id=${m.id} courseId=${courseId} />` : html`<${NothingHere} courseId=${courseId} />`;
  return html`<${Runner} title=${title} rows=${rows} onAnswer=${onAnswer} onDone=${() => emit('set.submitted', { set: m.id })} testid="practice-runner" ref=${m.id} later />`;
}

// What a lesson still needs once its practice is finished: the questions missed, the quick check, a writing task.
function leftRows(model, content, courseId, topicId) {
  const E = getDerived().E;
  const lookup = itemLookup(content);
  const used = new Set();
  const out = exitsFor(model, E, lookup, [topicId], { retry: true });
  out.forEach((x) => used.add(x.item.id));
  let n = 0;
  for (const id of Object.keys(E.topics[topicId]?.missed || {})) {
    if (!lookup[id]) continue;
    const row = againRow({ item: lookup[id], ctx: 'extra' }, model, content, used, n++, 'left');
    used.add(row.item.id);
    out.push({ ...row, again: false, label: 'From your practice' });
  }
  const tp = E.topics[topicId];
  if (tp && !practicedParts(tp, model.info[topicId]).c) {
    for (const item of codeTasks(servableItems(content), topicId, E, { max: 1 })) out.push({ key: `left:${item.id}`, item, ctx: 'set', slot: 'current', again: false });
  }
  return out;
}

// One writing task from a lesson, for somebody who wants a warm-up before a test: one, not a page of them.
export function OnePage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model?.info[topicId] ? codeTasks(servableItems(content), topicId, getDerived().E, { max: 1 }).map((item) => ({ key: `one:${item.id}`, item, ctx: 'set', slot: 'current' })) : []));
  const [done, setDone] = useState(false);
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Practice', beat: null, beatTitle: '', item: null }), []);
  useEffect(() => { if (model && !rows.length) location.replace(`#/practice/topic/${courseId}/${topicId}`); }, [rows.length]);
  if (!model?.info[topicId]) return html`<${NoLesson} />`;
  if (!rows.length) return null;
  if (done) return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} title="One task" score="Warm-up done" says=${['That is the warm-up. The test is there when you are ready.']} answers=${rowsOf(done)} />`;
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { ctx: 'set', ref: 'one', slot: 'current', correct: !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds })); return []; };
  return html`<${Runner} title=${`One task · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} testid="one-runner" />`;
}

export function LeftPage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model?.info[topicId] ? leftRows(model, content, courseId, topicId) : []));
  const [done, setDone] = useState(false);
  const n = useRef(100);
  const used = useRef(new Set(rows.map((x) => x.item.id)));
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Practice', beat: null, beatTitle: '', item: null }), []);
  if (!model?.info[topicId]) return html`<${NoLesson} />`;
  const E = derived.E;
  const title = model.info[topicId].title;
  if (done || !rows.length) {
    const isDone = E.topics[topicId]?.practicedDay != null;
    const end = isDone && endOfUnit(courseId, model, E, [topicId]);
    return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${E} title=${title} score=${isDone ? 'Lesson done' : 'Saved'} end=${end} answers=${done ? rowsOf(done) : []}
      says=${[isDone ? `You've put right everything you missed. **${title}** is ticked off.` : 'What is left stays here for you.']} />`;
  }
  const onAnswer = (row, r, meta) => {
    const missed = r.correct != null && !r.correct;
    if (isCode(row.item)) {
      emit('graded', graded(row.item, { ctx: 'set', ref: 'left', slot: 'current', correct: !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
      return [];
    }
    answerAgain(row, r, meta, 'left');
    if (!missed || isWritten(row.item) || (row.round || 0) >= 2) return [];
    const next = againRow(row, model, content, used.current, n.current++, 'left');
    if (next) used.current.add(next.item.id);
    return next ? [{ ...next, round: (row.round || 0) + 1 }] : [];
  };
  return html`<${Runner} title=${`${title} · to finish it`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} testid="left-runner" ref="left" />`;
}

function Finish({ id, courseId }) {
  useEffect(() => { emit('set.submitted', { set: id }); }, []);
  return html`<${Waiting} courseId=${courseId} place=${place('Practice')} words="Saving …" />`;
}

function missedOf(set, model, E) {
  const lookup = itemLookup(getContent());
  const setMissed = Object.entries(set.answers).filter(([id, a]) => a.correct === false && !E.items[id]?.everCorrect && !E.mended.has(id) && lookup[id]).map(([id]) => lookup[id]);
  // only what this practice asked: a quick-check slot missed in it and still not right
  const exits = Object.values(set.exits || {}).filter((x) => x.correct === false && !E.topics[x.topic]?.exitSlots?.[x.slot]?.correct);
  return { setMissed, exits, n: setMissed.length + exits.length };
}

function PracticeResult({ set, courseId }) {
  const { derived } = useStore();
  const E = derived.E;
  const model = derived.models[courseId];
  // a written answer is checked by the learner and is never counted
  // a code task passed only after failed checks was not right on the first go
  const answers = Object.values(set.answers).filter((a) => a.correct != null).map((a) => (a.tries ? { correct: false } : a));
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const exitSlots = Object.values(set.exits || {}).filter((x) => x.correct != null).map((x) => ({ correct: x.correct, items: [x] }));
  const missed = missedOf(set, model, E);
  const go0 = firstGo(answers, exitSlots, missed.n);
  const { right, total } = go0;
  const got = topics.filter((t) => DONE_STATES.has(evidenceState(E, t, model.info[t])));
  const shaky = topics.find((t) => !got.includes(t));
  // somebody who came to practice from the middle of a lesson is offered the way back
  const unread = !set.halfway && topics.length === 1 && E.topics[topics[0]] && !practicedParts(E.topics[topics[0]], model.info[topics[0]]).read ? topics[0] : null;
  const lookup = itemLookup(getContent());
  const left = set.manifest.items.filter((r) => lookup[r.item] && isCode(lookup[r.item]) && !set.answers[r.item]).length;
  const later = left ? ` ${left === 1 ? 'A code task is' : `${left} code tasks are`} left for later, and ${left === 1 ? 'comes' : 'come'} back in a later practice.` : '';
  const again = set.manifest.items.some((r) => set.answers[r.item] && E.written[r.item] && !E.written[r.item].done);
  const writeAgain = again ? ' Your written answer comes back in a later practice.' : '';
  const toFinish = !set.halfway && shaky && E.topics[shaky] ? ` Still to do in ${model.info[shaky].title}: ${leftWords(model, E, shaky)}.` : '';
  const takeaway = (go0.missed === 0 ? (got.length && !set.halfway ? `You've got ${model.info[got[0]].title}. It's ticked off on your path.` : 'All correct. Nice work.')
    : `${firstGoLine(go0)}${!set.halfway && got.includes(topics[0]) ? ` ${model.info[topics[0]].title} is ticked off on your path.` : ''}`) + toFinish;
  const missedTopics = [...new Set([...missed.setMissed.map((x) => x.topic), ...missed.exits.map((x) => x.topic)])].filter((t) => model.info[t]?.stocked);
  const revisit = missedTopics.map((t) => ({ id: t, title: model.info[t].title, href: `#/c/${courseId}/t/${t}` }));
  const title = `${set.halfway ? 'Mixed practice' : 'Practice'}${go0.missed ? ' · your first go' : ' done'}`;
  const end = !unread && endOfUnit(courseId, model, E, topics);
  const mendedNow = (id) => E.mended.has(id) || E.items[id]?.everCorrect;
  const rows = [
    ...Object.values(set.exits || {}).filter((x) => lookup[x.item]).map((x) => withMore(lookup[x.item], answerRow(lookup[x.item], { correct: x.correct, written: isWritten(lookup[x.item]), mended: !!E.topics[x.topic]?.exitSlots?.[x.slot]?.correct }))),
    ...set.manifest.items.filter((r) => lookup[r.item]).map((r) => { const a = set.answers[r.item]; return withMore(lookup[r.item], answerRow(lookup[r.item], a && { correct: a.correct, written: isWritten(lookup[r.item]), mended: a.correct === false && mendedNow(r.item) })); }),
  ];
  const ways = missed.n ? [{ words: 'Retry missed', href: `#/practice/${set.manifest.id}/retry`, testid: 'retry-missed' }] : unread ? [{ words: 'Read the rest of the lesson', href: `#/c/${courseId}/t/${unread}`, testid: 'back-to-lesson', only: true }] : [];
  return html`<${PracticeEnd} courseId=${courseId} topics=${topics} model=${model} E=${E} title=${title} score=${`${right} of ${total} right`} says=${[takeaway + later + writeAgain]} answers=${rows} ways=${ways} end=${end}
    visits=${revisit.map((v) => ({ title: v.title, href: v.href, words: 'Open the lesson', say: 'What you missed comes back in your next recall. A quick reread now makes it easier.' }))}
    more=${topics.length === 1 && moreRows(model, getContent(), courseId, topics[0]).length ? { words: 'More problems', href: `#/more/${courseId}/${topics[0]}`, testid: 'more-problems' } : null} />`;
}

// After a unit's last lesson the way on is said in words: the mixed practice, the project, a night, the unit test.
// Returns what a result page shows for it, or null when the unit is not at its end.
function endOfUnit(courseId, model, E, topics) {
  const uid = model.info[topics[0]]?.unit;
  const end = uid && unitEnd(model, E, uid);
  const test = uid && unitTestState(model, E, uid, todayIndex());
  if (!end || test.status === 'taken') return null;
  const unit = model.units[uid];
  const extra = end.extra && topics.includes(unit.route[unit.route.length - 1])
    && html`<p data-testid="unit-extra">Extra, if you like: <a href=${`#/c/${courseId}/t/${end.extra}`}>${model.info[end.extra].title}</a>. The unit and its test do without it.</p>`;
  const lessons = `All ${unit.route.length} lessons of ${unit.title} are done.`;
  if (end.mixed) {
    return { ways: [wayTo(courseId, 'Start the mixed practice', `#/practice/halfway/${uid}`, 'unit-mixed')], says: [html`<p data-testid="unit-end">${lessons} Next comes a mixed practice on them${end.project && end.project !== 'done' ? ', then the project' : ''}${unit.test ? ', and after a night’s sleep the unit test' : ''}.</p>`, extra] };
  }
  if (end.project === 'todo') {
    const p = projectPitch(getContent().courses.courses[courseId].units[uid].capstone, unit.title);
    const later = () => { emit('project.later', { course: courseId, unit: uid, on: true }); go(courseId, `#/next/${courseId}`); };
    return {
      ways: [wayTo(courseId, 'Start the project', `#/c/${courseId}/u/${uid}/project`, 'unit-project'), { words: 'Later', href: `#/next/${courseId}`, testid: 'unit-project-later', onClick: (e) => { e.preventDefault(); later(); } }],
      says: [html`<p data-testid="unit-end">${lessons} Next is the project, <b>${p.title}</b>. <${Md} inline src=${`${p.what} ${p.long}`} /></p>`, html`<p class="d-soft">${unit.test ? 'Then, after a night’s sleep, the unit test. ' : ''}“Later” moves on; the project stays open for you.</p>`, extra],
    };
  }
  return extra ? { says: [extra] } : null;
}

// The same for the desk: one line on the unit, and its test when it can be taken (the unit's page tells the rest).
function unitStandOf(courseId, model, E, topics) {
  const uid = model.info[topics[0]]?.unit;
  const route = model.units[uid]?.route || [];
  if (!route.length || !topics.every((t) => route.includes(t))) return null;
  const day = todayIndex();
  const stand = unitStanding(model, E, uid, day);
  const s = stand.test;
  if (s.status === 'taken' || s.status === 'none') return null;
  const href = s.status === 'due' || s.status === 'early' ? `#/test/start/${encodeURIComponent(`unit:${uid}`)}` : s.status === 'started' ? `#/test/${s.attempt}` : null;
  return { says: [html`<p class="d-soft" data-testid="stand-line">${stand.done} of ${stand.total} lessons of this unit are done. ${href && html`${testLine(s, day)} <a class="d-link" data-testid="stand-test" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>${s.status === 'started' ? 'Carry on with the unit test' : s.status === 'early' ? 'Take the unit test now' : 'Take the unit test'}</a>`}</p>`] };
}

export function RetryPage({ id }) {
  const { derived, content } = useStore();
  const s = derived.E.sets[id];
  const courseId = s && courseOfSet(content, s);
  const [rows] = useState(() => {
    if (!s) return [];
    const E = getDerived().E;
    const model = getDerived().models[courseId];
    const { setMissed } = missedOf(s, model, E);
    const { exits: missedSlots } = missedOf(s, model, E);
    const exits = exitsFor(model, E, itemLookup(content), s.manifest.scope.topics.map((t) => t.id), { retry: true, avoid: new Set(setMissed.map((x) => x.id)) }).filter((x) => missedSlots.some((m) => m.topic === x.topic && String(m.slot) === String(x.slot)));
    return [...exits, ...setMissed.map((it) => ({ key: `retry:${it.id}`, item: it, ctx: 'extra', seed: `retry:${id}` }))];
  });
  const [done, setDone] = useState(false);
  const tally = useRef({ right: 0, total: 0 });
  if (!s) return html`<${Nowhere} title="Nothing to try again">That practice is not here any more.</${Nowhere}>`;
  if (done || !rows.length) return html`<${RetryDone} courseId=${courseId} set=${s} tally=${tally.current} rows=${done ? rowsOf(done) : []} />`;
  const onAnswer = (row, r, meta) => {
    if (!isWritten(row.item) && r.correct != null) { tally.current.total++; if (r.correct) tally.current.right++; }
    if (row.ctx === 'exit') emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    else emit('graded', graded(row.item, { ctx: 'extra', ref: `retry:${id}`, slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, first: false, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    return [];
  };
  return html`<${Runner} title="Retry missed" rows=${rows} onAnswer=${onAnswer} onDone=${setDone} testid="retry-runner" />`;
}

function RetryDone({ courseId, set, tally, rows }) {
  const { derived } = useStore();
  const model = derived.models[courseId];
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const { right, total } = tally;
  const takeaway = !total ? 'Nothing left to go back to.' : right === total ? 'Going back over misses is how they stick.' : `${total - right === 1 ? 'The one still wrong comes' : 'The ones still wrong come'} back in a later practice.`;
  const end = endOfUnit(courseId, model, derived.E, topics);
  return html`<${PracticeEnd} courseId=${courseId} topics=${topics} model=${model} E=${derived.E} title="Retry done" score=${total ? `${right} of ${total} right this time` : 'Done'} says=${[takeaway]} end=${end} answers=${rows} />`;
}

export function CheckPage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model ? exitsFor(model, getDerived().E, itemLookup(content), [topicId], { retry: true }) : []));
  const [done, setDone] = useState(false);
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Quick check', beat: null, beatTitle: '', item: null }), []);
  if (!model?.info[topicId]) return html`<${NoLesson} />`;
  if (done || !rows.length) {
    const all = Object.values(derived.E.topics[topicId]?.exitSlots || {});
    const slots = all.filter((x) => !x.open); // open items are interview practice: not scored
    const needed = model.info[topicId].exit.length - (model.info[topicId].exitOpen || []).length;
    const practice = all.length - slots.length;
    const ok = slots.length === needed && slots.every((x) => x.correct);
    return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} kind="Quick check" title="Quick check done" score=${needed ? `${slots.filter((x) => x.correct).length} of ${needed} right` : 'Done'}
      says=${[ok ? `**${model.info[topicId].title}**: the basics are in place.` : 'A miss here comes back in your next practice.', practice > 0 && `${practice} of them ${practice === 1 ? 'is' : 'are'} for your interview practice, and not scored.`]} answers=${done ? rowsOf(done) : []} />`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Quick check · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} testid="check-runner" />`;
}

// Problems of a lesson he has not seen yet: a few of its own, and what was asked in papers he brought.
function moreRows(model, content, courseId, topicId) {
  const lookup = itemLookup(content);
  const res = forge({ topics: [topicId], level: 'same', type: 'surprise', count: 5, model, E: getDerived().E, items: servableItems(content), seed: now() });
  const own = res.items.map((x) => ({ key: `more:${x.item}`, item: lookup[x.item], seed: 'more' })).filter((x) => x.item);
  return [...own, ...bankRowsFor(content, getState().events, courseId, topicId, Math.max(2, 5 - own.length)).map((item) => ({ key: `more:${item.id}`, item, seed: 'more', bank: true, label: 'Asked before' }))];
}

export function MorePage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model?.info[topicId] ? moreRows(model, content, courseId, topicId) : []));
  const [done, setDone] = useState(false);
  if (!model?.info[topicId]) return html`<${NoLesson} />`;
  // he has seen them all: what there is on this lesson is its practice
  if (!rows.length) return html`<${Starting} courseId=${courseId} topics=${() => [topicId]} />`;
  if (done) return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} kind="More problems" title="More problems" score="Done" says=${['Extra practice keeps it fresh.']} answers=${rowsOf(done)} />`;
  const onAnswer = (row, r, meta) => { if (isWritten(row.item)) return []; if (row.bank) { emit('activity.answer', { course: courseId, item: row.item.id, topic: topicId, correct: !!r.correct }); return []; } emit('graded', graded(row.item, { ctx: 'forge', ref: 'forge', slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`More problems · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} testid="more-runner" />`;
}

export function ReviewPage() {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  const [session] = useState(() => {
    if (!courseId || !derived.models[courseId]) return { rows: [] };
    const { model, plan } = todayPlan(getDerived(), content, courseId);
    const item = plan.items.find((x) => x.kind === 'review');
    const s = item ? reviewSession(model, getDerived().E, content.courses.atlas.items, item.kcs) : [];
    return { rows: s.filter((x) => x.item).map((x) => ({ key: `review:${x.kc}`, item: x.item, kc: x.kc, topic: x.topic, seed: 'review' })) };
  });
  const [score, setScore] = useState(null);
  const right = useRef(0);
  useEffect(() => setCtx({ topic: null, course: courseId, section: 'Recall', beat: null, beatTitle: '', item: null }), []);
  if (score) return html`<${PracticeEnd} courseId=${courseId} topics=${[...new Set(session.rows.map((x) => x.topic))]} model=${derived.models[courseId]} E=${derived.E} kind="Quick recall" title="Recall done" score=${`${score.right} of ${score.total} remembered`} says=${[score.right < score.total ? 'The ones you missed come back sooner, so they stick.' : 'Your memory is in good shape.']} answers=${rowsOf(score.done)} />`;
  if (!session.rows.length) return courseId && derived.models[courseId] ? html`<${Note} courseId=${courseId} place=${place('Quick recall')} title="Nothing to recall today" testid="result" says=${['Your memory is in good shape.']} />` : html`<${Nowhere} title="Nothing to recall yet">It begins once you have a course and a lesson behind you.</${Nowhere}>`;
  const onAnswer = (row, r, meta) => { if (r.correct) right.current++; emit('graded', graded(row.item, { topic: row.topic, kcs: [row.kc], ctx: 'review', ref: 'reviews', slot: null, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title="Quick recall" rows=${session.rows} onAnswer=${onAnswer} onDone=${(done) => setScore({ right: right.current, total: session.rows.length, done })} testid="recall-runner" />`;
}

export function HalfwayPage({ unit }) {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  const model = derived.models[courseId];
  const existing = Object.values(derived.E.sets).find((s) => s.halfway && s.manifest.scope.topics.some((t) => model?.info[t.id]?.unit === unit));
  const [none, setNone] = useState(false);
  useEffect(() => {
    if (existing || !model) return;
    const day = todayIndex();
    const due = halfwayDue(model, derived.E, day).find((h) => h.unit === unit);
    // at the unit's end it mixes the whole unit; earlier, the lessons the plan found ready
    const route = model.units[unit].route;
    const all = route.every((id) => derived.E.topics[id]?.practicedDay != null);
    const topics = all ? route : due?.topics || route.slice(0, model.units[unit].halfwayAfter || 3);
    const id = `half-${unit}-${dateOf(day)}`;
    const manifest = freezeHalfway({ id, created: new Date(now()).toISOString(), unit, topics, model, E: derived.E, items: servableItems(content), seed: id });
    if (manifest.items.length) emit('set.frozen', { manifest });
    else setNone(true);
  }, [unit]);
  if (none) return html`<${NothingHere} courseId=${courseId} />`;
  if (!existing) return html`<${GettingReady} courseId=${courseId} />`;
  return html`<${PracticePage} id=${existing.manifest.id} />`;
}

export function RepairPage({ ref_ }) {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  const E = derived.E;
  const a = E.actions.find((x) => `${x.attempt}#${x.index}` === ref_);
  const model = derived.models[courseId];
  const [rows] = useState(() => {
    if (!a) return [];
    const rung = Math.max(1, (E.topics[a.target]?.ladder.rung ?? 2) - 1);
    const pool = practicePool(content.courses.atlas.items, a.target).filter((x) => !E.exposure.has(x.id)).sort((x, y) => Math.abs(x.level - rung) - Math.abs(y.level - rung)).slice(0, a.kind === 'drill' ? 6 : a.kind === 'pacing' ? 5 : 4);
    return pool.map((it) => ({ key: `fix:${it.id}`, item: it, seed: 'fix' }));
  });
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(null);
  if (!a || !model) return html`<${Nowhere} title="Nothing to put right here">What a test asked you to go back to is done.</${Nowhere}>`;
  const title = model.info[a.target]?.title || a.target;
  if (done || a.status === 'done') return html`<${PracticeEnd} courseId=${courseId} topics=${[a.target]} model=${model} E=${E} kind="Fix-up" title="Fix-up" score="Done" says=${[`**${title}** gets a few new questions on another day.`]} answers=${done ? rowsOf(done) : []} />`;
  const finish = (x) => { emit('repair.done', { attempt: a.attempt, index: a.index, minutes: a.minutes }); setDone(x || null); };
  if (!started) {
    const read = `#/c/${courseId}/t/${a.target}`;
    return html`<${Note} courseId=${courseId} topicId=${a.target} place=${place(title, 'Fix-up')} title=${title} testid="fixup"
      says=${[`Your test showed that this one is not firm yet. ${a.kind === 'repair' ? 'Skim the lesson, then try a few problems.' : 'A few problems will settle it.'}`]}
      onward=${rows.length ? { words: `Start · ${rows.length} problem${rows.length === 1 ? '' : 's'}`, onClick: () => setStarted(true), testid: 'fixup-start' } : { words: 'Mark as done', onClick: () => finish(), testid: 'fixup-done' }}
      others=${a.kind === 'repair' ? [{ words: 'Read the lesson again', href: read, onClick: (e) => { e.preventDefault(); go(courseId, read); } }] : []} />`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { ctx: 'extra', ref: ref_, slot: 'repair', correct: !!r.correct, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Fix-up · ${title}`} rows=${rows} onAnswer=${onAnswer} onDone=${finish} testid="fixup-runner" />`;
}
