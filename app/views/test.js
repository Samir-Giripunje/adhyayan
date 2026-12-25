// The addresses of a paper: before it, while it runs, what came of it, and the questions to try again. What is asked and
// what is written down stands here and in app/views/paper.js; the pages are the desk's (app/views/desk/paper.js, paper-end.js).
import { html, useState, useEffect } from '../lib.js';
import { useStore, emit, emitMany, todayIndex, now, getState, activeCourse } from '../store.js';
import { assemblePaper, partItems, topicMinutes } from '../core/blueprint.js';
import { obligations, sizePart, partMinutes, papersFor, retestOf, secondTryOf, handedIn } from '../core/obligations.js';
import { unitTestState, testLine, needWords } from '../core/unittest.js';
import { analyse } from '../core/analysis.js';
import { isUnitPaper2 } from '../core/evidence.js';
import { analysisMinutes } from '../core/contracts.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, fetchSealed, itemLookup } from '../plan.js';
import { earlierWords, PAPER_TITLE } from '../core/next.js';
import { setCtx, setCheckMode } from './tutor.js';
import { Runner } from './runner.js';
import { usePart, closeStale } from './paper.js';
import { courseOfTopic, go, onwardFrom } from '../learner.js';
import { Nowhere } from './chrome/nowhere.js';
import { DeskPaper } from './desk/paper.js';
import { DeskIntro, DeskPartDone, DeskResult, DeskRecap } from './desk/paper-end.js';
import { Note, Waiting } from './desk/note.js';
import { nextWay, wayTo } from './desk/ways.js';

// (a paper may be opened before any course was chosen: then it is in the course the app would offer)
const courseOfPaper = (content, p) => courseOfTopic(content, p.manifest.topics[0]?.id) || getState().settings.course || activeCourse();

// The end of a unit, a retest after it, and the second try at a lesson's writing: no clock and no hand-in by itself,
// stopping between lessons is normal, and the page says so. Every other paper has a clock.
export const GENTLE = new Set(['unit', 'retest', 'lab-check']);
export const isGentle = (p) => GENTLE.has(p?.kind);

export function StartPaper({ obId }) {
  const { derived, content, state } = useStore();
  // the address says which course: its unit or lesson. A link can be opened before any course has been chosen.
  const about = obId.slice(obId.indexOf(':') + 1);
  const courseId = Object.keys(derived.models).find((c) => derived.models[c].units[about] || derived.models[c].info[about]) || state.settings.course || Object.keys(derived.models)[0];
  const [err, setErr] = useState(null);
  const [left, setLeft] = useState([]); // asked for before it is open: the lessons still to do
  const [ready, setReady] = useState(null); // the paper, assembled and not yet started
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
        const over = papersFor(E, obId).filter(handedIn).at(-1); // taken already: what came of it is what he can see
        if (over && (!t || t.status === 'taken')) { location.replace(`#/analysis/${over.attempt}`); return; }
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
      setReady(made);
    })().catch((e) => setErr(String(e.message || e)));
  }, [obId]);
  const place = { name: obId.startsWith('unit:') ? 'Unit test' : 'Test' };
  if (err) {
    return html`<${Note} courseId=${courseId} topicId=${left[0]?.id} place=${place} title="Not ready yet" says=${[err, left.length > 0 && html`<ul data-testid="still-to-do">${left.map((x) => html`<li key=${x.id}><b>${x.title}</b>: ${x.say}</li>`)}</ul>`]}
      onward=${left.length ? wayTo(courseId, 'Go to the lesson', `#/c/${courseId}/t/${left[0].id}`, 'result-next') : null} />`;
  }
  if (!ready) return html`<${Waiting} courseId=${courseId} place=${place} words="Getting your test ready" />`;
  return html`<${DeskIntro} ...${introOf({ ...ready, courseId, content })} courseId=${courseId} model=${ready.model} onStart=${() => begin(ready)} />`;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What is coming, how long it honestly takes, and that nothing about it is a race.
