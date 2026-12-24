// The House's world when a lesson is done: he is back in the room, the lamp of the lesson just done comes on, and his
// own report.py is beside it when there is one. The words are the shared page's (app/views/pages/finished.js).
import { html } from '../../lib.js';
import { roomLamps } from '../../core/house.js';
import { pyLines } from '../../core/codehtml.js';
import { RoomScene } from './room.js';
import { ROOMS } from './art.js';
import { drawable } from './home.js';
import { Defs } from './common.js';

export function FinishedWorld({ view, unit, say, file, th }) {
  const art = drawable(view.courseId, view.story) ? ROOMS[unit.n] : null;
  const after = art ? roomLamps(unit, art.lamps.length) : [];
  const before = art && !say.extra && (say.lit || say.half) ? after.map((v, k) => (art.lamps.length === unit.lessons.length + 2 ? (k === say.i ? 0 : v) : Math.max(0, v - 1 / art.lamps.length))) : after;
  return html`<${Defs} />
    ${art && html`<${RoomScene} n=${unit.n} lamps=${before} th=${th} over=${!say.extra && (say.lit || say.half) ? after : null} delay=${300} />`}
    ${art && file != null && html`<aside class="lk-panel hs-mine-file" aria-label="Your report.py"><div class="lk-face"><div class="lk-head"><b>report.py</b></div>
      <ol class="hs-lines lk-scroll">${pyLines(file.replace(/\n$/, '')).map((l, k) => html`<li key=${k}><code class="cm-s-read" dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol></div></aside>`}`;
}
