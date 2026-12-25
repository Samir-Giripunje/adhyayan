// The house of every course: each unit has a room, each room a place in the house, and every room can be drawn in every light.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { houseOf, wordsOf, undrawn, PLANS } from '../../app/looks/house/houses.js';
import { ROOMS, scene } from '../../app/looks/house/art.js';
import { HALL } from '../../app/looks/house/rooms.js';
import { highWall } from '../../app/looks/house/high.js';
import { wallBox, noWires, oneWindow } from '../../app/looks/house/far.js';
import { SILLS } from '../../app/looks/house/sill.js';

// A course of so many units in each stage, as storyOf() gives it; and one of named units.
const named = (...stages) => { let n = 0; const st = stages.map((ids, i) => ({ id: `s${i}`, n: i + 1, title: `Stage ${i + 1}`, units: ids.map((id) => ({ id, n: ++n, lessons: [] })) })); return { stages: st, units: st.flatMap((s) => s.units) }; };
const course = (...sizes) => { let k = 0; return named(...sizes.map((size) => Array.from({ length: size }, () => `u${++k}`))); };
const inside = (H, n) => { const p = H.place[n], f = H.floors.find((x) => x.rooms?.includes(n) || x.y === p.y); return p.w > 40 && p.x >= f.x - 0.5 && p.x + p.w <= H.W + 0.5; };

const PY = named(...PLANS.python), SD = named(...PLANS['system-design']);

test('Python and the post office keep the shape they were drawn in; every unit has its own room', () => {
  const py = houseOf('python', PY), sd = houseOf('system-design', SD);
  assert.equal(py.shape, 'terraces');
  assert.equal(sd.shape, 'office');
  assert.deepEqual([...undrawn('python', PY), ...undrawn('system-design', SD)], []);
  for (const [H, n] of [[py, 21], [sd, 29]]) {
    for (let i = 1; i <= n; i++) { assert.ok(H.rooms[i]?.draw, `room ${i}`); assert.ok(inside(H, i), `place ${i}`); }
    assert.equal(new Set(H.rooms.slice(1).map((r) => r.draw)).size, n);
  }
  assert.match(wordsOf('system-design').sign, /\S/);
});

test('a room stays with its unit when units come, go or move; a unit without a drawing gets a furnished one', () => {
  const plan = PLANS['system-design'], whole = houseOf('system-design', SD);
  const rooms = (H, story) => Object.fromEntries(story.units.map((u) => [u.id, H.rooms[u.n].draw]));
  const before = rooms(whole, SD);
  // a new unit in the middle, one gone, two the other way round
  const moved = named(plan[0], [...plan[1], 'sd-new-unit'], plan[2].slice(1), [plan[3][1], plan[3][0], plan[3][2]], ...plan.slice(4));
  const H = houseOf('system-design', moved), after = rooms(H, moved);
  assert.equal(H.shape, 'office');
  assert.deepEqual(undrawn('system-design', moved), ['sd-new-unit']);
  for (const u of moved.units) {
    if (u.id !== 'sd-new-unit') assert.equal(after[u.id], before[u.id], u.id);
    assert.ok(inside(H, u.n), `place of ${u.id}`);
  }
  assert.equal(typeof after['sd-new-unit'], 'function');
  assert.ok(!Object.values(before).includes(after['sd-new-unit']));
  const python = named(PLANS.python[0].slice(1), ...PLANS.python.slice(1)), P = houseOf('python', python);
  assert.equal(P.shape, 'terraces');
  assert.equal(P.rooms[1].draw, ROOMS[2].draw, 'the second unit keeps its room when the first has gone');
  assert.equal(houseOf('python', named(['py-u1-first-steps'])).shape, 'home', 'a Python of one floor has no terrace');
});

