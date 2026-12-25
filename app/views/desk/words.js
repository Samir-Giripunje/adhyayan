// The left side: the lesson's own words, block by block. A new kind of block is one entry in BLOCKS and one drawn shape
// in each look's sheet (app/looks/README.md says how; tests/smoke/desk.test.js fails when a shape is missing).
import { html, Md, useMemo, useState, useRef, useEffect } from '../../lib.js';
import { useStore, setSetting } from '../../store.js';
import { Ic, Key, Mark, Surface, on } from '../../looks/kit.js';
import { codeHtml, pyLines, esc, breakable } from '../../core/codehtml.js';
import { kindOf, blockKind, joinsAbove, kindLabel, copyText } from '../../core/codekind.js';
import { folds, foldSummary } from '../../core/cell.js';
import { SYSTEMS, LEARNER_SYSTEMS, covers, variantFor, mySystem } from '../../core/screens.js';
import { speakers } from '../../core/speakers.js';
import { Paper } from './paper-block.js';
import { Item } from './item.js';
import { Small } from './small.js';
import { Round } from './round.js';
import { RoundReview } from './round-review.js';
import { Opens } from '../../opens.js';

const Prose = ({ block }) => html`<${Md} class="d-block d-prose" src=${speakers(block.md)} />`;

function Copy({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the browser said no: the text can still be selected */ } };
  return html`<button type="button" class="d-copy" data-testid="desk-copy" onClick=${copy}>${done ? 'Copied' : 'Copy'}</button>`;
}

// Code that is read, not run. What it IS decides how it looks: Python, something printed, an error, typed lines, a file.
// role: { kind, format, name } · joins: it was printed by the block right above, and hangs on it
// work: what a screen with files and a terminal does with its boxes (work-screen.js): work.tab(block) is the tab that
// holds this very text, work.lines(block) are the lines of it that can be put into a terminal
function Code({ block, role, joins, opened, onOpen, work }) {
  const k = role || kindOf(block);
  // line by line: a line too long for its box goes on under itself, two characters further in, never at the margin
  const inside = useMemo(() => {
    const raw = String(block.code).split('\n');
    const lines = k.kind === 'python' && !block.show_whitespace ? pyLines(block.code) : codeHtml(block.code, k, { ws: block.show_whitespace }).split('\n');
    return lines.map((l, i) => `<span class="d-l" style="--in:${/^ */.exec(raw[i] || '')[0].length}">${l}</span>`).join('');
  }, [block, k.kind]);
  const tab = work?.tab(block);
  const lines = work?.lines(block);
  if (tab) return html`<div class="d-block d-in-tab"><button type="button" class="d-tab-link" data-testid="desk-in-tab" onClick=${tab.show}><${Ic} n="file" /><span>In the tab <code>${tab.name}</code></span></button></div>`;
  if (lines?.length) return html`<${Lines} lines=${lines} block=${block} onSend=${work.send} />`;
  const copy = block.bare ? null : copyText(block.code, k.kind); // (bare: its name stands over it already)
  const folded = folds(block) && !opened;
  const says = kindLabel(k, block.code);
  const label = folds(block) && !block.bare ? foldSummary(block).text : block.bare || (k.kind === 'python' && !k.name) || says === 'Text' ? null : says;
  return html`<figure class="d-block d-code" data-kind=${k.kind} data-joins=${on(joins)} data-folded=${on(folded)}>
    ${!folded && (label || copy != null) && html`<p class="d-code-bar"><span class="d-code-name">${label}</span>${copy != null && html`<${Copy} text=${copy} />`}${opened && folds(block) && html`<button type="button" class="d-copy" data-testid="desk-fold" onClick=${() => onOpen?.(false)}>Fold</button>`}</p>`}
    ${folded ? html`<button type="button" class="d-fold" onClick=${() => onOpen?.(true)}>${foldSummary(block).text} <u>Show it</u></button>`
    : html`<pre tabindex="0"><code class="cm-s-dark cm-s-desk" dangerouslySetInnerHTML=${{ __html: inside }}></code></pre>`}
    ${block.caption_md && html`<figcaption><${Md} inline src=${block.caption_md} /></figcaption>`}
  </figure>`;
}

