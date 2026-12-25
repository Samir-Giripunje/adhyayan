// The houses: a room for each unit, a floor for each stage, a stair that is lit when the tests of a stage are passed. Python has its
// own (art.js), System Design is the post office (post-1.js, post-2.js), and any other course gets a house of furnished
// rooms (rooms.js), built from its story alone, so that a course can never be without one.
// A drawn room belongs to its unit by the unit's id, never by where it stands: when a unit comes, goes or moves, the others
// keep their rooms, and a unit without a drawing gets a furnished one in the same house.
import { ROOMS, scene, pal, plant, FH, SL, B, O, S_, D, N, T, n1 } from './art.js';
import { POST_1 } from './post-1.js';
import { POST_2 } from './post-2.js';
import { furnished } from './rooms.js';
import { roomLamps } from '../../core/house.js';

// The units of the two drawn houses, stage by stage. Python's rooms are art.js ROOMS 1 to 21, in this order; a room of the post
// office names its unit itself. A house nobody has opened yet is guessed from this (plot.js).
export const PLANS = {
  python: [
    ['py-u1-first-steps', 'py-u2-working-with-text', 'py-u3-control-flow'],
    ['py-u4-functions', 'py-u5-lists-tuples', 'py-u6-dicts-sets', 'py-u7-function-tools'],
    ['py-u8-errors', 'py-u9-modules', 'py-u10-files', 'py-u11-environments', 'py-u11b-outside-data'],
    ['py-u12-classes', 'py-u13-design', 'py-u14-class-tools'],
    ['py-u15-iteration', 'py-u16-functions-as-tools'],
    ['py-u17-types-and-style', 'py-u18-testing', 'py-u19-standard-library', 'py-u20-ecosystem'],
  ],
  'system-design': [
    ['sd-u0a-find-the-server', 'sd-u0b-talk-to-the-server', 'sd-u1-speed-and-apis'],
    ['sd-u2-framework', 'sd-u3-estimation', 'sd-u4-design-flow'],
    ['sd-u5-scale-out', 'sd-u6-edge-gateway', 'sd-u7-protect-assemble'],
    ['sd-u8-cache-fundamentals', 'sd-u9-write-strategies', 'sd-u10-scaling-caches'],
    ['sd-u11-relational', 'sd-u12-nosql', 'sd-u13-replication', 'sd-u14-consistency', 'sd-u15-partitioning'],
    ['sd-u16-messaging', 'sd-u17-delivery', 'sd-u18-realtime', 'sd-u19-data-flow'],
    ['sd-u20-availability', 'sd-u21-resilience', 'sd-u22-coordination', 'sd-u23-operations'],
    ['sd-u24-core-cases', 'sd-u25-social-realtime', 'sd-u27-reliable-money', 'sd-u28-mocks'],
  ],
};
const DRAWN = {
  python: { shape: 'terraces', rooms: Object.fromEntries(PLANS.python.flat().map((id, i) => [id, ROOMS[i + 1]])) },
  'system-design': { shape: 'office', rooms: Object.fromEntries([...POST_1, ...POST_2].map((R) => [R.unit, R])) },
};
// the units of a course that the drawn house has no room for of its own
export const undrawn = (courseId, story) => story.units.filter((u) => !DRAWN[courseId]?.rooms[u.id]).map((u) => u.id);

// A house: { key, rooms: [null, room of unit 1, …], floors: [{ units, stage (its index; null where the floor goes on), stairs, x, w }],
//   place: { n: { x, y, w } }, W: how wide the floors are, top: where the roof begins, box: { x, y, w, h } of the whole drawing, shape: whose roof it has }
function build(key, shape, floors, rooms, W, over) {
  const place = {};
  const list = floors.map((f, i) => {
    const x = f.x || 0, y = floorTop(i);
    let at = x;
    f.units.forEach((n, j) => { const w = f.widths?.[j] ?? (W - x) / f.units.length; place[n] = { x: at, y, w }; at += w; });
    return { stage: null, stairs: null, x, ...f, y };
  });
  const top = floorTop(list.length - 1) - SL;
  const box = { x: -40, y: top - over, w: W + 150, h: over - top + 28 };
  return { key, shape, floors: list, rooms, place, W, top, box, viewBox: `${box.x} ${box.y} ${box.w} ${box.h}` };
}
const floorTop = (i) => -(i + 1) * (FH + SL) + SL;

