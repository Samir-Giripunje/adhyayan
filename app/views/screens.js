// The screen lesson page (a topic with `format` and `screens`, app/core/screens.js): one idea per screen, revealed one
// at a time. Before screen 1, a few quick recall questions on earlier topics (no marks; they can be skipped). A screen
// is a title, a little text, its blocks (code, a code cell, a picture, a comparison, system tabs, the learner's own
// earlier answers…), and a thing to do: a guess (never marked) or a marked question, and after it the reveal
// (after_md). A screen may offer "Know this already?": a quick check that, passed, jumps ahead; the screens jumped over
// stay on the page, folded, one tap from open. A long lesson comes in sittings: at the end of one the learner can stop,
// and the next opens with "Last time" (its recap and the answers the learner carried forward). A sitting may end with
// its own points to remember (sitting.recap); the lesson's recap closes the last. Earlier sittings fold. A screen may
// ask twice: its second turn (then) opens once the first is answered, after the first reveal, with a reveal of its own.
//
// Everything the learner does (the place, each turn and recall answer, skip checks and jumps, code cells, stepped
// pictures, whole-lesson on or off) is kept per course and topic in the store's drafts (never in sample mode), and
// reconciled with the lesson as it is now (restoreScreens), like the flow lesson: state is keyed by the screen's id,
// a turn comes back only onto the same question. Blocks keep the wrappers the tutor, notes and the selection toolbar
// read (Item). Laptop layout: the reading column is about 700px; pictures, side-by-side cases and a code cell beside
// its output use more width (app/css/screen-lesson.css).
import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { getDraft, setDraft } from '../store.js';
import { quietMotion } from '../motion.js';
import { Block, BridgeBlock } from './lesson.js';
import { useBeatCtx, Deeper } from './topic.js';
import { AskedBefore } from './section.js';
import { StepBar, useScreenBack } from './stepbar.js';
import { Button, Tag, Segments } from './kit.js';
import { Turn, GuessCard, RecapCard, attempted, turnSig, cleanTurn, cleanGuess } from './turns.js';
import { Item, cellSig, picSig, foldSig } from './flow.js';
import { cleanPics } from './diagram.js';
import { inCheck } from './tutor.js';
import { go } from '../learner.js';
import { isCell, isTask, cleanCell, cellTried, folds } from '../core/cell.js';
import { blockKind, joinsAbove } from '../core/codekind.js';
import { steppedFrom } from '../core/diagram.js';
import { carriedTurns, carriedText, compactCarried } from '../core/screens.js';

const draftKey = (courseId, topicId) => `screens:${courseId}:${topicId}`;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const stepKey = (s) => s.key;
const cellsOf = (s) => s.blocks.map((x) => x.block).filter((b) => isCell(b));
const picsOf = (s) => s.blocks.map((x) => x.block).filter((b) => b.type === 'diagram' && steppedFrom(b));
// In the whole lesson, what follows a question not yet tried is its reply: it opens on a click.
export function Held({ on, children }) {
  return on ? html`<details class="held" data-testid="held"><summary>Show what comes after your answer</summary>${children}</details>` : children;
}
const cleanAny = (block, rec, guess) => (guess ? cleanGuess(block, rec) : cleanTurn(block, rec));
// a screen's second turn (then) is kept beside its first, under the screen's key with ":then"
export const thenKey = (s) => `${stepKey(s)}:then`;
const sitKey = (L, sit) => L.steps[sit.from] ? stepKey(L.steps[sit.from]) : `sit${sit.n}`;

