// The house of every course: each unit has a room, each room a place in the house, and every room can be drawn in every light.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { houseOf, wordsOf } from '../../app/looks/house/houses.js';
import { ROOMS, scene } from '../../app/looks/house/art.js';
import { highWall } from '../../app/looks/house/high.js';

// A course of so many units in each stage, as storyOf() gives it.
const course = (...stages) => { let n = 0; const st = stages.map((k, i) => ({ id: `s${i}`, n: i + 1, title: `Stage ${i + 1}`, units: Array.from({ length: k }, () => ({ id: `u${++n}`, n, lessons: [] })) })); return { stages: st, units: st.flatMap((s) => s.units) }; };
const inside = (H, n) => { const p = H.place[n], f = H.floors.find((x) => x.rooms?.includes(n) || x.y === p.y); return p.w > 40 && p.x >= f.x - 0.5 && p.x + p.w <= H.W + 0.5; };

test('Python and the post office keep the shape they were drawn in; every unit has its own room', () => {
  const py = houseOf('python', course(3, 4, 5, 3, 2, 4)), sd = houseOf('system-design', course(3, 3, 3, 3, 5, 4, 4, 5));
  assert.equal(py.shape, 'terraces');
  assert.equal(sd.shape, 'office');
  for (const [H, n] of [[py, 21], [sd, 30]]) for (let i = 1; i <= n; i++) { assert.ok(H.rooms[i]?.draw, `room ${i}`); assert.ok(inside(H, i), `place ${i}`); }
  assert.equal(new Set(sd.rooms.slice(1).map((r) => r.draw)).size, 30);
  assert.match(wordsOf('system-design').sign, /\S/);
});

test('any other course gets a furnished house of its own size', () => {
  for (const stages of [[1], [4], [2, 9], [13], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]]) {
    const c = course(...stages), H = houseOf('someone-elses', c);
    for (const u of c.units) { assert.ok(H.rooms[u.n]?.draw, `${stages}: room ${u.n}`); assert.ok(inside(H, u.n), `${stages}: place ${u.n}`); }
    const spots = c.units.map((u) => `${H.place[u.n].x}|${H.place[u.n].y}`);
    assert.equal(new Set(spots).size, spots.length, `${stages}: two units in one place`);
  }
  assert.equal(houseOf('python', course(3, 3)).shape, 'home', 'a Python of another length has no drawn house');
});

test('every room draws in both lights, lit and dark, with its high wall', () => {
  const all = [...ROOMS.slice(1), ...houseOf('system-design', course(3, 3, 3, 3, 5, 4, 4, 5)).rooms.slice(1), ...houseOf('x', course(12)).rooms.slice(1)];
  assert.equal(all.length, 21 + 30 + 12);
  for (const [i, R] of all.entries()) for (const th of ['night', 'day']) for (const lit of [0, 1]) {
    const s = scene(R, th, R.lamps.map(() => lit), R.w < 1000 ? highWall(R, i) : undefined);
    assert.doesNotMatch(s, /NaN|undefined|\[object/, `room ${i + 1}, ${th}`);
  }
});