const PER_FLOOR = 5; // more rooms than this on one floor are too small to tell apart
// The floors of a story: one for each stage, two or more where a stage has too many units for one.
function floorsOf(story, x = () => 0) {
  const floors = [];
  story.stages.forEach((s, i) => {
    // as even as can be: six units make three and three, never five and one
    const parts = Math.ceil(s.units.length / PER_FLOOR), each = Math.ceil(s.units.length / parts);
    for (let k = 0; k < s.units.length; k += each) floors.push({ units: s.units.slice(k, k + each).map((u) => u.n), stage: k ? null : i, stairs: k + each >= s.units.length ? i : null, x: x(floors.length) });
  });
  return floors;
}

// What finishing a unit's project is called in each house, and what the page of a unit says of it.
const WORDS = {
  python: { finish: 'Light the stove', sign: 'fire', done: 'The stove is burning too.', open: 'The stove waits for your project.' },
  'system-design': { finish: 'Put your stamp on it', sign: 'tick', done: 'Your project has its stamp too.', open: 'Your project still waits for its stamp.' },
};
export const wordsOf = (courseId) => WORDS[courseId] || { finish: 'Finish the project', sign: 'tick', done: 'Your project is done too.', open: 'Your project is still to come.' };

const made = new Map();
function general(courseId, story) {
  const floors = floorsOf(story);
  if (!floors.length) return null;
  const W = Math.max(2, Math.min(3, Math.max(...floors.map((f) => f.units.length)))) * 250;
  const rooms = [null];
  for (const f of floors) for (const n of f.units) rooms[n] = furnished(n - 1, Math.round(W / f.units.length));
  return build(`own|${courseId}|${floors.map((f) => f.units.length).join()}`, 'home', floors, rooms, W, 104);
}

// A drawn house. A floor gives its drawn rooms their own widths, shared out over the floor; a large room of Python (1000 wide)
// and a furnished one take the middle width of the others.
function drawn(courseId, { shape, rooms: own }, story) {
  const W = 750, byN = Object.fromEntries(story.units.map((u) => [u.n, u]));
  const floors = floorsOf(story, (i) => (shape === 'terraces' && i >= 4 ? 150 : 0));
  if (!floors.length) return null;
  const rooms = [null];
  for (const f of floors) {
    const sizes = f.units.map((n) => own[byN[n].id]?.w), known = sizes.filter((w) => w && w < 1000);
    const usual = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
    const weight = sizes.map((w) => (w && w < 1000 ? w : usual)), sum = weight.reduce((a, b) => a + b, 0);
    f.widths = weight.map((w) => ((W - f.x) * w) / sum);
    f.units.forEach((n, j) => { rooms[n] = own[byN[n].id] || furnished(n - 1, Math.round(f.widths[j])); });
  }
  // the terrace is on the fourth floor's roof, so a shorter house has the plain one
  const roof = shape === 'terraces' && floors.length < 5 ? 'home' : shape;
  return build(`${courseId}|${story.units.map((u) => u.id).join()}|${floors.map((f) => f.units.length).join()}`, roof, floors, rooms, W, 116);
}

export function houseOf(courseId, story) {
  const key = `${courseId}|${story.stages.map((s) => s.units.map((u) => u.id).join()).join('/')}`;
  if (!made.has(key)) made.set(key, DRAWN[courseId] ? drawn(courseId, DRAWN[courseId], story) : general(courseId, story));
  return made.get(key);
}

// A course that is still being made: two floors stand, the next is being set up inside its scaffold.
let half;
export function unfinished() {
  if (half) return half;
  let n = 0;
  const stages = [3, 2].map((k) => ({ passed: false, units: Array.from({ length: k }, () => ({ n: ++n, lessons: [], lit: 0, half: 0 })) }));
  const rooms = [null, ...[0, 1, 2].map((i) => furnished(i, 250)), ...[3, 4].map((i) => furnished(i, 375))];
  half = build('making', 'scaffold', floorsOf({ stages }), rooms, 750, 190);
  return Object.assign(half, { story: { stages, units: stages.flatMap((s) => s.units) } });
}

