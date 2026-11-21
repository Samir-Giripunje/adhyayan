import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeKey, defaultView, defaultOpen, reviewTopics, splitUnit, mapModel, openHref, openLabel, stateWords, stripMd, firstSentence, answerLine, learnLines, sourceLinks, freshlyDone, doneKeys, stepZoom, fitZoom, ZOOMS } from '../../app/core/mapview.js';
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

test('the view switch: map on desktop, outline on a phone, a saved choice always wins', () => {
  assert.equal(defaultView(1440), 'map');
  assert.equal(defaultView(390), 'outline');
  assert.equal(defaultView(390, 'map'), 'map');
  assert.equal(defaultView(1440, 'outline'), 'outline');
  assert.equal(defaultView(1440, 'nonsense'), 'map');
  assert.equal(nodeKey({ type: 'lesson', id: 't1' }), 'lesson:t1');
});

test('a small course opens every unit; a big one opens the level you are in and folds the rest', () => {
  assert.deepEqual([...defaultOpen(path)], ['u1', 'u2']);
  const many = (lv, n, cur) => ({ name: lv, current: cur, units: Array.from({ length: n }, (_, i) => ({ id: `${lv}${i}`, topics: [], nodes: [] })) });
  const big = { levels: [many('a', 4, false), many('b', 5, true)] };
  assert.deepEqual([...defaultOpen(big)], ['b0', 'b1', 'b2', 'b3', 'b4']);
  const done = { levels: [many('a', 4, false), many('b', 5, false)] };
  assert.deepEqual([...defaultOpen(done)].length, 5, 'all done: the last level is open');
});

test('lessons fan out left then right with their tasks; the unit test and unit-wide tasks hang on the spine', () => {
  const m = mapModel(path, { formatOf });
  const [u1] = m.levels[0].units;
  assert.deepEqual(u1.left.map((x) => x.key), ['lesson:t1', 'lesson:t2', 'activity:a1']);
  assert.deepEqual(u1.right.map((x) => x.key), ['lesson:t3']);
  assert.deepEqual(u1.foot.map((x) => x.key), ['test:test-u1']);
  const u2 = m.levels[1].units[0];
  assert.deepEqual(u2.foot.map((x) => x.key), ['test:test-u2', 'activity:a2']);
  assert.equal(m.current, 'lesson:t2');
  assert.equal(u1.current, true);
  assert.equal(u1.left[2].tag, 'Try it · code');
  assert.equal(u1.left[2].anchor, 't2');
  assert.deepEqual(m.order.slice(0, 6), ['unit:u1', 'lesson:t1', 'lesson:t2', 'activity:a1', 'lesson:t3', 'test:test-u1'], 'reading order: unit, left, right, foot');
  const s = splitUnit([{ type: 'activity', id: 'x', anchor: null }]);
  assert.deepEqual([s.left.length, s.right.length, s.foot.length], [0, 0, 1]);
});

test('node shapes: done, current, new, unwritten, and violet "needs review" for a done topic with recall due', () => {
  const m = mapModel(path, { formatOf, review: new Set(['t1']) });
  const [u1] = m.levels[0].units;
  assert.deepEqual(u1.left.map((x) => x.shape), ['review', 'current', 'new']);
  const t4 = m.levels[1].units[0].left[0];
  assert.equal(t4.unwritten, true);
  assert.equal(m.levels[1].units[0].foot[1].shape, 'done');
  const model = { info: { t1: { kcs: ['k1'] }, t2: { kcs: ['k2'] } } };
  assert.deepEqual([...reviewTopics(model, { items: [{ kind: 'review', kcs: ['k1'] }] })], ['t1']);
  assert.equal(reviewTopics(model, { items: [] }).size, 0);
});

test('folded units keep a summary (dots) and drop out of the keyboard order', () => {
  const m = mapModel(path, { formatOf, open: new Set(['u1']) });
  const u2 = m.levels[1].units[0];
  assert.equal(u2.collapsed, true);
  assert.deepEqual(u2.dots.map((d) => d.shape), ['new', 'new', 'new', 'done']);
  assert.ok(m.order.includes('unit:u2'));
  assert.ok(!m.order.includes('lesson:t5'));
});

