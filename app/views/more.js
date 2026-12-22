// Two quiet lines about lessons that are not all there yet: how many more are being written (with a way to ask for
// them on this computer), and the mark on a lesson that is only a short version so far.
import { html } from '../lib.js';
import { useGenerate, stateOf, GenNote } from './generate.js';
import { Button, Tag } from './kit.js';

export const ShortTag = () => html`<${Tag} class="short-tag" data-testid="short-version">Short version for now</${Tag}>`;

export function MoreLine({ courseId, unit = null, ids, lessons, whole = false }) {
  const { note, asking, ask } = useGenerate(courseId);
  if (!ids.length) return null;
  const states = ids.map((id) => stateOf(lessons, id));
  const open = states.some((s) => s === 'none' || s === 'failed');
  const busy = states.some((s) => s === 'writing' || s === 'queued');
  const paused = !busy && states.includes('paused');
  const failed = !busy && states.includes('failed');
  const count = ids.length === 1 ? '1 more lesson is' : `${ids.length} more lessons are`;
  const where = whole ? ' for later in this course' : '';
  return html`<p class="more-line" data-testid="more-line" data-unit=${unit || ''} data-states=${states.join(' ')}>
    <span>${count} being written${where}.</span>
    ${paused && html`<span role="status">Writing is paused. It will continue when your limit resets.</span>`}
    ${failed && html`<span role="status">Writing didn’t work last time.</span>`}
    ${busy && html`<span role="status"><span class="build-dot" aria-hidden="true"></span> Writing now…</span>`}
    ${open && html`<${Button} variant="quiet" class="small gen-unit" data-testid="generate-unit" disabled=${asking} onClick=${() => ask({ ...(unit ? { unit } : { topics: ids }), ...(states.includes('failed') ? { retry: true } : {}) })}>${failed ? 'Try again' : ids.length === 1 ? 'Write it now' : 'Write them now'}</${Button}>`}
    <${GenNote} note=${note} />
  </p>`;
}