// The rooms of a house, as they are lit: { lamps: { n: [one number per lamp] }, exams: [one per stage] }. full: every lamp.
export function lightOf(H, story, full) {
  const lamps = Object.fromEntries(story.units.filter((u) => H.rooms[u.n]).map((u) => [u.n, full ? H.rooms[u.n].lamps.map(() => 1) : roomLamps(u, H.rooms[u.n].lamps.length)]));
  return { lamps, exams: story.stages.map((s) => (full || s.passed ? 1 : 0)) };
}
export const lightKey = (st) => `${Object.values(st.lamps).map((v) => v.join('')).join('.')}|${st.exams.join('')}`;

let ids = 0;
// The whole house, open at the front. th: 'night' or 'day'. asleep: nobody lives there yet. The names of its floors are words of the page, not of the picture.
export function drawHouse(H, th, st, { asleep } = {}) {
  const nt = th !== 'day', c = pal(nt ? 'nd' : 'ds'), lit = pal(nt ? 'nl' : 'dl');
  const cream = nt ? '#2c4a59' : '#e9ebe3', cream2 = nt ? '#203a48' : '#cfd8d6', wall = nt ? '#1a323f' : '#dfe4de', edge = nt ? '#3d6071' : '#ffffff', shade = nt ? '#0c1b25' : '#a9b9bd';
  const { W, floors, top } = H, tx = W + 9, tw = 86;
  const stair = ({ y, stairs }) => {
    const v = stairs != null && st.exams[stairs], id = `st${++ids}`;
    const flight = (C) => B(tx + 8, y, tw - 16, FH, C('#d8b98a')) + N(8, (k) => B(tx + 8 + (k * (tw - 16)) / 8, y + FH - ((k + 1) * FH) / 8.6, (tw - 16) / 8 + 0.4, ((k + 1) * FH) / 8.6, C(k % 2 ? '#a9693f' : '#b8764a'))) + S_(`M${tx + 12} ${y + FH - 40}L${tx + tw - 12} ${y + FH - 118}`, C('#5a3420'), 2) + B(tx + 18, y + 14, 14, 20, nt ? '#1c4054' : '#cfe6ee', 7);
    return `<clipPath id="${id}"><rect x="${tx + 8}" y="${y}" width="${tw - 16}" height="${FH}"/></clipPath><g clip-path="url(#${id})">${flight(c)}${v ? `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${tx}" y="${y}" width="${tw}" height="${FH}"><circle cx="${tx + 43}" cy="${y + 26}" r="96" fill="url(#hole)"/></mask><g mask="url(#${id}m)">${flight(lit)}</g>${nt ? O(tx + 52, y + 22, 24, 'url(#halo)') : ''}${O(tx + 52, y + 22, 3.5, '#fff6da')}` : ''}</g>`;
  };
  const room = (n) => {
    const p = H.place[n], R = H.rooms[n], id = `rc${++ids}`, inside = scene(R, th, st.lamps[n]);
    const k = R.w === 1000 ? 1 : Math.min(1, p.w / R.w);
    return `<g class="room" data-u="${n}" transform="translate(${n1(p.x)} ${p.y})"><clipPath id="${id}"><rect width="${n1(p.w)}" height="${FH}"/></clipPath><g clip-path="url(#${id})">${R.w === 1000 ? `<svg width="${n1(p.w)}" height="${FH}" viewBox="0 284 1000 416" preserveAspectRatio="xMidYMax slice">${inside}</svg>` : `<g transform="translate(${n1((p.w - R.w * k) / 2)} ${n1(FH * (1 - k))})${k < 0.999 ? ` scale(${k.toFixed(4)})` : ''}">${inside}</g>`}</g>${B(p.w - 2.5, 0, 5, FH, wall)}</g>`;
  };
  // the walls behind the floors, and the tower of the stairs
  let s = floors.map((f) => B(f.x - 9, f.y - SL, W + 18 - f.x, FH + SL, wall)).join('') + D(`M${tx} 0V${top - 40}q0 -30 43 -30t43 30V0z`, cream2) + B(tx + tw - 5, top - 40, 5, 40 - top, edge, 0, ' opacity=".3"');
  s += floors.map(stair).join('') + floors.map((f) => f.units.map(room).join('')).join('');
  for (const f of floors) s += B(f.x - 17, f.y - SL, W + 34 - f.x, SL, cream) + B(f.x - 17, f.y - SL, W + 34 - f.x, 2.4, edge, 0, ' opacity=".6"') + B(f.x - 17, f.y - 2, W + 34 - f.x, 4, shade, 0, ' opacity=".55"') + B(f.x - 9, f.y - SL, 9, FH + SL + (f.x ? SL : 0), cream2);
  s += B(W, top, 9, -top, cream2);
  const K = { c, th, nt, asleep, cream, cream2, edge, wall, shade, top, W, tx, tw };
  s += { terraces, office, home, scaffold }[H.shape](K, floors);
  return s + B(-26, 0, W + 140, 12, cream2) + B(-26, 0, W + 140, 2.4, edge, 0, ' opacity=".5"');
}

// Python's: a terrace on the fourth floor, a water tank and an aerial on the roof.
function terraces({ c, cream, cream2, edge, top }, floors) {
  const ty = floors[3].y - SL, ry = top;
  return S_(`M-10 ${ty - 26}H134`, edge, 2.4) + N(13, (k) => S_(`M${-8 + k * 12} ${ty - 26}V${ty}`, cream, 1.6)) + plant(c, 18, ty, 1.7) + plant(c, 46, ty, 1.2, 1) + D(`M78 ${ty}l4 -20h26l4 20M80 ${ty - 20}l-6 -20`, 'none', ` stroke="${edge}" stroke-width="2.4" stroke-linecap="round"`) + B(116, ty - 14, 14, 14, c('#c8704a'), 1) + plant(c, 123, ty - 10, 0.9)
    + B(141, ry - 12, 618, 12, cream) + B(141, ry - 12, 618, 2.2, edge, 0, ' opacity=".6"') + B(196, ry - 54, 64, 34, cream2, 5) + B(196, ry - 54, 64, 5, edge, 2, ' opacity=".5"') + [204, 226, 246].map((x) => B(x, ry - 22, 4, 12, cream2)).join('') + S_(`M640 ${ry - 12}v-52M628 ${ry - 58}h24M631 ${ry - 50}h18M634 ${ry - 42}h12`, edge, 1.8) + plant(c, 330, ry - 11, 1.5) + plant(c, 366, ry - 11, 1.1, 1) + plant(c, 560, ry - 11, 1.3);
}

// The post office: a parapet with its name, a gable with a clock over it, a flag with a letter, and the tubes going in.
function office({ c, nt, cream, cream2, edge, top, W }) {
  const m = W / 2, face = nt ? '#ffe2a4' : '#fffdf2', ink = nt ? '#2b1a04' : '#3a4a52';
  return B(-17, top - 14, W + 34, 14, cream) + B(-17, top - 14, W + 34, 2.4, edge, 0, ' opacity=".6"')
    + D(`M${m - 150} ${top - 14}V${top - 44}H${m - 52}L${m} ${top - 104}L${m + 52} ${top - 44}H${m + 150}V${top - 14}z`, cream2) + S_(`M${m - 150} ${top - 44}H${m - 52}L${m} ${top - 104}L${m + 52} ${top - 44}H${m + 150}`, edge, 2.4, ' opacity=".7"')
    + (nt ? O(m, top - 62, 40, 'url(#halo)') : '') + O(m, top - 62, 20, c('#4a5863')) + O(m, top - 62, 17, face) + N(12, (i) => { const a = (i * Math.PI) / 6; return S_(`M${n1(m + Math.sin(a) * 13.6)} ${n1(top - 62 - Math.cos(a) * 13.6)}L${n1(m + Math.sin(a) * 15.4)} ${n1(top - 62 - Math.cos(a) * 15.4)}`, ink, 1.4); }) + S_(`M${m} ${top - 62}V${top - 73}M${m} ${top - 62}L${m + 7} ${top - 57}`, ink, 2.2)
    + T(m, top - 22, 14, 'POST OFFICE', nt ? '#ffd391' : '#6f4200', ' letter-spacing="4"')
    + S_(`M70 ${top - 14}V${top - 92}`, edge, 2.4) + D(`M71 ${top - 91}q18 -7 34 0t30 -1v30q-14 7 -30 1t-34 0z`, c('#c8553d')) + D(`M90 ${top - 84}h26v16h-26z`, c('#fbf3df')) + S_(`M90 ${top - 84}l13 9l13 -9`, c('#8a3f30'), 1.4)
    + [600, 640].map((x) => S_(`M${x} ${top - 14}V${top - 50 - (x - 600) / 2}Q${x} ${top - 66 - (x - 600) / 2} ${x + 16} ${top - 66 - (x - 600) / 2}H${W + 150}`, c('#6f8791'), 12) + S_(`M${x} ${top - 14}V${top - 50 - (x - 600) / 2}Q${x} ${top - 66 - (x - 600) / 2} ${x + 16} ${top - 66 - (x - 600) / 2}H${W + 150}`, c('#b7d0d2'), 5, ' opacity=".5"') + B(x - 9, top - 26, 18, 12, c('#c99a3f'), 1)).join('');
}

// Any other course's: a tiled roof with a round window, and a chimney with a little smoke.
function home({ c, nt: night, asleep, cream, edge, top, W }) {
  const nt = night && !asleep, m = W / 2, tile = c('#a8553d'), tile2 = c('#8e4532'), y = top, h = 84;
  const rows = N(5, (r) => { const q = (r + 0.5) / 5, x0 = -24 + (m - 60) * q * 0.55, x1 = W + 24 - (m - 60) * q * 0.55; return S_(`M${n1(x0)} ${n1(y - h * q)}H${n1(x1)}`, tile2, 1.8); });
  const inset = (m - 60) * 0.55;
  return B(W * 0.2 - 15, y - h - 14, 30, 60, c('#b98a68')) + B(W * 0.2 - 19, y - h - 18, 38, 7, cream) + [[0, -30, 6], [8, -44, 9]].map(([dx, dy, r]) => O(W * 0.2 + dx, y - h + dy + 8, r * 0.8, edge, ' opacity=".35"')).join('')
    + D(`M-26 ${y}L${n1(-26 + inset)} ${y - h}H${n1(W + 26 - inset)}L${W + 26} ${y}z`, tile) + rows + B(-28, y - 3, W + 56, 5, cream, 2)
    + D(`M${m - 34} ${y}V${y - 34}q0 -30 34 -30t34 30V${y}z`, cream) + O(m, y - 33, 19, nt ? '#ffd391' : night ? '#16364a' : '#cfe6ee') + (nt ? O(m, y - 33, 42, 'url(#halo)') : '') + O(m, y - 33, 19, 'none', ` stroke="${edge}" stroke-width="3"`) + S_(`M${m} ${y - 52}V${y - 14}M${m - 19} ${y - 33}H${m + 19}`, edge, 2.6);
}

// Not finished: the posts and the first bricks of the next floor, the scaffold with its planks, a ladder, and the hoist.
function scaffold({ c, cream, edge, top, W }) {
  const y = top - 14, pole = c('#c99a5f'), plank = c('#a9683f'), brick = c('#b7604d');
  const posts = N(4, (i) => B(8 + i * ((W - 28) / 3), y - 92, 12, 92, cream));
  const wall = N(3, (r) => N(14 - r * 4, (i) => B(24 + i * 26 + (r % 2) * 12, y - 12 - r * 13, 24, 11, brick, 1)));
  const poles = [-26, W * 0.34, W * 0.67, W + 20].map((x) => S_(`M${n1(x)} 0V${y - 148}`, pole, 5)).join('');
  const planks = [y - 118, y + 6, y + 132].map((q) => B(-40, q, W + 76, 7, plank, 1) + S_(`M-26 ${q - 34}H${W + 20}`, pole, 2.4)).join('');
  const lx = W * 0.8, ladder = S_(`M${lx} ${y}l16 -118M${lx + 26} ${y}l16 -118`, pole, 4) + N(7, (i) => S_(`M${n1(lx + 2 + i * 2.2)} ${y - 12 - i * 16}h26`, pole, 3));
  const hx = W * 0.5, hoist = S_(`M${hx} ${y - 118}V${y - 168}H${hx + 74}M${hx} ${y - 142}l28 -26`, pole, 5) + S_(`M${hx + 66} ${y - 166}v34`, edge, 1.8) + B(hx + 50, y - 132, 32, 14, brick, 1);
  return B(-17, y, W + 34, 14, cream) + B(-17, y, W + 34, 2.4, edge, 0, ' opacity=".6"') + posts + wall + poles + planks + ladder + hoist;
}
