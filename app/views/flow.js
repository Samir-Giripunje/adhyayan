// The flow lesson page (a topic with `flow`, app/core/lesson.js): one small idea at a time. The opening question and a
// guess, the answer, then the steps one by one (a little text and one picture, example or thing to do each), then
// the points to remember. Nothing in it is scored: practice follows the lesson. Every guess and turn can be skipped,
// and "Show the whole lesson" opens everything at once.
//
// The learner's place (how far they have revealed, each turn, the guess, each worked example's revealed steps, each
// code cell's code and state, each stepped picture's step and pause answers, whole-lesson on or off) is kept per
// course and topic in the store's drafts, never in sample mode. A saved draft is
// reconciled with the lesson as it is now (restore): per-step state is keyed by the step's id (by position when it has
// none), a turn or guess comes back only when its content signature is unchanged and its value fits, and the place is
// clamped to the parts there are. A lesson already finished opens fully revealed, keeping the learner's turns.
// Blocks keep the old page's wrappers (.block-wrap[data-content] with the block id and index) and tutor explanations
// sit after the block they belong to: Ask Diya, notes and the selection toolbar read them.
import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { getDraft, setDraft } from '../store.js';
import { quietMotion } from '../motion.js';
import { Block, BridgeBlock, Worked } from './lesson.js';
import { useBeatCtx, Deeper } from './topic.js';
import { AskedBefore } from './section.js';
import { StepBar, useScreenBack } from './stepbar.js';
import { Button, Card, Tag, Segments } from './kit.js';
import { Turn, GuessCard, RecapCard, attempted, turnSig, cleanTurn, cleanGuess, hashOf } from './turns.js';
import { cleanPics } from './diagram.js';
import { Held } from './screens.js';
import { isCell, isTask, cleanCell, cellTried, folds } from '../core/cell.js';
import { keepsState, picShape } from '../core/diagram.js';

// A try step's turn card already says "Your turn", so the step has no kicker of its own.
const KICKER = { example: 'Example', worked: 'Worked example' };
const draftKey = (courseId, topicId) => `flow:${courseId}:${topicId}`;
const BLANK = { at: 0, guess: null, turns: {}, worked: {}, cells: {}, pics: {}, opened: {}, recap: false, all: false };
const stepKey = (s) => s.id || `n${s.n}`;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const workedOf = (s) => (s.block?.block.type === 'worked_example' ? s.block.block : null);
const cellOf = (s) => (isCell(s.block?.block) ? s.block.block : null);
const picOf = (s) => (keepsState(s.block?.block) ? s.block.block : null);
const foldOf = (s) => (folds(s.block?.block) ? s.block.block : null);
// A saved cell or picture comes back only onto the same content: a cell's starter and check, a picture's steps.
export const cellSig = (b) => hashOf({ code: b.code, check: b.check ?? null, readonly: !!b.readonly });
export const picSig = (b) => hashOf(picShape(b));
// A collapsed code block the learner opened stays open while its code is the same.
export const foldSig = (b) => hashOf({ code: b.code, lang: b.lang });

// A saved draft, made to fit the lesson as it is now.
export function restore(raw, L, finished) {
  const d = isObj(raw) ? raw : {};
  const RECAP = L.steps.length + 1;
  const turns = {}, worked = {}, cells = {}, pics = {}, opened = {};
  for (const s of L.steps) {
    const k = stepKey(s);
    const t = s.turn?.block;
    const saved = isObj(d.turns) ? d.turns[k] : null;
    if (t && isObj(saved) && saved.sig === turnSig(t)) { const c = cleanTurn(t, saved); if (c) turns[k] = { ...c, sig: saved.sig }; }
    const w = workedOf(s);
    const at = isObj(d.worked) ? d.worked[k] : undefined;
    if (w && Number.isInteger(at)) worked[k] = clamp(at, 0, w.steps.length);
    const c = cellOf(s);
    const cs = isObj(d.cells) ? d.cells[k] : null;
    if (c && isObj(cs) && cs.sig === cellSig(c)) { const x = cleanCell(c, cs); if (x) cells[k] = { ...x, sig: cs.sig }; }
    const p = picOf(s);
    const ps = isObj(d.pics) ? d.pics[k] : null;
    if (p && isObj(ps) && ps.sig === picSig(p)) { const x = cleanPics(p, ps); if (x) pics[k] = { ...x, sig: ps.sig }; }
    const f = foldOf(s);
    if (f && isObj(d.opened) && d.opened[k] === foldSig(f)) opened[k] = d.opened[k];
  }
  const g = L.hook.guess?.block;
  let guess = null;
  if (g && isObj(d.guess) && d.guess.sig === turnSig(g)) { const c = cleanGuess(g, d.guess); if (c) guess = { ...c, sig: d.guess.sig }; }
  // the place: by the step's key when it is still there, else the saved number, clamped
  let at = d.place === 'recap' ? RECAP : d.place === 'open' ? 0 : L.steps.find((s) => stepKey(s) === d.place)?.n;
  if (at == null) at = clamp(Number.isInteger(d.at) ? d.at : 0, 0, RECAP);
  let recap = d.recap === true && at === RECAP;
  if (finished) { at = RECAP; recap = true; }
  return { at, guess, turns, worked, cells, pics, opened, recap, all: d.all === true };
}

