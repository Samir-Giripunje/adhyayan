import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, validator, code } from '../../tools/node.mjs';
import { repoPath } from '../content.mjs';

// The example topics come from the frozen fixture content (tests/fixtures/content), never the live content root.
const at = (...p) => repoPath(p.join('/'));
import { assignIds, normaliseItem, stripKeys, compareSolver, mergeLesson, refIssues, dedupe, lessonText, keyOf, nextNumbers, LESSON_FIELDS } from '../../app/core/referee.js';
import { lessonReport } from '../../app/core/stock.js';

const profiles = readJson(code('framework', 'profiles.json'));
const T = 'emb-model';
const topic = readJson(at('atlas', 'topics', T, 'topic.json'));
const items = readJson(at('atlas', 'topics', T, 'items.json'));
const A = readJson(at('atlas', 'topics', T, 'sealed', 'A.json'));

const keyFor = (it) => {
  switch (it.kind) {
    case 'single': case 'case': case 'assert_reason': case 'pattern_id': return it.options.find((o) => o.correct).id;
    case 'multi': return it.options.filter((o) => o.correct).map((o) => o.id);
    case 'order': return it.answer.sequence;
    case 'match': return it.answer.rows;
    case 'trace': return it.answer.cells;
    case 'complexity': return it.answer;
    case 'passage': return Object.fromEntries(it.parts.map((p) => [p.id, keyFor(p)]));
    default: return it.answer.value;
  }
};

test('the Referee owns ids: renumbered per use and form, continuing after existing ids; families slash-free; held-out refs follow', () => {
  const raw = [{ id: 'x1', use: 'set', family: 'Fam One', kind: 'single' }, { id: 'x2', use: 'exit', kind: 'single' }, { id: 'x3', use: 'test', form: 'B', kind: 'single' }, { id: 'x4', use: 'set', kind: 'passage', parts: [{ id: 'p', kind: 'single' }] }];
  const { items: out, map } = assignIds('t', raw, ['t/set-4', 't/test-b2']);
  assert.deepEqual(out.map((x) => x.id), ['t/set-5', 't/exit-1', 't/test-b3', 't/set-6']);
  assert.deepEqual(map, { x1: 't/set-5', x2: 't/exit-1', x3: 't/test-b3', x4: 't/set-6' });
  assert.equal(out[0].family, 't-fam-one');
  assert.equal(out[3].parts[0].id, 't/set-6/p1');
  assert.deepEqual(nextNumbers(['t/set-12', 't/test-a3', 't/placement-2']), { set: 12, 'test-a': 3, placement: 2 });
  const n = normaliseItem({ ...items[2], id: 't/set-1', est_seconds: 999, provenance: { origin: 'static' } }, { topic: 't', use: 'set', seal: 'public', origin: 'generated', job: 'stock-t', profiles });
  assert.equal(n.est_seconds, Math.round(profiles.kinds[n.kind].minutes * 60), 'est_seconds comes from profiles, never the author');
  assert.deepEqual(n.provenance, { origin: 'generated', job: 'stock-t' });
});

test('G3 input never carries keys; the comparison grades real U1 items with the app grader', () => {
  const pool = [...items, ...A];
  for (const x of pool.map(stripKeys)) {
    const s = JSON.stringify(x);
    assert.doesNotMatch(s, /"correct"|"answer"|"solution_md"|"hints"|"derivation"|"common_wrong"|"why_md"/, x.id);
  }
  const answers = pool.filter((x) => x.class !== 'judged' && x.class !== 'code').map((x) => ({ item: x.id, response: keyFor(x) }));
  const ok = compareSolver(pool, answers);
  assert.equal(ok.disagree.length, 0);
  assert.equal(ok.missing.length, 0);
  const wrong = compareSolver(pool, answers.map((a, i) => (i === 0 ? { ...a, response: 'zz', note: 'two options fit' } : a)));
  assert.equal(wrong.disagree.length, 1);
  assert.equal(wrong.disagree[0].note, 'two options fit');
  assert.equal(wrong.disagree[0].key, keyOf(pool[0]));
  assert.deepEqual(compareSolver(pool, answers.slice(1)).missing, [answers[0].item]);
});

