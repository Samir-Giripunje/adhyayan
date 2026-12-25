// The right side for something that is shown again, or shown in passing: the picture, the tool or the table of an earlier
// screen, or what belongs to a text he opened. It works as it did there; nothing in it is his next move.
// entries: [{ id, block }]. from: { title, href, back } the screen it comes from, said over it in plain words.
import { html, useMemo, useState } from '../../lib.js';
import { deskOf } from '../../core/stops.js';
import { Ic, Surface } from '../../looks/kit.js';
import { AllOpen } from '../../opens.js';
import { Block } from './words.js';
import { Board, useBoard } from './board.js';
import { Picture } from './picture.js';
import { Tool, useTried } from './tool.js';

export const From = ({ from }) => html`<p class="d-from" data-testid="desk-from"><${Ic} n="left" /><span>${from.back === 1 ? 'From the last screen' : `From ${from.back} screens back`}: <a class="d-link" href=${from.href}>${from.title}</a></span></p>`;

// A picture from an earlier screen is something to look back at: it stands finished, every message readable, and can be
// walked through again. Its steps, questions and pauses were that screen's, and what is done here is not kept there.
function Finished({ block, les, children }) {
  const finished = useMemo(() => ({ ...block, start: undefined, pauses: undefined }), [block]);
  const [state, setState] = useState(() => { const fault = block.id && les.pic(block)?.fault; return fault ? { fault } : null; });
  return html`<${Picture} block=${finished} state=${state} onState=${setState} again>${children}</${Picture}>`;
}

export const Showing = (props) => html`<${AllOpen}><${Again} ...${props} /></${AllOpen}>`;

function Again({ entries, from, les, topic, ctx, sample, scene }) {
  const thing = deskOf({ blocks: entries.map((x) => x.block) }).find((x) => x.kind === 'picture' || x.kind === 'tool');
  const board = useBoard(thing ? [] : entries, [entries]);
  const tried = useTried(topic, sample);
  const head = from && html`<${From} from=${from} />`;
  if (!thing && board.pieces.length) return html`<${Board} board=${board} ctx=${from ? null : ctx} askable=${!sample} scene=${scene} head=${head} />`;
  if (!thing) return html`<div class="d-desk" data-shows="board"><${Surface} name="board"><div class="d-pieces"><div>${entries.map((x) => html`<${Block} key=${x.id} block=${x.block} />`)}</div></div></${Surface}></div>`;
  return html`<div class="d-desk" data-shows=${thing.kind} data-again>${thing.kind === 'picture'
    ? (from ? html`<${Finished} key=${thing.block.id} block=${thing.block} les=${les}>${head}</${Finished}>`
      : html`<${Picture} block=${thing.block} state=${thing.block.id && les.pic(thing.block)} onState=${(x) => les.setPic(thing.block, x)}>${head}</${Picture}>`)
    : html`<${Tool} block=${thing.block} tried=${tried} again=${!!from}>${head}</${Tool}>`}</div>`;
}
