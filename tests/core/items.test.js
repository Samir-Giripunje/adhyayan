import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gradeItem, isAnswered, emptyResponse, registered, rendererFor, parseNumber, normBigO, mockJudge, leftRows, RENDERERS } from '../../app/core/items.js';

const profiles = JSON.parse(readFileSync(new URL('../../framework/profiles.json', import.meta.url)));
const base = { id: 't/set-1', version: 1, family: 'f', class: 'mcq', scaffold: 'independent', level: 2, topic: 't', kcs: ['kc-a'], use: 'set', origin: 'static', seal: 'public', est_seconds: 60, prompt_md: 'Q', hints: ['h2', 'h3'], solution_md: 's', provenance: { origin: 'static' } };
const opts = (n, correct = ['a']) => 'abcdef'.slice(0, n).split('').map((id) => ({ id, md: id, correct: correct.includes(id), why_md: 'w', ...(id === 'b' ? { misconception: 'mc-x' } : {}) }));

test('every one of the 17 kinds has a registered renderer among the 8; an unknown kind does not', () => {
  assert.equal(RENDERERS.length, 8);
  const kinds = Object.keys(profiles.kinds);
  assert.equal(kinds.length, 17);
  for (const k of kinds) assert.ok(registered(k, profiles), k);
  assert.deepEqual([...new Set(kinds.map((k) => rendererFor({ kind: k }, profiles)))].sort(), [...RENDERERS].sort());
  assert.equal(registered('hologram', profiles), false);
  assert.equal(registered('single', profiles, ['value']), false);
});

test('choice kinds grade by key and surface the distractor misconception', () => {
  for (const kind of ['single', 'pattern_id', 'case', 'assert_reason']) {
    const it = { ...base, kind, options: opts(4) };
    assert.equal(gradeItem(it, 'a').correct, true);
    assert.deepEqual([gradeItem(it, 'b').correct, gradeItem(it, 'b').misconception], [false, 'mc-x']);
    assert.equal(gradeItem(it, ''), null);
  }
  const multi = { ...base, kind: 'multi', options: opts(5, ['a', 'c']) };
  assert.equal(gradeItem(multi, ['c', 'a']).correct, true);
  assert.equal(gradeItem(multi, ['a']).correct, false);
  assert.equal(gradeItem(multi, ['a', 'c', 'b']).misconception, 'mc-x');
});

test('value kinds: tolerance, common wrong answers, string outputs, big-O pairs', () => {
  const num = { ...base, kind: 'numeric', class: 'predict', answer: { value: 0.8, tolerance: 0.01 }, common_wrong: [{ value: 4, kind: 'slip', tag: 'mc-forgot-norm', why_md: 'You stopped at the dot product.' }] };
  assert.equal(gradeItem(num, '0.805').correct, true);
  assert.equal(gradeItem(num, '0.82').correct, false);
  assert.equal(gradeItem(num, '4').commonWrong.why_md, 'You stopped at the dot product.');
  assert.equal(gradeItem(num, 'abc'), null);
  const est = { ...base, kind: 'estimate', class: 'predict', answer: { value: 3.07e9, tolerance: 0.5e9, unit: 'bytes' } };
  assert.equal(gradeItem(est, '3.2e9').correct, true);
  assert.equal(gradeItem(est, '3G').correct, true);
  assert.equal(parseNumber('1,536'), 1536);
  const po = { ...base, kind: 'predict_output', class: 'predict', code: 'print(sorted([3,1]))', answer: { value: '[1, 3]', tolerance: 0 } };
  assert.equal(gradeItem(po, ' [1,  3] ').correct, true);
  assert.equal(gradeItem(po, '[3, 1]').correct, false);
  const pon = { ...po, answer: { value: 2, tolerance: 0 } };
  assert.equal(gradeItem(pon, '2.0').correct, true);
  const cx = { ...base, kind: 'complexity', class: 'predict', answer: { time: 'O(n·d)', space: 'O(n·d)' } };
  assert.equal(isAnswered(cx, { time: 'O(n*d)', space: '' }), false);
  assert.deepEqual(gradeItem(cx, { time: 'O(n * d)', space: 'O(n·d)' }).parts, { time: true, space: true });
  assert.equal(gradeItem(cx, { time: 'O(n)', space: 'O(n·d)' }).correct, false);
  assert.equal(normBigO('O(n^2)'), normBigO('O(n²)'));
  assert.equal(normBigO('O(d·N)'), normBigO('O(N * d)'));
  assert.equal(normBigO('O(N·d + N log k)'), normBigO('O(N log k + d·N)'));
  assert.notEqual(normBigO('O(N)'), normBigO('O(N·d)'));
});

