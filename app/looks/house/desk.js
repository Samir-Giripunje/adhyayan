// The House at the lesson desk: what design 5, "light at night", needs beside its sheet (desk.css).
import { html } from '../../lib.js';
import { getContent } from '../../store.js';
import { Nook } from './nook.js';
import { wordsOf } from './houses.js';
import { DIYA, Defs } from './common.js';
import { fates } from '../../core/run-record.js';

// The unit's room; nothing for a course that is not on this shelf.
const Room = ({ courseId, ...rest }) => (getContent().courses.courses[courseId] ? html`<${Nook} courseId=${courseId} cover ...${rest} />` : null);

// How bright the lamp of the lesson burns: low when he comes in, brighter with every screen that is done, full on
// the last one (the finished page begins with that light).
const strength = (done, of) => (done >= of ? 0.97 : Math.round((0.4 + (0.5 * done) / of) * 100) / 100);

// His own program on the laptop in the room: a bar for each line, as long as the line; lit when Python has run it, the
// broken one red, a line it never reached dark. Only the first room has a laptop (art.js, ROOM 1).
const lampOf = (L, done) => strength(L.steps.filter((_, i) => done(i)).length, L.steps.length);

// The room steps back (far.js) when there was nothing else to look at on the screen before: then, how far the lesson has come.
const wayOf = (back, L, at) => (back ? at / Math.max(1, L.steps.length - 1) : null);

const LINES = 14;
function Own({ play }) {
  const map = fates(play);
  const lines = play.rec.code.replace(/\s+$/, '').split('\n');
  const at = [...map].find(([, is]) => is === 'stop')?.[0] || 1;
  const from = Math.max(0, Math.min(lines.length - LINES, at - 9));
  return html`<rect x="605" y="403" width="101" height="70" rx="2" data-is="screen" />
    ${lines.slice(from, from + LINES).map((l, i) => { const t = l.trimEnd(); const into = t.search(/\S/); return t && html`<rect key=${i} x=${614 - i * 0.2 + Math.min(20, into * 1.8)} y=${406.4 + i * 4.75} height="2.6" rx="1.3" width=${Math.max(5, Math.min(80 - Math.min(20, into * 1.8), (t.length - into) * 1.9))}
      data-is=${/^\s*#/.test(t) ? 'note' : { stop: 'stop', ran: 'ran', from: 'ran', now: 'ran' }[map.get(from + i + 1)] || 'dark'} data-as=${i % 3} />`; })}`;
}
const Laptop = (play) => ({ R, viewBox, par }) => R.laptop && html`<svg class="hs-own" viewBox=${viewBox} preserveAspectRatio=${par}><${Own} play=${play} /></svg>`;

// Diya flies in a low bow, slowly at both ends.
function bow(a, b) {
  const high = Math.min(70, Math.hypot(b.x - a.x, b.y - a.y) * 0.16);
  return Array.from({ length: 25 }, (_, i) => {
    const k = i / 24;
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(Math.PI * e) * high, s: a.s + (b.s - a.s) * e };
  });
}

