// The high wall of a small room: what stands above the lamps when a room fills the window or a tall place. Between the
// wires of its lamps hang arched windows and long shelves, so that the wall is never bare. The house itself shows a room
// only up to its ceiling and leaves this out.
import { B, O, E, D, S_, G, N, plant, night } from './art.js';

const window_ = (c, m, x, w, h) => {
  const n = night(m), y = -26 - h, r = w / 2, arch = (i) => `M${x + i} ${-26 - i}V${y + r}A${r - i} ${r - i} 0 0 1 ${x + w - i} ${y + r}V${-26 - i}z`;
  return D(arch(-2.6), c('#efe4cd')) + D(arch(0), n ? '#16364a' : '#cfe6ee')
    + (n ? O(x + w * 0.68, y + h * 0.3, w * 0.09, '#dfe9e4') + O(x + w * 0.25, y + h * 0.36, 0.6, '#cfe0e6') + O(x + w * 0.4, y + h * 0.2, 0.5, '#cfe0e6') + O(x + w * 0.8, y + h * 0.55, 0.5, '#cfe0e6') : E(x + w * 0.36, y + h * 0.46, w * 0.17, w * 0.06, '#ffffff', ' opacity=".8"') + E(x + w * 0.5, y + h * 0.43, w * 0.13, w * 0.06, '#ffffff', ' opacity=".8"'))
    + D(`M${x} -26v${-h * 0.16}q${w * 0.3} ${-h * 0.13} ${w * 0.55} 0t${w * 0.45} ${-h * 0.04}V-26z`, n ? '#102a38' : '#a9cbb8')
    + B(x + r - 0.8, y, 1.6, h, c('#efe4cd')) + B(x, y + r - 0.8, w, 1.6, c('#efe4cd')) + B(x, y + r + (h - r) / 2 - 0.8, w, 1.6, c('#efe4cd'))
    + B(x - 5, -26, w + 10, 3.4, c('#f6ecd6'), 0.8);
};

// What a shelf can carry: [how wide, how it is drawn standing on y = 0].
const THINGS = [
  [21, (c) => B(0, -13, 21, 13, c('#b97a4b'), 0.8) + B(8.6, -13, 3.6, 13, c('#e0c08a')) + B(3, -9, 4, 2.6, c('#fbf3df'), 0.3)],
  [17, (c) => N(5, (i) => B(i * 3.3, -[12, 14, 11, 13, 12][i], 2.9, [12, 14, 11, 13, 12][i], c(['#c8553d', '#38558a', '#e0a43a', '#3f7d78', '#7a4b6b'][i]), 0.4))],
  [13, (c) => plant(c, 6.5, 0, 0.8)],
  [22, (c) => B(1, -10, 20, 10, c('#d3a46a'), 1.6) + S_('M1 -6.600H21M1 -3.300H21M6 -10V0M11 -10V0M16 -10V0', c('#a9783f'), 0.8) + D('M4 -10q7 -7 14 0', 'none', ` stroke="${c('#a9783f')}" stroke-width="1.4"`)],
  [18, (c) => B(0, -9, 18, 9, c('#e9dcc0'), 0.8) + B(-0.6, -11, 19.2, 3.4, c('#c8553d'), 0.6) + B(6, -5.6, 6, 2.8, c('#fbf3df'), 0.3)],
  [15, (c) => G(7.5, 0, 1, 0, D('M-5 0q-4 -8 2 -11v-3h6v3q6 3 2 11z', c('#5f8f8a')) + B(-3.6, -15.4, 7.2, 1.8, c('#3f6d68'), 0.6))],
];

const shelf = (c, x, w, k) => {
  let s = B(x, -26, w, 3, c('#8a5433'), 0.6) + S_(`M${x + 7} -23v5h-3M${x + w - 7} -23v5h3`, c('#6b4025'), 1.4), at = x + 4;
  for (let i = k; at + THINGS[i % THINGS.length][0] <= x + w - 3; i++) { const [tw, draw] = THINGS[i % THINGS.length]; s += G(at, -26, 1, 0, draw(c)); at += tw + 4.5; }
  return s;
};

// Places between the lamps' wires, one kind after the other. top: how high the wall is seen (0 is the ceiling the house
// gives the room, upwards is less). A window is as tall as that leaves room for; where little is seen, nothing hangs there.
export const highWall = (R, n, top = -160) => (c, m) => {
  if (top > -46) return '';
  const tall = Math.min(59, -42 - top);
  const wires = [...new Set(R.lamps.map((l) => l.x).filter((x) => x > 0 && x < R.w))].sort((a, b) => a - b), ends = [0, ...wires, R.w];
  let s = '', k = n;
  for (let i = 1; i < ends.length; i++) {
    const a = ends[i - 1] + 9, w = ends[i] - ends[i - 1] - 18, count = Math.max(1, Math.round(w / 78));
    for (let j = 0; j < count; j++, k++) {
      const pw = w / count, x = a + j * pw;
      if (pw < 26) continue;
      const h = Math.min(tall, (pw - 12) * 1.55), ww = Math.min(38, pw - 12, h * 0.95), sw = Math.min(78, pw - 6);
      s += k % 2 || h < 22 ? shelf(c, x + (pw - sw) / 2, sw, k * 2) : window_(c, m, x + (pw - ww) / 2, ww, h);
    }
  }
  return s;
};