test('order, match and trace grade the whole structure and report partial credit', () => {
  const ord = { ...base, kind: 'order', options: opts(3), answer: { sequence: ['b', 'a', 'c'] } };
  assert.equal(isAnswered(ord, emptyResponse(ord)), false);
  assert.equal(gradeItem(ord, ['b', 'a', 'c']).correct, true);
  assert.equal(gradeItem(ord, ['a', 'b', 'c']).correct, false);
  const m = { ...base, kind: 'match', options: [{ id: 'l1', md: 'IVF', why_md: 'w' }, { id: 'l2', md: 'HNSW', why_md: 'w' }, { id: 'r1', md: 'graph', why_md: 'w' }, { id: 'r2', md: 'cells', why_md: 'w' }, { id: 'r3', md: 'trees', why_md: 'w' }], answer: { rows: { l1: 'r2', l2: 'r1' } } };
  assert.deepEqual(leftRows(m).map((x) => x.id), ['l1', 'l2']);
  assert.equal(gradeItem(m, { l1: 'r2', l2: 'r1' }).correct, true);
  assert.equal(gradeItem(m, { l1: 'r2', l2: 'r3' }).partial, 0.5);
  const tr = { ...base, kind: 'trace', class: 'predict', context_md: '| i | a·b |\n|---|---|\n| 0 | ? |\n| 1 | ? |', answer: { cells: { '0,1': '2', '1,1': 'six' } } };
  assert.equal(isAnswered(tr, { '0,1': '2' }), false);
  assert.equal(gradeItem(tr, { '0,1': '2.0', '1,1': ' six ' }).correct, true);
  assert.equal(gradeItem(tr, { '0,1': '3', '1,1': 'six' }).partial, 0.5);
});

test('passage parts grade on their own; code needs a submit with held-out tests; judged kinds never gate', () => {
  const part = (id, key) => ({ ...base, id, kind: 'numeric', class: 'predict', answer: { value: key, tolerance: 0 } });
  const p = { ...base, kind: 'passage', class: 'parts', context_md: 'ctx', parts: [part('t/set-1/p1', 1), part('t/set-1/p2', 2)] };
  const r = gradeItem(p, { 't/set-1/p1': '1', 't/set-1/p2': '5' });
  assert.deepEqual([r.correct, r.partial], [false, 0.5]);
  const code = { ...base, kind: 'code', class: 'code', code: 'def f(): pass' };
  assert.equal(gradeItem(code, 'x', {}), null);
  assert.equal(gradeItem(code, 'x', { code: { visible: [true, true], held: [], submitted: false } }).correct, null);
  assert.equal(gradeItem(code, 'x', { code: { visible: [true, true], held: [true, false], submitted: true } }).correct, false);
  assert.equal(gradeItem(code, 'x', { code: { visible: [true], held: [true, true], submitted: true } }).correct, true);
  const design = { ...base, kind: 'design', class: 'judged', level: 4, rubric: { quotes_required: true, criteria: [{ id: 'c1', text: 'Precompute document embeddings offline', weight: 2 }, { id: 'c2', text: 'Measure recall against keyword baseline', weight: 1 }] } };
  const j = mockJudge(design, 'We embed every document offline and store the vectors. Then each query is embedded.');
  assert.deepEqual([j.correct, j.mock, j.criteria[0].covered, j.criteria[1].covered], [null, true, true, false]);
  assert.match(j.criteria[0].quote, /embed every document offline/);
  assert.equal(Math.round(j.coverage * 100), 67);
});
