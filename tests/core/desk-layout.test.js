// Every lesson, however old, as the screens of the lesson page: what stands where, and that his place, his answers and
// his notes find their way there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deskLayout, besideOf, sceneryAgain, besideIssues, draftOf, screenKeys, stepKey, pickOf, OPENING } from '../../app/core/desk-layout.js';
import { lessonLayout } from '../../app/core/lesson.js';
import { stopsOf } from '../../app/core/stops.js';
import { needs050App } from '../../bridge/pack.mjs';

const pick = (id) => ({ type: 'turn', id, form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'A' }, { id: 'b', md: 'B', correct: true }] } });
const picture = { type: 'diagram', kind: 'flow', id: 'p1', title: 'P', alt: 'p', spec: { nodes: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], edges: [{ from: 'a', to: 'b' }] } };
const base = { id: 'x', title: 'A queue', size: 'micro', est_min: 8, kcs: [] };
const flow = { ...base, hook: { md: 'It is slow.', guess: pick('g') }, answer: 'Put a queue between.', recap: { ask: 'Why?', points: ['a', 'b'] }, deeper: [{ title: 'More', md: 'm' }],
  flow: [{ id: 's-one', kind: 'show', title: 'One', md: 'a', block: picture }, { id: 's-two', kind: 'explain', title: 'Two', md: 'b', beside: 's-one' }, { kind: 'try', title: 'Three', md: 'c', turn: pick('t3') }] };

test('a lesson in steps: the opening is its first screen, and every block keeps its id', () => {
  const L = deskLayout(flow), was = lessonLayout(flow);
  assert.deepEqual(L.steps.map((s) => s.title), ['A queue', 'One', 'Two', 'Three']);
  assert.equal(L.steps[0].guess, true);
  assert.equal(L.steps[0].text.id, was.hook.id);
  assert.equal(L.steps[0].after.md, 'Put a queue between.');
  assert.equal(L.opening.id, was.answer.id);
  assert.deepEqual(L.steps.slice(1).map((s) => s.text.id), was.steps.map((s) => s.text.id));
  assert.equal(L.steps[1].blocks[0].id, was.steps[0].block.id);
  assert.equal(L.beat, was.beat);
  assert.deepEqual(stopsOf(L).map((x) => x.kind), ['screen', 'screen', 'screen', 'screen', 'keep']);
  assert.deepEqual(screenKeys(flow), [OPENING, 's-one', 's-two', stepKey({}, 3)]);
});

test('without a guess the answer stands under the opening words at once', () => {
  const L = deskLayout({ ...flow, hook: { md: 'It is slow.' } });
  assert.equal(L.opening, null);
  assert.equal(L.steps[0].blocks[0].block.md, 'Put a queue between.');
});

test('the oldest lessons: an answer, how it works, a question', () => {
  const v2 = { ...base, answer: 'So.', example: 'Like this.', how: 'First.\n\nThen.', check: { id: 'c', type: 'check', question: { kind: 'mcq', prompt_md: 'Q?', options: [{ id: 'a', md: 'A', correct: true }, { id: 'b', md: 'B' }], explain_md: 'E' } } };
  if (lessonLayout(v2)?.v2) assert.deepEqual(deskLayout(v2).steps.map((s) => s.key), ['answer', 'how', 'check']);
  assert.equal(pickOf({ kind: 'multi', prompt_md: 'Q', options: [] }, 'z').block.spec.multi, true);
  assert.equal(pickOf({ prompt_md: 'Q' }, 'z'), null);
  assert.equal(deskLayout(null), null);
});

test('beside: what an earlier screen showed, only when the author names it', () => {
  const L = deskLayout(flow);
  assert.equal(besideOf(L, L.steps[2]).key, 's-one');
  assert.equal(besideOf(L, L.steps[3]), null);
  assert.equal(besideOf(L, { ...L.steps[1], beside: 's-two' }), null);
  assert.deepEqual(besideIssues(flow), []);
  const with_ = (i, x) => ({ ...flow, flow: flow.flow.map((s, k) => (k === i ? { ...s, ...x } : s)) });
  assert.match(besideIssues(with_(1, { beside: 's-none' }))[0], /none with that id/);
  assert.match(besideIssues(with_(0, { beside: 's-two' }))[0], /does not come before/);
  assert.match(besideIssues(with_(1, { block: picture }))[0], /something of its own/);
  assert.match(besideIssues(with_(2, { beside: 's-two' }))[0], /no picture, table or tool/);
  assert.equal(needs050App('topic', flow), true);
  assert.equal(needs050App('topic', { ...flow, flow: flow.flow.slice(0, 1) }), false);
});

test('a lesson left half done on the page before this one opens where he was, with what he did', () => {
  const L = deskLayout(flow);
  const raw = { at: 2, place: 's-two', guess: { v: 'b', s: 'locked' }, turns: { n3: { v: 'a', s: 'wrong' } }, pics: { 's-one': { at: 1 } } };
  const d = draftOf(raw, L);
  assert.equal(d.place, 's-two');
  assert.equal(d.at, 3);
  assert.deepEqual(d.past, [OPENING, 's-one']);
  assert.deepEqual(d.turns, { n3: { v: 'a', s: 'wrong' }, [OPENING]: { v: 'b', s: 'locked' } });
  assert.deepEqual(d.pics, { p1: { at: 1 } });
  assert.equal(draftOf({ at: 0, place: 'open' }, L).place, OPENING);
  assert.equal(draftOf({ at: 9 }, L).place, 'recap');
  assert.equal(draftOf(null, L), null);
  assert.equal(draftOf(raw, { ...L, older: undefined }), null);
});

test('the scenery steps back from the second screen in a row that has nothing to look at', () => {
  const words = (id) => ({ id, title: id, blocks: [{ type: 'prose', id: `${id}-p`, md: 'words' }] });
  const table = { id: 'c', title: 'c', blocks: [{ type: 'compare', id: 'c-t', columns: ['a', 'b'], rows: [['1', '2']] }] };
  const L = deskLayout({ ...base, screens: [words('a'), words('b'), table, { id: 'd', title: 'd', blocks: [picture] }, words('e'), { ...words('f'), beside: 'd' }, words('g')] });
  assert.deepEqual(L.steps.map((s) => sceneryAgain(L, s)), [false, true, true, false, false, false, false]);
});
