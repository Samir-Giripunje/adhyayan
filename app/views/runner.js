import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, now, todayIndex, getDerived, getContent, getState } from '../store.js';
import { freezeHalfway, forge, reviewSession, practicePool, askable, comeBack, codeTasks } from '../core/assemble.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { earlyExit } from '../core/ladder.js';
import { halfwayDue } from '../core/planner.js';
import { evidenceState, practicedParts } from '../core/evidence.js';
import { DONE_STATES, earlierWords } from '../core/next.js';
import { unitStanding, standLine, testLine, firstGo, firstGoLine, needWords, leftWords, unitTestState } from '../core/unittest.js';
import { unitEnd, projectPitch, putOff } from '../core/project.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, itemLookup, servableItems } from '../plan.js';
import { ItemBody } from './items.js';
import { CodeTask } from './codetask.js';
import { WrittenTask } from './written.js';
import { isWritten } from '../core/written.js';
import { setCtx, onTutorOpened } from './tutor.js';
import { courseOfTopic, metKcs, nextFor, onwardFrom, go, practiceable, exitsFor, freezeFor } from '../learner.js';
import { bankRowsFor } from './section.js';
import { PractiseAgain } from './practise-again.js';
import { StepBar } from './stepbar.js';
import { Diya } from './diya.js';
import { DeskRun } from './desk/task.js';
import { Ending, Again } from './desk/ending.js';
import { topicOnDesk } from './desk/frame.js';
import { answerRow, answersName } from '../core/task.js';
import { Button, Segments, Meter, StateNode, Card, Loading, Skeleton, SkeletonText, EmptyState } from './kit.js';

export function Dots({ level = 2 }) {
  const n = Math.max(1, Math.min(5, level));
  return html`<span class="dots" title=${`Difficulty ${n} of 5`} aria-label=${`Difficulty ${n} of 5`}><small>Easy</small>${[1, 2, 3, 4, 5].map((i) => html`<i class=${i <= n ? 'on' : ''}></i>`)}<small>Hard</small></span>`;
}

const graded = (it, extra) => ({ item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, first: true, revealed: false, confidence: 'think', misconception: null, ...extra });

function Step({ row, item, profiles, mode, onAnswered, onNext, last, seed }) {
  const [value, setValue] = useState(() => emptyResponse(item));
  const [result, setResult] = useState(null);
  const [hints, setHints] = useState(0);
  const [code, setCode] = useState(null);
  const [sol, setSol] = useState(false);
  const t0 = useRef(now());
  const ready = ['code', 'debug'].includes(item.kind) ? code?.submitted : isAnswered(item, value);
  const check = () => {
    const r = gradeItem(item, value, { code });
    if (!r) return;
    setResult(r);
    onAnswered(r, { hints, seconds: Math.round((now() - t0.current) / 1000) });
  };
  // Not knowing is an answer too: it counts as not yet, and the worked answer opens.
  const giveUp = () => {
    const r = { correct: false, skipped: true };
    setResult(r);
    onAnswered(r, { hints, seconds: Math.round((now() - t0.current) / 1000) });
  };
  // a miss gets its reason once: the picked option's own sentence or a known wrong value's (both shown above), else the
  // worked answer, else a hint
  const said = result && !result.correct && (result.commonWrong || (item.options || []).some((o) => (o.id === value || [value].flat().includes(o.id)) && o.why_md) || result.rows);
  const why = result && !result.correct && (!said || result.skipped) ? item.solution_md || item.hints?.[0] || null : null;
  return html`<${Card} as="article" class=${cx('runner-card', result && 'is-fresh')} data-testid="runner-card">
    <div class="rc-meta"><${Dots} level=${item.level} />${row.label && html`<span class="small muted">${row.label}</span>`}</div>
    <div class=${cx('q', 'item-card', 'bare', `k-${item.kind}`, result && (result.correct ? 'is-right' : 'is-wrong'))} data-item=${item.id} data-kind=${item.kind}>
      <${ItemBody} item=${item} profiles=${profiles} value=${value} set=${setValue} result=${result} locked=${!!result} seed=${seed} onCode=${setCode} labelCtx=${row.labelCtx} />
    </div>
    ${hints > 0 && !result && html`<div class="hint" data-content>${item.hints.slice(0, hints).map((h) => html`<div><${Icon} name="spark" /> <${Md} src=${h} inline /></div>`)}</div>`}
    ${result && html`<div class=${cx('verdict', result.correct ? 'ok' : 'bad')} data-testid="verdict">
      <b>${result.correct ? html`<${Icon} name="check" size=${16} /> Correct` : result.skipped ? 'Here is how it goes' : result.partial != null ? `Not yet: ${Math.round(result.partial * 100)}% right` : 'Not yet'}</b>
      ${!result.correct && html`<span class="verdict-note small">No marks lost. It comes back later so it sticks.</span>`}
      ${result.commonWrong && html`<div data-content><${Md} src=${result.commonWrong.why_md} /></div>`}
      ${why && html`<div class="solution" data-content data-testid="verdict-why"><${Md} src=${why} /></div>`}
      ${item.solution_md && item.solution_md !== why && html`<${Button} variant="link" onClick=${() => setSol(!sol)}>${sol ? 'Hide' : 'Show'} the worked answer</${Button}>`}
      ${sol && item.solution_md !== why && html`<div class="solution" data-content><${Md} src=${item.solution_md} /></div>`}
    </div>`}
    <footer class="rc-foot">
      ${mode === 'practice' && !result && item.hints?.length > 0 && hints < 2 && html`<${Button} variant="ghost" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'Hint'}</${Button}>`}
      ${!result && item.solution_md && item.class !== 'judged' && !['code', 'debug'].includes(item.kind) && html`<${Button} variant="quiet" data-testid="runner-showme" onClick=${giveUp}>Not sure: show the worked answer</${Button}>`}
      <span class="grow"></span>
      ${result ? html`<${Button} variant="primary" data-testid="runner-next" onClick=${onNext}>${last ? 'See result' : 'Next'}</${Button}>`
        : html`<${Button} variant="primary" data-testid="runner-check" disabled=${!ready} onClick=${check}>Check</${Button}>`}
    </footer>
  </${Card}>`;
}

