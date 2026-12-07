import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnIssues, initialTurn, gradeTurn, answerOfTurn, turnText, turnWords, turnFeedbackWords, snap, normText, normOutput, fillSlots, TURN_FORMS } from '../../app/core/turn.js';
import Ajv2020 from 'ajv/dist/2020.js';
import { readJson, code } from '../../tools/node.mjs';

const strata = readJson(code('topic-schema.json'));
const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(strata);
const blockSchema = ajv.getSchema(`${strata.$id}#/$defs/block`);
const valid = (b) => blockSchema(b);

const T = (form, spec, over = {}) => ({ type: 'turn', id: `tn-t-${form}`, form, prompt_md: 'Do the thing.', spec, explain_md: 'Because of the reason.', ...over });
const why = (id, md, correct) => ({ id, md, ...(correct ? { correct: true } : {}), why_md: `${md} would mean something.` });
const pick = (over = {}) => T('pick', { options: [why('a', 'Hit', true), why('b', 'Miss'), why('c', 'Neither')] }, over);
const multi = () => T('pick', { multi: true, layout: 'chips', options: ['A', 'B', 'A', 'C', 'A'].map((md, i) => ({ id: 'abcde'[i], md, ...([0, 1, 3].includes(i) ? { correct: true } : {}) })) });
const number = (over = {}) => T('number', { min: 0.5, max: 10.5, step: 0.1, unit: 'ms', start: 5, answer: 1.5, tolerance: 0.3, ...over });
const order = () => T('order', { items: [{ id: 'dns', md: 'Look up the name' }, { id: 'tcp', md: 'Open a connection' }, { id: 'tls', md: 'Agree on keys' }, { id: 'get', md: 'Send the request' }] });
const sort = () => T('sort', { buckets: [{ id: 'hit', label: 'Hit' }, { id: 'miss', label: 'Miss' }], items: [{ id: 'r1', md: 'First read of A', bucket: 'miss' }, { id: 'r2', md: 'Second read of A', bucket: 'hit' }, { id: 'r3', md: 'First read of B', bucket: 'miss', why_md: 'Nothing is cached yet.' }, { id: 'r4', md: 'Third read of A', bucket: 'hit' }] });
const fill = (blanks = [{ id: '1', answer: 'Miss', accept: ['a miss'] }, { id: '2', answer: '0.9', numeric: true, tolerance: 0.01 }]) => T('fill', { text: 'A read with no copy is a {{1}}. Nine hits in ten is a ratio of {{2}}.', blanks });
const output = (over = {}) => T('output', { lang: 'python', code: 'for i in range(2):\n    print(i)', answer: '0\n1', ...over });
const all = () => ({ pick: pick(), number: number(), order: order(), sort: sort(), fill: fill(), output: output() });

test('every well-formed form passes the turn gate and validates against the schema', () => {
  for (const [form, b] of Object.entries({ ...all(), chips: multi() })) {
    assert.deepEqual(turnIssues(b), [], form);
    assert.ok(valid(b), `${form}: ${JSON.stringify(blockSchema.errors)}`);
    assert.ok(valid({ ...b, step_title: 'A step title' }), form);
  }
  assert.ok(!valid({ ...number(), spec: { ...number().spec, step: 0 } }), 'each form checks its own spec');
  assert.ok(!valid({ ...order(), spec: { items: order().spec.items.slice(0, 2) } }));
  assert.ok(!valid({ ...pick(), spec: { options: [{ id: 'a', md: 'x', extra: 1 }, { id: 'b', md: 'y' }] } }));
  assert.ok(!valid({ ...output(), spec: { ...output().spec, lang: 'js' } }));
  assert.ok(!valid({ ...pick(), id: 'q-1' }));
  assert.deepEqual(TURN_FORMS, ['pick', 'number', 'order', 'sort', 'fill', 'output']);
});

