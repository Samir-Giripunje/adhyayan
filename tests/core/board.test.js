import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, boardOfItem, isToLookAt } from '../../app/core/board.js';
import { besideOf } from '../../app/core/task.js';

const text = (md, id = 't') => ({ id, block: { type: 'prose', md } });
const code = (c, more = {}, id = 'c') => ({ id, block: { type: 'code', lang: 'python', code: c, ...more } });
const shape = ({ pieces, words }) => [pieces.map((p) => [p.n, p.name, p.parts.map((x) => x.block.type).join('+')]), words.map((x) => (x.piece ? `→${x.piece.n ?? ''}` : x.block.md || x.block.type))];

test('a program and what it printed go to the right as one piece, the words stay', () => {
  const b = boardOf([text('Two notes.'), code('print(1)'), code('1', { lang: 'text' }), text('Read the second.')]);
  assert.deepEqual(shape(b), [[[null, 'The code', 'code+code']], ['Two notes.', 'Read the second.']]);
  assert.equal(b.pieces[0].parts[1].role.kind, 'printed');
  assert.equal(b.pieces[0].parts[1].joins, true);
});
test('words that end in a colon show the way to the one piece', () => {
  assert.deepEqual(shape(boardOf([text('Here is its shape:'), code('x = 1'), text('So.')]))[1], ['Here is its shape:', '→', 'So.']);
});
test('several pieces are numbered, and each leaves its number among the words', () => {
  const b = boardOf([text('One.'), code('a = 1'), text('Two.'), { id: 'w', block: { type: 'compare', columns: [], rows: [] } }, text('Three.')]);
  assert.deepEqual(shape(b), [[[1, 'The code', 'code'], [2, 'The table', 'compare']], ['One.', '→1', 'Two.', '→2', 'Three.']]);
});
test('a fence or a table written into the text counts too; a fence in a list belongs to its line', () => {
  const b = boardOf([text('It says:\n\n```error\nNameError: x\n```\n\nNow read the table that goes with it:\n\n| a | b |\n|---|---|\n| `x` | 2 |\n\n1. type\n   ```\n   ls\n   ```')]);
  assert.deepEqual(shape(b), [[[1, 'The error', 'code'], [2, 'The table', 'table']], ['It says:', '→1', 'Now read the table that goes with it:', '→2', '1. type\n   ```\n   ls\n   ```']]);
  assert.deepEqual(b.pieces[1].parts[0].block, { type: 'table', head: ['a', 'b'], rows: [['`x`', '2']] });
});
test('commands go to the right; how to open a window, a callout and a formula stay with the words', () => {
  const sys = (blocks) => ({ type: 'systems', variants: [{ system: 'mac', md: 'Press.', blocks }] });
  assert.equal(isToLookAt(sys([{ type: 'code', lang: 'bash', code: 'ls' }])), true);
  assert.equal(isToLookAt(sys(undefined)), false);
  for (const type of ['callout', 'math', 'carried', 'steps', 'prose']) assert.equal(isToLookAt({ type }), false);
});
test('nothing to look at: no piece, and every word stays', () => assert.deepEqual(shape(boardOf([text('Only words.')])), [[], ['Only words.']]));
test('a question: its sample, its code and what goes with it', () => {
  const b = boardOfItem({ id: 'q', kind: 'single', context_md: 'More.' }, 'This came:\n\n```error\nNameError: x\n```\n\nWhy?', 'print(x)');
  assert.deepEqual(shape(b), [[[1, 'The error', 'code'], [2, 'The code', 'code']], ['This came:', '→1', 'Why?', '→2', 'More.']]);
});

test('a label between code and what came of it goes along; a sentence stays with the words', () => {
  const code = (c) => ({ type: 'code', lang: 'python', code: c });
  const of = (md) => boardOf([{ id: 'a', block: code('x = 1') }, { id: 'b', block: { type: 'prose', md } }, { id: 'c', block: { type: 'code', lang: 'text', code: 'error: no' } }]);
  assert.deepEqual(of('mypy says:').pieces.map((p) => p.parts.map((x) => x.id)), [['a', 'b', 'c']]);
  assert.deepEqual(of('mypy says:').words, []);
  assert.equal(of('The second line is one you know from before:').pieces.length, 2);
  assert.equal(of('It prints one.').pieces.length, 2);
});

test('a question whose script is on the right keeps the message it stops with among its words', () => {
  const item = { id: 'q', kind: 'numeric', prompt_md: 'This script stops with the message below.\n\n```python\nx = 1\ny = x / 0\n```\n\n```text\nZeroDivisionError: division by zero\n```\n\nWhich line?' };
  const { md, code, below } = besideOf(item);
  assert.equal(code, 'x = 1\ny = x / 0');
  const board = boardOfItem(item, md, below, true);
  assert.equal(board.pieces.length, 0);
  assert.match(board.words[0].block.md, /```text\nZeroDivisionError/);
});

test('a piece says what it is, and a table its own name', () => {
  const at = (block) => boardOf([{ id: 'x', block }]).pieces[0];
  assert.deepEqual([at({ type: 'compare', title: 'Nines', columns: ['a'], rows: [['1']] }), at({ type: 'code', lang: 'python', code: 'a = 1' }), at({ type: 'table', rows: [['1']] })].map((p) => [p.is, p.title]), [['table', 'Nines'], ['python', null], ['table', null]]);
});

test('several programs that each have a name keep it on their piece, and the name leaves the words', () => {
  const md = 'Which script runs?\n\n**Script A**\n\n```python\nx = 1\n```\n\n**Script B**\n\n```python\nx = 2\n```';
  const b = boardOfItem({ id: 'q', kind: 'single' }, md, null);
  assert.deepEqual(b.pieces.map((p) => p.title), ['Script A', 'Script B']);
  assert.ok(!b.words.some((w) => /Script [AB]\*\*/.test(w.block?.md || '')));
});

test('choices that are only the programs\' names stand in their order, with no links to the programs above them', async () => {
  const { displayOptions } = await import('../../app/core/items.js');
  const { namedByChoices } = await import('../../app/core/board.js');
  const item = { id: 'q', kind: 'single', options: ['C', 'A', 'D', 'B'].map((n) => ({ id: n.toLowerCase(), md: `Script ${n}` })) };
  for (const seed of [undefined, 'x', 'y']) assert.deepEqual(displayOptions(item, seed).map((o) => o.md), ['Script A', 'Script B', 'Script C', 'Script D']);
  const piece = (name) => ({ name });
  const board = { pieces: ['Script A', 'Script B', 'Script C', 'Script D'].map(piece), words: [{ block: {} }, { piece: {} }, { piece: {} }] };
  assert.equal(namedByChoices(board, item).words.length, 1);
  assert.equal(namedByChoices(board, { options: [{ md: 'It fails' }, { md: 'It works' }] }), board);
});
