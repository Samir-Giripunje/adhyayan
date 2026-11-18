import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, now, todayIndex, getDerived, getContent, getState } from '../store.js';
import { freezeSet, freezeHalfway, forge, reviewSession, practicePool } from '../core/assemble.js';
import { gradeItem, isAnswered, emptyResponse } from '../core/items.js';
import { earlyExit } from '../core/ladder.js';
import { halfwayDue, setCap } from '../core/planner.js';
import { evidenceState } from '../core/evidence.js';
import { DONE_STATES } from '../core/next.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, itemLookup, servableItems } from '../plan.js';
import { ItemBody } from './items.js';
import { setCtx, onTutorOpened } from './tutor.js';
import { courseOfTopic, metKcs, nextFor, go, practiceable } from '../learner.js';
import { bankRowsFor } from './section.js';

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
  const judged = item.class === 'judged';
  const check = () => {
    const r = gradeItem(item, value, { code });
    if (!r) return;
    setResult(r);
    onAnswered(r, { hints, seconds: Math.round((now() - t0.current) / 1000) });
  };
  return html`<article class="runner-card" data-testid="runner-card">
    <div class="rc-meta"><${Dots} level=${item.level} />${row.label && html`<span class="small muted">${row.label}</span>`}</div>
    <div class=${cx('q', 'item-card', 'bare', `k-${item.kind}`, result && (judged ? 'is-judged' : result.correct ? 'is-right' : 'is-wrong'))} data-item=${item.id} data-kind=${item.kind}>
      <${ItemBody} item=${item} profiles=${profiles} value=${value} set=${setValue} result=${result} locked=${!!result} seed=${seed} onCode=${setCode} labelCtx=${row.labelCtx} />
    </div>
    ${hints > 0 && !result && html`<div class="hint" data-content>${item.hints.slice(0, hints).map((h) => html`<div><${Icon} name="spark" /> <${Md} src=${h} inline /></div>`)}</div>`}
    ${result && html`<div class=${cx('verdict', judged ? 'neutral' : result.correct ? 'ok' : 'bad')} data-testid="verdict">
      <b>${judged ? 'Saved. Compare yours with the worked answer.' : result.correct ? 'Correct' : result.partial != null ? `Not quite: ${Math.round(result.partial * 100)}% right` : 'Not quite'}</b>
      ${result.commonWrong && html`<div data-content><${Md} src=${result.commonWrong.why_md} /></div>`}
      ${item.solution_md && html`<button class="link-btn" onClick=${() => setSol(!sol)}>${sol ? 'Hide' : 'Show'} the worked answer</button>`}
      ${sol && html`<div class="solution" data-content><${Md} src=${item.solution_md} /></div>`}
    </div>`}
    <footer class="rc-foot">
      ${mode === 'practice' && !result && item.hints?.length > 0 && hints < 2 && html`<button class="btn ghost" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'Hint'}</button>`}
      <span class="grow"></span>
      ${result ? html`<button class="btn primary" data-testid="runner-next" onClick=${onNext}>${last ? 'See result' : 'Next'}</button>`
        : html`<button class="btn primary" data-testid="runner-check" disabled=${!ready} onClick=${check}>Check</button>`}
    </footer>
  </article>`;
}

export function RunnerHead({ title, step, total, leave = '#/', label = 'Save and leave' }) {
  return html`<header class="runner-head">
    <a class="runner-x" href=${leave} aria-label=${label} title=${label}><${Icon} name="close" size=${18} /></a>
    <span class="runner-title">${title}</span><span class="runner-count" data-testid="runner-count">${Math.min(step, total)} of ${total}</span>
  </header>
  <div class="runner-bar" aria-hidden="true"><i style=${`width:${Math.round((Math.max(0, step - 1) / Math.max(1, total)) * 100)}%`}></i></div>`;
}

export function Runner({ title, rows, mode = 'practice', onAnswer, onDone, leave, testid = 'runner' }) {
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
  return html`<div class="page runner-page" data-testid=${testid}>
    <${RunnerHead} title=${title} step=${i + 1} total=${queue.length} leave=${leave} />
    <${Step} key=${row.key} row=${row} item=${item} profiles=${content.courses.profiles} mode=${mode} onAnswered=${onAnswered} onNext=${next} last=${i + 1 >= queue.length} seed=${row.seed} />
  </div>`;
}

