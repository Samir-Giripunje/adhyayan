// A course on the street of all the courses there are. Every house stands there at one scale, so a longer course is a
// bigger house. Beside it a tree and a street lamp: the lamp burns when the course is on this computer. A course that is
// not here yet shows its house dark, and one that is being made is a house with the scaffold still round it.
import { html } from '../../lib.js';
import { Picture } from './pictures.js';
import { houseOf, lightOf, lightKey, drawHouse, unfinished } from './houses.js';
import { pal, B, O, E, S_, N } from './art.js';

const SPAN = 1190; // how wide a plot is, in the measure of the houses
const SIZES = { python: [3, 4, 5, 3, 2, 4], 'system-design': [3, 3, 3, 3, 5, 4, 4, 5] };

// The house of a course nobody has opened here: all that is known of it is how many lessons it has.
export function guess(id, lessons) {
  const rooms = Math.max(1, Math.min(24, Math.round((lessons || 1) / 4.5)));
  const floors = Math.ceil(rooms / 4);
  const sizes = SIZES[id] || Array.from({ length: floors }, (_, i) => Math.floor(rooms / floors) + (i < rooms % floors ? 1 : 0));
  let n = 0;
  const stages = sizes.map((k) => ({ passed: false, units: Array.from({ length: k }, () => ({ n: ++n, lessons: [], lit: 0, half: 0 })) }));
  return { stages, units: stages.flatMap((s) => s.units) };
}

function garden(th, W, burns) {
  const nt = th !== 'day', c = pal(nt ? 'nd' : 'ds'), l = pal(nt ? 'nl' : 'dl'), x = W + 186, t = W + 288;
  const pole = nt ? '#3d6071' : '#8ba0a6', leaf = burns ? l : c;
  const crown = [[0, -128, 46], [-34, -98, 34], [36, -100, 36], [-10, -164, 32], [22, -156, 28]];
  return (burns && nt ? O(x, -186, 150, 'url(#halo)') + E(x, -2, 120, 11, '#ffcf87', ' opacity=".16"') : '')
    + B(t - 5, -72, 10, 72, c('#6b4630')) + crown.map(([a, b, r], i) => O(t + a, b, r, leaf(i % 2 ? '#3f7a52' : '#5f9a5c'))).join('')
    + S_(`M${x} 0V-172`, pole, 6) + B(x - 9, -8, 18, 8, pole, 2) + B(x - 13, -178, 26, 5, pole, 2) + S_(`M${x - 11} -204h22`, pole, 5)
    + B(x - 9, -202, 18, 24, burns ? '#ffe2a4' : nt ? '#1c3340' : '#d5e2e4', 2)
    + N(3, (i) => O(W + 120 + i * 16, -9 - (i % 2) * 4, 13, leaf(i % 2 ? '#5f9a5c' : '#3f7a52')));
}

export function PlotWorld({ id, story, lessons, kind, th }) {
  const making = kind === 'making';
  const known = story || guess(id, lessons);
  const H = making ? unfinished() : houseOf(id, known);
  if (!H) return null;
  const st = lightOf(H, making ? H.story : known, false), burns = kind !== 'away';
  const box = { x: -56, y: Math.min(H.box.y, -230), w: SPAN };
  const h = 12 - box.y;
  return html`<div class="hs-plot" aria-hidden="true" style=${`aspect-ratio:${box.w} / ${h}`}><${Picture} name=${`plot|${H.key}|${th}|${kind}|${lightKey(st)}`} viewBox=${`${box.x} ${box.y} ${box.w} ${h}`} par="xMinYMax meet"
    draw=${() => garden(th, H.W, burns) + drawHouse(H, th, st, { asleep: kind === 'away' })} /></div>`;
}

// The same house, small, at the head of a row.
export function SpineWorld({ id, story, lessons, th }) {
  const known = story || guess(id, lessons), H = houseOf(id, known);
  if (!H) return null;
  const st = lightOf(H, known, false);
  return html`<div class="hs-spine" aria-hidden="true"><${Picture} name=${`house|${H.key}|${th}|spine|${lightKey(st)}`} viewBox=${H.viewBox} par="xMidYMax meet" draw=${() => drawHouse(H, th, st)} /></div>`;
}