// Lines for the terminal: each has its own button that puts it there, and he presses Enter himself.
// lines: [{ id, text, is: 'todo' | 'sent' | 'ran', lit, waits }]   waits: it would give the guess away, so the guess first
const Lines = ({ lines, block, onSend }) => html`<figure class="d-block d-sends">
  <ol>${lines.map((l) => html`<li key=${l.id} class="d-send-row" data-is=${l.is === 'todo' ? undefined : l.is}>
    <code dangerouslySetInnerHTML=${{ __html: breakable(esc(l.text)) }}></code>
    <button type="button" class="d-send" data-lit=${on(l.lit)} data-place=${l.lit ? 'run' : undefined} disabled=${l.waits} data-testid="desk-send" title=${l.waits ? 'Make your guess first' : 'Puts this line into the terminal. You press Enter.'} aria-label=${`Put into the terminal: ${l.text}`} onClick=${() => onSend(l)}>
      <${Ic} n=${l.is === 'ran' ? 'tick' : 'into'} /><span data-extra>${l.waits ? 'after your guess' : l.is === 'sent' ? 'now press Enter' : l.is === 'ran' ? 'again' : 'to the terminal'}</span></button></li>`)}</ol>
  ${block.caption_md && html`<figcaption><${Md} inline src=${block.caption_md} /></figcaption>`}
</figure>`;

// ticks: true, false, or null for a step nothing can check (app/core/move.js). now: the step he is at
const Steps = ({ block, ticks = [], now }) => html`<ol class="d-block d-steps" data-testid="desk-steps" data-one=${on(block.items.length === 1)}>
  ${block.items.map((s, i) => html`<li key=${i} data-done=${on(ticks[i])} data-now=${on(i === now)}><${Md} inline src=${s.md} /></li>`)}
</ol>`;

const Cell = ({ md }) => html`<${Md} inline src=${String(md)} />`;
const Table = ({ block }) => html`<div class="d-block d-table"><table>
  ${block.head && html`<thead><tr>${block.head.map((c) => html`<th><${Cell} md=${c} /></th>`)}</tr></thead>`}
  <tbody>${block.rows.map((r) => html`<tr>${r.map((c) => html`<td><${Cell} md=${c} /></td>`)}</tr>`)}</tbody>
</table></div>`;

// Things side by side. The first column says what is compared.
const Compare = ({ block }) => html`<figure class="d-block d-compare">
  ${block.title && html`<figcaption><${Md} inline src=${block.title} /></figcaption>`}
  <table data-columns=${block.columns.length}><thead><tr>${block.columns.map((c) => html`<th scope="col"><${Cell} md=${c} /></th>`)}</tr></thead>
    <tbody>${block.rows.map((r) => html`<tr>${r.map((c, i) => (i ? html`<td><${Cell} md=${c} /></td>` : html`<th scope="row"><${Cell} md=${c} /></th>`))}</tr>`)}</tbody></table>
</figure>`;

const SAYS = { misconception: 'Easy to get wrong', tip: 'A tip', warning: 'Watch out', history: 'Where it comes from', analogy: 'Think of it like this', production: 'In real programs' };
const SIGN = { misconception: 'ne', tip: 'hint', warning: 'bang', history: 'clock', analogy: 'box', production: 'file' };
// "If something else appears" is for the few it happens to: it stands as one line until it is asked for. After a run or a
// command that failed, the line stands out (looks: data-end="error", data-failed); it never opens by itself.
const HELP = /^\s*if something else appears\s*$/i;
const Help = ({ block }) => html`<details class="d-block d-callout d-help" data-is=${block.kind} data-testid="desk-help">
  <summary class="d-callout-name"><${Ic} n="hint" /><span>${block.title.trim()}</span></summary><${Md} src=${block.md} />
</details>`;
const Callout = ({ block }) => (HELP.test(block.title || '') ? html`<${Help} block=${block} />` : html`<aside class="d-block d-callout" data-is=${block.kind}>
  <p class="d-callout-name"><${Ic} n=${SIGN[block.kind] || 'hint'} /><span>${SAYS[block.kind] || 'Good to know'}</span></p>
  ${block.title && html`<h3><${Md} inline src=${block.title} /></h3>`}<${Md} src=${block.md} />
</aside>`);

