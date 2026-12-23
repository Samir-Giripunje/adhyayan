// Wherever the app says a lesson needs one more practice, this is the way to do it.
import { html } from '../lib.js';
import { useStore } from '../store.js';
import { go } from '../learner.js';
import { topicDone } from '../core/next.js';
import { mixable, mixedSat } from '../core/project.js';
import { Button } from './kit.js';

export function PractiseAgain({ courseId, model, ids }) {
  return ids.map((id) => {
    const href = `#/practice/topic/${courseId}/${id}`;
    return html`<${Button} key=${id} size="sm" variant="ghost" data-testid="stand-practise" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>Finish ${model.info[id].title}</${Button}>`;
  });
}

// The unit's mixed practice, reachable from the course page once enough of its lessons are done to have something to mix.
export function MixedLine({ courseId, model, unit }) {
  const { derived } = useStore();
  const u = model.units[unit];
  if (!u?.halfwayAfter || u.route.filter((id) => topicDone(derived.E, id, model.info[id])).length < u.halfwayAfter) return null;
  if (!mixable(model, unit)) return null;
  const sat = mixedSat(model, derived.E, unit);
  return html`<p class="small mixed-line" data-testid="mixed-line"><a href=${`#/practice/halfway/${unit}`}>${sat ? 'Your mixed practice on this unit' : 'Mixed practice on this unit'}</a></p>`;
}
