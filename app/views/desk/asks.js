// The right side of a screen that asks something and has nothing else to work with: the question itself, large enough to
// think at. What the words say stays in sight beside it, and what comes after his answer stands under it.
// A number to work out gets a pad: a sum on a line, and what it comes to beside it. Nobody looks at what is on it.
import { html, useRef, useState, useEffect, useLayoutEffect, useMemo, useMeasured } from '../../lib.js';
import { Scene, Surface, on } from '../../looks/kit.js';
import { padValues, padSay } from '../../core/pad.js';
import { useShort, Names } from './board.js';
import { useKeyInView, Block } from './words.js';
import { From } from './showing.js';
import { AllOpen } from '../../opens.js';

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

// The picture or table of an earlier screen that this one keeps beside it: under the question while both can be seen at
// once, and else a key that opens it over the desk. It is read here, nothing in it is his next move.
function Earlier({ box, entries, from }) {
  const [small, setSmall] = useMeasured(false, { best: () => true }); // by its button it fits any room
  const [open, setOpen] = useState(false);
  const el = useRef(), shut = useRef();
  const room = useRef('');
  useLayoutEffect(() => {
    const desk = el.current.closest('.d-desk');
    // Only the desk's size and the table's own height decide: what comes after his answer may push it down.
    let drawn = 0, next = 0;
    const look = () => {
      const size = `${desk.clientWidth}x${desk.clientHeight}`, h = el.current.offsetHeight;
      if (small) { if (size !== room.current) setSmall(false); return; }
      if (h === drawn && size === room.current) return;
      drawn = h; room.current = size;
      clearTimeout(next); // (a moment later: the desk has then shared out its new height)
      next = setTimeout(() => { if (box.current.scrollHeight > box.current.clientHeight + 2) setSmall(true); }, 120);
    };
    const sized = new ResizeObserver(look);
    sized.observe(el.current);
    sized.observe(desk);
    look();
    return () => { sized.disconnect(); clearTimeout(next); };
  }, [small]);
  useEffect(() => { if (open) shut.current.focus({ preventScroll: true }); }, [open]);
  const what = entries.map((x) => x.block.title).find(Boolean) || from.title;
  const all = html`<${AllOpen}><div class="d-pieces-again">${entries.map((x) => html`<${Block} key=${x.id} block=${x.block} />`)}</div></${AllOpen}>`;
  return html`<div class="d-earlier" ref=${el} data-testid="desk-earlier" data-small=${on(small)}>
    ${small ? html`<button type="button" class="d-quiet" data-testid="desk-earlier-open" onClick=${() => setOpen(true)}>Open “${what}”</button>` : html`<${From} from=${from} />${all}`}
    ${open && html`<div class="d-earlier-over" role="dialog" aria-label=${what} data-testid="desk-earlier-over" onKeyDown=${(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
      <${From} from=${from} />${all}<button type="button" class="d-quiet" ref=${shut} data-testid="desk-earlier-shut" onClick=${() => setOpen(false)}>Back to the question</button></div>`}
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
      <div class="d-asks-box" ref=${box} data-testid="desk-asks" data-askable=${on(askable)} data-beat=${ctx?.beat?.id} data-beat-title=${ctx?.beat?.title}><div>${children}${earlier && html`<${Earlier} key=${earlier.from.href} box=${box} ...${earlier} />`}</div></div>
    </${Surface}>
    ${scene && html`<${Scene} of="rest" ...${scene} />`}
  </div>`;
}
