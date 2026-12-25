// The furnished rooms of any other course: a study, a reading corner, a schoolroom, a workshop, a map room and a room to
// the garden, as wide as their floor gives them. They say "somebody learns here" and nothing about the subject.
import { B, O, E, D, S_, G, N, shell, pend, pane, books, plant, frame, mug, night } from './art.js';
import { slate, sheet, stool, dial } from './post-kit.js';

// what stands in the middle, from -66 to 66
const FURNISHED = [
  // a study: the desk under the window, a book open on it
  (c, m) => pane(c, m, -30, 12, 60, 38) + B(-56, 68, 112, 4.4, c('#c08a55'), 1) + B(-52, 72.4, 34, 23, c('#a9683f'), 1) + N(2, (i) => B(-49.5, 75 + i * 9.8, 29, 8, c('#c08a55'), 0.6) + O(-35, 79 + i * 9.8, 1, c('#6b4630'))) + B(48, 72, 3.4, 23, c('#8a5433'))
    + D('M-17 68q8 -4 17 -.6q9 -3.400 17 .6l-2 -5q-7 -2.600 -15 0q-8 -2.600 -15 0z', c('#fbf3df')) + S_('M0 63v4.600', c('#b9a987'), 0.8) + S_('M-13 64.800q5 -1.400 10 0M4 64.800q5 -1.400 9 0', c('#8b8f8c'), 0.7) + books(c, 26, 68, 24, 15, 5) + mug(c, -28, 68, 0.62, '#c8553d')
    + S_('M-44 68L-49 54L-40 45', c('#2f6b66'), 2) + D('M-46 47q1 -8 9 -8l6 8q-7 4 -15 0z', c('#3f8a83')) + B(6, 78, 22, 3.4, c('#e0a43a'), 1.4) + S_('M9 81l-2 14M25 81l2 14', c('#8a5433'), 2),
  // a reading corner: a full bookcase, an armchair
  (c) => B(-62, 14, 62, 81, c('#6b4630'), 1.5) + B(-59.500, 16.500, 57, 76, c('#4a2b19')) + [34, 53, 72, 91].map((y, i) => B(-60, y, 58, 2, c('#a9683f')) + (i === 1 ? books(c, -58, y, 30, 15, 11) + plant(c, -14, y, 0.5) : books(c, -58, y, 54, 15, 3 + i * 5))).join('')
    + E(36, 97, 34, 3.600, c('#8f3f4c')) + B(14, 56, 44, 34, c('#4d5f94'), 9) + B(19, 60, 34, 22, c('#6d82bd'), 7) + B(10, 70, 12, 22, c('#4d5f94'), 5) + B(50, 70, 12, 22, c('#4d5f94'), 5) + B(20, 76, 32, 9, c('#7c91ca'), 4) + B(15, 91, 3.400, 5, c('#5a3420')) + B(54, 91, 3.400, 5, c('#5a3420')) + G(35, 74, 1, -12, B(-7, -4.500, 14, 9, c('#e0a43a'), 0.8) + S_('M-4 -1.500h8', c('#fbf3df'), 1)) + frame(c, 22, 18, 30, 21, '#d9c7a0', '#3f7d78'),
  // a schoolroom: the board, two seats
  (c) => slate(c, -52, 14, 104, 48) + O(-28, 34, 8, 'none', ` stroke="${c('#f4ecd8')}" stroke-width="1.500"`) + O(4, 28, 6, 'none', ` stroke="${c('#ffd98f')}" stroke-width="1.500"`) + O(30, 40, 9, 'none', ` stroke="${c('#a8dd96')}" stroke-width="1.500"`) + S_('M-20 32L-2 29M10 31L21.500 36.500M-26 50H18', c('#f4ecd8'), 1.400) + B(-50, 61, 100, 3, c('#c08a55'), 1) + B(-20, 59.400, 9, 2, c('#fbf3df'), 1) + B(20, 58, 9, 3.600, c('#c8553d'), 1)
    + [-30, 26].map((x) => B(x - 20, 76, 40, 3.400, c('#c98d56'), 1) + S_(`M${x - 15} 79l-3 16M${x + 15} 79l3 16`, c('#7d4a2c'), 2.400) + stool(c, x) + sheet(c, x - 12, 73.500, 14, 2.500) + S_(`M${x + 6} 75.500l7 -4`, c('#e0a43a'), 1.300)).join(''),
  // a workshop: tools on the wall, a boat half made
  (c) => B(-54, 14, 108, 40, c('#6b4630'), 1.500) + B(-51.500, 16.500, 103, 35, c('#c99a5f')) + S_('M-40 21v14', c('#7d4a2c'), 2.600) + B(-46, 20, 12, 5.400, c('#8d9aa1'), 1) + D('M-26 22h26l-3 9h-20z', c('#c6d0d2')) + B(-4, 21, 11, 7, c('#8a5433'), 2.500) + S_('M16 20v22M16 42l-3 5h6zM28 20v20', c('#8d9aa1'), 2.200) + B(26, 34, 4, 12, c('#c8553d'), 1.400) + O(42, 32, 7, 'none', ` stroke="${c('#8d9aa1')}" stroke-width="2.600"`) + B(40.500, 39, 3.400, 9, c('#8d9aa1'), 1)
    + B(-58, 72, 116, 5, c('#c08a55'), 1) + B(-54, 77, 5, 18, c('#7d4a2c')) + B(49, 77, 5, 18, c('#7d4a2c')) + B(-50, 87, 100, 3, c('#8a5433'), 1) + D('M-26 71l-7 -9q34 5 62 -1l-9 10z', c('#d0a06a')) + S_('M0 62V44M0 46l14 13H0', c('#fbf3df'), 1.600) + S_('M-22 64v5M-12 65v5M10 65v5M19 63.500v5', c('#8a5433'), 1.200) + B(-48, 65, 9, 7, c('#4b6fa5'), 1) + S_('M-46 65v-7M-42 65v-9', c('#e0a43a'), 1.400) + B(-30, 80, 16, 7, c('#a9683f'), 0.800) + B(6, 81, 24, 6, c('#c8a05a'), 0.800),
  // a map room: a globe, a chart with a way drawn on it
  (c) => B(-54, 12, 76, 46, c('#6b4630'), 1.500) + B(-51.500, 14.500, 71, 41, c('#a9cbd0')) + D('M-46 26q10 -9 20 -2t10 10t-14 6t-16 -14zM-4 20q9 -4 14 5t-6 14t-13 -8t5 -11zM-20 46q9 -4 16 1t-6 5t-10 -6z', c('#8fae6b')) + S_('M-34 32Q-18 16 2 30T-8 48', c('#c8413a'), 1.400, ' stroke-dasharray="2.500 2.200"') + O(-34, 32, 1.700, c('#c8413a')) + O(-8, 48, 1.700, c('#c8413a'))
    + B(-58, 71, 78, 4.400, c('#c08a55'), 1) + B(-54, 75, 3.400, 20, c('#8a5433')) + B(12, 75, 3.400, 20, c('#8a5433')) + G(-30, 68, 1, -4, B(-14, -2.600, 30, 5, c('#eaf2f6'), 2.400) + O(16, -0.100, 2.500, c('#bcd0dc'))) + books(c, -8, 71, 20, 12, 8)
    + S_('M44 89V82M30 92h28', c('#8a5433'), 3) + O(44, 62, 18, c('#4b8fb5')) + D('M34 50q8 -6 13 0t-4 10t-9 0t0 -10zM46 66q8 -4 11 1t-5 10t-8 -3t2 -8z', c('#8fae6b')) + S_('M52 43.500A20.500 20.500 0 1 1 32 79', c('#c99a3f'), 2.200) + S_('M44 41v4M44 80v4', c('#c99a3f'), 2),
  // a room to the garden: plants at a wide window, the tea ready
  (c, m) => pane(c, m, -52, 10, 48, 50) + pane(c, m, 6, 10, 48, 50) + (night(m) ? '' : S_('M-44 52q6 -10 12 0M20 53q6 -10 12 0', c('#7fae8a'), 2)) + plant(c, -38, 62, 0.9) + plant(c, -16, 62, 0.7, 1) + plant(c, 20, 62, 0.8, 1) + plant(c, 42, 62, 0.95)
    + E(0, 72, 34, 4, c('#c98d56')) + B(-2, 74, 4, 18, c('#8a5433')) + S_('M-13 95L0 88L13 95', c('#8a5433'), 3) + D('M-10 71q-3 -11 8 -11t8 11z', c('#c8553d')) + S_('M6 65q7 0 8 -5M-10 63q-7 0 -5 6', c('#c8553d'), 2) + mug(c, 19, 71.500, 0.6, '#f4ecd8') + mug(c, -22, 71.500, 0.6, '#e0a43a') + stool(c, -44) + stool(c, 44),
];
const WALLS = [
  { wall: '#4d7f86', low: '#365f66', tint: '#5d8f96' }, { wall: '#c98a6b', low: '#a8614b', tint: '#d59a7c' }, { wall: '#87965c', low: '#62703d', tint: '#97a56c' }, { wall: '#8a5f78', low: '#6c455d', tint: '#987088' },
  { wall: '#c9a45e', low: '#9a7638', tint: '#d8b878' }, { wall: '#5f7f9c', low: '#46637e', tint: '#7090ac' }, { wall: '#b7604d', low: '#8e4536', tint: '#c4705c' },
];
const SHADES = ['#e0a43a', '#3f7d78', '#c8553d', '#f4ecd8'];

