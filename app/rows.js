// The rows widget (app/core/rows.js): records in their order, up to four lists side by side or a row of places, with
// named lines between them and the lesson's buttons over them. A press reads, walks, puts in, takes out, moves or
// fills; what was touched is lit and counted, and what moved slides to its new place (not under reduced motion). What
// was pressed stays for as long as the app is open, so a later screen that shows it again shows it as it was left. A
// part that would give the screen's question away waits for it (opens: "answered", app/opens.js).
import { html, useState, useEffect, useLayoutEffect, useMemo, useRef, cx } from './lib.js';
import { rowsParams, rowsState, rowsVars, rowsSaid, canDo, places, markAt, rowsLines, rowsTags } from './core/rows.js';
import { useOpens, Why } from './opens.js';
import { quietMotion } from './motion.js';
import { Button } from './views/kit.js';

const memory = new WeakMap(); // the lesson's params → the buttons pressed

// narrow: it stands under the words of a question (views/desk/earlier.js), where every line counts
export function Rows({ params = {}, onState, narrow }) {
  const [P, wrong] = useMemo(() => { try { return [rowsParams(params), null]; } catch (e) { return [null, e.message]; } }, [params]);
  if (!P) return html`<p class="small warn-text">These rows cannot be drawn (${wrong}).</p>`;
  return html`<${RowsBody} P=${P} memo=${params} onState=${onState} narrow=${narrow} />`;
}