test('turnIssues: shape, caps and the guess rule', () => {
  const has = (b, re, o) => assert.match(turnIssues(b, o).join('\n'), re);
  has({ ...pick(), id: 'q-x' }, /id must look like tn-/);
  has({ ...pick(), form: 'essay' }, /unknown form "essay"/);
  has(order(), /a guess must be a pick or a number turn/, { guess: true });
  assert.deepEqual(turnIssues(pick(), { guess: true }), []);
  assert.deepEqual(turnIssues(number(), { guess: true }), []);
  has(pick({ prompt_md: 'word '.repeat(41) }), /prompt is 41 words \(at most 40\)/);
  has(pick({ explain_md: 'word '.repeat(41) }), /explanation is 41 words/);
  has(pick({ spec: { options: [why('a', 'Hit', true), { id: 'b', md: 'Miss', why_md: 'word '.repeat(31) }] } }), /option b's why_md is 31 words \(at most 30\)/);
  assert.deepEqual(turnIssues(pick({ spec: { options: [why('a', 'Hit', true), { id: 'b', md: 'Miss', why_md: 'word '.repeat(30) }] } })), [], 'a why_md of 30 words is fine');
  const longWhy = sort();
  longWhy.spec.items[0].why_md = 'word '.repeat(31);
  has(longWhy, /item r1's why_md is 31 words \(at most 30\)/);
  has({ ...number(), explain_md: undefined }, /needs explain_md/);
  assert.deepEqual(turnIssues({ ...pick(), explain_md: undefined }), [], 'a list pick explains through each option');
  has({ ...multi(), explain_md: undefined }, /needs explain_md/);
  has({ ...pick(), spec: undefined }, /no spec/);
});

test('turnIssues per form: pick', () => {
  const opts = pick().spec.options;
  const p = (spec) => turnIssues(T('pick', spec)).join('\n');
  assert.match(p({ options: [opts[0]] }), /1 options \(2–4\)/);
  assert.match(p({ options: [...opts, why('d', 'd'), why('e', 'e')] }), /5 options \(2–4\)/);
  assert.match(p({ options: [opts[0], { id: 'b', md: 'Miss' }] }), /option b has no why_md/);
  assert.match(p({ options: [opts[0], { ...opts[1], correct: true }] }), /2 options marked correct/);
  assert.match(p({ options: [opts[1], opts[2]] }), /0 options marked correct/);
  assert.match(p({ options: [opts[0], { ...opts[1], id: 'a' }] }), /duplicate option id a/);
  assert.match(p({ multi: true, options: [opts[1], opts[2]] }), /no option is marked correct/);
  assert.deepEqual(turnIssues(T('pick', { multi: true, options: [opts[0], { ...opts[1], correct: true }] })), []);
  const chips = multi();
  assert.match(turnIssues({ ...chips, spec: { ...chips.spec, options: chips.spec.options.slice(0, 3) } }).join(), /3 chips \(4–10\)/);
  assert.match(turnIssues({ ...chips, spec: { ...chips.spec, options: [...chips.spec.options.slice(1), { id: 'f', md: 'one two three four' }] } }).join(), /chip "one two three four" is 4 words/);
});

test('turnIssues per form: number, with float-safe reachability', () => {
  const n = (over) => turnIssues(number(over)).join('\n');
  assert.equal(n({}), '');
  assert.match(n({ max: 0.5 }), /max must be above min/);
  assert.match(n({ step: 0 }), /step must be above 0/);
  assert.match(n({ answer: 11 }), /outside 0.5–10.5/);
  assert.match(n({ start: 20 }), /start 20 is outside/);
  assert.match(n({ start: 1.6 }), /starts on the answer/);
  assert.match(n({ step: 0.3 }), /not a whole number of steps/);
  assert.match(n({ min: 0, max: 10, step: 1, answer: 2.5, tolerance: 0, start: 0 }), /cannot reach 2.5/);
  assert.match(n({ min: 0, max: 100000, step: 1, answer: 5, start: 0 }), /100000 slider positions/);
  assert.equal(n({ min: 0, max: 1, step: 0.1, answer: 0.3, tolerance: 0, start: 0 }), '', '0.1 × 3 is 0.3 here, not 0.30000000000000004');
  assert.match(turnIssues(T('number', { min: 0, max: 1 })).join(), /spec needs numbers for step, answer/);
});

test('turnIssues per form: order, sort, fill, output', () => {
  const o = order();
  assert.match(turnIssues({ ...o, spec: { items: o.spec.items.slice(0, 2) } }).join(), /2 items to order \(3–6\)/);
  assert.match(turnIssues({ ...o, spec: { items: [...o.spec.items, { id: 'dns', md: 'x' }] } }).join(), /duplicate item id dns/);
  const s = sort();
  assert.match(turnIssues({ ...s, spec: { ...s.spec, items: s.spec.items.map((x) => ({ ...x, bucket: 'miss' })) } }).join(), /bucket hit gets no item/);
  assert.match(turnIssues({ ...s, spec: { ...s.spec, items: [...s.spec.items.slice(1), { id: 'r9', md: 'x', bucket: 'later' }] } }).join(), /item r9 goes in unknown bucket later/);
  assert.match(turnIssues({ ...s, spec: { ...s.spec, buckets: [s.spec.buckets[0]] } }).join(), /1 buckets \(2–3\)/);
  assert.match(turnIssues({ ...s, spec: { ...s.spec, items: s.spec.items.slice(0, 3) } }).join(), /3 items to sort \(4–8\)/);
  const f = (blanks, text) => turnIssues({ ...fill(blanks), spec: { text: text ?? fill().spec.text, blanks } }).join('\n');
  assert.match(f([{ id: '1', answer: 'miss' }]), /\{\{2\}\} in the text has no blank/);
  assert.match(f([{ id: '1', answer: 'miss' }, { id: '2', answer: '0.9' }, { id: '3', answer: 'x' }]), /blank 3 has no \{\{3\}\} in the text/);
  assert.match(f([{ id: '1', answer: 'miss', options: ['hit', 'evict'] }, { id: '2', answer: '0.9' }]), /the answer "miss" is not one of its options/);
  assert.match(f([{ id: '1', answer: 'miss', options: ['miss'] }, { id: '2', answer: '0.9' }]), /1 options \(2–4\)/);
  assert.match(f([{ id: '1', answer: 'miss' }, { id: '2', answer: 'most', numeric: true }]), /numeric but its answer "most" is not a number/);
  assert.match(f([{ id: '1', answer: 'miss' }], 'A {{1}} and a {{1}}.'), /appears twice/);
  assert.match(turnIssues(output({ lang: 'js' })).join(), /lang "js"/);
  assert.match(turnIssues(output({ code: Array.from({ length: 13 }, (_, i) => `print(${i})`).join('\n') })).join(), /13 lines \(at most 12\)/);
  assert.deepEqual(turnIssues(output({ code: `${Array.from({ length: 12 }, (_, i) => `print(${i})`).join('\n')}\n` , answer: '0' })), [], 'a trailing newline is not a 13th line');
  assert.match(turnIssues(output({ answer: '' })).join(), /no answer/);
  assert.match(turnIssues(output({ options: ['0 1', '1\n2'] })).join(), /the answer is not one of the options/);
  assert.deepEqual(turnIssues(output({ options: ['0 1', '0\n1  '] })), [], 'options compare like answers: trailing spaces dropped');
});

test('initialTurn: the starting value of each form', () => {
  assert.equal(initialTurn(pick()), '');
  assert.deepEqual(initialTurn(multi()), []);
  assert.equal(initialTurn(number()), 5);
  assert.equal(initialTurn(number({ start: undefined })), 5.5, 'midpoint of 0.5–10.5');
  assert.equal(initialTurn(number({ start: undefined, min: 0, max: 1, step: 0.3 })), 0.6, 'the midpoint snapped to the step grid, without float noise');
  assert.equal(initialTurn(number({ start: undefined, min: 0, max: 0.3, step: 0.1 })), 0.2);
  assert.deepEqual(initialTurn(sort()), {});
  assert.deepEqual(initialTurn(fill()), {});
  assert.equal(initialTurn(output()), '');
  assert.equal(initialTurn({ type: 'turn', form: 'essay' }), null);
});

test('order starts shuffled: the same for the same id, a permutation, and never already right', () => {
  const o = order();
  const ids = o.spec.items.map((x) => x.id);
  const a = initialTurn(o);
  assert.deepEqual(a, initialTurn(order()), 'deterministic');
  assert.deepEqual([...a].sort(), [...ids].sort());
  assert.notDeepEqual(a, ids);
  for (let k = 0; k < 300; k++) {
    for (const n of [2, 3, 4, 6]) {
      const b = { ...o, id: `tn-seed-${k}`, spec: { items: ids.concat(['e5', 'e6']).slice(0, n).map((id) => ({ id, md: id })) } };
      const v = initialTurn(b);
      assert.notDeepEqual(v, b.spec.items.map((x) => x.id), b.id);
      assert.equal(new Set(v).size, n);
    }
  }
  const seen = new Set(Array.from({ length: 50 }, (_, k) => initialTurn({ ...o, id: `tn-x-${k}` }).join()));
  assert.ok(seen.size > 3, 'different ids shuffle differently');
});

test('gradeTurn: pick, single and multi', () => {
  assert.deepEqual(gradeTurn(pick(), ''), { complete: false, correct: false, marks: {} });
  assert.deepEqual(gradeTurn(pick(), 'a'), { complete: true, correct: true, marks: { a: true } });
  assert.deepEqual(gradeTurn(pick(), 'b'), { complete: true, correct: false, marks: { b: false } });
  assert.equal(gradeTurn(pick(), 'z').complete, false, 'an unknown option is no answer');
  const m = multi();
  assert.deepEqual(gradeTurn(m, []), { complete: false, correct: false, marks: { a: false, b: false, c: true, d: false, e: true } });
  assert.deepEqual(gradeTurn(m, ['a', 'b', 'd']), { complete: true, correct: true, marks: { a: true, b: true, c: true, d: true, e: true } });
  const g = gradeTurn(m, ['a', 'c']);
  assert.equal(g.correct, false);
  assert.deepEqual(g.marks, { a: true, b: false, c: false, d: false, e: true }, 'missed and wrongly picked chips are both marked');
});

test('gradeTurn: number, within the tolerance despite float rounding; default tolerance is one step', () => {
  const b = number();
  assert.equal(gradeTurn(b, 1.5).correct, true);
  assert.equal(gradeTurn(b, 1.8).correct, true, '|1.8 − 1.5| is 0.30000000000000004 in floats');
  assert.equal(gradeTurn(b, 1.2).correct, true);
  assert.equal(gradeTurn(b, 1.9).correct, false);
  assert.equal(gradeTurn(b, '1.6').correct, true, 'a typed number');
  assert.deepEqual(gradeTurn(b, 'abc'), { complete: false, correct: false, marks: {} });
  assert.deepEqual(gradeTurn(b, null), { complete: false, correct: false, marks: {} });
  const d = number({ tolerance: undefined });
  assert.equal(gradeTurn(d, 1.6).correct, true);
  assert.equal(gradeTurn(d, 1.7).correct, false);
  assert.equal(gradeTurn(number({ tolerance: 0 }), 0.1 + 0.2 + 1.2).correct, true, '1.5000000000000002 is 1.5');
  assert.equal(snap(number().spec, 1.4999999), 1.5);
  assert.equal(snap(number().spec, 99), 10.5, 'clamped to max');
});

test('gradeTurn: order marks each item in its right place', () => {
  const o = order();
  assert.deepEqual(gradeTurn(o, ['dns', 'tcp', 'tls', 'get']), { complete: true, correct: true, marks: { dns: true, tcp: true, tls: true, get: true } });
  assert.deepEqual(gradeTurn(o, ['tcp', 'dns', 'tls', 'get']), { complete: true, correct: false, marks: { dns: false, tcp: false, tls: true, get: true } });
  assert.equal(gradeTurn(o, ['dns', 'tcp']).complete, false);
  assert.equal(gradeTurn(o, ['dns', 'dns', 'tls', 'get']).complete, false, 'a repeated id is not a full order');
  assert.equal(gradeTurn(o, initialTurn(o)).correct, false);
});

test('gradeTurn: sort marks only the placed items, and is complete when all are placed', () => {
  const s = sort();
  assert.deepEqual(gradeTurn(s, {}), { complete: false, correct: false, marks: {} });
  assert.deepEqual(gradeTurn(s, { r1: 'hit' }), { complete: false, correct: false, marks: { r1: false } });
  assert.deepEqual(gradeTurn(s, answerOfTurn(s)), { complete: true, correct: true, marks: { r1: true, r2: true, r3: true, r4: true } });
  assert.equal(gradeTurn(s, { ...answerOfTurn(s), r4: 'miss' }).correct, false);
});

test('gradeTurn: fill compares text case-insensitively with spaces collapsed, accepts alternatives, numbers with a tolerance', () => {
  const f = fill();
  assert.deepEqual(gradeTurn(f, { 1: '  MISS ', 2: '0.9' }), { complete: true, correct: true, marks: { 1: true, 2: true } });
  assert.equal(gradeTurn(f, { 1: 'a   Miss', 2: '0.895' }).correct, true, 'accept list, numeric within 0.01');
  assert.deepEqual(gradeTurn(f, { 1: 'hit', 2: '0.8' }).marks, { 1: false, 2: false });
  assert.equal(gradeTurn(f, { 1: 'miss', 2: '' }).complete, false);
  assert.equal(gradeTurn(f, { 1: 'miss', 2: 'ninety' }).marks[2], false);
  const strict = fill([{ id: '1', answer: 'miss' }, { id: '2', answer: '2,000', numeric: true }]);
  assert.equal(gradeTurn(strict, { 1: 'miss', 2: '2000' }).correct, true, 'thousands separators are ignored');
  assert.equal(gradeTurn(strict, { 1: 'miss', 2: '2000.5' }).correct, false, 'numeric with no tolerance is exact');
  const menu = fill([{ id: '1', answer: 'miss', options: ['hit', 'miss'] }, { id: '2', answer: 10, options: ['1.1', '9', '10'] }]);
  assert.deepEqual(turnIssues(menu), []);
  assert.equal(gradeTurn(menu, { 1: 'miss', 2: '10' }).correct, true, 'a numeric answer written as a number');
  assert.equal(normText('  A   Cache\tHIT '), 'a cache hit');
  assert.deepEqual(fillSlots('{{1}} and {{2}}, not {3}'), ['1', '2']);
});

test('gradeTurn: output compares line by line, trailing spaces and final newlines dropped', () => {
  const o = output();
  assert.equal(gradeTurn(o, '0\n1').correct, true);
  assert.equal(gradeTurn(o, '0  \r\n1\t\n\n').correct, true);
  assert.equal(gradeTurn(o, ' 0\n1').correct, false, 'leading spaces count');
  assert.equal(gradeTurn(o, '0 1').correct, false);
  assert.deepEqual(gradeTurn(o, '   '), { complete: false, correct: false, marks: {} });
  assert.equal(normOutput('a  \nb\n\n'), 'a\nb');
});

test('answerOfTurn gives the right value in the shape initialTurn uses, and grading it is correct', () => {
  const b = all();
  assert.equal(answerOfTurn(b.pick), 'a');
  assert.deepEqual(answerOfTurn(multi()), ['a', 'b', 'd']);
  assert.equal(answerOfTurn(b.number), 1.5);
  assert.deepEqual(answerOfTurn(b.order), ['dns', 'tcp', 'tls', 'get']);
  assert.deepEqual(answerOfTurn(b.sort), { r1: 'miss', r2: 'hit', r3: 'miss', r4: 'hit' });
  assert.deepEqual(answerOfTurn(b.fill), { 1: 'Miss', 2: '0.9' });
  assert.equal(answerOfTurn(b.output), '0\n1');
  for (const [form, t] of Object.entries({ ...b, chips: multi() })) {
    assert.equal(typeof answerOfTurn(t), typeof initialTurn(t), form);
    assert.deepEqual(gradeTurn(t, answerOfTurn(t)).correct, true, form);
    assert.equal(gradeTurn(t, initialTurn(t)).correct, false, `${form}: the starting value is never already right`);
  }
});

test('turnText reads as plain text without giving the answer away; turnWords counts what a learner reads', () => {
  const b = all();
  const p = turnText(b.pick);
  assert.match(p, /^Your turn: Do the thing\.\n\(a\) Hit\n\(b\) Miss\n\(c\) Neither\nWhy: Because of the reason\.$/);
  assert.doesNotMatch(p, /correct/);
  assert.match(turnText(multi()), /pick every one that applies/);
  assert.match(turnText(b.number), /A slider from 0.5 to 10.5 ms, in steps of 0.1\./);
  const o = turnText(b.order);
  assert.ok(o.indexOf('Send the request') < o.indexOf('Look up the name') || o.indexOf('Open a connection') < o.indexOf('Look up the name'), 'listed in the shuffled order');
  assert.match(turnText(b.sort), /Sort into: Hit \/ Miss/);
  assert.match(turnText(b.fill), /is a ____\. Nine hits/);
  assert.match(turnText(fill([{ id: '1', answer: 'miss', options: ['hit', 'miss'] }, { id: '2', answer: '1' }])), /is a \[hit \/ miss\]\./);
  assert.match(turnText(b.output), /```python\nfor i in range\(2\):\n {4}print\(i\)\n```/);
  assert.equal(turnWords(b.pick), 3 + 3, 'the prompt and the option text: what the learner reads before acting');
  assert.equal(turnFeedbackWords(b.pick), 4 + 3 * 4, 'the explanation and each option\'s why_md are feedback');
  assert.equal(turnWords(b.output), 3, 'code does not count');
  assert.equal(turnFeedbackWords(b.output), 4);
  assert.equal(turnWords(b.fill), 3 + 15);
  assert.equal(turnFeedbackWords(b.sort), 4 + 4, 'a sort item\'s why_md is feedback');
});