// the i-th room of a course (from 0), w wide
export function furnished(i, w) {
  const kind = i % FURNISHED.length, mid = w / 2, side = mid - 66;
  const hang = (x, s) => ({ ...pend(x, 9, s, SHADES[(i * 3 + kind) % 4]), r: 150 });
  return {
    w,
    lamps: w < 180 ? [hang(mid, 0.6)] : [hang(mid - w * 0.22, 0.65), hang(mid + w * 0.22, 0.65)],
    draw: (c, m) => shell(c, w, { ...WALLS[i % WALLS.length], pat: 'sdgt'[i % 4] })
      + (side > 40 ? N(2, (k) => { const x = k ? mid + 66 + side / 2 : side / 2; return (k + i) % 2 ? B(x - 13, 58, 26, 37, c('#a9683f'), 1.2) + N(3, (n) => B(x - 11, 61 + n * 11, 22, 9, c('#c08a55'), 0.6) + O(x, 65.5 + n * 11, 1, c('#6b4630'))) + plant(c, x, 58, 0.9, i % 2) + (side > 60 ? frame(c, x - 15, 14, 30, 22, '#d9c7a0', '#7a4b6b') : '') : plant(c, x, 95, 1.7, i % 2) + dial(c, x, 28, 9, 9, 10); }) : '')
      + G(mid, 0, 1, 0, FURNISHED[kind](c, m)),
  };
}

// Where a learner is tested: a unit test, a stage's exam, practice, the recall before a lesson. A unit's room explains its
// unit, so beside a question about it the room would help to answer. Every course has this one hall in its place: the
// door, the clock and two lamps, which burn brighter as the answers come.
export const HALL = {
  w: 150,
  lamps: [{ ...pend(34, 12, 0.7, '#e0a43a'), r: 150 }, { ...pend(116, 12, 0.7, '#e0a43a'), r: 150 }],
  draw: (c) => shell(c, 150, { wall: '#6f8895', low: '#53707f', tint: '#8098a5' })
    + B(56, 36, 38, 59, c('#e9d9b4'), 1.5) + B(60, 40, 30, 55, c('#7d4a2c')) + B(64, 45, 22, 20, c('#8f5836'), 1) + B(64, 70, 22, 20, c('#8f5836'), 1) + O(85, 68, 1.6, c('#e0b24a')) + B(52, 93, 46, 2, c('#c08a55'))
    + dial(c, 75, 19, 11, 10, 10),
};
