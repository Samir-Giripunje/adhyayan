// Wherever the app says a lesson needs one more practice, this is the way to do it.
import { html } from '../lib.js';
import { go } from '../learner.js';
import { Button } from './kit.js';

export function PractiseAgain({ courseId, model, ids }) {
  return ids.map((id) => {
    const href = `#/practice/topic/${courseId}/${id}`;
    return html`<${Button} key=${id} size="sm" variant="ghost" data-testid="stand-practise" href=${href} onClick=${(e) => { e.preventDefault(); go(courseId, href); }}>Practise ${model.info[id].title} once more</${Button}>`;
  });
}
