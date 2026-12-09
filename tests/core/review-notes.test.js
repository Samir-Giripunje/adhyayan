// App batch 7, item 8: the notes a review render (tools/render-lesson.mjs --review) puts in place, for what "show all"
// hides. Built from the frozen demo screen lesson with a fault picture and a picture with a pause question added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewNotes, answerParts, questionParts, REVIEW_KINDS } from '../../tools/review-notes.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { FAULTS, MEM_DEFAULT } from '../../app/core/demo-pictures.js';
import { flowLesson } from '../content.mjs';

const topic = () => {
  const t = structuredClone(demoScreens(flowLesson()));
  t.screens[1].blocks = [...(t.screens[1].blocks || []), structuredClone(FAULTS), structuredClone(MEM_DEFAULT)];
  return t;
};
const of = (notes, kind) => notes.filter((n) => n.kind === kind);

test('review notes: an open turn has its checklist, model answer, follow-up question and its model answer, after the turn', () => {
  const t = topic();
  const open = t.screens.find((s) => s.turn?.form === 'open');
  const notes = reviewNotes(t).filter((n) => n.anchors[0].sel === `[data-turn="${open.turn.id}"]`);
  assert.deepEqual(notes.map((n) => n.kind), ['checklist', 'model-answer', 'follow-up', 'follow-up-answer']);
  assert.ok(notes.every((n) => n.anchors[0].place === 'after' && n.screen === t.screens.indexOf(open) + 1));
  const [checklist, model, follow, followModel] = notes;
  assert.equal(model.label, 'MODEL ANSWER');
  assert.equal(model.when, 'shown after the learner submits');
  assert.equal(model.parts[0].md, [].concat(open.turn.spec.model_md).join('\n\n'));
  assert.equal(follow.parts[0].md, open.turn.spec.pushback.md);
  assert.match(follow.when, /asked only after the learner submits/);
  assert.equal(followModel.parts[0].md, open.turn.spec.pushback.model_md);
  assert.equal(checklist.parts[0].md.split('\n').length, open.turn.spec.rubric.length);
});

test('review notes: a fault picture lists what each fault reveals, with where it is and its outcome', () => {
  const [n] = of(reviewNotes(topic()), 'faults');
  assert.equal(n.anchors[0].sel, '#dg-print-job-faults');
  assert.equal(n.label, 'WHAT EACH FAULT REVEALS');
  assert.match(n.when, /after the learner picks that fault, predicts the outcome and plays/);
  assert.equal(n.parts.length, FAULTS.spec.faults.points.length + 1, 'each fault, then No fault');
  const first = FAULTS.spec.faults.points[0];
  assert.match(n.parts[0].label, new RegExp(`^${first.label} \\(crash at Queue, after message 1, “send #8812”\\)$`));
  assert.ok(n.parts[0].md.startsWith(`**Outcome: ${first.outcome}.** ${first.md}`));
  assert.equal(n.parts.at(-1).md, `**Outcome: ${FAULTS.spec.faults.ok}.**`);
});

test('review notes: a pause question is labelled before it, answered after it, and falls back to the picture with its question', () => {
  const notes = reviewNotes(topic());
  const [label] = of(notes, 'pause');
  assert.equal(label.anchors[0].sel, '[data-turn="tn-demo-second-call"]');
  assert.equal(label.anchors[0].place, 'before');
  assert.deepEqual(label.anchors[1], { sel: '#dg-default-made-once', place: 'after' });
  assert.match(label.when, /stops before step 5 and asks this when the learner presses Next; a guess, no marks/);
  assert.deepEqual(label.parts, [], 'on the page the question is already there');
  assert.deepEqual(label.fallback.map((p) => p.label), ['Question', 'Choices'], 'off the page the note carries it');
  const answer = notes.find((n) => n.kind === 'answer' && n.anchors[0].sel === '[data-turn="tn-demo-second-call"]');
  assert.match(answer.when, /locks in a guess or skips, at the pause before step 5; no marks/);
  const [note] = of(notes, 'pause-note');
  assert.equal(note.anchors[0].sel, '#dg-miss-then-hit');
  assert.match(note.parts[0].md, /The copy is kept now/);
});