// A saved draft, made to fit the lesson as it is now. at: screens revealed (1…N), N + 1 once the recap is out.
// carried: after a course update, the cells whose starter did not change, with the signatures they had before
// (reanchor.json, bridge/install.mjs). What was typed in one comes back; its verdict is for the new check to give.
export function restoreScreens(raw, L, finished, carried = null) {
  const d = isObj(raw) ? raw : {};
  const N = L.steps.length;
  const turns = {}, skips = {}, cells = {}, pics = {}, recall = {}, jumped = {}, sitRecaps = {}, opened = {};
  const keep = (into, k, block, saved, guess) => { if (block && isObj(saved) && saved.sig === turnSig(block)) { const c = cleanAny(block, saved, guess); if (c) into[k] = { ...c, sig: saved.sig }; } };
  for (const s of L.steps) {
    const k = stepKey(s);
    keep(turns, k, s.turn?.block, isObj(d.turns) ? d.turns[k] : null, s.guess);
    keep(turns, thenKey(s), s.then?.block, isObj(d.turns) ? d.turns[thenKey(s)] : null, s.then?.guess);
    keep(skips, k, s.skip?.block, isObj(d.skips) ? d.skips[k] : null, false);
    for (const c of cellsOf(s)) {
      const cs = isObj(d.cells) ? d.cells[c.id] : null;
      if (!isObj(cs)) continue;
      const same = cs.sig === cellSig(c);
      if (!same && !carried?.[c.id]?.includes(cs.sig)) continue;
      const x = cleanCell(c, same || cs.s === 'idle' ? cs : { ...cs, s: 'ran' });
      if (x) cells[c.id] = { ...x, sig: cellSig(c) };
    }
    for (const p of picsOf(s)) { const ps = isObj(d.pics) ? d.pics[p.id] : null; if (isObj(ps) && ps.sig === picSig(p)) { const x = cleanPics(p, ps); if (x) pics[p.id] = { ...x, sig: ps.sig }; } }
    if (isObj(d.jumped) && d.jumped[k] === true) jumped[k] = true;
    for (const x of s.blocks) if (folds(x.block) && isObj(d.opened) && d.opened[x.id] === foldSig(x.block)) opened[x.id] = d.opened[x.id];
  }
  for (const r of L.recall) keep(recall, r.block.id, r.block, isObj(d.recall) ? d.recall[r.block.id] : null, true);
  for (const sit of L.sittings) if (sit.recap && isObj(d.sitRecaps) && d.sitRecaps[sitKey(L, sit)] === true) sitRecaps[sitKey(L, sit)] = true;
  let at = d.place === 'recap' ? N + 1 : L.steps.find((s) => stepKey(s) === d.place)?.n;
  if (at == null) at = clamp(Number.isInteger(d.at) ? d.at : 1, 1, N + 1);
  let recap = d.recap === true && at === N + 1;
  let recallDone = !L.recall.length || d.recallDone === true || at > 1;
  if (finished) { at = N + 1; recap = true; recallDone = true; }
  return { at, recallDone, recall, turns, skips, jumped, cells, pics, opened, recap, sitRecaps, all: d.all === true };
}

// The answers a carried block shows again, kept short: one line for each answer, and an answer that is longer opens to its
// full text. The latest two start open; earlier ones start folded to their line (app batch 5, item 1).
function Carried({ block, topic, L, st, testid = 'carried' }) {
  const all = carriedTurns(topic);
  const rows = compactCarried((block.turns || []).map((id) => {
    const c = all.find((x) => x.turn.id === id);
    if (!c) return null;
    const s = L.steps[c.screen];
    return { id, label: c.label, text: carriedText(c.turn, st.turns[c.then ? thenKey(s) : stepKey(s)]), where: s.title };
  }).filter(Boolean));
  return html`<section class="sc-carried" data-testid=${testid} aria-label=${block.title || 'Your earlier answers'}>
    <p class="fl-kicker"><${Icon} name="note" size=${13} /> ${block.title || 'Your earlier answers'}</p>
    <ul class="sc-carried-list">${rows.map((r) => !r.text
      ? html`<li class="sc-carried-row" key=${r.id} data-turn=${r.id}><span class="sc-carried-label">${r.label}</span><span class="sc-carried-line muted">Not answered yet (“${r.where}”).</span></li>`
      : !r.long
        ? html`<li class="sc-carried-row" key=${r.id} data-turn=${r.id}><span class="sc-carried-label">${r.label}</span><span class="sc-carried-line">${r.line}</span></li>`
        : html`<li class="sc-carried-row is-long" key=${r.id} data-turn=${r.id}><details open=${r.open} data-testid="carried-fold">
            <summary><span class="sc-carried-label">${r.label}</span><span class="sc-carried-line">${r.line}</span></summary>
            <span class="sc-carried-text">${r.text}</span></details></li>`)}</ul>
  </section>`;
}

