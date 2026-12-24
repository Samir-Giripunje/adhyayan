// The five small rooms of "You", side by side on one floor: the models of his houses, the calendar and the clock, the
// pinboard, the cabinet of cards, the board of switches. The one he is in has its lamp on.
import { html } from '../../lib.js';
import { Picture } from './pictures.js';
import { scene, FH, B, O, D, S_, N, shell, pend, plant, books, mug, table } from './art.js';
import { sheet, pin, dial, stool } from './post-kit.js';

const W = 236;
// a model of a house, h high, standing on y; its windows are lit when the room is
const model = (c, x, y, w, floors, roof, face) => { const fh = 11, h = floors * fh; return B(x, y - h, w, h, c(face)) + D(`M${x - 3} ${y - h}L${x + w / 2} ${y - h - 13}L${x + w + 3} ${y - h}z`, c(roof)) + N(floors, (f) => N(Math.floor(w / 9), (i) => B(x + 3 + i * 8.6, y - h + 3 + f * fh, 4.6, 5.4, c((f + i) % 3 ? '#ffe0a0' : '#7c8c90'), 0.4))) + B(x + w / 2 - 2.4, y - 6.4, 4.8, 6.4, c('#6b4630'), 0.5); };

const ROOMS = {
  courses: { w: W, lamps: [pend(118, 12, 0.85, '#e0a43a')], draw: (c) => shell(c, W, { wall: '#4d7f86', low: '#365f66', pat: 's', tint: '#5d8f96' })
    + B(12, 40, 58, 3, c('#a9683f'), 0.6) + books(c, 14, 40, 40, 17, 4) + plant(c, 62, 40, 0.5, 1) + S_('M20 43v5M62 43v5', c('#6b4630'), 1.4)
    + table(c, 48, 72, 140, 23) + model(c, 60, 72, 28, 2, '#c8553d', '#e9d9b4') + model(c, 102, 72, 34, 3, '#7a4b6b', '#d9c7a0') + model(c, 150, 72, 26, 2, '#3f7d78', '#f1e2bd')
    + plant(c, 212, 95, 1.7) + stool(c, 26) + mug(c, 26, 81, 0.5, '#c8553d') },
  progress: { w: W, lamps: [pend(84, 12, 0.85, '#3f7d78')], draw: (c) => shell(c, W, { wall: '#c98a6b', low: '#a8614b', pat: 'd', tint: '#e2ab8f' })
    + B(44, 17, 80, 46, c('#fbf3df'), 1.4) + B(44, 17, 80, 9, c('#c8553d'), 1.4) + N(4, (r) => N(7, (i) => { const n = r * 7 + i; return O(51 + i * 11, 32 + r * 8, 2.7, c(n > 18 ? '#e5d8bb' : [3, 9, 10].includes(n) ? '#e5d8bb' : '#e0a43a')); })) + S_('M60 14v6M108 14v6', c('#38424d'), 1.8)
    + dial(c, 158, 34, 14, 7, 20)
    + table(c, 40, 74, 92, 21) + books(c, 48, 74, 30, 12, 9) + mug(c, 112, 74, 0.55, '#3f7d78') + B(86, 72, 14, 2, c('#fbf3df'))
    + N(4, (i) => B(178 + i * 12, 95 - (i + 1) * 9.5, 12, (i + 1) * 9.5, c(i % 2 ? '#a9683f' : '#b8764a'), 0.6)) + plant(c, 220, 57, 0.6, 1) + plant(c, 18, 95, 1.4) },
  notes: { w: W, lamps: [pend(112, 10, 0.85, '#c8553d')], draw: (c) => shell(c, W, { wall: '#87965c', low: '#62703d', pat: 'g', tint: '#a4b27a' })
    + B(34, 16, 156, 48, c('#6b4630'), 1.6) + B(37, 19, 150, 42, c('#c99a5f'))
    + [[44, 23, 26, 20, '#fbf3df', -4], [78, 25, 22, 26, '#ffe1a0', 3], [108, 22, 30, 18, '#fbf3df', 2], [146, 24, 24, 24, '#cfe0dc', -3], [112, 44, 22, 14, '#f3b9a2', -2], [50, 46, 20, 12, '#cfe0dc', 3]].map(([x, y, w, h, f, r], k) => `<g transform="rotate(${r} ${x + w / 2} ${y})">${sheet(c, x, y, w, h, f)}${S_(`M${x + 3} ${y + 6}h${w - 7}M${x + 3} ${y + 9.5}h${w - 10}${h > 16 ? `M${x + 3} ${y + 13}h${w - 8}` : ''}`, c('#8b8f8c'), 0.8)}${pin(c, x + w / 2, y + 1.6, k % 2 ? '#3f7d78' : '#c8413a')}</g>`).join('')
    + S_('M57 25Q88 40 123 24', c('#c8413a'), 0.7) + table(c, 58, 76, 108, 19) + sheet(c, 92, 74, 26, 2.4) + B(134, 66, 9, 10, c('#3f7d78'), 1) + S_('M136 66l-2 -8M139 66v-10M141 66l3 -7', c('#e0a43a'), 1.4) + plant(c, 212, 95, 1.6, 1) + stool(c, 22) },
  problems: { w: W, lamps: [pend(150, 12, 0.85, '#e0a43a')], draw: (c) => shell(c, W, { wall: '#5f7f9c', low: '#46637e', pat: 't', tint: '#7090ac' })
    + B(24, 28, 104, 67, c('#7d4a2c'), 1.6) + N(3, (r) => N(4, (i) => (r === 1 && i === 2 ? '' : B(28 + i * 24.6, 32 + r * 20.6, 22.4, 18, c('#a9683f'), 0.8) + B(34 + i * 24.6, 36 + r * 20.6, 10.4, 5, c('#fbf3df'), 0.4) + O(39.2 + i * 24.6, 45.6 + r * 20.6, 1.3, c('#c99a3f')))))
    + B(77, 52, 22.4, 18, c('#4a2b19')) + N(6, (i) => B(78.4 + i * 3.3, 45 + (i % 3), 2.8, 14, c(['#fbf3df', '#ffe1a0', '#fbf3df', '#cfe0dc', '#fbf3df', '#f3b9a2'][i]))) + B(74.4, 58, 27.600, 17, c('#c08a55'), 0.8) + B(83, 62, 10.4, 5, c('#fbf3df'), 0.4) + O(88.200, 71, 1.4, c('#c99a3f'))
    + B(24, 25, 104, 3.4, c('#c08a55'), 0.8) + books(c, 30, 25, 22, 13, 13) + plant(c, 112, 25, 0.55)
    + B(152, 30, 56, 34, c('#6b4630'), 1.4) + N(3, (r) => N(5, (i) => ((r * 5 + i) % 4 === 2 ? '' : B(154.6 + i * 10.3, 32.6 + r * 9.8, 9.2, 8.8, c(['#e9d9b4', '#e0a43a', '#c8553d', '#8fae6b'][(r + i) % 4]), 0.5)))) + table(c, 146, 76, 72, 19) + sheet(c, 160, 74, 18, 2.4) + sheet(c, 184, 73.600, 18, 2.8, '#ffe1a0') },
  settings: { w: W, lamps: [pend(112, 10, 0.85, '#f4ecd8')], draw: (c) => shell(c, W, { wall: '#8a5f78', low: '#6c455d', pat: 's', tint: '#a07a92' })
    + S_('M74 16V-20M112 16V-20M150 16V-20', c('#38424d'), 2.2) + B(56, 15, 112, 48, c('#38424d'), 2) + B(59, 18, 106, 42, c('#4b555b'), 1.4)
    + N(6, (i) => { const x = 64.5 + i * 16.4, up = i !== 2 && i !== 4; return B(x, 24, 11, 22, c('#e9d9b4'), 1.2) + B(x + 3, up ? 26 : 35, 5, 9, c(up ? '#e0a43a' : '#8b8f8c'), 1) + O(x + 5.5, 53, 1.9, c(up ? '#ffe0a0' : '#6b7880')); })
    + S_('M56 40H30V95M168 40h24v-60', c('#2a2a2e'), 1.8) + B(22, 58, 16, 12, c('#e9d9b4'), 1.4) + B(28, 61, 4, 6, c('#e0a43a'), 0.8)
    + S_('M196 95l9 -52M224 95l-9 -52M199 80h22M201 68h18M203 56h14', c('#c08a55'), 2.6) + B(202, 40, 16, 3.4, c('#a9683f'), 0.8)
    + B(84, 80, 44, 15, c('#b8412c'), 1.4) + S_('M98 80v-5h16v5', c('#38424d'), 2) + B(102, 85, 8, 4, c('#e0b24a'), 0.6) + S_('M126 95q18 -10 40 0', c('#2a2a2e'), 1.6) },
};

export function Corner({ which, lit, th }) {
  const R = ROOMS[which];
  return html`<div class="hs-corner" aria-hidden="true"><${Picture} name=${`corner|${which}|${th}|${lit ? 1 : 0}`} viewBox=${`0 0 ${W} ${FH - 3}`} par="xMidYMax slice" draw=${() => scene(R, th, [lit ? 1 : 0])} /></div>`;
}