test('review notes: a skip offer shows its button, quick check, answer and the jump, where the offer sits', () => {
  const t = topic();
  const [n] = of(reviewNotes(t), 'skip');
  const sc = t.screens.find((s) => s.skip);
  const to = t.screens.findIndex((s) => s.id === sc.skip.to);
  assert.equal(n.anchors[0].sel, `[data-screen="${sc.id}"] [data-testid="skip-offer"]`);
  assert.equal(n.label, 'SKIP OFFER');
  assert.match(n.when, /not shown in show all/);
  assert.deepEqual(n.parts.map((p) => p.label), ['The button', 'Quick check · question', 'Quick check · right answer', 'Quick check · then it says', 'Passing it offers']);
  assert.match(n.parts.at(-1).md, new RegExp(`^Skip to screen ${to + 1}, “${t.screens[to].title}”`));
});

test('review notes: every turn gets its answer and feedback, marked or guessed; recall turns too; the code cell its help', () => {
  const t = topic();
  const notes = reviewNotes(t);
  const answered = new Set(of(notes, 'answer').map((n) => n.anchors[0].sel));
  for (const s of t.screens) {
    if (s.turn && s.turn.form !== 'open') assert.ok(answered.has(`[data-turn="${s.turn.id}"]`), `screen ${s.id}'s turn`);
    if (s.then?.turn) assert.ok(answered.has(`[data-turn="${s.then.turn.id}"]`), `screen ${s.id}'s follow-on turn`);
  }
  for (const r of t.recall) assert.ok(answered.has(`[data-turn="${r.id}"]`), `recall ${r.id}`);
  const guess = notes.find((n) => n.anchors[0].sel === `[data-turn="${t.screens[0].turn.id}"]`);
  assert.match(guess.when, /no marks/);
  assert.ok(of(notes, 'cell-help').length >= 1);
  assert.ok(notes.every((n) => REVIEW_KINDS.includes(n.kind)), 'every kind is a known one');
  assert.ok(notes.every((n) => /^[A-Z][A-Z -]+$/.test(n.label) && n.when), 'every note says what it is and when it shows');
});

test('review notes: answers read as the learner sees them, for each form', () => {
  const pick = { form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'One', why_md: 'No.' }, { id: 'b', md: 'Two', correct: true, why_md: 'Yes.' }] }, explain_md: 'Because.' };
  assert.deepEqual(answerParts(pick), [{ label: 'Right answer', md: 'B. Two' }, { label: 'Feedback on each choice (shown for the one picked)', md: '- **A. One**: No.\n- **B. Two**: Yes.' }, { label: 'Then it says', md: 'Because.' }]);
  assert.deepEqual(questionParts(pick), [{ label: 'Question', md: 'Which?' }, { label: 'Choices', md: '- A. One\n- B. Two' }]);
  assert.equal(answerParts({ form: 'number', spec: { answer: 320, unit: 's', tolerance: 0 } })[0].md, '320 s');
  assert.equal(answerParts({ form: 'fill', spec: { text: '{{1}} /orders\nHost: {{2}}', blanks: [{ id: '1', answer: 'POST', accept: ['post'] }, { id: '2', answer: 'example.com' }] } })[0].md,
    '- Blank 1: **POST** (also accepted: post)\n- Blank 2: **example.com**');
  assert.equal(answerParts({ form: 'sort', spec: { buckets: [{ id: 'x', label: 'Safe' }, { id: 'y', label: 'Not' }], items: [{ id: 'i1', md: 'GET', bucket: 'x' }, { id: 'i2', md: 'POST', bucket: 'y' }] } })[0].md, '**Safe**: GET\n\n**Not**: POST');
  assert.equal(answerParts({ form: 'order', spec: { items: ['a', 'b'] } })[0].md, '1. a\n2. b');
  assert.deepEqual(reviewNotes({ screens: [{ id: 's-a', title: 'A', md: 'Just text.' }] }), [], 'nothing hidden, no notes');
});
