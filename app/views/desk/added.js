// An explanation Diya wrote for him, because he asked: it stands in the lesson under the words he asked about. He can take
// it out, and put it back. It may end with one question of its own, to see whether it helped.
import { html, Md, useRef, useState } from '../../lib.js';
import { useStore, emit } from '../../store.js';
import { Ic } from '../../looks/kit.js';
import { pickOf } from '../../core/desk-layout.js';
import { Body } from '../diagram.js';
import { useRoom } from './picture.js';
import { Question } from './question.js';

function Small({ block }) {
  const box = useRef();
  const room = useRoom(box);
  return html`<div class="d-drawing d-small-drawing" ref=${box} data-testid="desk-added-picture">${room.w > 0 && html`<${Body} block=${block} at=${-1} width=${room.w} room=${{ w: room.w, h: 420 }} />`}</div>`;
}

export function Added({ br, topic, layer }) {
  const { derived } = useStore();
  const b = br.block;
  const [rec, setRec] = useState(null);
  const doubt = derived.doubts.find((d) => d.id === br.doubt);
  if (br.status === 'reverted') return html`<p class="d-block d-added" data-is="out" data-bridge=${b.id}>You took out “${b.title}”. <button type="button" class="d-link" data-testid="added-back" onClick=${() => emit('bridge_reapplied', { id: b.id, topic: topic.id })}>Put it back</button></p>`;
  const ask = b.verify && pickOf(b.verify, `${b.id}-ask`);
  const answer = (r) => {
    if (!rec || rec.s === 'idle') if (r.s === 'right' || r.s === 'wrong') emit('bridge_verify', { id: b.id, correct: r.s === 'right', kcs: b.verify.kcs, misconception: b.verify.options.find((o) => [r.v].flat().includes(o.id))?.misconception, topic: topic.id, layer });
    setRec(r);
  };
  return html`<aside class="d-block d-added flash-in" data-bridge=${b.id} data-testid="desk-added">
    <p class="d-callout-name"><${Ic} n="lamp" /><span>${doubt?.text ? html`Because you asked: “${doubt.text.slice(0, 90)}”` : 'Added for you'}</span>
      <button type="button" class="d-quiet" data-testid="added-out" onClick=${() => emit('bridge_reverted', { id: b.id, topic: topic.id })}>Take it out</button></p>
    <h3>${b.title}</h3><${Md} src=${b.md} />
    ${b.diagram && html`<${Small} block=${b.diagram} />`}
    ${ask && html`<${Question} block=${ask.block} rec=${rec} onChange=${answer} />`}
    ${b.provenance?.agent && html`<p class="d-soft d-by">Written by ${b.provenance.agent}</p>`}
    ${br.verified === false && html`<p class="d-soft">This did not settle it yet. Ask Diya once more, and she begins further back.</p>`}
  </aside>`;
}
