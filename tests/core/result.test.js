// What the coding place says about a run (app/core/result.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareOutput, differing, printedLines, statementLines, sentence, wayBack } from '../../app/core/result.js';

test('expected and printed lines: same, differs, not printed, extra', () => {
  const c = compareOutput('a\nTotal: 960\nc\n', 'a\nTotal: 950\n');
  assert.deepEqual(c.rows.map((r) => r.status), ['same', 'differs', 'missing']);
  assert.deepEqual(c.rows[1].marks, { want: [[8, 9]], got: [[8, 9]] });
  assert.equal(c.agree, false);
  assert.deepEqual(compareOutput('a\n', 'a\nb\n').rows[1], { n: 2, want: null, got: 'b', status: 'extra', marks: { want: [], got: [] }, note: null });
  assert.deepEqual(printedLines(''), []);
  assert.equal(compareOutput('', '').agree, true);
  assert.equal(compareOutput('a\n\n', 'a\n').rows[1].status, 'missing', 'an empty line expected is a line');
});

test('trailing spaces and the last newline are forgiven and told', () => {
  const c = compareOutput('a \nb\n', 'a\nb');
  assert.equal(c.agree, true);
  assert.deepEqual(c.notes, ['spaces', 'no-newline']);
  assert.equal(compareOutput(' a\n', 'a\n').agree, false, 'leading spaces count');
});

test('differing characters are string ranges', () => {
  assert.deepEqual(differing('1350', '1530'), { a: [[1, 2]], b: [[2, 3]] });
  assert.deepEqual(differing('₹ 😀 1', '₹ 😀 2'), { a: [[5, 6]], b: [[5, 6]] });
});

test('statement lines: blank, comments, brackets, long strings and bare else are not', () => {
  const src = '# top\n\nx = [1,\n     2]\nif x:\n    y = """a\nb # not a comment\n"""\nelse:\n    z = 1 + \\\n        2\nfinally_ = 3\n';
  assert.deepEqual(statementLines(src), [3, 5, 6, 10, 12]);
});

const err = (o) => ({ how: 'error', error: { type: 'E', ...o.error }, ran: o.ran, lines: 0, seconds: 1 });

test('the one sentence for every way a run can end', () => {
  const three = 'a = 1\nb = a / 0\nprint(b)\n';
  assert.equal(sentence(err({ error: { line: 2 }, ran: [1, 2] }), { code: three }), 'Python stopped at line 2. Line 1 ran; line 3 never did.');
  assert.equal(sentence(err({ error: { line: 1 }, ran: [1] }), { code: '1/0\nprint(1)\nprint(2)\n' }), 'Python stopped at line 1. Lines 2 and 3 never did.');
  assert.equal(sentence(err({ error: { line: 4 }, ran: [1, 2, 4] }), { code: '# a\n\nx = 1\ny\n' }), 'Python stopped at line 4. Line 3 never did.');
  const loop = 'for i in range(5):\n    print(10 / (2 - i))\nprint("end")\n';
  assert.equal(sentence(err({ error: { line: 2, round: 3 }, ran: [1, 2] }), { code: loop }), 'Python stopped at line 2, on its 3rd time through. Line 1 ran; line 3 never did.');
  const fn = 'def f(x):\n    return 1 / x\n\nprint(f(0))\n';
  assert.equal(sentence(err({ error: { line: 2, from: 4 }, ran: [1, 2, 4] }), { code: fn }), 'Python stopped at line 2, in a function called on line 4. Line 1 ran.');
  assert.equal(sentence(err({ error: { line: 2, unread: true }, ran: [] }), {}), 'Python could not read line 2. Nothing ran.');
  assert.equal(sentence(err({ error: {}, ran: [] })), 'Python stopped with an error.');
  assert.equal(sentence({ how: 'done', lines: 0 }), 'It ran to the end and printed nothing.');
  assert.equal(sentence({ how: 'done', lines: 1 }), 'It ran to the end and printed 1 line.');
  assert.equal(sentence({ how: 'stopped', why: 'user', seconds: 4.2 }, { mine: true }), 'You stopped it after 4 seconds. Your file is safe.');
  assert.equal(sentence({ how: 'stopped', why: 'user', seconds: 0.3 }), 'You stopped it after less than a second. Nothing is lost.');
  assert.equal(sentence({ how: 'stopped', why: 'time', seconds: 8.01 }), 'It was still running after 8 seconds, so we stopped it.');
  assert.equal(sentence({ how: 'stopped', why: 'flood', lines: 5000 }), 'It printed 5,000 lines and was still going, so we stopped it there.');
  assert.equal(sentence({ type: 'pause', lines: 5000 }), 'It printed 5,000 lines and is still going, so we paused it.');
  assert.equal(sentence({ how: 'broken', error: { message: 'Python did not load.' } }), 'Python did not load.');
});

test('the way back: does his file still print what this screen starts from', () => {
  assert.equal(wayBack({ startPrinted: 'a\nb\n', minePrinted: 'a\nb \n' }).same, true);
  assert.equal(wayBack({ startPrinted: 'a\nb\n', minePrinted: 'a\n' }).same, false);
  assert.equal(wayBack({ startPrinted: 'a\n', minePrinted: 'a\n', mineStopped: true }).same, false);
});

test('the sentence reads the same whichever Python ran: recursion has no count, and input() in the browser is named', () => {
  const code = 'def f(n):\n    return f(n + 1)\nf(0)\n';
  const deep = (round) => ({ how: 'error', error: { type: 'RecursionError', line: 2, from: 3, round }, ran: [1, 2, 3] });
  assert.equal(sentence(deep(998), { code }), sentence(deep(null), { code }));
  assert.equal(sentence(deep(998), { code }), 'Python stopped at line 2, in a function called on line 3. Line 1 ran.');
  assert.match(sentence({ how: 'error', error: { type: 'EOFError', line: 1, needsInput: true }, ran: [1] }, { code: 'input()\n' }), /^It asked you to type something at line 1\./);
});

test('a list of lines too long to take in is said plainly; a short one is said exactly', () => {
  const code = Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n');
  const said = (ran, line = 4) => sentence(err({ error: { line }, ran }), { code });
  assert.equal(said([1, 2, 3, 4]), 'Python stopped at line 4. Lines 1 to 3 ran; lines 5 to 40 never did.');
  assert.equal(said([2, 3, 4, 7, 9, 11, 13]), 'Python stopped at line 4. Most of the file never ran.');
  const odd = Array.from({ length: 20 }, (_, i) => i * 2 + 1);
  assert.equal(said(odd, 1), 'Python stopped at line 1. Some of its lines never ran.');
  const spaced = Array.from({ length: 20 }, (_, i) => `x${i} = ${i}`).join('\n\n');
  assert.equal(sentence(err({ error: { line: 11 }, ran: [1, 3, 5, 7, 9, 11] }), { code: spaced }), 'Python stopped at line 11. Nothing below line 11 ran.');
});
