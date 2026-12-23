// The plain views: what a look shows for a part it has not drawn itself, outside the pages (which every look draws,
// app/views/pages): the room beside a lesson's last screen as the plain building, and no guide, no sign.
import { html } from '../../lib.js';
import { useCourseStory } from '../data.js';
import { Building } from './building.js';

export function Nook({ courseId }) {
  const view = useCourseStory(courseId);
  return html`<div class="hs-nook"><${Building} story=${view.story} /></div>`;
}

// A look without a light of its own has no lamp and no sign.
export function Diya() { return null; }
export function Sign() { return null; }
export function Defs() { return null; }