// The progress bar shows where you are from question 1: one segment per question, the done ones jade-filled and the
// current one lit (long runs fall back to one continuous bar that counts the current question as half done).
export function RunnerHead({ title, step, total, leave = '#/', label = 'Save and leave', noun = '' }) {
  const at = Math.min(step, total);
  return html`<header class="runner-head">
    <a class="runner-x" href=${leave} aria-label=${label} title=${label}><${Icon} name="close" size=${18} /></a>
    <span class="runner-title">${title}</span><span class="runner-count" data-testid="runner-count">${noun ? `${noun} ` : ''}${at} of ${total}</span>
  </header>
  ${total <= 24
    ? html`<${Segments} class="runner-segs" total=${total} done=${at - 1} now=${at - 1} value=${at} label="Progress" />`
    : html`<div class="runner-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax=${total} aria-valuenow=${at}><i style=${`width:${Math.round(((at - 0.5) / Math.max(1, total)) * 100)}%`}></i></div>`}`;
}

const isCode = (x) => x.class === 'code';

// ref: what the run is (a set id, 'fix', …): a code task's unfinished text is kept under it.
export function Runner({ title, rows, mode = 'practice', onAnswer, onDone, leave, testid = 'runner', bar = null, ref = testid, later = false }) {
  const { content } = useStore();
  const [queue, setQueue] = useState(rows);
  const [i, setI] = useState(0);
  const [answered, setAnswered] = useState({});
  const assisted = useRef({});
  const row = queue[i];
  useEffect(() => onTutorOpened(() => { if (row && !answered[row.key]) assisted.current[row.key] = true; }), [row?.key, answered]);
  if (!row) return html`<div class="page runner-page"><p class="muted">Nothing to answer here.</p></div>`;
  const item = row.item;
  const answer = (at, r, meta) => {
    setAnswered((a) => ({ ...a, [at.key]: r }));
    // rows to ask again at the end of the run (a missed question coming back)
    const add = onAnswer(at, r, { ...meta, assisted: !!assisted.current[at.key] || meta.hints > 0 }) || [];
    if (add.length) setQueue((q) => [...q, ...add]);
  };
  const onAnswered = (r, meta) => answer(row, r, meta);
  const over = () => onDone({ queue, answered });
  const next = () => (i + 1 < queue.length ? setI(i + 1) : over());
  // the tasks of a unit whose file says "page": "desk" stand on the desk its lessons have (app/views/desk/task.js)
  const courseId = courseOfTopic(content, item.topic);
  if (rows.every((r) => topicOnDesk(content.courses.courses[courseId], r.topic || r.item.topic))) {
    return html`<${DeskRun} courseId=${courseId} title=${title} queue=${queue} at=${i} go=${setI} answered=${answered} onAnswered=${answer} onDone=${over} runRef=${ref} later=${later} comesBack=${later || !!row.again} testid=${testid} />`;
  }
  // the questions that come back are counted on their own, so the count of the practice never moves
  const firstGoCount = queue.filter((x) => !x.again).length;
  return html`<div class=${cx('page', 'runner-page', isCode(item) && 'is-code', isWritten(item) && 'is-written')} data-testid=${testid}>
    <${RunnerHead} title=${title} step=${row.again ? i - firstGoCount + 1 : i + 1} total=${row.again ? queue.length - firstGoCount : firstGoCount} noun=${row.again ? 'Once more' : ''} leave=${leave} />
    ${isCode(item) ? html`<${CodeTask} key=${row.key} row=${row} item=${item} runRef=${ref} onAnswered=${onAnswered} onNext=${next} last=${i + 1 >= queue.length} />`
      : isWritten(item) ? html`<${WrittenTask} key=${row.key} row=${row} item=${item} runRef=${ref} onAnswered=${onAnswered} onNext=${next} last=${i + 1 >= queue.length} later=${later && row.ctx !== 'exit'} />`
      : html`<${Step} key=${row.key} row=${row} item=${item} profiles=${content.courses.profiles} mode=${mode} onAnswered=${onAnswered} onNext=${next} last=${i + 1 >= queue.length} seed=${row.seed} />`}
    ${bar}
  </div>`;
}