function introOf({ ob, res, lookup, model, courseId, content, first }) {
  const all = res.manifest.topics;
  const each = topicMinutes(res.manifest, lookup);
  // with a clock: only what today's part asks, and the time that part is given
  const timed = !GENTLE.has(ob.kind);
  const today = timed ? all.filter((t) => first.includes(t.id)) : all;
  const topics = today.length ? today : all;
  const minutes = timed ? partMinutes(topics.map((t) => ({ id: t.id, qualification: t.qualification, minutes: each[t.id] })), model.info) : Math.max(1, Math.round(Object.values(each).reduce((a, b) => a + b, 0)));
  const what = (t) => {
    const code = t.items.filter((id) => lookup[id]?.class === 'code').length;
    const q = t.items.length - code;
    return [q ? count(q, 'question') : null, code ? `${code === 1 ? 'something' : `${code} things`} to write` : null].filter(Boolean).join(' and ');
  };
  const second = ob.kind === 'lab-check';
  const unit = ob.unit ?? (timed ? null : model.info[topics[0].id]?.unit);
  const title = timed ? PAPER_TITLE[ob.kind] || 'Test' : ob.kind === 'unit' ? model.units[unit]?.title : model.info[topics[0].id]?.title;
  const id = topics[0].id;
  const practise = second && (content.courses.atlas.items[id] || []).some((x) => x.use === 'set' && x.class === 'code') ? `#/practice/one/${courseId}/${id}` : `#/practice/topic/${courseId}/${id}`;
  const writing = topics.some((t) => t.items.some((i) => lookup[i]?.class === 'code'));
  const lead = timed ? `Questions from lessons you did a while ago, without looking anything up, to see what has stayed.${topics.length < all.length ? ' This is the first part; the rest comes on another day.' : ''}`
    : ob.kind === 'unit' ? (writing ? 'Lesson by lesson, in the order you learned them: a few questions, and where the lesson teaches you to write something, you write it.' : 'Lesson by lesson, in the order you learned them: a few questions on each.')
    : ob.chance ? `The test before this one did not ask enough about ${model.info[id].title} to say what you can do. This is one short go, once.`
      : second ? 'You can read this. Writing it is the next step, with a new task.' : 'A few new questions on the part to go back to.';
  return { ob, topics, minutes, what, second, title, lead, practise, unit, timed };
}
export function TestPage({ attempt }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const p = E.papers[attempt];
  const courseId = p ? courseOfPaper(content, p) : null;
  const model = courseId && derived.models[courseId];
  const [sealed, setSealed] = useState(null);
  const [stuck, setStuck] = useState(false); // a part of an earlier day, and Python could not start to judge it
  useEffect(() => { if (p) fetchSealed(p.manifest.topics.map((t) => t.id)).then(setSealed); }, [attempt]);
  useEffect(() => { setCheckMode(true); return () => setCheckMode(false); }, []);
  const lookup = sealed && itemLookup(content, sealed);
  const day = todayIndex();
  const open = p ? p.parts.findIndex((x) => x.startedDay != null && x.submittedDay == null) : -1;
  const remaining = p ? p.manifest.topics.filter((t) => !p.parts.some((x) => x.topics.includes(t.id))) : [];
  useEffect(() => {
    if (!p || !lookup) return;
    if (open >= 0 && p.parts[open].startedDay < day && !isGentle(p)) closeStale(p, open, lookup).then((ok) => !ok && setStuck(true));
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
  if (!p || !model) return html`<${Nowhere}>This test is not here any more.</${Nowhere}>`;
  const place = { name: PAPER_TITLE[p.kind] || 'Test' };
  if (!sealed) return html`<${Waiting} courseId=${courseId} place=${place} words="Opening your test" />`;
  if (p.status === 'done' || (open < 0 && !remaining.length)) { location.replace(`#/analysis/${attempt}`); return null; }
  if (stuck) return html`<${Note} courseId=${courseId} place=${place} title="Your answers are kept" says=${['The time for this test ran out on another day. It needs Python to look at your programs, and Python could not start just now. Open the test again in a moment.']} />`;
  if (open < 0 || (!isGentle(p) && p.parts[open].startedDay < day)) return html`<${Waiting} courseId=${courseId} place=${place} words=${open < 0 ? 'Getting the next part ready' : 'Handing in what you answered last time'} />`;
  return html`<${Part} key=${`${attempt}:${open}`} p=${p} partNo=${open} lookup=${lookup} model=${model} courseId=${courseId} />`;
}
const Part = ({ courseId, model, ...props }) => html`<${DeskPaper} part=${usePart({ ...props, timed: !isGentle(props.p) })} courseId=${courseId} model=${model} />`;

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
  const { content } = useStore();
  if (!r.p) return html`<${Nowhere}>This test is not here any more.</${Nowhere}>`;
  if (!r.ready) return html`<${Waiting} courseId=${courseOfPaper(content, r.p)} place=${{ name: PAPER_TITLE[r.p.kind] || 'Test' }} words="Looking at your answers" />`;
  const { p, a, model, courseId } = r;
  if (p.status !== 'done') return html`<${DeskPartDone} p=${p} model=${model} lookup=${r.lookup} partNo=${p.parts.reduce((n, x, i) => (x.submittedDay != null ? i : n), 0)} courseId=${courseId} way=${nextWay(courseId)} timed=${!isGentle(p)} />`;
  if (retry) return html`<${ReviewPass} key=${attempt} r=${r} only=${only} />`;
  // only a fix-up with work in it is put in the plan
  const fix = a.actions.some((x) => x.minutes > 0);
  const pendingQ = r.pending.filter((l) => !l.code);
  // A fix-up still to be accepted comes first, and a plan kept now would be kept without it.
  const { n, ahead } = p.analysisDone || !fix ? onwardFrom(courseId, p.manifest.topics.map((t) => t.id), { peek: true, analysed: attempt }) : { n: null, ahead: null };
  const seen = () => finishAnalysis(p, a);
  const way = wayTo(courseId, ahead ? ahead.label : n?.item && n.copy?.title ? `Next: ${n.copy.title}` : 'Go on', ahead ? ahead.href : `#/next/${courseId}`, 'result-next', seen);
  const others = [...(pendingQ.length ? [{ words: 'Try the missed questions again', href: `#/analysis/${attempt}/retry`, testid: 'retry-missed' }] : []), ...(ahead ? [wayTo(courseId, earlierWords(n), `#/next/${courseId}`, 'result-plan', seen)] : [])];
  return html`<${DeskResult} p=${p} model=${model} courseId=${courseId} E=${r.E} lookup=${r.lookup} way=${way} others=${others} seen=${seen} fix=${fix}
    score=${isUnitPaper2(p) || p.kind === 'lab-check' ? null : a} />`;
}

// `only`: the missed questions of one lesson, as its row on the result offers them.
function ReviewPass({ r, only }) {
  const { content } = useStore();
  const [rows] = useState(() => r.pending.filter((l) => !(isUnitPaper2(r.p) && l.code) && (!only || r.lookup[l.item]?.topic === only)).map((l) => ({ key: `pass:${l.item}`, item: r.lookup[l.item], seed: `${r.p.attempt}:review` })).filter((x) => x.item));
  const onAnswer = (row, res) => { emit('review.pass', { attempt: r.p.attempt, item: row.item.id, correct: !!res.correct }); return []; };
  if (!rows.length) { location.replace(`#/analysis/${r.p.attempt}`); return null; }
  return html`<${Runner} courseId=${r.courseId} title="The missed questions, again" rows=${rows} onAnswer=${onAnswer} onDone=${() => location.replace(`#/analysis/${r.p.attempt}`)} last="Back to your result" testid="review-pass" />`;
}

export function RevisionPage({ obId }) {
  const { derived, content, state } = useStore();
  const courseId = state.settings.course;
  // a link opened before any course was chosen: there is nothing to revise yet, and Home is where one is chosen
  if (!derived.models[courseId]) { location.replace('#/'); return null; }
  const { plan } = todayPlan(derived, content, courseId);
  const it = plan.items.find((x) => x.kind === 'paper' && x.ref === obId);
  const topics = (it?.part || it?.ob?.entries || []).map((e) => e.id);
  const done = () => { emit('revision.done', { ref: obId, minutes: 6 }); go(courseId, `#/next/${courseId}`); };
  return html`<${DeskRecap} courseId=${courseId} topics=${topics} onStart=${done} />`;
}
