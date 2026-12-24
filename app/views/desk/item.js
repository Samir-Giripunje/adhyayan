// The wrapper every block of a lesson stands in: notes, the marker pen and Ask Diya read it.
import { html, cx } from '../../lib.js';
import { BridgeBlock } from '../lesson.js';

// A block in the page: the wrapper the tutor, notes and the selection toolbar know, then its tutor explanations.
export function Item({ id, beat, topic, bridges, children, class: klass }) {
  const index = beat?.blocks.findIndex((x) => x.id === id) ?? -1;
  const mine = bridges.filter((b) => b.anchor.block === id && b.status !== 'reverted');
  return html`<div class=${cx('block-wrap', klass)} id=${id} data-block-id=${id} data-block-index=${index} data-content>${children}</div>${mine.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${beat?.part} />`)}`;
}
