// What stands in many rooms of the post office (post-1.js, post-2.js): letters, parcels, tubes, counters, boards, people.
// Everything is drawn once in its true colours; c gives each colour its light (art.js).
import { B, O, E, D, S_, T, G, N } from './art.js';

export const letter = (c, x, y, s = 1, f = '#fbf3df', r = 0, k = '#c8553d') => G(x, y, s, r, B(-7, -4.5, 14, 9, c(f), 0.8) + S_('M-6.6 -4l6.600 4.600l6.600 -4.600', c('#b9a987'), 0.7) + B(3.4, -3.2, 2.6, 3, c(k), 0.3));
export const parcel = (c, x, y, w, h, f = '#c08a55', t = '') => B(x, y - h, w, h, c(f), 0.8) + B(x + w * 0.42, y - h, w * 0.16, h, c('#e9dcb8')) + (t ? B(x + w / 2 - t.length * 2.1 - 2, y - h * 0.5 - 4, t.length * 4.2 + 4, 8, c('#fbf3df'), 0.6) + T(x + w / 2, y - h * 0.5 + 2.3, 6.6, t, c('#38424d')) : B(x + w * 0.62, y - h * 0.5, w * 0.28, h * 0.3, c('#fbf3df'), 0.3));
export const tube = (c, d, w = 6.5) => S_(d, c('#6f8791'), w) + S_(d, c('#b7d0d2'), w * 0.68, ' opacity=".75"') + S_(d, c('#ffffff'), w * 0.15, ' opacity=".5"');
export const mouth = (c, x, y, w = 12, h = 8) => B(x - w / 2, y - h / 2, w, h, c('#c99a3f'), 1);

export const counter = (c, x, w, y = 70, f = '#7d4a2c', p = '#8f5836') => { const n = Math.max(1, Math.round(w / 30)), g = w / n; return D(`M${x + 1} ${y}H${x + w - 1}L${x + w + 2} ${y + 5.6}H${x - 2}z`, c('#c08a55')) + B(x, y + 5.6, w, 95 - y - 5.6, c(f), 1) + N(n, (i) => B(x + i * g + 3, y + 9, g - 6, 95 - y - 14, c(p), 1)); };
export const slate = (c, x, y, w, h) => B(x, y, w, h, c('#6b4630'), 1.5) + B(x + 2.2, y + 2.2, w - 4.4, h - 4.4, c('#2e4a45'), 0.6);
export const sheet = (c, x, y, w, h, f = '#fbf3df') => B(x, y, w, h, c(f), 0.8);
export const pin = (c, x, y, f = '#c8413a') => O(x, y, 1.3, c(f));
// a word on a plate; x is its middle, y its base line
export const plate = (c, x, y, t, s = 6, f = '#f6eed9', k = '#38424d') => { const w = t.length * s * 0.6 + 5; return B(x - w / 2, y - s * 0.98, w, s * 1.42, c(f), 0.9) + T(x, y, s, t, c(k)); };
// words written by hand on a sheet or a slate, from the left
export const say = (c, x, y, t, s = 6, k = '#38424d') => T(x, y, s, t, c(k)).replace('text-anchor="middle"', 'text-anchor="start"');
// handwriting too small to read, from x to x + w: for a sheet that stands beside the questions it would answer
export const scrawl = (c, x, y, w, k = '#38424d', sw = 0.9) => S_(`M${x} ${y}` + N(Math.max(1, Math.round(w / 6)), () => 'q1.5 -2.4 3 0t3 0'), c(k), sw);
export const ring = (c, x, y, a, b, k = '#d8402f', w = 1.8) => E(x, y, a, b, 'none', ` stroke="${c(k)}" stroke-width="${w}"`);
export const dial = (c, x, y, r, h, m, f = '#f6eed9') => { const p = (a, l) => `M${x} ${y}L${(x + Math.sin(a) * l).toFixed(1)} ${(y - Math.cos(a) * l).toFixed(1)}`; return O(x, y, r + 1.6, c('#38424d')) + O(x, y, r, c(f)) + N(12, (i) => { const a = (i * Math.PI) / 6; return S_(`M${(x + Math.sin(a) * r * 0.82).toFixed(1)} ${(y - Math.cos(a) * r * 0.82).toFixed(1)}L${(x + Math.sin(a) * r * 0.93).toFixed(1)} ${(y - Math.cos(a) * r * 0.93).toFixed(1)}`, c('#8b8f8c'), r * 0.06); }) + S_(p((h * Math.PI) / 6, r * 0.5), c('#38424d'), r * 0.14) + S_(p((m * Math.PI) / 30, r * 0.76), c('#38424d'), r * 0.1) + O(x, y, r * 0.09, c('#c8413a')); };
export const arrow = (c, x0, y0, x1, y1, k = '#fff3d2', w = 1.4, dash = '') => { const a = Math.atan2(y1 - y0, x1 - x0), t = (d) => `${(x1 - Math.cos(a + d) * 4).toFixed(1)} ${(y1 - Math.sin(a + d) * 4).toFixed(1)}`; return S_(`M${x0} ${y0}L${x1} ${y1}`, c(k), w, dash ? ` stroke-dasharray="${dash}"` : '') + S_(`M${t(0.55)}L${x1} ${y1}L${t(-0.55)}`, c(k), w); };
export const stool = (c, x, y = 95) => B(x - 6, y - 14, 12, 2.6, c('#a9683f'), 1) + S_(`M${x - 4} ${y - 11}l-1.600 11M${x + 4} ${y - 11}l1.600 11`, c('#7d4a2c'), 1.8);

