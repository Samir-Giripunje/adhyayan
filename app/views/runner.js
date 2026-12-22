import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, now, todayIndex, getDerived, getContent, getState } from '../store.js';
import { freezeHalfway, forge, reviewSession, practicePool, askable } from '../core/assemble.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { earlyExit } from '../core/ladder.js';
import { halfwayDue } from '../core/planner.js';
import { evidenceState } from '../core/evidence.js';
import { DONE_STATES, earlierWords } from '../core/next.js';
import { unitStanding, standLine, testLine, firstGo, firstGoLine, NEED_WORDS } from '../core/unittest.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, itemLookup, servableItems } from '../plan.js';
import { ItemBody } from './items.js';
import { CodeTask } from './codetask.js';
import { WrittenTask } from './written.js';
import { isWritten } from '../core/written.js';
import { setCtx, onTutorOpened } from './tutor.js';
import { courseOfTopic, metKcs, nextFor, onwardFrom, go, practiceable, exitsFor, freezeFor } from '../learner.js';
import { bankRowsFor } from './section.js';
import { StepBar } from './stepbar.js';
import { Diya } from './diya.js';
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
  return html`<${Card} as="article" class=${cx('runner-card', result && 'is-fresh')} data-testid="runner-card">
    <div class="rc-meta"><${Dots} level=${item.level} />${row.label && html`<span class="small muted">${row.label}</span>`}</div>
    <div class=${cx('q', 'item-card', 'bare', `k-${item.kind}`, result && (result.correct ? 'is-right' : 'is-wrong'))} data-item=${item.id} data-kind=${item.kind}>
      <${ItemBody} item=${item} profiles=${profiles} value=${value} set=${setValue} result=${result} locked=${!!result} seed=${seed} onCode=${setCode} labelCtx=${row.labelCtx} />
    </div>
    ${hints > 0 && !result && html`<div class="hint" data-content>${item.hints.slice(0, hints).map((h) => html`<div><${Icon} name="spark" /> <${Md} src=${h} inline /></div>`)}</div>`}
    ${result && html`<div class=${cx('verdict', result.correct ? 'ok' : 'bad')} data-testid="verdict">
      <b>${result.correct ? html`<${Icon} name="check" size=${16} /> Correct` : result.partial != null ? `Not yet: ${Math.round(result.partial * 100)}% right` : 'Not yet'}</b>
      ${!result.correct && html`<span class="verdict-note small">No marks lost. It comes back later so it sticks.</span>`}
      ${result.commonWrong && html`<div data-content><${Md} src=${result.commonWrong.why_md} /></div>`}
      ${item.solution_md && html`<${Button} variant="link" onClick=${() => setSol(!sol)}>${sol ? 'Hide' : 'Show'} the worked answer</${Button}>`}
      ${sol && html`<div class="solution" data-content><${Md} src=${item.solution_md} /></div>`}
    </div>`}
    <footer class="rc-foot">
      ${mode === 'practice' && !result && item.hints?.length > 0 && hints < 2 && html`<${Button} variant="ghost" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'Hint'}</${Button}>`}
      <span class="grow"></span>
      ${result ? html`<${Button} variant="primary" data-testid="runner-next" onClick=${onNext}>${last ? 'See result' : 'Next'}</${Button}>`
        : html`<${Button} variant="primary" data-testid="runner-check" disabled=${!ready} onClick=${check}>Check</${Button}>`}
    </footer>
  </${Card}>`;
}

