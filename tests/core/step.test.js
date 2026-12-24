import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeKey, reviewTopics, stepsOf, openHref, openLabel, stateWords, stripMd, firstSentence, answerLine, learnLines, freshlyDone, doneKeys } from '../../app/core/step.js';
import { nextLabel, handsOnCount, stepBar } from '../../app/core/steps.js';
import { jargonHits } from '../../app/core/jargon.js';

// A coursePath()-shaped value: unit 1 with three lessons, a try-it after lesson 2 and its unit test; unit 2 with an
// unwritten lesson, a written one and a unit-wide task.
const unit1 = { id: 'u1', title: 'Meaning as vectors', topics: [{ id: 't1', state: 'done' }, { id: 't2', state: 'current' }, { id: 't3', state: 'todo' }], nodes: [
  { type: 'lesson', id: 't1', title: 'Keyword search', n: 1, state: 'done', min: 8 },
  { type: 'lesson', id: 't2', title: 'Dot product', n: 2, state: 'current', min: 36 },
  { type: 'activity', id: 'a1', kind: 'try-it', title: 'Try it: write the code', state: 'todo', min: 15, at: { at: 'topic', id: 't2' } },
  { type: 'lesson', id: 't3', title: 'Embedding models', n: 3, state: 'todo', min: 25 },
  { type: 'test', id: 'test-u1', state: 'todo' },
] };
const unit2 = { id: 'u2', title: 'Retrieval', topics: [{ id: 't4', state: 'todo' }, { id: 't5', state: 'todo' }], nodes: [
  { type: 'lesson', id: 't4', title: 'Not written', n: 4, state: 'todo', unwritten: true, min: 20 },
  { type: 'lesson', id: 't5', title: 'Ranking', n: 5, state: 'todo', min: 25 },
  { type: 'test', id: 'test-u2', state: 'todo' },
  { type: 'activity', id: 'a2', kind: 'question-bank', title: 'Past papers', state: 'done', at: { at: 'unit', id: 'u2' } },
] };
const path = { levels: [{ name: 'Basics', current: true, done: 1, total: 3, units: [unit1] }, { name: 'Core', current: false, done: 0, total: 2, units: [unit2] }], total: 5, done: 1 };
const formatOf = (id) => (id === 'a1' ? 'code' : null);

test('every step of the course by its key, with its unit, its sign and its shape', () => {
  const x = stepsOf(path, { formatOf, review: new Set(['t1']) });
  assert.deepEqual(Object.keys(x), ['lesson:t1', 'lesson:t2', 'activity:a1', 'lesson:t3', 'test:u1', 'lesson:t4', 'lesson:t5', 'test:u2', 'activity:a2']);
  assert.deepEqual([x['lesson:t1'].shape, x['lesson:t2'].shape, x['lesson:t3'].shape, x['activity:a2'].shape], ['review', 'current', 'new', 'done']);
  assert.equal(x['activity:a1'].tag, 'Try it · code');
  assert.equal(x['activity:a1'].anchor, 't2');
  assert.equal(x['activity:a2'].anchor, null);
  assert.equal(x['lesson:t4'].unwritten, true);
  assert.deepEqual([x['test:u2'].unitN, x['test:u2'].unitTitle, x['test:u2'].unit], [2, 'Retrieval', 'u2']);
  assert.equal(nodeKey({ type: 'lesson', id: 't1' }), 'lesson:t1');
  const model = { info: { t1: { kcs: ['k1'] }, t2: { kcs: ['k2'] } } };
  assert.deepEqual([...reviewTopics(model, { items: [{ kind: 'review', kcs: ['k1'] }] })], ['t1']);
  assert.equal(reviewTopics(model, { items: [] }).size, 0);
});

