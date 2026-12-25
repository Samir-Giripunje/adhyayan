// The right side of a screen that asks something and has nothing else to work with: the question itself, large enough to
// think at. What the words say stays in sight beside it, and what comes after his answer stands under it.
// A number to work out gets a pad: a sum on a line, and what it comes to beside it. Nobody looks at what is on it.
import { html, useRef, useMemo } from '../../lib.js';
import { Scene, Surface, on } from '../../looks/kit.js';
import { padValues, padSay } from '../../core/pad.js';
import { useShort, Names } from './board.js';
import { useKeyInView } from './words.js';

const ROWS = 3;
export function Pad({ text, onText, onTake }) {
  const values = useMemo(() => padValues(text), [text]);
  const rows = Math.max(ROWS, text.split('\n').length + 1);
  return html`<p class="d-pad-name"><span>Room to work it out</span><span class="d-soft">a sum on each line, like 2,100 × 60</span></p>
    <div class="d-pad" data-testid="desk-pad" style=${`--rows:${rows}`}>
      <textarea rows=${rows} spellcheck=${false} autocomplete="off" aria-label="Room to work it out: a sum on each line" value=${text} onInput=${(e) => onText(e.target.value)}></textarea>
      <ol>${values.map((v, i) => html`<li key=${i}>${v != null && html`<button type="button" class="d-pad-sum" disabled=${!onTake} title=${onTake ? 'Use it as the answer' : undefined} onClick=${() => onTake?.(String(+v.toPrecision(8)))}>${padSay(v)}</button>`}</li>`)}</ol>
    </div>`;
}

export function Asks({ box: given, askable, ctx, scene, form, name = 'The question', earlier, children }) {
  const own = useRef();
  const box = given || own;
  const desk = useRef();
  useShort(desk, box, [children]);
  useKeyInView(box);
  return html`<div class="d-desk" data-shows="asks" ref=${desk}>
    <${Surface} name="asks" data-form=${form} aria-label=${name}><${Names} list=${[{ name, is: 'asks' }]} />
      <div class="d-asks-box" ref=${box} data-testid="desk-asks" data-askable=${on(askable)} data-beat=${ctx?.beat?.id} data-beat-title=${ctx?.beat?.title}><div>${children}${earlier}</div></div>
    </${Surface}>
    ${scene && html`<${Scene} of="rest" ...${scene} />`}
  </div>`;
}