// what one room is known by, and its window sill may carry too (sill.js)
export const token = (c, x, y, r = 0) => G(x, y, 1, r, E(0, 0, 4.4, 3, c('#b8842a')) + E(0, -0.9, 4.4, 3, c('#f0c04c')) + E(0, -0.9, 2.6, 1.6, 'none', ` stroke="${c('#b8842a')}" stroke-width=".7"`));
export const cabinet = (c, x, y, s, t, f = '#a9683f') => G(x, y, s, 0, B(-10, -26, 20, 28, c(f), 1) + D('M-10 -26l3 -4h20l-3 4z', c('#d0a06a')) + D('M10 -26l3 -4v28l-3 4z', c('#6b4025')) + N(2, (i) => B(-8, -23.6 + i * 12.6, 16, 11, c('#c99a5f'), 0.6) + B(-2, -15.4 + i * 12.6, 4, 1.2, c('#6b4630'), 0.4)) + B(-7, -21.6, 14, 6, c('#fbf3df'), 0.4) + (t ? T(0, -16.9, 4.9, t, c('#38424d')) : ''));
export const taxi = (c, x, y, s = 1, r = 0) => G(x, y, s, r, B(-6, -2.6, 12, 4.8, c('#f0c04c'), 1.4) + B(-3, -5, 6.4, 3, c('#f0c04c'), 1.2) + B(-2, -4.4, 4.4, 2, c('#8fc0d2'), 0.4) + O(-3.4, 2.4, 1.3, c('#38424d')) + O(3.4, 2.4, 1.3, c('#38424d')));

// an open hand held up, its wrist at x, y
export const hand = (c, x, y, k) => S_(`M${x - 2.1} ${y - 2}l-1 -3.200M${x - 0.7} ${y - 2.6}l-.3 -4M${x + 0.8} ${y - 2.6}l.4 -3.800M${x + 2.1} ${y - 2}l1.100 -2.800M${x + 2.4} ${y}l2.400 -1.800`, c(k), 1.25) + O(x, y - 0.6, 2.9, c(k));

// Someone at work, 44 high at s = 1, their feet at y. L, R: where the hands are, from the middle between the feet.
const HAIR = {
  short: (c, k) => D('M-5.300 -37.500q-.7 -7.200 5.300 -7.200t5.300 7.200q-1.800 -3.400 -5.300 -3.400t-5.300 3.400z', c(k)),
  bun: (c, k) => O(0, -45.6, 2.6, c(k)) + HAIR.short(c, k),
  long: (c, k) => D('M-5.900 -29q-1.800 -15.800 5.900 -15.800t5.900 15.800h-2.300q1 -9 -3.600 -10.600t-3.600 10.600z', c(k)),
  curly: (c, k) => [[-4.4, -39.6], [-2.6, -42.6], [0.6, -43.6], [3.4, -42], [4.8, -39]].map(([x, y]) => O(x, y, 2.5, c(k))).join(''),
  cap: (c, k) => HAIR.short(c, k) + D('M-5.600 -40q.4 -5.600 5.600 -5.600t5.600 5.600z', c('#2f4a68')) + B(-6.6, -40.6, 13.2, 1.8, c('#1d2c3c'), 0.8) + B(-1.2, -44, 2.4, 2, c('#e0b24a'), 0.4),
  scarf: (c, k) => D('M-6.200 -29.500q-1.800 -15.500 6.200 -15.500t6.200 15.500q-6.200 3 -12.400 0z', c(k)),
  turban: (c, k) => E(0, -42, 6.2, 3.9, c(k)) + S_('M-5 -41q5 -4 10 -1', c('#ffffff'), 0.6, ' opacity=".4"'),
  bald: (c, k) => S_('M-5 -37.500v1.600M5 -37.500v1.600', c(k), 1.6),
};
export function who(c, x, y, s, { skin = '#c98d62', hair = '#2b2320', style = 'short', top = '#3f7d78', legs = '#38424d', skirt, L = '-8 -14', R = '8 -14', beard, glasses, apron } = {}) {
  const arm = (from, to) => S_(`M${from} -26.500L${to}`, c(top), 3.7) + O(+to.split(' ')[0], +to.split(' ')[1], 2, c(skin));
  return G(x, y, s, 0, (skirt ? D('M-6 -18h12l3.400 14h-18.800z', c(skirt)) + B(-4, -4, 2.6, 4, c(skin)) + B(1.4, -4, 2.6, 4, c(skin)) : B(-5.6, -18, 5, 18, c(legs), 1) + B(0.6, -18, 5, 18, c(legs), 1))
    + B(-1.7, -34, 3.4, 5, c(skin)) + D('M-7 -16.500q-1.800 -14.500 7 -14.500t7 14.500z', c(top)) + (apron ? D('M-4.400 -25h8.800l1.400 14h-11.600z', c(apron)) : '')
    + arm(-5.2, L) + arm(5.2, R)
    + (style === 'scarf' ? HAIR.scarf(c, hair) + E(0, -37, 3.9, 4.6, c(skin)) : O(0, -37.4, 5, c(skin)) + HAIR[style](c, hair))
    + (beard ? D('M-4.700 -36.600q.4 6.600 4.700 6.600t4.700 -6.600q-2.200 2.400 -4.700 2.400t-4.700 -2.400z', c(hair)) : '')
    + O(-1.8, -37.4, 0.65, c('#23292e')) + O(1.8, -37.4, 0.65, c('#23292e')) + (glasses ? S_('M-3.600 -37.400a1.700 1.700 0 1 0 3.400 0a1.700 1.700 0 1 0 -3.400 0M.2 -37.400a1.700 1.700 0 1 0 3.400 0a1.700 1.700 0 1 0 -3.400 0', c('#38424d'), 0.5) : ''));
}