test('the drawer: where a node opens, its button, and its state in plain words', () => {
  const m = mapModel(path, { formatOf });
  const [t1, t2, a1] = m.levels[0].units[0].left;
  const t4 = m.levels[1].units[0].left[0];
  const test1 = m.levels[0].units[0].foot[0];
  assert.equal(openHref(t2, 'c'), '#/c/c/t/t2');
  assert.equal(openHref(t4, 'c'), null, 'an unwritten lesson offers Generate instead');
  assert.equal(openHref(a1, 'c'), '#/c/c/a/a1');
  assert.equal(openHref(test1, 'c'), null);
  assert.equal(openHref(test1, 'c', '#/test/start/unit%3Au1'), '#/test/start/unit%3Au1');
  assert.deepEqual([openLabel(t1), openLabel(t2), openLabel(a1), openLabel(test1)], ['Open lesson again', 'Continue lesson', 'Open task', 'Start test']);
  const words = [stateWords(t1, 'practiced'), stateWords(t2), stateWords(t4), stateWords({ ...t1, shape: 'review' }), stateWords(test1), stateWords(a1), stateWords({ ...t2, state: 'todo' }, 'learning')];
  assert.deepEqual(words, ['Done · checked by practice', 'You are here', 'Not written yet', 'Due for recall · one quick question brings it back', 'Opens after the last topic of this unit', 'Ready when you are', 'Started · not finished yet']);
  assert.equal(stateWords(test1, null, { unitDone: true }), 'Every topic is done · it comes up in your plan soon');
  assert.deepEqual(jargonHits(words.join(' ')), [], 'drawer words pass the jargon lint');
});

test('the teaser: the first sentence of the answer, without markdown; ideas in plain words; sources a learner can open', () => {
  assert.equal(stripMd('**Cosine** is `a·b` over [lengths](http://x). Next.'), 'Cosine is a·b over lengths. Next.');
  assert.equal(firstSentence('One idea. Two ideas.'), 'One idea.');
  assert.equal(stripMd('An [[embedding model]] turns [[vector|vectors]] into text.'), 'An embedding model turns vectors into text.', 'glossary links read as plain words');
  assert.ok(firstSentence('x'.repeat(300)).endsWith('…'));
  const v2 = { id: 't', title: 'T', kcs: [{ id: 'kc-a', statement: 'Plain idea.' }, 'kc-b'], answer: 'A **single** number for direction. More words.', est_min: 10, size: 'standard' };
  assert.equal(answerLine(v2), 'A single number for direction.');
  assert.equal(answerLine({ ...v2, status: 'stub' }), null);
  assert.equal(answerLine(null), null);
  assert.deepEqual(learnLines(v2), ['Plain idea.'], 'statements only, never ids');
  const sources = { entries: [{ id: 'rm', ref: 'https://roadmap.sh/ai-engineer', sections: [{ entries: [{ id: 'sim', title: 'Similarity search' }] }] }, { id: 'pack', ref: 'strata://pack' }] };
  assert.deepEqual(sourceLinks({ sources: [{ source: 'rm', entry: 'sim' }, { source: 'pack', entry: 'x' }, { source: 'gone' }] }, sources), [{ title: 'Similarity search', site: 'roadmap.sh', href: 'https://roadmap.sh/ai-engineer' }]);
  assert.deepEqual(sourceLinks({}, null), []);
  const primer = { entries: [{ id: 'p', ref: 'https://raw.githubusercontent.com/donnemartin/system-design-primer/master/README.md', sections: [{ id: 'communication', title: 'Communication', entries: [{ id: 'rest', title: 'Representational state transfer (REST)' }] }] }] };
  assert.deepEqual(sourceLinks({ sources: [{ source: 'p', entry: 'communication/rest' }, { source: 'p', entry: 'communication/gone' }] }, primer), [
    { title: 'Representational state transfer (REST)', site: 'System design primer', href: 'https://github.com/donnemartin/system-design-primer' },
    { title: 'Communication', site: 'System design primer', href: 'https://github.com/donnemartin/system-design-primer' },
  ], '"section/entry" ids; a raw README links to its repository, named after it');
});

test('the step-done moment: only steps that turned done since last seen, never on a first visit', () => {
  assert.deepEqual(doneKeys(path), ['lesson:t1', 'activity:a2']);
  assert.deepEqual(freshlyDone(null, ['lesson:t1']), []);
  assert.deepEqual(freshlyDone(['lesson:t1'], ['lesson:t1', 'activity:a2']), ['activity:a2']);
  assert.deepEqual(freshlyDone(['lesson:t1', 'activity:a2'], ['lesson:t1']), []);
});

test('zoom steps and Fit', () => {
  assert.equal(stepZoom(1, 1), 1.15);
  assert.equal(stepZoom(1, -1), 0.9);
  assert.equal(stepZoom(ZOOMS[0], -1), ZOOMS[0]);
  assert.equal(stepZoom(ZOOMS.at(-1), 1), ZOOMS.at(-1));
  assert.equal(stepZoom(0.95, 1), 1);
  assert.equal(fitZoom(980, 2000, 1200, 800), ZOOMS[0], "nothing fits: the smallest step");
  assert.equal(fitZoom(980, 700, 1200, 800), 1);
  assert.equal(fitZoom(980, null, 700, null), 0.7);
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
