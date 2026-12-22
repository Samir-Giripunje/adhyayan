// A typed answer that is a printed list, tuple, dict or set is read as a value: spacing and the kind of quote don't count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeItem } from '../../app/core/items.js';

const out = (value) => ({ kind: 'predict_output', answer: { value } });
const right = (value, typed) => assert.equal(gradeItem(out(value), typed).correct, true, `${JSON.stringify(typed)} should pass for ${JSON.stringify(value)}`);
const wrong = (value, typed) => assert.equal(gradeItem(out(value), typed).correct, false, `${JSON.stringify(typed)} should not pass for ${JSON.stringify(value)}`);

test('spaces beside brackets, commas and colons, and the kind of quote, don’t count', () => {
  for (const typed of ["['b', 'c']", "['b','c']", '["b", "c"]', "[ 'b' , 'c' ]", '[‘b’, ‘c’]', '[“b”, “c”]']) right("['b', 'c']", typed);
  right("{'a': 1, 'b': 2}", '{"a":1,"b":2}');
  right('(1, 2) [3]', '(1,2)  [3]');
  right('[1, -2]', '[1,-2]');
  right(`["it's", 'x']`, `["it's","x"]`);
  right("['a b']", '["a b"]');
});

test('what changes the value stays wrong', () => {
  wrong("['b', 'c']", '[b, c]'); // quotes left out
  wrong("['b', 'c']", "['c', 'b']"); // another order
  wrong("['b', 'c']", "['b' 'c']"); // a missing comma
  wrong("['b', 'c']", "['b', 'c'"); // a missing bracket
  wrong("['b', 'c']", "('b', 'c')");
  wrong('[1 -2]', '[1-2]');
  wrong('[1, 2]', '[12]');
  wrong("['a b']", "['a  b']"); // inside a quoted text
  wrong("['a,b']", "['a, b']");
  wrong("['b']", "[' b']");
  wrong("['b']", "['B']");
});

test('an output with no brackets is compared as before', () => {
  right('a b', '  a   b ');
  wrong("'a'", '"a"');
  wrong('a: 1', 'a:1');
});

test('a trace cell is read the same way', () => {
  const item = { kind: 'trace', answer: { cells: { x: "['b', 'c']", y: '3' } } };
  assert.equal(gradeItem(item, { x: '["b","c"]', y: '3' }).correct, true);
  assert.equal(gradeItem(item, { x: '[b, c]', y: '3' }).correct, false);
});