test('the panel of a step: where it opens, its button, and its state in plain words', () => {
  const x = stepsOf(path, { formatOf });
  const t1 = x['lesson:t1'], t2 = x['lesson:t2'], a1 = x['activity:a1'], t4 = x['lesson:t4'], test1 = x['test:u1'];
  assert.equal(openHref(t2, 'c'), '#/c/c/t/t2');
  assert.equal(openHref(t4, 'c'), null, 'an unwritten lesson offers Generate instead');
  assert.equal(openHref(a1, 'c'), '#/c/c/a/a1');
  assert.equal(openHref(test1, 'c'), null);
  assert.equal(openHref(test1, 'c', '#/test/start/unit%3Au1'), '#/test/start/unit%3Au1');
  assert.deepEqual([openLabel(t1), openLabel(t2), openLabel(a1), openLabel(test1)], ['Open lesson again', 'Continue lesson', 'Open task', 'Start test']);
  const words = [stateWords(t1, 'practiced'), stateWords(t2), stateWords(t4), stateWords({ ...t1, shape: 'review' }), stateWords(test1), stateWords(a1), stateWords({ ...t2, state: 'todo' }, 'learning')];
  assert.deepEqual(words, ['Done · checked by practice', 'You are here', 'Not written yet', 'Due for recall · one quick question brings it back', 'Opens after the last topic of this unit', 'Ready when you are', 'Started · not finished yet']);
  assert.deepEqual(jargonHits(words.join(' ')), [], 'the words pass the jargon lint');
});

test('the teaser: the first sentence of the answer, without markdown; ideas in plain words', () => {
  assert.equal(stripMd('**Cosine** is `a·b` over [lengths](http://x). Next.'), 'Cosine is a·b over lengths. Next.');
  assert.equal(firstSentence('One idea. Two ideas.'), 'One idea.');
  assert.equal(stripMd('An [[embedding model]] turns [[vector|vectors]] into text.'), 'An embedding model turns vectors into text.', 'glossary links read as plain words');
  assert.ok(firstSentence('x'.repeat(300)).endsWith('…'));
  const v2 = { id: 't', title: 'T', kcs: [{ id: 'kc-a', statement: 'Plain idea.' }, 'kc-b'], answer: 'A **single** number for direction. More words.', est_min: 10, size: 'standard' };
  assert.equal(answerLine(v2), 'A single number for direction.');
  assert.equal(answerLine({ ...v2, status: 'stub' }), null);
  assert.equal(answerLine(null), null);
  assert.deepEqual(learnLines(v2), ['Plain idea.'], 'statements only, never ids');
});

test('the step-done moment: only steps that turned done since last seen, never on a first visit', () => {
  assert.deepEqual(doneKeys(path), ['lesson:t1', 'activity:a2']);
  assert.deepEqual(freshlyDone(null, ['lesson:t1']), []);
  assert.deepEqual(freshlyDone(['lesson:t1'], ['lesson:t1', 'activity:a2']), ['activity:a2']);
  assert.deepEqual(freshlyDone(['lesson:t1', 'activity:a2'], ['lesson:t1']), []);
});

test('Next names a clear destination: a generic "Try it" title gets its type and its lesson', () => {
  const p = { levels: [{ name: 'B', units: [{ ...unit1, nodes: unit1.nodes.map((x) => (x.id === 't3' ? { ...x, unwritten: true } : x)) }] }] };
  const m = stepBar(p, 'c', { type: 'lesson', id: 't2' }, formatOf);
  assert.equal(m.next.lesson, 'Dot product');
  assert.equal(nextLabel(m.next), 'Next: Try it · code · Dot product');
  assert.equal(nextLabel({ type: 'lesson', title: 'Ranking', tag: 'Lesson' }), 'Next: Ranking');
  assert.equal(nextLabel({ type: 'activity', title: 'Fix a decorator', tag: 'Try it · code', lesson: 'L' }, 'Fix a decorator'), 'Next: Try it · code · L', 'never the same words as this screen');
  assert.equal(nextLabel({ type: 'activity', title: 'Fix a decorator', tag: 'Try it · code' }), 'Next: Fix a decorator');
  assert.equal(nextLabel(null), null);
});

test('hands-on counts respect the practice profile: an exam course with profile "none" counts no Lab exercises', () => {
  const labs = { u1: { exercises: [1, 2, 3, 4, 5] } };
  assert.equal(handsOnCount({ sections: [{ kind: 'question-bank' }], labs, practice: { profile: 'none' } }), 0);
  assert.equal(handsOnCount({ sections: [{ kind: 'try-it' }], labs, practice: { profile: 'none' } }), 1, 'a pinned Try it still counts');
  assert.equal(handsOnCount({ sections: [{ kind: 'try-it' }], labs, practice: { profile: 'code' } }), 6);
  assert.equal(handsOnCount({ sections: [], labs }), 5, 'no profile file: as before');
  assert.equal(handsOnCount(null), 0);
});
