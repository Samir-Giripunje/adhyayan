import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stockReport, lessonReport, itemIssues, traceCells, sizeKey, QUOTA, kindCoverage } from '../../app/core/stock.js';
import { lint } from '../../app/core/lint.js';
import { loadCourseBundle, validator } from '../../tools/node.mjs';
import { CONTENT } from '../content.mjs';

const profiles = JSON.parse(readFileSync(new URL('../../framework/profiles.json', import.meta.url)));
const topic = { id: 't', size: 'micro', mode: 'quiz', kcs: [{ id: 'kc-a', version: 1, statement: 's' }], exit_ticket: ['t/exit-1', 't/exit-2'] };
let n = 0;
const item = (use, level, kind = 'single', extra = {}) => ({ id: `t/${use}-${++n}`, version: 1, family: `fam-${use}-${n}`, kind, class: profiles.kinds[kind].class, scaffold: 'independent', level, topic: 't', kcs: ['kc-a'], use, origin: 'static', seal: use === 'set' || use === 'exit' ? 'public' : 'sealed', est_seconds: 60, prompt_md: 'Q', hints: ['a', 'b'], solution_md: 's', provenance: { origin: 'static' }, options: [{ id: 'a', md: 'x', correct: true, why_md: 'w' }, { id: 'b', md: 'y', why_md: 'w' }, { id: 'c', md: 'z', why_md: 'w' }], ...extra });

function microStock() {
  n = 0;
  const items = [
    item('set', 1), item('set', 1, 'pattern_id'), item('set', 2, 'assert_reason', { options: 'abcd'.split('').map((id) => ({ id, md: id, correct: id === 'a', why_md: 'w' })) }), item('set', 2), item('set', 3, 'case'), item('set', 3, 'multi', { options: 'abcd'.split('').map((id) => ({ id, md: id, correct: id < 'c', why_md: 'w' })) }),
    { ...item('exit', 1), id: 't/exit-1' }, { ...item('exit', 2), id: 't/exit-2' },
  ];
  const sealed = { A: [item('test', 2, 'single', { form: 'A' }), item('test', 2, 'single', { form: 'A' })], B: [item('test', 2, 'single', { form: 'B' }), item('test', 2, 'single', { form: 'B' })], transfer: [item('transfer', 3), item('transfer', 3)] };
  return { items, sealed };
}

test('a fully stocked micro quiz topic meets §7.6: 2/2/2 practice, ≥ 4 kinds, 2 exit, contracts in A, B and transfer', () => {
  const { items, sealed } = microStock();
  const r = stockReport(topic, items, sealed, profiles);
  assert.deepEqual(r.filter((c) => !c.ok), []);
  assert.equal(sizeKey({ size: 'standard', kcs: [1, 2, 3] }), 'standard-3');
  assert.deepEqual(QUOTA.big.practice, [4, 5, 5]);
  assert.deepEqual(kindCoverage({ t: items }), ['assert_reason', 'case', 'multi', 'pattern_id', 'single']);
});

test('what is broken for a learner fails: an empty form, shared or repeated items, a family seen in practice', () => {
  const { items, sealed } = microStock();
  const bad = stockReport(topic, items.slice(1), { A: [], B: [...sealed.B, sealed.A[0], sealed.A[0]], transfer: [{ ...sealed.transfer[0], family: items[1].family }] }, profiles);
  assert.deepEqual(bad.filter((c) => !c.ok).map((c) => c.id).sort(), ['families', 'form-A', 'ids']);
  const shared = stockReport(topic, items, { A: sealed.A, B: [...sealed.B, sealed.A[0]], transfer: sealed.transfer }, profiles);
  assert.deepEqual(shared.filter((c) => !c.ok).map((c) => c.id).sort(), ['forms-disjoint', 'ids']);
});

test('numbers never decide: few questions or few kinds are notes; no practice or no check at the end fails', () => {
  const { items, sealed } = microStock();
  const one = [items.find((x) => x.use === 'set'), ...items.filter((x) => x.use === 'exit')];
  const short = stockReport(topic, one, { A: sealed.A.slice(0, 1), B: sealed.B, transfer: sealed.transfer }, profiles);
  assert.deepEqual(short.filter((c) => !c.ok), []);
  assert.deepEqual(short.filter((c) => c.note).map((c) => c.id).sort(), ['form-A', 'kinds', 'practice']);
  const none = stockReport({ ...topic, exit_ticket: [] }, items.filter((x) => x.use !== 'set'), sealed, profiles);
  assert.deepEqual(none.filter((c) => !c.ok && ['practice', 'exit'].includes(c.id)).map((c) => c.id), ['practice', 'exit']);
});

