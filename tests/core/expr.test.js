import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, compileExpr, evalOutputs } from '../../app/core/expr.js';

test('arithmetic with precedence, powers, unary minus and functions', () => {
  assert.equal(evaluate('1 + 2 * 3'), 7);
  assert.equal(evaluate('(1 + 2) * 3'), 9);
  assert.equal(evaluate('2 ^ 3 ^ 2'), 512);
  assert.equal(evaluate('-2 ^ 2'), -4);
  assert.equal(evaluate('2 ** 10'), 1024);
  assert.equal(evaluate('sqrt(9) + max(1, 4, 2)'), 7);
  assert.ok(Math.abs(evaluate('pi') - Math.PI) < 1e-12);
  assert.equal(evaluate('1.5e3 / 3'), 500);
});

test('names come from the scope; unknown names and functions are errors, not code execution', () => {
  assert.equal(evaluate('a1*b1 + a2*b2', { a1: 1, a2: 2, b1: 3, b2: 4 }), 11);
  assert.throws(() => evaluate('x + 1'), /unknown name x/);
  assert.throws(() => evaluate('alert(1)'), /unknown function alert/);
  assert.throws(() => compileExpr('constructor.constructor("x")()'), /unexpected/);
  assert.throws(() => compileExpr('1 +'), /unexpected end/);
});

test('outputs evaluate in order and may use earlier outputs; a bad output becomes NaN', () => {
  const s = evalOutputs([{ name: 'dot', expr: 'a1*b1 + a2*b2' }, { name: 'na', expr: 'sqrt(a1^2 + a2^2)' }, { name: 'nb', expr: 'sqrt(b1^2 + b2^2)' }, { name: 'cos', expr: 'dot / (na * nb)' }, { name: 'bad', expr: 'nope(1)' }], { a1: 3, a2: 4, b1: 4, b2: 3 });
  assert.equal(s.dot, 24);
  assert.equal(s.cos, 24 / 25);
  assert.ok(Number.isNaN(s.bad));
});