// mood: Diya's face on the result (pleased on a good result, idle otherwise; never in plain mode). revisit: the
// lessons behind the misses, each one click away. "Not yet" is violet, never red.
export function ResultView({ title, score, takeaway, primary, secondary, more, testid = 'result', meter = null, mood = null, revisit = null }) {
  const { state } = useStore();
  return html`<div class="page v2-page narrow result-page" data-testid=${testid}>
    <div class="result-hero">
      ${mood && !state.settings.plain && html`<span data-testid="result-diya" data-mood=${mood}><${Diya} size=${64} state=${mood} /></span>`}
      <p class="kicker">${title}</p>
      <h1 class="display score" data-testid="score">${score}</h1>
    </div>
    ${meter && html`<${Meter} class="score-meter" legend results=${Array.from({ length: meter.total }, (_, k) => (k < meter.right ? 'right' : 'miss'))} />`}
    <p class="lede takeaway" data-testid="takeaway">${takeaway}</p>
    <div class="cta-row">${primary}</div>
    ${revisit?.length > 0 && html`<section class="revisit" data-testid="revisit"><span class="td-h">What to revisit</span>
      <p class="small muted">These come back in your next recall, too. A quick reread now makes the retry easier.</p>
      <ul>${revisit.map((r) => html`<li><${Card} variant="interactive" href=${r.href} data-testid="revisit-link"><${StateNode} state="review" label=${false} /><span class="rv-title" data-content>${r.title}</span><span class="rv-go">Open lesson <${Icon} name="arrow" size=${13} /></span></${Card}></li>`)}</ul></section>`}
    ${secondary && html`<div class="result-links">${secondary}</div>`}
    ${more}
  </div>`;
}

// The way on after `after`, as words and an address: what NextLink shows, and the end of a practice on the desk.
export function nextWay(courseId, after) {
  const { n, ahead } = courseId ? onwardFrom(courseId, after) : { n: null, ahead: null };
  return {
    n, ahead,
    label: ahead ? ahead.label : n ? (n.item ? `Next: ${n.copy.title}` : n.unwritten ? 'Next lesson' : n.later ? `Next time: ${n.later.title}` : 'Back to your course') : 'Home',
    href: ahead ? ahead.href : courseId ? `#/next/${courseId}` : '#/',
  };
}
const wayTo = (courseId, words, href, testid) => ({ words, href, testid, onClick: (e) => { e.preventDefault(); go(courseId, href); } });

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
const allOnDesk = (courseId, topics) => topics.length > 0 && topics.every((t) => topicOnDesk(getContent().courses.courses[courseId], t));
// What was answered in a run that keeps no record of its own: each row once, as it stood at the end.
const rowsOf = ({ queue, answered }) => queue.filter((r) => !r.again).map((r) => {
  const a = answered[r.key];
  const back = queue.some((x) => x.again && (x.orig?.id === r.item.id || (r.ctx === 'exit' && x.ctx === 'exit' && x.slot === r.slot && x.topic === r.topic)) && answered[x.key]?.correct);
  return withMore(r.item, answerRow(r.item, a && { correct: a.correct, written: !!a.written, mended: back }));
});
const withMore = (item, row) => ({ ...row, more: () => html`<${Again} item=${item} />` });

