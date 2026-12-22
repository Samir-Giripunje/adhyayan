import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFlowchart, conceptMapFor, layoutDag } from '../../app/core/mermaid.js';
import { loadCourseBundle } from '../../tools/node.mjs';

test('parses the unit concept maps: quoted labels, hyphenated ids and edges', () => {
  const u = loadCourseBundle('embeddings-semantic-search').units['emb-u1-meaning'];
  const g = parseFlowchart(u.concept_map);
  assert.equal(g.direction, 'TD');
  assert.deepEqual(g.nodes.map((n) => n.id), ['emb-keyword-gap', 'emb-features', 'emb-cosine', 'emb-model', 'emb-search']);
  assert.equal(g.nodes[2].label, '1.3 Dot product and cosine');
  assert.deepEqual(g.edges.map((e) => `${e.from}>${e.to}`), ['emb-features>emb-cosine', 'emb-cosine>emb-model', 'emb-model>emb-search', 'emb-cosine>emb-search']);
});

test('edge labels, dashed edges and bare nodes; non-flowcharts and unknown syntax are rejected', () => {
  const g = parseFlowchart('graph LR\n  a[Alpha]\n  a -->|uses| b\n  b -.-> c\n  %% comment');
  assert.equal(g.direction, 'LR');
  assert.deepEqual(g.nodes.map((n) => `${n.id}:${n.label}`), ['a:Alpha', 'b:b', 'c:c']);
  assert.equal(g.edges[1].dashed, true);
  assert.throws(() => parseFlowchart('sequenceDiagram\n a->>b: hi'), /not a Mermaid flowchart/);
  assert.throws(() => parseFlowchart('flowchart TD\n a --- b --- c ---'), /unsupported line/);
});

test('a stub unit gets a generated map from its topics and in-unit requires; the layout layers by longest path', () => {
  const unit = { topics: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] };
  const topics = { x: { title: 'X' }, y: { title: 'Y "q"', requires: [{ topic: 'x' }, { topic: 'outside' }] }, z: { title: 'Z', requires: ['x', 'y'] } };
  const src = conceptMapFor(unit, topics, { x: '1.1' });
  const g = parseFlowchart(src);
  assert.equal(g.nodes[0].label, '1.1 X');
  assert.equal(g.nodes[1].label, "Y 'q'");
  assert.deepEqual(g.edges.map((e) => `${e.from}>${e.to}`), ['x>y', 'x>z', 'y>z']);
  const L = layoutDag(g);
  assert.deepEqual(L.layers, [['x'], ['y'], ['z']]);
  assert.deepEqual([L.width, L.height], [1, 3]);
});

test('a node named on its arrow line keeps its label', () => {
  const g = parseFlowchart('flowchart TD\n  A["Proxy: TLS ends here (yes)"] --> B[Server]\n  B -->|then| C["Database: rows [1]"]\n  A --> C');
  assert.deepEqual(g.nodes.map((n) => n.label), ['Proxy: TLS ends here (yes)', 'Server', 'Database: rows [1]']);
  assert.deepEqual(g.edges.map((e) => `${e.from}${e.to}`), ['AB', 'BC', 'AC']);
});

test('a label written on an arrow is kept', () => {
  const g = parseFlowchart('flowchart TD\n  A -->|hit| B\n  A -.->|"a miss"| C\n  B --> C');
  assert.deepEqual(g.edges.map((e) => e.label), ['hit', 'a miss', undefined]);
});