export default {
  id: 'house',
  name: 'House',

  voice: {
    up: (unit) => unit,
    next: (title) => title,
    end: 'Light the lamp',
    endSign: 'lamp',
    back: () => 'Back to the room',
    project: (courseId) => { const w = wordsOf(courseId); return { words: w.finish, sign: w.sign }; },
    idle: 'Press Run. Each line lights up when Python comes to it.',
    round: (n) => (n ? html`round <b>${n.toLocaleString('en-US')}</b>` : 'round and round'),
    rounds: (n) => (n ? html`stopped in round <b>${n.toLocaleString('en-US')}</b>` : 'stopped while it went round'),
    printedBy: (n) => `line ${n}`,
    case: (c) => c.name,
  },

  // The unit's own room: small in the bar with all its lamps lit, as its sign; under a short result, and beside words
  // that have no program, as it is today, with the lamp of this lesson as bright as he has come. Where he is tested
  // (`test`), the hall stands there in every course instead.
  scenes: {
    unit: ({ courseId, topicId }) => html`<${Room} courseId=${courseId} topicId=${topicId} burn="all" />`,
    rest: ({ courseId, topicId, L, at, done, play, test, back }) => html`<${Room} courseId=${courseId} topicId=${topicId} hall=${test} back=${wayOf(back, L, at)} burn=${lampOf(L, done)}>${play && Laptop(play)}</${Room}>`,
    beside: ({ courseId, topicId, L, at, done, end, dark, test, back }) => html`<${Room} courseId=${courseId} topicId=${topicId} hall=${test} back=${wayOf(back, L, at)} tall burn=${dark ? 0 : end ? 0.97 : lampOf(L, done)} />`,
  },

  // The guide is Diya: 46 × 42, and her flame is at (35, 14). She stands beside his next move.
  guide: {
    Drawn: () => html`<${Defs} /><svg viewBox="0 0 46 42" dangerouslySetInnerHTML=${{ __html: DIYA }}></svg>`,
    flame: { x: 35, y: 14 },
    size: { w: 46, h: 42 },
    // r: the place on the page. → where her left upper corner goes, and her size
    stand: {
      run: (r) => ({ x: r.right + 13, y: r.top + r.height / 2 - 21, s: 1 }),
      next: (r) => ({ x: r.left - 60, y: r.top + r.height / 2 - 20, s: 1 }),
      guess: (r) => ({ x: r.right - 52, y: r.top + 4, s: 1 }),
      edit: (r) => ({ x: r.right - 62, y: r.top + r.height / 2 - 22, s: 1 }),
      line: (r) => ({ x: r.right + 14, y: r.top + r.height / 2 - 21, s: 0.76 }),
      answer: (r) => ({ x: r.right + 12, y: r.top + r.height / 2 - 21, s: 0.95 }),
      step: (r) => ({ x: r.left - 56, y: r.top + r.height / 2 - 20, s: 0.95 }),
      try: (r) => ({ x: r.right + 66 > innerWidth ? r.left - 52 : r.right + 12, y: r.top + r.height / 2 - 24, s: 0.85 }),
      tab: (r) => ({ x: r.right + 6, y: r.top + r.height / 2 - 21, s: 0.85 }),
      type: (r) => ({ x: r.right - 56, y: r.top + r.height / 2 - 22, s: 0.9 }),
    },
    fly: (a, b) => ({ path: bow(a, b), ms: 640 }),
  },

  // A loop is a way for the light: from the last line's end up to the first line, and down beside the line numbers.
  // g: x0, x1 the ends of the first and the last line · x the longest line's end · y0, y1 their middles · gutter
  loop({ x, y0, y1, gutter }) {
    const a = x + 16;
    const b = a + 48;
    const r = Math.min(12, (y1 - y0) / 2);
    return {
      arc: `M${a} ${y1}H${b - r}Q${b} ${y1} ${b} ${y1 - r}V${y0 + r}Q${b} ${y0} ${b - r} ${y0}H${a + 5}`,
      tip: `M${a + 13} ${y0 - 7}L${a + 5} ${y0}L${a + 13} ${y0 + 7}`,
      down: `M${gutter - 8} ${y0 - 4}V${y1 + 4}`,
      ride: `M${a} ${y1}H${b - r}Q${b} ${y1} ${b} ${y1 - r}V${y0 + r}Q${b} ${y0} ${b - r} ${y0}H${a + 5}`,
      say: { x: b + 14, y: (y0 + y1) / 2 },
      ms: 1100,
    };
  },

  // Coming into the House, the light opens from where Diya stands.
  turn: (at) => ({
    frames: [
      { clipPath: `circle(0px at ${at.x}px ${at.y}px)` },
      { clipPath: `circle(${Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y))}px at ${at.x}px ${at.y}px)` },
    ],
    ms: 620,
    ease: 'cubic-bezier(.4, 0, .2, 1)',
  }),
};