// A block in the page: the wrapper the tutor, notes and the selection toolbar know, then its tutor explanations.
export function Item({ id, beat, topic, bridges, children, class: klass }) {
  const index = beat?.blocks.findIndex((x) => x.id === id) ?? -1;
  const mine = bridges.filter((b) => b.anchor.block === id && b.status !== 'reverted');
  return html`<div class=${cx('block-wrap', klass)} id=${id} data-block-id=${id} data-block-index=${index} data-content>${children}</div>${mine.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${beat?.part} />`)}`;
}

function Continue({ next, skip, onClick }) {
  return html`<div class="fl-next">
    <${Button} variant=${skip ? 'secondary' : 'primary'} size="lg" iconRight=${skip ? undefined : 'arrow'} data-testid="flow-continue" data-skip=${skip ? '' : undefined} onClick=${onClick}>${skip ? 'Skip this one' : 'Continue'}</${Button}>
    ${!skip && html`<p class="fl-next-title"><span class="fl-next-k">Next</span> ${next}</p>`}
  </div>`;
}

export function FlowLesson({ courseId, topicId, topic, L, sample, bridges, orphans, head, meta, notes, n, finish, finished }) {
  const key = draftKey(courseId, topicId);
  const steps = L.steps;
  const RECAP = steps.length + 1;
  const total = steps.length + 2;
  const [st, setSt] = useState(() => restore(sample ? null : getDraft(key), L, finished));
  const placeOf = (at) => (at === 0 ? 'open' : at >= RECAP ? 'recap' : stepKey(steps[at - 1]));
  const save = (next) => { stRef.current = next; setSt(next); if (!sample) setDraft(key, { ...next, place: placeOf(next.at) }); };
  // a code cell saves after a pause in typing: it merges into the newest state, never an older render's
  const stRef = useRef(st);
  stRef.current = st;
  const mainRef = useBeatCtx(L.beat);
  const root = useRef();
  const back = useScreenBack(root, st.at);
  const fresh = useRef(-1);
  const focusTo = useRef(null);
  const ctx = { beat: L.beat, topic, bridges };

  const guessDone = !!st.guess && st.guess.s !== 'idle';
  const answerOut = guessDone || st.at > 0 || st.all;
  const shown = (k) => st.all || st.at >= k;
  const recapOpen = st.recap || st.all;
  const recapReached = st.all || st.at >= RECAP;
  const turnRec = (s) => st.turns[stepKey(s)];
  const setTurn = (s, rec) => save({ ...st, turns: { ...st.turns, [stepKey(s)]: { ...rec, sig: turnSig(s.turn.block) } } });
  const cellRec = (s) => st.cells[stepKey(s)];
  const setCell = (s, rec) => { const cur = stRef.current; save({ ...cur, cells: { ...cur.cells, [stepKey(s)]: { ...rec, sig: cellSig(cellOf(s)) } } }); };
  const setPic = (s, rec) => { const cur = stRef.current; save({ ...cur, pics: { ...cur.pics, [stepKey(s)]: { ...rec, sig: picSig(picOf(s)) } } }); };
  const setOpened = (s, v) => { const cur = stRef.current; const opened = { ...(cur.opened || {}) }; if (v) opened[stepKey(s)] = foldSig(foldOf(s)); else delete opened[stepKey(s)]; save({ ...cur, opened }); };
  // the thing to do in a step: its turn, or a code cell with a check
  const todo = (s) => (s.turn && !attempted(turnRec(s))) || (isTask(cellOf(s)) && !cellTried(cellRec(s)));

  const reveal = () => {
    const k = Math.min(RECAP, st.at + 1);
    fresh.current = k;
    focusTo.current = { part: k };
    save({ ...st, at: k });
  };
  // after a reveal: the new part slides in under the top bar and its heading takes focus
  useEffect(() => {
    const f = focusTo.current;
    if (!f) return;
    focusTo.current = null;
    const part = root.current?.querySelector(`[data-part="${f.part}"]`);
    if (!part) return;
    part.querySelector('[data-part-heading]')?.focus({ preventScroll: true });
    part.scrollIntoView({ behavior: quietMotion() ? 'auto' : 'smooth', block: 'start' });
  });
  // coming back to a lesson part-way: open where the learner was
  useEffect(() => {
    if (st.all || st.at === 0) return undefined;
    const id = requestAnimationFrame(() => root.current?.querySelector(`[data-part="${st.at}"]`)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(id);
  }, []);

  // the opening: the question, the guess, the answer
  const opening = html`<section class=${cx('fl-part fl-opening', fresh.current === 0 && 'fl-enter')} data-part="0" aria-label="The question">
    <${Item} id=${L.hook.id} ...${ctx} class="fl-hook"><${Md} src=${L.hook.md} /></${Item}>
    ${L.hook.guess && html`<${Item} id=${L.hook.guess.id} ...${ctx}>
      <${GuessCard} block=${L.hook.guess.block} rec=${st.guess} answered=${answerOut && !guessDone} lead=${!st.all && st.at === 0 && !guessDone}
        onChange=${(g) => { if (g.s !== 'idle' && !guessDone) fresh.current = 'answer'; save({ ...st, guess: { ...g, sig: turnSig(L.hook.guess.block) } }); }} /></${Item}>`}
    ${answerOut && html`<${Held} on=${!!L.hook.guess && !guessDone && st.at === 0}><section class=${cx('ls answer fl-answer', fresh.current === 'answer' && 'fl-enter')} data-testid="flow-answer" aria-label="The answer">
      <${Item} id=${L.answer.id} ...${ctx}><${Md} src=${L.answer.md} /></${Item}></section></${Held}>`}
  </section>`;

  const turnOf = (s, k) => s.turn && html`<${Item} id=${s.turn.id} ...${ctx}>
    <${Turn} block=${s.turn.block} rec=${turnRec(s)} lead=${!st.all && st.at === k && !attempted(turnRec(s))} onChange=${(r) => setTurn(s, r)} /></${Item}>`;

  const step = (s) => {
    const k = s.n;
    const worked = s.block?.block.type === 'worked_example';
    const body = html`
      ${KICKER[s.kind] && html`<p class="ls-h fl-step-kicker">${KICKER[s.kind]}</p>`}
      <h2 class="fl-step-title" tabindex="-1" data-part-heading>${s.title}</h2>
      ${s.text && html`<${Item} id=${s.text.id} ...${ctx} class="fl-text"><${Md} src=${s.text.md} /></${Item}>`}
      ${s.block && (worked
        ? html`<${Item} id=${s.block.id} ...${ctx}><${Worked} block=${s.block.block} open=${st.all} turn=${s.turn && turnOf(s, k)}
            at=${st.worked[stepKey(s)] ?? (attempted(turnRec(s)) ? s.block.block.steps.length : 0)} onAt=${(n) => save({ ...st, worked: { ...st.worked, [stepKey(s)]: n } })} /></${Item}>`
        : html`<${Item} id=${s.block.id} ...${ctx} class="fl-block"><${Block} block=${s.block.block} topic=${topic} layer=${L.beat?.part} visual
            ...${cellOf(s) ? { state: cellRec(s), onState: (r) => setCell(s, r), all: st.all, lead: !st.all && st.at === k && !cellTried(cellRec(s)) } : picOf(s) ? { state: st.pics[stepKey(s)], onState: (r) => setPic(s, r), all: st.all } : foldOf(s) ? { state: !!st.opened?.[stepKey(s)], onState: (v) => setOpened(s, v), all: st.all } : {}} /></${Item}>`)}
      ${!worked && turnOf(s, k)}`;
    const common = { 'data-part': String(k), 'data-testid': 'flow-step', 'data-step': String(k), 'data-kind': s.kind, 'data-diagram-scope': '', 'aria-label': s.title };
    return s.kind === 'example'
      ? html`<${Card} as="section" key=${k} class=${cx('ls example fl-part fl-step fl-card', fresh.current === k && 'fl-enter')} ...${common}>${body}</${Card}>`
      : html`<section key=${k} class=${cx('fl-part fl-step', `fl-k-${s.kind}`, fresh.current === k && 'fl-enter')} ...${common}>${body}</section>`;
  };

  const cur = st.at >= 1 && st.at <= steps.length ? steps[st.at - 1] : null;
  const skip = !!cur && todo(cur);
  const nextTitle = st.at < steps.length ? steps[st.at].title : 'Points to remember';
  const showNext = !st.all && st.at < RECAP && (st.at > 0 || guessDone);
  const doneSegs = st.all || st.recap ? total : st.at;
  const part = Math.min(st.at + 1, total);
  const label = st.all ? 'Lesson progress: the whole lesson is open' : `Lesson progress: part ${part} of ${total}`;

  return html`<div class=${`page v2-page lesson-v2 fl-page${sample ? ' sample' : ''}`} ref=${root} data-testid=${sample ? 'sample-lesson-page' : 'lesson'} data-topic=${topicId} data-flow="">
    ${head}
    <header class="v2-head lesson-head fl-head">
      <div class="fl-head-row">
        <p class="kicker"><${Tag}>Lesson</${Tag}> ${meta}</p>
        <${Button} variant="quiet" class="fl-all" data-testid="flow-show-all" aria-pressed=${String(!!st.all)}
          onClick=${() => { focusTo.current = null; save({ ...st, all: !st.all }); }}>${st.all ? 'One step at a time' : 'Show the whole lesson'}</${Button}>
      </div>
      <h1 class="display" data-vt=${`lesson:${topicId}`}>${topic.title}</h1>
    </header>
    <div class="fl-rail" data-testid="flow-rail">
      <${Segments} total=${total} done=${doneSegs} now=${st.all || st.recap ? -1 : st.at} value=${doneSegs} label=${label} class="fl-segs" />
      <span class="fl-rail-n tnum" aria-hidden="true">${st.all ? 'All open' : `Part ${part} of ${total}`}</span>
    </div>
    ${notes}
    <main class="lesson-col fl-col" data-askable=${sample ? undefined : ''}>
      <div ref=${mainRef} data-beat=${L.beat?.id} data-beat-title=${L.beat?.title}>
        ${opening}
        ${steps.filter((s) => shown(s.n)).map(step)}
        ${showNext && st.at < RECAP && html`<${Continue} next=${nextTitle} skip=${skip} onClick=${reveal} />`}
        ${shown(RECAP) && html`<section class=${cx('fl-part', fresh.current === RECAP && 'fl-enter')} data-part=${String(RECAP)}>
          <${Item} id=${L.recap.id} ...${ctx}><${RecapCard} block=${L.recap.block} answer=${L.answer.md} seen=${[L.answer.md]} shown=${recapOpen}
            headingProps=${{ tabindex: '-1', 'data-part-heading': '' }}
            onShow=${() => { fresh.current = 'points'; save({ ...st, recap: true }); }} /></${Item}></section>`}
      </div>
      ${recapOpen && html`
        ${L.deeper.length > 0 && html`<details class="go-deeper" data-testid="go-deeper"><summary>Go deeper</summary><div class="deeper-list">${L.deeper.map((d) => html`<${Deeper} key=${d.id} d=${d} topic=${topic} bridges=${bridges} lessonBeat=${L.beat} />`)}</div></details>`}
        ${!sample && html`<${AskedBefore} courseId=${courseId} topicId=${topicId} />`}`}
      ${orphans.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}
    </main>
    ${sample ? html`<footer class="lesson-end">
      <${Button} variant=${recapReached ? 'primary' : 'secondary'} size="lg" data-testid="sample-see-course" href=${`#/preview/${courseId}`}>See the course <${Icon} name="arrow" size=${15} /></${Button}>
      <${Button} variant="ghost" href="#/">Back home</${Button}>
    </footer>` : html`${recapOpen && html`<p class="lesson-saved small muted"><${Icon} name="check" size=${14} /> Your place in this lesson is saved as you read.</p>`}
    <${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topicId }} lesson=${{ back }}
      next=${{ label: n ? `Practice this lesson · ${n} problem${n === 1 ? '' : 's'}` : 'Done · what’s next', onClick: () => finish(recapReached), testid: 'lesson-practice', primary: recapReached }} />`}
  </div>`;
}