// What differs by computer: his own is open, and the page remembers which that is. Where the terminal is the app's own,
// the app knows the computer (work.system), and the others are not shown.
function Systems({ block, work }) {
  const { state } = useStore();
  const mine = work?.system || mySystem(state.settings);
  const cur = variantFor(block, mine);
  const pick = (v) => { if (!covers(v.system, mine)) setSetting('system', LEARNER_SYSTEMS.find((m) => covers(v.system, m)) || mine); };
  const move = (e, i) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const list = e.currentTarget.parentElement;
    const next = (i + d + block.variants.length) % block.variants.length;
    pick(block.variants[next]);
    requestAnimationFrame(() => list.children[next]?.focus());
  };
  return html`<figure class="d-block d-systems">
    ${block.title && html`<figcaption><${Md} inline src=${block.title} /></figcaption>`}
    ${!work?.system && html`<div class="d-system-list" role="tablist" aria-label="Your computer">${block.variants.map((v, i) => html`<button type="button" key=${v.system} class="d-system" role="tab" aria-selected=${v === cur} tabindex=${v === cur ? 0 : -1} data-system=${v.system} onClick=${() => pick(v)} onKeyDown=${(e) => move(e, i)}>${SYSTEMS[v.system] || v.system}</button>`)}</div>`}
    ${cur && html`<div class="d-system-says" role=${work?.system ? undefined : 'tabpanel'}>${cur.md && html`<${Prose} block=${cur} />`}<${Blocks} list=${cur.blocks || []} work=${work} /></div>`}
  </figure>`;
}

// A problem solved step by step, all of it to read: the reason stands beside each step.
const Worked = ({ block }) => html`<section class="d-block d-worked">
  <h3><${Md} inline src=${block.title} /></h3><${Md} src=${block.problem_md} />
  <ol>${block.steps.map((s, i) => html`<li key=${i}><${Md} src=${s.md} />${s.why_md && html`<p class="d-why"><${Md} inline src=${s.why_md} /></p>`}</li>`)}</ol>
  <div class="d-verdict" data-is="ok"><${Mark} is="ok" /><p><${Md} inline src=${block.answer_md} /></p></div>
</section>`;

// His own answers from earlier screens. rows: [{ id, label, text, where }]
const Carried = ({ block, rows = [] }) => html`<section class="d-block d-carried" data-testid="carried">
  <h3>${block.title || 'What you answered'}</h3>
  <dl>${rows.map((r) => html`<div key=${r.id}><dt>${r.label}</dt><dd>${r.text ?? html`<span class="d-soft">Not answered yet (“${r.where}”).</span>`}</dd></div>`)}</dl>
</section>`;

const Maths = ({ block }) => html`<div class="d-block d-maths"><${Md} src=${`$$${block.tex}$$`} />${block.explain_md && html`<${Md} src=${block.explain_md} />`}
  ${block.parts && html`<dl>${block.parts.map((p) => html`<div key=${p.symbol}><dt>${p.symbol}</dt><dd>${p.means}</dd></div>`)}</dl>`}</div>`;

// A kind this page does not know yet. Its words are never lost: they stand in a drawn box, so a lesson that is ahead of
// the page can still be read, and nobody can miss that a part has to be made.
const textOf = (x) => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(textOf) : x && typeof x === 'object' ? Object.entries(x).filter(([k]) => /^(md|title|text|label|code|items|rows|head|.*_md)$/.test(k)).flatMap(([, v]) => textOf(v)) : []);
const Unknown = ({ block }) => html`<div class="d-block d-unknown" data-kind=${block.type}>${textOf(block).map((t) => html`<${Md} src=${t} />`)}</div>`;