test('item rules: option counts, assert-reason key, match rows, trace blanks, code tests and derivations', () => {
  n = 0;
  assert.match(itemIssues(item('set', 1, 'single', { options: [{ id: 'a', md: 'x', correct: true, why_md: 'w' }, { id: 'b', md: 'y', correct: true, why_md: 'w' }, { id: 'c', md: 'z', why_md: 'w' }] }), profiles)[0], /exactly one correct/);
  assert.match(itemIssues(item('set', 2, 'assert_reason'), profiles)[0], /options a–d/);
  assert.match(itemIssues(item('set', 1, 'match', { options: [{ id: 'l1', md: 'x', why_md: 'w' }, { id: 'r1', md: 'y', why_md: 'w' }], answer: { rows: { l1: 'r9' } } }), profiles)[0], /match rows/);
  const tr = item('set', 1, 'trace', { options: undefined, context_md: '| a | b |\n|---|---|\n| 1 | ? |', answer: { cells: { '0,0': '1' } }, derivation: { lang: 'python', code: 'answer={}' } });
  assert.match(itemIssues(tr, profiles)[0], /\? cell/);
  assert.deepEqual(traceCells(tr.context_md).blanks, ['0,1']);
  // An escaped pipe inside a cell is text, not a column break.
  const piped = traceCells('| step | a \\| b |\n|---|---|\n| 1 | ? |\n| 2 | {1} \\| {2} |');
  assert.deepEqual(piped.header, ['step', 'a | b']);
  assert.deepEqual(piped.body, [['1', '?'], ['2', '{1} | {2}']]);
  assert.deepEqual(piped.blanks, ['0,1']);
  assert.match(itemIssues(item('set', 2, 'code', { options: undefined }), profiles)[0], /starter code/);
  assert.match(itemIssues(item('set', 2, 'numeric', { options: undefined, answer: { value: 1, tolerance: 0 } }), profiles)[0], /derivation/);
  assert.match(itemIssues(item('set', 1, 'multi'), profiles).join(), /below the kind's minimum/);
});

test('G0: an item of an unregistered kind is rejected by the schema, the item rules and lint L23', () => {
  n = 0;
  const alien = { ...item('set', 1), kind: 'hologram' };
  assert.ok(validator()('item', alien).some((e) => e.includes('/kind')));
  assert.match(itemIssues(alien, profiles)[0], /no registered renderer/);
  const bundle = loadCourseBundle('embeddings-semantic-search');
  const id = 'emb-keyword-gap';
  const stocked = { ...bundle, topics: { ...bundle.topics, [id]: { ...bundle.topics[id], status: 'stocked' } }, items: { ...bundle.items, [id]: [...bundle.items[id], { ...alien, id: `${id}/set-99`, topic: id }] } };
  const l23 = lint(stocked, { phases: ['T'] }).find((r) => r.id === 'L23');
  assert.equal(l23.result, 'fail');
  assert.equal(l23.failures[0].target, `${id}/set-99`);
});

test('lesson minimums: parts, beats, worked examples per KC, sequential block ids, two doubts per beat', () => {
  const blk = (i, block) => ({ id: `blk-t-${String(i).padStart(2, '0')}`, block });
  const t = { id: 't', size: 'micro', kcs: [{ id: 'kc-a' }], introduces: ['thing'], glossary: [{ term: 'Thing', md: 'x' }], recap: { pitfall: 'p' },
    anticipated_doubts: [{ beat: 'b-1' }, { beat: 'b-1' }],
    parts: [{ id: 'p1', title: 'P', beats: [{ id: 'b-1', title: 'B', kcs: ['kc-a'], est_minutes: 5, blocks: [blk(1, { type: 'prose', md: 'x' }), blk(2, { type: 'worked_example' }), blk(3, { type: 'check' })] }] }] };
  assert.deepEqual(lessonReport(t).filter((c) => !c.ok), []);
  const broken = { ...t, anticipated_doubts: [{ beat: 'b-1' }], parts: [{ ...t.parts[0], beats: [{ ...t.parts[0].beats[0], blocks: [blk(1, { type: 'prose' }), blk(3, { type: 'check' })] }] }] };
  assert.deepEqual(lessonReport(broken).filter((c) => !c.ok).map((c) => c.id).sort(), ['block-ids', 'doubts', 'worked']);
});

test('step 4 exit: U1 is stocked to §7.6 and §5.1 with ≥ 6 kinds, and every derivation and code test reproduces (G2)', async () => {
  const { checkTopicDir } = await import('../../tools/stock-check.mjs');
  const bundle = loadCourseBundle('embeddings-semantic-search');
  const u1 = bundle.units['emb-u1-meaning'];
  assert.equal(u1.status, 'stocked');
  const kinds = new Set();
  for (const { id } of u1.topics) {
    const t = bundle.topics[id];
    assert.equal(t.status, 'stocked', id);
    const all = [...bundle.items[id], ...Object.values(bundle.sealed[id]).flat()];
    all.forEach((x) => kinds.add(x.kind));
    assert.deepEqual([...stockReport(t, bundle.items[id], bundle.sealed[id], profiles), ...lessonReport(t)].filter((c) => !c.ok), [], id);
    const r = checkTopicDir(new URL(`atlas/topics/${id}`, `file://${CONTENT}`).pathname);
    assert.deepEqual([r.schema, r.python.failures], [[], []], id);
  }
  assert.ok(kinds.size >= 6, `${kinds.size} kinds`);
  assert.equal(kinds.size, 17);
});

test('the exit ticket is a range per size: micro 2, standard 3–5, big 4–6; its minutes follow its length', async () => {
  const { exitMinutes } = await import('../../app/core/lesson.js');
  assert.deepEqual([QUOTA.micro.exit, QUOTA['standard-2'].exit, QUOTA['standard-3'].exit, QUOTA.big.exit], [[2, 2], [3, 5], [3, 5], [4, 6]]);
  const exits = (k) => Array.from({ length: k }, (_, i) => ({ ...item('exit', 1 + (i % 2)), id: `t/exit-${i + 1}` }));
  const exitRow = (t, k) => stockReport({ ...t, exit_ticket: exits(k).map((x) => x.id) }, [...microStock().items.filter((x) => x.use === 'set'), ...exits(k)], {}, profiles).find((c) => c.id === 'exit');
  const sizes = { micro: { size: 'micro', kcs: [{ id: 'kc-a' }] }, standard: { size: 'standard', kcs: [{ id: 'kc-a' }, { id: 'kc-b' }] }, big: { size: 'big', kcs: [{ id: 'kc-a' }, { id: 'kc-b' }, { id: 'kc-c' }, { id: 'kc-d' }] } };
  // outside the range is a note; no exit item at all fails
  const row = (size, k) => exitRow({ ...topic, ...sizes[size] }, k);
  const usual = (size, k) => !row(size, k).note;
  assert.deepEqual([1, 2, 3].map((k) => usual('micro', k)), [false, true, false]);
  assert.deepEqual([2, 3, 4, 5, 6].map((k) => usual('standard', k)), [false, true, true, true, false]);
  assert.deepEqual([3, 4, 5, 6, 7].map((k) => usual('big', k)), [false, true, true, true, false]);
  assert.ok([1, 7].every((k) => row('standard', k).ok));
  assert.equal(row('micro', 0).ok, false);
  assert.equal(row('standard', 6).detail, '6 exit items (usual 3–5, L1–L2, use exit)');
  assert.equal(row('micro', 2).detail, '2 exit items (usual 2, L1–L2, use exit)');
  // the schema takes six; L19 counts a minute a question, never under the size's base
  const v = validator();
  const stocked = JSON.parse(readFileSync(new URL('../fixtures/content/atlas/topics/emb-cosine/topic.json', import.meta.url)));
  assert.equal(stocked.status, 'stocked');
  assert.deepEqual(v('topic', { ...stocked, exit_ticket: Array.from({ length: 6 }, (_, i) => `emb-cosine/exit-${i + 1}`) }).filter((e) => /exit_ticket/.test(e)), []);
  assert.ok(v('topic', { ...stocked, exit_ticket: Array.from({ length: 7 }, (_, i) => `emb-cosine/exit-${i + 1}`) }).some((e) => /exit_ticket/.test(e)));
  assert.deepEqual([exitMinutes({ size: 'standard', exit_ticket: ['a', 'b', 'c'] }), exitMinutes({ size: 'standard', exit_ticket: ['a', 'b', 'c', 'd', 'e'] }), exitMinutes({ size: 'big' })], [3, 5, 4]);
});

test('a screen lesson\'s exit ticket may ask at L3; a flow lesson\'s stays at L1–L2', () => {
  const { items, sealed } = microStock();
  const l3 = items.map((x) => (x.id === 't/exit-2' ? { ...x, level: 3 } : x));
  const exit = (t) => stockReport(t, l3, sealed, profiles).find((c) => c.id === 'exit');
  assert.equal(exit(topic).note, true);
  assert.match(exit(topic).detail, /L1–L2/);
  assert.equal(exit({ ...topic, format: 'predict-step' }).ok, true);
  assert.match(exit({ ...topic, format: 'predict-step' }).detail, /L1–L3/);
});
