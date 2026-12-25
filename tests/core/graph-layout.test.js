import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutGraph, nextFrom, walkOn, walked, NODE_H } from '../../app/core/graph-layout.js';

const follows = {
  directed: true,
  nodes: [['nia', 'Nia', 8, 50], ['omar', 'Omar', 52, 84], ['lena', 'Lena', 24, 12], ['raj', 'Raj', 70, 50], ['asha', 'Asha Rao', 93, 50]].map(([id, label, x, y]) => ({ id, label, x, y })),
  edges: [['nia', 'omar'], ['nia', 'lena'], ['lena', 'omar'], ['omar', 'raj'], ['raj', 'nia'], ['raj', 'asha']],
};
const nums = (s) => s.match(/-?[\d.]+/g).map(Number);
// points along the drawn line and at the head's tip
const points = (e) => { const [x0, y0, cx, cy, x1, y1] = nums(e.d); const line = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y1]; }); if (e.head) line.push(nums(e.head).slice(0, 2)); return line; };
const within = ([x, y], n, by = 0) => Math.abs(x - n.x) < n.w / 2 + by && Math.abs(y - n.y) < n.h / 2 + by;

const sound = (L, where) => {
  for (const n of L.nodes) assert.ok(n.x - n.w / 2 >= 0 && n.x + n.w / 2 <= L.w && n.y - n.h / 2 >= 0 && n.y + n.h / 2 <= L.h, `${where}: ${n.id} inside the drawing`);
  L.nodes.forEach((a, i) => L.nodes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= NODE_H, `${where}: ${a.id} and ${b.id} do not lie on one another`)));
  for (const e of L.edges) for (const p of points(e)) for (const n of L.nodes) assert.ok(!within(p, n), `${where}: the arrow ${L.nodes[e.from].id} to ${L.nodes[e.to].id} enters ${n.id} at ${p.map(Math.round)}`);
};

test('arrows end at the nodes and never cross a name, in any panel', () => {
  for (const [w, h] of [[678, 420], [520, 300], [900, 600], [360, 260], [1400, 900]]) sound(layoutGraph(follows, { w, h }), `${w}x${h}`);
});

test('the graph uses its panel', () => {
  const L = layoutGraph(follows, { w: 700, h: 440 });
  const xs = L.nodes.flatMap((n) => [n.x - n.w / 2, n.x + n.w / 2]), ys = L.nodes.flatMap((n) => [n.y - n.h / 2, n.y + n.h / 2]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > L.w * 0.9 && Math.max(...ys) - Math.min(...ys) > L.h * 0.8);
});

test('two arrows between the same two stand apart, and one in the way bends round a name', () => {
  const two = layoutGraph({ directed: true, nodes: [{ id: 'a', label: 'a', x: 0, y: 0 }, { id: 'b', label: 'b', x: 10, y: 0 }], edges: [['a', 'b'], ['b', 'a']] }, { w: 600, h: 300 });
  const mid = two.edges.map((e) => points(e)[20]);
  assert.ok(Math.abs(mid[0][1] - mid[1][1]) > 30, JSON.stringify(mid));
  sound(two, 'two');
  const line = layoutGraph({ directed: true, nodes: ['a', 'b', 'c'].map((id, i) => ({ id, label: id, x: i, y: 0 })), edges: [['a', 'c']] }, { w: 600, h: 300 });
  sound(line, 'round the middle one');
});

test('strange graphs end: nodes all on one spot, many of them, none', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, label: `name ${i}`, x: 1, y: 1 }));
  const t = Date.now();
  layoutGraph({ directed: true, nodes: many, edges: many.slice(1).map((n, i) => [many[i].id, n.id]) }, { w: 500, h: 300 });
  layoutGraph({ nodes: [], edges: [['x', 'y']] }, { w: 0, h: 0 });
  assert.ok(Date.now() - t < 2000);
});

test('the walk goes on along an arrow and starts anew anywhere else', () => {
  const L = layoutGraph(follows, { w: 700, h: 440 });
  const at = (id) => L.nodes.findIndex((n) => n.id === id);
  assert.equal(nextFrom(L, -1, true).size, 5);
  assert.deepEqual([...nextFrom(L, at('nia'), true)].sort(), [at('omar'), at('lena')].sort());
  let w = walkOn(L, [], at('nia'), true);
  w = walkOn(L, w, at('omar'), true);
  w = walkOn(L, w, at('omar'), true);
  w = walkOn(L, w, at('raj'), true);
  assert.deepEqual(w, [at('nia'), at('omar'), at('raj')]);
  assert.ok(walked(w, L.edges.find((e) => e.from === at('omar')), true));
  assert.ok(!walked(w, L.edges.find((e) => e.from === at('raj') && e.to === at('nia')), true), 'against the arrow is not gone');
  assert.deepEqual(walkOn(L, w, at('lena'), true), [at('lena')]);
});