export function ResultView({ title, score, takeaway, primary, secondary, more, testid = 'result' }) {
  return html`<div class="page v2-page narrow result-page" data-testid=${testid}>
    <p class="kicker">${title}</p>
    <h1 class="display score" data-testid="score">${score}</h1>
    <p class="lede takeaway" data-testid="takeaway">${takeaway}</p>
    <div class="cta-row">${primary}</div>
    ${secondary && html`<div class="result-links">${secondary}</div>`}
    ${more}
  </div>`;
}

export function NextLink({ courseId, primary = false }) {
  useStore();
  const n = courseId ? nextFor(courseId) : null;
  const label = n ? (n.item ? `Next: ${n.copy.title}` : n.later ? `Next time: ${n.later.title}` : 'Back to your course') : 'Home';
  const href = courseId ? `#/next/${courseId}` : '#/';
  return html`<a class=${cx(primary ? 'btn primary big' : 'link-quiet')} data-testid="result-next" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>${label}${primary ? html` <${Icon} name="arrow" size=${15} />` : ''}</a>`;
}

const courseOfSet = (content, s) => courseOfTopic(content, s.manifest.scope.topics[0]?.id);

function exitRows(model, E, lookup, topics, { retry = false, avoid = new Set() } = {}) {
  const out = [];
  const items = getContent().courses.atlas.items;
  const used = new Set(avoid);
  for (const t of topics) {
    const tp = E.topics[t];
    const ids = model.info[t]?.exit || [];
    ids.forEach((id, k) => {
      const slot = k + 1;
      const s = tp?.exitSlots?.[slot];
      if (s?.correct) return;
      if (s && !retry) return;
      const orig = lookup[id];
      if (!orig) return;
      let it = orig;
      if (s) {
        it = (items[t] || []).find((x) => x.use === 'set' && x.level <= 2 && !E.exposure.has(x.id) && !used.has(x.id) && x.kcs.some((kc) => orig.kcs.includes(kc)) && x.class !== 'judged' && x.class !== 'code');
        if (!it) return;
      }
      used.add(it.id);
      out.push({ key: `exit:${t}:${slot}:${it.id}`, item: it, ctx: 'exit', topic: t, slot, label: 'Quick check', seed: `exit:${t}`, labelCtx: { ctx: 'exit', firstLearning: true } });
    });
  }
  return out;
}

function freezeFor(courseId, topics, { id, dry = false } = {}) {
  const derived = getDerived();
  const content = getContent();
  const { model, plan, day } = todayPlan(derived, content, courseId);
  const E = derived.E;
  const scope = topics.map((t) => ({ id: t, kcs: metKcs(model, E, t).length ? metKcs(model, E, t) : model.info[t].kcs }));
  const S = setCap(model.setShare, plan.D_day);
  const usedToday = Object.values(E.sets).filter((s) => s.day === day && !s.halfway).reduce((a, s) => a + s.manifest.minutes, 0);
  const reviewLeft = Math.max(0, plan.R_day - (plan.items.find((x) => x.kind === 'review')?.min || 0));
  const sid = id || `set-${dateOf(day)}-${Math.floor(now() / 1000) % 100000}`;
  return freezeSet({ id: sid, created: new Date(now()).toISOString(), day, mode: 'session', scope, model, E, items: servableItems(content), seed: dry ? 'preview' : sid, S: Math.max(5 * scope.length, S - usedToday), reviewLeft });
}

export function practiceCount(courseId, topicId) {
  const derived = getDerived();
  const model = derived.models[courseId];
  const lookup = itemLookup(getContent());
  return exitRows(model, derived.E, lookup, [topicId]).length + freezeFor(courseId, [topicId], { dry: true }).items.length;
}