// `button`: a secondary button beside the primary one (Retry missed first, Continue course always there).
// `after`: the lessons just finished. Ahead of the plan, Next is the lesson after them, with the plan beside it.
export function NextLink({ courseId, primary = false, button = false, after = null }) {
  useStore();
  const { n, ahead, label, href } = nextWay(courseId, after);
  const open = (to) => (e) => { e.preventDefault(); go(courseId, to); };
  return html`<${Button} variant=${primary ? 'primary' : button ? 'secondary' : 'quiet'} size=${primary || button ? 'lg' : 'md'} data-testid="result-next" href=${href} onClick=${open(href)} iconRight=${primary || button ? 'arrow' : null} iconSize=${15}>${button && !ahead ? 'Continue course' : label}</${Button}>
    ${ahead && html`<${Button} variant="quiet" data-testid="result-plan" href=${`#/next/${courseId}`} onClick=${open(`#/next/${courseId}`)}>${earlierWords(n)}</${Button}>`}
    ${!ahead && n?.copy?.note && html`<p class="small muted next-why" data-testid="next-why">${n.copy.note}</p>`}`;
}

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
  if (!none) return html`<div class="page v2-page narrow"><${PracticeSkeleton} /></div>`;
  return html`<${NothingHere} courseId=${courseId} />`;
}

