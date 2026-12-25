// The room from a step back. The first screen of words shows the unit's room with everything in it. When the next screens
// have nothing to look at either, his eyes go up to the wall over the lamps, and there is one window in it: the same wall,
// the same light, and nothing that asks to be read. The night outside goes on with the lesson: the moon goes over the hill,
// and in the village one window after another is lit.
import { B, O, E, D, S_, N, night, plant } from './art.js';

const SILL = -30; // where the window stands, in the measures of a small room (its lamps hang at about 10)

// What is seen of the wall in a place of w by h: a high place shows the window whole, a wide one more of the wall.
export function wallBox({ w, h }) {
  const H = Math.max(76, Math.min(150, 172 - 44 * (w / h))), W = (H * w) / h;
  return { y: SILL + 6 + H * 0.16 - H, W, H };
}

// The lamps are below the edge of the picture: their light comes up the wall, their wires don't hang before the window.
// wall: what a room draws up there itself (the pipe over the bucket) is left out too.
export const noWires = (R) => ({ ...R, wall: true, lamps: R.lamps.map((l) => ({ ...l, y: -8, r: 175, body: null, flame: null })) });

// n: the number of the unit, so that two rooms don't have the same shelf · way: how far the lesson has come, 0 to 1
export const oneWindow = (mid, H, n, way) => (c, m) => {
  const dark = night(m), h = H * 0.52 + 6, w = h * 0.86, x = mid - w / 2, y = SILL - h, r = w / 2;
  const wood = c('#efe4cd'), edge = c('#f6ecd6');
  const arch = (i) => `M${x + i} ${SILL - i}V${y + r}A${r - i} ${r - i} 0 0 1 ${x + w - i} ${y + r}V${SILL - i}z`;
  const id = `far${n}${m}${Math.round(mid)}`;
  const a = Math.PI * (0.86 - 0.66 * way), mx = mid + Math.cos(a) * r * 0.78, my = SILL - h * 0.3 - Math.sin(a) * h * 0.46;
  const stars = [[0.2, 0.34], [0.33, 0.17], [0.46, 0.3], [0.62, 0.13], [0.74, 0.32], [0.85, 0.42], [0.14, 0.5], [0.56, 0.44]];
  const hill = (k, up, f) => D(`M${x} ${SILL}v${-h * up}q${w * 0.24} ${-h * k} ${w * 0.5} ${-h * 0.02}t${w * 0.5} ${-h * 0.03}V${SILL}z`, f);
  const homes = [[0.12, 0.15], [0.2, 0.17], [0.31, 0.175], [0.63, 0.12], [0.71, 0.125], [0.8, 0.13], [0.9, 0.145]];
  const lit = Math.round(way * homes.length);
  return `<clipPath id="${id}"><path d="${arch(0)}"/></clipPath>`
    + D(arch(-3), wood)
    + `<g clip-path="url(#${id})">` + D(arch(0), dark ? '#143346' : '#cde5ee')
    + (dark ? E(mid, SILL, w * 0.7, h * 0.42, '#24566a', ' opacity=".55"') + N(stars.length, (i) => O(x + stars[i][0] * w, y + stars[i][1] * h, i % 3 ? 0.45 : 0.7, '#cfe0e6', ' opacity=".8"')) + O(mx, my, w * 0.17, '#dfe9e4', ' opacity=".08"') + O(mx, my, w * 0.085, '#e9f0e6')
      : O(mx, my, w * 0.1, '#fff3cf') + O(mx, my, w * 0.18, '#fff3cf', ' opacity=".35"') + [[0.3, 0.4, 1], [0.72, 0.3, 0.75]].map(([p, q, s]) => E(x + (p + way * 0.08) * w, y + q * h, w * 0.15 * s, w * 0.045 * s, '#ffffff', ' opacity=".85"') + E(x + (p + 0.09 + way * 0.08) * w, y + (q - 0.03) * h, w * 0.1 * s, w * 0.05 * s, '#ffffff', ' opacity=".85"')).join(''))
    + hill(0.16, 0.24, dark ? '#123040' : '#bcd8c8')
    + homes.map(([p, q], i) => { const s = w * 0.055, hx = x + p * w, hy = SILL - q * h; return B(hx - s / 2, hy - s * 0.75, s, s * 2, dark ? '#0d2430' : '#e9dcc0') + D(`M${hx - s * 0.68} ${hy - s * 0.7}L${hx} ${hy - s * 1.35}L${hx + s * 0.68} ${hy - s * 0.7}z`, dark ? '#0a1d28' : '#c87a5a') + B(hx - s * 0.16, hy - s * 0.45, s * 0.32, s * 0.36, dark ? (i * 3 % 7 < lit ? '#ffcf7a' : '#173a4b') : '#8fb0bd'); }).join('')
    + hill(0.1, 0.1, dark ? '#0d2632' : '#9dc4ab') + '</g>'
    + B(mid - 0.8, y, 1.6, h, wood) + B(x, y + r, w, 1.6, wood) + B(x, y + r + (h - r) / 2, w, 1.4, wood)
    + B(x - 7, SILL, w + 14, 3.6, edge, 0.8) + S_(`M${x - 4} ${SILL + 5}H${x + w + 4}`, c('#000000'), 1, ' opacity=".08"')
    + (n % 3 ? plant(c, x + (n % 2 ? 3 : w - 3), SILL, 0.62, n % 2) : B(x + w - 14, SILL - 3, 15, 3, c('#c8553d'), 0.5) + B(x + w - 12.6, SILL - 6, 13, 3, c('#4b6fa5'), 0.5));
};