// A row that moved slides from where it was; one that is new comes in. Only after a press.
function useSlide(box, log) {
  const before = useRef(null);
  useLayoutEffect(() => {
    const els = [...box.current.querySelectorAll('[data-key]')];
    const now = new Map(els.map((el) => { const r = el.getBoundingClientRect(), b = box.current.getBoundingClientRect(); return [el.dataset.key, { x: r.left - b.left, y: r.top - b.top, el }]; }));
    const was = before.current;
    before.current = now;
    if (!was || quietMotion()) return;
    for (const [key, at] of now) {
      const old = was.get(key);
      if (!old) at.el.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
      else if (Math.abs(old.x - at.x) > 1 || Math.abs(old.y - at.y) > 1) at.el.animate([{ transform: `translate(${old.x - at.x}px, ${old.y - at.y}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)' });
    }
  }, [log]);
}

function RowsBody({ P, memo, onState, narrow }) {
  const [log, setLog] = useState(() => memory.get(memo) || []);
  const opens = useOpens();
  const every = P.lists.flatMap((l) => l.rows).concat(P.acts.flatMap((a) => (a.do === 'insert' ? a.rows : [])));
  const hidden = new Set(every.filter((r) => opens.shut(r)).map((r) => r.id));
  const woke = new Set(every.filter((r) => opens.woke(r)).map((r) => r.id));
  const s = useMemo(() => rowsState(P, log, hidden), [P, log, [...hidden].join()]);
  const vars = rowsVars(P, s);
  const touched = useRef(false), first = useRef(true);
  useEffect(() => { onState?.(vars, touched.current && !first.current); first.current = false; }, [log]);
  const box = useRef();
  useSlide(box, log);
  const press = (next) => { touched.current = true; memory.set(memo, next); setLog(next); };
  const buttons = P.acts.filter((a) => !a.done);
  const lines = rowsLines(P);
  const size = narrow || P.lie ? undefined : lines <= 6 ? 'big' : lines <= 9 ? 'mid' : undefined; // few lines stand tall

  return html`<div class="gv gv-rows" data-testid="rows" data-lie=${P.lie ? '' : undefined} data-lists=${s.lists.length} data-narrow=${narrow ? '' : undefined} data-size=${size} data-tags=${rowsTags(P) > 1 ? 'many' : undefined} ref=${box}>
    ${(buttons.length > 0) && html`<div class="rr-acts" role="group" aria-label="What to do">
      ${buttons.map((a) => { const shut = opens.shut(a); return html`<span class="rr-actw" key=${a.id}>
        <${Button} size="sm" data-testid="rr-act" data-id=${a.id} data-woke=${opens.woke(a) ? '' : undefined} disabled=${shut || !canDo(P, s, a)} onClick=${() => press([...log, a.id])}>${a.label}${shut && html`<${Why} why=${opens.why} />`}</${Button}></span>`; })}
      <${Button} size="sm" variant="ghost" icon="undo" data-testid="rr-reset" disabled=${!log.length} onClick=${() => press([])}>Start again</${Button}>
    </div>`}
    ${buttons.length > 0 && html`<p class="rr-says" role="status" aria-live="polite" data-testid="rr-says">${s.says && html`<b>${s.says.head}</b> ${s.says.say}`}</p>`}
    ${P.lie ? html`<div class="rr-strips">${s.lists.map((l) => html`<${Strip} key=${l.id} P=${P} s=${s} list=${l} woke=${woke} />`)}</div>`
    : html`<div class="rr-lists" style=${`--n:${s.lists.length}`}>${s.lists.map((l) => html`<${List} key=${l.id} P=${P} s=${s} list=${l} woke=${woke} />`)}</div>`}
    ${s.kept && html`<p class="rr-kept" data-testid="rr-kept"><span>${s.kept.label}</span>${s.kept.ids.length ? s.kept.ids.map((id) => html`<b key=${id}>${id}</b>`) : html`<i>none yet</i>`}</p>`}
    ${!narrow && html`<details class="rr-words"><summary>In words</summary><ul>${rowsSaid(P, s).map((t, i) => html`<li key=${i}>${t}</li>`)}</ul></details>`}
  </div>`;
}

// what a row says about itself: the chips at its end, and the colour of the edge at its start
function marksOf(s, r) {
  const chips = (s.tags[r.id] || []).map((t) => ({ t, is: 'named' }));
  const seen = s.seen[r.id];
  if (seen) chips.push({ t: seen === 'looked at' ? 'looked at' : seen, is: seen === 'looked at' ? 'passed' : seen === 'read' ? 'passed' : seen === 'asked' ? 'named' : 'now' });
  if (s.fresh[r.id]) chips.push({ t: 'new', is: 'now' });
  if (s.twice.has(r.id)) chips.push({ t: 'twice', is: 'wrong' });
  if (s.missed.has(r.id)) chips.push({ t: 'not seen', is: 'wrong' });
  const wrong = s.twice.has(r.id) || s.missed.has(r.id) || r.tone === 'wrong';
  const lit = !!(s.lit[r.id] || s.fresh[r.id]);
  const edge = wrong ? 'wrong' : (lit && seen !== 'looked at') || r.tone === 'watch' ? 'now' : s.tags[r.id]?.length || r.tone === 'compared' ? 'named' : seen || r.tone === 'grey' ? 'passed' : '';
  return { chips, edge, lit: lit && seen !== 'looked at' };
}
const Chips = ({ chips }) => html`<span class="rr-chips">${chips.map((c, i) => html`<em key=${i} data-is=${c.is}>${c.t}</em>`)}</span>`;

function List({ P, s, list, woke }) {
  const at = places(list);
  const numbered = list.places;
  const cols = list.columns;
  const n = Math.max(cols?.length || 0, ...list.rows.map((r) => r.cells.length), 1);
  const style = `--cells:${n}`;
  const marks = s.marks.filter((m) => m.list === list.id).map((m) => ({ m, after: markAt(s, m) }));
  const line = (m) => html`<li class="rr-mark" key=${`m-${m.id}`} data-key=${`m-${m.id}`} data-holds=${m.holds} data-testid="rr-mark" data-id=${m.id}><span>${m.label}</span></li>`;
  return html`<div class="rr-list" data-testid="rr-list" data-id=${list.id} data-numbered=${numbered ? '' : undefined} data-plain=${numbered ? undefined : ''} style=${style}>
    ${list.label && html`<h3 class="rr-name">${list.label}</h3>`}
    ${cols && html`<div class="rr-row rr-head" aria-hidden="true">${numbered && html`<span class="rr-at">place</span>`}${cols.map((c) => html`<span key=${c}>${c}</span>`)}<span></span></div>`}
    <ol>
      ${marks.filter((x) => x.after == null).map((x) => line(x.m))}
      ${list.rows.map((r) => {
    const m = marksOf(s, r);
    const place = numbered && !r.more ? (at[r.id][0] === at[r.id][1] ? at[r.id][0] : `${at[r.id][0]}–${at[r.id][1]}`) : '';
    return [html`<li class=${cx('rr-row', r.more && 'is-more')} key=${r.id} data-key=${r.id} data-testid="rr-row" data-id=${r.id} data-edge=${m.edge || undefined} data-lit=${m.lit ? '' : undefined} data-woke=${woke.has(r.id) ? '' : undefined}>
          ${numbered && html`<span class="rr-at">${place}</span>`}
          ${Array.from({ length: n }, (_, i) => html`<span class="rr-cell" key=${i}>${r.cells[i] ?? ''}</span>`)}
          <${Chips} chips=${m.chips} /></li>`, ...marks.filter((x) => x.after === r.id).map((x) => line(x.m))];
  })}
      ${!list.rows.length && html`<li class="rr-empty">nothing yet</li>`}
    </ol>
  </div>`;
}

// places side by side (a filter's twelve): a box for each, a dot when it is marked, its number under it
function Strip({ P, s, list, woke }) {
  return html`<div class="rr-strip" data-testid="rr-list" data-id=${list.id}>
    ${list.label && html`<h3 class="rr-name">${list.label}</h3>`}
    <ol style=${`--n:${Math.max(list.rows.length > 8 ? Math.ceil(list.rows.length / 2) : list.rows.length, 1)}`}>${list.rows.map((r, i) => {
    const m = marksOf(s, r);
    const word = r.cells.join(' ').trim();
    const asked = s.seen[r.id] === 'asked';
    return html`<li key=${r.id} data-key=${r.id} data-testid="rr-row" data-id=${r.id} data-full=${r.full ? '' : undefined} data-asked=${asked ? '' : undefined} data-edge=${m.edge || undefined} data-woke=${woke.has(r.id) ? '' : undefined}>
        <span class="rr-box">${word || (r.full ? html`<i aria-hidden="true"></i>` : '')}</span>
        <span class="rr-n">${i + P.first}</span>
        <${Chips} chips=${m.chips} /></li>`;
  })}</ol>
  </div>`;
}
