import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../app/core/demo-pictures.js';
import { diagramIssues, diagramText, keepsState } from '../../app/core/diagram.js';
import { checkVisual, visualStates } from '../../app/core/vstate.js';
import { diagramValidator } from '../../tools/node.mjs';
import { layoutDiagram } from '../../app/core/diagram-layout.js';

const validate = diagramValidator();
const BLOCKS = Object.entries(D).filter(([, b]) => b && typeof b === 'object' && b.type);

test('every demo picture and widget passes the gate the Referee runs (schema included)', () => {
  assert.deepEqual(BLOCKS.map(([k]) => k).sort(), ['FAULTS', 'MEM_DEFAULT', 'MEM_GRID', 'MEM_TABLE', 'QUEUE', 'RING', 'TRACEBACK', 'TRACEBACK_LINES']);
  for (const [k, b] of BLOCKS) {
    if (b.type === 'diagram') {
      assert.deepEqual(validate(b), [], `${k} schema`);
      assert.deepEqual(diagramIssues(b, { validate, exists: () => true }), [], `${k} gate`);
      assert.ok(layoutDiagram(b), `${k} lays out`);
    } else assert.deepEqual(checkVisual(b), [], `${k} G6`);
  }
});

test('the demo widgets: every task starts false and one reachable state makes it true', () => {
  const { initial, reachable: states } = visualStates('queue-sim', D.QUEUE.params);
  assert.deepEqual([initial.workers, initial.answered, initial.clears_after], [20, 0, 780]);
  assert.ok(states.length > 300, 'the gate walks the whole workers range, with and without an answer');
  const hit = (t) => states.filter((s) => t(s));
  assert.ok(hit((s) => s.answered === 75).length > 0);
  assert.ok(hit((s) => s.grows === 1 && s.workers < 10).length > 0);
  assert.equal(visualStates('hash-ring', D.RING.params).reachable.length, 15 * 13, 'each set of servers, with no key chosen and with each of the twelve');
});

test('the pictures that keep the learner\'s state, and their text versions', () => {
  assert.deepEqual(BLOCKS.filter(([, b]) => keepsState(b)).map(([k]) => k).sort(), ['FAULTS', 'MEM_DEFAULT', 'TRACEBACK', 'TRACEBACK_LINES']);
  const mem = diagramText(D.MEM_DEFAULT).join('\n');
  assert.match(mem, /finished, its frame is gone/);
  assert.match(diagramText(D.FAULTS).join('\n'), /Worker A crashes between messages 6 and 7/);
  assert.match(diagramText(D.TRACEBACK).join('\n'), /where it stopped/);
});

test('the demo topic serves every picture, one per step, as a flow lesson with its derived parts', () => {
  const base = { id: 'sd-demo', title: 'Demo', kcs: [{ id: 'kc-sd-demo-1' }], est_min: 12, size: 'standard' };
  const t = D.picturesTopic(base);
  assert.equal(t.flow.length, 8);
  assert.deepEqual(t.flow.map((s) => s.block), [D.MEM_TABLE, D.MEM_GRID, D.MEM_DEFAULT, D.TRACEBACK, D.TRACEBACK_LINES, D.FAULTS, D.QUEUE, D.RING]);
  assert.equal(t.parts[0].beats[0].blocks.length > 8, true);
});
