// Code at the lesson desk: what design 3, "the program made visible", needs beside its sheet (desk.css).
import { html } from '../../lib.js';
import { Name } from '../kit.js';
import { useMade, FileNow } from './made.js';

// Beside words that are about no program: the learner's own one, as it stands, with what it printed last (made: the file
// this page is about). Before he has written one, or where the page has nothing to do with it: the lesson itself as a program, one line for each screen. Lime runs
// down the lines that are done, and the bead stands at the one he reads.
// near: on a lesson's screen, the file this screen or the one before it works in; null when neither does.
function Beside({ L, at, done, end, made, near }) {
  const found = useMade(near ? { name: near, folder: 'reports' } : made);
  const file = near === null ? null : found;
  if (file === undefined) return null;
  if (file) return html`<${FileNow} file=${file} />`;
  const ran = L.steps.filter((_, i) => done(i)).length;
  const quiet = !L.of && at > 0 && at < L.steps.length - 1; // a screen in the middle: the lesson's own list, not an ending's
  return html`<div class="cd-route" data-quiet=${quiet ? '' : undefined}><p class="d-file-head"><i class="cd-lines"></i><b>${L.name || 'This lesson'}</b><span>${ran ? `${ran} of ${L.steps.length} ${L.say || 'done'}` : `${L.steps.length} ${L.of || 'screens'}`}</span></p>
  <div class="cd-route-in"><ol class="d-lines-of" style=${`--n:${L.steps.length + (end ? 1 : 0)};--at:${Math.min(at, L.steps.length)}`}>
    ${at >= 0 && html`<b></b>`}${L.steps.map((s, i) => html`<li key=${s.key} data-done=${done(i) ? '' : undefined} data-here=${i === at ? '' : undefined} style=${quiet ? `--len:${s.title.length}` : undefined}><span title=${s.title}>${s.title}</span></li>`)}
    ${end && html`<li class="d-ran"><span>${typeof end === 'string' ? end : 'end of the lesson'}</span></li>`}
  </ol></div></div>`;
}

export default {
  id: 'code',
  name: 'Code',

  voice: {
    up: (unit, n) => (n ? `Unit ${n}` : unit),
    next: (title) => html`<span class="d-soft">Next:</span> ${title}`,
    end: 'Finish the lesson',
    endSign: 'tick',
    back: (story, unit) => (unit?.n ? `Back to unit ${unit.n}` : 'Back to the unit'),
    project: () => ({ words: 'Finish the project', sign: 'tick' }),
    idle: 'Press Run, and watch the dot go down your lines. What they print comes here.',
    round: (n, from) => html`back to line ${from}${n ? html` · round <b>${n.toLocaleString('en-US')}</b>` : ', again and again'}`,
    rounds: (n) => (n ? html`stopped in round <b>${n.toLocaleString('en-US')}</b>` : 'stopped while it went round'),
    printedBy: (n) => `L${n}`,
    case: (c) => `Case ${c.n}`,
  },

  // Under a short result: what the names hold now that the program is over, as it is when it stands at >>> afterwards. A
  // program without names has nothing to show there.
  scenes: {
    rest: ({ play, still, L, at, done }) => {
      // under a short table or question, or a program that is only read: the route of what he is doing (House has the
      // unit's room there). play is the run of his program, and null while there is none.
      if (still || play === undefined) return html`<${Beside} L=${L} at=${at} done=${done} near=${null} />`;
      const names = play?.rec.end.how === 'done' ? Object.entries(play.rec.names).filter(([, v]) => v.repr.length <= 44).slice(0, 8) : [];
      return names.length > 0 && html`<div class="d-names-now"><span class="d-soft">At the end</span><ul>${names.map(([name, v]) => html`<${Name} key=${name} name=${name} ...${v} />`)}</ul></div>`;
    },
    beside: Beside,
  },

  // Its guide is the bead, and the bead stands where Python is, in the editor's own margin (the sheet draws it). Nobody
  // flies across the page.
  guide: null,

  // A dashed bend back to the first line of the loop.
  loop({ x, y0, y1 }) {
    const a = x + 14;
    const b = x + 28;
    const out = Math.min(46, 34 + (y1 - y0) / 6);
    const way = `M${a} ${y1}H${b}C${b + out} ${y1} ${b + out} ${y0} ${b + 4} ${y0}`;
    return {
      arc: way,
      tip: `M${b + 5} ${y0 - 5}L${b - 4} ${y0}L${b + 5} ${y0 + 5}z`,
      down: '',
      ride: way,
      say: { x: b + out + 20, y: (y0 + y1) / 2 },
      ms: 1100,
    };
  },

  // Coming into Code, the page is written from the top, line by line.
  turn: () => ({
    frames: [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    ms: 560,
    ease: 'steps(24)',
  }),
};