export function ScreenLesson({ courseId, courseTitle, topicId, topic, L, sample, bridges, orphans, head, meta, notes, n, finish, finished, carriedSigs }) {
  const key = draftKey(courseId, topicId);
  const steps = L.steps;
  const N = steps.length;
  const RECAP = N + 1;
  const sittings = L.sittings;
  const [st, setSt] = useState(() => restoreScreens(sample ? null : getDraft(key), L, finished, carriedSigs));
  const stRef = useRef(st);
  stRef.current = st;
  const placeOf = (at) => (at >= RECAP ? 'recap' : stepKey(steps[at - 1]));
  const save = (next) => { stRef.current = next; setSt(next); if (!sample) setDraft(key, { ...next, place: placeOf(next.at) }); };
  const merge = (patch) => save({ ...stRef.current, ...patch(stRef.current) });
  const mainRef = useBeatCtx(L.beat);
  const root = useRef();
  const fresh = useRef(null);
  const focusTo = useRef(null);
  const ctx = { beat: L.beat, topic, bridges };
  const tutor = sample || inCheck() ? null : { packet: { course: { id: courseId, title: courseTitle || courseId }, topic: { title: topic.title } } };

  const started = st.recallDone || st.all;
  const back = useScreenBack(root, started ? st.at : 'recall');
  const shown = (k) => st.all || (started && st.at >= k);
  const sitOf = (i) => sittings.find((x) => i >= x.from && i <= x.to) || sittings[0];
  const curSit = st.at >= RECAP ? sittings.at(-1) : sitOf(st.at - 1);
  const recapReached = st.all || (started && st.at >= RECAP);
  const recapOpen = st.recap || st.all || !L.recap;
  const turnRec = (s) => st.turns[stepKey(s)];
  const setTurn = (s, rec) => merge((cur) => ({ turns: { ...cur.turns, [stepKey(s)]: { ...rec, sig: turnSig(s.turn.block) } } }));
  const setCell = (c, rec) => merge((cur) => ({ cells: { ...cur.cells, [c.id]: { ...rec, sig: cellSig(c) } } }));
  const setPic = (p, rec) => merge((cur) => ({ pics: { ...cur.pics, [p.id]: { ...rec, sig: picSig(p) } } }));
  // a collapsed code block the learner opened (or folded again), by its place in the screen
  const setOpened = (x, v) => merge((cur) => { const opened = { ...(cur.opened || {}) }; if (v) opened[x.id] = foldSig(x.block); else delete opened[x.id]; return { opened }; });
  const done = (block, guess, r) => (!block || !r ? false : guess ? r.s !== 'idle' : block.form === 'open' ? r.s === 'review' : r.s === 'right' || r.s === 'shown');
  const answered = (s) => !!s.turn && done(s.turn.block, s.guess, turnRec(s));
  const thenRec = (s) => st.turns[thenKey(s)];
  const thenOpen = (s) => !!s.then && (st.all || answered(s));
  const setThen = (s, rec) => merge((cur) => ({ turns: { ...cur.turns, [thenKey(s)]: { ...rec, sig: turnSig(s.then.block) } } }));
  const todo = (s) => (s.turn && !attempted(turnRec(s))) || (thenOpen(s) && !attempted(thenRec(s))) || cellsOf(s).some((c) => isTask(c) && !cellTried(st.cells[c.id]));

  const moveTo = (k, extra = {}) => { fresh.current = k; focusTo.current = { part: k }; save({ ...stRef.current, ...extra, at: k }); };
  useEffect(() => {
    const f = focusTo.current;
    if (!f) return;
    focusTo.current = null;
    const part = root.current?.querySelector(`[data-part="${f.part}"]`);
    if (!part) return;
    part.querySelector('[data-part-heading]')?.focus({ preventScroll: true });
    part.scrollIntoView({ behavior: quietMotion() ? 'auto' : 'smooth', block: 'start' });
  });
  // coming back part-way: open at the start of the sitting the learner is in, or where they were
  useEffect(() => {
    if (st.all || !started || st.at <= 1) return undefined;
    const target = curSit && curSit.n > 1 && !steps.slice(curSit.from, st.at - 1).some((s) => attempted(turnRec(s))) ? `[data-sitting-start="${curSit.n}"]` : `[data-part="${st.at}"]`;
    const id = requestAnimationFrame(() => root.current?.querySelector(target)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(id);
  }, []);

  // ── recall: before screen 1, never marked, can be skipped ──
  const recallDoneAll = L.recall.every((r) => st.recall[r.block.id] && st.recall[r.block.id].s !== 'idle');
  const recall = L.recall.length > 0 && html`<section class=${cx('sc-part sc-recall', fresh.current === 'recall' && 'fl-enter')} data-testid="recall" aria-label="Quick recall">
    <div class="sc-recall-head"><h2 class="sc-recall-title" tabindex="-1">Quick recall</h2><p class="small muted">From earlier topics. No marks: a quick warm-up before the lesson.</p></div>
    ${L.recall.map((r) => html`<${Item} key=${r.id} id=${r.id} ...${ctx}><${GuessCard} block=${r.block} rec=${st.recall[r.block.id]} kicker="Recall · no marks" testid="recall-turn" label="Recall" answered=${false}
      lead=${!started && !(st.recall[r.block.id]?.s && st.recall[r.block.id].s !== 'idle')} onChange=${(g) => merge((cur) => ({ recall: { ...cur.recall, [r.block.id]: { ...g, sig: turnSig(r.block) } } }))} /></${Item}>`)}
    ${!started && html`<div class="fl-next sc-recall-next">
      <${Button} variant=${recallDoneAll ? 'primary' : 'secondary'} size="lg" iconRight="arrow" data-testid=${recallDoneAll ? 'recall-start' : 'recall-skip'} onClick=${() => moveTo(1, { recallDone: true })}>${recallDoneAll ? 'Start the lesson' : 'Skip the recall'}</${Button}>
      <p class="fl-next-title"><span class="fl-next-k">Next</span> ${steps[0]?.title}</p></div>`}
  </section>`;

  // ── "Know this already?": a check that, passed, jumps ahead ──
  const skipOffer = (s) => {
    const rec = st.skips[stepKey(s)];
    const to = steps.findIndex((x) => x.id === s.skip.to);
    const open = !!rec || st.openSkip === stepKey(s);
    const passed = rec && (rec.s === 'right');
    if (st.all || to < 0) return null;
    return html`<div class="sc-skip" data-testid="skip-offer" data-to=${s.skip.to}>
      ${!open ? html`<${Button} variant="quiet" size="sm" icon="bolt" data-testid="skip-open" onClick=${() => merge(() => ({ openSkip: stepKey(s) }))}>${s.skip.label || 'Know this already? Check and skip ahead'}</${Button}>` : html`
        <${Item} id=${s.skip.id} ...${ctx}><${Turn} block=${s.skip.block} rec=${rec} kicker="Quick check · pass it to skip ahead" testid="skip-turn"
          onChange=${(r) => merge((cur) => ({ skips: { ...cur.skips, [stepKey(s)]: { ...r, sig: turnSig(s.skip.block) } } }))} /></${Item}>
        ${passed && st.at < to + 1 && html`<div class="sc-skip-go"><p>You know this. Skip to “${steps[to].title}”? The screens in between stay here, folded.</p>
          <${Button} variant="primary" iconRight="arrow" data-testid="skip-ahead" onClick=${() => moveTo(to + 1, { jumped: { ...stRef.current.jumped, ...Object.fromEntries(steps.slice(s.i + 1, to).map((x) => [stepKey(x), true])) } })}>Skip ahead</${Button}></div>`}
        ${rec && (rec.s === 'shown' || (rec.s === 'wrong' && rec.n >= 2)) && html`<p class="small muted">No need to skip: the next screens build it up.</p>`}`}
    </div>`;
  };

  const blockOf = (s, x) => {
    const b = x.block;
    // text between or after the other blocks: drawn as the screen's own text above them is
    if (b.type === 'prose') return html`<${Item} key=${x.id} id=${x.id} ...${ctx} class="fl-text sc-b-prose"><${Md} src=${b.md} /></${Item}>`;
    if (b.type === 'carried') return html`<${Item} key=${x.id} id=${x.id} ...${ctx}><${Carried} block=${b} topic=${topic} L=${L} st=${st} /></${Item}>`;
    const cell = isCell(b), pic = b.type === 'diagram' && steppedFrom(b), fold = folds(b);
    const shown = s.blocks.map((y) => y.block), at = s.blocks.indexOf(x);
    return html`<${Item} key=${x.id} id=${x.id} ...${ctx} class=${cx('fl-block', `sc-b-${b.type}`, joinsAbove(shown, at) && 'is-joined')}><${Block} block=${b} topic=${topic} layer=${L.beat?.part} visual role=${blockKind(shown, at)}
      ...${cell ? { state: st.cells[b.id], onState: (r) => setCell(b, r), all: st.all, lead: !st.all && st.at === s.n && !cellTried(st.cells[b.id]) } : pic ? { state: st.pics[b.id], onState: (r) => setPic(b, r), all: st.all } : fold ? { state: !!st.opened?.[x.id], onState: (v) => setOpened(x, v), all: st.all } : {}} /></${Item}>`;
  };

  const screenBody = (s) => {
    const r = turnRec(s);
    const lead = !st.all && st.at === s.n && !attempted(r);
    const wide = s.layout || s.blocks.some((x) => x.block.type === 'diagram');
    return html`
      <p class="sc-count small muted">${sittings.length > 1 ? `Part ${s.sitting} · ` : ''}Screen ${s.n} of ${N}</p>
      <h2 class="fl-step-title sc-title" tabindex="-1" data-part-heading>${s.title}</h2>
      ${s.text && html`<${Item} id=${s.text.id} ...${ctx} class="fl-text"><${Md} src=${s.text.md} /></${Item}>`}
      ${s.skip && skipOffer(s)}
      ${s.blocks.length > 0 && html`<div class=${cx('sc-blocks', wide && 'sc-wide', s.layout === 'columns' && 'sc-columns')} data-layout=${s.layout || undefined}>${s.blocks.map((x) => blockOf(s, x))}</div>`}
      ${s.turn && html`<${Item} id=${s.turn.id} ...${ctx}>${s.guess
        ? html`<${GuessCard} block=${s.turn.block} rec=${r} lead=${lead} onChange=${(g) => setTurn(s, g)} />`
        : html`<${Turn} block=${s.turn.block} rec=${r} lead=${lead} kicker="Your turn" tutor=${tutor && { packet: { ...tutor.packet, section: s.title } }} onChange=${(x) => setTurn(s, x)} />`}</${Item}>`}
      ${s.after && (answered(s) || st.all) && html`<${Item} id=${s.after.id} ...${ctx} class="fl-text sc-after"><${Held} on=${!answered(s) && !!s.turn}><div data-testid="screen-after"><${Md} src=${s.after.md} /></div></${Held}></${Item}>`}
      ${thenOpen(s) && html`<${Item} id=${s.then.id} ...${ctx} class="sc-then"><div data-testid="screen-then">${s.then.guess
        ? html`<${GuessCard} block=${s.then.block} rec=${thenRec(s)} lead=${!st.all && st.at === s.n && !attempted(thenRec(s))} onChange=${(g) => setThen(s, g)} />`
        : html`<${Turn} block=${s.then.block} rec=${thenRec(s)} lead=${!st.all && st.at === s.n && !attempted(thenRec(s))} kicker="Now this" tutor=${tutor && { packet: { ...tutor.packet, section: s.title } }} onChange=${(x) => setThen(s, x)} />`}</div></${Item}>`}
      ${s.then?.after && thenOpen(s) && (done(s.then.block, s.then.guess, thenRec(s)) || st.all) && html`<${Item} id=${s.then.after.id} ...${ctx} class="fl-text sc-after"><${Held} on=${!done(s.then.block, s.then.guess, thenRec(s))}><div data-testid="screen-then-after"><${Md} src=${s.then.after.md} /></div></${Held}></${Item}>`}`;
  };
  const screen = (s) => {
    const common = { 'data-part': String(s.n), 'data-testid': 'screen', 'data-screen': s.id || s.key, 'data-diagram-scope': '', 'aria-label': s.title };
    if (st.jumped[stepKey(s)] && !st.all) {
      return html`<details key=${s.key} class="sc-part sc-jumped" data-testid="screen-skipped" data-part=${String(s.n)} data-screen=${s.id || s.key}>
        <summary><span class="fl-label">Skipped</span> ${s.title} <span class="small muted">· open to do it anyway</span></summary><section class=${cx('sc-screen', s.layout && `sc-l-${s.layout}`)} ...${common}>${screenBody(s)}</section></details>`;
    }
    return html`<section key=${s.key} class=${cx('sc-part sc-screen', s.layout && `sc-l-${s.layout}`, s.guess && 'sc-guess', fresh.current === s.n && 'fl-enter')} ...${common}>${screenBody(s)}</section>`;
  };
  // the start of a later sitting: its title, and "Last time" with the answers carried so far
  const lastTime = (sit) => {
    const carried = carriedTurns(topic).filter((c) => c.screen < sit.from);
    // a screen with hide_record keeps the record back until its own turn is answered (batch 5, item 3)
    const hold = !st.all && sit.hideRecord != null && !answered(steps[sit.hideRecord]);
    return html`<section class="sc-part sc-lasttime" data-sitting-start=${sit.n} data-testid="last-time" aria-label=${`Part ${sit.n}`}>
      <p class="sc-count small muted">Part ${sit.n} of ${sittings.length}</p>
      <h2 class="sc-sit-title">${sit.title || `Part ${sit.n}`}</h2>
      ${(sit.recap_md || carried.length > 0) && html`<div class="sc-lt-card"><p class="fl-kicker"><${Icon} name="rewind" size=${13} /> Last time</p>
        ${sit.recap_md && html`<${Md} src=${sit.recap_md} class="sc-lt-md" />`}
        ${carried.length > 0 && !hold && html`<${Carried} block=${{ title: 'What you worked out', turns: carried.map((c) => c.turn.id) }} topic=${topic} L=${L} st=${st} testid="last-time-carried" />`}
        ${carried.length > 0 && hold && html`<p class="sc-lt-held small muted" data-testid="last-time-held">Your answers so far are kept. They show here once you have answered “${steps[sit.hideRecord].title}”.</p>`}</div>`}
    </section>`;
  };

  const sitScreens = (sit) => steps.slice(sit.from, sit.to + 1).filter((s) => shown(s.n));
  // a sitting's own points to remember, after its last screen: once that screen is done, or the learner has gone on
  const sitRecap = (sit) => {
    if (!sit.recap) return null;
    const last = steps[sit.to];
    if (!(st.all || st.at > sit.to + 1 || (st.at === sit.to + 1 && !todo(last)))) return null;
    const k = sitKey(L, sit);
    return html`<section class="sc-part sc-sit-recap" data-testid="sitting-recap" data-sitting=${sit.n}>
      <${Item} id=${sit.recap.id} ...${ctx}><${RecapCard} block=${sit.recap.block} testid="sitting-recap-card" kicker=${`Remember from part ${sit.n}`}
        shown=${st.all || !sit.recap.block.ask || st.sitRecaps?.[k] === true}
        onShow=${sit.recap.block.ask ? () => merge((cur) => ({ sitRecaps: { ...cur.sitRecaps, [k]: true } })) : undefined} /></${Item}></section>`;
  };
  const sitting = (sit) => {
    const list = sitScreens(sit);
    if (!list.length) return null;
    const body = html`${sit.n > 1 && lastTime(sit)}${list.map(screen)}${sitRecap(sit)}`;
    // a finished earlier sitting folds once the learner is in a later one
    if (!st.all && curSit && sit.n < curSit.n) {
      return html`<details key=${`sit${sit.n}`} class="sc-sitting-done" data-testid="sitting-done" data-sitting=${sit.n}>
        <summary><span class="fl-label">Part ${sit.n} · done</span> ${sit.title || topic.title} <span class="small muted">· ${sit.to - sit.from + 1} screens · open to look back</span></summary>${body}</details>`;
    }
    return html`<div key=${`sit${sit.n}`} class="sc-sitting" data-sitting=${sit.n}>${body}</div>`;
  };

  // what comes next: Continue, the end of a sitting, or the recap.
  // The next screen's title stays hidden while this screen's question is open, so it cannot give the answer away (APP-FIXES-8 item 16).
  const cur = started && st.at >= 1 && st.at <= N ? steps[st.at - 1] : null;
  const endOfSitting = cur && sittings.length > 1 && cur.i === curSit.to && curSit.n < sittings.length;
  const next = !st.all && cur && (endOfSitting
    ? html`<section class="sc-part sc-end" data-testid="sitting-end" aria-label=${`End of part ${curSit.n}`}>
        <p class="fl-kicker"><${Icon} name="check" size=${13} /> End of part ${curSit.n} of ${sittings.length}</p>
        <p class="sc-end-md">A good place to stop. ${sample ? '' : 'Your answers are kept: next time this lesson opens at part '}${sample ? '' : `${curSit.n + 1}, with a reminder of where you got to.`}</p>
        <div class="fl-actions">
          <${Button} variant="primary" size="lg" iconRight="arrow" data-testid="sitting-next" onClick=${() => moveTo(st.at + 1)}>Go on to part ${curSit.n + 1}: ${sittings[curSit.n].title || ''}</${Button}>
          ${!sample && html`<${Button} variant="ghost" data-testid="sitting-stop" onClick=${() => { save({ ...stRef.current, at: st.at + 1 }); go(courseId, `#/c/${courseId}`); }}>Stop here for now</${Button}>`}
        </div>
      </section>`
    : html`<div class="fl-next sc-next"><${Button} variant=${todo(cur) ? 'secondary' : 'primary'} size="lg" iconRight=${todo(cur) ? undefined : 'arrow'} data-testid="screen-continue" data-skip=${todo(cur) ? '' : undefined}
        onClick=${() => moveTo(st.at + 1)}>${todo(cur) ? 'Skip this one' : 'Continue'}</${Button}>
        ${!todo(cur) && html`<p class="fl-next-title"><span class="fl-next-k">Next</span> ${st.at < N ? steps[st.at].title : L.recap ? 'Points to remember' : 'The end of the lesson'}</p>`}</div>`);

  const total = N + 1 + (L.recall.length ? 1 : 0);
  const off = L.recall.length ? 1 : 0;
  const doneSegs = st.all || st.recap ? total : started ? Math.min(total, st.at - 1 + off) : 0;
  const part = st.all ? total : started ? Math.min(total, st.at + off) : 1;
  const label = st.all ? 'Lesson progress: the whole lesson is open' : `Lesson progress: part ${part} of ${total}`;

  return html`<div class=${`page v2-page lesson-v2 fl-page sc-page${sample ? ' sample' : ''}`} ref=${root} data-testid=${sample ? 'sample-lesson-page' : 'lesson'} data-topic=${topicId} data-screens="" data-format=${L.format}>
    <div class="sc-top">
      ${head}
      <header class="v2-head lesson-head fl-head">
        <div class="fl-head-row">
          <p class="kicker"><${Tag}>Lesson</${Tag}> ${meta}${sittings.length > 1 ? ` · ${sittings.length} parts` : ''}</p>
          <${Button} variant="quiet" class="fl-all" data-testid="flow-show-all" aria-pressed=${String(!!st.all)}
            onClick=${() => { focusTo.current = null; save({ ...st, all: !st.all }); }}>${st.all ? 'One screen at a time' : 'Show the whole lesson'}</${Button}>
        </div>
        <h1 class="display" data-vt=${`lesson:${topicId}`}>${topic.title}</h1>
      </header>
      <div class="fl-rail" data-testid="flow-rail">
        <${Segments} total=${total} done=${doneSegs} now=${st.all || st.recap ? -1 : part - 1} value=${doneSegs} label=${label} class="fl-segs" />
        <span class="fl-rail-n tnum" aria-hidden="true">${st.all ? 'All open' : `${part} of ${total}`}</span>
      </div>
      ${notes}
    </div>
    <main class="lesson-col fl-col sc-col" data-askable=${sample ? undefined : ''}>
      <div ref=${mainRef} data-beat=${L.beat?.id} data-beat-title=${L.beat?.title}>
        ${/* a warm-up left unanswered does not sit above a later part */ ''}
        ${(st.all || !started || curSit.n === 1 || L.recall.some((r) => st.recall[r.block.id]?.s && st.recall[r.block.id].s !== 'idle')) && recall}
        ${(started) && sittings.map(sitting)}
        ${started && next}
        ${shown(RECAP) && L.recap && html`<section class=${cx('sc-part', fresh.current === RECAP && 'fl-enter')} data-part=${String(RECAP)}>
          <${Item} id=${L.recap.id} ...${ctx}><${RecapCard} block=${L.recap.block} shown=${recapOpen}
            headingProps=${{ tabindex: '-1', 'data-part-heading': '' }}
            onShow=${() => save({ ...st, recap: true })} /></${Item}></section>`}
        ${shown(RECAP) && !L.recap && html`<section class="sc-part" data-part=${String(RECAP)}><h2 class="sc-sit-title" tabindex="-1" data-part-heading>That's the lesson</h2></section>`}
      </div>
      ${recapReached && recapOpen && html`<div class="sc-part">
        ${L.deeper.length > 0 && html`<details class="go-deeper" data-testid="go-deeper"><summary>Go deeper</summary><div class="deeper-list">${L.deeper.map((d) => html`<${Deeper} key=${d.id} d=${d} topic=${topic} bridges=${bridges} lessonBeat=${L.beat} />`)}</div></details>`}
        ${!sample && html`<${AskedBefore} courseId=${courseId} topicId=${topicId} />`}</div>`}
      ${orphans.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}
    </main>
    ${sample ? html`<footer class="lesson-end">
      <${Button} variant=${recapReached ? 'primary' : 'secondary'} size="lg" data-testid="sample-see-course" href=${`#/preview/${courseId}`}>See the course <${Icon} name="arrow" size=${15} /></${Button}>
      <${Button} variant="ghost" href="#/">Back home</${Button}>
    </footer>` : html`${recapReached && html`<p class="lesson-saved small muted"><${Icon} name="check" size=${14} /> Your place and your answers in this lesson are saved as you go.</p>`}
    <${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topicId }} lesson=${{ back }}
      next=${{ label: n ? `Practice this lesson · ${n} problem${n === 1 ? '' : 's'}` : 'Done · what’s next', onClick: () => finish(recapReached), testid: 'lesson-practice', primary: recapReached }} />`}
  </div>`;
}