export const BLOCKS = { prose: Prose, code: Code, steps: Steps, table: Table, compare: Compare, callout: Callout, systems: Systems, worked_example: Worked, carried: Carried, math: Maths, diagram: Small, round: Round, 'round-review': RoundReview, paper: Paper };
// A block that waits for the screen's question shows its name until then. (A round waits at its buttons: round.js.)
export const Block = (props) => {
  const Shape = BLOCKS[props.block.type] || Unknown;
  const shape = html`<${Shape} ...${props} />`;
  return props.block.opens && props.block.type !== 'round' ? html`<${Opens} part=${props.block} name=${props.block.title}>${shape}</${Opens}>` : shape;
};

// Blocks one after another. A code block has to know its neighbours: a print hangs on the program that printed it.
export const Blocks = ({ list, work }) => list.map((b, i) => html`<${Block} key=${i} block=${b} work=${work} role=${b.type === 'code' ? blockKind(list, i) : undefined} joins=${joinsAbove(list, i)} />`);

// The blocks of a screen that stand among its words, each in the wrapper that notes, Ask Diya and the marker pen read.
// more(x): what a block gets from the page (ticks, his answers, whether it is open).
export function ScreenBlocks({ blocks, beside, ctx, more }) {
  const list = blocks.map((x) => x.block);
  return blocks.map((x, i) => (beside(x.block) ? null : html`<${Item} key=${x.id} id=${x.id} ...${ctx}><${Block} block=${x.block} role=${x.block.type === 'code' ? blockKind(list, i) : undefined} joins=${joinsAbove(list, i)} ...${more?.(x)} /></${Item}>`));
}

// A key among the words that becomes his next move (he has chosen, he has written) comes into view, no further than it
// must. Going from one lit key to the next moves nothing: there is something to read before it.
export function useKeyInView(box) {
  const had = useRef({});
  useEffect(() => {
    const el = box.current?.querySelector('.d-key[data-lit]');
    const title = box.current?.querySelector('h1')?.textContent;
    const before = had.current;
    had.current = { lit: !!el, title };
    if (!el || before.lit !== false || before.title !== title) return; // (another page opens at its top)
    const by = el.getBoundingClientRect().bottom + 34 - box.current.getBoundingClientRect().bottom;
    if (by > 0) box.current.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

// The panel: what is read, and under it Back (or what stands in its place: left) and the way on. onward: { words, href | onClick }
// top: a row of tabs over them. under: a row of its own between the words and the way on. kicker: a word over the title. titleIs: 'question', when the title is one. asked: his next move is the question itself (the guide stands at the title)
export function Words({ children, title, titleIs, kicker, top, back, onward, lit, asked, left, askable = true, under, box: given, testid = 'desk-words', beat, label = 'The lesson', ways = 'Screens' }) {
  const own = useRef();
  const box = given || own;
  useKeyInView(box);
  return html`<${Surface} name="words" aria-label=${label}>${top}
    <div class="d-read" ref=${box} tabindex="-1" data-testid=${testid} data-askable=${on(askable)} data-diagram-scope data-beat=${beat?.id} data-beat-title=${beat?.title}>
      ${kicker && html`<p class="d-kicker">${kicker}</p>`}<h1 data-place=${asked && titleIs !== 'none' ? 'guess' : undefined} data-is=${titleIs}>${title}</h1>${children}
    </div>${under}
    <nav class="d-foot" aria-label=${ways}><i class="d-way-on" data-extra aria-hidden="true"></i>
      ${left ?? (typeof back === 'function' ? html`<button type="button" class="d-quiet d-back" data-testid="desk-back" onClick=${back}><${Ic} n="left" />Back</button>`
      : html`<a class="d-quiet d-back" href=${back || undefined} aria-disabled=${back ? undefined : 'true'} data-testid="desk-back"><${Ic} n="left" />Back</a>`)}
      <${Key} name="onward" href=${onward.href} onClick=${onward.onClick} after=${onward.sign || 'right'} lit=${lit} place="next" disabled=${onward.no} data-testid=${onward.testid || 'desk-next'}>${onward.words}</${Key}>
    </nav>
  </${Surface}>`;
}