test('mergeLesson keeps the stub identity, takes only lesson fields and renumbers every block id in reading order', () => {
  const stub = { ...Object.fromEntries(['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'].map((k) => [k, topic[k]])), status: 'stub' };
  const out = { ...Object.fromEntries(LESSON_FIELDS.map((k) => [k, topic[k]])), title: 'A model renamed me', est_min: 99, evil: true };
  out.parts = out.parts.map((p) => ({ ...p, beats: p.beats.map((b) => ({ ...b, blocks: b.blocks.map((x) => ({ id: 'whatever', block: x.block })) })) }));
  const m = mergeLesson(stub, out, { job: 'lesson-emb-model' });
  assert.equal(m.title, topic.title);
  assert.equal(m.est_min, topic.est_min, 'topic minutes belong to the compile (S4-6)');
  assert.equal(m.evil, undefined);
  assert.equal(m.status, 'drafted');
  assert.equal(m.mode, topic.mode_hint);
  assert.deepEqual(m.provenance, { origin: 'generated', job: 'lesson-emb-model' });
  assert.deepEqual(validator()('topic', m), []);
  assert.ok(lessonReport(m).find((c) => c.id === 'block-ids').ok);
});

test('G0 references: unknown KCs, misconceptions, beats and exit items are reported; course-wide references are allowed', () => {
  const courseMcs = ['emb-keyword-gap', 'emb-cosine'].flatMap((t) => readJson(at('atlas', 'topics', t, 'topic.json')).misconceptions.map((m) => m.id));
  assert.deepEqual(refIssues(topic, items, { A }, {}, { courseMcs }), []);
  const bad = [{ ...items[1], kcs: ['kc-nope'] }, { ...items[2], options: items[2].options?.map((o, i) => (i === 0 ? { ...o, misconception: 'mc-nope' } : o)) }];
  const issues = refIssues({ ...topic, exit_ticket: ['emb-model/exit-9'] }, bad);
  assert.ok(issues.some((m) => /exit_ticket emb-model\/exit-9/.test(m)));
  assert.ok(issues.some((m) => /unknown KC kc-nope/.test(m)));
  assert.ok(issues.some((m) => /unknown misconception mc-nope/.test(m)));
  assert.deepEqual(refIssues(topic, [{ ...items[1], kcs: [...items[1].kcs, 'kc-other'] }], {}, {}, { courseKcs: ['kc-other'] }).filter((m) => /kc-other/.test(m)), []);
});

test('G5: a copy is a near-duplicate, a numbers-only variant is not; famous problem names stay out of proof pools', () => {
  const x = { ...items[3], id: 'n1', use: 'set' };
  assert.equal(dedupe([x], [items[3]]).length, 1);
  const variant = { id: 'v', use: 'set', prompt_md: 'A store holds 1,000,000 vectors of 384 float32 numbers. How many GB?' };
  const other = { id: 'o', use: 'set', prompt_md: 'A store holds 2,500,000 vectors of 768 float32 numbers. How many GB?' };
  assert.deepEqual(dedupe([variant], [other]), []);
  assert.match(dedupe([{ id: 'f', use: 'test', prompt_md: 'Solve Two Sum with a hash map.' }], [], { famous: ['Two Sum'] })[0], /famous problem "Two Sum"/);
});

test('the novice and the critic read the lesson as text; only the critic sees in-lesson answers', () => {
  const plain = lessonText(topic);
  const keyed = lessonText(topic, { answers: true });
  assert.ok(plain.includes(topic.parts[0].beats[0].title));
  assert.ok(!plain.includes('(correct)'));
  assert.ok(keyed.includes('(correct)'));
});

test('a null optional field means "none": stripped before validation; schema notes report the real error, not oneOf noise', async () => {
  const { stripNulls, focusErrors } = await import('../../app/core/referee.js');
  assert.deepEqual(stripNulls({ a: 1, b: null, c: [{ d: null, e: 2 }] }), { a: 1, c: [{ e: 2 }] });
  const noise = ["/p/0/block must have required property 'md'", '/p/0/block/type must be equal to constant', "/p/0/block must have required property 'widget'", '/p/0/block/question/options/2/misconception must be string'];
  assert.deepEqual(focusErrors(noise), ['/p/0/block/question/options/2/misconception must be string']);
  assert.equal(focusErrors(["/x must have required property 'a'", "/x must have required property 'b'", "/x must have required property 'c'", "/x must have required property 'd'", "/x must have required property 'e'"]).length, 1, 'many shallow errors on one path collapse into one hint');
});