function NothingHere({ courseId }) {
  return html`<div class="page v2-page narrow" data-testid="no-practice">
    <h1 class="display">No practice problems here yet</h1>
    <p class="lede">There is nothing to ask here at the moment. Your lessons are open in the meantime.</p>
    <div class="cta-row"><${Button} variant="primary" size="lg" data-testid="no-practice-back" href=${`#/c/${courseId}`}>Back to your course</${Button}></div>
  </div>`;
}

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
  if (!s) return html`<div class="page v2-page narrow"><p>This practice could not be found. <a href="#/">Go home</a></p></div>`;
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
  if (!rows.length) return Object.keys(set.answers).length || set.exits ? html`<${Finish} id=${m.id} />` : html`<${NothingHere} courseId=${courseId} />`;
  const topic = m.scope.topics[0]?.id;
  const bar = !halfway && topic && html`<${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topic }} where=${`Practice · ${model.info[topic]?.title || ''}`} />`;
  return html`<${Runner} title=${title} rows=${rows} onAnswer=${onAnswer} onDone=${() => emit('set.submitted', { set: m.id })} leave="#/" testid="practice-runner" bar=${bar} ref=${m.id} later />`;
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
  if (!model?.info[topicId]) return html`<div class="page v2-page narrow"><p>Topic not found. <a href="#/">Go home</a></p></div>`;
  if (!rows.length) return null;
  if (done && allOnDesk(courseId, [topicId])) return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} title="One task" score="Warm-up done" says=${['That is the warm-up. The test is there when you are ready.']} answers=${rowsOf(done)} />`;
  if (done) return html`<${ResultView} title=${model.info[topicId].title} score="Warm-up done" takeaway="That is the warm-up. The test is there when you are ready." primary=${html`<${NextLink} courseId=${courseId} after=${[topicId]} primary />`} />`;
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { ctx: 'set', ref: 'one', slot: 'current', correct: !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds })); return []; };
  return html`<${Runner} title=${`One task · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} leave="#/" testid="one-runner" />`;
}

export function LeftPage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model?.info[topicId] ? leftRows(model, content, courseId, topicId) : []));
  const [done, setDone] = useState(false);
  const n = useRef(100);
  const used = useRef(new Set(rows.map((x) => x.item.id)));
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Practice', beat: null, beatTitle: '', item: null }), []);
  if (!model?.info[topicId]) return html`<div class="page v2-page narrow"><p>Topic not found. <a href="#/">Go home</a></p></div>`;
  const E = derived.E;
  const title = model.info[topicId].title;
  if (done || !rows.length) {
    const isDone = E.topics[topicId]?.practicedDay != null;
    const end = isDone && endOfUnit(courseId, model, E, [topicId]);
    if (allOnDesk(courseId, [topicId])) return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${E} title=${title} score=${isDone ? 'Lesson done' : 'Saved'} end=${end} answers=${done ? rowsOf(done) : []}
      says=${[isDone ? `You've put right everything you missed. **${title}** is ticked off.` : 'What is left stays here for you.']} />`;
    return html`<${ResultView} title=${title} score=${isDone ? 'Lesson done' : 'Saved'} takeaway=${isDone ? `You've put right everything you missed. ${title} is ticked off.` : 'What is left stays here for you.'}
      primary=${end?.primary || html`<${NextLink} courseId=${courseId} after=${[topicId]} primary />`} more=${html`${end && end.more}<${UnitStand} courseId=${courseId} model=${model} E=${E} topics=${[topicId]} brief=${!!end} />`} />`;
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
  return html`<${Runner} title=${`${title} · to finish it`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} leave="#/" testid="left-runner" ref="left" />`;
}

function Finish({ id }) {
  useEffect(() => { emit('set.submitted', { set: id }); }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Saving…</p></div>`;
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
  const mood = total && right / total >= 0.8 ? 'pleased' : 'idle';
  const more = topics.length === 1 && html`<p class="more-row"><${Button} variant="ghost" size="sm" href=${`#/more/${courseId}/${topics[0]}`} data-testid="more-problems">More problems</${Button}></p>`;
  const title = `${set.halfway ? 'Mixed practice' : 'Practice'}${go0.missed ? ' · your first go' : ' done'}`;
  const end = !unread && endOfUnit(courseId, model, E, topics, missed.n > 0);
  if (allOnDesk(courseId, topics)) {
    const mendedNow = (id) => E.mended.has(id) || E.items[id]?.everCorrect;
    const rows = [
      ...Object.values(set.exits || {}).filter((x) => lookup[x.item]).map((x) => withMore(lookup[x.item], answerRow(lookup[x.item], { correct: x.correct, written: isWritten(lookup[x.item]), mended: !!E.topics[x.topic]?.exitSlots?.[x.slot]?.correct }))),
      ...set.manifest.items.filter((r) => lookup[r.item]).map((r) => { const a = set.answers[r.item]; return withMore(lookup[r.item], answerRow(lookup[r.item], a && { correct: a.correct, written: isWritten(lookup[r.item]), mended: a.correct === false && mendedNow(r.item) })); }),
    ];
    const ways = missed.n ? [{ words: 'Retry missed', href: `#/practice/${set.manifest.id}/retry`, testid: 'retry-missed' }] : unread ? [{ words: 'Read the rest of the lesson', href: `#/c/${courseId}/t/${unread}`, testid: 'back-to-lesson', only: true }] : [];
    return html`<${PracticeEnd} courseId=${courseId} topics=${topics} model=${model} E=${E} title=${title} score=${`${right} of ${total} right`} says=${[takeaway + later + writeAgain]} answers=${rows} ways=${ways} end=${end}
      visits=${revisit.map((v) => ({ title: v.title, href: v.href, words: 'Open the lesson', say: 'What you missed comes back in your next recall. A quick reread now makes it easier.' }))}
      more=${topics.length === 1 ? { words: 'More problems', href: `#/more/${courseId}/${topics[0]}`, testid: 'more-problems' } : null} />`;
  }
  return html`<${ResultView} title=${title} score=${`${right} of ${total} right`} takeaway=${takeaway + later + writeAgain} meter=${total <= 30 ? { right, total } : null} mood=${mood} revisit=${revisit}
    primary=${missed.n ? html`<${Button} variant="primary" size="lg" data-testid="retry-missed" href=${`#/practice/${set.manifest.id}/retry`}>Retry missed</${Button}>${end?.primary || html`<${NextLink} courseId=${courseId} after=${topics} button />`}`
      : unread ? html`<${Button} variant="primary" size="lg" data-testid="back-to-lesson" href=${`#/c/${courseId}/t/${unread}`}>Read the rest of the lesson</${Button}><${NextLink} courseId=${courseId} after=${topics} button />`
      : end?.primary || html`<${NextLink} courseId=${courseId} after=${topics} primary />`}
    more=${html`${end && end.more}<${UnitStand} courseId=${courseId} model=${model} E=${E} topics=${topics} brief=${!!end} />${more}`} />`;
}