// The progress bar shows where you are from question 1: one segment per question, the done ones jade-filled and the
// current one lit (long runs fall back to one continuous bar that counts the current question as half done).
export function RunnerHead({ title, step, total, leave = '#/', label = 'Save and leave' }) {
  const at = Math.min(step, total);
  return html`<header class="runner-head">
    <a class="runner-x" href=${leave} aria-label=${label} title=${label}><${Icon} name="close" size=${18} /></a>
    <span class="runner-title">${title}</span><span class="runner-count" data-testid="runner-count">${at} of ${total}</span>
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
  const onAnswered = (r, meta) => {
    setAnswered({ ...answered, [row.key]: r });
    const skip = onAnswer(row, r, { ...meta, assisted: !!assisted.current[row.key] || meta.hints > 0 }) || [];
    if (skip.length) setQueue(queue.filter((x, j) => j <= i || !skip.includes(x.key)));
  };
  const next = () => (i + 1 < queue.length ? setI(i + 1) : onDone());
  return html`<div class=${cx('page', 'runner-page', isCode(item) && 'is-code', isWritten(item) && 'is-written')} data-testid=${testid}>
    <${RunnerHead} title=${title} step=${i + 1} total=${queue.length} leave=${leave} />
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

// `button`: a secondary button beside the primary one (Retry missed first, Continue course always there).
// `after`: the lessons just finished. Ahead of the plan, Next is the lesson after them, with the plan beside it.
export function NextLink({ courseId, primary = false, button = false, after = null }) {
  useStore();
  const { n, ahead } = courseId ? onwardFrom(courseId, after) : { n: null, ahead: null };
  const label = ahead ? ahead.label : n ? (n.item ? `Next: ${n.copy.title}` : n.unwritten ? 'Next lesson' : n.later ? `Next time: ${n.later.title}` : 'Back to your course') : 'Home';
  const href = ahead ? ahead.href : courseId ? `#/next/${courseId}` : '#/';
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

function SetRunner({ set, courseId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const m = set.manifest;
  const halfway = set.halfway;
  const ctx = halfway ? 'halfway' : 'set';
  useEffect(() => setCtx({ topic: m.scope.topics[0]?.id, course: courseId, section: 'Practice', beat: null, beatTitle: '', item: null }), []);
  const [rows] = useState(() => {
    const E = getDerived().E;
    const lookup = itemLookup(content);
    // a quick-check question missed earlier comes back here too: practising once more is how a lesson gets done
    const pre = halfway ? [] : exitsFor(model, E, lookup, m.scope.topics.map((t) => t.id), { retry: true, avoid: new Set(m.items.map((x) => x.item)) }).filter((x) => !E.sets[m.id]?.exits?.[`${x.topic}:${x.slot}`]);
    const setRows = m.items.filter((r) => lookup[r.item] && !E.lastGraded?.[`${m.id}|${r.item}`]).map((r) => ({ key: `set:${r.item}`, item: lookup[r.item], ctx, slot: r.slot, labelCtx: { ctx: halfway ? 'mixed' : 'set', slot: r.slot } }));
    return [...pre, ...setRows];
  });
  const firsts = useRef({});
  const onAnswer = (row, r, meta) => {
    if (row.ctx === 'exit') { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, in: m.id, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; }
    const it = row.item;
    if (isWritten(it)) { emit('written.checked', { item: it.id, topic: it.topic, ref: m.id, ...r.written }); return []; }
    emit('graded', graded(it, { ctx, ref: m.id, slot: row.slot, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null }));
    if (ctx !== 'set' || row.slot !== 'current' || isCode(it)) return [];
    const mine = (firsts.current[it.topic] ||= []);
    mine.push({ item: it.id, correct: !!r.correct, first: true, assisted: meta.assisted, revealed: false, seconds: meta.seconds });
    const current = rows.filter((x) => x.ctx === 'set' && x.slot === 'current' && x.item.topic === it.topic && !isCode(x.item) && !isWritten(x.item));
    if (mine.length === 5 && earlyExit(mine, Object.fromEntries(current.map((x) => [x.item.id, x.item.est_seconds || 60])))) {
      const r0 = getDerived().E.topics[it.topic]?.ladder.rung ?? 2;
      if (r0 < 5) emit('ladder.move', { topic: it.topic, from: r0, to: r0 + 1, why: 'early exit: first 5 correct, unaided and fast' });
      return current.filter((x) => !mine.some((a) => a.item === x.item.id)).map((x) => x.key);
    }
    return [];
  };
  const title = halfway ? 'Mixed practice' : `Practice · ${m.scope.topics.length > 1 ? `${m.scope.topics.length} topics` : model.info[m.scope.topics[0].id]?.title}`;
  // nothing to ask and nothing answered (its questions have left the course) is not a practice: nothing is saved
  if (!rows.length) return Object.keys(set.answers).length || set.exits ? html`<${Finish} id=${m.id} />` : html`<${NothingHere} courseId=${courseId} />`;
  const topic = m.scope.topics[0]?.id;
  const bar = !halfway && topic && html`<${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topic }} where=${`Practice · ${model.info[topic]?.title || ''}`} />`;
  return html`<${Runner} title=${title} rows=${rows} onAnswer=${onAnswer} onDone=${() => emit('set.submitted', { set: m.id })} leave="#/" testid="practice-runner" bar=${bar} ref=${m.id} later />`;
}

function Finish({ id }) {
  useEffect(() => { emit('set.submitted', { set: id }); }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Saving…</p></div>`;
}

function missedOf(set, model, E) {
  const lookup = itemLookup(getContent());
  const setMissed = Object.entries(set.answers).filter(([id, a]) => a.correct === false && !E.items[id]?.everCorrect && lookup[id]).map(([id]) => lookup[id]);
  // only what this practice asked: a quick-check slot missed in it and still not right
  const exits = Object.values(set.exits || {}).filter((x) => x.correct === false && !E.topics[x.topic]?.exitSlots?.[x.slot]?.correct);
  return { setMissed, exits, n: setMissed.length + exits.length };
}

function PracticeResult({ set, courseId }) {
  const { derived } = useStore();
  const E = derived.E;
  const model = derived.models[courseId];
  // a written answer is checked by the learner and is never counted
  const answers = Object.values(set.answers).filter((a) => a.correct != null);
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const exitSlots = Object.values(set.exits || {}).filter((x) => x.correct != null).map((x) => ({ correct: x.correct, items: [x] }));
  const missed = missedOf(set, model, E);
  const go0 = firstGo(answers, exitSlots, missed.n);
  const { right, total } = go0;
  const got = topics.filter((t) => DONE_STATES.has(evidenceState(E, t, model.info[t])));
  const shaky = topics.find((t) => !got.includes(t));
  const lookup = itemLookup(getContent());
  const left = set.manifest.items.filter((r) => lookup[r.item] && isCode(lookup[r.item]) && !set.answers[r.item]).length;
  const later = left ? ` ${left === 1 ? 'A code task is' : `${left} code tasks are`} left for later, and ${left === 1 ? 'comes' : 'come'} back in a later practice.` : '';
  const again = set.manifest.items.some((r) => set.answers[r.item] && E.written[r.item] && !E.written[r.item].done);
  const writeAgain = again ? ' Your written answer comes back in a later practice.' : '';
  // a set that ended early says why: its other questions were skipped after a quick, clean start
  const skipped = set.manifest.items.filter((r) => lookup[r.item] && !isCode(lookup[r.item]) && !isWritten(lookup[r.item]) && !set.answers[r.item]).length;
  const early = skipped ? ` Your first five were right and quick, so ${skipped === 1 ? 'one more like them was' : `${skipped} more like them were`} skipped.` : '';
  const takeaway = go0.missed === 0 ? (got.length ? `You've got ${model.info[got[0]].title}. It's ticked off on your path.` : 'All correct. Nice work.')
    : firstGoLine(go0, shaky ? model.info[shaky].title : '');
  const missedTopics = [...new Set([...missed.setMissed.map((x) => x.topic), ...missed.exits.map((x) => x.topic)])].filter((t) => model.info[t]?.stocked);
  const revisit = missedTopics.map((t) => ({ id: t, title: model.info[t].title, href: `#/c/${courseId}/t/${t}` }));
  const mood = total && right / total >= 0.8 ? 'pleased' : 'idle';
  const more = topics.length === 1 && html`<p class="more-row"><${Button} variant="ghost" size="sm" href=${`#/more/${courseId}/${topics[0]}`} data-testid="more-problems">More problems</${Button}></p>`;
  const title = `${set.halfway ? 'Mixed practice' : 'Practice'}${go0.missed ? ' · your first go' : ' done'}`;
  return html`<${ResultView} title=${title} score=${`${right} of ${total} right`} takeaway=${takeaway + early + later + writeAgain} meter=${total <= 30 ? { right, total } : null} mood=${mood} revisit=${revisit}
    primary=${missed.n ? html`<${Button} variant="primary" size="lg" data-testid="retry-missed" href=${`#/practice/${set.manifest.id}/retry`}>Retry missed</${Button}><${NextLink} courseId=${courseId} after=${topics} button />` : html`<${NextLink} courseId=${courseId} after=${topics} primary />`}
    more=${html`${!set.halfway && html`<${UnitStand} courseId=${courseId} model=${model} E=${E} topics=${topics} />`}${more}`} />`;
}

// Where the unit stands after a practice: how many of its lessons are done, and what its test still waits for.
function UnitStand({ courseId, model, E, topics }) {
  const uid = model.info[topics[0]]?.unit;
  const route = model.units[uid]?.route || [];
  if (!route.length || !topics.every((t) => route.includes(t))) return null;
  const day = todayIndex();
  const stand = unitStanding(model, E, uid, day);
  const s = stand.test;
  if (s.status === 'taken' || s.status === 'none') return null;
  const href = s.status === 'due' || s.status === 'early' ? `#/test/start/${encodeURIComponent(`unit:${uid}`)}` : s.status === 'started' ? `#/test/${s.attempt}` : null;
  return html`<section class="unit-stand small" data-testid="unit-stand">
    <p class="muted" data-testid="stand-line">${standLine(stand, model, model.units[uid].title)}</p>
    ${s.status === 'missing' ? html`<p class="muted">The unit test still waits for: ${s.missing.map((m, i) => html`${i > 0 ? '; ' : ''}${model.info[m.id].title} (${NEED_WORDS[m.need]})`)}.</p>`
      : html`<p class="muted">${testLine(s, day)}</p>`}
    ${stand.shaky.map((id) => html`<${Button} size="sm" variant="ghost" data-testid="stand-practise" href=${`#/practice/topic/${courseId}/${id}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/practice/topic/${courseId}/${id}`); }}>Practise ${model.info[id].title} once more</${Button}>`)}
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
  if (done || !rows.length) return html`<${RetryDone} courseId=${courseId} set=${s} tally=${tally.current} />`;
  const onAnswer = (row, r, meta) => {
    if (!isWritten(row.item) && r.correct != null) { tally.current.total++; if (r.correct) tally.current.right++; }
    if (row.ctx === 'exit') emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    else emit('graded', graded(row.item, { ctx: 'extra', ref: `retry:${id}`, slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, first: false, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    return [];
  };
  return html`<${Runner} title="Retry missed" rows=${rows} onAnswer=${onAnswer} onDone=${() => setDone(true)} leave="#/" testid="retry-runner" />`;
}

function RetryDone({ courseId, set, tally }) {
  const { derived } = useStore();
  const model = derived.models[courseId];
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const { right, total } = tally;
  const takeaway = !total ? 'Nothing left to go back to.' : right === total ? 'Going back over misses is how they stick.' : `${total - right === 1 ? 'The one still wrong comes' : 'The ones still wrong come'} back in a later practice.`;
  return html`<${ResultView} title="Retry done" score=${total ? `${right} of ${total} right this time` : 'Done'} takeaway=${takeaway} primary=${html`<${NextLink} courseId=${courseId} after=${topics} primary />`}
    more=${!set.halfway && html`<${UnitStand} courseId=${courseId} model=${model} E=${derived.E} topics=${topics} />`} />`;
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
    return html`<${ResultView} title="Quick check done" score=${needed ? `${slots.filter((x) => x.correct).length} of ${needed} right${practice ? ` · ${practice} for your interview practice, not scored` : ''}` : `${practice} for your interview practice, not scored`} takeaway=${slots.every((x) => x.correct) && slots.length === needed ? `${model.info[topicId].title}: the basics are in place.` : 'A miss here comes back in your next practice.'} mood=${slots.every((x) => x.correct) ? 'pleased' : 'idle'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: isWritten(row.item) ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Quick check · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${() => setDone(true)} leave="#/" testid="check-runner" bar=${html`<${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topicId }} where=${`Quick check · ${model.info[topicId].title}`} />`} />`;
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
  if (done) return html`<${ResultView} title="More problems" score="Done" takeaway="Extra practice keeps it fresh." primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const onAnswer = (row, r, meta) => { if (isWritten(row.item)) return []; if (row.bank) { emit('activity.answer', { course: courseId, item: row.item.id, topic: topicId, correct: !!r.correct }); return []; } emit('graded', graded(row.item, { ctx: 'forge', ref: 'forge', slot: null, correct: r.correct == null ? null : !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`More problems · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${() => setDone(true)} leave="#/" testid="more-runner" />`;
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
  if (score || !session.rows.length) return html`<${ResultView} title="Recall done" score=${score ? `${score.right} of ${score.total} remembered` : 'Nothing to recall today'} takeaway=${score && score.right < score.total ? 'The ones you missed come back sooner, so they stick.' : 'Your memory is in good shape.'} mood=${score && score.right >= score.total * 0.8 ? 'pleased' : 'idle'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const onAnswer = (row, r, meta) => { if (r.correct) right.current++; emit('graded', graded(row.item, { topic: row.topic, kcs: [row.kc], ctx: 'review', ref: 'reviews', slot: null, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title="Quick recall" rows=${session.rows} onAnswer=${onAnswer} onDone=${() => setScore({ right: right.current, total: session.rows.length })} leave="#/" testid="recall-runner" />`;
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
    const topics = due?.topics || model.units[unit].route.slice(0, model.units[unit].halfwayAfter || 3);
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
  if (a.status === 'done') return html`<${ResultView} title="Fix-up done" score="Done" takeaway=${`${title} gets a short retest on another day.`} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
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