function startSet(courseId, topics, empty = `#/next/${courseId}`) {
  const E = getDerived().E;
  const open = Object.values(E.sets).find((s) => s.status === 'open' && !s.halfway && s.manifest.scope.topics.some((t) => topics.includes(t.id)));
  if (open) return location.replace(`#/practice/${open.manifest.id}`);
  const manifest = freezeFor(courseId, topics);
  if (!manifest.items.length) {
    const model = getDerived().models[courseId];
    if (exitRows(model, E, itemLookup(getContent()), topics).length) return location.replace(`#/check/${courseId}/${topics[0]}`);
    return location.replace(empty);
  }
  emit('set.frozen', { manifest });
  location.replace(`#/practice/${manifest.id}`);
}

export function PracticeStart({ courseId }) {
  useEffect(() => {
    const derived = getDerived();
    const { model, plan } = todayPlan(derived, getContent(), courseId);
    const set = plan.items.find((x) => x.kind === 'set');
    const topics = (set?.topics || []).map((t) => t.id).filter((t) => t && metKcs(model, derived.E, t).length);
    if (!topics.length) location.replace(`#/next/${courseId}`);
    else startSet(courseId, topics);
  }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Getting your practice ready…</p></div>`;
}

export function DonePractice({ courseId }) {
  useEffect(() => {
    const { models, E } = getDerived();
    const topics = models[courseId] ? practiceable(models[courseId], E, getContent()).slice(-3) : [];
    if (!topics.length) location.replace(`#/c/${courseId}`);
    else startSet(courseId, topics, `#/c/${courseId}`);
  }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Getting your practice ready…</p></div>`;
}

export function TopicPractice({ courseId, topicId }) {
  useEffect(() => { startSet(courseId, [topicId]); }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Getting your practice ready…</p></div>`;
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
    const pre = halfway ? [] : exitRows(model, E, lookup, m.scope.topics.map((t) => t.id), { avoid: new Set(m.items.map((x) => x.item)) });
    const setRows = m.items.filter((r) => lookup[r.item] && !E.lastGraded?.[`${m.id}|${r.item}`]).map((r) => ({ key: `set:${r.item}`, item: lookup[r.item], ctx, slot: r.slot, labelCtx: { ctx: halfway ? 'mixed' : 'set', slot: r.slot } }));
    return [...pre, ...setRows];
  });
  const firsts = useRef({});
  const onAnswer = (row, r, meta) => {
    if (row.ctx === 'exit') { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; }
    const it = row.item;
    emit('graded', graded(it, { ctx, ref: m.id, slot: row.slot, correct: r.correct == null ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null }));
    if (ctx !== 'set' || row.slot !== 'current') return [];
    const mine = (firsts.current[it.topic] ||= []);
    mine.push({ item: it.id, correct: !!r.correct, first: true, assisted: meta.assisted, revealed: false, seconds: meta.seconds });
    const current = rows.filter((x) => x.ctx === 'set' && x.slot === 'current' && x.item.topic === it.topic);
    if (mine.length === 5 && earlyExit(mine, Object.fromEntries(current.map((x) => [x.item.id, x.item.est_seconds || 60])))) {
      const r0 = getDerived().E.topics[it.topic]?.ladder.rung ?? 2;
      if (r0 < 5) emit('ladder.move', { topic: it.topic, from: r0, to: r0 + 1, why: 'early exit: first 5 correct, unaided and fast' });
      return current.filter((x) => !mine.some((a) => a.item === x.item.id)).map((x) => x.key);
    }
    return [];
  };
  const title = halfway ? 'Mixed practice' : `Practice · ${m.scope.topics.length > 1 ? `${m.scope.topics.length} topics` : model.info[m.scope.topics[0].id]?.title}`;
  if (!rows.length) return html`<${Finish} id=${m.id} />`;
  return html`<${Runner} title=${title} rows=${rows} onAnswer=${onAnswer} onDone=${() => emit('set.submitted', { set: m.id })} leave="#/" testid="practice-runner" />`;
}

function Finish({ id }) {
  useEffect(() => { emit('set.submitted', { set: id }); }, []);
  return html`<div class="page v2-page narrow"><p class="muted">Saving…</p></div>`;
}

