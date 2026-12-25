// The `paper` block (app/core/paper.js): one sheet, drawn once; each look's paper.css makes it what it is there. Every
// part that only one look shows (line numbers, the old words struck out, the word "new") is marked data-extra.
import { html, Md, useState, useRef, useLayoutEffect, createContext, useContext } from '../../lib.js';
import { useOpens } from '../../opens.js';
import { paperLines } from '../../core/paper.js';
import { on } from '../../looks/kit.js';

const Lit = createContext(null);
// A screen that keeps a sheet beside it says which lines its words speak of.
export const LitScope = ({ lit, children }) => html`<${Lit.Provider} value=${lit || null}>${children}</${Lit.Provider}>`;

// (a changed line has two: − by the old words and + by the new ones)
const SIGN = { new: '+', gone: '−', changed: '−' };

function Line({ l, form, fields, o }) {
  if (l.head != null) return html`<li class="d-sheet-head-line"><span class="d-sheet-n" data-extra aria-hidden="true">${l.n}</span><h4><${Md} inline src=${l.head} /></h4></li>`;
  const shut = o.shut(l);
  const lead = l.at || l.label || l.who;
  return html`<li class="d-sheet-line" data-state=${l.state || undefined} data-lit=${on(l.lit)} data-quiet=${on(l.quiet)} data-blank=${on(l.blank)} data-shut=${on(shut)} data-woke=${on(o.woke(l))} data-line=${l.id} data-extra=${on(l.state === 'gone')}>
    <span class="d-sheet-n" data-extra aria-hidden="true">${l.n}</span>
    <span class="d-sheet-sign" data-extra aria-hidden="true">${SIGN[l.state] || ''}</span>
    ${l.state === 'changed' && html`<span class="d-sheet-sign" data-two data-extra aria-hidden="true">+</span>`}
    ${lead && html`<span class="d-sheet-lead" data-by=${l.at ? 'at' : l.label ? 'label' : 'who'}>${lead}</span>`}
    <div class="d-sheet-said">
      ${shut ? html`<span class="d-sheet-waits" data-testid="opens-waits">? shown ${o.why}</span>` : html`
      ${l.was != null && html`<del class="d-sheet-was" data-extra><${Md} inline src=${String(l.was)} /></del>`}
      ${l.values ? html`<dl>${l.values.map((v, i) => html`<div key=${i}><dt>${fields?.[i]}</dt><dd><${Md} inline src=${String(v)} /></dd></div>`)}</dl>`
      : l.blank ? html`<span class="d-sheet-blank"><span class="sr-only">Not filled yet</span></span>`
      : html`<div class="d-sheet-words">${l.who && (l.at || l.label) && html`<b class="d-speaker">${l.who} </b>`}<${Md} inline src=${l.md} /></div>`}`}
    </div>
    ${l.state && l.state !== 'gone' && html`<span class="d-sheet-mark" data-extra>${l.state}</span>`}
  </li>`;
}

export function Paper({ block }) {
  const lit = useContext(Lit);
  const o = useOpens();
  const [view, setView] = useState('now');
  const [signed, setSigned] = useState(false);
  const el = useRef();
  const lines = paperLines(block, { view, lit });
  const before = block.before;
  const by = view === 'before' ? before?.by : block.from;
  // the first line the words speak of is brought into sight, inside its own box only
  const first = lit?.[0];
  // (again whenever the box or the sheet changes its size, as the page settles or the look turns, until he takes hold)
  useLayoutEffect(() => {
    const sheet = el.current;
    const line = first && sheet?.querySelector(`[data-line="${first}"]`);
    if (!line) return undefined;
    const room = () => { let b = line.parentElement; while (b && !/auto|scroll/.test(getComputedStyle(b).overflowY)) b = b.parentElement; return b; };
    let held = false;
    const look = () => {
      const box = room();
      if (held || !box || box.scrollHeight <= box.clientHeight + 2) return;
      const top = line.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (top > box.clientHeight - line.offsetHeight - 12 || top < 0) box.scrollTop += top - box.clientHeight / 4;
    };
    const take = () => { held = true; };
    const sized = new ResizeObserver(look);
    sized.observe(sheet);
    if (room()) sized.observe(room());
    const own = ['wheel', 'pointerdown', 'keydown'];
    for (const t of own) window.addEventListener(t, take, { passive: true, capture: true });
    look();
    return () => { sized.disconnect(); for (const t of own) window.removeEventListener(t, take, { capture: true }); };
  }, [first, view]);
  const mine = block.signed || (signed ? 'you' : null);
  const signShut = o.shut({ opens: block.sign_opens });
  return html`<article class="d-block d-sheet" data-form=${block.form} data-view=${view} data-pointed=${on(lit)} data-testid="desk-paper" ref=${el}>
    ${before && html`<div class="d-sheet-views" role="group" aria-label="Which version">${[['before', before.name], ['now', before.now]].map(([id, name]) => html`<button type="button" key=${id} class="d-sheet-view" aria-pressed=${view === id} data-testid=${`paper-${id}`} onClick=${() => setView(id)}>${name}</button>`)}</div>`}
    <header class="d-sheet-head">
      ${block.title && html`<h3 class="d-sheet-title"><${Md} inline src=${block.title} /></h3>`}
      ${by && html`<p class="d-sheet-meta" data-k="from"><span data-extra>From</span><b>${by}</b></p>`}
      ${block.to && html`<p class="d-sheet-meta" data-k="to"><span>To</span><b>${block.to}</b></p>`}
      ${block.at && html`<p class="d-sheet-meta" data-k="at"><span data-extra>When</span><b>${block.at}</b></p>`}
    </header>
    <ul class="d-sheet-lines">${lines.map((l) => html`<${Line} key=${l.key} l=${l} form=${block.form} fields=${block.fields} o=${o} />`)}</ul>
    ${view === 'now' && (block.sign || block.signed) && html`<footer class="d-sheet-signing" data-woke=${on(o.woke({ opens: block.sign_opens }))}>
      ${mine ? html`<p class="d-sheet-signed" data-testid="paper-signed">${mine}</p><p class="d-sheet-under">${block.sign || 'Signed'}</p>`
      : html`<button type="button" class="d-sheet-sign-here" disabled=${signShut} data-testid="paper-sign" onClick=${() => setSigned(true)}>${signShut ? `Sign ${o.why}` : 'Sign here'}</button><p class="d-sheet-under">${block.sign}</p>`}
    </footer>`}
  </article>`;
}