// After a unit's last lesson the way on is said in words: the mixed practice, the project, a night, the unit test.
// Returns what a result page shows for it, or null when the unit is not at its end.
function endOfUnit(courseId, model, E, topics, second = false) {
  const uid = model.info[topics[0]]?.unit;
  const end = uid && unitEnd(model, E, uid);
  const test = uid && unitTestState(model, E, uid, todayIndex());
  if (!end || test.status === 'taken') return null;
  const unit = model.units[uid];
  const to = (href) => (e) => { e.preventDefault(); go(courseId, href); };
  // beside "Retry missed" it is the second button, not a second first one
  const button = (label, href, testid) => html`<${Button} variant=${second ? 'secondary' : 'primary'} size="lg" data-testid=${testid} href=${href} onClick=${to(href)}>${label}</${Button}>`;
  const extra = end.extra && topics.includes(unit.route[unit.route.length - 1])
    && html`<p data-testid="unit-extra">Extra, if you like: <a href=${`#/c/${courseId}/t/${end.extra}`}>${model.info[end.extra].title}</a>. The unit and its test do without it.</p>`;
  const lessons = `All ${unit.route.length} lessons of ${unit.title} are done.`;
  if (end.mixed) {
    return { ways: [wayTo(courseId, 'Start the mixed practice', `#/practice/halfway/${uid}`, 'unit-mixed')], says: [html`<p data-testid="unit-end">${lessons} Next comes a mixed practice on them${end.project && end.project !== 'done' ? ', then the project' : ''}, and after a night’s sleep the unit test.</p>`, extra],
      primary: button('Start the mixed practice', `#/practice/halfway/${uid}`, 'unit-mixed'), more: html`<section class="unit-end" data-testid="unit-end"><p>${lessons} Next comes a mixed practice on them${end.project && end.project !== 'done' ? ', then the project' : ''}, and after a night’s sleep the unit test.</p>${extra}</section>` };
  }
  if (end.project === 'todo') {
    const p = projectPitch(getContent().courses.courses[courseId].units[uid].capstone, unit.title);
    const later = () => { emit('project.later', { course: courseId, unit: uid, on: true }); go(courseId, `#/next/${courseId}`); };
    return {
      ways: [wayTo(courseId, 'Start the project', `#/c/${courseId}/u/${uid}/project`, 'unit-project'), { words: 'Later', href: `#/next/${courseId}`, testid: 'unit-project-later', onClick: (e) => { e.preventDefault(); later(); } }],
      says: [html`<p data-testid="unit-end">${lessons} Next is the project, <b>${p.title}</b>. <${Md} inline src=${`${p.what} ${p.long}`} /></p>`, html`<p class="d-soft">Then, after a night’s sleep, the unit test. “Later” moves on; the project stays open for you.</p>`, extra],
      primary: html`${button('Start the project', `#/c/${courseId}/u/${uid}/project`, 'unit-project')}<${Button} variant="secondary" size="lg" data-testid="unit-project-later" onClick=${later}>Later</${Button}>`,
      more: html`<section class="unit-end" data-testid="unit-end"><p>${lessons} Next is the project, <b>${p.title}</b>. <${Md} inline src=${`${p.what} ${p.long}`} /></p>
        <p class="small muted">Then, after a night’s sleep, the unit test. “Later” moves on; the project stays open for you.</p>${extra}</section>`,
    };
  }
  return extra ? { says: [extra], primary: null, more: html`<section class="unit-end" data-testid="unit-end">${extra}</section>` } : null;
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

// Where the unit stands after a practice: how many of its lessons are done, and what its test still waits for.
function UnitStand({ courseId, model, E, topics, brief = false }) {
  const uid = model.info[topics[0]]?.unit;
  const route = model.units[uid]?.route || [];
  if (!route.length || !topics.every((t) => route.includes(t))) return null;
  const day = todayIndex();
  const stand = unitStanding(model, E, uid, day);
  const s = stand.test;
  if (s.status === 'taken' || s.status === 'none') return null;
  const put = putOff(model, E, courseId, uid);
  const href = s.status === 'due' || s.status === 'early' ? `#/test/start/${encodeURIComponent(`unit:${uid}`)}` : s.status === 'started' ? `#/test/${s.attempt}` : null;
  return html`<section class="unit-stand small" data-testid="unit-stand">
    ${!brief && html`<p class="muted" data-testid="stand-line">${standLine(stand, model, model.units[uid].title, E)}</p>`}
    ${s.status === 'missing' ? html`<p class="muted">The unit test still waits for: ${s.missing.map((m, i) => html`${i > 0 ? '; ' : ''}${model.info[m.id].title} (${needWords(model, E, m.id, m.need)})`)}.</p>`
      : html`<p class="muted">${testLine(s, day)}</p>`}
    ${put && html`<p class="muted" data-testid="stand-project">Still open: your project, <a href=${`#/c/${courseId}/u/${uid}/project`} data-content>${projectPitch(getContent().courses.courses[courseId].units[uid].capstone, model.units[uid].title).title}</a>.</p>`}
    <${PractiseAgain} courseId=${courseId} model=${model} ids=${[...(s.status === 'missing' ? s.missing.filter((m) => m.need === 'again').map((m) => m.id) : []), ...stand.shaky]} />
    ${href && html`<${Button} size="sm" href=${href} data-testid="stand-test" onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>${s.status === 'early' ? 'Take the unit test now' : s.status === 'started' ? 'Carry on with the unit test' : 'Take the unit test'}</${Button}>`}
  </section>`;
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
  if (!s) return html`<div class="page v2-page narrow"><p>Nothing to retry. <a href="#/">Go home</a></p></div>`;
  if (done || !rows.length) return html`<${RetryDone} courseId=${courseId} set=${s} tally=${tally.current} rows=${done ? rowsOf(done) : []} />`;
  const onAnswer = (row, r, meta) => {
    if (!isWritten(row.item) && r.correct != null) { tally.current.total++; if (r.correct) tally.current.right++; }
    if (row.ctx === 'exit') emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    else emit('graded', graded(row.item, { ctx: 'extra', ref: `retry:${id}`, slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, first: false, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    return [];
  };
  return html`<${Runner} title="Retry missed" rows=${rows} onAnswer=${onAnswer} onDone=${setDone} leave="#/" testid="retry-runner" />`;
}

function RetryDone({ courseId, set, tally, rows }) {
  const { derived } = useStore();
  const model = derived.models[courseId];
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const { right, total } = tally;
  const takeaway = !total ? 'Nothing left to go back to.' : right === total ? 'Going back over misses is how they stick.' : `${total - right === 1 ? 'The one still wrong comes' : 'The ones still wrong come'} back in a later practice.`;
  const end = endOfUnit(courseId, model, derived.E, topics);
  if (allOnDesk(courseId, topics)) return html`<${PracticeEnd} courseId=${courseId} topics=${topics} model=${model} E=${derived.E} title="Retry done" score=${total ? `${right} of ${total} right this time` : 'Done'} says=${[takeaway]} end=${end} answers=${rows} />`;
  return html`<${ResultView} title="Retry done" score=${total ? `${right} of ${total} right this time` : 'Done'} takeaway=${takeaway} primary=${end?.primary || html`<${NextLink} courseId=${courseId} after=${topics} primary />`}
    more=${html`${end && end.more}<${UnitStand} courseId=${courseId} model=${model} E=${derived.E} topics=${topics} brief=${!!end} />`} />`;
}

export function CheckPage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model ? exitsFor(model, getDerived().E, itemLookup(content), [topicId], { retry: true }) : []));
  const [done, setDone] = useState(false);
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Quick check', beat: null, beatTitle: '', item: null }), []);
  if (!model?.info[topicId]) return html`<div class="page v2-page narrow"><p>Topic not found. <a href="#/">Go home</a></p></div>`;
  if (done || !rows.length) {
    const all = Object.values(derived.E.topics[topicId]?.exitSlots || {});
    const slots = all.filter((x) => !x.open); // open items are interview practice: not scored
    const needed = model.info[topicId].exit.length - (model.info[topicId].exitOpen || []).length;
    const practice = all.length - slots.length;
    if (allOnDesk(courseId, [topicId])) {
      const ok = slots.length === needed && slots.every((x) => x.correct);
      return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} kind="Quick check" title="Quick check done" score=${needed ? `${slots.filter((x) => x.correct).length} of ${needed} right` : 'Done'}
        says=${[ok ? `**${model.info[topicId].title}**: the basics are in place.` : 'A miss here comes back in your next practice.', practice > 0 && `${practice} of them ${practice === 1 ? 'is' : 'are'} for your interview practice, and not scored.`]} answers=${done ? rowsOf(done) : []} />`;
    }
    return html`<${ResultView} title="Quick check done" score=${needed ? `${slots.filter((x) => x.correct).length} of ${needed} right${practice ? ` · ${practice} for your interview practice, not scored` : ''}` : `${practice} for your interview practice, not scored`} takeaway=${slots.every((x) => x.correct) && slots.length === needed ? `${model.info[topicId].title}: the basics are in place.` : 'A miss here comes back in your next practice.'} mood=${slots.every((x) => x.correct) ? 'pleased' : 'idle'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Quick check · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} leave="#/" testid="check-runner" bar=${html`<${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topicId }} where=${`Quick check · ${model.info[topicId].title}`} />`} />`;
}

export function MorePage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => {
    if (!model) return [];
    const lookup = itemLookup(content);
    const res = forge({ topics: [topicId], level: 'same', type: 'surprise', count: 5, model, E: getDerived().E, items: servableItems(content), seed: now() });
    const own = res.items.map((x) => ({ key: `more:${x.item}`, item: lookup[x.item], seed: 'more' })).filter((x) => x.item);
    return [...own, ...bankRowsFor(content, getState().events, courseId, topicId, Math.max(2, 5 - own.length)).map((item) => ({ key: `more:${item.id}`, item, seed: 'more', bank: true, label: 'Asked before' }))];
  });
  const [done, setDone] = useState(false);
  if (!model?.info[topicId]) return html`<div class="page v2-page narrow"><p>Topic not found. <a href="#/">Go home</a></p></div>`;
  if (!rows.length) return html`<${ResultView} title="More problems" score="That's all for now" takeaway=${`You've seen every problem we have for ${model.info[topicId].title}. New ones appear here when your tutor writes them.`} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  if (done && allOnDesk(courseId, [topicId])) return html`<${PracticeEnd} courseId=${courseId} topics=${[topicId]} model=${model} E=${derived.E} kind="More problems" title="More problems" score="Done" says=${['Extra practice keeps it fresh.']} answers=${rowsOf(done)} />`;
  if (done) return html`<${ResultView} title="More problems" score="Done" takeaway="Extra practice keeps it fresh." primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const onAnswer = (row, r, meta) => { if (isWritten(row.item)) return []; if (row.bank) { emit('activity.answer', { course: courseId, item: row.item.id, topic: topicId, correct: !!r.correct }); return []; } emit('graded', graded(row.item, { ctx: 'forge', ref: 'forge', slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`More problems · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${setDone} leave="#/" testid="more-runner" />`;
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
  if (score && allOnDesk(courseId, session.rows.map((x) => x.topic))) return html`<${PracticeEnd} courseId=${courseId} topics=${[...new Set(session.rows.map((x) => x.topic))]} model=${derived.models[courseId]} E=${derived.E} kind="Quick recall" title="Recall done" score=${`${score.right} of ${score.total} remembered`} says=${[score.right < score.total ? 'The ones you missed come back sooner, so they stick.' : 'Your memory is in good shape.']} answers=${rowsOf(score.done)} />`;
  if (score || !session.rows.length) return html`<${ResultView} title="Recall done" score=${score ? `${score.right} of ${score.total} remembered` : 'Nothing to recall today'} takeaway=${score && score.right < score.total ? 'The ones you missed come back sooner, so they stick.' : 'Your memory is in good shape.'} mood=${score && score.right >= score.total * 0.8 ? 'pleased' : 'idle'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const onAnswer = (row, r, meta) => { if (r.correct) right.current++; emit('graded', graded(row.item, { topic: row.topic, kcs: [row.kc], ctx: 'review', ref: 'reviews', slot: null, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title="Quick recall" rows=${session.rows} onAnswer=${onAnswer} onDone=${(done) => setScore({ right: right.current, total: session.rows.length, done })} leave="#/" testid="recall-runner" />`;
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
  if (!existing) return html`<div class="page v2-page narrow"><${PracticeSkeleton} /></div>`;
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
  if (!a || !model) return html`<div class="page v2-page narrow"><${EmptyState} title="Nothing to fix here" mood="pleased" action=${html`<${Button} href="#/">Go home</${Button}>`} /></div>`;
  const title = model.info[a.target]?.title || a.target;
  if (a.status === 'done') return html`<${ResultView} title="Fix-up done" score="Done" takeaway=${`${title} gets a few new questions on another day.`} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const finish = () => emit('repair.done', { attempt: a.attempt, index: a.index, minutes: a.minutes });
  if (!started) {
    return html`<div class="page v2-page narrow fixup-page" data-testid="fixup">
      <p class="kicker">Fix-up</p><h1 class="display">${title}</h1>
      <p class="lede">Your test showed this one is shaky. ${a.kind === 'repair' ? 'Skim the lesson, then try a few problems.' : 'A few problems will settle it.'}</p>
      <div class="cta-row">${rows.length ? html`<${Button} variant="primary" size="lg" data-testid="fixup-start" onClick=${() => setStarted(true)}>Start · ${rows.length} problem${rows.length === 1 ? '' : 's'}</${Button}>` : html`<${Button} variant="primary" size="lg" data-testid="fixup-done" onClick=${finish}>Mark as done</${Button}>`}</div>
      ${a.kind === 'repair' && html`<p class="result-links"><${Button} variant="quiet" href=${`#/c/${courseId}/t/${a.target}`}>Read the lesson again</${Button}></p>`}
    </div>`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { ctx: 'extra', ref: ref_, slot: 'repair', correct: !!r.correct, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Fix-up · ${title}`} rows=${rows} onAnswer=${onAnswer} onDone=${finish} leave="#/" testid="fixup-runner" />`;
}

// While a practice set is put together: the runner's shape, quietly shimmering.
function PracticeSkeleton() {
  return html`<${Loading} label="Getting your practice ready" testid="page-loading">
    <${Skeleton} w="40%" /><div class="skel-card"><${Skeleton} w="30%" /><${SkeletonText} lines=${3} /><${Skeleton} h="44px" /><${Skeleton} h="44px" /></div>
  </${Loading}>`;
}
