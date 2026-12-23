// The left side: the lesson's own words, block by block. A new kind of block is one entry in BLOCKS and one drawn shape
// in each look's sheet (app/looks/README.md says how; tests/smoke/desk.test.js fails when a shape is missing).
import { html, Md, useMemo, cx } from '../../lib.js';
import { Ic, Key, Surface, on, useLook } from '../../looks/kit.js';
import { pyLines } from '../../core/codehtml.js';
import { kindOf } from '../../core/codekind.js';

const Prose = ({ block }) => html`<${Md} class="d-block d-prose" src=${block.md} />`;

function Code({ block }) {
  const python = kindOf(block)?.kind === 'python' || block.lang === 'python';
  const lines = useMemo(() => (python ? pyLines(block.code) : null), [block]);
  return html`<figure class="d-block d-code" data-kind=${python ? 'python' : 'text'}>
    <pre><code class="cm-s-dark cm-s-desk" dangerouslySetInnerHTML=${lines ? { __html: lines.join('\n') } : undefined}>${lines ? undefined : block.code}</code></pre>
    ${block.caption_md && html`<figcaption><${Md} inline src=${block.caption_md} /></figcaption>`}
  </figure>`;
}

// ticks: true, false, or null for a step nothing can check (app/core/move.js)
const Steps = ({ block, ticks }) => html`<ol class="d-block d-steps" data-testid="desk-steps">
  ${block.items.map((s, i) => html`<li key=${i} data-done=${on(ticks[i])}><${Md} inline src=${s.md} /></li>`)}
</ol>`;

const Table = ({ block }) => html`<div class="d-block d-table"><table>
  ${block.head && html`<thead><tr>${block.head.map((c) => html`<th><${Md} inline src=${c} /></th>`)}</tr></thead>`}
  <tbody>${block.rows.map((r) => html`<tr>${r.map((c) => html`<td><${Md} inline src=${String(c)} /></td>`)}</tr>`)}</tbody>
</table></div>`;

// A kind this page does not know yet. Its words are never lost: they stand in a drawn box, so a lesson that is ahead of
// the page can still be read, and nobody can miss that a part has to be made.
const textOf = (x) => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(textOf) : x && typeof x === 'object' ? Object.entries(x).filter(([k]) => /^(md|title|text|label|code|items|rows|head|.*_md)$/.test(k)).flatMap(([, v]) => textOf(v)) : []);
const Unknown = ({ block }) => html`<div class="d-block d-unknown" data-kind=${block.type}>${textOf(block).map((t) => html`<${Md} src=${t} />`)}</div>`;

export const BLOCKS = { prose: Prose, code: Code, steps: Steps, table: Table };
export const Block = (props) => { const Shape = BLOCKS[props.block.type] || Unknown; return html`<${Shape} ...${props} />`; };

// A question before the run. Open: choose. Answered and run: what he said, in one line, so he can compare.
export function Guess({ turn, picked, onPick, closed, asked }) {
  const { options } = turn.spec;
  const mine = options.find((o) => o.id === picked);
  if (closed) {
    return html`<div class="d-block d-guess" data-closed data-testid="desk-guess">
      <h2><${Md} inline src=${turn.prompt_md} /></h2>
      <p>${mine ? html`<span class="d-soft">You guessed:</span> <${Md} inline src=${mine.md} />` : 'You ran it without a guess.'}</p>
    </div>`;
  }
  return html`<div class="d-block d-guess" data-asked=${on(asked)} data-testid="desk-guess">
    <h2 data-place="guess"><${Md} inline src=${turn.prompt_md} /></h2>
    <div role="radiogroup" aria-label="Your guess">
      ${options.map((o) => html`<button type="button" key=${o.id} class="d-option" role="radio" aria-checked=${o.id === picked} onClick=${() => onPick(o.id)}><${Md} inline src=${o.md} /></button>`)}
    </div>
    ${mine && html`<p class="d-guess-said"><${Md} inline src=${mine.why_md} /></p>`}
  </div>`;
}

// screen: a screen of a lesson. ticks, picked, …: what the page knows. shown: the words that come after the answer.
export function Words({ screen, ticks, picked, onPick, ran, asked, shown, lit, back, onward }) {
  const look = useLook();
  const blocks = (screen.blocks || []).filter((b) => b.type !== 'code_cell');
  return html`<${Surface} name="words" aria-label="The lesson">
    <div class="d-read" tabindex="-1" data-testid="desk-words">
      <h1>${screen.title}</h1>
      ${screen.md && html`<${Prose} block=${screen} />`}
      ${blocks.map((b, i) => html`<${Block} key=${b.id || i} block=${b} ticks=${ticks} />`)}
      ${screen.turn && html`<${Guess} turn=${screen.turn} picked=${picked} onPick=${onPick} closed=${ran} asked=${asked} />`}
      ${shown && html`<div class="d-block d-after" data-testid="desk-after"><${Md} src=${screen.after_md} /></div>`}
    </div>
    <nav class="d-foot" aria-label="Screens">
      <a class="d-quiet d-back" href=${back} aria-disabled=${back ? undefined : 'true'}><${Ic} n="left" />Back</a>
      <${Key} name="onward" href=${onward.href} after="right" lit=${lit === 'next'} place="next" data-testid="desk-next">${onward.title ? look.voice.next(onward.title) : look.voice.end}</${Key}>
    </nav>
  </${Surface}>`;
}
export { cx };
