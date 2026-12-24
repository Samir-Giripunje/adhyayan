// near-cells against the map of the lesson "Who is near?": a copy of its scene.json, the states its states.py printed
// (states.txt) and the four screens that show the tool (screens.json: their params without the places, and their tasks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nearParams, nearState, nearVars } from '../../app/core/near.js';
import { checkVisual } from '../../app/core/vstate.js';

const file = (f) => readFileSync(new URL(`../fixtures/near-cells/${f}`, import.meta.url), 'utf8');
const SCENE = JSON.parse(file('scene.json'));
const P = nearParams({ width: SCENE.size[0], height: SCENE.size[1], radius: SCENE.radius, sizes: SCENE.sizes, capacity: SCENE.capacity, start: SCENE.start, places: SCENE.places });
const STATES = file('states.txt').split('\n').map((l) => l.match(/^(.+?)\s+at \((.+?), (.+?)\) size (\S+) around (\d) split (\d): (\{.*\})$/)).filter(Boolean)
  .map(([, name, x, y, size, around, split, want]) => ({ name, at: [+x, +y], size: +size, around: around === '1', split: split === '1', want: JSON.parse(want.replaceAll("'", '"')) }));

test('the split of the lesson’s map: 82 squares, none with more than 12 places', () => {
  const [, squares, fullest] = file('states.txt').match(/quadtree squares (\d+) fullest (\d+)/);
  assert.equal(P.places.length, 400);
  assert.equal(P.leaves.length, +squares);
  assert.equal(P.leaves.length, 82);
  assert.equal(Math.max(...P.leaves.map((l) => l.n)), +fullest);
});

test('every state the lesson’s script printed', () => {
  assert.equal(STATES.length, 10);
  for (const s of STATES) {
    const st = nearState(P, s);
    const got = nearVars(P, s, st);
    // the nearest place among all those looked at, as the script has it
    const looked = P.places.filter((_, i) => st.states[i] === 'given' || st.states[i] === 'far').map((p) => Math.hypot(p[0] - s.at[0], p[1] - s.at[1]));
    got.nearest_m = Math.round(st.nearest.d * 1000);
    got.given_m = Math.round(Math.min(...looked) * 1000);
    for (const [k, v] of Object.entries(s.want)) assert.equal(got[k], v, `${s.name}: ${k}`);
  }
});

test('the four screens with the map: each task is false at the start and can be done', () => {
  const screens = JSON.parse(file('screens.json'));
  assert.deepEqual(screens.map((s) => s.block.params.controls), [[], ['around'], ['size'], ['split']]);
  for (const s of screens) assert.deepEqual(checkVisual({ ...s.block, params: { ...s.block.params, places: SCENE.places } }), [], s.screen);
});
