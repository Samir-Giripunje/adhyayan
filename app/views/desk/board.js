// The right side of a screen, a question or a test question that has no program and no picture: what it is about, large
// enough to work with. What goes there is decided in app/core/board.js. The words on the left keep a small way to each
// piece where it was taken out (Told); several pieces have numbers, and the one he reads about comes into view.
import { html, Md, useRef, useState, useEffect, useLayoutEffect, useMemo, question } from '../../lib.js';
import { settler } from '../../core/settle.js';
import { Ic, Scene, Surface, on } from '../../looks/kit.js';
import { quietMotion } from '../../motion.js';
import { boardOf, boardOfItem } from '../../core/board.js';
import { Item } from './item.js';
import { Block } from './words.js';

export const useBoard = (entries, deps, stand = false) => useMemo(() => boardOf(entries.filter(Boolean), { stand }), deps);
export const useItemBoard = (item, md, code, taken) => useMemo(() => boardOfItem(item, md, code, taken), [item, md, code, taken]);

const show = (n) => {
  const piece = document.querySelector(`.d-piece[data-no="${n || 1}"]`);
  piece?.scrollIntoView({ block: 'nearest', behavior: quietMotion() ? 'auto' : 'smooth' });
  piece?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 500 });
};

// One block in the wrapper that notes, Ask Diya and the marker pen read. A text that was cut in parts keeps one id.
const Held = ({ x, ctx, children }) => (ctx && !x.part ? html`<${Item} id=${x.id} ...${ctx}>${children}</${Item}>` : html`<div class="block-wrap">${children}</div>`);
const drawn = (x, more) => html`<${Block} block=${x.block} role=${x.role} joins=${x.joins} ...${more?.(x)} />`;

// The words that stay on the left.
export const Told = ({ board, ctx, more }) => board.words.map((x, i) => (x.piece
  ? html`<p key=${`p${i}`} class="d-block d-way-over"><button type="button" class="d-over" data-no=${x.piece.n || 1} data-testid="desk-over" aria-label=${`${x.piece.name}, on the right`} onClick=${() => show(x.piece.n)}>${x.piece.n && !x.piece.own && html`<b>${x.piece.n}</b>`}<span>${x.piece.name}, on the right</span><${Ic} n="right" /></button></p>`
  : html`<${Held} key=${`${x.id}/${x.part ?? ''}`} x=${x} ctx=${ctx}>${drawn(x, more)}</${Held}>`));

// Room left under a short board, or a short question, is a look's to use (data-spare, as under a short result: stage.js).
export function useShort(desk, box, deps) {
  useLayoutEffect(() => {
    // (a look may draw a short one larger: it stays short until the room is really gone; under 180 px a strip would cut its
    // picture in half, so nothing is shown there)
    const settle = settler({ best: () => false }); // what a look draws there may change the board's height
    const look = () => { const el = desk.current, had = el.hasAttribute('data-spare'); el.toggleAttribute('data-spare', settle(had, el.clientHeight - box.current.firstElementChild.getBoundingClientRect().height > (had ? 180 : 220), question())); };
    const sized = new ResizeObserver(look);
    sized.observe(desk.current);
    sized.observe(box.current.firstElementChild);
    look();
    return () => sized.disconnect();
  }, deps);
}

// What stands on the desk has its name over it, as a file or a picture has. Several: a press brings one into view.
export const Names = ({ list, at }) => html`<div class="d-name-row" data-extra>${list.map((x, i) => (list.length > 1
  ? html`<button type="button" key=${i} class="d-named" data-is=${x.is === 'python' ? 'python' : undefined} data-front=${on(String(i + 1) === at)} data-testid="desk-named" onClick=${() => show(i + 1)}><${Md} inline src=${x.name} /></button>`
  : html`<p key=${i} class="d-named" data-is=${x.is === 'python' ? 'python' : undefined} data-front><${Md} inline src=${x.name} /></p>`))}</div>`;

// The pieces, one under the other. beat, askable: as the words have them, so that what is marked here can be asked about.
// scene: what a look draws in the room that is left under a short board
// head: a line over them, when they come from another screen
export function Board({ board, ctx, more, askable, scene, head }) {
  const { pieces } = board;
  const box = useRef();
  const [front, setFront] = useState('1');
  // he reads on: the piece his words have come to is in view
  useEffect(() => {
    const words = box.current.closest('.d-page')?.querySelector('.d-read');
    if (!words || pieces.length < 2) return undefined;
    let at = null;
    const look = () => {
      const line = words.getBoundingClientRect();
      const end = words.scrollTop + words.clientHeight >= words.scrollHeight - 4;
      const past = [...words.querySelectorAll('.d-over')].filter((el) => end || el.getBoundingClientRect().top < line.top + line.height * 0.5).at(-1)?.dataset.no || '1';
      if (at !== null && at !== past) box.current.querySelector(`.d-piece[data-no="${past}"]`)?.scrollIntoView({ block: 'nearest', behavior: quietMotion() ? 'auto' : 'smooth' });
      at = past;
      setFront(past);
    };
    look();
    words.addEventListener('scroll', look, { passive: true });
    return () => words.removeEventListener('scroll', look);
  }, [board]);
  const desk = useRef();
  useShort(desk, box, [board]);
  // two whole programs that came one right after the other are two files: drawn as equals, each under its own name
  const files = pieces.length === 1 && pieces[0].parts.filter((x) => x.block.type === 'code' && x.role?.name && x.role.kind === 'python' && !x.joins).length > 1;
  return html`<div class="d-desk" data-shows="board" data-piece=${pieces.length > 1 ? 'several' : files ? 'files' : pieces[0].is} ref=${desk}>
    <${Surface} name="board" aria-label=${pieces.map((p) => p.name).join(', ')}>${!files && html`<${Names} list=${pieces.map((p) => ({ name: p.title || p.name, is: p.is }))} at=${front} />`}${head}
      <div class="d-pieces" ref=${box} tabindex="0" data-testid="desk-board" data-askable=${on(askable)} data-beat=${ctx?.beat?.id} data-beat-title=${ctx?.beat?.title}><div>
        ${pieces.map((p, i) => html`<section key=${i} class="d-piece" data-no=${i + 1} aria-label=${p.name}>${p.own ? html`<b class="d-piece-name" aria-hidden="true">${p.name}</b>` : p.n && html`<b class="d-piece-no" aria-hidden="true">${p.n}</b>`}
          ${p.parts.map((x, k) => html`<${Held} key=${k} x=${x} ctx=${ctx}>${drawn(x, (y) => ({ ...more?.(y), opened: true }))}</${Held}>`)}</section>`)}
      </div></div></${Surface}>
    ${scene && html`<${Scene} of="rest" ...${scene} />`}
  </div>`;
}