// The courses as they are now, where their folder is at hand (beside the app, or ADHY_REAL_CONTENT).
const CONTENT = [process.env.ADHY_REAL_CONTENT, '../house-content', '../adhyayan-courses'].filter(Boolean)
  .map((p) => resolve(dirname(fileURLToPath(import.meta.url)), '../..', p)).find((p) => existsSync(join(p, 'courses/system-design/course.json')));

test('every unit of the real Python and System Design has a drawing of its own', { skip: !CONTENT && 'no course folder beside the app' }, () => {
  for (const id of ['python', 'system-design']) {
    const c = JSON.parse(readFileSync(join(CONTENT, 'courses', id, 'course.json'), 'utf8'));
    const story = named(...c.stages.map((s) => s.units));
    assert.deepEqual(undrawn(id, story), [], `${id}: units with no room of their own (app/looks/house)`);
    assert.deepEqual(c.stages.map((s) => s.units), PLANS[id], `${id}: the plan in houses.js, from which an unopened house is guessed`);
  }
});

test('any other course gets a furnished house of its own size', () => {
  for (const stages of [[1], [4], [2, 9], [13], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]]) {
    const c = course(...stages), H = houseOf('someone-elses', c);
    for (const u of c.units) { assert.ok(H.rooms[u.n]?.draw, `${stages}: room ${u.n}`); assert.ok(inside(H, u.n), `${stages}: place ${u.n}`); }
    const spots = c.units.map((u) => `${H.place[u.n].x}|${H.place[u.n].y}`);
    assert.equal(new Set(spots).size, spots.length, `${stages}: two units in one place`);
  }
  });

test('every room draws in both lights, lit and dark, with its high wall', () => {
  assert.doesNotMatch(scene(HALL, 'day', [1, 1]), /<text/, 'the hall of the tests says nothing');
  const all = [HALL, ...ROOMS.slice(1), ...houseOf('system-design', SD).rooms.slice(1), ...houseOf('x', course(12)).rooms.slice(1)];
  assert.equal(all.length, 1 + 21 + 29 + 12);
  for (const [i, R] of all.entries()) for (const th of ['night', 'day']) for (const lit of [0, 1]) {
    const s = scene(R, th, R.lamps.map(() => lit), R.w < 1000 ? highWall(R, i) : undefined);
    assert.doesNotMatch(s, /NaN|undefined|\[object/, `room ${i + 1}, ${th}`);
  }
});

test('the one window: things from the unit\'s own room stand on its sill, and nothing there says a word', () => {
  const c = (h) => h, drawn = Object.fromEntries(Object.entries(SILLS).map(([id, own]) => [id, own.map((draw) => draw(c)).join('')]));
  const units = [...PY.units.map((u) => [u, houseOf('python', PY)]), ...SD.units.map((u) => [u, houseOf('system-design', SD)])].filter(([u, H]) => H.rooms[u.n].w < 1000);
  assert.deepEqual(Object.keys(SILLS).sort(), units.map(([u]) => u.id).sort(), 'every unit of the two drawn houses, and no other');
  assert.equal(new Set(Object.values(drawn)).size, units.length, 'no two sills are alike');
  for (const [u, H] of units) {
    const R = H.rooms[u.n], own = SILLS[u.id];
    assert.ok(own.length >= 1 && own.length <= 2, `${u.id}: one or two things`);
    assert.doesNotMatch(drawn[u.id], /<text|NaN|undefined|\[object/, u.id);
    for (const size of [{ w: 660, h: 820 }, { w: 660, h: 300 }]) for (const th of ['night', 'day']) {
      assert.doesNotMatch(scene(noWires(R), th, R.lamps.map(() => 0.6), oneWindow(R.w / 2, wallBox(size).H, u.n, 0.5, u.id)), /NaN|undefined|\[object/, `${u.id}, ${th}`);
    }
  }
  assert.match(oneWindow(75, 100, 1, 0.5, 'no-such-unit')(c, 'nd'), /#c8704a/, 'a unit without things of its own keeps the plant');
});
