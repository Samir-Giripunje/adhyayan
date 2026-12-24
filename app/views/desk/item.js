// The wrapper every block of a lesson stands in: notes, the marker pen and Ask Diya read it.
import { html, cx, useRef } from '../../lib.js';
import { Added } from './added.js';

// A block in the page: the wrapper the tutor, notes and the selection toolbar know, then its tutor explanations.
export function Item({ id, beat, topic, bridges, children, class: klass }) {
  const index = beat?.blocks.findIndex((x) => x.id === id) ?? -1;
  // one he takes out leaves a line to put it back, as long as he stays here; later it is among his notes (app/views/pages/you.js)
  const seen = useRef(new Set());
  const mine = bridges.filter((b) => b.anchor.block === id && (b.status !== 'reverted' || seen.current.has(b.id)));
  for (const b of mine) seen.current.add(b.id);
  return html`<div class=${cx('block-wrap', klass)} id=${id} data-block-id=${id} data-block-index=${index} data-content>${children}</div>${mine.map((br) => html`<${Added} key=${br.id} br=${br} topic=${topic} layer=${beat?.part} />`)}`;
}