function missedOf(set, model, E) {
  const lookup = itemLookup(getContent());
  const setMissed = Object.entries(set.answers).filter(([id, a]) => a.correct === false && !E.items[id]?.everCorrect && lookup[id]).map(([id]) => lookup[id]);
  const exits = set.halfway ? [] : set.manifest.scope.topics.flatMap((t) => Object.entries(E.topics[t.id]?.exitSlots || {}).filter(([, s]) => !s.correct).map(([slot]) => ({ topic: t.id, slot })));
  return { setMissed, exits, n: setMissed.length + exits.length };
}

function PracticeResult({ set, courseId }) {
  const { derived } = useStore();
  const E = derived.E;
  const model = derived.models[courseId];
  const answers = Object.values(set.answers).filter((a) => a.correct != null);
  const topics = set.manifest.scope.topics.map((t) => t.id);
  const exitSlots = set.halfway ? [] : topics.flatMap((t) => Object.values(E.topics[t]?.exitSlots || {}));
  const right = answers.filter((a) => a.correct).length + exitSlots.filter((s) => s.correct).length;
  const total = answers.length + exitSlots.length;
  const missed = missedOf(set, model, E);
  const got = topics.filter((t) => DONE_STATES.has(evidenceState(E, t, model.info[t])));
  const shaky = topics.find((t) => !got.includes(t));
  const takeaway = missed.n === 0 ? (got.length ? `You've got ${model.info[got[0]].title}. It's ticked off on your path.` : 'All correct. Nice work.')
    : `You missed ${missed.n}. Retry ${missed.n === 1 ? 'it' : 'them'} now, while it's fresh${shaky ? `, to lock in ${model.info[shaky].title}` : ''}.`;
  const more = topics.length === 1 && html`<p class="more-row"><a class="btn ghost sm" href=${`#/more/${courseId}/${topics[0]}`} data-testid="more-problems">More problems</a></p>`;
  return html`<${ResultView} title=${set.halfway ? 'Mixed practice done' : 'Practice done'} score=${`${right} of ${total} right`} takeaway=${takeaway}
    primary=${missed.n ? html`<a class="btn primary big" data-testid="retry-missed" href=${`#/practice/${set.manifest.id}/retry`}>Retry missed</a>` : html`<${NextLink} courseId=${courseId} primary />`}
    secondary=${missed.n ? html`<${NextLink} courseId=${courseId} />` : null} more=${more} />`;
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
    const exits = s.halfway ? [] : exitRows(model, E, itemLookup(content), s.manifest.scope.topics.map((t) => t.id), { retry: true });
    return [...exits, ...setMissed.map((it) => ({ key: `retry:${it.id}`, item: it, ctx: 'extra', seed: `retry:${id}` }))];
  });
  const [done, setDone] = useState(false);
  if (!s) return html`<div class="page v2-page narrow"><p>Nothing to retry. <a href="#/">Go home</a></p></div>`;
  if (done || !rows.length) return html`<${RetryDone} courseId=${courseId} />`;
  const onAnswer = (row, r, meta) => {
    if (row.ctx === 'exit') emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    else emit('graded', graded(row.item, { ctx: 'extra', ref: `retry:${id}`, slot: null, correct: r.correct == null ? null : !!r.correct, first: false, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds }));
    return [];
  };
  return html`<${Runner} title="Retry missed" rows=${rows} onAnswer=${onAnswer} onDone=${() => setDone(true)} leave="#/" testid="retry-runner" />`;
}

