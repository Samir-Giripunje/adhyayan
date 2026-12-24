import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fit, LEAST } from '../../app/core/picture-fit.js';

const at = (w, h, room, lines = 12) => fit({ w, h, room, pad: { x: 40, y: 36 }, line: 30, lines, big: 1.42 });

test('a short drawing stands under its program, no larger than it may be', () => {
  const p = at(330, 170, { w: 750, h: 600 });
  assert.equal(p.beside, false);
  assert.ok(p.h >= 170 * LEAST + 36 && p.h <= 170 * 1.42 + 37);
});

test('a tall one keeps its words readable: the program gives way, and then stands beside', () => {
  const p = at(360, 370, { w: 750, h: 600 });
  assert.equal(p.beside, false);
  assert.ok((p.h - 36) / 370 >= LEAST);
  const q = at(410, 494, { w: 720, h: 500 });
  assert.equal(q.beside, true);
  assert.ok((q.w - 40) / 410 >= LEAST && 720 - q.w >= 240);
  assert.ok((500 - 36) / 494 >= LEAST);
});
