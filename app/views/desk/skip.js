// "Know this already?": a screen that builds up something many learners know offers one question about it. Right, and
// there is a way on to the screen where the new part begins. Until it is wanted it is one quiet line.
import { html, useState } from '../../lib.js';
import { Ic } from '../../looks/kit.js';
import { Question } from './question.js';
import { Item } from './item.js';

export function Skip({ s, L, les, ctx, hrefOf }) {
  const rec = les.skip(s);
  const [open, setOpen] = useState(!!rec);
  const { block, id, to, label } = s.skip;
  const goal = L.steps.find((x) => x.id === to);
  if (!goal || goal.i <= s.i || (les.isDone(s) && !rec)) return null;
  if (!open) return html`<p class="d-block d-know"><button type="button" class="d-quiet" data-testid="desk-skip" onClick=${() => setOpen(true)}>${label || 'Know this already? Check and skip ahead'}<${Ic} n="down" /></button></p>`;
  const slow = rec && (rec.s === 'shown' || (rec.s === 'wrong' && rec.n >= 2));
  return html`<section class="d-block d-know" data-open data-testid="desk-skip-check">
    <${Item} id=${id} ...${ctx}><${Question} block=${block} rec=${rec} onChange=${(r) => les.setSkip(s, r)} /></${Item}>
    ${rec?.s === 'right' && html`<p><a class="d-link" href=${hrefOf(goal)} data-testid="desk-skip-on">Go on to “${goal.title}”<${Ic} n="right" /></a></p>`}
    ${slow && html`<p class="d-soft">Then read on here: the next screens build it up.</p>`}
  </section>`;
}
