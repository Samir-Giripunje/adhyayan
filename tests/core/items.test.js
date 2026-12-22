import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gradeItem, isAnswered, emptyResponse, registered, rendererFor, parseNumber, normBigO, mockJudge, leftRows, RENDERERS, optionVerdict, shownCode } from '../../app/core/items.js';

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

test('a practice number reads the item\'s unit: "40 ms" is 40 in ms, "0.025 s" is 25 ms, plain unit words are ignored', async () => {
  const { timeFactor } = await import('../../app/core/items.js');
  const ms = { ...base, kind: 'numeric', class: 'predict', answer: { value: 40, tolerance: 0, unit: 'ms' } };
  for (const r of ['40', '40 ms', '40ms', '40 MS', '0.04 s', '0.04 seconds']) assert.equal(gradeItem(ms, r).correct, true, r);
  assert.equal(gradeItem(ms, '40 s').correct, false, '40 s is 40,000 ms');
  assert.equal(gradeItem(ms, '40 ms').value, 40, 'never 40 million');
  const ms25 = { ...ms, answer: { value: 25, tolerance: 0, unit: 'ms' } };
  assert.equal(gradeItem(ms25, '0.025 s').correct, true);
  assert.equal(gradeItem(ms25, '0.025 s').value, 25);
  const sec = { ...ms, answer: { value: 0.04, tolerance: 0.001, unit: 's' } };
  for (const r of ['0.04', '0.04 s', '40 ms', '40ms']) assert.equal(gradeItem(sec, r).correct, true, r);
  const mins = { ...ms, answer: { value: 300, tolerance: 0, unit: 'seconds' } };
  for (const r of ['5 min', '5 minutes', '5m', '300 s']) assert.equal(gradeItem(mins, r).correct, true, r);
  const pct = { ...ms, answer: { value: 87.5, tolerance: 0.1, unit: '%' } };
  assert.equal(gradeItem(pct, '87.5%').correct, true);
  const rps = { ...ms, answer: { value: 600, tolerance: 0, unit: 'reads per second' } };
  for (const r of ['600', '600 reads per second', '600 reads/s', '600 rps']) assert.equal(gradeItem(rps, r).correct, true, r);
  const big = { ...ms, answer: { value: 20000, tolerance: 0, unit: 'requests' } };
  for (const r of ['20,000', '20k', '20k requests', '2e4', '0.02 million']) assert.equal(gradeItem(big, r).correct, true, r);
  // scales and the old forms still read as before
  assert.equal(parseNumber('2m'), 2e6);
  assert.equal(parseNumber('3G', 'bytes'), 3e9);
  assert.equal(parseNumber('20 000'), 20000);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('40 ms?!')));
  assert.equal(timeFactor('Seconds'), 1);
  assert.equal(timeFactor('reads'), null);
});

test('several right answers: every option is named one of four ways', () => {
  assert.deepEqual([optionVerdict(true, true), optionVerdict(true, false), optionVerdict(false, true), optionVerdict(false, false)], ['Right pick', 'You missed this one', 'Not one of them', 'Rightly left out']);
});

test('a program the question already shows is not drawn twice', () => {
  const code = 'def f():\n    return 1\n';
  assert.equal(shownCode({ prompt_md: 'What does this print?\n\n```python\ndef f():\n    return 1\n```', code }), null);
  assert.equal(shownCode({ prompt_md: 'What does this print?', code }), code);
  assert.equal(shownCode({ prompt_md: 'Unlike this:\n```python\nother()\n```', code }), code);
});
