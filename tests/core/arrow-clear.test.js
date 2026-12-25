// Every arrow of a flow or architecture drawing can be read, or the gate says which cannot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { along, at, labelFaults, arrowFaults, CLEAR } from '../../app/core/arrow-clear.js';
import { layoutDiagram } from '../../app/core/diagram-layout.js';
import { diagramIssues, arrowIssues, PANEL } from '../../app/core/diagram.js';

const down = 'M 100,0 C 100,30 100,60 100,90';
const edge = (label, d = down) => ({ pts: along(d), heads: [], label });

test('a path is read as points with the way walked so far', () => {
  const p = along(down);
  assert.deepEqual(p[0], [100, 0, 0]);
  assert.equal(Math.round(p.at(-1)[2]), 90);
  assert.equal(Math.round(at(p, 0.5)[1]), 45);
});

test('words that leave no line before or after them hide their own arrow', () => {
  const words = (y, h) => ({ x: 70, y, w: 60, h });
  assert.deepEqual(labelFaults([edge()], 0, words(35, 20), []), []);
  assert.deepEqual(labelFaults([edge()], 0, words(CLEAR - 5, 70), []), ['hides its own line']);
  assert.deepEqual(labelFaults([edge()], 0, { x: 110, y: 0, w: 40, h: 90 }, []), [], 'beside the line hides nothing');
});

test('no line passes behind words that are not its own', () => {
  const other = edge(null, 'M 120,0 C 120,30 120,60 120,90');
  assert.deepEqual(labelFaults([edge(), other], 0, { x: 80, y: 35, w: 50, h: 20 }, []), ['arrow 2 runs behind its words']);
});

const block = {
  type: 'diagram', kind: 'architecture', id: 'dg-mail', title: 'Who tells whom',
  spec: {
    nodes: [{ id: 'app', label: 'App', type: 'server' }, { id: 'q', label: 'Queue', type: 'queue' }, { id: 'w', label: 'Sender', type: 'server' }, { id: 'ph', label: 'Her phone', type: 'client' }],
    edges: [{ from: 'app', to: 'q', label: 'warn' }, { from: 'q', to: 'w', label: 'her week' }, { from: 'w', to: 'ph', label: 'send the code' }],
  },
};

test('a drawing laid for a panel shows every arrow, and stays in the panel where it can', () => {
  const L = layoutDiagram(block, { width: PANEL.w, room: PANEL });
  assert.deepEqual(arrowFaults(L), []);
  assert.ok(L.width <= PANEL.w, `${L.width} wide`);
  assert.deepEqual(arrowIssues(block), []);
});

test('the gate says when a drawing cannot be brought into the panel', () => {
  // names no line can break: in no direction and with no gap does this come down to the panel's width
  const nodes = ['a', 'b', 'c'].map((id) => ({ id, label: `Extraordinarilylongunbrokennameofabox${id}`, type: 'server' }));
  const wide = {
    ...block, id: 'dg-wide', alt: 'one server that tells two others something, each on its own line',
    spec: { nodes, edges: [{ from: 'a', to: 'b', label: 'tells' }, { from: 'a', to: 'c', label: 'tells' }] },
  };
  const said = arrowIssues(wide);
  assert.ok(said.some((m) => /on a 1280 px laptop/.test(m)), said.join('\n'));
  assert.ok(diagramIssues(wide).some((m) => /on a 1280 px laptop/.test(m)), diagramIssues(wide).join('\n'));
});
