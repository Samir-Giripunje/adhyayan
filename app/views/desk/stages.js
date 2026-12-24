// Steps as cards, one open at a time: a unit's project (project.js) and a lesson screen that is worked on in files and a
// terminal (work-screen.js). He says himself when a step is done; what is done folds, and its card keeps the tick.
import { html, Md } from '../../lib.js';
import { Ic, Key, on } from '../../looks/kit.js';

// steps: [{ title, group }] · body(i): what stands in the open card · lit: is its key his next move · name: for the tests
export function Stages({ steps, done, open, onOpen, onDone, lit, body, name }) {
  return html`<ol class="d-block d-stages" data-testid=${`${name}-steps`}>${steps.map((s, i) => html`
    ${s.group && html`<li class="d-stage-group" key=${`g${i}`}><h2><${Md} inline src=${s.group} /></h2></li>`}
    <li class="d-stage" key=${i} data-is=${done[i] ? 'done' : undefined} data-open=${on(open === i)} data-testid=${`${name}-step-${i + 1}`} style=${`--i:${i}`}>
      <h3><button type="button" class="d-stage-head" aria-expanded=${open === i} onClick=${() => onOpen(open === i ? null : i)}><b class="d-stage-no"><span>${i + 1}</span></b><span class="d-stage-title"><${Md} inline src=${s.title} /></span>${done[i] && html`<span class="sr-only">, done</span>`}</button></h3>
      ${open === i && html`<div class="d-stage-body">${body(i)}
        <div class="d-ways">${done[i] ? html`<button type="button" class="d-quiet" data-testid=${`${name}-step-open`} onClick=${() => onDone(i, false)}><${Ic} n="undo" />I am not done with it after all</button>`
          : html`<${Key} name="hand" lit=${lit} place="answer" data-testid=${`${name}-step-done`} onClick=${() => onDone(i, true)}>This step is done</${Key}>`}</div></div>`}
    </li>`)}</ol>`;
}

// The step that comes next is brought to the top of the words, in one go with the card that closes.
export const bringStep = (box, el, room = 90) => { if (el && box) box.scrollBy({ top: Math.min(el.getBoundingClientRect().top - box.getBoundingClientRect().top - room, 1e4), behavior: 'smooth' }); };