function RetryDone({ courseId }) {
  return html`<${ResultView} title="Retry done" score="Done" takeaway="Going back over misses is how they stick." primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
}

export function CheckPage({ courseId, topicId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const [rows] = useState(() => (model ? exitRows(model, getDerived().E, itemLookup(content), [topicId], { retry: true }) : []));
  const [done, setDone] = useState(false);
  useEffect(() => setCtx({ topic: topicId, course: courseId, section: 'Quick check', beat: null, beatTitle: '', item: null }), []);
  if (!model?.info[topicId]) return html`<div class="page v2-page narrow"><p>Topic not found. <a href="#/">Go home</a></p></div>`;
  if (done || !rows.length) {
    const slots = Object.values(derived.E.topics[topicId]?.exitSlots || {});
    return html`<${ResultView} title="Quick check done" score=${`${slots.filter((x) => x.correct).length} of ${model.info[topicId].exit.length} right`} takeaway=${slots.every((x) => x.correct) && slots.length === model.info[topicId].exit.length ? `${model.info[topicId].title}: the basics are in place.` : 'A miss here comes back in your next practice.'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { topic: row.topic, ctx: 'exit', ref: row.topic, slot: row.slot, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Quick check · ${model.info[topicId].title}`} rows=${rows} onAnswer=${onAnswer} onDone=${() => setDone(true)} leave="#/" testid="check-runner" />`;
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
  const onAnswer = (row, r, meta) => { if (row.bank) { emit('bank.answer', { course: courseId, item: row.item.id, topic: topicId, correct: !!r.correct }); return []; } emit('graded', graded(row.item, { ctx: 'forge', ref: 'forge', slot: null, correct: r.correct == null ? null : !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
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
  if (score || !session.rows.length) return html`<${ResultView} title="Recall done" score=${score ? `${score.right} of ${score.total} remembered` : 'Nothing to recall today'} takeaway=${score && score.right < score.total ? 'The ones you missed come back sooner, so they stick.' : 'Your memory is in good shape.'} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const onAnswer = (row, r, meta) => { if (r.correct) right.current++; emit('graded', graded(row.item, { topic: row.topic, kcs: [row.kc], ctx: 'review', ref: 'reviews', slot: null, correct: !!r.correct, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title="Quick recall" rows=${session.rows} onAnswer=${onAnswer} onDone=${() => setScore({ right: right.current, total: session.rows.length })} leave="#/" testid="recall-runner" />`;
}

export function HalfwayPage({ unit }) {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  const model = derived.models[courseId];
  const existing = Object.values(derived.E.sets).find((s) => s.halfway && s.manifest.scope.topics.some((t) => model?.info[t.id]?.unit === unit));
  useEffect(() => {
    if (existing || !model) return;
    const day = todayIndex();
    const due = halfwayDue(model, derived.E, day).find((h) => h.unit === unit);
    const topics = due?.topics || model.units[unit].route.slice(0, model.units[unit].halfwayAfter || 3);
    const id = `half-${unit}-${dateOf(day)}`;
    emit('set.frozen', { manifest: freezeHalfway({ id, created: new Date(now()).toISOString(), unit, topics, model, E: derived.E, items: servableItems(content), seed: id }) });
  }, [unit]);
  if (!existing) return html`<div class="page v2-page narrow"><p class="muted">Getting your practice ready…</p></div>`;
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
  if (!a || !model) return html`<div class="page v2-page narrow"><p>Nothing to fix here. <a href="#/">Go home</a></p></div>`;
  const title = model.info[a.target]?.title || a.target;
  if (a.status === 'done') return html`<${ResultView} title="Fix-up done" score="Done" takeaway=${`${title} gets a short retest on another day.`} primary=${html`<${NextLink} courseId=${courseId} primary />`} />`;
  const finish = () => emit('repair.done', { attempt: a.attempt, index: a.index, minutes: a.minutes });
  if (!started) {
    return html`<div class="page v2-page narrow fixup-page" data-testid="fixup">
      <p class="kicker">Fix-up</p><h1 class="display">${title}</h1>
      <p class="lede">Your test showed this one is shaky. ${a.kind === 'repair' ? 'Skim the lesson, then try a few problems.' : 'A few problems will settle it.'}</p>
      <div class="cta-row">${rows.length ? html`<button class="btn primary big" data-testid="fixup-start" onClick=${() => setStarted(true)}>Start · ${rows.length} problems</button>` : html`<button class="btn primary big" data-testid="fixup-done" onClick=${finish}>Mark as done</button>`}</div>
      ${a.kind === 'repair' && html`<p class="result-links"><a class="link-quiet" href=${`#/c/${courseId}/t/${a.target}`}>Read the lesson again</a></p>`}
    </div>`;
  }
  const onAnswer = (row, r, meta) => { emit('graded', graded(row.item, { ctx: 'extra', ref: ref_, slot: 'repair', correct: !!r.correct, extra: true, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds, misconception: r.misconception || null })); return []; };
  return html`<${Runner} title=${`Fix-up · ${title}`} rows=${rows} onAnswer=${onAnswer} onDone=${finish} leave="#/" testid="fixup-runner" />`;
}
