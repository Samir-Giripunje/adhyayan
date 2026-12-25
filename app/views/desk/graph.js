// The graph tool: nodes and the arrows between them, to be walked one step at a time. The way walked is lit, what can be
// reached next invites, and each node is a button (Tab and Enter, or a press). The layout is app/core/graph-layout.js; the
// colours are each look's (desk.css).
import { html, useMemo, useRef, useState } from '../../lib.js';
import { on } from '../../looks/kit.js';
import { layoutGraph, nextFrom, walkOn, walked, NAME_PX } from '../../core/graph-layout.js';
import { measure, useFonts } from '../diagram.js';
import { useRoom } from './small.js';

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function GraphWalk({ block, onState }) {
  const spec = block.params || {};
  const directed = !!spec.directed;
  const box = useRef();
  const room = useRoom(box);
  const fonts = useFonts();
  const L = useMemo(() => layoutGraph(spec, { w: room.w, h: room.h, measure: fonts ? (s) => measure(s, { size: NAME_PX, weight: 650 }) : undefined }), [block, Math.round(room.w / 4), Math.round(room.h / 4), fonts]);
  const [walk, setWalk] = useState([]);
  const [seen, setSeen] = useState(() => new Set());
  const at = walk.length ? walk[walk.length - 1] : -1;
  const next = nextFrom(L, at, directed);
  const go = (i) => {
    const s = new Set([...seen, i]);
    setWalk(walkOn(L, walk, i, directed));
    setSeen(s);
    onState({ selected: i, visited: s.size });
  };
  const key = (i) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i); } };
  const name = (i) => L.nodes[i].label;
  const reach = [...next].map(name);
  const says = at < 0 ? 'Start anywhere: press a name.' : reach.length ? `On ${name(at)}. ${directed ? 'Its arrows lead to' : 'It is linked to'} ${list(reach)}.` : `On ${name(at)}. No arrow leads on from here.`;
  const isOn = (e) => walked(walk, e, directed);
  const open = (e) => at >= 0 && (e.from === at || (!directed && e.to === at));
  // the arrows of the way and of the next step lie over the others
  const order = [...L.edges].sort((a, b) => (isOn(a) ? 2 : open(a) ? 1 : 0) - (isOn(b) ? 2 : open(b) ? 1 : 0));
  return html`<div class="d-walk" ref=${box} data-testid="desk-walk">${room.w > 0 && html`<svg viewBox=${`0 0 ${L.w} ${L.h}`} width=${L.w} height=${L.h} role="group" aria-label=${block.alt} data-begun=${on(at >= 0)}>
      ${order.map((e) => html`<g class="d-walk-edge" key=${`${e.from}>${e.to}`} data-edge=${`${e.from}>${e.to}`} data-is=${isOn(e) ? 'walked' : open(e) ? 'next' : undefined}><path d=${e.d} />${e.head && html`<polygon points=${e.head} />`}</g>`)}
      ${L.nodes.map((n, i) => html`<g class="d-walk-node" key=${n.id} role="button" tabindex="0" data-node=${n.id} data-is=${i === at ? 'here' : next.has(i) && at >= 0 ? 'next' : walk.includes(i) ? 'walked' : seen.has(i) ? 'seen' : undefined}
          aria-label=${`${n.label}${i === at ? ', you are here' : next.has(i) && at >= 0 ? ', can be reached next' : ''}`} aria-pressed=${i === at} onClick=${() => go(i)} onKeyDown=${key(i)}>
        <rect class="d-walk-halo" x=${n.x - n.w / 2 - 7} y=${n.y - n.h / 2 - 7} width=${n.w + 14} height=${n.h + 14} rx=${n.h / 2 + 7} />
        <rect class="d-walk-box" x=${n.x - n.w / 2} y=${n.y - n.h / 2} width=${n.w} height=${n.h} rx=${n.h / 2} />
        <text class="d-walk-name" x=${n.x} y=${n.y + 5.5} text-anchor="middle">${n.label}</text></g>`)}
    </svg>`}</div>
    <p class="d-tool-sum d-walk-says" aria-live="polite"><span>${says}</span> <span class="d-walk-count">${seen.size} of ${L.nodes.length} visited</span>
      <button type="button" class="d-quiet" disabled=${!walk.length} data-testid="desk-walk-again" onClick=${() => setWalk([])}>Start the way again</button></p>`;
}
